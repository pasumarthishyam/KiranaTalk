import path from "node:path";
import { count } from "drizzle-orm";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { qtyToMilli, rupeesToPaise } from "@/lib/money";
import { getDb, type Db } from "./client";
import { buyerItems, buyers, items, shops } from "./schema";
import { loadSeedBuyers, loadSeedCatalogue, loadSeedShop, seedRateUpdatedAt } from "./seed-data";

/**
 * Runs on server start (see `src/instrumentation.ts`): apply migrations, then seed the demo shop
 * when the database is empty. Both steps are safe to repeat.
 */
export function migrateAndSeed(db: Db = getDb()): void {
  migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  seedIfEmpty(db);
}

/** Seeds one demo shop, the starter catalogue and three fictional buyers (spec 12). */
export function seedIfEmpty(db: Db, now: number = Date.now()): boolean {
  const existing = db.select({ n: count() }).from(shops).get();
  if (existing && existing.n > 0) return false;

  const seedShop = loadSeedShop();
  const catalogue = loadSeedCatalogue();
  const seedBuyers = loadSeedBuyers();

  db.transaction((tx) => {
    const shop = tx
      .insert(shops)
      .values({ name: seedShop.name, phone: seedShop.phone, language: seedShop.language, isDemo: true })
      .returning({ id: shops.id })
      .get();

    const itemIdByKey = new Map<string, number>();
    for (const item of catalogue) {
      const ratePaise = item.rateRupees === null ? null : rupeesToPaise(item.rateRupees);
      const row = tx
        .insert(items)
        .values({
          shopId: shop.id,
          nameEn: item.nameEn,
          nameTe: item.nameTe,
          nameHi: item.nameHi,
          aliases: item.aliases,
          defaultUnit: item.defaultUnit,
          ratePaise,
          rateUpdatedAt: seedRateUpdatedAt(item, now),
          rateType: item.rateType,
          isStarter: true,
        })
        .returning({ id: items.id })
        .get();
      itemIdByKey.set(item.key, row.id);
    }

    for (const seedBuyer of seedBuyers) {
      const buyer = tx
        .insert(buyers)
        .values({ shopId: shop.id, name: seedBuyer.name })
        .returning({ id: buyers.id })
        .get();

      for (const usual of seedBuyer.usual) {
        const itemId = itemIdByKey.get(usual.item);
        if (itemId === undefined) {
          throw new Error(`seed/buyers.json: "${seedBuyer.key}" refers to unknown item "${usual.item}"`);
        }
        const special = usual.rateRupees === undefined ? null : rupeesToPaise(usual.rateRupees);
        tx.insert(buyerItems)
          .values({
            buyerId: buyer.id,
            itemId,
            usualQtyMilli: qtyToMilli(usual.qty),
            unit: usual.unit,
            lastRatePaise: special,
            lastRateAt: special === null ? null : now,
            timesOrdered: 3,
          })
          .run();
      }
    }
  });

  return true;
}
