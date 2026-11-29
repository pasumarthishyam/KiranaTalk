import {
  loadSeedBuyers,
  loadSeedCatalogue,
  loadSeedSamples,
  seedBuyerContexts,
  seedCatalogueItems,
  type SeedSample,
} from "@/db/seed-data";
import { SAME_ORDER } from "@/content/story";
import {
  buildDraft,
  computeTotals,
  createRulesProvider,
  type DraftLine,
  type LineFlag,
  type Unit,
} from "@/engine";
import { translate } from "@/i18n";
import { getEnv } from "@/lib/env";
import { formatQty, formatRupees, qtyToMilli } from "@/lib/money";

/**
 * Worked examples for the About page, `llms-full.txt` and `/api/about`: each sample order in
 * `seed/samples` run through the real engine, so the bills shown there are computed, never typed.
 *
 * It uses the no-key rules provider on purpose. The result is the same on every deployment, costs
 * nothing per page view, and is what a visitor gets from `docker compose up` with no keys. Nothing
 * here touches the database: a visitor who edits the demo shop cannot change what this returns.
 */

export interface ShowcaseLine {
  /** The catalogue item in English, or the words heard when nothing matched. */
  name: string;
  /** The same item in Telugu, as it is printed on a Telugu bill. */
  nameTe: string | null;
  qtyMilli: number;
  /** "1½", "30" */
  qty: string;
  unit: Unit;
  /** The unit as an English word: "kg", "packet". */
  unitLabel: string;
  ratePaise: number | null;
  /** "₹48", or null while the rate is blank. */
  rate: string | null;
  amountPaise: number;
  amount: string;
  /** "said": the buyer named this item. "usual": filled in from the buyer's usual list. */
  source: "said" | "usual";
  /** The buyer's own words for a "said" line, in their script. */
  heard: string;
  flags: LineFlag[];
}

export interface ShowcaseExample {
  id: string;
  kind: SeedSample["kind"];
  language: SeedSample["language"];
  title: string;
  /** What the speech step returns for the recording, or the typed text itself. */
  transcript: string;
  buyer: { name: string; nameTe: string } | null;
  /** True for "same as yesterday": the spoken lines are changes to the buyer's usual list. */
  relativeToUsual: boolean;
  lines: ShowcaseLine[];
  /** Items the buyer asked to leave out ("no groundnuts"). */
  removed: { name: string; heard: string }[];
  /** Lines the buyer named, and lines that came only from the usual list. */
  saidCount: number;
  usualCount: number;
  totalPaise: number;
  total: string;
  /** Lines in the hand-written expected bill, and how many the engine reproduced exactly. */
  expectedCount: number;
  correctCount: number;
  /**
   * Understanding, reconciling and pricing, in milliseconds, as it happened on this server. It is
   * a raw reading, not a benchmark: the first sample after a start also pays for warming up.
   */
  engineMs: number;
}

/** One wording of the same short order (`SAME_ORDER` in the story) and the bill the engine drafts. */
export interface ShowcaseVariant {
  label: string;
  language: SeedSample["language"];
  text: string;
  lines: ShowcaseLine[];
  totalPaise: number;
  total: string;
}

export interface Showcase {
  examples: ShowcaseExample[];
  /** The same order written in each language and script. */
  sameOrder: ShowcaseVariant[];
  /** True when every wording came to the same lines and the same total. */
  sameOrderAgrees: boolean;
  catalogueCount: number;
  buyerCount: number;
  expectedTotal: number;
  correctTotal: number;
}

/** How many expected lines the draft reproduced: item, quantity and unit must all match. */
function countCorrect(produced: string[], expected: string[]): number {
  const remaining = [...produced];
  let correct = 0;
  for (const line of expected) {
    const index = remaining.indexOf(line);
    if (index >= 0) {
      correct += 1;
      remaining.splice(index, 1);
    }
  }
  return correct;
}

async function compute(): Promise<Showcase> {
  const now = Date.now();
  const seedItems = loadSeedCatalogue();
  const seedBuyers = loadSeedBuyers();
  const catalogue = seedCatalogueItems(seedItems, now);
  const contexts = seedBuyerContexts(seedItems, seedBuyers, now);
  const keyById = new Map(seedItems.map((item, index) => [index + 1, item.key]));
  const itemById = new Map(catalogue.map((item) => [item.id, item]));
  const provider = createRulesProvider();
  const staleDays = getEnv().rateStaleDays;

  const toLine = (line: DraftLine): ShowcaseLine => {
    const item = line.itemId === null ? undefined : itemById.get(line.itemId);
    return {
      name: item?.nameEn ?? line.heardText,
      nameTe: item?.nameTe ?? null,
      qtyMilli: line.qtyMilli,
      qty: formatQty(line.qtyMilli),
      unit: line.unit,
      unitLabel: translate("en", `units.${line.unit}`),
      ratePaise: line.ratePaise,
      rate: line.ratePaise === null ? null : formatRupees(line.ratePaise),
      amountPaise: line.amountPaise,
      amount: formatRupees(line.amountPaise),
      source: line.heardText ? "said" : "usual",
      heard: line.heardText,
      flags: line.flags,
    };
  };

  const examples: ShowcaseExample[] = [];
  for (const sample of loadSeedSamples()) {
    const buyerIndex = seedBuyers.findIndex((buyer) => buyer.key === sample.buyer);
    const buyer = buyerIndex < 0 ? undefined : contexts[buyerIndex];
    const seedBuyer = buyerIndex < 0 ? undefined : seedBuyers[buyerIndex];

    const started = performance.now();
    const extract = await provider.extractOrder({
      text: sample.transcript,
      lang: sample.language,
      catalogue,
      buyer,
    });
    const draft = buildDraft({ extract, catalogue, buyer, now, staleDays });
    const totals = computeTotals(draft);
    const engineMs = Math.round((performance.now() - started) * 10) / 10;

    const lines = draft.map(toLine);

    const produced = draft.map((line) =>
      [line.itemId === null ? "?" : keyById.get(line.itemId), line.qtyMilli, line.unit].join("|"),
    );
    const expected = sample.expected.map((line) => [line.item, qtyToMilli(line.qty), line.unit].join("|"));
    const saidCount = lines.filter((line) => line.source === "said").length;

    examples.push({
      id: sample.id,
      kind: sample.kind,
      language: sample.language,
      title: sample.title.en,
      transcript: sample.transcript,
      buyer: seedBuyer
        ? { name: seedBuyer.names?.en ?? seedBuyer.name, nameTe: seedBuyer.names?.te ?? seedBuyer.name }
        : null,
      relativeToUsual: extract.relativeToUsual,
      lines,
      removed: extract.lines
        .filter((line) => line.action === "remove")
        .map((line) => ({
          name: (line.itemId === null ? undefined : itemById.get(line.itemId)?.nameEn) ?? line.heard,
          heard: line.heard,
        })),
      saidCount,
      usualCount: lines.length - saidCount,
      totalPaise: totals.totalPaise,
      total: formatRupees(totals.totalPaise),
      expectedCount: expected.length,
      correctCount: countCorrect(produced, expected),
      engineMs,
    });
  }

  // The same short order in each language and script, with no buyer: the shop's own rates apply.
  const sameOrder: ShowcaseVariant[] = [];
  for (const variant of SAME_ORDER) {
    const extract = await provider.extractOrder({ text: variant.text, lang: variant.lang, catalogue });
    const draft = buildDraft({ extract, catalogue, now, staleDays });
    const totals = computeTotals(draft);
    sameOrder.push({
      label: variant.label,
      language: variant.lang,
      text: variant.text,
      lines: draft.map(toLine),
      totalPaise: totals.totalPaise,
      total: formatRupees(totals.totalPaise),
    });
  }
  /** What a bill comes to, apart from the words it was said in. */
  const billOf = (variant: ShowcaseVariant) =>
    JSON.stringify([
      variant.totalPaise,
      variant.lines.map((line) => [line.name, line.qtyMilli, line.unit, line.amountPaise]),
    ]);
  const first = sameOrder[0];

  return {
    examples,
    sameOrder,
    sameOrderAgrees:
      first !== undefined &&
      first.lines.length > 0 &&
      sameOrder.every(
        (variant) =>
          billOf(variant) === billOf(first) && variant.lines.every((line) => line.ratePaise !== null),
      ),
    catalogueCount: catalogue.length,
    buyerCount: seedBuyers.length,
    expectedTotal: examples.reduce((sum, example) => sum + example.expectedCount, 0),
    correctTotal: examples.reduce((sum, example) => sum + example.correctCount, 0),
  };
}

let cached: Promise<Showcase> | null = null;

/** The worked examples, computed once per server process (the seed files do not change while it runs). */
export function getShowcase(): Promise<Showcase> {
  cached ??= compute().catch((error: unknown) => {
    cached = null;
    throw error;
  });
  return cached;
}
