/**
 * Applies spoken fixes to a draft ("rice okati", "sompu add cheyyi", "oil theeseyi", "pappu rate 150").
 * A quantity change keeps the line's current rate while the unit stays the same; a spoken rate is
 * taken as given and clears the rate flags. A price said in the order is kept the same way (see
 * `withSaidQty`) and is replaced by a spoken rate. Positions are renumbered 0..n-1 afterwards.
 * `set_qty` replaces a line's quantity; `add` on an item already on the bill goes on top of it in the
 * line's unit ("rice inko okati"), as in reconcile, and replaces it only when said in a unit that
 * cannot be converted to the line's.
 *
 * A line kept as said (no catalogue item, "MTR Sambar") is changed the same way, found by the name
 * it carries on the bill: its quantity, its rate (for this bill only: there is no list to save it
 * to) and its removal. Nothing prices it but a rate said for it, so in a new unit its rate goes.
 */
import { lineAmountPaise, qtyToMilli } from "@/lib/money";
import { PRICE_FLAGS } from "./flags";
import { buildLine, lineNameKey, qtyInUnit, reviewLine, unknownRequest } from "./line";
import { usualFor, type DraftContext } from "./pricing";
import { dropSaidPrice, withSaidQty } from "./said-price";
import type { DraftLine, FixOp, LineFlag, Unit } from "./types";

/** Applies fixes in order and renumbers positions. Ops on items not on the draft add them. */
export function applyFixOps(lines: DraftLine[], ops: FixOp[], ctx: DraftContext): DraftLine[] {
  const fixed = ops.reduce((draft, op) => applyOne(draft, op, ctx), lines);
  return fixed.map((line, position) => ({ ...line, position }));
}

const milliOf = (qty: number | null): number | null => (qty === null ? null : qtyToMilli(qty));

/** True for a line kept as said under `name`. A blank name matches nothing. */
const isSaidLine = (line: DraftLine, name: string): boolean =>
  line.itemId === null && lineNameKey(name) !== "" && lineNameKey(line.heardText) === lineNameKey(name);

function applyOne(draft: DraftLine[], op: FixOp, ctx: DraftContext): DraftLine[] {
  switch (op.op) {
    case "remove":
      return op.itemId === null
        ? draft.filter((line) => !isSaidLine(line, op.lineName))
        : draft.filter((line) => line.itemId !== op.itemId);
    case "set_rate":
      return draft.map((line) =>
        (op.itemId === null ? isSaidLine(line, op.lineName) : line.itemId === op.itemId)
          ? withRate(line, op.ratePaise, ctx, [])
          : line,
      );
    case "set_qty":
      return op.itemId === null
        ? draft.map((line) =>
            isSaidLine(line, op.lineName) ? saidLineQty(line, qtyToMilli(op.qty), op.unit, ctx) : line,
          )
        : setQty(draft, op.itemId, milliOf(op.qty), op.unit, op.heard, 1, ctx);
    case "add": {
      if (op.itemId === null) {
        // "one more MTR Sambar": more of a line already kept as said goes on top of it. The name is
        // tried whole first, so a line named with a number ("Dettol 500 ml") is found as it is named.
        const named = draft.find((line) => isSaidLine(line, op.name ?? ""));
        const request = unknownRequest(op.name ?? op.heard, milliOf(op.qty), op.unit, op.confidence);
        const same = named ?? draft.find((line) => isSaidLine(line, request.heard));
        if (same) {
          const more = named ? milliOf(op.qty) : request.qtyMilli;
          const unit = named ? op.unit : request.unit;
          if (more === null) return draft;
          const added = qtyInUnit(more, unit ?? same.unit, same.unit);
          const next =
            added === null
              ? saidLineQty(same, more, unit, ctx)
              : saidLineQty(same, same.qtyMilli + added, same.unit, ctx);
          return draft.map((line) => (line === same ? next : line));
        }
        return [...draft, buildLine(request, ctx, draft.length)];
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

/**
 * A new quantity (and unit) for a line kept as said. In the same unit its rate stays, and a price
 * said in the order is scaled as said; in another unit the rate goes with the unit it was for, grams
 * and kilos excepted (the quantity is converted instead and the line keeps its unit and rate).
 */
function saidLineQty(line: DraftLine, qtyMilli: number, unit: Unit | null, ctx: DraftContext): DraftLine {
  const converted = unit === null ? qtyMilli : qtyInUnit(qtyMilli, unit, line.unit);
  if (converted !== null) return review(withSaidQty(line, converted), ctx);
  const dropped = dropSaidPrice(line);
  return review(
    {
      ...dropped,
      qtyMilli,
      unit: unit ?? line.unit,
      ratePaise: null,
      amountPaise: 0,
      flags: dropped.flags.filter((flag) => !PRICE_FLAGS.includes(flag)),
    },
    ctx,
  );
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
