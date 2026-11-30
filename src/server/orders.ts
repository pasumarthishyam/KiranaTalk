import { and, count, eq, gte, type SQL } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import {
  buyerItems,
  buyers,
  corrections,
  items,
  orders,
  type CorrectionField,
  type BuyerSource,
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
  localName,
  priceLines,
  reviewLine,
  suggestBuyers,
} from "@/engine";
import { detectBuyer, mentionedBuyers, type BuyerNames } from "@/engine/detect-buyer";
import { usualFor } from "@/engine/pricing";
import { dropSaidPrice, flipSaidRead } from "@/engine/said-price";
import {
  LANGS,
  type BuyerContext,
  type CatalogueItem,
  type DraftLine,
  type ExtractResult,
  type FixOp,
  type Lang,
  type SpeechProviderName,
  type UsualItem,
  type UsualUpdate,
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
/** Recent buyers' names added to the speech hints, so a name said in the order is spelt right. */
const MAX_BUYER_KEYTERMS = 10;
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
 * Speech hints for a new order: the item hints, then the most recent buyers' names, since an order
 * often starts with who it is for and a name spelt right can put the buyer on it. Items come first
 * so the cap never drops them for names. A voice fix uses item hints only.
 */
export function orderKeyterms(buyerId: number | null, db: Db = getDb()): string[] {
  const names = listBuyers(db)
    .slice(0, MAX_BUYER_KEYTERMS)
    .map((buyer) => buyer.name);
  const items = keytermsFor(buyerId, db).slice(0, MAX_KEYTERMS - names.length);
  return [...new Set([...items, ...names])];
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
): Promise<{
  text: string;
  speechProvider: SpeechProviderName;
  lang: Lang | null;
  /**
   * True when a provider that reports languages named none of the app's three: it heard another
   * language, or could not tell. False for providers that never report one.
   */
  otherLanguage: boolean;
}> {
  const { speech } = getProviders();
  try {
    const heard = await speech.transcribe(filePath, { lang, keyterms: keyterms.slice(0, MAX_KEYTERMS) });
    return {
      text: heard.text.trim(),
      speechProvider: speech.name,
      lang: heard.lang ?? null,
      otherLanguage: heard.lang === null,
    };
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
 * `preferred` (the order's buyer, buyers named in the order, or a sample's expected buyer) always
 * comes first, in its own order; `mentioned` marks the buyers named in the order.
 */
export function buyerSuggestions(
  itemIds: number[],
  preferred: number[],
  db: Db = getDb(),
  mentioned: ReadonlySet<number> = new Set(),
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
  const ordered = [...preferred, ...ranked, ...recent];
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
      ...(mentioned.has(id) ? { mentioned: true } : {}),
    });
    if (result.length === MAX_SUGGESTIONS) break;
  }
  return result;
}

/**
 * Every buyer of the shop with the names to listen for: the name as typed and its Telugu, Hindi
 * and English forms, since the order may be heard in another script than the name was saved in.
 */
function buyerNames(db: Db): BuyerNames[] {
  const shop = getShop(db);
  return db
    .select({
      id: buyers.id,
      name: buyers.name,
      nameTe: buyers.nameTe,
      nameHi: buyers.nameHi,
      nameEn: buyers.nameEn,
    })
    .from(buyers)
    .where(eq(buyers.shopId, shop.id))
    .all()
    .map((row) => ({
      buyerId: row.id,
      names: [...new Set([row.name, ...LANGS.map((lang) => localName(row, lang))])],
    }));
}

/**
 * The order with its buyer suggestions. With no buyer on it, buyers named in the transcript come
 * first (a one-word name like "Ganesh" is never put on the order by itself, but is offered first),
 * then `fallback` (a sample's expected buyer).
 */
function withSuggestions(orderId: number, fallback: number | null, db: Db): OrderWithSuggestions {
  const row = getOrderRow(orderId, db);
  const order = toOrderDTO(row, db);
  const named = order.buyer === null && row.transcript ? mentionedBuyers(row.transcript, buyerNames(db)) : [];
  const preferred = order.buyer ? [order.buyer.id] : [...named, ...(fallback === null ? [] : [fallback])];
  return {
    order,
    suggestions: buyerSuggestions(itemIdsOf(order.lines), preferred, db, new Set(named)),
  };
}

// ---------------------------------------------------------------------------------------------
// Create and read

export async function createOrder(input: CreateOrderInput, db: Db = getDb()): Promise<OrderWithSuggestions> {
  const started = Date.now();
  const shop = getShop(db);
  let buyerId = input.kind === "sample" ? null : (input.buyerId ?? null);
  // Fail on an unknown buyer before spending a transcription on it.
  let buyer = buyerId === null ? undefined : buyerContext(buyerId, db);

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
      const heard = await transcribeFile(input.filePath, orderKeyterms(buyerId, db), db, "auto");
      transcript = heard.text;
      spoken = heard.lang;
      speechProvider = heard.speechProvider;
      break;
    }
  }

  transcript = transcript.trim();
  if (transcript === "") throw new AppError("NOTHING_HEARD", "Nothing was heard.");

  // A buyer named in the order ("Lakshmi Curry Point nundi") is put on it before the first draft,
  // so the usual list fills in "same as yesterday" and the buyer's own rates apply from the start.
  let buyerSource: BuyerSource | null = buyerId === null ? null : "picked";
  if (buyerId === null) {
    const heardId = detectBuyer(transcript, buyerNames(db));
    if (heardId !== null) {
      buyerId = heardId;
      buyer = buyerContext(heardId, db);
      buyerSource = "heard";
    }
  }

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
      buyerSource,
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
 * becomes the full list. After a correction the retailer's edits are kept and only re-priced; a
 * "same as yesterday" order getting its first buyer still gains the usual items it lacks.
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
      const sameAsUsual = row.extract?.relativeToUsual === true ? row.extract : null;
      const history = sameAsUsual ? draftHistory(db, orderId) : null;
      // "Same as usual": the previous buyer's usual list goes with them. A line came from it when
      // its item is not one the order itself named; the retailer's lines (edited or added) stay.
      const ownItems = new Set(sameAsUsual?.lines.map((line) => line.itemId) ?? []);
      const remaining = before.filter(
        (line) =>
          !history || line.itemId === null || ownItems.has(line.itemId) || history.touched.has(line.id),
      );
      const typedIds = typedRateLineIds(db, orderId);
      const kept = reviewQuantities(
        keepTypedRates(
          priceLines(remaining.map(rowToDraft), options),
          remaining.map((line) => (typedIds.has(line.id) ? line.ratePaise : null)),
        ),
        options.buyer,
        [],
      );
      // Then the new buyer's usual items that are not on the draft yet are added after his lines.
      const usual =
        sameAsUsual && history && buyerId !== null
          ? usualLinesToAdd(sameAsUsual, kept, history.goneItems, options)
          : [];
      lines = [...kept, ...usual];
      syncLines(db, orderId, before, lines, [...idsAfterPricing(remaining, kept), ...usual.map(() => null)]);
    }
    db.update(orders)
      .set({
        buyerId,
        buyerSource: buyerId === null ? null : "picked",
        totalPaise: computeTotals(lines).totalPaise,
      })
      .where(eq(orders.id, orderId))
      .run();
  });
  return withSuggestions(orderId, null, db);
}

/**
 * What the retailer did to a draft, from its corrections: the lines he touched (edited or added),
 * and the items he took off it, removed or changed into another item (by English name, as
 * corrections record them).
 */
function draftHistory(db: Db, orderId: number): { touched: Set<number>; goneItems: Set<string> } {
  const rows = db
    .select({ lineId: corrections.orderLineId, field: corrections.field, oldValue: corrections.oldValue })
    .from(corrections)
    .where(eq(corrections.orderId, orderId))
    .all();
  return {
    touched: new Set(rows.map((row) => row.lineId).filter((id): id is number => id !== null)),
    goneItems: new Set(
      rows
        .filter((row) => (row.field === "removed" || row.field === "item") && row.oldValue !== null)
        .map((row) => row.oldValue as string),
    ),
  };
}

/**
 * The lines of a "same as usual" draft built for the new buyer whose item is not on `kept` yet,
 * numbered after the kept lines. An item the retailer took off this draft is not brought back.
 */
function usualLinesToAdd(
  extract: ExtractResult,
  kept: DraftLine[],
  goneItems: ReadonlySet<string>,
  options: EngineOptions,
): DraftLine[] {
  const onDraft = new Set(kept.map((line) => line.itemId).filter((id): id is number => id !== null));
  const byId = catalogueMap(options.catalogue);
  const last = kept.reduce((highest, line) => Math.max(highest, line.position), -1);
  return draftFromExtract(extract, options)
    .filter((line) => {
      if (line.itemId === null || onDraft.has(line.itemId)) return false;
      const name = byId.get(line.itemId)?.nameEn;
      return name === undefined || !goneItems.has(name);
    })
    .map((line, index) => ({ ...line, position: last + 1 + index }));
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

/**
 * The line without its said price, for an edit that replaces it (a typed rate, another unit or
 * item). Its rate and `rate_check` go with it: both came from the said price. Pricing then takes
 * the rate from the list, or from the rate typed.
 */
function forgetSaidPrice(line: DraftLine): DraftLine {
  const dropped = dropSaidPrice(line);
  return {
    ...dropped,
    ratePaise: null,
    amountPaise: 0,
    flags: dropped.flags.filter((flag) => flag !== "rate_check"),
  };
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
      // A price said in the order belongs to its item and unit, and gives way to a rate typed by
      // hand. It stays when only the quantity changes (pricing scales it), and when an unknown
      // line that carried it gets its item without a unit change ("…80 rupees" with the item unheard).
      const keepsUnit = edit.unit === undefined || edit.unit === entry.line.unit;
      const newItem = edit.itemId !== undefined && edit.itemId !== entry.line.itemId;
      /** The bill's rate before this edit, for the correction record when a said price is replaced. */
      const rateBefore = entry.line.ratePaise;
      const replacesSaid =
        !keepsUnit || edit.ratePaise !== undefined || (newItem && entry.line.itemId !== null);
      if (edit.saidRead !== undefined && replacesSaid) {
        throw new AppError(
          "INVALID_INPUT",
          "Choose how the said price is read, or change the unit, rate or item, not both.",
        );
      }
      const droppedSaid = entry.line.saidPrice !== undefined && replacesSaid;
      if (droppedSaid) entry.line = forgetSaidPrice(entry.line);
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
        // An unknown line takes the item's own unit, unless its said price fixes the unit.
        if (line.itemId === null && edit.unit === undefined && !line.saidPrice) line.unit = item.defaultUnit;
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
      if (droppedSaid && edit.ratePaise === null && edit.rateScope === undefined) {
        // A blank rate on a said-price line: the said price goes and the rate list prices the line.
        // It is a change to the bill, but nothing to save in a rate list.
        pending.push({ entry, field: "rate", oldValue: text(rateBefore), newValue: null });
        rateTyped.delete(entry);
      } else if (edit.ratePaise !== undefined && (rateChanged || edit.rateScope !== undefined)) {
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
            oldValue: text(rateBefore),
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
      // "₹80 for 0.5 kg" or "₹80 per kg": the retailer says how the said price is meant. It stays a
      // price for this bill only, so no rate list is written.
      if (edit.saidRead !== undefined) {
        if (!entry.line.saidPrice)
          throw new AppError("INVALID_INPUT", "This line has no price said in the order.");
        // The reading it already has changes nothing, so it records nothing either.
        if (edit.saidRead !== entry.line.saidPrice.read) {
          const flipped = flipSaidRead(entry.line, edit.saidRead);
          pending.push({
            entry,
            field: "rate",
            oldValue: text(rateBefore),
            newValue: text(flipped.ratePaise),
          });
          entry.line = flipped;
        }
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

/**
 * The words of a spoken fix. A recording is heard in whatever language is spoken, as a new order
 * is: the retailer may read a Telugu list and say the change in Hindi or English, and heard as the
 * wrong language the words come back as noise. When the speech provider names none of the app's
 * languages (a short clip can be taken for a neighbouring one), the recording is heard once more as
 * the list's language, and that answer is used unless it is empty.
 */
async function hearFix(input: VoiceInput, keyterms: () => string[], db: Db, listLang: Lang): Promise<string> {
  if ("transcript" in input) return readVoiceInput(input, keyterms, db, listLang);
  const terms = keyterms();
  const first = await transcribeFile(input.filePath, terms, db, "auto");
  let text = first.text;
  if (first.otherLanguage) {
    try {
      const again = await transcribeFile(input.filePath, terms, db, listLang);
      if (again.text !== "") text = again.text;
    } catch (error) {
      // The first hearing stands; a typed speech error is only worth raising when there is none.
      if (text === "") throw error;
    }
  }
  if (text === "") throw new AppError("NOTHING_HEARD", "Nothing was heard.");
  return text;
}

/** "rice okati", "sompu add cheyyi", "oil theeseyi", "pappu rate 150", spoken against a draft. */
export async function applyVoiceFix(
  orderId: number,
  input: VoiceInput,
  db: Db = getDb(),
): Promise<VoiceFixResult> {
  const row = getOrderRow(orderId, db);
  assertDraft(row.status);
  // The list on screen is in the order's language; the fix may be said in any of the three.
  const language = listLanguage(row, getShop(db).language);
  const startRows = readLineRows(db, orderId);

  const heard = await hearFix(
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
      // A rate for a line kept as said stays on this bill: there is no list entry to save it to.
      if (op.op !== "set_rate" || op.itemId === null) continue;
      const item = byId.get(op.itemId);
      if (!item) continue;
      const onDraft = draftLines.find((line) => line.itemId === op.itemId);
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
      // A doubtful said price (`rate_check`) does not teach a rate: the buyer's row keeps its rate
      // and its date, as `learnFromOrder` keeps the rate.
      const doubtful = new Set(
        lines.filter((line) => line.flags.includes("rate_check")).map((line) => line.itemId),
      );
      for (const update of learnFromOrder(lines, usual)) {
        const before = usual.find((row) => row.itemId === update.itemId);
        const kept = doubtful.has(update.itemId);
        const lastRatePaise = kept ? update.lastRatePaise : ownRate(update, usual, byId);
        const lastRateAt =
          lastRatePaise === null ? null : kept && before?.unit === update.unit ? before.lastRateAt : now;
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
