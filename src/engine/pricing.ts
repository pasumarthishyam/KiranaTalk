/**
 * Pricing rules (spec 7.6): the buyer's last rate, else the shop rate, else blank and `rate_missing`.
 * A rate counts only for the unit it was set for, so a line in bags never takes a per-kilo rate.
 * A `changing` item whose rate is older than `staleDays` (or of unknown age) is flagged `rate_old`.
 */
import { lineAmountPaise } from "@/lib/money";
import {
  LINE_FLAGS,
  type BuyerContext,
  type CatalogueItem,
  type DraftLine,
  type LineFlag,
  type Unit,
  type UsualItem,
} from "./types";

/** What pricing and reconcile need to know about the shop and the buyer. */
export interface DraftContext {
  catalogue: CatalogueItem[];
  buyer?: BuyerContext;
  now: number;
  staleDays: number;
}

export interface RateResolution {
  ratePaise: number | null;
  flags: LineFlag[];
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const PRICE_FLAGS: readonly LineFlag[] = ["rate_missing", "rate_old"];

/** The rate for one item in `unit` (default: the usual unit, else the item's), with its rate flags. */
export function resolveRate(
  item: CatalogueItem,
  usual: UsualItem | undefined,
  now: number,
  staleDays: number,
  unit: Unit = usual?.unit ?? item.defaultUnit,
): RateResolution {
  const buyerRate =
    usual && usual.unit === unit && usual.lastRatePaise !== null
      ? { paise: usual.lastRatePaise, at: usual.lastRateAt }
      : null;
  const shopRate =
    item.defaultUnit === unit && item.ratePaise !== null
      ? { paise: item.ratePaise, at: item.rateUpdatedAt }
      : null;
  const used = buyerRate ?? shopRate;
  if (!used) return { ratePaise: null, flags: ["rate_missing"] };
  const stale = item.rateType === "changing" && (used.at === null || now - used.at > staleDays * DAY_MS);
  return { ratePaise: used.paise, flags: stale ? ["rate_old"] : [] };
}

/** The buyer's usual row for an item, if any. */
export function usualFor(buyer: BuyerContext | undefined, itemId: number): UsualItem | undefined {
  return buyer?.usual.find((usual) => usual.itemId === itemId);
}

/** Lists flags in their canonical order without repeats, so drafts compare predictably. */
export function sortFlags(flags: readonly LineFlag[]): LineFlag[] {
  return LINE_FLAGS.filter((flag) => flags.includes(flag));
}

/**
 * Re-prices lines after an edit (new rate, changed unit, buyer picked). Rate flags are recomputed;
 * every other flag is kept. Lines without a known item keep their rate and only get a fresh amount.
 */
export function priceLines(lines: DraftLine[], ctx: DraftContext): DraftLine[] {
  const items = new Map(ctx.catalogue.map((item) => [item.id, item]));
  return lines.map((line) => {
    const item = line.itemId === null ? undefined : items.get(line.itemId);
    if (!item) return { ...line, amountPaise: lineAmountPaise(line.qtyMilli, line.ratePaise) };
    const { ratePaise, flags } = resolveRate(
      item,
      usualFor(ctx.buyer, item.id),
      ctx.now,
      ctx.staleDays,
      line.unit,
    );
    return {
      ...line,
      ratePaise,
      amountPaise: lineAmountPaise(line.qtyMilli, ratePaise),
      flags: sortFlags([...line.flags.filter((flag) => !PRICE_FLAGS.includes(flag)), ...flags]),
    };
  });
}
