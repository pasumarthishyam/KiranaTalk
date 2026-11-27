/**
 * Spec 14: each seed sample order, run through the rules provider and reconcile with its buyer,
 * produces exactly its expected lines.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  loadSeedBuyers,
  loadSeedCatalogue,
  loadSeedSamples,
  seedCatalogueItems,
  seedDir,
} from "@/db/seed-data";
import { qtyToMilli, rupeesToPaise } from "@/lib/money";
import { buildDraft } from "@/engine/reconcile";
import { createRulesProvider } from "@/engine/rules-provider";
import type { BuyerContext } from "@/engine/types";
import { NOW, STALE_DAYS } from "./fixtures";

const files = ["catalogue.json", "buyers.json", path.join("samples", "samples.json")];
const present = files.every((file) => fs.existsSync(path.join(seedDir(), file)));

describe.skipIf(!present)("seed sample orders", () => {
  const seedItems = present ? loadSeedCatalogue() : [];
  const catalogue = seedCatalogueItems(seedItems, NOW);
  const idByKey = new Map(seedItems.map((item, index) => [item.key, index + 1]));
  const keyById = new Map(seedItems.map((item, index) => [index + 1, item.key]));
  const idOf = (key: string): number => {
    const id = idByKey.get(key);
    if (id === undefined) throw new Error(`seed item "${key}" is not in catalogue.json`);
    return id;
  };

  const buyers = new Map<string, BuyerContext>(
    (present ? loadSeedBuyers() : []).map((buyer, index) => [
      buyer.key,
      {
        buyerId: index + 1,
        name: buyer.name,
        usual: buyer.usual.map((row) => ({
          itemId: idOf(row.item),
          usualQtyMilli: qtyToMilli(row.qty),
          unit: row.unit,
          lastRatePaise: row.rateRupees === undefined ? null : rupeesToPaise(row.rateRupees),
          lastRateAt: row.rateRupees === undefined ? null : NOW,
          timesOrdered: 1,
        })),
      },
    ]),
  );

  const rules = createRulesProvider();
  for (const sample of present ? loadSeedSamples() : []) {
    it(sample.id, async () => {
      const buyer = sample.buyer === null ? undefined : buyers.get(sample.buyer);
      const extract = await rules.extractOrder({
        text: sample.transcript,
        lang: sample.language,
        catalogue,
        buyer,
      });
      const draft = buildDraft({ extract, catalogue, buyer, now: NOW, staleDays: STALE_DAYS });
      const produced = draft.map((line) => [
        line.itemId === null ? `unmatched: ${line.heardText}` : keyById.get(line.itemId),
        line.qtyMilli,
        line.unit,
      ]);
      const expected = sample.expected.map((line) => [line.item, qtyToMilli(line.qty), line.unit]);
      expect(produced).toEqual(expected);
    });
  }
});
