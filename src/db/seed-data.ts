import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { LANGS, RATE_TYPES, UNITS, type BuyerContext, type CatalogueItem } from "@/engine/types";
import { qtyToMilli, rupeesToPaise } from "@/lib/money";

/**
 * The seed files under `/seed` are plain JSON so the owner can proofread them.
 * They are validated here on load; a bad file fails loudly at start, never half-seeds.
 * Items and buyers are referred to by a stable `key` slug, mapped to row ids when seeding.
 */

const key = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "use a lowercase-hyphen slug");
const unit = z.enum(UNITS);
const localised = z.object({ te: z.string().min(1), hi: z.string().min(1), en: z.string().min(1) });

export const seedShopSchema = z.object({
  /** The name as the demo retailer typed it. */
  name: z.string().min(1),
  /** The same name proofread in each language, shown when the app is set to that language. */
  names: localised.optional(),
  phone: z.string(),
  language: z.enum(LANGS),
});

export const seedItemSchema = z.object({
  key,
  nameEn: z.string().min(1),
  nameTe: z.string().min(1),
  nameHi: z.string().min(1),
  /** Other spellings buyers use, Latin or native script, lowercase. */
  aliases: z.array(z.string().min(1)),
  defaultUnit: unit,
  /** Rupees per default unit; null leaves the rate blank. */
  rateRupees: z.number().positive().nullable(),
  rateType: z.enum(RATE_TYPES),
  /**
   * Demo only: the rate was last set this many days before seeding, so a changing rate shows the
   * "old rate" mark and the Rates screen's Old filter has something in it.
   */
  rateAgeDays: z.number().int().positive().optional(),
});

const DAY_MS = 24 * 60 * 60 * 1000;

/** When a seed item's rate was set: `now`, or `rateAgeDays` before it; null without a rate. */
export function seedRateUpdatedAt(
  item: Pick<SeedItem, "rateRupees" | "rateAgeDays">,
  now: number,
): number | null {
  if (item.rateRupees === null) return null;
  return now - (item.rateAgeDays ?? 0) * DAY_MS;
}

export const seedBuyerSchema = z.object({
  key,
  name: z.string().min(1),
  /** The same name proofread in each language. */
  names: localised.optional(),
  usual: z
    .array(
      z.object({
        item: key,
        qty: z.number().positive(),
        unit,
        /** A special rate for this buyer, in rupees; omitted means the shop rate. */
        rateRupees: z.number().positive().optional(),
      }),
    )
    .min(1),
});

export const seedSampleSchema = z.object({
  id: key,
  kind: z.enum(["voice_note", "call", "text"]),
  language: z.enum(LANGS),
  title: localised,
  /** What the speech provider would return for this recording (or the typed text itself). */
  transcript: z.string().min(1),
  /** File name under `seed/samples/`, or null until the owner records it. */
  audioFile: z.string().nullable(),
  /** The buyer this order belongs to, used for the suggested match. */
  buyer: key.nullable(),
  /** The lines a correct engine produces, in order. */
  expected: z.array(z.object({ item: key, qty: z.number().positive(), unit })).min(1),
});

export type SeedShop = z.infer<typeof seedShopSchema>;
export type SeedItem = z.infer<typeof seedItemSchema>;
export type SeedBuyer = z.infer<typeof seedBuyerSchema>;
export type SeedSample = z.infer<typeof seedSampleSchema>;

export function seedDir(): string {
  return path.join(process.cwd(), "seed");
}

function readJson<T>(file: string, schema: z.ZodType<T>): T {
  const raw: unknown = JSON.parse(fs.readFileSync(path.join(seedDir(), file), "utf8"));
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`seed/${file} is invalid: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

export function loadSeedShop(): SeedShop {
  return readJson("shop.json", seedShopSchema);
}

export function loadSeedCatalogue(): SeedItem[] {
  return readJson("catalogue.json", z.array(seedItemSchema).min(1));
}

export function loadSeedBuyers(): SeedBuyer[] {
  return readJson("buyers.json", z.array(seedBuyerSchema).min(1));
}

export function loadSeedSamples(): SeedSample[] {
  return readJson("samples/samples.json", z.array(seedSampleSchema).min(1));
}

/**
 * The seed catalogue as engine items, with ids 1..n in file order.
 * A fresh database assigns the same ids, so tests and the app agree.
 */
export function seedCatalogueItems(seed: SeedItem[] = loadSeedCatalogue(), now = 0): CatalogueItem[] {
  return seed.map((item, index) => ({
    id: index + 1,
    nameEn: item.nameEn,
    nameTe: item.nameTe,
    nameHi: item.nameHi,
    aliases: item.aliases,
    defaultUnit: item.defaultUnit,
    ratePaise: item.rateRupees === null ? null : rupeesToPaise(item.rateRupees),
    rateUpdatedAt: seedRateUpdatedAt(item, now),
    rateType: item.rateType,
  }));
}

/**
 * The seed buyers as the engine sees them, with ids 1..n in file order: each usual row as it stands
 * after a few sent bills. For running the engine on the sample orders with no database (the
 * accuracy script and the worked examples on the About page).
 */
export function seedBuyerContexts(
  items: SeedItem[] = loadSeedCatalogue(),
  buyers: SeedBuyer[] = loadSeedBuyers(),
  now = 0,
): BuyerContext[] {
  const idByKey = new Map(items.map((item, index) => [item.key, index + 1]));
  return buyers.map((buyer, index) => ({
    buyerId: index + 1,
    name: buyer.name,
    usual: buyer.usual.map((row) => {
      const itemId = idByKey.get(row.item);
      if (itemId === undefined) throw new Error(`seed item "${row.item}" is not in catalogue.json`);
      return {
        itemId,
        usualQtyMilli: qtyToMilli(row.qty),
        unit: row.unit,
        lastRatePaise: row.rateRupees === undefined ? null : rupeesToPaise(row.rateRupees),
        lastRateAt: row.rateRupees === undefined ? null : now,
        timesOrdered: 3,
      };
    }),
  }));
}
