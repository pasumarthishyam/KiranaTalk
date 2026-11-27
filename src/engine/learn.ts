/**
 * What a sent order teaches about the buyer (spec 7.7). Each ordered item's usual quantity and unit
 * become the latest ones, its count goes up by one, and the rate charged becomes the last rate.
 * A blank rate keeps the previous one only when the unit is unchanged, since a per-bag rate must
 * never price kilos. Lines without a matched item teach nothing.
 */
import type { DraftLine, UsualItem, UsualUpdate } from "./types";

/** The `buyer_items` rows a sent order writes, one per matched item. */
export function learnFromOrder(lines: DraftLine[], usual: UsualItem[]): UsualUpdate[] {
  const known = new Map(usual.map((row) => [row.itemId, row]));
  const updates = new Map<number, UsualUpdate>();
  for (const line of lines) {
    if (line.itemId === null) continue;
    const before = known.get(line.itemId);
    const previousRate = before?.unit === line.unit ? before.lastRatePaise : null;
    updates.set(line.itemId, {
      itemId: line.itemId,
      usualQtyMilli: line.qtyMilli,
      unit: line.unit,
      lastRatePaise: line.ratePaise ?? previousRate,
      timesOrdered: (before?.timesOrdered ?? 0) + 1,
    });
  }
  return [...updates.values()];
}
