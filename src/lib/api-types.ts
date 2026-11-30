/**
 * Shapes that cross the wire between the API routes and the screens.
 * The server builds them in `src/server`; the client reads them through `src/lib/api-client.ts`.
 */
import type { BuyerSource, OrderSource, OrderStatus } from "@/db/schema";
import type {
  AppliedSaidPrice,
  Lang,
  LineFlag,
  RateType,
  SaidRead,
  SpeechProviderName,
  UnderstandingProviderName,
  Unit,
} from "@/engine/types";

export interface ShopDTO {
  id: number;
  name: string;
  phone: string;
  language: Lang;
  isDemo: boolean;
}

/** `GET /api/status`: which providers are live, for the demo-mode banner. */
export interface StatusDTO {
  shop: ShopDTO;
  /** "sarvam" when a speech key is set; otherwise the in-app mic uses the browser. */
  speech: "sarvam" | "browser";
  understanding: UnderstandingProviderName;
  /** True when either key is missing. */
  demoMode: boolean;
  /** The public copy with both keys on, offered where no speech key is set. Null on that copy itself. */
  liveUrl: string | null;
}

export interface ItemDTO {
  id: number;
  /** Name in the shop's language, falling back to English (spec 9). */
  name: string;
  nameEn: string;
  nameTe: string | null;
  nameHi: string | null;
  defaultUnit: Unit;
  ratePaise: number | null;
  rateUpdatedAt: number | null;
  rateType: RateType;
  /** True when the rate is "changing" and older than RATE_STALE_DAYS. */
  rateOld: boolean;
}

export interface OrderLineDTO {
  id: number;
  itemId: number | null;
  /** Item name in the order's language (`OrderDTO.language`); the heard words when no item matched. */
  name: string;
  heardText: string;
  qtyMilli: number;
  unit: Unit;
  ratePaise: number | null;
  amountPaise: number;
  confidence: number;
  flags: LineFlag[];
  usualQtyMilli: number | null;
  position: number;
  /** The price said in the order, when this line's rate comes from one; else null. */
  saidPrice: AppliedSaidPrice | null;
}

export interface BuyerRefDTO {
  id: number;
  name: string;
}

export interface OrderDTO {
  id: number;
  /** "KT-0042" */
  billNo: string;
  /** The buyer, named in the shop's language (the one the screens are in). */
  buyer: BuyerRefDTO | null;
  /** "heard": the name was said in the recording. "picked": the retailer chose it. Null with no buyer. */
  buyerSource: BuyerSource | null;
  /** True when the order says "same as usual" but has no buyer yet, so the list cannot be filled in. */
  needsBuyer: boolean;
  /**
   * The language the list and the bill are written in: the one the order was spoken or typed in,
   * or the shop's when that could not be told. Line names are in it.
   */
  language: Lang;
  /** The shop's and the buyer's names as the bill prints them, in `language`. */
  billNames: { shop: string; buyer: string | null };
  source: OrderSource;
  status: OrderStatus;
  transcript: string | null;
  hasAudio: boolean;
  lines: OrderLineDTO[];
  totalPaise: number;
  /** False while any line has a blank rate (a line not in the list needs one typed). */
  canShare: boolean;
  notAvailable: string[];
  speechProvider: SpeechProviderName;
  understandingProvider: UnderstandingProviderName;
  processingMs: number;
  createdAt: number;
  sentAt: number | null;
}

/** A row in "today's orders" and in a buyer's history. */
export interface OrderSummaryDTO {
  id: number;
  billNo: string;
  buyerName: string | null;
  status: OrderStatus;
  itemCount: number;
  totalPaise: number;
  createdAt: number;
}

export interface BuyerSuggestionDTO extends BuyerRefDTO {
  /** 0..1 overlap with this order; 0 for buyers listed only because they are recent. */
  score: number;
  usualCount: number;
  /** How many of this order's items are on the buyer's usual list: "matches 8 of 12 usual items". */
  matchedCount?: number;
  /** The buyer's name is heard in the order but was not enough to put them on it by itself. */
  mentioned?: boolean;
}

export interface UsualItemDTO {
  itemId: number;
  name: string;
  usualQtyMilli: number;
  unit: Unit;
  lastRatePaise: number | null;
  timesOrdered: number;
}

export interface BuyerDTO extends BuyerRefDTO {
  usual: UsualItemDTO[];
  orders: OrderSummaryDTO[];
}

export interface SampleDTO {
  id: string;
  title: string;
  /** "voice_note" | "call" | "text" */
  kind: OrderSource;
  language: Lang;
  transcript: string;
  /** Public URL of the sample audio, when a recording exists. */
  audioUrl: string | null;
  durationSec: number | null;
}

/** `POST /api/rates/voice` and `POST /api/onboarding/items` answer with what was understood. */
export interface RateChangeDTO {
  itemId: number;
  name: string;
  oldRatePaise: number | null;
  newRatePaise: number;
  unit: Unit;
  heard: string;
  /**
   * False when the rate was understood but not saved; absent or true when it was saved. The shop
   * keeps one rate, for the item's default unit, so a rate said for another unit ("rice bag 1430"
   * while the shop rate is per kg) is not applied once the shop has a rate.
   */
  applied?: boolean;
  /**
   * True when the rate said is the rate the shop already had: saved (its date is refreshed, so it
   * is no longer old) but not a change, and not counted as one.
   */
  unchanged?: boolean;
  /** Why the rate was not applied: "other_unit" = said for a unit other than the shop rate's. */
  notAppliedReason?: RateNotAppliedReason;
  /** With "other_unit": the unit and rate the shop rate stays at, for "₹55 per kg kept". */
  shopUnit?: Unit;
  shopRatePaise?: number | null;
}

export type RateNotAppliedReason = "other_unit";

export interface OnboardingItemDTO {
  /** Null when the spoken item is not in the starter catalogue yet. */
  itemId: number | null;
  name: string;
  unit: Unit;
  ratePaise: number | null;
  heard: string;
}

export interface StatsDayDTO {
  /** "2026-11-28" in the shop's local time (IST). */
  day: string;
  orders: number;
  medianProcessingMs: number | null;
  lines: number;
  linesUnedited: number;
}

export interface StatsDTO {
  ordersTotal: number;
  ordersSent: number;
  medianProcessingMs: number | null;
  /** Share of lines on sent orders that needed no edit, 0..1; null before any order is sent. */
  linesUneditedShare: number | null;
  days: StatsDayDTO[];
}

/**
 * A manual edit to one draft line (`PATCH /api/orders/:id/lines`). A line with no item (one that
 * is not in the shop's list) keeps the words as said: `name` renames it, and its `ratePaise` is
 * for this bill only, never saved to the rate list. `addUnlisted` adds such a line.
 */
export type LineEdit =
  | {
      op: "update";
      lineId: number;
      itemId?: number;
      /** Only for a line with no item; ignored once `itemId` picks one. */
      name?: string;
      qtyMilli?: number;
      unit?: Unit;
      ratePaise?: number | null;
      rateScope?: "buyer" | "shop";
      /** Reads the price said in the order per unit or for the quantity said; only on a said-price line. */
      saidRead?: SaidRead;
    }
  | { op: "add"; itemId: number; qtyMilli: number; unit?: Unit }
  | { op: "addUnlisted"; name: string; qtyMilli: number; unit: Unit; ratePaise?: number | null }
  | { op: "remove"; lineId: number; notAvailable?: boolean };
