/**
 * Builds one priced draft line from what was said (spec 7.6 and 7.7): fills a missing quantity and
 * unit from the buyer's usual row or the item's default, converts grams and kilos to the item's unit,
 * prices it, and flags `qty_assumed`, `changed` and `unclear`. Shared by reconcile and voice fixes.
 */
import { lineAmountPaise, qtyToMilli } from "@/lib/money";
import { PRICE_FLAGS, sortFlags } from "./flags";
import { parseQuantity } from "./parse-quantity";
import { resolveRate, usualFor, type DraftContext } from "./pricing";
import { applySaidPrice, isUsableSaidPrice } from "./said-price";
import {
  MIN_MATCH_CONFIDENCE,
  UNUSUAL_MULTIPLE,
  type DraftLine,
  type LineFlag,
  type SaidPrice,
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
  /** A price said for this line in the order; it wins over the saved rates. */
  price?: SaidPrice;
  /**
   * The quantity said together with `price` ("ara kilo 80" -> 500, kg), absent when the price came
   * with no quantity. A null unit means the line's own unit. It decides how an unworded price is
   * read, so a later "add" or repeat of the item never changes what the price was for.
   */
  priceQty?: { qtyMilli: number; unit: Unit | null };
}

/** Unit for lines whose item is unknown; the retailer corrects it with the item. */
const UNKNOWN_ITEM_UNIT: Unit = "piece";
const ONE = 1000;

/** `qtyMilli` said in `unit`, expressed in `target`: same unit as is, grams and kilos converted, else null. */
export function qtyInUnit(qtyMilli: number, unit: Unit, target: Unit): number | null {
  if (unit === target) return qtyMilli;
  if (unit === "g" && target === "kg") return Math.round(qtyMilli / 1000);
  if (unit === "kg" && target === "g") return qtyMilli * 1000;
  return null;
}

/** A line name for comparing: case, spacing and Unicode form do not matter. */
export const lineNameKey = (name: string): string =>
  name.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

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

/** The quantity said with the request's price, in the line's final unit; null when none was said. */
function priceForQty(request: LineRequest, saidUnit: Unit, unit: Unit): number | null {
  if (!request.priceQty) return null;
  return qtyInUnit(request.priceQty.qtyMilli, request.priceQty.unit ?? saidUnit, unit);
}

/**
 * One priced, flagged draft line for a request; an unknown item becomes an `unclear` line with no
 * rate. A price said in the order is applied instead of the saved rates (see `applySaidPrice`), and
 * the saved rate only serves as its reference. An unknown item takes a said price too, so the amount
 * is there once the retailer picks the item; it stays `unclear` until then.
 */
export function buildLine(request: LineRequest, ctx: DraftContext, position: number): DraftLine {
  const item =
    request.itemId === null ? undefined : ctx.catalogue.find((candidate) => candidate.id === request.itemId);
  const said = request.price && isUsableSaidPrice(request.price) ? request.price : undefined;
  const qtySaid = request.qtyMilli !== null && !request.fromUsual;
  if (!item) {
    const line: DraftLine = {
      itemId: null,
      heardText: request.heard,
      qtyMilli: request.qtyMilli ?? ONE,
      // With no item to take a unit from, the price's own unit beats the placeholder.
      unit: request.unit ?? said?.unit ?? UNKNOWN_ITEM_UNIT,
      ratePaise: null,
      amountPaise: 0,
      confidence: request.confidence,
      flags: ["unclear"],
      usualQtyMilli: null,
      position,
    };
    if (!said) return line;
    const pricing = applySaidPrice(said, priceForQty(request, line.unit, line.unit), line, null);
    return {
      ...line,
      ratePaise: pricing.ratePaise,
      amountPaise: pricing.amountPaise,
      flags: sortFlags(["unclear", ...pricing.flags]),
      saidPrice: pricing.saidPrice,
    };
  }
  const usual = usualFor(ctx.buyer, item.id);
  // "oil 3, packet ki 1000": the price's unit stands in for an unsaid unit only next to a said quantity.
  const saidUnit = request.unit ?? (qtySaid ? said?.unit : null) ?? usual?.unit ?? item.defaultUnit;
  const assumed = request.qtyMilli === null && !request.fromUsual;
  const saidQty = request.qtyMilli ?? (usual && usual.unit === saidUnit ? usual.usualQtyMilli : ONE);
  const { qtyMilli, unit } = toItemUnit(saidQty, saidUnit, usual?.unit ?? item.defaultUnit);
  const listed = resolveRate(item, usual, ctx.now, ctx.staleDays, unit);
  const pricing = said
    ? applySaidPrice(said, priceForQty(request, saidUnit, unit), { qtyMilli, unit }, listed.ratePaise)
    : undefined;
  const price = pricing ?? listed;
  const amountPaise = pricing ? pricing.amountPaise : lineAmountPaise(qtyMilli, listed.ratePaise);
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
    ...(pricing ? { saidPrice: pricing.saidPrice } : {}),
  };
}
