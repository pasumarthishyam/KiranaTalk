import { createRulesProvider } from "@/engine";
import type { SpeechProvider } from "@/engine/types";
import { getEnv, type Env } from "@/lib/env";
import { selectSpeechProvider } from "@/speech";
import { selectUnderstanding, type Understanding } from "@/understanding";

/**
 * The one place that turns env into live providers. Built once per distinct set of env values
 * (keys can change between requests in dev when `.env` is edited), and replaceable in tests.
 */
export type { Understanding };

export interface Providers {
  speech: SpeechProvider;
  understanding: Understanding;
}

let cache: { key: string; providers: Providers } | null = null;
let override: Partial<Providers> | null = null;

function cacheKey(env: Env): string {
  return JSON.stringify([env.sarvamApiKey, env.sarvamMode, env.anthropicApiKey, env.anthropicModel]);
}

export function getProviders(env: Env = getEnv()): Providers {
  const key = cacheKey(env);
  if (!cache || cache.key !== key) {
    cache = {
      key,
      providers: {
        speech: selectSpeechProvider(env),
        understanding: selectUnderstanding(env, createRulesProvider()),
      },
    };
  }
  if (!override) return cache.providers;
  return { ...cache.providers, ...override };
}

/** Tests replace one or both providers; pass null to go back to the env-built ones. */
export function setProvidersForTests(providers: Partial<Providers> | null): void {
  override = providers;
}
