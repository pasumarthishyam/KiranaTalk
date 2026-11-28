import { and, asc, eq, sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import { buyerItems, buyers, items, orderLines, orders, type ItemRow } from "@/db/schema";
import { displayName, itemNames, resolveRate } from "@/engine";
import type { CatalogueItem, Lang, RateType, Unit } from "@/engine/types";
import type { ItemDTO } from "@/lib/api-types";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { getShop } from "./shop";

/** Catalogue reads and writes. Rates are integer paise per the item's default unit. */

export function toCatalogueItem(row: ItemRow): CatalogueItem {
  return {
    id: row.id,
    nameEn: row.nameEn,
    nameTe: row.nameTe,
    nameHi: row.nameHi,
    aliases: Array.isArray(row.aliases) ? row.aliases : [],
    defaultUnit: row.defaultUnit,
    ratePaise: row.ratePaise,
    rateUpdatedAt: row.rateUpdatedAt,
    rateType: row.rateType,
  };
}

export function loadCatalogue(db: Db = getDb()): CatalogueItem[] {
  const shop = getShop(db);
  return db
    .select()
    .from(items)
    .where(eq(items.shopId, shop.id))
    .orderBy(asc(items.id))
    .all()
    .map(toCatalogueItem);
}

export function catalogueMap(catalogue: CatalogueItem[]): Map<number, CatalogueItem> {
  return new Map(catalogue.map((item) => [item.id, item]));
}

export function isRateOld(item: CatalogueItem, now: number, staleDays: number): boolean {
  if (item.ratePaise === null) return false;
  return resolveRate(item, undefined, now, staleDays).flags.includes("rate_old");
}

export function toItemDTO(item: CatalogueItem, lang: Lang, now: number, staleDays: number): ItemDTO {
  return {
    id: item.id,
    name: displayName(item, lang),
    nameEn: item.nameEn,
    nameTe: item.nameTe,
    nameHi: item.nameHi,
    defaultUnit: item.defaultUnit,
    ratePaise: item.ratePaise,
    rateUpdatedAt: item.rateUpdatedAt,
    rateType: item.rateType,
    rateOld: isRateOld(item, now, staleDays),
  };
}

function matchesQuery(item: CatalogueItem, needle: string): boolean {
  const haystack = [item.nameEn, item.nameTe ?? "", item.nameHi ?? "", ...item.aliases];
  return haystack.some((text) => text.toLowerCase().includes(needle));
}

/** The Rates screen list, in the shop's language, optionally filtered by a search string. */
export function listItems(query?: string, db: Db = getDb()): ItemDTO[] {
  const shop = getShop(db);
  const now = Date.now();
  const staleDays = getEnv().rateStaleDays;
  const needle = query?.trim().toLowerCase() ?? "";
  return loadCatalogue(db)
    .filter((item) => needle === "" || matchesQuery(item, needle))
    .map((item) => toItemDTO(item, shop.language, now, staleDays))
    .sort((a, b) => a.name.localeCompare(b.name, shop.language));
}

export function getItemRow(itemId: number, db: Db = getDb()): ItemRow {
  const shop = getShop(db);
  const row = db
    .select()
    .from(items)
    .where(and(eq(items.id, itemId), eq(items.shopId, shop.id)))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "No such item.");
  return row;
}

export interface NewItem {
  nameEn: string;
  nameTe?: string | null;
  nameHi?: string | null;
  aliases?: string[];
  defaultUnit: Unit;
  ratePaise?: number | null;
  rateType?: RateType;
}

export function createItem(input: NewItem, db: Db = getDb()): ItemDTO {
  const shop = getShop(db);
  const now = Date.now();
  const ratePaise = input.ratePaise ?? null;
  const row = db
    .insert(items)
    .values({
      shopId: shop.id,
      nameEn: input.nameEn.trim(),
      nameTe: input.nameTe?.trim() || null,
      nameHi: input.nameHi?.trim() || null,
      aliases: input.aliases ?? [],
      defaultUnit: input.defaultUnit,
      ratePaise,
      rateUpdatedAt: ratePaise === null ? null : now,
      rateType: input.rateType ?? "fixed",
      isStarter: false,
    })
    .returning()
    .get();
  return toItemDTO(toCatalogueItem(row), shop.language, now, getEnv().rateStaleDays);
}

export interface NamedItem {
  /** The name as the retailer typed or said it, in any of the three scripts. */
  name: string;
  defaultUnit: Unit;
  ratePaise?: number | null;
  rateType?: RateType;
}

const sameName = (a: string, b: string | null): boolean =>
  b !== null && a.localeCompare(b.trim(), undefined, { sensitivity: "accent" }) === 0;

/**
 * Adds an item the retailer names himself (the Rates tab's "New item"). The one name becomes the
 * item's three names (`itemNames`). A name the shop already has, in any language or as an alias,
 * is refused rather than added twice: two items with one name would split its orders and rates.
 */
export function addNamedItem(input: NamedItem, db: Db = getDb()): ItemDTO {
  const names = itemNames(input.name);
  if (names.nameEn === "") throw new AppError("INVALID_INPUT", "An item needs a name.");
  const wanted = [names.nameEn, names.nameTe, names.nameHi].filter((name): name is string => name !== null);
  const taken = loadCatalogue(db).some((item) =>
    [item.nameEn, item.nameTe, item.nameHi, ...item.aliases].some((known) =>
      wanted.some((name) => sameName(name, known)),
    ),
  );
  if (taken) throw new AppError("INVALID_INPUT", "This item is already in the list.");
  return createItem(
    { ...names, defaultUnit: input.defaultUnit, ratePaise: input.ratePaise, rateType: input.rateType },
    db,
  );
}

export type ItemPatch = Partial<NewItem>;

/** Edits an item; a change of rate (including to blank) stamps `rateUpdatedAt`. */
export function updateItem(itemId: number, patch: ItemPatch, db: Db = getDb()): ItemDTO {
  const shop = getShop(db);
  const existing = getItemRow(itemId, db);
  const now = Date.now();
  const set: Partial<ItemRow> = {};
  if (patch.nameEn !== undefined) set.nameEn = patch.nameEn.trim();
  if (patch.nameTe !== undefined) set.nameTe = patch.nameTe?.trim() || null;
  if (patch.nameHi !== undefined) set.nameHi = patch.nameHi?.trim() || null;
  if (patch.aliases !== undefined) set.aliases = patch.aliases;
  if (patch.defaultUnit !== undefined) set.defaultUnit = patch.defaultUnit;
  if (patch.rateType !== undefined) set.rateType = patch.rateType;
  if (patch.ratePaise !== undefined && patch.ratePaise !== existing.ratePaise) {
    set.ratePaise = patch.ratePaise;
    set.rateUpdatedAt = patch.ratePaise === null ? null : now;
  }
  const row =
    Object.keys(set).length === 0
      ? existing
      : (db.update(items).set(set).where(eq(items.id, itemId)).returning().get() ?? existing);
  return toItemDTO(toCatalogueItem(row), shop.language, now, getEnv().rateStaleDays);
}

/**
 * Sets the shop rate ("Everyone"). Saying the same rate again still stamps the date, since
 * the retailer has just confirmed it is current.
 */
export function setShopRate(
  itemId: number,
  ratePaise: number | null,
  db: Db = getDb(),
  now = Date.now(),
): void {
  getItemRow(itemId, db);
  db.update(items)
    .set({ ratePaise, rateUpdatedAt: ratePaise === null ? null : now })
    .where(eq(items.id, itemId))
    .run();
}

/** Adds a spoken spelling to an item's aliases unless it is already a name or an alias (spec 7.7). */
export function addAlias(itemId: number, heard: string, db: Db = getDb()): boolean {
  const alias = heard.trim().toLowerCase();
  if (alias === "") return false;
  const row = db.select().from(items).where(eq(items.id, itemId)).get();
  if (!row) return false;
  const known = [row.nameEn, row.nameTe ?? "", row.nameHi ?? "", ...(row.aliases ?? [])].map((text) =>
    text.trim().toLowerCase(),
  );
  if (known.includes(alias)) return false;
  db.update(items)
    .set({ aliases: [...(row.aliases ?? []), alias] })
    .where(eq(items.id, itemId))
    .run();
  return true;
}

/**
 * Names to bias speech recognition towards when no buyer is known: the items this shop sells
 * most, by lines on past orders plus how often buyers usually take them. At most `limit`.
 */
export function mostOrderedItemNames(limit = 50, db: Db = getDb()): string[] {
  const shop = getShop(db);
  const scores = new Map<number, number>();
  const fromLines = db
    .select({ itemId: orderLines.itemId, n: sql<number>`count(*)` })
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .where(eq(orders.shopId, shop.id))
    .groupBy(orderLines.itemId)
    .all();
  for (const row of fromLines) {
    if (row.itemId !== null) scores.set(row.itemId, (scores.get(row.itemId) ?? 0) + Number(row.n));
  }
  const fromUsual = db
    .select({ itemId: buyerItems.itemId, n: sql<number>`sum(${buyerItems.timesOrdered}) + count(*)` })
    .from(buyerItems)
    .innerJoin(buyers, eq(buyers.id, buyerItems.buyerId))
    .where(eq(buyers.shopId, shop.id))
    .groupBy(buyerItems.itemId)
    .all();
  for (const row of fromUsual) scores.set(row.itemId, (scores.get(row.itemId) ?? 0) + Number(row.n));

  const byId = catalogueMap(loadCatalogue(db));
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .map(([itemId]) => byId.get(itemId))
    .filter((item): item is CatalogueItem => item !== undefined)
    .slice(0, limit)
    .map((item) => displayName(item, shop.language));
}
