/**
 * Claude understanding provider: structured outputs through `client.messages.parse` with
 * `zodOutputFormat` (SDK 1.14). Rules followed: model from env, `output_config.effort: "low"`,
 * no sampling parameters, no assistant prefill, no forced tool choice, `stop_reason` checked
 * before `parsed_output` is read, stable system block marked for prompt caching.
 *
 * Each task is one `defineTask` entry in `TASKS`: the output format sent to the API is built from
 * the same zod schema the answer is validated with, so the two cannot drift apart.
 */
import Anthropic, {
  AnthropicError,
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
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

import type {
  CatalogueItem,
  ExtractOrderInput,
  ExtractResult,
  FixOp,
  InterpretFixInput,
  RateUpdate,
  SpokenCatalogueItem,
  SpokenTextInput,
  UnderstandingProvider,
} from "@/engine/types";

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

/** One structured-output task: the schema, the prompt and the mapper to the engine type. */
export interface ClaudeTask<S extends z.ZodType, I extends { catalogue: readonly CatalogueItem[] }, R> {
  readonly schema: S;
  /** Always `zodOutputFormat(schema)`, built once so the compiled grammar stays identical across calls. */
  readonly format: ReturnType<typeof zodOutputFormat<S>>;
  buildMessage(input: I): string;
  /** Maps the validated answer to the engine type; `input` is what the task was asked about. */
  toResult(output: z.infer<S>, input: I): R;
}

/** The only way to make a task: the output format is derived here from the task's own schema. */
export function defineTask<
  S extends z.ZodType,
  I extends { catalogue: readonly CatalogueItem[] },
  R,
>(definition: {
  schema: S;
  buildMessage(input: I): string;
  toResult(output: z.infer<S>, input: I): R;
}): ClaudeTask<S, I, R> {
  return {
    schema: definition.schema,
    format: zodOutputFormat(definition.schema),
    buildMessage: definition.buildMessage,
    toResult: definition.toResult,
  };
}

/** Keyed by the provider method that runs each task. */
export const TASKS = {
  extractOrder: defineTask<typeof OrderOutputSchema, ExtractOrderInput, ExtractResult>({
    schema: OrderOutputSchema,
    buildMessage: buildOrderMessage,
    toResult: (output, input) => toExtractResult(output, input.catalogue),
  }),
  interpretFix: defineTask<typeof FixOutputSchema, InterpretFixInput, FixOp[]>({
    schema: FixOutputSchema,
    buildMessage: buildFixMessage,
    toResult: (output, input) => toFixOps(output, input.catalogue, input.draft),
  }),
  extractRates: defineTask<typeof RatesOutputSchema, SpokenTextInput, RateUpdate[]>({
    schema: RatesOutputSchema,
    buildMessage: buildRatesMessage,
    toResult: (output, input) => toRateUpdates(output, input.catalogue),
  }),
  extractCatalogueItems: defineTask<
    typeof CatalogueItemsOutputSchema,
    SpokenTextInput,
    SpokenCatalogueItem[]
  >({
    schema: CatalogueItemsOutputSchema,
    buildMessage: buildCatalogueItemsMessage,
    toResult: (output, input) => toSpokenCatalogueItems(output, input.catalogue),
  }),
} as const;

/** The formats sent to the API, taken from `TASKS` (kept under their earlier short names). */
export const OUTPUT_FORMATS = {
  order: TASKS.extractOrder.format,
  fix: TASKS.interpretFix.format,
  rates: TASKS.extractRates.format,
  catalogueItems: TASKS.extractCatalogueItems.format,
};

export interface ClaudeRequestOptions {
  timeout?: number;
  maxRetries?: number;
  signal?: AbortSignal;
}

/** Per-call options a caller may pass after the input; `signal` aborts the in-flight request. */
export interface UnderstandingCallOptions {
  signal?: AbortSignal;
}

/** An understanding provider whose calls can be aborted. Still a plain `UnderstandingProvider`. */
export interface AbortableUnderstandingProvider extends UnderstandingProvider {
  extractOrder(input: ExtractOrderInput, options?: UnderstandingCallOptions): Promise<ExtractResult>;
  interpretFix(input: InterpretFixInput, options?: UnderstandingCallOptions): Promise<FixOp[]>;
  extractRates(input: SpokenTextInput, options?: UnderstandingCallOptions): Promise<RateUpdate[]>;
  extractCatalogueItems(
    input: SpokenTextInput,
    options?: UnderstandingCallOptions,
  ): Promise<SpokenCatalogueItem[]>;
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
  | "aborted"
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
  if (error instanceof APIUserAbortError) {
    return new ClaudeUnderstandingError("aborted", "The Claude request was cancelled.", error);
  }
  if (error instanceof APIConnectionTimeoutError) {
    return new ClaudeUnderstandingError("timeout", "Claude did not answer in time.", error);
  }
  if (error instanceof APIConnectionError) {
    return new ClaudeUnderstandingError("connection", "Could not reach the Claude API.", error);
  }
  if (error instanceof AuthenticationError || error instanceof PermissionDeniedError) {
    return new ClaudeUnderstandingError(
      "auth",
      "The Claude API key was rejected. Check ANTHROPIC_API_KEY.",
      error,
    );
  }
  if (error instanceof NotFoundError) {
    return new ClaudeUnderstandingError(
      "model_not_found",
      "The Claude model was not found. Check ANTHROPIC_MODEL.",
      error,
    );
  }
  if (error instanceof RateLimitError) {
    return new ClaudeUnderstandingError("rate_limited", "The Claude API is rate limiting requests.", error);
  }
  if (error instanceof BadRequestError) {
    return new ClaudeUnderstandingError(
      "bad_request",
      `The Claude API refused the request: ${error.message}`,
      error,
    );
  }
  if (error instanceof InternalServerError) {
    return new ClaudeUnderstandingError("server", "The Claude API had a server error.", error);
  }
  if (error instanceof APIError) {
    return new ClaudeUnderstandingError("api", `Claude API error ${String(error.status)}.`, error);
  }
  if (error instanceof AnthropicError) {
    // Thrown by the zod helper when the text does not parse or validate.
    return new ClaudeUnderstandingError(
      "invalid_output",
      "Claude's answer did not match the expected shape.",
      error,
    );
  }
  return new ClaudeUnderstandingError(
    "unknown",
    error instanceof Error ? error.message : String(error),
    error,
  );
}

export interface ClaudeProviderOptions {
  apiKey: string;
  model: string;
  client?: StructuredClient;
}

/** Claude understanding provider. Every failure throws `ClaudeUnderstandingError` for the fallback to catch. */
export function createClaudeProvider(options: ClaudeProviderOptions): AbortableUnderstandingProvider {
  const client: StructuredClient =
    options.client ??
    new Anthropic({ apiKey: options.apiKey, timeout: CLAUDE_TIMEOUT_MS, maxRetries: CLAUDE_MAX_RETRIES });

  async function run<S extends z.ZodType, I extends { catalogue: readonly CatalogueItem[] }, R>(
    task: ClaudeTask<S, I, R>,
    input: I,
    callOptions: UnderstandingCallOptions | undefined,
  ): Promise<R> {
    const signal = callOptions?.signal;
    let response: { stop_reason: StopReason | null; parsed_output?: unknown };
    try {
      response = await client.messages.parse(
        {
          model: options.model,
          max_tokens: CLAUDE_MAX_TOKENS,
          system: [
            { type: "text", text: buildSystemText(input.catalogue), cache_control: { type: "ephemeral" } },
          ],
          messages: [{ role: "user", content: task.buildMessage(input) }],
          output_config: { effort: "low", format: task.format },
        },
        { timeout: CLAUDE_TIMEOUT_MS, maxRetries: CLAUDE_MAX_RETRIES, ...(signal ? { signal } : {}) },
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
      throw new ClaudeUnderstandingError(
        "no_output",
        `Claude returned no structured output (stop: ${response.stop_reason}).`,
      );
    }
    // The SDK already validated with `task.format`; the same schema parses again for a typed value without casts.
    const parsed = task.schema.safeParse(response.parsed_output);
    if (!parsed.success) {
      throw new ClaudeUnderstandingError(
        "invalid_output",
        "Claude's answer did not match the expected shape.",
      );
    }
    return task.toResult(parsed.data, input);
  }

  return {
    name: "claude",
    extractOrder: (input, callOptions) => run(TASKS.extractOrder, input, callOptions),
    interpretFix: (input, callOptions) => run(TASKS.interpretFix, input, callOptions),
    extractRates: (input, callOptions) => run(TASKS.extractRates, input, callOptions),
    extractCatalogueItems: (input, callOptions) => run(TASKS.extractCatalogueItems, input, callOptions),
  };
}
