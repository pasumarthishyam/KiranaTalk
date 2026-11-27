/**
 * Applies spoken fixes to a draft ("rice okati", "sompu add cheyyi", "oil theeseyi", "pappu rate 150").
 * A quantity change keeps the line's current rate while the unit stays the same; a spoken rate is
 * taken as given and clears the rate flags. Positions are renumbered 0..n-1 afterwards.
 */
import { lineAmountPaise, qtyToMilli } from "@/lib/money";
import { buildLine, reviewFlags } from "./line";
import { PRICE_FLAGS, sortFlags, usualFor, type DraftContext } from "./pricing";
import type { DraftLine, FixOp, LineFlag, Unit } from "./types";

/** Applies fixes in order and renumbers positions. Ops on items not on the draft add them. */
export function applyFixOps(lines: DraftLine[], ops: FixOp[], ctx: DraftContext): DraftLine[] {
  const fixed = ops.reduce((draft, op) => applyOne(draft, op, ctx), lines);
  return fixed.map((line, position) => ({ ...line, position }));
}

function applyOne(draft: DraftLine[], op: FixOp, ctx: DraftContext): DraftLine[] {
  switch (op.op) {
    case "remove":
      return draft.filter((line) => line.itemId !== op.itemId);
    case "set_rate":
      return draft.map((line) => (line.itemId === op.itemId ? withRate(line, op.ratePaise, ctx, []) : line));
    case "set_qty":
      return setQty(draft, op.itemId, op.qty, op.unit, op.heard, 1, ctx);
    case "add":
      if (op.itemId === null) {
        const qtyMilli = op.qty === null ? null : qtyToMilli(op.qty);
        return [
          ...draft,
          buildLine(
            {
              itemId: null,
              heard: op.heard,
              qtyMilli,
              unit: op.unit,
              confidence: op.confidence,
              fromUsual: false,
            },
            ctx,
            draft.length,
          ),
        ];
      }
      if (op.qty === null && draft.some((line) => line.itemId === op.itemId)) return draft;
      return setQty(draft, op.itemId, op.qty, op.unit, op.heard, op.confidence, ctx);
  }
}

function setQty(
  draft: DraftLine[],
  itemId: number,
  qty: number | null,
  unit: Unit | null,
  heard: string,
  confidence: number,
  ctx: DraftContext,
): DraftLine[] {
  const qtyMilli = qty === null ? null : qtyToMilli(qty);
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
  const keepRate = rebuilt.unit === existing.unit && existing.ratePaise !== null;
  const next = keepRate
    ? withRate(
        rebuilt,
        existing.ratePaise,
        ctx,
        existing.flags.filter((flag) => PRICE_FLAGS.includes(flag)),
      )
    : rebuilt;
  return draft.map((line, index) => (index === at ? next : line));
}

/** Sets a line's rate, recomputing its amount and the flags that depend on it. */
function withRate(
  line: DraftLine,
  ratePaise: number | null,
  ctx: DraftContext,
  priceFlags: readonly LineFlag[],
): DraftLine {
  const amountPaise = lineAmountPaise(line.qtyMilli, ratePaise);
  const usual = line.itemId === null ? undefined : usualFor(ctx.buyer, line.itemId);
  const assumed = line.flags.includes("qty_assumed");
  const review = reviewFlags({ qtyMilli: line.qtyMilli, unit: line.unit, amountPaise }, usual, assumed);
  return {
    ...line,
    ratePaise,
    amountPaise,
    flags: sortFlags([...review, ...priceFlags, ...(assumed ? (["qty_assumed"] as const) : [])]),
  };
}
