/**
 * Engine contracts. Everything in `src/engine` is pure TypeScript: plain data in, plain data out,
 * with no UI, database, filesystem or network imports. Providers are passed in by the caller.
 *
 * Units of account: money is integer paise, quantity is integer thousandths (`qtyMilli`).
 * The one exception is `ExtractedLine.qty`, a plain number as spoken ("1.5"), converted once
 * in `reconcile`.
 */

export const LANGS = ["te", "hi", "en"] as const;
export type Lang = (typeof LANGS)[number];

export const UNITS = ["kg", "g", "l", "packet", "bag", "dozen", "piece"] as const;
export type Unit = (typeof UNITS)[number];

export const RATE_TYPES = ["fixed", "changing"] as const;
export type RateType = (typeof RATE_TYPES)[number];

export const LINE_FLAGS = [
  "changed",
  "unclear",
  "rate_missing",
  "rate_old",
  /** A price said in the order looks off against the saved rate, or could not be applied. */
  "rate_check",
  "qty_assumed",
] as const;
export type LineFlag = (typeof LINE_FLAGS)[number];

/** How a price said in an order was worded: per unit, for the whole line, or with no word saying which. */
export const SAID_BASES = ["unit", "line", "unsaid"] as const;
export type SaidBasis = (typeof SAID_BASES)[number];

/** How a said price is applied to its line: as the rate per unit, or as the amount for the quantity said. */
export const SAID_READS = ["unit", "line"] as const;
export type SaidRead = (typeof SAID_READS)[number];

/** A said price above this (₹10 lakh) is taken as a mishearing and dropped. */
export const MAX_SAID_PAISE = 100_000_000;

/** A said price this many times above or below the saved rate is flagged `rate_check`. */
export const SAID_RATE_MULTIPLE = 3;

/**
 * A price said inside the order itself ("oka packet veyyi rupayalu", "maida 0.5 kg 80 rupees").
 * The number is copied from the speech, never computed by a provider.
 */
export interface SaidPrice {
  paise: number;
  basis: SaidBasis;
  /** The unit the price was said for ("oka packet veyyi" -> packet), when one was said. */
  unit: Unit | null;
}

/** A said price as applied to a draft line. */
export interface AppliedSaidPrice extends SaidPrice {
  read: SaidRead;
  /**
   * The quantity, in the line's unit, that was said together with the price ("0.5 kg 80 rupees" ->
   * 500). With no quantity said it is null on a "unit" read, and the line's quantity at the time on
   * a "line" read. A "line" read is the price of this quantity, so a later quantity change scales
   * the amount from it and the said number is never lost.
   */
  forQtyMilli: number | null;
}

export const LINE_ACTIONS = ["set", "add", "remove"] as const;
export type LineAction = (typeof LINE_ACTIONS)[number];

/** A matched line below this confidence loses its item and is flagged `unclear` (spec 7.4). */
export const MIN_MATCH_CONFIDENCE = 0.6;

/** A quantity or line amount more than this many times the usual is flagged `unclear` (spec 7.7). */
export const UNUSUAL_MULTIPLE = 5;

export interface CatalogueItem {
  id: number;
  nameEn: string;
  nameTe: string | null;
  nameHi: string | null;
  /** Alternative spellings in any script, e.g. ["chinthapandu", "chintapandu", "imli"]. */
  aliases: string[];
  defaultUnit: Unit;
  ratePaise: number | null;
  /** Epoch milliseconds of the last shop-rate change. */
  rateUpdatedAt: number | null;
  rateType: RateType;
}

/** One row of a buyer's usual list (`buyer_items`). */
export interface UsualItem {
  itemId: number;
  usualQtyMilli: number;
  unit: Unit;
  lastRatePaise: number | null;
  lastRateAt: number | null;
  timesOrdered: number;
}

export interface BuyerContext {
  buyerId: number;
  name: string;
  usual: UsualItem[];
}

/** What an understanding provider returns for one spoken or typed line (spec 7.3). */
export interface ExtractedLine {
  /** A catalogue id, or null when nothing matched well enough. Never an invented item. */
  itemId: number | null;
  /** The words as heard or typed, in their original script. */
  heard: string;
  /** Quantity as spoken (1.5), or null when none was said. */
  qty: number | null;
  unit: Unit | null;
  /** 0..1 */
  confidence: number;
  action: LineAction;
  /** A price said for this line. The key is absent when none was said. */
  price?: SaidPrice;
}

export interface ExtractResult {
  /** True for "same as yesterday, rice one, no meal maker": lines are changes to the usual list. */
  relativeToUsual: boolean;
  lines: ExtractedLine[];
  /** Text that looked like an item but matched nothing. */
  unmatched: string[];
}

/** A priced line of a draft bill, before it is stored. */
export interface DraftLine {
  itemId: number | null;
  heardText: string;
  qtyMilli: number;
  unit: Unit;
  ratePaise: number | null;
  amountPaise: number;
  confidence: number;
  flags: LineFlag[];
  /** The buyer's usual quantity for this item, when known, so the UI can show "usually 2". */
  usualQtyMilli: number | null;
  position: number;
  /**
   * Set when the rate comes from a price said in the order. Such a rate is never replaced by the
   * saved rate list. The key is absent on every other line.
   */
  saidPrice?: AppliedSaidPrice;
}

export interface DraftTotals {
  totalPaise: number;
  /** False while any line has a blank rate or no matched item: such lines block Share (spec 7.6). */
  canShare: boolean;
}

/**
 * Which draft line a fix changes: a catalogue item, or a line kept as said (not in the shop's list)
 * by the name it carries on the bill ("MTR Sambar"). `lineName` is only read when `itemId` is null.
 */
export type FixTarget = { itemId: number; lineName?: undefined } | { itemId: null; lineName: string };

/** One change spoken against an existing draft ("rice okati", "sompu add cheyyi", "pappu rate 150"). */
export type FixOp =
  | (FixTarget & { op: "set_qty"; qty: number; unit: Unit | null; heard: string })
  | {
      op: "add";
      itemId: number | null;
      qty: number | null;
      unit: Unit | null;
      heard: string;
      confidence: number;
      /**
       * For an item not in the shop's list: its name alone, as said ("Maggi"), without the quantity
       * and the words of the request. When absent the name is worked out from `heard`.
       */
      name?: string;
    }
  | (FixTarget & { op: "remove"; heard: string })
  | (FixTarget & { op: "set_rate"; ratePaise: number; heard: string });

/** One spoken rate change ("pappu 150, oil 135"). */
export interface RateUpdate {
  itemId: number;
  ratePaise: number;
  /** The unit the rate was said for, when one was said. */
  unit: Unit | null;
  heard: string;
}

/** One item spoken during onboarding ("kandi pappu kilo 140"). */
export interface SpokenCatalogueItem {
  /** The starter-catalogue item it matched, or null for a new item. */
  itemId: number | null;
  /** The name as heard, used when the item is new. */
  name: string;
  unit: Unit | null;
  ratePaise: number | null;
  confidence: number;
}

export interface ExtractOrderInput {
  text: string;
  lang: Lang;
  catalogue: CatalogueItem[];
  buyer?: BuyerContext;
}

export interface InterpretFixInput {
  text: string;
  lang: Lang;
  catalogue: CatalogueItem[];
  /** The lines currently on the draft, so "rice okati" resolves against them first. */
  draft: Pick<DraftLine, "itemId" | "heardText" | "qtyMilli" | "unit">[];
}

export interface SpokenTextInput {
  text: string;
  lang: Lang;
  catalogue: CatalogueItem[];
}

export type UnderstandingProviderName = "claude" | "rules";

/** Turns text into structured intent. Arithmetic and pricing never happen here. */
export interface UnderstandingProvider {
  readonly name: UnderstandingProviderName;
  extractOrder(input: ExtractOrderInput): Promise<ExtractResult>;
  interpretFix(input: InterpretFixInput): Promise<FixOp[]>;
  extractRates(input: SpokenTextInput): Promise<RateUpdate[]>;
  extractCatalogueItems(input: SpokenTextInput): Promise<SpokenCatalogueItem[]>;
}

export type SpeechProviderName = "sarvam" | "browser" | "fixture" | "none";

export interface TranscribeOptions {
  /**
   * The language to listen for. "auto" lets the provider work it out, for an order that may be
   * spoken in a language other than the one the app is set to.
   */
  lang: Lang | "auto";
  /** Words to listen for (the buyer's usual items). At most 50 are used. */
  keyterms?: string[];
}

export interface Transcription {
  text: string;
  /** The language the provider heard, when it reports one of ours; absent or null otherwise. */
  lang?: Lang | null;
}

export interface SpeechProvider {
  readonly name: SpeechProviderName;
  /** Transcribes one audio file on disk. Throws `AppError("KEY_NOT_SET")` when not configured. */
  transcribe(audioPath: string, options: TranscribeOptions): Promise<Transcription>;
}

/** A buyer ranked for the "Whose order?" step. */
export interface BuyerSuggestion {
  buyerId: number;
  /** Jaccard overlap between the order's items and the buyer's usual list, 0..1. */
  score: number;
  /** How many of the order's items are on the buyer's usual list ("matches 8 of 12 usual items"). */
  matchedCount: number;
}

/** What a sent order teaches about a buyer (spec 7.7). Applied to `buyer_items` by the server. */
export interface UsualUpdate {
  itemId: number;
  usualQtyMilli: number;
  unit: Unit;
  lastRatePaise: number | null;
  timesOrdered: number;
}
