/**
 * Builds one priced draft line from what was said (spec 7.6 and 7.7): fills a missing quantity and
 * unit from the buyer's usual row or the item's default, converts grams and kilos to the item's unit,
 * prices it, and flags `qty_assumed`, `changed` and `unclear`. Shared by reconcile and voice fixes.
 */
import { lineAmountPaise } from "@/lib/money";
import { resolveRate, sortFlags, usualFor, type DraftContext } from "./pricing";
import { UNUSUAL_MULTIPLE, type DraftLine, type LineFlag, type Unit, type UsualItem } from "./types";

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

/** The usual quantity to show beside a line ("usually 2"), only when it is in the same unit. */
const usualQtyFor = (usual: UsualItem | undefined, unit: Unit): number | null =>
  usual && usual.unit === unit ? usual.usualQtyMilli : null;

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
      ...price.flags,
      ...(assumed ? (["qty_assumed"] as const) : []),
    ]),
    usualQtyMilli: usualQtyFor(usual, unit),
    position,
  };
}
