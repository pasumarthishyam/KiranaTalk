/**
 * Understanding with a safety net: Claude first when configured, and on any error or timeout the
 * deterministic rules provider (passed in by the caller), so a draft is always produced (spec 5).
 * `providerUsed` tells the UI when to show the "basic matching" label.
 */
import type {
  ExtractOrderInput,
  ExtractResult,
  FixOp,
  InterpretFixInput,
  RateUpdate,
  SpokenCatalogueItem,
  SpokenTextInput,
  UnderstandingProvider,
  UnderstandingProviderName,
} from "@/engine/types";
import type { Env } from "@/lib/env";

import { createClaudeProvider, type UnderstandingCallOptions } from "./claude";

export interface UnderstandingResult<T> {
  value: T;
  providerUsed: UnderstandingProviderName;
}

export type UnderstandingTask = "extractOrder" | "interpretFix" | "extractRates" | "extractCatalogueItems";

export interface Understanding {
  /** "claude" when a primary is configured, else the fallback's name. */
  readonly primaryName: UnderstandingProviderName;
  extractOrder(input: ExtractOrderInput): Promise<UnderstandingResult<ExtractResult>>;
  interpretFix(input: InterpretFixInput): Promise<UnderstandingResult<FixOp[]>>;
  extractRates(input: SpokenTextInput): Promise<UnderstandingResult<RateUpdate[]>>;
  extractCatalogueItems(input: SpokenTextInput): Promise<UnderstandingResult<SpokenCatalogueItem[]>>;
}

/**
 * Upper bound on one primary attempt, on top of the SDK's own 20 s timeout and single retry, so a
 * hung call never holds the retailer for long before the rules answer.
 */
export const PRIMARY_DEADLINE_MS = 30_000;

export class UnderstandingTimeoutError extends Error {
  constructor(ms: number) {
    super(`No answer within ${ms} ms.`);
    this.name = "UnderstandingTimeoutError";
  }
}

export interface CreateUnderstandingOptions {
  primary?: UnderstandingProvider | null;
  fallback: UnderstandingProvider;
  onFallback?: (info: {
    task: UnderstandingTask;
    primary: UnderstandingProviderName;
    error: unknown;
  }) => void;
  deadlineMs?: number;
}

/**
 * Runs `start` with a fresh AbortSignal and rejects with `UnderstandingTimeoutError` after `ms`.
 * When the deadline fires the signal is aborted, so the in-flight request (Claude's HTTP call) is
 * cancelled instead of running on unseen; the timer is cleared as soon as the call settles.
 */
async function withDeadline<T>(start: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new UnderstandingTimeoutError(ms);
      reject(error);
      controller.abort(error);
    }, ms);
  });
  try {
    return await Promise.race([start(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
  }
}

/** A provider method; providers that accept call options (Claude) get the deadline's signal. */
type ProviderCall<I, T> = (input: I, options?: UnderstandingCallOptions) => Promise<T>;

/** Wraps a primary provider with a deadline and the rules fallback, reporting which one answered. */
export function createUnderstanding(options: CreateUnderstandingOptions): Understanding {
  const { primary, fallback, onFallback } = options;
  const deadlineMs = options.deadlineMs ?? PRIMARY_DEADLINE_MS;

  async function run<I, T>(
    task: UnderstandingTask,
    input: I,
    pick: (p: UnderstandingProvider) => ProviderCall<I, T>,
  ) {
    if (primary) {
      try {
        const value = await withDeadline(
          (signal) => pick(primary).call(primary, input, { signal }),
          deadlineMs,
        );
        return { value, providerUsed: primary.name };
      } catch (error) {
        onFallback?.({ task, primary: primary.name, error });
      }
    }
    const value = await pick(fallback).call(fallback, input);
    return { value, providerUsed: fallback.name };
  }

  return {
    primaryName: primary?.name ?? fallback.name,
    extractOrder: (input) => run("extractOrder", input, (p) => p.extractOrder),
    interpretFix: (input) => run("interpretFix", input, (p) => p.interpretFix),
    extractRates: (input) => run("extractRates", input, (p) => p.extractRates),
    extractCatalogueItems: (input) => run("extractCatalogueItems", input, (p) => p.extractCatalogueItems),
  };
}

function logFallback(info: {
  task: UnderstandingTask;
  primary: UnderstandingProviderName;
  error: unknown;
}): void {
  const reason =
    info.error && typeof info.error === "object" && "reason" in info.error
      ? String(info.error.reason)
      : "error";
  const message = info.error instanceof Error ? info.error.message : String(info.error);
  console.warn(
    `[understanding] ${info.primary} failed on ${info.task} (${reason}): ${message}. Using rules.`,
  );
}

/** Claude as primary when `ANTHROPIC_API_KEY` is set; the rules provider always backs it up. */
export function selectUnderstanding(
  env: Env,
  rules: UnderstandingProvider,
  onFallback: CreateUnderstandingOptions["onFallback"] = logFallback,
): Understanding {
  const primary = env.anthropicApiKey
    ? createClaudeProvider({ apiKey: env.anthropicApiKey, model: env.anthropicModel })
    : null;
  return createUnderstanding({ primary, fallback: rules, onFallback });
}

export {
  classifyClaudeError,
  ClaudeUnderstandingError,
  createClaudeProvider,
  defineTask,
  TASKS,
  type AbortableUnderstandingProvider,
  type ClaudeFailureReason,
  type ClaudeProviderOptions,
  type ClaudeTask,
  type StructuredClient,
  type UnderstandingCallOptions,
} from "./claude";
export * from "./prompts";
export * from "./schemas";
