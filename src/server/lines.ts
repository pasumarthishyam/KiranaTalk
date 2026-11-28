import { asc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db/client";
import { orderLines, type OrderLineRow } from "@/db/schema";
import { displayName } from "@/engine";
import type { CatalogueItem, DraftLine, Lang } from "@/engine/types";
import type { OrderLineDTO } from "@/lib/api-types";

/** Conversions between stored `order_lines` rows and engine `DraftLine`s, and saving them back. */

// Callers run these inside `db.transaction(() => ...)`: better-sqlite3 is one synchronous connection,
// so every statement issued on `db` inside the callback belongs to that transaction.
type Tx = Db;

export function readLineRows(tx: Tx, orderId: number): OrderLineRow[] {
  return tx
    .select()
    .from(orderLines)
    .where(eq(orderLines.orderId, orderId))
    .orderBy(asc(orderLines.position), asc(orderLines.id))
    .all();
}

export function rowToDraft(row: OrderLineRow): DraftLine {
  return {
    itemId: row.itemId,
    heardText: row.heardText,
    qtyMilli: row.qtyMilli,
    unit: row.unit,
    ratePaise: row.ratePaise,
    amountPaise: row.amountPaise,
    confidence: row.confidence,
    flags: Array.isArray(row.flags) ? [...row.flags] : [],
    usualQtyMilli: row.usualQtyMilli,
    position: row.position,
    ...(row.saidPrice ? { saidPrice: row.saidPrice } : {}),
  };
}

export function lineName(
  itemId: number | null,
  heardText: string,
  byId: Map<number, CatalogueItem>,
  lang: Lang,
): string {
  const item = itemId === null ? undefined : byId.get(itemId);
  return item ? displayName(item, lang) : heardText;
}

export function toLineDTO(row: OrderLineRow, byId: Map<number, CatalogueItem>, lang: Lang): OrderLineDTO {
  return {
    id: row.id,
    itemId: row.itemId,
    name: lineName(row.itemId, row.heardText, byId, lang),
    heardText: row.heardText,
    qtyMilli: row.qtyMilli,
    unit: row.unit,
    ratePaise: row.ratePaise,
    amountPaise: row.amountPaise,
    confidence: row.confidence,
    flags: Array.isArray(row.flags) ? [...row.flags] : [],
    usualQtyMilli: row.usualQtyMilli,
    position: row.position,
    saidPrice: row.saidPrice ?? null,
  };
}

function lineValues(orderId: number, line: DraftLine, position: number) {
  return {
    orderId,
    itemId: line.itemId,
    heardText: line.heardText,
    qtyMilli: line.qtyMilli,
    unit: line.unit,
    ratePaise: line.ratePaise,
    amountPaise: line.amountPaise,
    confidence: line.confidence,
    flags: line.flags,
    usualQtyMilli: line.usualQtyMilli,
    position,
    saidPrice: line.saidPrice ?? null,
  };
}

/** Replaces every line of an order (a fresh draft, or a rebuild before any correction). */
export function replaceLines(tx: Tx, orderId: number, lines: DraftLine[]): number[] {
  tx.delete(orderLines).where(eq(orderLines.orderId, orderId)).run();
  return lines.map(
    (line, index) =>
      tx
        .insert(orderLines)
        .values(lineValues(orderId, line, index))
        .returning({ id: orderLines.id })
        .get().id,
  );
}

/**
 * Saves `after` over the existing rows, keeping row ids stable so corrections stay attached.
 * `ids[i]` is the existing row id for `after[i]`, or null for a new line; rows not named are deleted.
 * Returns the row id of every line in `after`.
 */
export function syncLines(
  tx: Tx,
  orderId: number,
  before: OrderLineRow[],
  after: DraftLine[],
  ids: (number | null)[],
): number[] {
  const kept = new Set(ids.filter((id): id is number => id !== null));
  const gone = before.map((row) => row.id).filter((id) => !kept.has(id));
  if (gone.length > 0) tx.delete(orderLines).where(inArray(orderLines.id, gone)).run();
  return after.map((line, index) => {
    const id = ids[index] ?? null;
    const values = lineValues(orderId, line, index);
    if (id !== null) {
      tx.update(orderLines).set(values).where(eq(orderLines.id, id)).run();
      return id;
    }
    return tx.insert(orderLines).values(values).returning({ id: orderLines.id }).get().id;
  });
}

/**
 * Pairs lines after a voice fix with the rows they came from: same item first, then the same
 * heard words for unmatched lines. Each row is used once. Returns the row id per `after` line.
 */
export function matchLines(before: OrderLineRow[], after: DraftLine[]): (number | null)[] {
  const used = new Set<number>();
  const take = (predicate: (row: OrderLineRow) => boolean): number | null => {
    const row = before.find((candidate) => !used.has(candidate.id) && predicate(candidate));
    if (!row) return null;
    used.add(row.id);
    return row.id;
  };
  const ids: (number | null)[] = after.map(() => null);
  after.forEach((line, index) => {
    if (line.itemId !== null) ids[index] = take((row) => row.itemId === line.itemId);
  });
  after.forEach((line, index) => {
    if (ids[index] === null && line.itemId === null) {
      ids[index] = take((row) => row.itemId === null && row.heardText === line.heardText);
    }
  });
  return ids;
}
