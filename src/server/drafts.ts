import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import {
  buyers,
  orderLines,
  orders,
  shops,
  type BuyerSource,
  type OrderRow,
  type OrderSource,
} from "@/db/schema";
import { computeTotals, localName } from "@/engine";
import {
  LANGS,
  type DraftLine,
  type ExtractResult,
  type Lang,
  type SpeechProviderName,
  type UnderstandingProviderName,
} from "@/engine/types";
import type { OrderDTO, OrderSummaryDTO } from "@/lib/api-types";
import { AppError } from "@/lib/errors";
import { formatBillNo } from "@/lib/money";
import { catalogueMap, loadCatalogue } from "./catalogue";
import { readLineRows, replaceLines, rowToDraft, toLineDTO } from "./lines";
import { getShop } from "./shop";

/** Saving a new draft order and turning stored orders into DTOs. Shared by orders and buyers. */

export interface NewDraft {
  buyerId: number | null;
  /** How the buyer got on the order; defaults to "picked" when there is a buyer. */
  buyerSource?: BuyerSource | null;
  source: OrderSource;
  audioPath: string | null;
  transcript: string | null;
  extract: ExtractResult | null;
  /** The language the order was spoken or typed in; null when it could not be told. */
  language?: Lang | null;
  lines: DraftLine[];
  speechProvider: SpeechProviderName;
  understandingProvider: UnderstandingProviderName;
  processingMs: number;
  now?: number;
}

/** Saves a draft with the next bill number, all in one transaction. Returns the new order id. */
export function saveNewDraft(draft: NewDraft, db: Db = getDb()): number {
  const shop = getShop(db);
  const totals = computeTotals(draft.lines);
  return db.transaction(() => {
    const seq = db
      .update(shops)
      .set({ lastBillSeq: sql`${shops.lastBillSeq} + 1` })
      .where(eq(shops.id, shop.id))
      .returning({ lastBillSeq: shops.lastBillSeq })
      .get();
    if (!seq) throw new AppError("INTERNAL", "Could not number the bill.");
    const order = db
      .insert(orders)
      .values({
        shopId: shop.id,
        buyerId: draft.buyerId,
        buyerSource: draft.buyerId === null ? null : (draft.buyerSource ?? "picked"),
        billNo: seq.lastBillSeq,
        source: draft.source,
        audioPath: draft.audioPath,
        transcript: draft.transcript,
        extract: draft.extract,
        language: draft.language ?? null,
        status: "draft",
        totalPaise: totals.totalPaise,
        speechProvider: draft.speechProvider,
        understandingProvider: draft.understandingProvider,
        processingMs: Math.max(0, Math.round(draft.processingMs)),
        ...(draft.now === undefined ? {} : { createdAt: draft.now }),
      })
      .returning({ id: orders.id })
      .get();
    replaceLines(db, order.id, draft.lines);
    return order.id;
  });
}

/** The language an order's list and bill are written in: the one it was spoken in, else the shop's. */
export function listLanguage(row: Pick<OrderRow, "language">, shopLanguage: Lang): Lang {
  return LANGS.find((lang) => lang === row.language) ?? shopLanguage;
}

export function getOrderRow(orderId: number, db: Db = getDb()): OrderRow {
  const shop = getShop(db);
  const row = db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.shopId, shop.id)))
    .get();
  if (!row) throw new AppError("NOT_FOUND", "No such order.");
  return row;
}

export function toOrderDTO(row: OrderRow, db: Db = getDb()): OrderDTO {
  const shop = getShop(db);
  const byId = catalogueMap(loadCatalogue(db));
  const lineRows = readLineRows(db, row.id);
  const totals = computeTotals(lineRows.map(rowToDraft));
  const buyer =
    row.buyerId === null ? undefined : db.select().from(buyers).where(eq(buyers.id, row.buyerId)).get();
  // The list and the bill are in the language the order was spoken in; the screen around them
  // (and so the buyer's name in its header) is in the shop's.
  const language = listLanguage(row, shop.language);
  return {
    id: row.id,
    billNo: formatBillNo(row.billNo),
    buyer: buyer ? { id: buyer.id, name: localName(buyer, shop.language) } : null,
    buyerSource: buyer ? (row.buyerSource ?? "picked") : null,
    needsBuyer: !buyer && row.extract?.relativeToUsual === true,
    language,
    billNames: { shop: localName(shop, language), buyer: buyer ? localName(buyer, language) : null },
    source: row.source,
    status: row.status,
    transcript: row.transcript,
    hasAudio: row.audioPath !== null,
    lines: lineRows.map((line) => toLineDTO(line, byId, language)),
    totalPaise: totals.totalPaise,
    canShare: totals.canShare,
    notAvailable: Array.isArray(row.notAvailable) ? [...row.notAvailable] : [],
    speechProvider: row.speechProvider as OrderDTO["speechProvider"],
    understandingProvider: row.understandingProvider as OrderDTO["understandingProvider"],
    processingMs: row.processingMs,
    createdAt: row.createdAt,
    sentAt: row.sentAt,
  };
}

/** Rows for "today's orders" and a buyer's history, newest first. */
export function toOrderSummaries(rows: OrderRow[], db: Db = getDb()): OrderSummaryDTO[] {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const counts = new Map(
    db
      .select({ orderId: orderLines.orderId, n: sql<number>`count(*)` })
      .from(orderLines)
      .where(inArray(orderLines.orderId, ids))
      .groupBy(orderLines.orderId)
      .all()
      .map((row) => [row.orderId, Number(row.n)]),
  );
  const buyerIds = [...new Set(rows.map((row) => row.buyerId).filter((id): id is number => id !== null))];
  const shopLanguage = getShop(db).language;
  const names = new Map(
    buyerIds.length === 0
      ? []
      : db
          .select()
          .from(buyers)
          .where(inArray(buyers.id, buyerIds))
          .all()
          .map((row) => [row.id, localName(row, shopLanguage)]),
  );
  return rows.map((row) => ({
    id: row.id,
    billNo: formatBillNo(row.billNo),
    buyerName: row.buyerId === null ? null : (names.get(row.buyerId) ?? null),
    status: row.status,
    itemCount: counts.get(row.id) ?? 0,
    totalPaise: row.totalPaise,
    createdAt: row.createdAt,
  }));
}

export function newestFirst() {
  return [desc(orders.createdAt), desc(orders.id)];
}
