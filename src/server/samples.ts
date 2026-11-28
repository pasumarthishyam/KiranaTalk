import fs from "node:fs";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import { buyers } from "@/db/schema";
import { loadSeedBuyers, loadSeedSamples, seedDir, type SeedSample } from "@/db/seed-data";
import type { SampleDTO } from "@/lib/api-types";
import { AppError } from "@/lib/errors";
import { getShop } from "./shop";

/** The four sample orders from `seed/samples/samples.json` (spec 12). */

export function listSamples(db: Db = getDb()): SampleDTO[] {
  const lang = getShop(db).language;
  return loadSeedSamples().map((sample) => ({
    id: sample.id,
    title: sample.title[lang],
    kind: sample.kind,
    language: sample.language,
    transcript: sample.transcript,
    audioUrl: sampleAudioPath(sample.id, sample) ? `/api/samples/${sample.id}/audio` : null,
    durationSec: null,
  }));
}

export function getSample(sampleId: string): SeedSample {
  const sample = loadSeedSamples().find((candidate) => candidate.id === sampleId);
  if (!sample) throw new AppError("NOT_FOUND", "No such sample order.");
  return sample;
}

/** The sample's recording on disk, or null until the owner records it. */
export function sampleAudioPath(sampleId: string, known?: SeedSample): string | null {
  const sample = known ?? getSample(sampleId);
  if (!sample.audioFile) return null;
  const dir = path.join(seedDir(), "samples");
  const file = path.resolve(dir, sample.audioFile);
  // The file name comes from our own seed data, but never serve anything outside the folder.
  if (!file.startsWith(path.resolve(dir) + path.sep)) return null;
  return fs.existsSync(file) ? file : null;
}

/** The demo buyer a sample belongs to, matched by name from `seed/buyers.json`; null when absent. */
export function sampleBuyerId(sample: SeedSample, db: Db = getDb()): number | null {
  if (!sample.buyer) return null;
  const seedBuyer = loadSeedBuyers().find((buyer) => buyer.key === sample.buyer);
  if (!seedBuyer) return null;
  const row = db
    .select({ id: buyers.id })
    .from(buyers)
    .where(and(eq(buyers.shopId, getShop(db).id), eq(buyers.name, seedBuyer.name)))
    .get();
  return row?.id ?? null;
}

/** The sample an order was made from, recognised by its stored transcript. */
export function sampleForTranscript(transcript: string | null): SeedSample | null {
  if (!transcript) return null;
  try {
    return loadSeedSamples().find((sample) => sample.transcript === transcript) ?? null;
  } catch {
    return null;
  }
}
