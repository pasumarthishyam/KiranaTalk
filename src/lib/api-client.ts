/**
 * Typed browser client: one function per API route. Every function resolves to the route's
 * `ApiResult` envelope and never throws; a network failure resolves to INTERNAL / "offline".
 */
import type {
  BuyerDTO,
  BuyerRefDTO,
  BuyerSuggestionDTO,
  ItemDTO,
  LineEdit,
  OnboardingItemDTO,
  OrderDTO,
  OrderSummaryDTO,
  RateChangeDTO,
  SampleDTO,
  ShopDTO,
  StatsDTO,
  StatusDTO,
} from "@/lib/api-types";
import type { OrderStatus } from "@/db/schema";
import type { Lang, RateType, Unit } from "@/engine/types";
import type { ApiFailure, ApiResult } from "@/lib/errors";

export type { ApiResult };

/** A draft or sent order with the "Whose order?" suggestions. */
export interface OrderWithSuggestions {
  order: OrderDTO;
  suggestions: BuyerSuggestionDTO[];
}

export interface VoiceFixResult {
  order: OrderDTO;
  /** What was heard, shown so the retailer can see what the fix understood. */
  heard: string;
  /** How many changes were understood; 0 means nothing matched. */
  applied: number;
}

export interface RatesVoiceResult {
  heard: string;
  changes: RateChangeDTO[];
}

export interface OnboardingItemsResult {
  heard: string;
  items: OnboardingItemDTO[];
}

/** A spoken input: the browser's transcript, or a recording to upload. */
export type VoiceUpload = { transcript: string } | { audio: Blob; fileName: string };

export type AudioSource = "voice_note" | "call" | "mic";

export interface NewItemInput {
  nameEn: string;
  nameTe?: string | null;
  nameHi?: string | null;
  aliases?: string[];
  defaultUnit: Unit;
  ratePaise?: number | null;
  rateType?: RateType;
}

/** A new item by the one name the retailer typed or said. */
export interface NamedItemInput {
  name: string;
  defaultUnit: Unit;
  ratePaise?: number | null;
  rateType?: RateType;
}

export type ItemPatchInput = Partial<NewItemInput>;

export interface CompleteOnboardingInput {
  shopName: string;
  language: Lang;
  phone?: string;
  items: { itemId: number | null; name: string; unit: Unit; ratePaise: number | null }[];
}

export interface ShopPatchInput {
  name?: string;
  phone?: string;
  language?: Lang;
}

const OFFLINE: ApiFailure = { ok: false, error: { code: "INTERNAL", message: "offline" } };

function isEnvelope(value: unknown): value is ApiResult<unknown> {
  return typeof value === "object" && value !== null && "ok" in value && typeof value.ok === "boolean";
}

async function call<T>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, { cache: "no-store", ...init });
  } catch {
    return OFFLINE;
  }
  try {
    const body: unknown = await response.json();
    if (isEnvelope(body)) return body as ApiResult<T>;
  } catch {
    // Not JSON (a proxy error page, say): fall through to a typed failure.
  }
  return { ok: false, error: { code: "INTERNAL", message: `HTTP ${response.status}` } };
}

function json(method: "POST" | "PATCH", body: unknown): RequestInit {
  return { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

/** A spoken input as a request body, with optional extra text fields beside it. */
function voice(upload: VoiceUpload, extra: Record<string, string> = {}): RequestInit {
  if ("transcript" in upload) return json("POST", { transcript: upload.transcript, ...extra });
  const form = new FormData();
  form.append("audio", upload.audio, upload.fileName);
  for (const [name, value] of Object.entries(extra)) form.append(name, value);
  return { method: "POST", body: form };
}

export const api = {
  // Orders
  createOrderFromSample: (sampleId: string) =>
    call<OrderWithSuggestions>("/api/orders", json("POST", { sampleId })),
  createOrderFromText: (text: string, buyerId?: number | null) =>
    call<OrderWithSuggestions>("/api/orders", json("POST", { text, buyerId: buyerId ?? null })),
  createOrderFromTranscript: (transcript: string, buyerId?: number | null) =>
    call<OrderWithSuggestions>("/api/orders", json("POST", { transcript, buyerId: buyerId ?? null })),
  createOrderFromAudio: (audio: Blob, fileName: string, source: AudioSource, buyerId?: number | null) => {
    const form = new FormData();
    form.append("audio", audio, fileName);
    form.append("source", source);
    if (buyerId != null) form.append("buyerId", String(buyerId));
    return call<OrderWithSuggestions>("/api/orders", { method: "POST", body: form });
  },
  getOrder: (orderId: number) => call<OrderWithSuggestions>(`/api/orders/${orderId}`),
  /** Picks a buyer, or clears it with null. */
  setOrderBuyer: (orderId: number, buyerId: number | null) =>
    call<OrderWithSuggestions>(`/api/orders/${orderId}`, json("PATCH", { buyerId })),
  /** Creates a new buyer by name and puts the order on them. */
  addBuyerToOrder: (orderId: number, newBuyerName: string) =>
    call<OrderWithSuggestions>(`/api/orders/${orderId}`, json("PATCH", { newBuyerName })),
  setStatus: (orderId: number, status: OrderStatus) =>
    call<OrderWithSuggestions>(`/api/orders/${orderId}`, json("PATCH", { status })),
  editLines: (orderId: number, edits: LineEdit[]) =>
    call<OrderDTO>(`/api/orders/${orderId}/lines`, json("PATCH", { edits })),
  voiceFix: (orderId: number, upload: VoiceUpload) =>
    call<VoiceFixResult>(`/api/orders/${orderId}/fix`, voice(upload)),
  listOrders: (scope: "today" | "all" = "today", buyerId?: number | null) => {
    const params = new URLSearchParams({ scope });
    if (buyerId != null) params.set("buyerId", String(buyerId));
    return call<OrderSummaryDTO[]>(`/api/orders?${params.toString()}`);
  },

  // Items and rates
  listItems: (query?: string) =>
    call<ItemDTO[]>(query ? `/api/items?${new URLSearchParams({ q: query }).toString()}` : "/api/items"),
  createItem: (input: NewItemInput) => call<ItemDTO>("/api/items", json("POST", input)),
  addItem: (input: NamedItemInput) => call<ItemDTO>("/api/items", json("POST", input)),
  updateItem: (itemId: number, patch: ItemPatchInput) =>
    call<ItemDTO>(`/api/items/${itemId}`, json("PATCH", patch)),
  ratesByVoice: (upload: VoiceUpload) => call<RatesVoiceResult>("/api/rates/voice", voice(upload)),

  // Buyers
  listBuyers: () => call<BuyerRefDTO[]>("/api/buyers"),
  getBuyer: (buyerId: number) => call<BuyerDTO>(`/api/buyers/${buyerId}`),
  createBuyer: (name: string) => call<BuyerRefDTO>("/api/buyers", json("POST", { name })),
  repeatLastOrder: (buyerId: number) => call<OrderDTO>(`/api/buyers/${buyerId}/repeat`, { method: "POST" }),

  // Samples
  listSamples: () => call<SampleDTO[]>("/api/samples"),

  // Setup and shop
  /** `language`: the one picked during onboarding, used instead of the saved shop language. */
  onboardingItems: (upload: VoiceUpload, language?: Lang) =>
    call<OnboardingItemsResult>(
      "/api/onboarding/items",
      voice(upload, language === undefined ? {} : { language }),
    ),
  completeOnboarding: (input: CompleteOnboardingInput) =>
    call<ShopDTO>("/api/onboarding/complete", json("POST", input)),
  restoreDemo: () => call<ShopDTO>("/api/shop/demo", { method: "POST" }),
  updateShop: (patch: ShopPatchInput) => call<ShopDTO>("/api/shop", json("PATCH", patch)),

  // Status and stats
  getStats: () => call<StatsDTO>("/api/stats"),
  getStatus: () => call<StatusDTO>("/api/status"),
};

export type Api = typeof api;
