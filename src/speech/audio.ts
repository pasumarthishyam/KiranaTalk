/**
 * Audio helpers for the speech providers: upload checks, ffmpeg discovery, normalising to
 * 16 kHz mono WAV and cutting long clips into chunks the Sarvam REST endpoint accepts
 * (30 seconds per request, spec 7.2).
 *
 * Every process call goes through one injectable `run(cmd, args)`, so tests never spawn anything.
 */
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { AppError } from "@/lib/errors";

/* ------------------------------------------------------------------------------------------ */
/* Upload validation                                                                           */
/* ------------------------------------------------------------------------------------------ */

/** Voice-note and recorder formats accepted for upload (spec 7.2, plus `.webm` from MediaRecorder). */
export const ALLOWED_AUDIO_EXTENSIONS = [
  ".opus",
  ".ogg",
  ".m4a",
  ".mp3",
  ".amr",
  ".wav",
  ".aac",
  ".3gp",
  ".mp4",
  ".webm",
] as const;

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/** Browsers and WhatsApp label voice notes loosely, so only clearly non-audio types are refused. */
const ALLOWED_MIME_PREFIXES = ["audio/", "video/"];
const ALLOWED_MIME_EXACT = ["application/ogg", "application/octet-stream", ""];

/** Throws `AUDIO_UNSUPPORTED` or `AUDIO_TOO_LARGE`; returns the lower-case extension when accepted. */
export function validateUpload(name: string, size: number, mimeType: string): string {
  const ext = path.extname(name).toLowerCase();
  if (!(ALLOWED_AUDIO_EXTENSIONS as readonly string[]).includes(ext)) {
    throw new AppError(
      "AUDIO_UNSUPPORTED",
      `Files of type "${ext || "unknown"}" are not supported. Send ${ALLOWED_AUDIO_EXTENSIONS.join(", ")}.`,
    );
  }
  const mime = mimeType.trim().toLowerCase().split(";")[0]?.trim() ?? "";
  if (
    !ALLOWED_MIME_EXACT.includes(mime) &&
    !ALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix))
  ) {
    throw new AppError("AUDIO_UNSUPPORTED", `"${mimeType}" is not an audio file.`);
  }
  if (!Number.isFinite(size) || size <= 0) {
    throw new AppError("AUDIO_UNSUPPORTED", "The audio file is empty.");
  }
  if (size > MAX_UPLOAD_BYTES) {
    throw new AppError("AUDIO_TOO_LARGE", "The audio file is larger than 25 MB.");
  }
  return ext;
}

/* ------------------------------------------------------------------------------------------ */
/* Process runner                                                                              */
/* ------------------------------------------------------------------------------------------ */

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** Runs a program and resolves with its exit code and output. Rejects only when it cannot start. */
export type Run = (cmd: string, args: string[]) => Promise<RunResult>;

export const defaultRun: Run = (cmd, args) =>
  new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? -1, stdout, stderr }));
  });

export interface AudioDeps {
  run?: Run;
  /** Absolute path to ffmpeg (`FFMPEG_PATH`). When unset, `ffmpeg` on PATH is tried. */
  ffmpegPath?: string | null;
}

/** ffmpeg plus the runner, once ffmpeg is known to exist. */
export interface Ffmpeg {
  run: Run;
  ffmpeg: string;
}

/** Returns a working ffmpeg command, or null when there is none (this Windows PC; the Docker image has it). */
export async function findFfmpeg(deps: AudioDeps = {}): Promise<string | null> {
  const run = deps.run ?? defaultRun;
  const candidates = [deps.ffmpegPath?.trim(), "ffmpeg"].filter((value): value is string => Boolean(value));
  for (const candidate of candidates) {
    try {
      const result = await run(candidate, ["-hide_banner", "-version"]);
      if (result.code === 0) return candidate;
    } catch {
      // Not installed at this path; try the next one.
    }
  }
  return null;
}

/* ------------------------------------------------------------------------------------------ */
/* Probing and silence detection                                                              */
/* ------------------------------------------------------------------------------------------ */

function hmsToSec(h: string, m: string, s: string): number {
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

/** Reads "Duration: 00:01:02.34" from ffmpeg's banner, or the last "time=" when the container has none. */
export function parseDurationSec(stderr: string): number | null {
  const header = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(stderr);
  if (header) return hmsToSec(header[1]!, header[2]!, header[3]!);
  const times = [...stderr.matchAll(/time=\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/g)];
  const last = times.at(-1);
  return last ? hmsToSec(last[1]!, last[2]!, last[3]!) : null;
}

/** Decodes the file once so containers without a duration header (MediaRecorder WebM) still measure. */
export async function probeDurationSec(file: string, ff: Ffmpeg): Promise<number> {
  const result = await ff.run(ff.ffmpeg, ["-hide_banner", "-i", file, "-f", "null", "-"]);
  const duration = parseDurationSec(result.stderr);
  if (result.code !== 0 || duration === null) {
    throw new AppError("AUDIO_FAILED", "Could not read the length of this recording.");
  }
  return duration;
}

export interface Silence {
  start: number;
  end: number;
}

export const SILENCE_NOISE_DB = -30;
export const SILENCE_MIN_SEC = 0.4;

/** Parses `silencedetect` output. An unterminated trailing silence ends at `durationSec` when given. */
export function parseSilences(stderr: string, durationSec?: number): Silence[] {
  const silences: Silence[] = [];
  let open: number | null = null;
  for (const match of stderr.matchAll(/silence_(start|end):\s*(-?\d+(?:\.\d+)?)/g)) {
    const value = Math.max(0, Number(match[2]));
    if (match[1] === "start") {
      open = value;
    } else if (open !== null) {
      silences.push({ start: open, end: value });
      open = null;
    }
  }
  if (open !== null && durationSec !== undefined && durationSec > open) {
    silences.push({ start: open, end: durationSec });
  }
  return silences;
}

/** Pauses in a recording, from ffmpeg's `silencedetect`. */
export async function detectSilences(file: string, ff: Ffmpeg): Promise<Silence[]> {
  const result = await ff.run(ff.ffmpeg, [
    "-hide_banner",
    "-nostats",
    "-i",
    file,
    "-af",
    `silencedetect=noise=${SILENCE_NOISE_DB}dB:d=${SILENCE_MIN_SEC}`,
    "-f",
    "null",
    "-",
  ]);
  if (result.code !== 0) {
    throw new AppError("AUDIO_FAILED", "Could not scan this recording for pauses.");
  }
  return parseSilences(result.stderr, parseDurationSec(result.stderr) ?? undefined);
}

/* ------------------------------------------------------------------------------------------ */
/* Chunk planning (pure)                                                                       */
/* ------------------------------------------------------------------------------------------ */

/** Clips up to this length go to Sarvam whole (its REST limit is 30 s; 2 s of headroom). */
export const MAX_CHUNK_SEC = 28;
/** Long clips are cut at or before this point from the chunk start (spec 7.2: chunks of at most 25 s). */
export const TARGET_CHUNK_SEC = 25;
/** A hard cut repeats this much audio in the next chunk so a word on the cut is heard whole once. */
export const HARD_CUT_OVERLAP_SEC = 1;
/** A pause closer than this to the chunk start is too early to cut at: it would make a tiny chunk. */
export const MIN_CHUNK_SEC = 5;

export interface ChunkPlan {
  start: number;
  end: number;
}

const round3 = (value: number): number => Math.round(value * 1000) / 1000;

/**
 * Plans chunk boundaries. Clips of 28 s or less are one chunk. Longer clips are cut at the middle
 * of the latest pause that ends a chunk between 5 s and 25 s long; with no such pause, a hard cut
 * at 25 s with the next chunk starting 1 s earlier. Every chunk is at most 28 s.
 */
export function planChunks(durationSec: number, silences: Silence[]): ChunkPlan[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return [];
  const sorted = [...silences].filter((s) => s.end > s.start).sort((a, b) => a.start - b.start);
  const chunks: ChunkPlan[] = [];
  let cursor = 0;
  while (durationSec - cursor > MAX_CHUNK_SEC) {
    const limit = cursor + TARGET_CHUNK_SEC;
    let cut: number | null = null;
    for (const silence of sorted) {
      if (silence.start >= limit) break;
      // Cut in the middle of the pause, but never past the 25 s limit (the pause may straddle it).
      const point = Math.min((silence.start + silence.end) / 2, limit);
      if (point >= cursor + MIN_CHUNK_SEC) cut = point;
    }
    if (cut !== null) {
      chunks.push({ start: round3(cursor), end: round3(cut) });
      cursor = cut;
    } else {
      chunks.push({ start: round3(cursor), end: round3(limit) });
      cursor = limit - HARD_CUT_OVERLAP_SEC;
    }
  }
  chunks.push({ start: round3(cursor), end: round3(durationSec) });
  return chunks;
}

/* ------------------------------------------------------------------------------------------ */
/* Conversion                                                                                  */
/* ------------------------------------------------------------------------------------------ */

const WAV_ARGS = ["-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le"];

/** Converts any accepted upload to 16 kHz mono 16-bit WAV (spec 7.2). */
export async function normaliseForSpeech(file: string, outDir: string, ff: Ffmpeg): Promise<string> {
  const out = path.join(outDir, "normalised.wav");
  const result = await ff.run(ff.ffmpeg, [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-i",
    file,
    ...WAV_ARGS,
    out,
  ]);
  if (result.code !== 0) {
    throw new AppError("AUDIO_FAILED", "This recording could not be opened. Try sending it again.");
  }
  return out;
}

/** Writes one 16 kHz mono WAV per planned chunk, in order. */
export async function splitAudio(
  file: string,
  plan: ChunkPlan[],
  outDir: string,
  ff: Ffmpeg,
): Promise<string[]> {
  const paths: string[] = [];
  for (const [index, chunk] of plan.entries()) {
    const out = path.join(outDir, `chunk-${String(index).padStart(3, "0")}.wav`);
    const result = await ff.run(ff.ffmpeg, [
      "-hide_banner",
      "-loglevel",
      "error",
      "-y",
      "-ss",
      chunk.start.toFixed(3),
      "-t",
      (chunk.end - chunk.start).toFixed(3),
      "-i",
      file,
      ...WAV_ARGS,
      out,
    ]);
    if (result.code !== 0) {
      throw new AppError("AUDIO_FAILED", "This recording could not be split into parts.");
    }
    paths.push(out);
  }
  return paths;
}

/* ------------------------------------------------------------------------------------------ */
/* Pipeline used by the Sarvam provider                                                        */
/* ------------------------------------------------------------------------------------------ */

export interface PreparedAudio {
  /** Files to transcribe, in spoken order. */
  chunks: string[];
  /** False when ffmpeg was missing and the original file is sent untouched. */
  processed: boolean;
  /** Removes any temporary files. Safe to call more than once. */
  cleanup(): Promise<void>;
}

export interface SpeechAudio {
  prepare(audioPath: string): Promise<PreparedAudio>;
}

export interface AudioPipelineOptions extends AudioDeps {
  /** Where temporary chunk folders are made. Defaults to the OS temp folder. */
  tmpRoot?: string;
}

/**
 * Normalise, measure, and split when longer than 28 s. Without ffmpeg the clip goes out as one
 * untouched chunk; Sarvam then decides, and a length rejection becomes a clear `AUDIO_FAILED`.
 */
export function createAudioPipeline(options: AudioPipelineOptions = {}): SpeechAudio {
  const run = options.run ?? defaultRun;
  let found: Promise<string | null> | null = null;

  return {
    async prepare(audioPath) {
      found ??= findFfmpeg({ run, ffmpegPath: options.ffmpegPath });
      const ffmpeg = await found;
      if (!ffmpeg) {
        return { chunks: [audioPath], processed: false, cleanup: async () => {} };
      }
      const ff: Ffmpeg = { run, ffmpeg };
      const dir = await mkdtemp(path.join(options.tmpRoot ?? os.tmpdir(), "kirana-speech-"));
      const cleanup = () => rm(dir, { recursive: true, force: true });
      try {
        const wav = await normaliseForSpeech(audioPath, dir, ff);
        const duration = await probeDurationSec(wav, ff);
        if (duration <= MAX_CHUNK_SEC) return { chunks: [wav], processed: true, cleanup };
        const silences = await detectSilences(wav, ff);
        const chunks = await splitAudio(wav, planChunks(duration, silences), dir, ff);
        return { chunks, processed: true, cleanup };
      } catch (error) {
        await cleanup();
        throw error;
      }
    },
  };
}
