import path from "node:path";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { expect } from "vitest";
import { seedIfEmpty } from "@/db/bootstrap";
import { openDatabase, type Db } from "@/db/client";
import { buyerItems, buyers, items } from "@/db/schema";
import { createRulesProvider } from "@/engine";
import type { SpeechProvider } from "@/engine/types";
import type { OrderDTO } from "@/lib/api-types";
import { getEnv } from "@/lib/env";
import { setProvidersForTests } from "@/server/providers";
import { createNoneProvider } from "@/speech";
import { selectUnderstanding } from "@/understanding";

/** A migrated, seeded in-memory database: the demo shop, 120 items, three buyers. */
export function freshDb(): Db {
  const db = openDatabase(":memory:");
  migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  seedIfEmpty(db);
  return db;
}

/** The no-key providers (rules understanding), with an optional fake speech provider. */
export function useNoKeyProviders(speech: SpeechProvider = createNoneProvider()): void {
  const env = getEnv({});
  setProvidersForTests({
    speech,
    understanding: selectUnderstanding(env, createRulesProvider(), () => undefined),
  });
}

/** A speech provider that "hears" fixed text, for exercising the audio paths without a key. */
export function fakeSpeech(text: string): SpeechProvider {
  return { name: "sarvam", transcribe: async () => ({ text }) };
}

export function itemIdByName(db: Db, nameEn: string): number {
  const row = db.select({ id: items.id }).from(items).where(eq(items.nameEn, nameEn)).get();
  if (!row) throw new Error(`no item "${nameEn}" in the seed`);
  return row.id;
}

export function buyerIdByIndex(db: Db, index: number): number {
  const rows = db.select({ id: buyers.id }).from(buyers).orderBy(buyers.id).all();
  const row = rows[index];
  if (!row) throw new Error(`no buyer #${index}`);
  return row.id;
}

export function usualRow(db: Db, buyerId: number, itemId: number) {
  return db
    .select()
    .from(buyerItems)
    .all()
    .find((row) => row.buyerId === buyerId && row.itemId === itemId);
}

/** Every DTO's total is the sum of its line amounts, and each amount is qty x rate in paise. */
export function expectConsistent(order: OrderDTO): void {
  const sum = order.lines.reduce((total, line) => total + line.amountPaise, 0);
  expect(order.totalPaise).toBe(sum);
  for (const line of order.lines) {
    const expected = line.ratePaise === null ? 0 : Math.round((line.qtyMilli * line.ratePaise) / 1000);
    expect(line.amountPaise).toBe(expected);
  }
}

export function lineFor(order: OrderDTO, itemId: number) {
  const line = order.lines.find((candidate) => candidate.itemId === itemId);
  if (!line) throw new Error(`order ${order.billNo} has no line for item ${itemId}`);
  return line;
}
