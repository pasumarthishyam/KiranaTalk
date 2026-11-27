import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { AppError } from "@/lib/errors";
import { route } from "@/server/http";
import type { IdContext } from "@/server/requests";
import { sampleAudioPath } from "@/server/samples";

export const dynamic = "force-dynamic";

const CONTENT_TYPES: Record<string, string> = {
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".aac": "audio/aac",
  ".amr": "audio/amr",
  ".3gp": "audio/3gpp",
  ".webm": "audio/webm",
};

/** Streams a sample's recording; a JSON 404 until the owner has recorded it. */
export const GET = route(async (_request: Request, context: IdContext) => {
  const { id } = await context.params;
  const file = sampleAudioPath(id);
  if (!file) throw new AppError("NOT_FOUND", "This sample has no recording yet.");
  const body = await fs.promises.readFile(file);
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "content-type": CONTENT_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
      "content-length": String(body.byteLength),
      "cache-control": "public, max-age=3600",
    },
  });
});
