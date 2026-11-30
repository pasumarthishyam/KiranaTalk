import { describe, expect, it } from "vitest";
import { buildDraft } from "@/engine/reconcile";
import { createRulesProvider } from "@/engine/rules-provider";
import type { BuyerContext, DraftLine, ExtractedLine, ExtractResult } from "@/engine/types";
import { CATALOGUE, CURRY_POINT, ID, ctx } from "./fixtures";

const rules = createRulesProvider();
const draftFor = async (text: string, buyer?: BuyerContext) =>
  buildDraft({
    extract: await rules.extractOrder({ text, lang: "en", catalogue: CATALOGUE, buyer }),
    ...ctx(buyer),
  });
const brief = (lines: DraftLine[]) =>
  lines.map((line) => [line.itemId, line.qtyMilli, line.unit, line.flags]);
const line = (partial: Partial<ExtractedLine>): ExtractedLine => ({
  itemId: null,
  heard: "",
  qty: null,
  unit: null,
  confidence: 1,
  action: "set",
  ...partial,
});
const result = (lines: ExtractedLine[], extra: Partial<ExtractResult> = {}): ExtractResult => ({
  relativeToUsual: false,
  lines,
  unmatched: [],
  ...extra,
});

describe("buildDraft", () => {
  it("rebuilds the full usual list for 'same as yesterday, rice one, no meal maker'", async () => {
    const draft = await draftFor("same as yesterday, rice one, no meal maker", CURRY_POINT);
    expect(brief(draft)).toEqual([
      [ID.rice, 1000, "kg", ["changed"]],
      [ID.oil, 10000, "packet", []],
      [ID.toorDal, 5000, "kg", []],
      [ID.tamarind, 1000, "kg", []],
      [ID.redChilli, 500, "kg", []],
      [ID.tastingSalt, 1000, "kg", []],
    ]);
    expect(draft.map((row) => row.position)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(draft[0]?.usualQtyMilli).toBe(25000);
    expect(draft[1]?.ratePaise).toBe(13000);
  });

  it("adds new items to a relative order after the usual ones", async () => {
    const draft = await draftFor("ninnati lage, sompu 1 kilo", CURRY_POINT);
    expect(draft).toHaveLength(CURRY_POINT.usual.length + 1);
    expect(brief(draft).at(-1)).toEqual([ID.fennel, 1000, "kg", []]);
  });

  it("fills a missing quantity from the usual list and flags it", async () => {
    const [oil] = await draftFor("Oil", CURRY_POINT);
    expect(oil).toMatchObject({
      itemId: ID.oil,
      qtyMilli: 10000,
      unit: "packet",
      flags: ["qty_assumed"],
      usualQtyMilli: 10000,
      ratePaise: 13000,
    });
  });

  it("assumes 1 in the default unit with no buyer or no usual row", async () => {
    expect(brief(await draftFor("Oil"))).toEqual([[ID.oil, 1000, "packet", ["qty_assumed"]]]);
    expect(brief(await draftFor("sugar", CURRY_POINT))).toEqual([[ID.sugar, 1000, "kg", ["qty_assumed"]]]);
  });

  it("takes the usual unit when none is said, else the item's default", async () => {
    const buyer: BuyerContext = {
      ...CURRY_POINT,
      usual: [
        {
          itemId: ID.rice,
          usualQtyMilli: 1000,
          unit: "bag",
          lastRatePaise: 140000,
          lastRateAt: null,
          timesOrdered: 3,
        },
      ],
    };
    expect(brief(await draftFor("rice 2", buyer))).toEqual([[ID.rice, 2000, "bag", ["changed", "rate_old"]]]);
    expect(brief(await draftFor("rice 2"))).toEqual([[ID.rice, 2000, "kg", []]]);
  });

  it("converts grams to kilos for a kilo item and kilos to grams for a gram item", async () => {
    const [tamarind, hing] = await draftFor("tamarind 250 g, hing 1 kg");
    expect(tamarind).toMatchObject({ qtyMilli: 250, unit: "kg", amountPaise: 4000 });
    expect(hing).toMatchObject({ qtyMilli: 1_000_000, unit: "g", amountPaise: 120_000 });
  });

  it("flags a changed quantity and an unusually large one", async () => {
    expect(brief(await draftFor("rice 30 kilo", CURRY_POINT))).toEqual([[ID.rice, 30000, "kg", ["changed"]]]);
    expect(brief(await draftFor("rice 200 kilo", CURRY_POINT))).toEqual([
      [ID.rice, 200000, "kg", ["changed", "unclear"]],
    ]);
    expect(brief(await draftFor("rice 25 kilo", CURRY_POINT))).toEqual([[ID.rice, 25000, "kg", []]]);
  });

  it("names an unknown item by its own words and takes the quantity said with it", () => {
    const draft = buildDraft({
      extract: result([line({ heard: "polukulu 1 kg", qty: null, unit: null })], {
        unmatched: ["Palukul okati", "oil box"],
      }),
      ...ctx(),
    });
    expect(draft.map(({ heardText, qtyMilli, unit }) => ({ heardText, qtyMilli, unit }))).toEqual([
      { heardText: "polukulu", qtyMilli: 1000, unit: "kg" },
      { heardText: "Palukul", qtyMilli: 1000, unit: "piece" },
      { heardText: "oil box", qtyMilli: 1000, unit: "piece" },
    ]);
  });

  it("takes the quantity and unit of an unknown item together from its words", () => {
    const draft = buildDraft({
      extract: result([
        line({ heard: "polukulu 500 ml", qty: 500, unit: null }),
        line({ heard: "polukulu kilo", qty: 2, unit: null }),
        line({ heard: "x".repeat(120), qty: 1, unit: null }),
      ]),
      ...ctx(),
    });
    expect(draft[0]).toMatchObject({ heardText: "polukulu", qtyMilli: 500, unit: "l" });
    expect(draft[1]).toMatchObject({ heardText: "polukulu", qtyMilli: 2000, unit: "kg" });
    expect(draft[2]?.heardText).toHaveLength(80);
  });

  it("puts unknown words on the bill once when a provider gives them as a line and as unmatched", () => {
    const draft = buildDraft({
      extract: result(
        [
          line({ heard: "పలుకులు", qty: 0.5, unit: "kg", confidence: 0.1 }),
          line({ heard: "MTR Sambar", confidence: 0.2 }),
        ],
        { unmatched: ["పలుకులు 0.5 kg", "mtr sambar", "Sealar"] },
      ),
      ...ctx(),
    });
    expect(draft.map((row) => [row.heardText, row.qtyMilli, row.unit])).toEqual([
      ["పలుకులు", 500, "kg"],
      ["MTR Sambar", 1000, "piece"],
      ["Sealar", 1000, "piece"],
    ]);
  });

  it("prices unmatched words by the price said with them, and keeps it out of the name", () => {
    const draft = buildDraft({
      extract: result([], { unmatched: ["పలుకులు 0.5 kg ₹120", "MTR Sambar ₹75", "Sealar 2"] }),
      ...ctx(),
    });
    expect(
      draft.map((row) => [row.heardText, row.qtyMilli, row.unit, row.ratePaise, row.amountPaise]),
    ).toEqual([
      // ₹120 for the half kilo said with it.
      ["పలుకులు", 500, "kg", 24000, 12000],
      ["MTR Sambar", 1000, "piece", 7500, 7500],
      ["Sealar", 2000, "piece", null, 0],
    ]);
  });

  it("keeps unmatched and low-confidence words as unclear lines", () => {
    const draft = buildDraft({
      extract: result(
        [
          line({ itemId: ID.rice, heard: "rize?", qty: 2, confidence: 0.4 }),
          line({ heard: "Palukul 2", qty: 2 }),
        ],
        { unmatched: ["Sealar"] },
      ),
      ...ctx(),
    });
    expect(draft).toEqual([
      {
        itemId: null,
        heardText: "rize?",
        qtyMilli: 2000,
        unit: "piece",
        ratePaise: null,
        amountPaise: 0,
        confidence: 0.4,
        flags: ["unclear"],
        usualQtyMilli: null,
        position: 0,
      },
      {
        itemId: null,
        heardText: "Palukul",
        qtyMilli: 2000,
        unit: "piece",
        ratePaise: null,
        amountPaise: 0,
        confidence: 1,
        flags: ["unclear"],
        usualQtyMilli: null,
        position: 1,
      },
      {
        itemId: null,
        heardText: "Sealar",
        qtyMilli: 1000,
        unit: "piece",
        ratePaise: null,
        amountPaise: 0,
        confidence: 0,
        flags: ["unclear"],
        usualQtyMilli: null,
        position: 2,
      },
    ]);
  });

  it("merges a repeated item keeping the last quantity, and ignores removals outside a relative order", () => {
    const draft = buildDraft({
      extract: result([
        line({ itemId: ID.sugar, qty: 2, unit: "kg" }),
        line({ itemId: ID.oil, qty: 1 }),
        line({ itemId: ID.sugar, qty: 5 }),
        line({ itemId: ID.salt, action: "remove" }),
      ]),
      ...ctx(),
    });
    expect(brief(draft)).toEqual([
      [ID.sugar, 5000, "kg", []],
      [ID.oil, 1000, "packet", []],
    ]);
  });

  it("treats a relative order with no buyer as a plain order", async () => {
    expect(brief(await draftFor("same as yesterday, rice one, no meal maker"))).toEqual([
      [ID.rice, 1000, "kg", []],
    ]);
  });
});
