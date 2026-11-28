import { eq, inArray, sql } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import { seedIfEmpty } from "@/db/bootstrap";
import { buyerItems, buyers, corrections, items, orderLines, orders, shops } from "@/db/schema";
import type { Lang, Unit } from "@/engine/types";
import type { OnboardingItemsResult } from "@/lib/api-client";
import type { OnboardingItemDTO, ShopDTO } from "@/lib/api-types";
import { AppError } from "@/lib/errors";
import { catalogueMap, loadCatalogue, mostOrderedItemNames } from "./catalogue";
import { lineName } from "./lines";
import { readVoiceInput, type VoiceInput } from "./orders";
import { getProviders } from "./providers";
import { getShop, toShopDTO } from "./shop";
import { removeAudioFiles } from "./uploads";

/** First-run setup ("Set up my own shop") and the way back to the demo shop. */

/**
 * Parses "kandi pappu kilo 140, oil 135" into items with units and rates. Saves nothing.
 * `language` is the one picked in the first onboarding step: it is not saved until "Done", so
 * the recording is transcribed and the items are named in it rather than in the saved shop language.
 */
export async function parseOnboardingItems(
  input: VoiceInput,
  db: Db = getDb(),
  language?: Lang,
): Promise<OnboardingItemsResult> {
  const lang = language ?? getShop(db).language;
  const heard = await readVoiceInput(input, () => mostOrderedItemNames(50, db), db, lang);
  const catalogue = loadCatalogue(db);
  const byId = catalogueMap(catalogue);
  const { understanding } = getProviders();
  const { value: spoken } = await understanding.extractCatalogueItems({
    text: heard,
    lang,
    catalogue,
  });

  const parsed = spoken
    .filter((item) => item.name.trim() !== "" || item.itemId !== null)
    .map((item): OnboardingItemDTO => {
      const known = item.itemId === null ? undefined : byId.get(item.itemId);
      return {
        itemId: known ? known.id : null,
        name: known ? lineName(known.id, known.nameEn, byId, lang) : item.name.trim(),
        unit: item.unit ?? known?.defaultUnit ?? "kg",
        ratePaise: item.ratePaise,
        heard: item.name,
      };
    });
  return { heard, items: parsed };
}

export interface OnboardingItemInput {
  itemId: number | null;
  name: string;
  unit: Unit;
  ratePaise: number | null;
}

export interface CompleteOnboardingInput {
  shopName: string;
  language: Lang;
  phone?: string;
  items: OnboardingItemInput[];
}

/**
 * Turns the demo shop into the retailer's own: all buyers and orders go, every rate is blanked,
 * then the shop details are set, matched items get their rate and unit, and new items are added.
 * One transaction: a failure leaves the demo shop as it was.
 */
export function completeOnboarding(input: CompleteOnboardingInput, db: Db = getDb()): ShopDTO {
  const shop = getShop(db);
  const name = input.shopName.trim();
  if (name === "") throw new AppError("INVALID_INPUT", "The shop needs a name.");
  const now = Date.now();
  const known = new Set(loadCatalogue(db).map((item) => item.id));
  let audioPaths: (string | null)[] = [];

  db.transaction(() => {
    const orderRows = db
      .select({ id: orders.id, audioPath: orders.audioPath })
      .from(orders)
      .where(eq(orders.shopId, shop.id))
      .all();
    const orderIds = orderRows.map((row) => row.id);
    audioPaths = orderRows.map((row) => row.audioPath);
    if (orderIds.length > 0) {
      db.delete(corrections).where(inArray(corrections.orderId, orderIds)).run();
      db.delete(orderLines).where(inArray(orderLines.orderId, orderIds)).run();
      db.delete(orders).where(inArray(orders.id, orderIds)).run();
    }
    const buyerIds = db
      .select({ id: buyers.id })
      .from(buyers)
      .where(eq(buyers.shopId, shop.id))
      .all()
      .map((row) => row.id);
    if (buyerIds.length > 0) {
      db.delete(buyerItems).where(inArray(buyerItems.buyerId, buyerIds)).run();
      db.delete(buyers).where(inArray(buyers.id, buyerIds)).run();
    }
    db.update(items).set({ ratePaise: null, rateUpdatedAt: null }).where(eq(items.shopId, shop.id)).run();
    db.update(shops)
      .set({
        name,
        nameTe: null,
        nameHi: null,
        nameEn: null,
        language: input.language,
        phone: input.phone?.trim() ?? shop.phone,
        isDemo: false,
        lastBillSeq: 0,
      })
      .where(eq(shops.id, shop.id))
      .run();

    for (const item of input.items) {
      const rateUpdatedAt = item.ratePaise === null ? null : now;
      if (item.itemId !== null && known.has(item.itemId)) {
        db.update(items)
          .set({ ratePaise: item.ratePaise, rateUpdatedAt, defaultUnit: item.unit })
          .where(eq(items.id, item.itemId))
          .run();
        continue;
      }
      const spokenName = item.name.trim();
      if (spokenName === "") continue;
      db.insert(items)
        .values({
          shopId: shop.id,
          nameEn: spokenName,
          nameTe: null,
          nameHi: null,
          aliases: [],
          defaultUnit: item.unit,
          ratePaise: item.ratePaise,
          rateUpdatedAt,
          rateType: "fixed",
          isStarter: false,
        })
        .run();
    }
  });

  // Only once the orders are really gone (the transaction committed) do their recordings go.
  removeAudioFiles(audioPaths);
  return toShopDTO(getShop(db));
}

/**
 * Wipes everything and seeds the demo shop again, for a judge who wants the demo back.
 * Ids restart at 1 so the seeded catalogue keeps the ids the tests and eval expect.
 */
export function restoreDemo(db: Db = getDb()): ShopDTO {
  let audioPaths: (string | null)[] = [];
  db.transaction(() => {
    audioPaths = db
      .select({ audioPath: orders.audioPath })
      .from(orders)
      .all()
      .map((row) => row.audioPath);
    db.delete(corrections).run();
    db.delete(orderLines).run();
    db.delete(orders).run();
    db.delete(buyerItems).run();
    db.delete(buyers).run();
    db.delete(items).run();
    db.delete(shops).run();
    db.run(
      sql`delete from sqlite_sequence where name in ('shops', 'items', 'buyers', 'orders', 'order_lines', 'corrections')`,
    );
    seedIfEmpty(db);
  });
  removeAudioFiles(audioPaths);
  return toShopDTO(getShop(db));
}
