/**
 * Accuracy and speed of order understanding on the sample orders in `seed/samples`.
 *
 *   npm run eval
 *
 * Always measures the no-key rules provider. When ANTHROPIC_API_KEY is set (in the environment
 * or in `.env`) it also measures Claude on the same transcripts. A line counts as correct only
 * when item, quantity and unit all match the expected bill. Output is a Markdown table, ready
 * for the README.
 */
import {
  buildDraft,
  createRulesProvider,
  suggestBuyers,
  type BuyerContext,
  type UnderstandingProvider,
} from "@/engine";
import {
  loadSeedBuyers,
  loadSeedCatalogue,
  loadSeedSamples,
  seedCatalogueItems,
  type SeedSample,
} from "@/db/seed-data";
import { getEnv } from "@/lib/env";
import { qtyToMilli, rupeesToPaise } from "@/lib/money";
import { createClaudeProvider } from "@/understanding/claude";

interface Row {
  sample: string;
  kind: string;
  expected: number;
  correct: number;
  extra: number;
  buyerGuessed: boolean | null;
  ms: number;
}

const now = Date.now();
const env = getEnv();
const seedItems = loadSeedCatalogue();
const catalogue = seedCatalogueItems(seedItems, now);
const idByKey = new Map(seedItems.map((item, index) => [item.key, index + 1]));
const keyById = new Map(seedItems.map((item, index) => [index + 1, item.key]));

function itemId(key: string): number {
  const id = idByKey.get(key);
  if (id === undefined) throw new Error(`seed item "${key}" is not in catalogue.json`);
  return id;
}

const seedBuyers = loadSeedBuyers();
const buyers: BuyerContext[] = seedBuyers.map((buyer, index) => ({
  buyerId: index + 1,
  name: buyer.name,
  usual: buyer.usual.map((row) => ({
    itemId: itemId(row.item),
    usualQtyMilli: qtyToMilli(row.qty),
    unit: row.unit,
    lastRatePaise: row.rateRupees === undefined ? null : rupeesToPaise(row.rateRupees),
    lastRateAt: row.rateRupees === undefined ? null : now,
    timesOrdered: 3,
  })),
}));
const buyerByKey = new Map(seedBuyers.map((buyer, index) => [buyer.key, buyers[index]]));

async function evaluate(provider: UnderstandingProvider, sample: SeedSample): Promise<Row> {
  const buyer = sample.buyer === null ? undefined : buyerByKey.get(sample.buyer);
  const started = performance.now();
  const extract = await provider.extractOrder({
    text: sample.transcript,
    lang: sample.language,
    catalogue,
    buyer,
  });
  const draft = buildDraft({ extract, catalogue, buyer, now, staleDays: env.rateStaleDays });
  const ms = performance.now() - started;

  const produced = draft.map((line) =>
    [line.itemId === null ? "?" : keyById.get(line.itemId), line.qtyMilli, line.unit].join("|"),
  );
  const remaining = [...produced];
  let correct = 0;
  for (const line of sample.expected) {
    const index = remaining.indexOf([line.item, qtyToMilli(line.qty), line.unit].join("|"));
    if (index >= 0) {
      correct += 1;
      remaining.splice(index, 1);
    }
  }

  // The buyer guess uses only what was heard, before any usual list is applied.
  const heardIds = extract.lines.flatMap((line) => (line.itemId === null ? [] : [line.itemId]));
  const top = suggestBuyers(heardIds, buyers)[0];
  const buyerGuessed = buyer === undefined || extract.relativeToUsual ? null : top?.buyerId === buyer.buyerId;

  return {
    sample: sample.id,
    kind: sample.kind,
    expected: sample.expected.length,
    correct,
    extra: remaining.length,
    buyerGuessed,
    ms,
  };
}

function percent(part: number, whole: number): string {
  return whole === 0 ? "n/a" : `${Math.round((part / whole) * 100)}%`;
}

function printTable(title: string, rows: Row[]): void {
  const expected = rows.reduce((sum, row) => sum + row.expected, 0);
  const correct = rows.reduce((sum, row) => sum + row.correct, 0);
  const extra = rows.reduce((sum, row) => sum + row.extra, 0);
  console.log(`\n### ${title}\n`);
  console.log(
    "| Sample | Kind | Lines expected | Lines correct | Wrong or extra lines | Buyer guessed | Time |",
  );
  console.log("| --- | --- | ---: | ---: | ---: | --- | ---: |");
  for (const row of rows) {
    const guessed = row.buyerGuessed === null ? "n/a" : row.buyerGuessed ? "yes" : "no";
    console.log(
      `| ${row.sample} | ${row.kind} | ${row.expected} | ${row.correct} | ${row.extra} | ${guessed} | ${row.ms.toFixed(0)} ms |`,
    );
  }
  console.log(
    `| **All** | | **${expected}** | **${correct} (${percent(correct, expected)})** | **${extra}** | | |`,
  );
}

async function run(provider: UnderstandingProvider, title: string): Promise<void> {
  const rows: Row[] = [];
  for (const sample of loadSeedSamples()) {
    rows.push(await evaluate(provider, sample));
  }
  printTable(title, rows);
}

async function main(): Promise<void> {
  console.log(
    `Catalogue: ${catalogue.length} items. Buyers: ${buyers.length}. Samples: ${loadSeedSamples().length}.`,
  );
  await run(createRulesProvider(), "Rules provider (no keys)");

  if (env.anthropicApiKey) {
    await run(
      createClaudeProvider({ apiKey: env.anthropicApiKey, model: env.anthropicModel }),
      `Claude (${env.anthropicModel})`,
    );
  } else {
    console.log("\nANTHROPIC_API_KEY is not set, so Claude was not measured.");
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
