import type { SpeechProvider } from "@/engine/types";
import type { Env } from "@/lib/env";

import { createAudioPipeline } from "./audio";
import { createNoneProvider } from "./none";
import { createSarvamProvider } from "./sarvam";

/**
 * Sarvam when `SARVAM_API_KEY` is set, otherwise "none" (uploads answer KEY_NOT_SET).
 * `ffmpegPath` is read when `Env` carries it (FFMPEG_PATH); otherwise `ffmpeg` on PATH is used.
 */
export function selectSpeechProvider(env: Env & { ffmpegPath?: string | null }): SpeechProvider {
  if (!env.sarvamApiKey) return createNoneProvider();
  return createSarvamProvider({
    apiKey: env.sarvamApiKey,
    mode: env.sarvamMode,
    audio: createAudioPipeline({ ffmpegPath: env.ffmpegPath ?? null }),
  });
}

export * from "./audio";
export { createFixtureProvider } from "./fixture";
export { createNoneProvider, SPEECH_KEY_NOT_SET_MESSAGE } from "./none";
export {
  cleanKeyterms,
  commonLang,
  createSarvamProvider,
  langOfSarvamCode,
  joinTranscripts,
  SARVAM_AUTO_LANGUAGE,
  SARVAM_LANGUAGE,
  SARVAM_MODEL,
  SARVAM_STT_URL,
  type SarvamMode,
  type SarvamProviderOptions,
} from "./sarvam";
