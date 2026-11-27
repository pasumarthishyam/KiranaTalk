/**
 * Claude understanding provider: structured outputs through `client.messages.parse` with
 * `zodOutputFormat` (SDK 1.14). Rules followed: model from env, `output_config.effort: "low"`,
 * no sampling parameters, no assistant prefill, no forced tool choice, `stop_reason` checked
 * before `parsed_output` is read, stable system block marked for prompt caching.
 */
import Anthropic, {
  AnthropicError,
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  AuthenticationError,
  BadRequestError,
  InternalServerError,
  NotFoundError,
  PermissionDeniedError,
  RateLimitError,
} from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { MessageCreateParamsNonStreaming, StopReason } from "@anthropic-ai/sdk/resources/messages";
import type { z } from "zod";

import type { CatalogueItem, UnderstandingProvider } from "@/engine/types";

import {
  buildCatalogueItemsMessage,
  buildFixMessage,
  buildOrderMessage,
  buildRatesMessage,
  buildSystemText,
} from "./prompts";
import {
  CatalogueItemsOutputSchema,
  FixOutputSchema,
  OrderOutputSchema,
  RatesOutputSchema,
  toExtractResult,
  toFixOps,
  toRateUpdates,
  toSpokenCatalogueItems,
} from "./schemas";

export const CLAUDE_TIMEOUT_MS = 20_000;
export const CLAUDE_MAX_RETRIES = 1;
export const CLAUDE_MAX_TOKENS = 8000;

/** Built once so the schema (and its compiled grammar on the API side) stays identical across calls. */
export const OUTPUT_FORMATS = {
  order: zodOutputFormat(OrderOutputSchema),
  fix: zodOutputFormat(FixOutputSchema),
  rates: zodOutputFormat(RatesOutputSchema),
  catalogueItems: zodOutputFormat(CatalogueItemsOutputSchema),
};

export interface ClaudeRequestOptions {
  timeout?: number;
  maxRetries?: number;
}

/** The slice of the Anthropic client this provider uses; the real client satisfies it. */
export interface StructuredClient {
  messages: {
    parse(
      params: MessageCreateParamsNonStreaming,
      options?: ClaudeRequestOptions,
    ): PromiseLike<{ stop_reason: StopReason | null; parsed_output?: unknown }>;
  };
}

export type ClaudeFailureReason =
  | "refusal"
  | "max_tokens"
  | "no_output"
  | "invalid_output"
  | "timeout"
  | "connection"
  | "auth"
  | "model_not_found"
  | "rate_limited"
  | "bad_request"
  | "server"
  | "api"
  | "unknown";

/** Why a Claude call failed. `createUnderstanding` catches it and falls back to the rules provider. */
export class ClaudeUnderstandingError extends Error {
  constructor(
    readonly reason: ClaudeFailureReason,
    message: string,
    cause?: unknown,
  ) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = "ClaudeUnderstandingError";
  }
}

/** Typed SDK errors, most specific first (APIConnectionTimeoutError extends APIConnectionError extends APIError). */
export function classifyClaudeError(error: unknown): ClaudeUnderstandingError {
  if (error instanceof ClaudeUnderstandingError) return error;
  if (error instanceof APIConnectionTimeoutError) {
    return new ClaudeUnderstandingError("timeout", "Claude did not answer in time.", error);
  }
  if (error instanceof APIConnectionError) {
    return new ClaudeUnderstandingError("connection", "Could not reach the Claude API.", error);
  }
  if (error instanceof AuthenticationError || error instanceof PermissionDeniedError) {
    return new ClaudeUnderstandingError("auth", "The Claude API key was rejected. Check ANTHROPIC_API_KEY.", error);
  }
  if (error instanceof NotFoundError) {
    return new ClaudeUnderstandingError("model_not_found", "The Claude model was not found. Check ANTHROPIC_MODEL.", error);
  }
  if (error instanceof RateLimitError) {
    return new ClaudeUnderstandingError("rate_limited", "The Claude API is rate limiting requests.", error);
  }
  if (error instanceof BadRequestError) {
    return new ClaudeUnderstandingError("bad_request", `The Claude API refused the request: ${error.message}`, error);
  }
  if (error instanceof InternalServerError) {
    return new ClaudeUnderstandingError("server", "The Claude API had a server error.", error);
  }
  if (error instanceof APIError) {
    return new ClaudeUnderstandingError("api", `Claude API error ${String(error.status)}.`, error);
  }
  if (error instanceof AnthropicError) {
    // Thrown by the zod helper when the text does not parse or validate.
    return new ClaudeUnderstandingError("invalid_output", "Claude's answer did not match the expected shape.", error);
  }
  return new ClaudeUnderstandingError("unknown", error instanceof Error ? error.message : String(error), error);
}

export interface ClaudeProviderOptions {
  apiKey: string;
  model: string;
  client?: StructuredClient;
}

/** Claude understanding provider. Every failure throws `ClaudeUnderstandingError` for the fallback to catch. */
export function createClaudeProvider(options: ClaudeProviderOptions): UnderstandingProvider {
  const client: StructuredClient =
    options.client ??
    new Anthropic({ apiKey: options.apiKey, timeout: CLAUDE_TIMEOUT_MS, maxRetries: CLAUDE_MAX_RETRIES });

  async function call<S extends z.ZodType>(
    schema: S,
    format: (typeof OUTPUT_FORMATS)[keyof typeof OUTPUT_FORMATS],
    catalogue: readonly CatalogueItem[],
    userText: string,
  ): Promise<z.infer<S>> {
    let response: { stop_reason: StopReason | null; parsed_output?: unknown };
    try {
      response = await client.messages.parse(
        {
          model: options.model,
          max_tokens: CLAUDE_MAX_TOKENS,
          system: [{ type: "text", text: buildSystemText(catalogue), cache_control: { type: "ephemeral" } }],
          messages: [{ role: "user", content: userText }],
          output_config: { effort: "low", format },
        },
        { timeout: CLAUDE_TIMEOUT_MS, maxRetries: CLAUDE_MAX_RETRIES },
      );
    } catch (error) {
      throw classifyClaudeError(error);
    }

    if (response.stop_reason === "refusal") {
      throw new ClaudeUnderstandingError("refusal", "Claude declined this request.");
    }
    if (response.stop_reason === "max_tokens") {
      throw new ClaudeUnderstandingError("max_tokens", "Claude's answer was cut off at the token limit.");
    }
    if (response.parsed_output === null || response.parsed_output === undefined) {
      throw new ClaudeUnderstandingError("no_output", `Claude returned no structured output (stop: ${response.stop_reason}).`);
    }
    // The SDK already validated; parsing again gives a typed value without casts.
    const parsed = schema.safeParse(response.parsed_output);
    if (!parsed.success) {
      throw new ClaudeUnderstandingError("invalid_output", "Claude's answer did not match the expected shape.");
    }
    return parsed.data;
  }

  return {
    name: "claude",
    async extractOrder(input) {
      const output = await call(OrderOutputSchema, OUTPUT_FORMATS.order, input.catalogue, buildOrderMessage(input));
      return toExtractResult(output, input.catalogue);
    },
    async interpretFix(input) {
      const output = await call(FixOutputSchema, OUTPUT_FORMATS.fix, input.catalogue, buildFixMessage(input));
      return toFixOps(output, input.catalogue);
    },
    async extractRates(input) {
      const output = await call(RatesOutputSchema, OUTPUT_FORMATS.rates, input.catalogue, buildRatesMessage(input));
      return toRateUpdates(output, input.catalogue);
    },
    async extractCatalogueItems(input) {
      const output = await call(
        CatalogueItemsOutputSchema,
        OUTPUT_FORMATS.catalogueItems,
        input.catalogue,
        buildCatalogueItemsMessage(input),
      );
      return toSpokenCatalogueItems(output, input.catalogue);
    },
  };
}
