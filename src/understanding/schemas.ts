/**
 * The four structured outputs the language model returns (spec 7.3), snake_case on the wire,
 * and mappers to the engine's camelCase types.
 *
 * Schema style follows the Structured Outputs limits: objects at the root, `nullable()` (sent as
 * `anyOf` with null), enums, no `minimum`/`maximum`/length keywords and no `oneOf`. Range checks
 * (confidence 0..1, positive quantities, real catalogue ids) happen in the mappers instead, so a
 * slightly-off value is corrected rather than failing the whole answer.
 */
import { z } from "zod";

import {
  LINE_ACTIONS,
  UNITS,
  type CatalogueItem,
  type ExtractResult,
  type FixOp,
  type RateUpdate,
  type SpokenCatalogueItem,
} from "@/engine/types";
import { rupeesToPaise } from "@/lib/money";

const itemId = z
  .number()
  .nullable()
  .describe(
    "A catalogue id from the list, or null when no catalogue item clearly matches. Never invent an id.",
  );
const unit = z.enum(UNITS).nullable().describe("Unit as spoken, or null when none was said.");
const heard = z.string().describe("The words exactly as heard or typed, in their original script.");
const confidence = z.number().describe("How sure the match is, from 0 to 1.");

export const OrderOutputSchema = z.object({
  relative_to_usual: z
    .boolean()
    .describe(
      'True when the order is given as changes to the usual list, e.g. "same as last time, rice one".',
    ),
  lines: z.array(
    z.object({
      item_id: itemId,
      heard,
      qty: z
        .number()
        .nullable()
        .describe("Quantity as spoken (1.5 for one and a half), or null when none was said."),
      unit,
      confidence,
      action: z
        .enum(LINE_ACTIONS)
        .describe("set: this quantity; add: on top of the usual; remove: leave it out."),
    }),
  ),
  unmatched: z
    .array(z.string())
    .describe("Words that sounded like an item but matched nothing in the catalogue."),
});

export const FIX_OPS = ["set_qty", "add", "remove", "set_rate"] as const;

/** A flat object per fix keeps the grammar simple; the mapper turns it into the engine's union. */
export const FixOutputSchema = z.object({
  fixes: z.array(
    z.object({
      op: z.enum(FIX_OPS),
      item_id: itemId,
      qty: z.number().nullable().describe("For set_qty and add: the new quantity as spoken. Otherwise null."),
      unit,
      rate: z
        .number()
        .nullable()
        .describe("For set_rate only: the rate in rupees exactly as spoken. Otherwise null."),
      heard,
      confidence,
    }),
  ),
});

export const RatesOutputSchema = z.object({
  rates: z.array(
    z.object({
      item_id: itemId,
      rate: z
        .number()
        .nullable()
        .describe("The rate in rupees exactly as spoken, per unit. Never calculated."),
      unit,
      heard,
    }),
  ),
});

export const CatalogueItemsOutputSchema = z.object({
  items: z.array(
    z.object({
      item_id: itemId.describe(
        "The starter-catalogue id when it is clearly the same item, else null for a new item.",
      ),
      name: z.string().describe("The item name as spoken, in its original script."),
      unit,
      rate: z.number().nullable().describe("The rate in rupees exactly as spoken, or null."),
      confidence,
    }),
  ),
});

export type OrderOutput = z.infer<typeof OrderOutputSchema>;
export type FixOutput = z.infer<typeof FixOutputSchema>;
export type RatesOutput = z.infer<typeof RatesOutputSchema>;
export type CatalogueItemsOutput = z.infer<typeof CatalogueItemsOutputSchema>;

/* ------------------------------------------------------------------------------------------ */
/* Mappers                                                                                     */
/* ------------------------------------------------------------------------------------------ */

function knownIds(catalogue: readonly CatalogueItem[]): Set<number> {
  return new Set(catalogue.map((item) => item.id));
}

/** A model-supplied id is trusted only when it is an integer that exists in the catalogue. */
function checkId(id: number | null, ids: Set<number>): number | null {
  return id !== null && Number.isInteger(id) && ids.has(id) ? id : null;
}

function clampConfidence(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function positiveOrNull(value: number | null): number | null {
  return value !== null && Number.isFinite(value) && value > 0 ? value : null;
}

const clean = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Order output to engine lines; an id not in the catalogue becomes null with confidence 0. */
export function toExtractResult(output: OrderOutput, catalogue: readonly CatalogueItem[]): ExtractResult {
  const ids = knownIds(catalogue);
  return {
    relativeToUsual: output.relative_to_usual,
    lines: output.lines.map((line) => {
      const id = checkId(line.item_id, ids);
      const invented = line.item_id !== null && id === null;
      return {
        itemId: id,
        heard: clean(line.heard),
        qty: positiveOrNull(line.qty),
        unit: line.unit,
        confidence: invented ? 0 : clampConfidence(line.confidence),
        action: line.action,
      };
    }),
    unmatched: output.unmatched.map(clean).filter(Boolean),
  };
}

/**
 * Fixes that must name an item (set_qty, remove, set_rate) are dropped when the id is not real;
 * an `add` with an unknown id stays as an unmatched line (null id, confidence 0) for the retailer.
 */
export function toFixOps(output: FixOutput, catalogue: readonly CatalogueItem[]): FixOp[] {
  const ids = knownIds(catalogue);
  const ops: FixOp[] = [];
  for (const fix of output.fixes) {
    const id = checkId(fix.item_id, ids);
    const text = clean(fix.heard);
    switch (fix.op) {
      case "set_qty": {
        const qty = positiveOrNull(fix.qty);
        if (id !== null && qty !== null)
          ops.push({ op: "set_qty", itemId: id, qty, unit: fix.unit, heard: text });
        break;
      }
      case "add": {
        const invented = fix.item_id !== null && id === null;
        ops.push({
          op: "add",
          itemId: id,
          qty: positiveOrNull(fix.qty),
          unit: fix.unit,
          heard: text,
          confidence: invented ? 0 : clampConfidence(fix.confidence),
        });
        break;
      }
      case "remove":
        if (id !== null) ops.push({ op: "remove", itemId: id, heard: text });
        break;
      case "set_rate": {
        const ratePaise = fix.rate === null ? null : rupeesToPaise(fix.rate);
        if (id !== null && ratePaise !== null && ratePaise > 0) {
          ops.push({ op: "set_rate", itemId: id, ratePaise, heard: text });
        }
        break;
      }
    }
  }
  return ops;
}

/** Rate updates need a real item and a positive rate; anything else is dropped. */
export function toRateUpdates(output: RatesOutput, catalogue: readonly CatalogueItem[]): RateUpdate[] {
  const ids = knownIds(catalogue);
  const updates: RateUpdate[] = [];
  for (const rate of output.rates) {
    const id = checkId(rate.item_id, ids);
    const ratePaise = rate.rate === null ? null : rupeesToPaise(rate.rate);
    if (id === null || ratePaise === null || ratePaise <= 0) continue;
    updates.push({ itemId: id, ratePaise, unit: rate.unit, heard: clean(rate.heard) });
  }
  return updates;
}

/** Onboarding output to engine items; invented ids become new items (null id, confidence 0). */
export function toSpokenCatalogueItems(
  output: CatalogueItemsOutput,
  catalogue: readonly CatalogueItem[],
): SpokenCatalogueItem[] {
  const ids = knownIds(catalogue);
  return output.items
    .map((item) => {
      const id = checkId(item.item_id, ids);
      const invented = item.item_id !== null && id === null;
      const ratePaise = item.rate === null ? null : rupeesToPaise(item.rate);
      return {
        itemId: id,
        name: clean(item.name),
        unit: item.unit,
        ratePaise: ratePaise !== null && ratePaise > 0 ? ratePaise : null,
        confidence: invented ? 0 : clampConfidence(item.confidence),
      };
    })
    .filter((item) => item.name.length > 0);
}
