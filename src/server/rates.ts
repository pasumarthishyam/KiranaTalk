import { eq } from "drizzle-orm";
import { getDb, type Db } from "@/db/client";
import { items } from "@/db/schema";
import type { RateUpdate } from "@/engine/types";
import type { RatesVoiceResult } from "@/lib/api-client";
import type { RateChangeDTO } from "@/lib/api-types";
import { catalogueMap, loadCatalogue, mostOrderedItemNames, setShopRate } from "./catalogue";
import { lineName } from "./lines";
import { readVoiceInput, type VoiceInput } from "./orders";
import { getProviders } from "./providers";
import { getShop } from "./shop";

/**
 * "pappu 150, oil 135": sets the shop rate of each item named, and nothing else. A rate is per
 * the unit said, else the item's default unit; an item said twice keeps the last rate. A rate said
 * for a unit other than the one the shop rate is kept in comes back with `applied: false`. A rate
 * said at the value the shop already has is saved (it confirms the rate is current) and comes back
 * with `unchanged: true`, so it is not reported as a change.
 */
export async function applyRatesByVoice(input: VoiceInput, db: Db = getDb()): Promise<RatesVoiceResult> {
  const shop = getShop(db);
  const heard = await readVoiceInput(input, () => mostOrderedItemNames(50, db), db);
  const catalogue = loadCatalogue(db);
  const { understanding } = getProviders();
  const { value: updates } = await understanding.extractRates({
    text: heard,
    lang: shop.language,
    catalogue,
  });

  const byId = catalogueMap(catalogue);
  const latest = new Map<number, RateUpdate>();
  for (const update of updates) {
    if (byId.has(update.itemId) && Number.isInteger(update.ratePaise) && update.ratePaise > 0) {
      latest.set(update.itemId, update);
    }
  }

  const now = Date.now();
  const changes: RateChangeDTO[] = [];
  db.transaction(() => {
    for (const update of latest.values()) {
      const item = byId.get(update.itemId);
      if (!item) continue;
      const name = lineName(item.id, item.nameEn, byId, shop.language);
      // The shop holds one rate, for the item's default unit (as `saveRate` on a draft): a rate said
      // for another unit moves the default unit only while the shop has no rate yet; otherwise it is
      // reported back as not applied, so a per-bag rate never replaces the per-kg rate.
      const unit = update.unit ?? item.defaultUnit;
      if (unit !== item.defaultUnit) {
        if (item.ratePaise !== null) {
          changes.push({
            itemId: item.id,
            name,
            oldRatePaise: null,
            newRatePaise: update.ratePaise,
            unit,
            heard: update.heard,
            applied: false,
            notAppliedReason: "other_unit",
            shopUnit: item.defaultUnit,
            shopRatePaise: item.ratePaise,
          });
          continue;
        }
        db.update(items).set({ defaultUnit: unit }).where(eq(items.id, item.id)).run();
      }
      const oldRatePaise = unit === item.defaultUnit ? item.ratePaise : null;
      setShopRate(item.id, update.ratePaise, db, now);
      changes.push({
        itemId: item.id,
        name,
        oldRatePaise,
        newRatePaise: update.ratePaise,
        unit,
        heard: update.heard,
        applied: true,
        ...(oldRatePaise === update.ratePaise ? { unchanged: true } : {}),
      });
    }
  });
  return { heard, changes };
}
