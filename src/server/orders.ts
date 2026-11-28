import { and, count, eq, gte, type SQL } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import {
  buyerItems,
  corrections,
  items,
  orders,
  type CorrectionField,
  type OrderLineRow,
  type OrderSource,
  type OrderStatus,
} from "@/db/schema";
import type { SeedSample } from "@/db/seed-data";
import {
  applyFixOps,
  buildDraft,
  computeTotals,
  detectLanguage,
  learnFromOrder,
  priceLines,
  reviewLine,
  suggestBuyers,
} from "@/engine";
import { usualFor } from "@/engine/pricing";
import type {
  BuyerContext,
  CatalogueItem,
  DraftLine,
  ExtractResult,
  FixOp,
  Lang,
  SpeechProviderName,
  UsualItem,
  UsualUpdate,
} from "@/engine/types";
import type { OrderWithSuggestions, VoiceFixResult } from "@/lib/api-client";
import type { BuyerSuggestionDTO, LineEdit, OrderDTO, OrderSummaryDTO } from "@/lib/api-types";
import { getEnv } from "@/lib/env";
import { AppError, isAppError } from "@/lib/errors";
import { lineAmountPaise } from "@/lib/money";
import { allBuyerContexts, buyerContext, createBuyer, listBuyers } from "./buyers";
import { addAlias, catalogueMap, loadCatalogue, mostOrderedItemNames, setShopRate } from "./catalogue";
import { getOrderRow, listLanguage, newestFirst, saveNewDraft, toOrderDTO, toOrderSummaries } from "./drafts";
import { lineName, matchLines, readLineRows, replaceLines, rowToDraft, syncLines } from "./lines";
import { getProviders } from "./providers";
import { getSample, sampleBuyerId, sampleForTranscript } from "./samples";
import { getShop } from "./shop";
import { istDayStart } from "./time";

/** The order pipeline (spec 7.1) and every change to a draft. */

export type CreateOrderInput =
  | { kind: "sample"; sampleId: string }
  | { kind: "text"; text: string; buyerId?: number | null }
  | { kind: "transcript"; transcript: string; source: "mic"; buyerId?: number | null }
  | { kind: "audio"; filePath: string; source: "voice_note" | "call" | "mic"; buyerId?: number | null };

export type { OrderWithSuggestions, VoiceFixResult };

export type BuyerTarget = { buyerId: number | null } | { newBuyerName: string };

export type VoiceInput = { transcript: string } | { filePath: string };

const MAX_SUGGESTIONS = 6;
const MAX_KEYTERMS = 50;
const STATUS_ORDER: OrderStatus[] = ["draft", "sent", "confirmed", "packed"];

interface EngineOptions {
  catalogue: CatalogueItem[];
  buyer?: BuyerContext;
  now: number;
  staleDays: number;
}

function engineOptions(db: Db, buyerId: number | null, now = Date.now()): EngineOptions {
  return {
    catalogue: loadCatalogue(db),
    buyer: buyerId === null ? undefined : buyerContext(buyerId, db),
    now,
    staleDays: getEnv().rateStaleDays,
  };
}

/** Words to bias speech recognition: the buyer's usual items, else what the shop sells most. */
export function keytermsFor(buyerId: number | null, db: Db = getDb()): string[] {
  if (buyerId === null) return mostOrderedItemNames(MAX_KEYTERMS, db);
  const lang = getShop(db).language;
  const byId = catalogueMap(loadCatalogue(db));
  return buyerContext(buyerId, db)
    .usual.map((usual) => byId.get(usual.itemId))
    .filter((item): item is CatalogueItem => item !== undefined)
    .slice(0, MAX_KEYTERMS)
    .map((item) => lineName(item.id, item.nameEn, byId, lang));
}

/**
 * Transcribes an uploaded file in `lang` (default: the shop's language), or in whatever language
 * is spoken when `lang` is "auto"; `lang` in the answer is the one heard, when the provider says.
 * Typed errors (KEY_NOT_SET and so on) pass through untouched.
 */
export async function transcribeFile(
  filePath: string,
  keyterms: string[],
  db: Db = getDb(),
  lang: Lang | "auto" = getShop(db).language,
): Promise<{ text: string; speechProvider: SpeechProviderName; lang: Lang | null }> {
  const { speech } = getProviders();
  try {
    const heard = await speech.transcribe(filePath, { lang, keyterms: keyterms.slice(0, MAX_KEYTERMS) });
    return { text: heard.text.trim(), speechProvider: speech.name, lang: heard.lang ?? null };
  } catch (error) {
    if (isAppError(error)) throw error;
    console.error("[speech] transcription failed", error);
    throw new AppError("SPEECH_FAILED", "Could not transcribe the recording.");
  }
}

/** The text of a spoken input: the transcript as sent, or the recording transcribed in `lang`. */
export async function readVoiceInput(
  input: VoiceInput,
  keyterms: () => string[],
  db: Db = getDb(),
  lang?: Lang,
): Promise<string> {
  const text =
    "transcript" in input
      ? input.transcript.trim()
      : (await transcribeFile(input.filePath, keyterms(), db, lang)).text;
  if (text === "") throw new AppError("NOTHING_HEARD", "Nothing was heard.");
  return text;
}

function draftFromExtract(extract: ExtractResult, options: EngineOptions): DraftLine[] {
  return buildDraft({ extract, ...options });
}

function assertDraft(status: OrderStatus): void {
  if (status !== "draft") throw new AppError("INVALID_INPUT", "Only a draft bill can be changed.");
}

// ---------------------------------------------------------------------------------------------
// Suggestions

function itemIdsOf(lines: { itemId: number | null }[]): number[] {
  return [...new Set(lines.map((line) => line.itemId).filter((id): id is number => id !== null))];
}

/**
 * "Whose order?": buyers whose usual list overlaps this order, best first, then recent buyers.
 * `preferred` (the order's buyer, or a sample's expected buyer) always comes first.
 */
export function buyerSuggestions(
  itemIds: number[],
  preferred: number | null,
  db: Db = getDb(),
): BuyerSuggestionDTO[] {
  const contexts = allBuyerContexts(db);
  const byId = new Map(contexts.map((context) => [context.buyerId, context]));
  const scores = new Map<number, number>();
  const matched = new Map<number, number>();
  for (const suggestion of suggestBuyers(itemIds, contexts)) {
    matched.set(suggestion.buyerId, suggestion.matchedCount);
    if (suggestion.score > 0) scores.set(suggestion.buyerId, suggestion.score);
  }
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([id]) => id);
  const recent = listBuyers(db).map((buyer) => buyer.id);
  const ordered = [...(preferred === null ? [] : [preferred]), ...ranked, ...recent];
  const seen = new Set<number>();
  const result: BuyerSuggestionDTO[] = [];
  for (const id of ordered) {
    const context = byId.get(id);
    if (!context || seen.has(id)) continue;
    seen.add(id);
    result.push({
      id,
      name: context.name,
      score: scores.get(id) ?? 0,
      usualCount: context.usual.length,
      matchedCount: matched.get(id) ?? 0,
    });
    if (result.length === MAX_SUGGESTIONS) break;
  }
  return result;
}

function withSuggestions(orderId: number, preferred: number | null, db: Db): OrderWithSuggestions {
  const order = toOrderDTO(getOrderRow(orderId, db), db);
  return { order, suggestions: buyerSuggestions(itemIdsOf(order.lines), order.buyer?.id ?? preferred, db) };
}

// ---------------------------------------------------------------------------------------------
// Create and read

export async function createOrder(input: CreateOrderInput, db: Db = getDb()): Promise<OrderWithSuggestions> {
  const started = Date.now();
  const shop = getShop(db);
  const buyerId = input.kind === "sample" ? null : (input.buyerId ?? null);
  // Fail on an unknown buyer before spending a transcription on it.
  const buyer = buyerId === null ? undefined : buyerContext(buyerId, db);

  let transcript: string;
  let speechProvider: SpeechProviderName;
  let source: OrderSource;
  let audioPath: string | null = null;
  let sample: SeedSample | null = null;
  /** The language the input itself is known to be in: a sample's, or the one the recording was heard in. */
  let spoken: Lang | null = null;

  switch (input.kind) {
    case "sample":
      sample = getSample(input.sampleId);
      transcript = sample.transcript;
      spoken = sample.language;
      speechProvider = sample.kind === "text" ? "none" : "fixture";
      source = "sample";
      break;
    case "text":
      transcript = input.text;
      speechProvider = "none";
      source = "text";
      break;
    case "transcript":
      transcript = input.transcript;
      speechProvider = "browser";
      source = "mic";
      break;
    case "audio": {
      audioPath = input.filePath;
      source = input.source;
      // The buyer may speak another language than the app is set to, so the language is detected.
      const heard = await transcribeFile(input.filePath, keytermsFor(buyerId, db), db, "auto");
      transcript = heard.text;
      spoken = heard.lang;
      speechProvider = heard.speechProvider;
      break;
    }
  }

  transcript = transcript.trim();
  if (transcript === "") throw new AppError("NOTHING_HEARD", "Nothing was heard.");

  // The list and the bill are written in the language of the order, not the one the app is set to.
  const language = spoken ?? detectLanguage(transcript);
  const options = engineOptions(db, buyerId);
  const { understanding } = getProviders();
  const { value: extract, providerUsed } = await understanding.extractOrder({
    text: transcript,
    lang: language ?? shop.language,
    catalogue: options.catalogue,
    buyer,
  });
  const lines = draftFromExtract(extract, { ...options, now: Date.now() });
  if (lines.length === 0 && extract.unmatched.length === 0) {
    throw new AppError("NOTHING_HEARD", "No items were found in the order.");
  }

  const orderId = saveNewDraft(
    {
      buyerId,
      source,
      audioPath,
      transcript,
      extract,
      language,
      lines,
      speechProvider,
      understandingProvider: providerUsed,
      processingMs: Date.now() - started,
    },
    db,
  );
  const preferred = sample ? sampleBuyerId(sample, db) : null;
  return withSuggestions(orderId, preferred, db);
}

export function getOrder(orderId: number, db: Db = getDb()): OrderWithSuggestions {
  const row = getOrderRow(orderId, db);
  let preferred: number | null = null;
  if (row.buyerId === null && row.source === "sample") {
    const sample = sampleForTranscript(row.transcript);
    preferred = sample ? sampleBuyerId(sample, db) : null;
  }
  return withSuggestions(orderId, preferred, db);
}

export function listOrders(
  options: { scope: "today" | "all"; buyerId?: number | null } = { scope: "today" },
  db: Db = getDb(),
  now: number = Date.now(),
): OrderSummaryDTO[] {
  const shop = getShop(db);
  const where: SQL[] = [eq(orders.shopId, shop.id)];
  if (options.scope === "today") where.push(gte(orders.createdAt, istDayStart(now)));
  if (options.buyerId != null) where.push(eq(orders.buyerId, options.buyerId));
  const rows = db
    .select()
    .from(orders)
    .where(and(...where))
    .orderBy(...newestFirst())
    .all();
  return toOrderSummaries(rows, db);
}

// ---------------------------------------------------------------------------------------------
// Buyer

function hasCorrections(orderId: number, db: Db): boolean {
  const row = db.select({ n: count() }).from(corrections).where(eq(corrections.orderId, orderId)).get();
  return (row?.n ?? 0) > 0;
}

/**
 * Picks (or clears) the buyer. Before any correction the lines are rebuilt from the stored
 * extract against the buyer's usual list, so "Rice 2" gets its unit and "same as yesterday"
 * becomes the full list. After a correction the retailer's edits are kept and only re-priced.
 */
export function setOrderBuyer(orderId: number, target: BuyerTarget, db: Db = getDb()): OrderWithSuggestions {
  const row = getOrderRow(orderId, db);
  assertDraft(row.status);

  // One transaction, so a failure never leaves a new buyer behind with no order.
  db.transaction(() => {
    const buyerId = "newBuyerName" in target ? createBuyer(target.newBuyerName, db).id : target.buyerId;
    if (buyerId !== null) buyerContext(buyerId, db);
    const options = engineOptions(db, buyerId);
    let lines: DraftLine[];
    if (!hasCorrections(orderId, db) && row.extract) {
      lines = draftFromExtract(row.extract, options);
      replaceLines(db, orderId, lines);
    } else {
      const before = readLineRows(db, orderId);
      const typedIds = typedRateLineIds(db, orderId);
      lines = reviewQuantities(
        keepTypedRates(
          priceLines(before.map(rowToDraft), options),
          before.map((line) => (typedIds.has(line.id) ? line.ratePaise : null)),
        ),
        options.buyer,
        [],
      );
      syncLines(db, orderId, before, lines, idsAfterPricing(before, lines));
    }
    db.update(orders)
      .set({ buyerId, totalPaise: computeTotals(lines).totalPaise })
      .where(eq(orders.id, orderId))
      .run();
  });
  return withSuggestions(orderId, null, db);
}

/**
 * Recomputes the quantity flags of priced lines (`changed`, the 5× `unclear`, `qty_assumed`, "usually
 * N") against the buyer's current usual list. `qtySet[i]` is true when the retailer set line i's
 * quantity himself in this edit. The rule itself is the engine's `reviewLine`.
 */
function reviewQuantities(
  lines: DraftLine[],
  buyer: BuyerContext | undefined,
  qtySet: boolean[],
): DraftLine[] {
  return lines.map((line, index) =>
    reviewLine(line, line.itemId === null ? undefined : usualFor(buyer, line.itemId), qtySet[index] ?? false),
  );
}

/** `priceLines` keeps lines in order; fall back to matching if it ever changes the count. */
function idsAfterPricing(before: OrderLineRow[], after: DraftLine[]): (number | null)[] {
  if (before.length === after.length) return before.map((row) => row.id);
  return matchLines(before, after);
}

// ---------------------------------------------------------------------------------------------
// Edits

interface PendingCorrection {
  /** Index into the working lines; null for a removed line. */
  entry: WorkingLine | null;
  field: CorrectionField;
  oldValue: string | null;
  newValue: string | null;
}

interface WorkingLine {
  id: number | null;
  line: DraftLine;
}

const text = (value: number | null | undefined): string | null =>
  value === null || value === undefined ? null : String(value);

/**
 * Saves a rate the retailer set on a draft line. A rate only counts for the unit it was set for
 * (engine pricing), so the rate is stored for the line's unit:
 * - "buyer": on this buyer's usual row. A row in another unit moves to the line's unit and
 *   quantity; an item new to the buyer gets a rate-only row (times ordered 0).
 * - "shop": the shop rate, and this buyer's own rate for the item in the same unit is cleared so
 *   the bill shows the rate just set. The shop holds one rate, for the item's default unit, so a
 *   rate said for another unit never overwrites it (a per-bag rate must not replace the per-kg
 *   rate every other buyer pays): the default unit only moves when the shop has no rate yet, and
 *   otherwise nothing is stored and the rate stays on this bill (`keepTypedRates`).
 * Without a buyer on the order, "buyer" behaves as "shop".
 */
function saveRate(
  db: Db,
  buyerId: number | null,
  itemId: number,
  ratePaise: number | null,
  scope: "buyer" | "shop",
  line: Pick<DraftLine, "qtyMilli" | "unit">,
  now: number,
): void {
  const lastRateAt = ratePaise === null ? null : now;
  if (scope === "buyer" && buyerId !== null) {
    const where = and(eq(buyerItems.buyerId, buyerId), eq(buyerItems.itemId, itemId));
    const existing = db.select().from(buyerItems).where(where).get();
    if (!existing) {
      db.insert(buyerItems)
        .values({
          buyerId,
          itemId,
          usualQtyMilli: line.qtyMilli,
          unit: line.unit,
          lastRatePaise: ratePaise,
          lastRateAt,
          timesOrdered: 0,
        })
        .run();
      return;
    }
    const unitMoves = existing.unit !== line.unit;
    db.update(buyerItems)
      .set({
        lastRatePaise: ratePaise,
        lastRateAt,
        ...(unitMoves ? { unit: line.unit, usualQtyMilli: line.qtyMilli } : {}),
      })
      .where(where)
      .run();
    return;
  }
  const item = db
    .select({ defaultUnit: items.defaultUnit, ratePaise: items.ratePaise })
    .from(items)
    .where(eq(items.id, itemId))
    .get();
  if (item && item.defaultUnit !== line.unit) {
    if (item.ratePaise !== null) return;
    db.update(items).set({ defaultUnit: line.unit }).where(eq(items.id, itemId)).run();
  }
  setShopRate(itemId, ratePaise, db, now);
  if (buyerId !== null) {
    db.update(buyerItems)
      .set({ lastRatePaise: null, lastRateAt: null })
      .where(
        and(eq(buyerItems.buyerId, buyerId), eq(buyerItems.itemId, itemId), eq(buyerItems.unit, line.unit)),
      )
      .run();
  }
}

/** Line ids whose rate the retailer set on this bill (a "rate" correction). */
function typedRateLineIds(db: Db, orderId: number): Set<number> {
  return new Set(
    db
      .select({ lineId: corrections.orderLineId })
      .from(corrections)
      .where(and(eq(corrections.orderId, orderId), eq(corrections.field, "rate")))
      .all()
      .map((row) => row.lineId)
      .filter((id): id is number => id !== null),
  );
}

/**
 * A rate the retailer typed on a line stays on this bill when re-pricing finds no stored rate for
 * it (a per-bag rate while the shop rate is per kg, say): re-pricing must never blank a rate he
 * set. `typed[i]` is the rate he set on `priced[i]`, or null.
 */
function keepTypedRates(priced: DraftLine[], typed: (number | null)[]): DraftLine[] {
  return priced.map((line, index) => {
    const ratePaise = typed[index] ?? null;
    if (line.ratePaise !== null || ratePaise === null || line.itemId === null) return line;
    return {
      ...line,
      ratePaise,
      amountPaise: lineAmountPaise(line.qtyMilli, ratePaise),
      flags: line.flags.filter((flag) => flag !== "rate_missing" && flag !== "rate_old"),
    };
  });
}

function writeCorrections(
  db: Db,
  orderId: number,
  pending: PendingCorrection[],
  idOf: (entry: WorkingLine) => number | null,
  now: number,
): void {
  for (const correction of pending) {
    db.insert(corrections)
      .values({
        orderId,
        orderLineId: correction.entry ? idOf(correction.entry) : null,
        field: correction.field,
        oldValue: correction.oldValue,
        newValue: correction.newValue,
        createdAt: now,
      })
      .run();
  }
}

function itemLabel(itemId: number | null, heardText: string, byId: Map<number, CatalogueItem>): string {
  const item = itemId === null ? undefined : byId.get(itemId);
  return item ? item.nameEn : heardText;
}

/** Manual edits from the draft screen. Each change writes a `corrections` row. */
export function editLines(orderId: number, edits: LineEdit[], db: Db = getDb()): OrderDTO {
  const row = getOrderRow(orderId, db);
  assertDraft(row.status);
  const shop = getShop(db);
  const now = Date.now();

  db.transaction(() => {
    const before = readLineRows(db, orderId);
    const byId = catalogueMap(loadCatalogue(db));
    const working: WorkingLine[] = before.map((line) => ({ id: line.id, line: rowToDraft(line) }));
    const typedIds = typedRateLineIds(db, orderId);
    /** Lines carrying a rate the retailer set on this bill; a new item or unit drops it. */
    const rateTyped = new Set(working.filter((entry) => entry.id !== null && typedIds.has(entry.id)));
    /** Lines whose quantity the retailer set in this edit (a new line, a quantity or a unit). */
    const qtySet = new Set<WorkingLine>();
    const pending: PendingCorrection[] = [];
    const notAvailable = Array.isArray(row.notAvailable) ? [...row.notAvailable] : [];
    const findLine = (lineId: number): WorkingLine => {
      const entry = working.find((candidate) => candidate.id === lineId);
      if (!entry) throw new AppError("NOT_FOUND", "No such line on this bill.");
      return entry;
    };
    const findItem = (itemId: number): CatalogueItem => {
      const item = byId.get(itemId);
      if (!item) throw new AppError("NOT_FOUND", "No such item.");
      return item;
    };

    for (const edit of edits) {
      if (edit.op === "add") {
        const item = findItem(edit.itemId);
        const position = working.reduce((highest, entry) => Math.max(highest, entry.line.position), -1) + 1;
        const entry: WorkingLine = {
          id: null,
          line: {
            itemId: item.id,
            heardText: "",
            qtyMilli: edit.qtyMilli,
            unit: edit.unit ?? item.defaultUnit,
            ratePaise: null,
            amountPaise: 0,
            confidence: 1,
            flags: [],
            usualQtyMilli: null,
            position,
          },
        };
        working.push(entry);
        qtySet.add(entry);
        pending.push({
          entry,
          field: "added",
          oldValue: null,
          newValue: `${item.nameEn} ${edit.qtyMilli} ${entry.line.unit}`,
        });
        continue;
      }

      if (edit.op === "addUnlisted") {
        // Not in the shop's list: the name stays as said and the rate is for this bill only.
        const position = working.reduce((highest, entry) => Math.max(highest, entry.line.position), -1) + 1;
        const ratePaise = edit.ratePaise ?? null;
        const entry: WorkingLine = {
          id: null,
          line: {
            itemId: null,
            heardText: edit.name,
            qtyMilli: edit.qtyMilli,
            unit: edit.unit,
            ratePaise,
            amountPaise: lineAmountPaise(edit.qtyMilli, ratePaise),
            confidence: 1,
            flags: [],
            usualQtyMilli: null,
            position,
          },
        };
        working.push(entry);
        qtySet.add(entry);
        pending.push({
          entry,
          field: "added",
          oldValue: null,
          newValue: `${edit.name} ${edit.qtyMilli} ${edit.unit}`,
        });
        continue;
      }

      if (edit.op === "remove") {
        const entry = findLine(edit.lineId);
        working.splice(working.indexOf(entry), 1);
        const label = itemLabel(entry.line.itemId, entry.line.heardText, byId);
        pending.push({
          entry: null,
          field: "removed",
          oldValue: label,
          newValue: edit.notAvailable ? "not_available" : null,
        });
        if (edit.notAvailable) {
          const name = lineName(
            entry.line.itemId,
            entry.line.heardText,
            byId,
            listLanguage(row, shop.language),
          );
          if (name && !notAvailable.includes(name)) notAvailable.push(name);
        }
        continue;
      }

      const entry = findLine(edit.lineId);
      const line = entry.line;
      /** A new item or unit in this edit: the line's old rate no longer applies. */
      let repriced = false;
      if (edit.itemId !== undefined && edit.itemId !== line.itemId) {
        const item = findItem(edit.itemId);
        pending.push({
          entry,
          field: "item",
          oldValue: itemLabel(line.itemId, line.heardText, byId),
          newValue: item.nameEn,
        });
        if (line.itemId === null && edit.unit === undefined) line.unit = item.defaultUnit;
        line.itemId = item.id;
        rateTyped.delete(entry);
        repriced = true;
        line.confidence = 1;
        line.flags = line.flags.filter((flag) => flag !== "unclear");
      } else if (
        edit.itemId === undefined &&
        edit.name !== undefined &&
        (line.itemId !== null || edit.name !== line.heardText)
      ) {
        // Kept as said under this name: a new name for a line not in the list, or a wrongly
        // matched line taken off its item. Its flags are worked out again from scratch below.
        pending.push({
          entry,
          field: "item",
          oldValue: itemLabel(line.itemId, line.heardText, byId),
          newValue: edit.name,
        });
        if (line.itemId !== null) {
          line.itemId = null;
          line.flags = [];
          rateTyped.delete(entry);
          repriced = true;
        }
        line.heardText = edit.name;
        line.confidence = 1;
      }
      if (edit.qtyMilli !== undefined && edit.qtyMilli !== line.qtyMilli) {
        pending.push({ entry, field: "qty", oldValue: text(line.qtyMilli), newValue: text(edit.qtyMilli) });
        line.qtyMilli = edit.qtyMilli;
        qtySet.add(entry);
      }
      if (edit.unit !== undefined && edit.unit !== line.unit) {
        pending.push({ entry, field: "unit", oldValue: line.unit, newValue: edit.unit });
        line.unit = edit.unit;
        rateTyped.delete(entry);
        repriced = true;
        qtySet.add(entry);
      }
      // "Everyone" or "Only this buyer" is saved even when the rate typed is the one already shown.
      // With a new item or unit, the same number is still a new rate (₹150 per bag after ₹150 per
      // kg): it is recorded as one, so later re-pricing keeps it (`keepTypedRates`).
      const rateChanged = edit.ratePaise !== undefined && (repriced || edit.ratePaise !== line.ratePaise);
      if (edit.ratePaise !== undefined && (rateChanged || edit.rateScope !== undefined)) {
        // A line with no item keeps its rate on this bill only: there is no list entry to save it to.
        if (line.itemId !== null) {
          const scope = edit.rateScope ?? (row.buyerId === null ? "shop" : "buyer");
          saveRate(db, row.buyerId, line.itemId, edit.ratePaise, scope, line, now);
        }
        // Only a new value is a correction of the bill; choosing who the same rate is for is not.
        if (rateChanged) {
          pending.push({
            entry,
            field: "rate",
            oldValue: text(line.ratePaise),
            newValue: text(edit.ratePaise),
          });
        }
        line.ratePaise = edit.ratePaise;
        if (edit.ratePaise === null) rateTyped.delete(entry);
        else rateTyped.add(entry);
      } else if (repriced && line.itemId === null) {
        // A rate belongs to its unit. A listed item is re-priced from the rate list below; a line
        // with no item has no list to ask, so in a new unit its old rate goes.
        line.ratePaise = null;
      }
    }

    // Rates (and a usual row's unit) may have changed above, so price against a fresh catalogue and
    // usual list, then recompute the quantity flags against that usual list.
    const fresh = engineOptions(db, row.buyerId, now);
    const priced = reviewQuantities(
      keepTypedRates(
        priceLines(
          working.map((entry) => entry.line),
          fresh,
        ),
        working.map((entry) => (rateTyped.has(entry) ? entry.line.ratePaise : null)),
      ),
      fresh.buyer,
      working.map((entry) => qtySet.has(entry)),
    );
    const ids =
      priced.length === working.length
        ? working.map((entry) => entry.id)
        : matchLines(
            before.filter((line) => working.some((entry) => entry.id === line.id)),
            priced,
          );
    const saved = syncLines(db, orderId, before, priced, ids);
    writeCorrections(db, orderId, pending, (entry) => saved[working.indexOf(entry)] ?? null, now);
    db.update(orders)
      .set({ totalPaise: computeTotals(priced).totalPaise, notAvailable })
      .where(eq(orders.id, orderId))
      .run();
  });

  return toOrderDTO(getOrderRow(orderId, db), db);
}

/** "rice okati", "sompu add cheyyi", "oil theeseyi", "pappu rate 150", spoken against a draft. */
export async function applyVoiceFix(
  orderId: number,
  input: VoiceInput,
  db: Db = getDb(),
): Promise<VoiceFixResult> {
  const row = getOrderRow(orderId, db);
  assertDraft(row.status);
  // A fix is spoken against the list on screen, which is in the order's language.
  const language = listLanguage(row, getShop(db).language);
  const startRows = readLineRows(db, orderId);

  const heard = await readVoiceInput(
    input,
    () => {
      const byId = catalogueMap(loadCatalogue(db));
      const onDraft = startRows.map((line) => lineName(line.itemId, line.heardText, byId, language));
      const usual = keytermsFor(row.buyerId, db);
      return [...new Set([...onDraft, ...usual])].filter((term) => term !== "");
    },
    db,
    language,
  );

  const catalogue = loadCatalogue(db);
  const { understanding } = getProviders();
  const { value: ops } = await understanding.interpretFix({
    text: heard,
    lang: language,
    catalogue,
    draft: startRows.map((line) => ({
      itemId: line.itemId,
      heardText: line.heardText,
      qtyMilli: line.qtyMilli,
      unit: line.unit,
    })),
  });

  const now = Date.now();
  db.transaction(() => {
    // Re-read inside the transaction: the draft may have changed while the provider was thinking.
    const current = getOrderRow(orderId, db);
    assertDraft(current.status);
    const before = readLineRows(db, orderId);
    const byId = catalogueMap(loadCatalogue(db));
    const draftLines = before.map(rowToDraft);

    for (const op of ops) {
      if (op.op !== "set_rate" || !byId.has(op.itemId)) continue;
      const onDraft = draftLines.find((line) => line.itemId === op.itemId);
      const item = byId.get(op.itemId) as CatalogueItem;
      saveRate(
        db,
        current.buyerId,
        op.itemId,
        op.ratePaise,
        current.buyerId === null ? "shop" : "buyer",
        onDraft ?? { qtyMilli: 1000, unit: item.defaultUnit },
        now,
      );
    }

    const after = applyFixOps(draftLines, ops, engineOptions(db, current.buyerId, now));
    const ids = matchLines(before, after);
    const working: WorkingLine[] = after.map((line, index) => ({ id: ids[index] ?? null, line }));
    const pending = diffCorrections(before, working, byId);
    const saved = syncLines(db, orderId, before, after, ids);
    writeCorrections(db, orderId, pending, (entry) => saved[working.indexOf(entry)] ?? null, now);
    db.update(orders)
      .set({ totalPaise: computeTotals(after).totalPaise })
      .where(eq(orders.id, orderId))
      .run();
  });

  return { order: toOrderDTO(getOrderRow(orderId, db), db), heard, applied: countApplied(ops) };
}

function countApplied(ops: FixOp[]): number {
  return ops.length;
}

/** Corrections rows for what a voice fix changed, comparing each line with the row it came from. */
function diffCorrections(
  before: OrderLineRow[],
  working: WorkingLine[],
  byId: Map<number, CatalogueItem>,
): PendingCorrection[] {
  const pending: PendingCorrection[] = [];
  const kept = new Set<number>();
  for (const entry of working) {
    const { line } = entry;
    const old = entry.id === null ? undefined : before.find((row) => row.id === entry.id);
    if (!old) {
      pending.push({
        entry,
        field: "added",
        oldValue: null,
        newValue: `${itemLabel(line.itemId, line.heardText, byId)} ${line.qtyMilli} ${line.unit}`,
      });
      continue;
    }
    kept.add(old.id);
    if (old.itemId !== line.itemId) {
      pending.push({
        entry,
        field: "item",
        oldValue: itemLabel(old.itemId, old.heardText, byId),
        newValue: itemLabel(line.itemId, line.heardText, byId),
      });
    }
    if (old.qtyMilli !== line.qtyMilli)
      pending.push({ entry, field: "qty", oldValue: text(old.qtyMilli), newValue: text(line.qtyMilli) });
    if (old.unit !== line.unit)
      pending.push({ entry, field: "unit", oldValue: old.unit, newValue: line.unit });
    if (old.ratePaise !== line.ratePaise)
      pending.push({ entry, field: "rate", oldValue: text(old.ratePaise), newValue: text(line.ratePaise) });
  }
  for (const old of before) {
    if (!kept.has(old.id)) {
      pending.push({
        entry: null,
        field: "removed",
        oldValue: itemLabel(old.itemId, old.heardText, byId),
        newValue: null,
      });
    }
  }
  return pending;
}

// ---------------------------------------------------------------------------------------------
// Status

/**
 * The buyer's own rate to remember after a send. A line charged at the plain shop rate, for a
 * buyer with no own rate for the item, stays "follows the shop rate" (null): otherwise one sent
 * bill would freeze the buyer at today's shop rate and a later "pappu 160" would never reach them.
 */
function ownRate(update: UsualUpdate, usual: UsualItem[], byId: Map<number, CatalogueItem>): number | null {
  const before = usual.find((row) => row.itemId === update.itemId);
  // An own rate is only kept in the unit it was set for; in another unit the shop-rate test applies.
  if (before && before.lastRatePaise !== null && before.unit === update.unit) return update.lastRatePaise;
  const item = byId.get(update.itemId);
  const atShopRate =
    item !== undefined && item.defaultUnit === update.unit && item.ratePaise === update.lastRatePaise;
  return atShopRate ? null : update.lastRatePaise;
}

/**
 * Moves an order forward. "sent" needs every rate filled (RATE_MISSING otherwise), stamps
 * `sent_at`, teaches the buyer's usual list (spec 7.7), and adds the heard words of every line
 * whose item the retailer changed to that item's aliases.
 */
export function setOrderStatus(orderId: number, status: OrderStatus, db: Db = getDb()): OrderDTO {
  const row = getOrderRow(orderId, db);
  if (status === row.status) return toOrderDTO(row, db);
  const from = STATUS_ORDER.indexOf(row.status);
  const to = STATUS_ORDER.indexOf(status);
  if (to < from || status === "draft") throw new AppError("INVALID_INPUT", "An order can only move forward.");
  if (row.status === "draft" && status !== "sent")
    throw new AppError("INVALID_INPUT", "Share the bill first.");

  if (status !== "sent") {
    db.update(orders).set({ status }).where(eq(orders.id, orderId)).run();
    return toOrderDTO(getOrderRow(orderId, db), db);
  }

  const now = Date.now();
  db.transaction(() => {
    const lineRows = readLineRows(db, orderId);
    const lines = lineRows.map(rowToDraft);
    const totals = computeTotals(lines);
    if (!totals.canShare)
      throw new AppError("RATE_MISSING", "Fill or remove the lines with no rate before sharing.");

    db.update(orders)
      .set({ status: "sent", sentAt: now, totalPaise: totals.totalPaise })
      .where(eq(orders.id, orderId))
      .run();

    if (row.buyerId !== null) {
      const usual = buyerContext(row.buyerId, db).usual;
      const byId = catalogueMap(loadCatalogue(db));
      for (const update of learnFromOrder(lines, usual)) {
        const lastRatePaise = ownRate(update, usual, byId);
        const lastRateAt = lastRatePaise === null ? null : now;
        const values = {
          usualQtyMilli: update.usualQtyMilli,
          unit: update.unit,
          lastRatePaise,
          lastRateAt,
          timesOrdered: update.timesOrdered,
        };
        db.insert(buyerItems)
          .values({ buyerId: row.buyerId, itemId: update.itemId, ...values })
          .onConflictDoUpdate({ target: [buyerItems.buyerId, buyerItems.itemId], set: values })
          .run();
      }
    }

    const changedItem = new Set(
      db
        .select({ lineId: corrections.orderLineId })
        .from(corrections)
        .where(and(eq(corrections.orderId, orderId), eq(corrections.field, "item")))
        .all()
        .map((correction) => correction.lineId),
    );
    for (const line of lineRows) {
      if (changedItem.has(line.id) && line.itemId !== null && line.heardText.trim() !== "") {
        addAlias(line.itemId, line.heardText, db);
      }
    }
  });

  return toOrderDTO(getOrderRow(orderId, db), db);
}
