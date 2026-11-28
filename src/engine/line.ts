/**
 * Builds one priced draft line from what was said (spec 7.6 and 7.7): fills a missing quantity and
 * unit from the buyer's usual row or the item's default, converts grams and kilos to the item's unit,
 * prices it, and flags `qty_assumed`, `changed` and `unclear`. Shared by reconcile and voice fixes.
 */
import { lineAmountPaise, qtyToMilli } from "@/lib/money";
import { parseQuantity } from "./parse-quantity";
import { PRICE_FLAGS, resolveRate, sortFlags, usualFor, type DraftContext } from "./pricing";
import {
  MIN_MATCH_CONFIDENCE,
  UNUSUAL_MULTIPLE,
  type DraftLine,
  type LineFlag,
  type Unit,
  type UsualItem,
} from "./types";

export interface LineRequest {
  itemId: number | null;
  heard: string;
  /** Null when no quantity was said. */
  qtyMilli: number | null;
  unit: Unit | null;
  confidence: number;
  /** True for a row carried over from the usual list by "same as yesterday": its quantity is not assumed. */
  fromUsual: boolean;
}

/** Unit for lines whose item is unknown; the retailer corrects it with the item. */
const UNKNOWN_ITEM_UNIT: Unit = "piece";
const ONE = 1000;

/** Longest name a line kept as said may have (the line edit API accepts up to this). */
export const MAX_LINE_NAME = 80;

/**
 * A line with no item, from the words heard for it: the name is those words without their
 * quantity ("polukulu 1 kg" is 1 kg of "polukulu"), at most `MAX_LINE_NAME` characters. When the
 * provider gave no unit, the quantity and unit found in the words are used together (the words'
 * quantity is already in that unit: "500 ml" is 0.5 l, never 500 l).
 */
export function unknownRequest(
  heard: string,
  qtyMilli: number | null,
  unit: Unit | null,
  confidence: number,
): LineRequest {
  const said = parseQuantity(heard);
  const name = said.qty === null && said.unit === null ? heard : said.rest.trim() || heard;
  const fromWords = unit === null && said.unit !== null;
  const wordsQty = said.qty === null ? null : qtyToMilli(said.qty);
  return {
    itemId: null,
    heard: name.trim().slice(0, MAX_LINE_NAME).trim(),
    qtyMilli: fromWords && wordsQty !== null ? wordsQty : (qtyMilli ?? wordsQty),
    unit: unit ?? said.unit,
    confidence,
    fromUsual: false,
  };
}

/** 250 g against a kilo item is 0.25 kg; 1 kg against a gram item is 1000 g. Other units stay as said. */
function toItemUnit(qtyMilli: number, unit: Unit, itemUnit: Unit): { qtyMilli: number; unit: Unit } {
  if (unit === "g" && itemUnit === "kg") return { qtyMilli: Math.round(qtyMilli / 1000), unit: "kg" };
  if (unit === "kg" && itemUnit === "g") return { qtyMilli: qtyMilli * 1000, unit: "g" };
  return { qtyMilli, unit };
}

/** `changed` when the quantity or unit differs from the usual; `unclear` when quantity or amount is over 5× the usual. */
export function reviewFlags(
  line: Pick<DraftLine, "qtyMilli" | "unit" | "amountPaise">,
  usual: UsualItem | undefined,
  assumed: boolean,
): LineFlag[] {
  if (!usual) return [];
  const flags: LineFlag[] = [];
  if (!assumed && (line.unit !== usual.unit || line.qtyMilli !== usual.usualQtyMilli)) flags.push("changed");
  if (line.unit === usual.unit) {
    const usualAmount = lineAmountPaise(usual.usualQtyMilli, usual.lastRatePaise);
    const bigQty = line.qtyMilli > UNUSUAL_MULTIPLE * usual.usualQtyMilli;
    const bigAmount = usualAmount > 0 && line.amountPaise > UNUSUAL_MULTIPLE * usualAmount;
    if (bigQty || bigAmount) flags.push("unclear");
  }
  return flags;
}

/**
 * The largest quantity, in whole units, that a bare number (no unit said) may stand for when there is
 * no usual quantity to compare with. "jeera 100" is far more likely 100 g or a slip than 100 kg, so
 * anything above this is flagged `unclear` for the retailer to look at. Loose goods sold by weight
 * or volume stop at 25 (a 25 kg bag); counted goods at 100; grams at 5000 (5 kg).
 */
export const BARE_QTY_LIMIT: Readonly<Record<Unit, number>> = {
  kg: 25,
  l: 25,
  bag: 25,
  g: 5000,
  packet: 100,
  piece: 100,
  dozen: 100,
};

/** True when a quantity given without a unit is implausibly large for `unit` (see `BARE_QTY_LIMIT`). */
export function isImplausibleBareQty(qtyMilli: number, unit: Unit): boolean {
  return qtyMilli > BARE_QTY_LIMIT[unit] * ONE;
}

/** The usual quantity to show beside a line ("usually 2"), only when it is in the same unit. */
const usualQtyFor = (usual: UsualItem | undefined, unit: Unit): number | null =>
  usual && usual.unit === unit ? usual.usualQtyMilli : null;

/**
 * Recomputes the flags that depend on a line's quantity after an edit (spec 7.7), against the
 * buyer's usual row for its item:
 * - `changed` and the more-than-5× `unclear` are worked out again from the current quantity, unit
 *   and amount, and `usualQtyMilli` ("usually 2") follows the line's unit;
 * - `qty_assumed` goes once the retailer has set the quantity himself (`qtySet`);
 * - `unclear` from matching (no item, or a match below `MIN_MATCH_CONFIDENCE`) stays until he picks
 *   or confirms the item; a line with no item is confirmed once he types its rate (kept as said);
 * - with no usual row to compare with, an `unclear` the line was built with (a large bare number)
 *   stays until he sets the quantity himself.
 * Rate flags are kept as they are; call this after pricing so the amount rule sees the new amount.
 */
export function reviewLine(line: DraftLine, usual: UsualItem | undefined, qtySet: boolean): DraftLine {
  const assumed = !qtySet && line.flags.includes("qty_assumed");
  const matchUnclear =
    line.itemId === null ? line.ratePaise === null : line.confidence < MIN_MATCH_CONFIDENCE;
  const keptUnclear = line.itemId !== null && !usual && !qtySet && line.flags.includes("unclear");
  return {
    ...line,
    flags: sortFlags([
      ...(line.itemId === null ? [] : reviewFlags(line, usual, assumed)),
      ...(matchUnclear || keptUnclear ? (["unclear"] as const) : []),
      ...line.flags.filter((flag) => PRICE_FLAGS.includes(flag)),
      ...(assumed ? (["qty_assumed"] as const) : []),
    ]),
    usualQtyMilli: line.itemId === null ? null : usualQtyFor(usual, line.unit),
  };
}

/** One priced, flagged draft line for a request; an unknown item becomes an `unclear` line with no rate. */
export function buildLine(request: LineRequest, ctx: DraftContext, position: number): DraftLine {
  const item =
    request.itemId === null ? undefined : ctx.catalogue.find((candidate) => candidate.id === request.itemId);
  if (!item) {
    return {
      itemId: null,
      heardText: request.heard,
      qtyMilli: request.qtyMilli ?? ONE,
      unit: request.unit ?? UNKNOWN_ITEM_UNIT,
      ratePaise: null,
      amountPaise: 0,
      confidence: request.confidence,
      flags: ["unclear"],
      usualQtyMilli: null,
      position,
    };
  }
  const usual = usualFor(ctx.buyer, item.id);
  const saidUnit = request.unit ?? usual?.unit ?? item.defaultUnit;
  const assumed = request.qtyMilli === null && !request.fromUsual;
  const saidQty = request.qtyMilli ?? (usual && usual.unit === saidUnit ? usual.usualQtyMilli : ONE);
  const { qtyMilli, unit } = toItemUnit(saidQty, saidUnit, usual?.unit ?? item.defaultUnit);
  const price = resolveRate(item, usual, ctx.now, ctx.staleDays, unit);
  const amountPaise = lineAmountPaise(qtyMilli, price.ratePaise);
  // No unit said and nothing to compare with: "jeera 100" must not pass quietly as 100 kg.
  const bareTooBig =
    request.qtyMilli !== null && request.unit === null && !usual && isImplausibleBareQty(qtyMilli, unit);
  return {
    itemId: item.id,
    heardText: request.heard,
    qtyMilli,
    unit,
    ratePaise: price.ratePaise,
    amountPaise,
    confidence: request.confidence,
    flags: sortFlags([
      ...reviewFlags({ qtyMilli, unit, amountPaise }, usual, assumed),
      ...(bareTooBig ? (["unclear"] as const) : []),
      ...price.flags,
      ...(assumed ? (["qty_assumed"] as const) : []),
    ]),
    usualQtyMilli: usualQtyFor(usual, unit),
    position,
  };
}
