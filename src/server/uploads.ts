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
