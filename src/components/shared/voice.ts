import type { MicState } from "@/components/ui";
import type { Lang } from "@/engine/types";
import type { MessageKey, Translator } from "@/i18n";
import { api, type VoiceUpload } from "@/lib/api-client";
import type { StatusDTO } from "@/lib/api-types";
import type { ApiFailure, ApiResult } from "@/lib/errors";
import { extensionForMimeType } from "@/voice/helpers";
import type { VoiceError, VoiceInput, VoiceMode, VoiceResult } from "@/voice/use-voice-input";

/** Glue between `useVoiceInput`, the mic button and the API client, shared by every screen. */

/** Sarvam records audio and transcribes it on the server; without it the browser types the words. */
export function voiceModeFor(speech: StatusDTO["speech"]): VoiceMode {
  return speech === "sarvam" ? "record" : "browser";
}

/** A capture result as the body the API client sends: `{ transcript }` or `{ audio, fileName }`. */
export function toUpload(result: VoiceResult, baseName: string): VoiceUpload {
  if (result.kind === "transcript") return { transcript: result.text };
  return { audio: result.blob, fileName: `${baseName}.${extensionForMimeType(result.mimeType)}` };
}

/** The mic button's look for a capture, with `busy` covering the API call after it. */
export function micStateOf(voice: VoiceInput, busy: boolean): MicState {
  if (busy || voice.state === "working") return "working";
  if (voice.state === "listening") return "listening";
  if (!voice.supported) return "disabled";
  return "idle";
}

const VOICE_ERROR_KEYS: Record<VoiceError, MessageKey> = {
  not_supported: "voice.notSupported",
  mic_blocked: "voice.micBlocked",
  speech_off: "voice.speechOff",
  nothing_heard: "voice.nothingHeard",
  failed: "errors.SPEECH_FAILED",
};

/**
 * The words for a microphone problem. With the browser's voice typing, an empty result usually
 * means the user spoke another language than the one the recogniser listens for (the app
 * language), so that case names the language.
 */
export function voiceErrorKey(error: VoiceError | null, mode?: VoiceMode): MessageKey {
  if (error === "nothing_heard" && mode === "browser") return "voice.nothingHeardLanguage";
  return error ? VOICE_ERROR_KEYS[error] : "errors.SPEECH_FAILED";
}

/** The caption under an idle mic: browser voice typing hears only the app language, so say which. */
export function tapToSpeakKey(mode: VoiceMode): MessageKey {
  return mode === "browser" ? "voice.tapToSpeakIn" : "voice.tapToSpeak";
}

/** The message for a failed API call: `errors.<CODE>`, or the offline line when the network failed. */
export function failureKey(failure: ApiFailure): MessageKey {
  if (failure.error.code === "INTERNAL" && failure.error.message === "offline") return "errors.offline";
  return `errors.${failure.error.code}`;
}

/** The translated words for a failed API call. */
export function failureText(t: Translator, failure: ApiFailure): string {
  return t(failureKey(failure));
}

/** A spoken name or search word, without the full stop voice typing likes to add. */
export function cleanSpoken(text: string): string {
  return text
    .trim()
    .replace(/[.।,!?]+$/u, "")
    .trim();
}

/**
 * The words of a short spoken answer (a shop or buyer name). A browser transcript is used as is; a
 * recording is written down by the onboarding parser, the one route that transcribes without saving.
 * `language` is the one picked during onboarding, before the shop has saved it.
 */
export async function heardText(upload: VoiceUpload, language?: Lang): Promise<ApiResult<string>> {
  if ("transcript" in upload) {
    const text = upload.transcript.trim();
    return text === ""
      ? { ok: false, error: { code: "NOTHING_HEARD", message: "Nothing was heard." } }
      : { ok: true, data: text };
  }
  const result = await api.onboardingItems(upload, language);
  return result.ok ? { ok: true, data: result.data.heard.trim() } : result;
}
