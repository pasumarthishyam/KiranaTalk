/**
 * The four structured outputs the language model returns (spec 7.3), snake_case on the wire,
 * and mappers to the engine's camelCase types.
 *
 * Schema style follows the Structured Outputs limits: objects at the root, `nullable()` (sent as
 * `anyOf` with null), enums, no `minimum`/`maximum`/length keywords and no `oneOf`. Range checks
 * (confidence 0..1, positive quantities, real catalogue ids) happen in the mappers instead, so a
 * slightly-off value is corrected rather than failing the whole answer (a said price out of range
 * is dropped, not failed).
 */
import { z } from "zod";

import { unknownRequest } from "@/engine/line";
import { isUsableSaidPrice } from "@/engine/said-price";
import {
  LINE_ACTIONS,
  SAID_BASES,
  UNITS,
  type CatalogueItem,
  type ExtractedLine,
  type ExtractResult,
  type FixOp,
  type FixTarget,
  type InterpretFixInput,
  type RateUpdate,
  type SaidPrice,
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
      price: z
        .object({
          rupees: z
            .number()
            .describe(
              'The price in rupees exactly as spoken for this item in this order ("veyyi" = 1000, "80 rupees" = 80). Copied, never calculated, divided or multiplied.',
            ),
          per: z
            .enum(SAID_BASES)
            .describe(
              'unit: a word says it is the price of one unit ("kilo ki 80", "oka packet veyyi rupayalu", "80 per kg", "1000 each"), or the unit is named again just before the price ("oil 3 packets, packet 140"). line: a word says it is the price of the whole quantity ("3 packets total 400"). unsaid: no word says which ("maida ara kilo 80 rupees", "paav kilo 30", "100 grams 20"); the quantity said with it goes in qty and unit, and the price is never turned into a per-kilo or per-unit price.',
            ),
          unit: unit.describe(
            'For a per-unit price, the unit it is for ("kilo ki 80" -> kg, "packet ki 1000" -> packet, "packet 140" -> packet). Null for a line or unsaid price: the unit of the quantity is not the unit of the price.',
          ),
        })
        .nullable()
        .describe("A price said for this item in this order, or null when none was said. Never invent one."),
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
      line: z
        .number()
        .nullable()
        .describe(
          "The number of the draft line this fix changes (first column of the draft lines), or null when the item is not on the draft yet.",
        ),
      item_id: itemId,
      name: z
        .string()
        .nullable()
        .describe(
          'For add with item_id null and line null: the name of the new item alone, as said and in its original script ("Maggi"), without quantity, price or words like "add". Otherwise null.',
        ),
      qty: z
        .number()
        .nullable()
        .describe("For set_qty: the new quantity. For add: the quantity to add, as spoken. Otherwise null."),
      unit,
      rate: z
        .number()
        .nullable()
        .describe(
          "For set_rate: the rate in rupees exactly as spoken. For add: the rate per unit said together with the new item, when one was said. Otherwise null.",
        ),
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

/** A said price in paise, kept only when it is above zero and at most `MAX_SAID_PAISE` (else a mishearing). */
function toSaidPrice(price: OrderOutput["lines"][number]["price"]): SaidPrice | null {
  if (price === null) return null;
  const paise = rupeesToPaise(price.rupees);
  if (paise === null) return null;
  const said: SaidPrice = { paise, basis: price.per, unit: price.unit };
  return isUsableSaidPrice(said) ? said : null;
}

/** Order output to engine lines; an id not in the catalogue becomes null with confidence 0. */
export function toExtractResult(output: OrderOutput, catalogue: readonly CatalogueItem[]): ExtractResult {
  const ids = knownIds(catalogue);
  return {
    relativeToUsual: output.relative_to_usual,
    lines: output.lines.map((line): ExtractedLine => {
      const id = checkId(line.item_id, ids);
      const invented = line.item_id !== null && id === null;
      const price = toSaidPrice(line.price);
      return {
        itemId: id,
        heard: clean(line.heard),
        qty: positiveOrNull(line.qty),
        unit: line.unit,
        confidence: invented ? 0 : clampConfidence(line.confidence),
        action: line.action,
        ...(price ? { price } : {}),
      };
    }),
    unmatched: output.unmatched.map(clean).filter(Boolean),
  };
}

type FixDraft = InterpretFixInput["draft"];

/**
 * What a fix points at. A real catalogue id that is on the draft wins: it is checked against the
 * catalogue and names one line. Otherwise the draft line the fix numbers wins when that line is kept
 * as said (it has no catalogue item to go by) or when no real id came with it; otherwise the
 * catalogue id. Null when the fix names neither.
 */
function fixTarget(fix: FixOutput["fixes"][number], draft: FixDraft, ids: Set<number>): FixTarget | null {
  const id = checkId(fix.item_id, ids);
  const at = fix.line !== null && Number.isInteger(fix.line) ? fix.line - 1 : -1;
  const line = draft[at];
  const idOnDraft = id !== null && draft.some((other) => other.itemId === id);
  if (line && !idOnDraft && (line.itemId === null || id === null)) {
    if (line.itemId !== null) return { itemId: line.itemId };
    const lineName = clean(line.heardText);
    return lineName === "" ? null : { itemId: null, lineName };
  }
  return id === null ? null : { itemId: id };
}

/** A spoken rate in paise, or null when none was said or it is not above zero. */
function ratePaiseOf(rate: number | null): number | null {
  const paise = rate === null ? null : rupeesToPaise(rate);
  return paise !== null && paise > 0 ? paise : null;
}

/**
 * Fixes to the engine's operations. A fix reaches its line through the draft line number or the
 * catalogue id (`fixTarget`), so a line kept as said ("MTR Sambar", not in the shop's list) can be
 * changed like any other. set_qty, remove and set_rate that point at nothing are dropped. An `add`
 * that points at nothing is a new line kept as said, under the name given for it; a rate said with
 * an `add` follows it as its own set_rate. A set_qty for an item on neither the draft nor the
 * catalogue, given with a name, is taken as that `add`.
 */
export function toFixOps(
  output: FixOutput,
  catalogue: readonly CatalogueItem[],
  draft: FixDraft = [],
): FixOp[] {
  const ids = knownIds(catalogue);
  const ops: FixOp[] = [];
  for (const fix of output.fixes) {
    const target = fixTarget(fix, draft, ids);
    const text = clean(fix.heard);
    const qty = positiveOrNull(fix.qty);
    const ratePaise = ratePaiseOf(fix.rate);
    const newName = clean(fix.name ?? "");
    const asAdd = fix.op === "add" || (fix.op === "set_qty" && target === null && newName !== "");
    if (asAdd) {
      if (target !== null && target.itemId !== null) {
        ops.push({
          op: "add",
          itemId: target.itemId,
          qty,
          unit: fix.unit,
          heard: text,
          confidence: clampConfidence(fix.confidence),
        });
        if (ratePaise !== null) ops.push({ op: "set_rate", itemId: target.itemId, ratePaise, heard: text });
        continue;
      }
      // Not in the catalogue: more of a line kept as said, or a new one under the name as said.
      // A line already on the draft keeps its name as it is ("Dettol 500 ml"); a new one is named as
      // the engine will name it, so the rate said with it finds the line the add makes.
      const invented = fix.item_id !== null;
      const lineName =
        target?.lineName ?? unknownRequest(newName === "" ? text : newName, null, null, 0).heard;
      if (lineName === "") continue;
      ops.push({
        op: "add",
        itemId: null,
        qty,
        unit: fix.unit,
        heard: text,
        confidence: target !== null ? 1 : invented ? 0 : clampConfidence(fix.confidence),
        name: lineName,
      });
      if (ratePaise !== null) ops.push({ op: "set_rate", itemId: null, lineName, ratePaise, heard: text });
      continue;
    }
    if (target === null) continue;
    switch (fix.op) {
      case "set_qty":
        if (qty !== null) ops.push({ ...target, op: "set_qty", qty, unit: fix.unit, heard: text });
        break;
      case "remove":
        ops.push({ ...target, op: "remove", heard: text });
        break;
      case "set_rate":
        if (ratePaise !== null) ops.push({ ...target, op: "set_rate", ratePaise, heard: text });
        break;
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
