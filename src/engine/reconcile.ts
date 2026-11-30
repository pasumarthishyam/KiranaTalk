/**
 * Turns an understanding provider's result into priced draft lines (spec 7.6 and 7.7).
 * A relative order ("same as yesterday, rice one, no meal maker") starts from the buyer's usual
 * list and applies the spoken lines as changes. The same item said twice keeps the last quantity,
 * except that an `add` with a quantity goes on top of the one already there ("rice one extra").
 * Unmatched or low-confidence words stay on the bill as `unclear` lines so the retailer sees them,
 * named by their own words without the quantity ("polukulu 1 kg" is 1 kg of "polukulu"), so they
 * can be kept as said on the bill. A price said for a line travels with it, also onto a usual row
 * it overrides.
 */
import { qtyToMilli } from "@/lib/money";
import { buildLine, lineNameKey, qtyInUnit, unknownRequest, type LineRequest } from "./line";
import { findPricePhrases, normaliseMoney, withoutPriceWords } from "./order-prices";
import { quantityTokens } from "./parse-quantity";
import { usualFor, type DraftContext } from "./pricing";
import { MIN_MATCH_CONFIDENCE, type DraftLine, type ExtractResult, type SaidPrice, type Unit } from "./types";

export interface BuildDraftInput extends DraftContext {
  extract: ExtractResult;
}

type SaidPart = Pick<LineRequest, "price" | "priceQty">;

/**
 * The price an earlier request for the item carries over to a later line said without one, or none
 * when the later line moves the item to a unit the price cannot be converted to ("rice 2 kg ₹100",
 * then "rice 1 bag"). `before` is the earlier request's unit, resolved when it was not said.
 */
function carriedPrice(previous: LineRequest, before: Unit, next: Unit | null): SaidPart {
  if (!previous.price) return {};
  if (next !== null && qtyInUnit(1, before, next) === null) return {};
  const priceQty = previous.priceQty && { ...previous.priceQty, unit: previous.priceQty.unit ?? before };
  return { price: previous.price, ...(priceQty ? { priceQty } : {}) };
}

/**
 * "kandi pappu 0.5 kg ₹70": an unworded price whose unit only repeats the unit of the quantity said
 * with it tells nothing the quantity does not. It is the price of that quantity (₹70 for the half
 * kilo), never a rate per unit, so the repeated unit is dropped and the price is read like any other
 * unworded one. A unit of the price's own ("oil 3, packet 140") stays.
 */
function saidWith(price: SaidPrice, qtyMilli: number | null, unit: Unit | null): SaidPrice {
  const repeated =
    price.basis === "unsaid" && price.unit !== null && qtyMilli !== null && price.unit === unit;
  return repeated ? { ...price, unit: null } : price;
}

/** The last usable price said inside a piece of unmatched text ("Palukul 0.5 kg ₹120"), if any. */
function saidPriceIn(heard: string): SaidPrice | undefined {
  const phrase = findPricePhrases(quantityTokens(normaliseMoney(heard)))
    .filter((found) => found.paise !== null)
    .at(-1);
  return phrase && phrase.paise !== null
    ? { paise: phrase.paise, basis: phrase.basis, unit: phrase.unit }
    : undefined;
}

/** Reconciles extracted lines with the buyer's usual list and prices them, in bill order. */
export function buildDraft(input: BuildDraftInput): DraftLine[] {
  const { extract, catalogue, buyer } = input;
  const known = new Set(catalogue.map((item) => item.id));
  const requests: LineRequest[] = [];
  /** The unit a line for the item takes when none is said: the usual one, else the item's. */
  const unitOf = (itemId: number): Unit | undefined =>
    usualFor(buyer, itemId)?.unit ?? catalogue.find((item) => item.id === itemId)?.defaultUnit;

  if (extract.relativeToUsual && buyer) {
    for (const usual of buyer.usual) {
      if (!known.has(usual.itemId)) continue;
      requests.push({
        itemId: usual.itemId,
        heard: "",
        qtyMilli: usual.usualQtyMilli,
        unit: usual.unit,
        confidence: 1,
        fromUsual: true,
      });
    }
  }

  for (const line of extract.lines) {
    const itemId =
      line.itemId !== null && known.has(line.itemId) && line.confidence >= MIN_MATCH_CONFIDENCE
        ? line.itemId
        : null;
    const qtyMilli = line.qty === null ? null : qtyToMilli(line.qty);
    // A price keeps the quantity it was said with, so a later merge never changes what it was for.
    const own: SaidPart = line.price
      ? {
          price: saidWith(line.price, qtyMilli, line.unit),
          ...(qtyMilli !== null ? { priceQty: { qtyMilli, unit: line.unit } } : {}),
        }
      : {};
    if (itemId === null) {
      if (line.action !== "remove") {
        // Named by its own words: a price said with it is on the line, not in the name.
        const words = line.price ? withoutPriceWords(line.heard, line.price.paise) : line.heard;
        requests.push({ ...unknownRequest(words, qtyMilli, line.unit, line.confidence), ...own });
      }
      continue;
    }
    const at = requests.findIndex((request) => request.itemId === itemId);
    if (line.action === "remove") {
      if (at >= 0) requests.splice(at, 1);
      continue;
    }
    const previous = requests[at];
    // The same item said twice: the later price wins; an earlier one stays when the later line has none.
    const before = previous && (previous.unit ?? unitOf(itemId));
    const request: LineRequest = {
      itemId,
      heard: line.heard,
      qtyMilli,
      unit: line.unit,
      confidence: line.confidence,
      fromUsual: false,
      ...(line.price || !previous || !before ? own : carriedPrice(previous, before, line.unit)),
    };
    if (!previous) {
      requests.push(request);
      continue;
    }
    const sameUnit = line.unit === null || line.unit === previous.unit;
    if (qtyMilli !== null) {
      // "add" is on top of what is already there ("rice one extra"); "set" replaces it.
      const base = line.action === "add" && sameUnit ? previous.qtyMilli : null;
      requests[at] = {
        ...request,
        qtyMilli: (base ?? 0) + qtyMilli,
        unit: line.unit ?? previous.unit,
      };
    } else if (sameUnit)
      requests[at] = {
        ...request,
        qtyMilli: previous.qtyMilli,
        unit: previous.unit,
        fromUsual: previous.fromUsual,
      };
    else requests[at] = request;
  }

  // A provider may give the same unknown words both as a line and as unmatched: one line on the
  // bill, the line's. Two unmatched entries are both kept, as said.
  const saidAsLines = new Set(
    requests.filter((request) => request.itemId === null).map((request) => lineNameKey(request.heard)),
  );
  for (const heard of extract.unmatched) {
    // "Palukul 0.5 kg ₹120": the price said with unmatched words is the line's price, not its name.
    const price = saidPriceIn(heard);
    const request = unknownRequest(price ? withoutPriceWords(heard, price.paise) : heard, null, null, 0);
    if (saidAsLines.has(lineNameKey(request.heard))) continue;
    const own: SaidPart = price
      ? {
          price,
          ...(request.qtyMilli !== null
            ? { priceQty: { qtyMilli: request.qtyMilli, unit: request.unit } }
            : {}),
        }
      : {};
    requests.push({ ...request, qtyMilli: request.qtyMilli ?? 1000, ...own });
  }

  return requests.map((request, position) => buildLine(request, input, position));
}
