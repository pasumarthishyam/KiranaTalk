import { asc, eq } from "drizzle-orm";
import { LIVE_URL } from "@/content/story";
import { getDb, type Db } from "@/db/client";
import { shops, type ShopRow } from "@/db/schema";
import { localName } from "@/engine";
import type { Lang } from "@/engine/types";
import type { ShopDTO, StatusDTO } from "@/lib/api-types";
import { getEnv, type Env } from "@/lib/env";
import { AppError } from "@/lib/errors";

/** Round 2 runs one shop per installation: the first row is "the shop". */
export function getShop(db: Db = getDb()): ShopRow {
  const shop = db.select().from(shops).orderBy(asc(shops.id)).limit(1).get();
  if (!shop) throw new AppError("NOT_FOUND", "No shop is set up yet.");
  return shop;
}

/** The shop for the screens: its name is in the shop's own language (the one the app is set to). */
export function toShopDTO(shop: ShopRow): ShopDTO {
  return {
    id: shop.id,
    name: localName(shop, shop.language),
    phone: shop.phone,
    language: shop.language,
    isDemo: shop.isDemo,
  };
}

export function updateShop(
  patch: Partial<Pick<ShopRow, "name" | "phone" | "language" | "isDemo">>,
  db: Db = getDb(),
): ShopRow {
  const shop = getShop(db);
  // A newly typed name replaces the proofread forms of the old one.
  const renamed = patch.name !== undefined && patch.name !== shop.name;
  const set = renamed ? { ...patch, nameTe: null, nameHi: null, nameEn: null } : patch;
  const updated = db.update(shops).set(set).where(eq(shops.id, shop.id)).returning().get();
  return updated ?? shop;
}

/** The shop's language, or Telugu when the database cannot be read (never block a page on this). */
export function getShopLanguage(): Lang {
  try {
    return getShop().language;
  } catch {
    return "te";
  }
}

/** Which speech and matching providers the keys in the environment switch on. Needs no database. */
export function liveProviders(env: Env = getEnv()): Pick<StatusDTO, "speech" | "understanding" | "liveUrl"> {
  const speech = env.sarvamApiKey ? "sarvam" : "browser";
  const understanding = env.anthropicApiKey ? "claude" : "rules";
  return {
    speech,
    understanding,
    // A copy that cannot transcribe a voice note points at the live one, unless it is the live one.
    liveUrl: speech === "sarvam" || env.publicBaseUrl === LIVE_URL ? null : LIVE_URL,
  };
}

/** Which providers are live. Drives the demo-mode banner and the mic's capture path. */
export function getStatus(env: Env = getEnv(), db: Db = getDb()): StatusDTO {
  const providers = liveProviders(env);
  return {
    shop: toShopDTO(getShop(db)),
    ...providers,
    demoMode: providers.speech !== "sarvam" || providers.understanding !== "claude",
  };
}
