/**
 * Adversarial cases from an independent review: real kirana orders against the real seed catalogue,
 * plus boundary checks on money, pricing, reconcile flags, buyer suggestion and learning.
 */
import { describe, expect, it } from "vitest";
import { seedCatalogueItems } from "@/db/seed-data";
import { applyFixOps } from "@/engine/fix";
import { learnFromOrder } from "@/engine/learn";
import { parseQuantity } from "@/engine/parse-quantity";
import { resolveRate } from "@/engine/pricing";
import { buildDraft } from "@/engine/reconcile";
import { createRulesProvider } from "@/engine/rules-provider";
import { suggestBuyers } from "@/engine/suggest-buyer";
import { computeTotals } from "@/engine/totals";
import type { BuyerContext, CatalogueItem, DraftLine, ExtractResult, Lang, UsualItem } from "@/engine/types";
import { lineAmountPaise, qtyToMilli } from "@/lib/money";
import { DAY, NOW, STALE_DAYS } from "./fixtures";

const SEED = seedCatalogueItems(undefined, NOW);
const idOf = (nameEn: string): number => {
  const item = SEED.find((candidate) => candidate.nameEn === nameEn);
  if (!item) throw new Error(`no seed item "${nameEn}"`);
  return item.id;
};
const itemOf = (id: number): CatalogueItem => {
  const item = SEED.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`no seed item ${id}`);
  return item;
};

const S = {
  rice: idOf("Rice"),
  oil: idOf("Sunflower Oil"),
  groundnutOil: idOf("Groundnut Oil"),
  sesameOil: idOf("Sesame Oil"),
  toorDal: idOf("Toor Dal"),
  chanaDal: idOf("Chana Dal"),
  uradDal: idOf("Urad Dal"),
  moongDal: idOf("Moong Dal"),
  besan: idOf("Besan"),
  driedPeas: idOf("Dried Peas"),
  idliRava: idOf("Idli Rava"),
  bombayRava: idOf("Bombay Rava"),
  sugar: idOf("Sugar"),
  salt: idOf("Salt"),
  tastingSalt: idOf("Tasting Salt"),
  redChilli: idOf("Dried Red Chilli"),
  greenChilli: idOf("Green Chilli"),
  fenugreek: idOf("Fenugreek Seeds"),
  fennel: idOf("Fennel Seeds"),
  tamarind: idOf("Tamarind"),
  mealMaker: idOf("Meal Maker"),
  hing: idOf("Hing"),
  cumin: idOf("Cumin"),
};

const rules = createRulesProvider();
const extract = (text: string, lang: Lang = "en", buyer?: BuyerContext) =>
  rules.extractOrder({ text, lang, catalogue: SEED, buyer });
const brief = (result: ExtractResult) =>
  result.lines.map((line) => [line.itemId, line.qty, line.unit, line.action]);

const usualRow = (
  itemId: number,
  qty: number,
  unit: UsualItem["unit"],
  rate: number | null = null,
): UsualItem => ({
  itemId,
  usualQtyMilli: qtyToMilli(qty),
  unit,
  lastRatePaise: rate,
  lastRateAt: rate === null ? null : NOW,
  timesOrdered: 3,
});

const CURRY: BuyerContext = {
  buyerId: 11,
  name: "Curry point",
  usual: [
    usualRow(S.rice, 2, "bag"),
    usualRow(S.oil, 10, "packet", 14500),
    usualRow(S.toorDal, 5, "kg"),
    usualRow(S.mealMaker, 2, "kg"),
    usualRow(S.tamarind, 1, "kg"),
  ],
};
const draftCtx = (buyer?: BuyerContext) => ({ catalogue: SEED, buyer, now: NOW, staleDays: STALE_DAYS });

describe("review: quantity words", () => {
  it.each([
    ["biyyam rendu", 2, null],
    ["biyyam ara kilo", 0.5, "kg"],
    ["sugar half kilo", 0.5, "kg"],
    ["sugar 1.5kg", 1.5, "kg"],
    ["hing 250 g", 250, "g"],
    ["chinthapandu 1 1/2", 1.5, null],
    ["పప్పు పావు కిలో", 0.25, "kg"],
    ["चीनी डेढ़ किलो", 1.5, "kg"],
    ["పప్పు ముప్పావు కిలో", 0.75, "kg"],
    ["चीनी ढाई किलो", 2.5, "kg"],
    ["చక్కెర రెండున్నర కిలోలు", 2.5, "kg"],
    ["atta pauna kilo", 0.75, "kg"],
    ["chawal paav kilo", 0.25, "kg"],
    ["rice 1.5 kg", 1.5, "kg"],
  ] as const)("%s", (text, qty, unit) => {
    const parsed = parseQuantity(text);
    expect([parsed.qty, parsed.unit]).toEqual([qty, unit]);
  });

  it.each([
    [0.25, "paavu", "పావు", "paav", "पाव"],
    [0.5, "ara", "అర", "aadha", "आधा"],
    [0.75, "muppaavu", "ముప్పావు", "pauna", "पौना"],
    [1.5, "okatinnara", "ఒకటిన్నర", "dedh", "डेढ़"],
    [2.5, "rendunnara", "రెండున్నర", "dhai", "ढाई"],
    [1, "okati", "ఒకటి", "ek", "एक"],
    [2, "rendu", "రెండు", "do", "दो"],
    [3, "moodu", "మూడు", "teen", "तीन"],
    [4, "naalugu", "నాలుగు", "chaar", "चार"],
    [5, "aidu", "ఐదు", "paanch", "पांच"],
    [6, "aaru", "ఆరు", "chhah", "छह"],
    [7, "edu", "ఏడు", "saat", "सात"],
    [8, "enimidi", "ఎనిమిది", "aath", "आठ"],
    [9, "tommidi", "తొమ్మిది", "nau", "नौ"],
    [10, "padi", "పది", "das", "दस"],
  ] as const)(
    "reads %s through the provider in all four forms, with no unit",
    async (value, te, teScript, hi, hiScript) => {
      for (const text of [`sugar ${te}`, `చక్కెర ${teScript}`, `${hi} kilo cheeni`, `${hiScript} किलो चीनी`]) {
        const result = await extract(text);
        expect(brief(result), text).toEqual([
          [S.sugar, value, text.includes("kilo") || text.includes("किलो") ? "kg" : null, "set"],
        ]);
      }
    },
  );
});

describe("review: the real typed list (spec 7.4) on the seed catalogue", () => {
  it("maps every line to the right item", async () => {
    const text =
      "Rice 2\nOil\nBatani 6\nChinthapandu 1 1/2\nChana pow 1/2\nTasting 1kg\nYendi mirchi 1/4\nMenthi 1\nMilmaker 2";
    const result = await extract(text);
    expect(brief(result)).toEqual([
      [S.rice, 2, null, "set"],
      [S.oil, null, null, "set"],
      [S.driedPeas, 6, null, "set"],
      [S.tamarind, 1.5, null, "set"],
      [S.besan, 0.5, null, "set"],
      [S.tastingSalt, 1, "kg", "set"],
      [S.redChilli, 0.25, null, "set"],
      [S.fenugreek, 1, null, "set"],
      [S.mealMaker, 2, null, "set"],
    ]);
    expect(result.unmatched).toEqual([]);
  });

  it("reads numbered lists without taking the list numbers as quantities", async () => {
    for (const text of [
      "1. Rice 5kg\n2. Sugar 1kg\n3. Oil 2 packets",
      "1) Rice 5kg\n2) Sugar 1kg\n3) Oil 2 packets",
    ]) {
      const result = await extract(text);
      expect(brief(result), text).toEqual([
        [S.rice, 5, "kg", "set"],
        [S.sugar, 1, "kg", "set"],
        [S.oil, 2, "packet", "set"],
      ]);
    }
  });

  it("gives a quantity after a connector to the next item, but keeps a real correction", async () => {
    expect(brief(await extract("rice 2 kilo aur 3 kilo chini", "hi"))).toEqual([
      [S.rice, 2, "kg", "set"],
      [S.sugar, 3, "kg", "set"],
    ]);
    expect(brief(await extract("biyyam rendu kilolu inka moodu kilolu chakkera", "te"))).toEqual([
      [S.rice, 2, "kg", "set"],
      [S.sugar, 3, "kg", "set"],
    ]);
    expect(brief(await extract("rice 2 kilo no 3 kilo sugar"))).toEqual([
      [S.rice, 3, "kg", "set"],
      [S.sugar, null, null, "set"],
    ]);
    expect(brief(await extract("biyyam rendu kilolu kaadu moodu kilolu chakkera", "te"))).toEqual([
      [S.rice, 3, "kg", "set"],
      [S.sugar, null, null, "set"],
    ]);
  });

  it("never lets a quantity on its own line rewrite the line above", async () => {
    expect(brief(await extract("Rice 5kg\n2\nSugar 1kg"))).toEqual([
      [S.rice, 5, "kg", "set"],
      [S.sugar, 1, "kg", "set"],
    ]);
  });

  it("leaves a word two items share exactly as unclear instead of picking one", async () => {
    // "guddu" (eggs) and "gud" (jaggery) fold to the same key.
    const result = await extract("guddu 30");
    expect(result.lines.map((line) => line.itemId)).toEqual([null]);
  });

  it("keeps items with no quantity and flags them as assumed", async () => {
    const result = await extract("oil\nsugar\nuppu");
    expect(brief(result)).toEqual([
      [S.oil, null, null, "set"],
      [S.sugar, null, null, "set"],
      [S.salt, null, null, "set"],
    ]);
    const draft = buildDraft({ extract: result, ...draftCtx(CURRY) });
    expect(
      draft.map((line) => [line.itemId, line.qtyMilli, line.unit, line.flags.includes("qty_assumed")]),
    ).toEqual([
      [S.oil, 10000, "packet", true],
      [S.sugar, 1000, "kg", true],
      [S.salt, 1000, "packet", true],
    ]);
  });

  it("keeps the last quantity of an item said twice", async () => {
    expect(brief(await extract("rice 2, sugar 1, rice 3"))).toEqual([
      [S.rice, 3, null, "set"],
      [S.sugar, 1, null, "set"],
    ]);
    expect(brief(await extract("చక్కెర రెండు కిలోలు, బియ్యం, చక్కెర మూడు కిలోలు"))).toEqual([
      [S.sugar, 3, "kg", "set"],
      [S.rice, null, null, "set"],
    ]);
  });
});

describe("review: relative orders in three languages", () => {
  it.each([
    ["en", "same as yesterday, rice one, no meal maker"],
    ["en", "Same as yesterday. Rice one. No meal maker."],
    ["te", "ninnati lage, biyyam okati, meal maker vaddu"],
    ["te", "నిన్నటి లాగే, బియ్యం ఒకటి, మీల్ మేకర్ వద్దు"],
    ["hi", "kal jaisa, chawal ek, meal maker nahi"],
    ["hi", "कल जैसा, चावल एक, मील मेकर नहीं"],
  ] as const)("%s: %s", async (lang, text) => {
    const result = await extract(text, lang, CURRY);
    expect(result.relativeToUsual).toBe(true);
    expect(brief(result)).toEqual([
      [S.rice, 1, null, "set"],
      [S.mealMaker, null, null, "remove"],
    ]);
    const draft = buildDraft({ extract: result, ...draftCtx(CURRY) });
    expect(draft.map((line) => [line.itemId, line.qtyMilli, line.unit])).toEqual([
      [S.rice, 1000, "bag"],
      [S.oil, 10000, "packet"],
      [S.toorDal, 5000, "kg"],
      [S.tamarind, 1000, "kg"],
    ]);
  });
});

describe("review: add on top of the usual", () => {
  it("adds a quantity said with 'add' to the usual one, in the usual unit", () => {
    const draft = buildDraft({
      extract: {
        relativeToUsual: true,
        lines: [
          { itemId: S.rice, heard: "rice one extra", qty: 1, unit: null, confidence: 0.95, action: "add" },
          { itemId: S.toorDal, heard: "pappu 3", qty: 3, unit: null, confidence: 0.95, action: "set" },
        ],
        unmatched: [],
      },
      ...draftCtx(CURRY),
    });
    expect(draft.slice(0, 3).map((line) => [line.itemId, line.qtyMilli, line.unit])).toEqual([
      [S.rice, 3000, "bag"],
      [S.oil, 10000, "packet"],
      [S.toorDal, 3000, "kg"],
    ]);
  });
});

describe("review: greetings, small talk and numbers inside it", () => {
  it.each([
    ["en", "Hello anna, how are you?"],
    ["te", "Namaste anna, ela unnaru? Bagunnara?"],
    ["te", "నమస్తే అన్నా, ఎలా ఉన్నారు?"],
    ["hi", "Namaste bhaiya, kaise ho? Sab theek?"],
    ["hi", "नमस्ते भैया, कैसे हो?"],
    ["en", "ok thank you sir"],
  ] as const)("%s: %s produces nothing", async (lang, text) => {
    const result = await extract(text, lang);
    expect(result.lines).toEqual([]);
    expect(result.unmatched).toEqual([]);
  });

  it("ignores a number that is part of small talk in speech", async () => {
    const result = await extract(
      "Anna, tomorrow 300 people function undi. Biyyam 2 bastalu, nune 10 packets.",
      "te",
    );
    expect(brief(result)).toEqual([
      [S.rice, 2, "bag", "set"],
      [S.oil, 10, "packet", "set"],
    ]);
  });
});

describe("review: unknown words are never matched", () => {
  it.each([
    "Palukul 2\nSealar\nMtr 1",
    "Palukul 2 kg, Sealar 1 packet, Mtr 3",
    "palukul, sealar, mtr",
    "Anna Palukul 2 kilo. Sealar oka packet. Mtr.",
    "PALUKUL 1/2\nSEALAR 2\nMTR",
  ])("%s", async (text) => {
    const result = await extract(text, "te");
    expect(result.lines.every((line) => line.itemId === null)).toBe(true);
    const draft = buildDraft({ extract: result, ...draftCtx() });
    expect(draft.every((line) => line.itemId === null && line.flags.includes("unclear"))).toBe(true);
    expect(computeTotals(draft).canShare).toBe(false);
  });

  it("matches none of them alone through matchItem-style fix or rate paths", async () => {
    expect(
      await rules.extractRates({ text: "palukul 80, sealar 40, mtr 30", lang: "te", catalogue: SEED }),
    ).toEqual([]);
    const ops = await rules.interpretFix({
      text: "palukul add cheyyi",
      lang: "te",
      catalogue: SEED,
      draft: [],
    });
    expect(ops.every((op) => op.op === "add" && op.itemId === null)).toBe(true);
  });
});

describe("review: generic words prefer the longer full name", () => {
  it.each([
    ["senaga pappu 2 kilo", S.chanaDal],
    ["shanaga pappu 2 kilo", S.chanaDal],
    ["శనగ పప్పు 2 కిలో", S.chanaDal],
    ["pesara pappu 1 kilo", S.moongDal],
    ["పెసర పప్పు 1 కిలో", S.moongDal],
    ["minapa pappu 5 kilo", S.uradDal],
    ["kandi pappu 5 kilo", S.toorDal],
    ["pappu 5 kilo", S.toorDal],
    ["idli ravva 10 kilo", S.idliRava],
    ["ఇడ్లీ రవ్వ 10 కిలో", S.idliRava],
    ["upma ravva 2 kilo", S.bombayRava],
    ["rava 2 kilo", S.bombayRava],
    ["palli nune 2 litre", S.groundnutOil],
    ["nuvvula nune 1 litre", S.sesameOil],
    ["oil 5 packets", S.oil],
    ["endu mirchi 1 kilo", S.redChilli],
    ["pachi mirchi 1 kilo", S.greenChilli],
    ["chana dal 2 kg", S.chanaDal],
    ["moong dal 2 kg", S.moongDal],
    ["urad dal 2 kg", S.uradDal],
    ["toor dal 2 kg", S.toorDal],
  ] as const)("%s", async (text, itemId) => {
    const result = await extract(text, "te");
    expect(result.lines.map((line) => line.itemId)).toEqual([itemId]);
  });

  it("splits a run-on list of pappu names into the right dals", async () => {
    const result = await extract(
      "kandi pappu rendu kilolu senaga pappu oka kilo pesara pappu ara kilo minapa pappu moodu kilolu",
      "te",
    );
    expect(brief(result)).toEqual([
      [S.toorDal, 2, "kg", "set"],
      [S.chanaDal, 1, "kg", "set"],
      [S.moongDal, 0.5, "kg", "set"],
      [S.uradDal, 3, "kg", "set"],
    ]);
  });

  it("does not guess an item for a bare word shared by several names", async () => {
    for (const text of ["mirchi 1 kilo", "dal 2 kilo"]) {
      const result = await extract(text, "en");
      expect(
        result.lines.map((line) => line.itemId),
        text,
      ).toEqual([null]);
    }
  });
});

describe("review: money is integer paise with no drift", () => {
  it("rounds qty 333 thousandths at 33333 paise once", () => {
    expect(lineAmountPaise(333, 33333)).toBe(11100);
    expect(lineAmountPaise(1500, 3333)).toBe(5000);
    expect(lineAmountPaise(1, 499)).toBe(0);
    expect(lineAmountPaise(1, 500)).toBe(1);
  });

  it("sums 200 awkward lines exactly", () => {
    const lines: DraftLine[] = Array.from({ length: 200 }, (_, index) => {
      const qtyMilli = 333 + index;
      const ratePaise = 33333 + index * 7;
      return {
        itemId: S.rice,
        heardText: "",
        qtyMilli,
        unit: "kg",
        ratePaise,
        amountPaise: lineAmountPaise(qtyMilli, ratePaise),
        confidence: 1,
        flags: [],
        usualQtyMilli: null,
        position: index,
      };
    });
    const expected = lines.reduce(
      (sum, line) => sum + Number((BigInt(line.qtyMilli) * BigInt(line.ratePaise ?? 0) + 500n) / 1000n),
      0,
    );
    const { totalPaise } = computeTotals(lines);
    expect(Number.isInteger(totalPaise)).toBe(true);
    expect(totalPaise).toBe(expected);
  });

  it("turns spoken decimals into exact thousandths", () => {
    expect(qtyToMilli(0.1 + 0.2)).toBe(300);
    expect(qtyToMilli(1.005)).toBe(1005);
    expect(qtyToMilli(2.675)).toBe(2675);
  });
});

describe("review: pricing order and the stale boundary", () => {
  const sugar = { ...itemOf(S.sugar), rateUpdatedAt: NOW };
  const salt = itemOf(S.salt);

  it("buyer rate, then shop rate, then blank", () => {
    expect(resolveRate(sugar, usualRow(S.sugar, 1, "kg", 4400), NOW, STALE_DAYS).ratePaise).toBe(4400);
    expect(resolveRate(sugar, usualRow(S.sugar, 1, "kg"), NOW, STALE_DAYS).ratePaise).toBe(4600);
    expect(resolveRate({ ...sugar, ratePaise: null }, undefined, NOW, STALE_DAYS)).toEqual({
      ratePaise: null,
      flags: ["rate_missing"],
    });
  });

  it("is stale only past exactly RATE_STALE_DAYS", () => {
    expect(resolveRate(sugar, undefined, NOW + STALE_DAYS * DAY, STALE_DAYS).flags).toEqual([]);
    expect(resolveRate(sugar, undefined, NOW + STALE_DAYS * DAY + 1, STALE_DAYS).flags).toEqual(["rate_old"]);
    expect(resolveRate({ ...salt, rateUpdatedAt: 0 }, undefined, NOW, STALE_DAYS).flags).toEqual([]);
  });

  it("blocks share while a rate is blank, and allows it once the rate is spoken", async () => {
    const catalogue = SEED.map((item) => (item.id === S.sugar ? { ...item, ratePaise: null } : item));
    const result = await extract("sugar 2 kilo, oil 1 packet");
    const draft = buildDraft({ extract: result, ...draftCtx(), catalogue });
    expect(draft[0]?.flags).toContain("rate_missing");
    expect(computeTotals(draft)).toEqual({ totalPaise: 15000, canShare: false });
    const fixed = applyFixOps(
      draft,
      await rules.interpretFix({ text: "sugar rate 46", lang: "en", catalogue, draft }),
      { ...draftCtx(), catalogue },
    );
    expect(fixed[0]).toMatchObject({ ratePaise: 4600, amountPaise: 9200, flags: [] });
    expect(computeTotals(fixed)).toEqual({ totalPaise: 24200, canShare: true });
  });
});

describe("review: reconcile flags", () => {
  const draftOf = async (text: string) => buildDraft({ extract: await extract(text), ...draftCtx(CURRY) });

  it("flags assumed, changed, and unclear only above 5x the usual", async () => {
    expect((await draftOf("kandi pappu"))[0]?.flags).toEqual(["qty_assumed"]);
    expect((await draftOf("kandi pappu 5 kilo"))[0]?.flags).toEqual([]);
    expect((await draftOf("kandi pappu 6 kilo"))[0]?.flags).toEqual(["changed"]);
    expect((await draftOf("kandi pappu 25 kilo"))[0]?.flags).toEqual(["changed"]);
    expect((await draftOf("kandi pappu 25.5 kilo"))[0]?.flags).toEqual(["changed", "unclear"]);
  });
});

describe("review: voice fixes and rate updates on the seed catalogue", () => {
  const start = async () =>
    buildDraft({ extract: await extract("rice 2, oil, kandi pappu 1, sugar 2"), ...draftCtx() });

  it("applies rice okati, sompu add cheyyi, oil theeseyi, pappu rate 150", async () => {
    const draft = await start();
    const ops = await rules.interpretFix({
      text: "rice okati, sompu add cheyyi, oil theeseyi, pappu rate 150",
      lang: "te",
      catalogue: SEED,
      draft,
    });
    const fixed = applyFixOps(draft, ops, draftCtx());
    expect(fixed.map((line) => [line.itemId, line.qtyMilli, line.ratePaise])).toEqual([
      [S.rice, 1000, 145000],
      [S.toorDal, 1000, 15000],
      [S.sugar, 2000, 4600],
      [S.fennel, 1000, 20000],
    ]);
  });

  it("reads rate updates", async () => {
    const rates = (text: string) => rules.extractRates({ text, lang: "te", catalogue: SEED });
    expect((await rates("pappu 150, oil 135")).map((r) => [r.itemId, r.ratePaise])).toEqual([
      [S.toorDal, 15000],
      [S.oil, 13500],
    ]);
    expect(await rates("rates: kandi pappu 150 rupees kilo")).toEqual([
      { itemId: S.toorDal, ratePaise: 15000, unit: "kg", heard: "kandi pappu 150 rupees kilo" },
    ]);
  });

  it("reads onboarding speech", async () => {
    const items = await rules.extractCatalogueItems({
      text: "kandi pappu kilo 140, sugar kilo 45, oil packet 135",
      lang: "te",
      catalogue: SEED,
    });
    expect(items.map((item) => [item.itemId, item.name, item.unit, item.ratePaise])).toEqual([
      [S.toorDal, "kandi pappu", "kg", 14000],
      [S.sugar, "sugar", "kg", 4500],
      [S.oil, "oil", "packet", 13500],
    ]);
  });
});

describe("review: buyer suggestion and learning", () => {
  const tiffin: BuyerContext = {
    buyerId: 12,
    name: "Tiffins",
    usual: [usualRow(S.idliRava, 10, "kg"), usualRow(S.uradDal, 5, "kg"), usualRow(S.oil, 5, "packet")],
  };

  it("ranks the buyer whose usual list overlaps most, and handles an empty order", () => {
    expect(suggestBuyers([S.idliRava, S.uradDal], [CURRY, tiffin]).map((s) => s.buyerId)).toEqual([12, 11]);
    expect(suggestBuyers([S.rice, S.oil, S.toorDal], [tiffin, CURRY])[0]).toEqual({
      buyerId: 11,
      score: 3 / 5,
      matchedCount: 3,
    });
    expect(suggestBuyers([], [CURRY, tiffin]).every((s) => s.score === 0)).toBe(true);
    expect(suggestBuyers([S.rice], [])).toEqual([]);
  });

  it("learns quantity, unit, count and rate, and never carries a rate across units", () => {
    const line = (
      itemId: number,
      qtyMilli: number,
      unit: DraftLine["unit"],
      ratePaise: number | null,
    ): DraftLine => ({
      itemId,
      heardText: "",
      qtyMilli,
      unit,
      ratePaise,
      amountPaise: lineAmountPaise(qtyMilli, ratePaise),
      confidence: 1,
      flags: [],
      usualQtyMilli: null,
      position: 0,
    });
    const usual = [usualRow(S.rice, 2, "bag", 145000), usualRow(S.oil, 10, "packet", 14500)];
    expect(
      learnFromOrder([line(S.rice, 5000, "kg", null), line(S.oil, 8000, "packet", null)], usual),
    ).toEqual([
      { itemId: S.rice, usualQtyMilli: 5000, unit: "kg", lastRatePaise: null, timesOrdered: 4 },
      { itemId: S.oil, usualQtyMilli: 8000, unit: "packet", lastRatePaise: 14500, timesOrdered: 4 },
    ]);
  });
});
