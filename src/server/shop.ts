import { asc, eq } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import { shops, type ShopRow } from "@/db/schema";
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

export function toShopDTO(shop: ShopRow): ShopDTO {
  return { id: shop.id, name: shop.name, phone: shop.phone, language: shop.language, isDemo: shop.isDemo };
}

export function updateShop(
  patch: Partial<Pick<ShopRow, "name" | "phone" | "language" | "isDemo">>,
  db: Db = getDb(),
): ShopRow {
  const shop = getShop(db);
  const updated = db.update(shops).set(patch).where(eq(shops.id, shop.id)).returning().get();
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

/** Which providers are live. Drives the demo-mode banner and the mic's capture path. */
export function getStatus(env: Env = getEnv(), db: Db = getDb()): StatusDTO {
  const speech = env.sarvamApiKey ? "sarvam" : "browser";
  const understanding = env.anthropicApiKey ? "claude" : "rules";
  return {
    shop: toShopDTO(getShop(db)),
    speech,
    understanding,
    demoMode: speech !== "sarvam" || understanding !== "claude",
  };
}
