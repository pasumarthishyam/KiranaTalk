/**
 * Pure helpers behind `useVoiceInput`. No DOM access here, so each one can be unit-tested in Node.
 */

/** Recording stops by itself after this long (spec: cap at 5 minutes). */
export const MAX_CAPTURE_MS = 5 * 60 * 1000;

/** A recording shorter than this is treated as "nothing heard". */
export const MIN_RECORDING_MS = 600;

/** The parts of a `SpeechRecognitionResultList` the transcript assembly reads. */
export interface ResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: { readonly transcript: string } | undefined;
}

export interface ResultListLike {
  readonly length: number;
  readonly [index: number]: ResultLike | undefined;
}

function clean(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function folded(text: string): string {
  return clean(text).toLocaleLowerCase();
}

/**
 * Appends `next` to `base` with one space, normalising whitespace. Used to join the text of
 * separate recognition sessions, where a repeated phrase is real speech ("oka kilo ... oka kilo").
 */
export function joinSegments(base: string, next: string): string {
  const a = clean(base);
  const b = clean(next);
  if (!b) return a;
  if (!a) return b;
  return `${a} ${b}`;
}

/**
 * Joins two results of the same session. Android Chrome repeats results inside one session,
 * either the same phrase again or the whole utterance so far; both are absorbed here.
 */
export function mergeRepeated(base: string, next: string): string {
  const a = clean(base);
  const b = clean(next);
  if (!b) return a;
  if (!a) return b;
  const fa = folded(a);
  const fb = folded(b);
  // A long phrase already at the end of the text is a repeat; a short one may be real speech.
  if (fa === fb || (fa.endsWith(` ${fb}`) && fb.split(" ").length >= 3)) return a;
  // The utterance so far, repeated and extended. The prefix must end on a whole word, so "2"
  // followed by "25 kg" is new speech, not "2" grown into "25".
  if (fb.startsWith(`${fa} `)) return b;
  return `${a} ${b}`;
}

/**
 * Rebuilds the text of one recognition session from the full `event.results` list. Called on every
 * `result` event instead of appending from `event.resultIndex`, because Android Chrome repeats
 * and rewrites earlier results.
 */
export function assembleTranscript(results: ResultListLike): { final: string; interim: string } {
  let final = "";
  let interim = "";
  for (let i = 0; i < results.length; i += 1) {
    const result = results[i];
    const text = result?.[0]?.transcript ?? "";
    if (!result || !clean(text)) continue;
    if (result.isFinal) final = mergeRepeated(final, text);
    else interim = mergeRepeated(interim, text);
  }
  return { final, interim };
}

/** MediaRecorder types in order of preference. Opus in WebM is small and Sarvam accepts it. */
export const RECORDER_MIME_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
] as const;

/**
 * The first type the browser can record, or "" to let the browser choose. Pass
 * `MediaRecorder.isTypeSupported`. The recorder's own `mimeType` is still read after it starts,
 * because that is what the bytes really are.
 */
export function pickRecorderMimeType(isTypeSupported: (type: string) => boolean): string {
  for (const type of RECORDER_MIME_TYPES) {
    try {
      if (isTypeSupported(type)) return type;
    } catch {
      // Some browsers throw for unknown types instead of returning false.
    }
  }
  return "";
}

/** "audio/webm;codecs=opus" -> "webm". Used to name an uploaded recording. */
export function extensionForMimeType(mimeType: string): string {
  const base = mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (base === "audio/mp4" || base === "audio/aac" || base === "audio/x-m4a") return "m4a";
  if (base === "audio/ogg") return "ogg";
  if (base === "audio/wav" || base === "audio/x-wav") return "wav";
  if (base === "audio/mpeg") return "mp3";
  return "webm";
}

/** 0 -> "00:00", 75 -> "01:15", 3600 -> "60:00". Latin digits in every language. */
export function formatClock(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Loudness of one block of `getByteTimeDomainData` samples (centred on 128) as 0..1.
 * A square-root curve lifts quiet speech so the ring visibly moves at normal talking volume.
 */
export function levelFromTimeDomain(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = ((samples[i] ?? 128) - 128) / 128;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / samples.length);
  // Below the floor is room noise; speech near the phone sits around rms 0.05 to 0.3.
  const floor = 0.012;
  if (rms <= floor) return 0;
  return clamp01(Math.sqrt((rms - floor) / 0.3));
}

/** Rises fast and falls slowly, so the ring follows speech without flicker. */
export function smoothLevel(previous: number, next: number, attack = 0.55, release = 0.12): number {
  const factor = next > previous ? attack : release;
  return clamp01(previous + (next - previous) * factor);
}

/** A slow breathing value for when no microphone stream is available to measure. */
export function fakeLevel(elapsedMs: number): number {
  return 0.22 + 0.12 * Math.sin(elapsedMs / 420) + 0.05 * Math.sin(elapsedMs / 170);
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}
