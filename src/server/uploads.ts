import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { dataDir } from "@/db/client";
import { AppError, isAppError } from "@/lib/errors";
import { validateUpload } from "@/speech";

/** What an upload is for. Only used in log lines; every upload lands in the same folder. */
export type UploadKind = "order" | "fix" | "rates" | "onboarding";

export function audioDir(): string {
  return path.join(dataDir(), "audio");
}

/**
 * Deletes stored recordings, best effort: a missing file, or any other failure, is logged at most
 * and never thrown. Only files inside `DATA_DIR/audio` are touched, whatever a path says.
 */
export function removeAudioFiles(paths: readonly (string | null)[]): void {
  const dir = path.resolve(audioDir());
  for (const stored of paths) {
    if (!stored) continue;
    const target = path.resolve(stored);
    const relative = path.relative(dir, target);
    if (relative === "" || relative.startsWith("..") || path.isAbsolute(relative)) continue;
    try {
      fs.rmSync(target, { force: true });
    } catch (error) {
      console.warn("[upload] could not delete a recording", error);
    }
  }
}

/**
 * Validates an uploaded recording and streams it to `DATA_DIR/audio/<uuid><ext>`.
 * The file is kept even when transcription later fails, so nothing the retailer sent is lost.
 */
export async function saveUpload(file: File, kind: UploadKind): Promise<string> {
  const ext = validateUpload(file.name, file.size, file.type);
  const dir = audioDir();
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `${randomUUID()}${ext}`);
  try {
    const source = Readable.fromWeb(file.stream() as unknown as NodeReadableStream<Uint8Array>);
    await pipeline(source, fs.createWriteStream(target));
  } catch (error) {
    fs.rmSync(target, { force: true });
    if (isAppError(error)) throw error;
    console.error(`[upload] could not save a ${kind} recording`, error);
    throw new AppError("AUDIO_FAILED", "Could not save the recording.");
  }
  return target;
}
