/**
 * Applies spoken fixes to a draft ("rice okati", "sompu add cheyyi", "oil theeseyi", "pappu rate 150").
 * A quantity change keeps the line's current rate while the unit stays the same; a spoken rate is
 * taken as given and clears the rate flags. A price said in the order is kept the same way (see
 * `withSaidQty`) and is replaced by a spoken rate. Positions are renumbered 0..n-1 afterwards.
 * `set_qty` replaces a line's quantity; `add` on an item already on the bill goes on top of it in the
 * line's unit ("rice inko okati"), as in reconcile, and replaces it only when said in a unit that
 * cannot be converted to the line's.
 */
import { lineAmountPaise, qtyToMilli } from "@/lib/money";
import { PRICE_FLAGS } from "./flags";
import { buildLine, qtyInUnit, reviewLine } from "./line";
import { usualFor, type DraftContext } from "./pricing";
import { dropSaidPrice, withSaidQty } from "./said-price";
import type { DraftLine, FixOp, LineFlag, Unit } from "./types";

/** Applies fixes in order and renumbers positions. Ops on items not on the draft add them. */
export function applyFixOps(lines: DraftLine[], ops: FixOp[], ctx: DraftContext): DraftLine[] {
  const fixed = ops.reduce((draft, op) => applyOne(draft, op, ctx), lines);
  return fixed.map((line, position) => ({ ...line, position }));
}

const milliOf = (qty: number | null): number | null => (qty === null ? null : qtyToMilli(qty));

function applyOne(draft: DraftLine[], op: FixOp, ctx: DraftContext): DraftLine[] {
  switch (op.op) {
    case "remove":
      return draft.filter((line) => line.itemId !== op.itemId);
    case "set_rate":
      return draft.map((line) => (line.itemId === op.itemId ? withRate(line, op.ratePaise, ctx, []) : line));
    case "set_qty":
      return setQty(draft, op.itemId, milliOf(op.qty), op.unit, op.heard, 1, ctx);
    case "add": {
      if (op.itemId === null) {
        return [
          ...draft,
          buildLine(
            {
              itemId: null,
              heard: op.heard,
              qtyMilli: milliOf(op.qty),
              unit: op.unit,
              confidence: op.confidence,
              fromUsual: false,
            },
            ctx,
            draft.length,
          ),
        ];
      }
      const existing = draft.find((line) => line.itemId === op.itemId);
      if (!existing) return setQty(draft, op.itemId, milliOf(op.qty), op.unit, op.heard, op.confidence, ctx);
      if (op.qty === null) return draft;
      const added = qtyInUnit(qtyToMilli(op.qty), op.unit ?? existing.unit, existing.unit);
      if (added === null) return setQty(draft, op.itemId, qtyToMilli(op.qty), op.unit, op.heard, 1, ctx);
      return setQty(draft, op.itemId, existing.qtyMilli + added, existing.unit, op.heard, 1, ctx);
    }
  }
}

function setQty(
  draft: DraftLine[],
  itemId: number,
  qtyMilli: number | null,
  unit: Unit | null,
  heard: string,
  confidence: number,
  ctx: DraftContext,
): DraftLine[] {
  const at = draft.findIndex((line) => line.itemId === itemId);
  const existing = draft[at];
  if (!existing)
    return [
      ...draft,
      buildLine({ itemId, heard, qtyMilli, unit, confidence, fromUsual: false }, ctx, draft.length),
    ];
  const rebuilt = buildLine(
    {
      itemId,
      heard: existing.heardText,
      qtyMilli,
      unit: unit ?? existing.unit,
      confidence: existing.confidence,
      fromUsual: false,
    },
    ctx,
    existing.position,
  );
  const sameUnit = rebuilt.unit === existing.unit;
  const priceFlags = existing.flags.filter((flag) => PRICE_FLAGS.includes(flag));
  let next = rebuilt;
  if (sameUnit && existing.saidPrice) {
    // A said price stays with its line as said: "₹80 for the half kilo" is ₹160 for 1 kg.
    const said = withSaidQty(existing, rebuilt.qtyMilli);
    next = review(
      {
        ...said,
        flags: [
          ...rebuilt.flags.filter((flag) => !PRICE_FLAGS.includes(flag)),
          ...said.flags.filter((flag) => PRICE_FLAGS.includes(flag)),
        ],
      },
      ctx,
    );
  } else if (sameUnit && existing.ratePaise !== null) {
    next = withRate(rebuilt, existing.ratePaise, ctx, priceFlags);
  }
  return draft.map((line, index) => (index === at ? next : line));
}

/** Recomputes the quantity flags of an edited line against the buyer's usual row. */
function review(line: DraftLine, ctx: DraftContext): DraftLine {
  return reviewLine(line, line.itemId === null ? undefined : usualFor(ctx.buyer, line.itemId), false);
}

/**
 * Sets a line's rate, recomputing its amount and the flags that depend on it. A rate set this way
 * replaces a price said in the order, so the line loses its `saidPrice`.
 */
function withRate(
  line: DraftLine,
  ratePaise: number | null,
  ctx: DraftContext,
  priceFlags: readonly LineFlag[],
): DraftLine {
  return review(
    {
      ...dropSaidPrice(line),
      ratePaise,
      amountPaise: lineAmountPaise(line.qtyMilli, ratePaise),
      flags: [...line.flags.filter((flag) => !PRICE_FLAGS.includes(flag)), ...priceFlags],
    },
    ctx,
  );
}
