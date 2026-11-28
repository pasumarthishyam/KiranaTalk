import { and, asc, desc, eq, inArray, max } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import { buyerItems, buyers, orders, type BuyerItemRow } from "@/db/schema";
import { buildDraft, displayName, localName } from "@/engine";
import type { BuyerContext, ExtractResult, UsualItem } from "@/engine/types";
import type { BuyerDTO, BuyerRefDTO, OrderDTO } from "@/lib/api-types";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { catalogueMap, loadCatalogue } from "./catalogue";
import { getOrderRow, newestFirst, saveNewDraft, toOrderDTO, toOrderSummaries } from "./drafts";
import { readLineRows } from "./lines";
import { getShop } from "./shop";

/** Buyers, their usual lists, and "Repeat last order". */

function getBuyerRow(buyerId: number, db: Db) {
  const shop = getShop(db);
  const row = db
    .select()
    .from(buyers)
    .where(and(eq(buyers.id, buyerId), eq(buyers.shopId, shop.id)))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "No such buyer.");
  return row;
}

export function toUsualItem(row: BuyerItemRow): UsualItem {
  return {
    itemId: row.itemId,
    usualQtyMilli: row.usualQtyMilli,
    unit: row.unit,
    lastRatePaise: row.lastRatePaise,
    lastRateAt: row.lastRateAt,
    timesOrdered: row.timesOrdered,
  };
}

function usualRows(buyerIds: number[], db: Db): BuyerItemRow[] {
  if (buyerIds.length === 0) return [];
  return db
    .select()
    .from(buyerItems)
    .where(inArray(buyerItems.buyerId, buyerIds))
    .orderBy(desc(buyerItems.timesOrdered), asc(buyerItems.itemId))
    .all();
}

/**
 * Buyers, most recently active first: by their latest order, then by when they were added.
 * The "Whose order?" chips and the Buyers screen both use this order.
 */
export function listBuyers(db: Db = getDb()): BuyerRefDTO[] {
  const shop = getShop(db);
  const rows = db
    .select({
      id: buyers.id,
      name: buyers.name,
      nameTe: buyers.nameTe,
      nameHi: buyers.nameHi,
      nameEn: buyers.nameEn,
      createdAt: buyers.createdAt,
      lastOrder: max(orders.createdAt),
    })
    .from(buyers)
    .leftJoin(orders, eq(orders.buyerId, buyers.id))
    .where(eq(buyers.shopId, shop.id))
    .groupBy(buyers.id)
    .all();
  return rows
    .map((row) => ({ ...row, name: localName(row, shop.language) }))
    .sort(
      (a, b) =>
        (b.lastOrder ?? 0) - (a.lastOrder ?? 0) || b.createdAt - a.createdAt || a.name.localeCompare(b.name),
    )
    .map(({ id, name }) => ({ id, name }));
}

export function createBuyer(name: string, db: Db = getDb()): BuyerRefDTO {
  const shop = getShop(db);
  const trimmed = name.trim();
  if (trimmed === "") throw new AppError("INVALID_INPUT", "A buyer needs a name.");
  const row = db.insert(buyers).values({ shopId: shop.id, name: trimmed }).returning().get();
  return { id: row.id, name: localName(row, shop.language) };
}

export function getBuyer(buyerId: number, db: Db = getDb()): BuyerDTO {
  const shop = getShop(db);
  const buyer = getBuyerRow(buyerId, db);
  const byId = catalogueMap(loadCatalogue(db));
  const usual = usualRows([buyerId], db).map((row) => {
    const item = byId.get(row.itemId);
    return {
      itemId: row.itemId,
      name: item ? displayName(item, shop.language) : String(row.itemId),
      usualQtyMilli: row.usualQtyMilli,
      unit: row.unit,
      lastRatePaise: row.lastRatePaise,
      timesOrdered: row.timesOrdered,
    };
  });
  const orderRows = db
    .select()
    .from(orders)
    .where(eq(orders.buyerId, buyerId))
    .orderBy(...newestFirst())
    .all();
  return {
    id: buyer.id,
    name: localName(buyer, shop.language),
    usual,
    orders: toOrderSummaries(orderRows, db),
  };
}

export function buyerContext(buyerId: number, db: Db = getDb()): BuyerContext {
  const buyer = getBuyerRow(buyerId, db);
  return {
    buyerId: buyer.id,
    name: localName(buyer, getShop(db).language),
    usual: usualRows([buyer.id], db).map(toUsualItem),
  };
}

export function allBuyerContexts(db: Db = getDb()): BuyerContext[] {
  const shop = getShop(db);
  const rows = db.select().from(buyers).where(eq(buyers.shopId, shop.id)).orderBy(asc(buyers.id)).all();
  const usual = usualRows(
    rows.map((row) => row.id),
    db,
  );
  return rows.map((row) => ({
    buyerId: row.id,
    name: localName(row, shop.language),
    usual: usual.filter((u) => u.buyerId === row.id).map(toUsualItem),
  }));
}

/**
 * A new draft from the buyer's last sent order, or from the usual list when there is none,
 * priced at today's rates. The synthetic extract is stored so picking another buyer still works.
 */
export function repeatLastOrder(buyerId: number, db: Db = getDb()): OrderDTO {
  const started = Date.now();
  const buyer = buyerContext(buyerId, db);
  const catalogue = loadCatalogue(db);
  const known = catalogueMap(catalogue);

  const last = db
    .select()
    .from(orders)
    .where(and(eq(orders.buyerId, buyerId), inArray(orders.status, ["sent", "confirmed", "packed"])))
    .orderBy(...newestFirst())
    .limit(1)
    .get();

  const source = last
    ? readLineRows(db, last.id)
        .filter((line) => line.itemId !== null && known.has(line.itemId))
        .map((line) => ({ itemId: line.itemId as number, qtyMilli: line.qtyMilli, unit: line.unit }))
    : buyer.usual
        .filter((usual) => known.has(usual.itemId))
        .map((usual) => ({ itemId: usual.itemId, qtyMilli: usual.usualQtyMilli, unit: usual.unit }));
  if (source.length === 0)
    throw new AppError("NOTHING_HEARD", "This buyer has no past order or usual list yet.");

  const extract: ExtractResult = {
    relativeToUsual: false,
    unmatched: [],
    lines: source.map((line) => ({
      itemId: line.itemId,
      heard: "",
      qty: line.qtyMilli / 1000,
      unit: line.unit,
      confidence: 1,
      action: "set",
    })),
  };
  const now = Date.now();
  const lines = buildDraft({ extract, catalogue, buyer, now, staleDays: getEnv().rateStaleDays });
  const orderId = saveNewDraft(
    {
      buyerId,
      source: "text",
      audioPath: null,
      transcript: null,
      extract,
      lines,
      // The buyer's last bill was in the language they order in; the repeat is written in it too.
      language: last?.language ?? null,
      speechProvider: "none",
      understandingProvider: "rules",
      processingMs: Date.now() - started,
    },
    db,
  );
  return toOrderDTO(getOrderRow(orderId, db), db);
}
