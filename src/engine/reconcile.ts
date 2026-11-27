/**
 * Turns an understanding provider's result into priced draft lines (spec 7.6 and 7.7).
 * A relative order ("same as yesterday, rice one, no meal maker") starts from the buyer's usual
 * list and applies the spoken lines as changes. The same item said twice keeps the last quantity,
 * except that an `add` with a quantity goes on top of the one already there ("rice one extra").
 * Unmatched or low-confidence words stay on the bill as `unclear` lines so the retailer sees them.
 */
import { qtyToMilli } from "@/lib/money";
import { buildLine, type LineRequest } from "./line";
import type { DraftContext } from "./pricing";
import { MIN_MATCH_CONFIDENCE, type DraftLine, type ExtractResult } from "./types";

export interface BuildDraftInput extends DraftContext {
  extract: ExtractResult;
}

/** Reconciles extracted lines with the buyer's usual list and prices them, in bill order. */
export function buildDraft(input: BuildDraftInput): DraftLine[] {
  const { extract, catalogue, buyer } = input;
  const known = new Set(catalogue.map((item) => item.id));
  const requests: LineRequest[] = [];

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
    if (itemId === null) {
      if (line.action !== "remove") {
        requests.push({
          itemId: null,
          heard: line.heard,
          qtyMilli,
          unit: line.unit,
          confidence: line.confidence,
          fromUsual: false,
        });
      }
      continue;
    }
    const at = requests.findIndex((request) => request.itemId === itemId);
    if (line.action === "remove") {
      if (at >= 0) requests.splice(at, 1);
      continue;
    }
    const request: LineRequest = {
      itemId,
      heard: line.heard,
      qtyMilli,
      unit: line.unit,
      confidence: line.confidence,
      fromUsual: false,
    };
    const previous = requests[at];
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

  for (const heard of extract.unmatched) {
    requests.push({ itemId: null, heard, qtyMilli: 1000, unit: null, confidence: 0, fromUsual: false });
  }

  return requests.map((request, position) => buildLine(request, input, position));
}
