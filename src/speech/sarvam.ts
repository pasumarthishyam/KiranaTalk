/**
 * Sarvam speech-to-text (Saaras v4), checked against docs.sarvam.ai on 28 Nov 2026:
 * `POST https://api.sarvam.ai/speech-to-text`, header `api-subscription-key`, multipart fields
 * `file`, `model`, `mode`, `language_code`, `keyterms` (JSON array string, at most 50 terms of at
 * most 64 characters, v4 only). Success: `{ request_id, transcript, language_code }`.
 * `language_code=unknown` makes Sarvam detect the language; the answer's `language_code` is then
 * the one mostly spoken (null when none was detected).
 * Failure: `{ error: { message, code, request_id } }`. The REST endpoint takes clips under 30 s,
 * so longer audio is split by `audio.ts` and the parts are joined here in order.
 */
import { readFile as fsReadFile } from "node:fs/promises";
import path from "node:path";

import type { Lang, SpeechProvider, TranscribeOptions, Transcription } from "@/engine/types";
import type { Env } from "@/lib/env";
import { AppError } from "@/lib/errors";

import { createAudioPipeline, type SpeechAudio } from "./audio";

export const SARVAM_STT_URL = "https://api.sarvam.ai/speech-to-text";
export const SARVAM_MODEL = "saaras:v4";
export const MAX_KEYTERMS = 50;
export const MAX_KEYTERM_CHARS = 64;
export const SARVAM_CONCURRENCY = 3;
export const SARVAM_TIMEOUT_MS = 60_000;

export const SARVAM_LANGUAGE: Record<Lang, "te-IN" | "hi-IN" | "en-IN"> = {
  te: "te-IN",
  hi: "hi-IN",
  en: "en-IN",
};

/** Sent as `language_code` when the language is to be detected. */
export const SARVAM_AUTO_LANGUAGE = "unknown";

const LANG_OF_CODE = new Map<string, Lang>(
  (Object.entries(SARVAM_LANGUAGE) as [Lang, string][]).map(([lang, code]) => [code.toLowerCase(), lang]),
);

/** Sarvam's `language_code` as one of the app's languages; null for any other language or none. */
export function langOfSarvamCode(code: unknown): Lang | null {
  return typeof code === "string" ? (LANG_OF_CODE.get(code.trim().toLowerCase()) ?? null) : null;
}

/** The language most parts of a recording were heard in; the earliest part wins a tie. */
export function commonLang(langs: readonly (Lang | null)[]): Lang | null {
  const counts = new Map<Lang, number>();
  for (const lang of langs) if (lang !== null) counts.set(lang, (counts.get(lang) ?? 0) + 1);
  let best: Lang | null = null;
  for (const [lang, count] of counts) {
    if (best === null || count > (counts.get(best) ?? 0)) best = lang;
  }
  return best;
}

export type SarvamMode = Env["sarvamMode"];

export interface SarvamProviderOptions {
  apiKey: string;
  mode: SarvamMode;
  fetch?: typeof fetch;
  audio?: SpeechAudio;
  /** Reads a chunk from disk. Injected in tests. */
  readFile?: (filePath: string) => Promise<Uint8Array>;
  timeoutMs?: number;
  /** Wait before the single retry. */
  retryDelayMs?: number;
}

const MIME: Record<string, string> = {
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".aac": "audio/aac",
  ".amr": "audio/amr",
  ".3gp": "audio/3gpp",
  ".webm": "audio/webm",
};

/** Trims, drops blanks and terms over 64 characters, removes case-insensitive duplicates, keeps 50. */
export function cleanKeyterms(terms: readonly string[] | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of terms ?? []) {
    const term = raw.replace(/\s+/g, " ").trim();
    if (!term || term.length > MAX_KEYTERM_CHARS) continue;
    const folded = term.toLocaleLowerCase();
    if (seen.has(folded)) continue;
    seen.add(folded);
    out.push(term);
    if (out.length === MAX_KEYTERMS) break;
  }
  return out;
}

/** Joins chunk transcripts in spoken order with single spaces. */
export function joinTranscripts(parts: readonly string[]): string {
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

interface SarvamErrorBody {
  error?: { message?: unknown; code?: unknown };
}

/** One failed request, kept internal until it is mapped to an AppError. */
class SarvamRequestError extends Error {
  constructor(
    readonly kind: "http" | "network" | "timeout" | "aborted" | "bad_response",
    readonly status: number | null,
    readonly code: string | null,
    message: string,
  ) {
    super(message);
  }

  get retryable(): boolean {
    if (this.kind === "network") return true;
    if (this.kind !== "http" || this.status === null) return false;
    // Used-up credit also arrives as 429 and never clears on its own.
    if (this.code === "insufficient_quota_error") return false;
    return this.status === 429 || this.status >= 500;
  }
}

const LENGTH_HINT = /(duration|seconds?|too long|length|exceed)/i;

/** Maps a final failure to the user-facing error, naming the cause for the owner. */
export function toAppError(error: unknown, processed: boolean): AppError {
  if (error instanceof AppError) return error;
  if (!(error instanceof SarvamRequestError)) {
    return new AppError("SPEECH_FAILED", "Speech-to-text failed unexpectedly.");
  }
  const { code, status, kind, message } = error;
  if (
    code === "invalid_api_key_error" ||
    code === "authentication_error" ||
    status === 401 ||
    status === 403
  ) {
    return new AppError(
      "SPEECH_FAILED",
      `Sarvam rejected the API key (${code ?? `HTTP ${status}`}). Check SARVAM_API_KEY in .env.`,
    );
  }
  if (code === "insufficient_quota_error") {
    return new AppError(
      "SPEECH_FAILED",
      "Sarvam credits are used up (insufficient_quota_error). Top up at dashboard.sarvam.ai, then try again.",
    );
  }
  if (code === "rate_limit_exceeded_error" || status === 429) {
    return new AppError(
      "SPEECH_FAILED",
      "Sarvam is receiving too many requests right now. Try again in a minute.",
    );
  }
  if (kind === "timeout") {
    return new AppError("SPEECH_FAILED", "Sarvam did not answer within 60 seconds. Try again.");
  }
  if (kind === "network") {
    return new AppError(
      "SPEECH_FAILED",
      "Could not reach Sarvam. Check the internet connection and try again.",
    );
  }
  if (status !== null && status >= 500) {
    return new AppError("SPEECH_FAILED", `Sarvam is having trouble (HTTP ${status}). Try again shortly.`);
  }
  if (!processed && status !== null && status >= 400 && status < 500 && LENGTH_HINT.test(message)) {
    return new AppError(
      "AUDIO_FAILED",
      "This recording is longer than Sarvam accepts in one request (30 seconds), and ffmpeg is not installed to split it. Install ffmpeg or set FFMPEG_PATH.",
    );
  }
  return new AppError("SPEECH_FAILED", `Sarvam could not transcribe this audio: ${message}`);
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Sarvam speech provider: prepares the audio, transcribes chunks three at a time, joins them in order. */
export function createSarvamProvider(options: SarvamProviderOptions): SpeechProvider {
  const doFetch = options.fetch ?? fetch;
  const audio = options.audio ?? createAudioPipeline();
  const readFile = options.readFile ?? fsReadFile;
  const timeoutMs = options.timeoutMs ?? SARVAM_TIMEOUT_MS;
  const retryDelayMs = options.retryDelayMs ?? 700;
  /** Sarvam's and fetch's messages reach logs and the UI, so the key is cut out of them. */
  const redact = (text: string): string =>
    options.apiKey ? text.split(options.apiKey).join("[redacted]") : text;

  async function requestOnce(
    chunkPath: string,
    form: () => Promise<FormData>,
    stop: AbortSignal,
  ): Promise<Transcription> {
    const timeout = AbortSignal.timeout(timeoutMs);
    let response: Response;
    try {
      response = await doFetch(SARVAM_STT_URL, {
        method: "POST",
        headers: { "api-subscription-key": options.apiKey },
        body: await form(),
        signal: AbortSignal.any([timeout, stop]),
      });
    } catch (error) {
      if (stop.aborted)
        throw new SarvamRequestError("aborted", null, null, "Stopped after another part failed.");
      if (timeout.aborted) throw new SarvamRequestError("timeout", null, null, "Timed out.");
      throw new SarvamRequestError(
        "network",
        null,
        null,
        redact(error instanceof Error ? error.message : String(error)),
      );
    }

    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }

    if (!response.ok) {
      const err = (body as SarvamErrorBody | null)?.error;
      const code = typeof err?.code === "string" ? err.code : null;
      const message = typeof err?.message === "string" ? redact(err.message) : `HTTP ${response.status}`;
      throw new SarvamRequestError("http", response.status, code, message);
    }

    const transcript = (body as { transcript?: unknown } | null)?.transcript;
    if (typeof transcript !== "string") {
      throw new SarvamRequestError(
        "bad_response",
        response.status,
        null,
        `no transcript in the answer for ${path.basename(chunkPath)}`,
      );
    }
    return { text: transcript, lang: langOfSarvamCode((body as { language_code?: unknown }).language_code) };
  }

  async function transcribeChunk(
    chunkPath: string,
    opts: TranscribeOptions,
    stop: AbortSignal,
  ): Promise<Transcription> {
    const keyterms = cleanKeyterms(opts.keyterms);
    const form = async () => {
      const bytes = await readFile(chunkPath);
      const type = MIME[path.extname(chunkPath).toLowerCase()] ?? "application/octet-stream";
      const data = new FormData();
      data.append("file", new Blob([new Uint8Array(bytes)], { type }), path.basename(chunkPath));
      data.append("model", SARVAM_MODEL);
      data.append("mode", options.mode);
      data.append("language_code", opts.lang === "auto" ? SARVAM_AUTO_LANGUAGE : SARVAM_LANGUAGE[opts.lang]);
      if (keyterms.length > 0) data.append("keyterms", JSON.stringify(keyterms));
      return data;
    };
    try {
      return await requestOnce(chunkPath, form, stop);
    } catch (error) {
      if (!(error instanceof SarvamRequestError) || !error.retryable || stop.aborted) throw error;
      await sleep(retryDelayMs);
      return requestOnce(chunkPath, form, stop);
    }
  }

  return {
    name: "sarvam",
    async transcribe(audioPath, opts) {
      const prepared = await audio.prepare(audioPath);
      const stop = new AbortController();
      const texts: string[] = new Array<string>(prepared.chunks.length).fill("");
      const langs: (Lang | null)[] = new Array<Lang | null>(prepared.chunks.length).fill(null);
      let firstError: unknown = null;
      // One iterator shared by the workers: each takes the next chunk not yet started.
      const pending = prepared.chunks.entries();

      const worker = async () => {
        for (const [index, chunk] of pending) {
          if (firstError !== null) return;
          try {
            const heard = await transcribeChunk(chunk, opts, stop.signal);
            texts[index] = heard.text;
            langs[index] = heard.lang ?? null;
          } catch (error) {
            if (firstError === null) {
              firstError = error;
              stop.abort();
            }
          }
        }
      };

      try {
        const workers = Math.min(SARVAM_CONCURRENCY, prepared.chunks.length);
        await Promise.all(Array.from({ length: workers }, worker));
      } finally {
        await prepared.cleanup();
      }

      if (firstError !== null) throw toAppError(firstError, prepared.processed);
      const text = joinTranscripts(texts);
      if (!text) throw new AppError("NOTHING_HEARD", "No speech was heard in this recording.");
      return { text, lang: commonLang(langs) };
    },
  };
}
