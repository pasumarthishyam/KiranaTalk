/**
 * Behaviour fixed in the second review round: quantity flags recomputed after an edit, `add` fixes
 * adding to a line, large bare numbers flagged, bracketed pack sizes, price-first rates, and the
 * matched count on buyer suggestions.
 */
import { describe, expect, it } from "vitest";
import { applyFixOps } from "@/engine/fix";
import { BARE_QTY_LIMIT, buildLine, isImplausibleBareQty, reviewLine } from "@/engine/line";
import { dropPackSizes } from "@/engine/pack-sizes";
import { splitRatePhrases } from "@/engine/rate-phrases";
import { buildDraft } from "@/engine/reconcile";
import { createRulesProvider } from "@/engine/rules-provider";
import { suggestBuyers } from "@/engine/suggest-buyer";
import type { DraftLine, ExtractResult } from "@/engine/types";
import { CATALOGUE, CURRY_POINT, ID, TIFFIN_CENTRE, ctx } from "./fixtures";

const rules = createRulesProvider();
const usualOf = (itemId: number) => CURRY_POINT.usual.find((row) => row.itemId === itemId);

function line(overrides: Partial<DraftLine>): DraftLine {
  return {
    itemId: ID.rice,
    heardText: "rice",
    qtyMilli: 25000,
    unit: "kg",
    ratePaise: 5500,
    amountPaise: 137500,
    confidence: 1,
    flags: [],
    usualQtyMilli: 25000,
    position: 0,
    ...overrides,
  };
}

const extract = (lines: ExtractResult["lines"]): ExtractResult => ({
  relativeToUsual: false,
  lines,
  unmatched: [],
});

describe("reviewLine", () => {
  it("adds `changed` and the usual quantity when the quantity moves off the usual", () => {
    const reviewed = reviewLine(line({ qtyMilli: 30000, amountPaise: 165000 }), usualOf(ID.rice), true);
    expect(reviewed.flags).toEqual(["changed"]);
    expect(reviewed.usualQtyMilli).toBe(25000);
  });

  it("drops `changed` when the quantity goes back to the usual", () => {
    const reviewed = reviewLine(line({ flags: ["changed"] }), usualOf(ID.rice), true);
    expect(reviewed.flags).toEqual([]);
  });

  it("recomputes the more-than-5x `unclear` both ways", () => {
    const big = reviewLine(line({ qtyMilli: 200000, amountPaise: 1100000 }), usualOf(ID.rice), true);
    expect(big.flags).toEqual(["changed", "unclear"]);
    const back = reviewLine(line({ qtyMilli: 30000, flags: ["changed", "unclear"] }), usualOf(ID.rice), true);
    expect(back.flags).toEqual(["changed"]);
  });

  it("clears `qty_assumed` once the retailer sets the quantity, keeps it otherwise", () => {
    const assumed = line({ flags: ["qty_assumed"] });
    expect(reviewLine(assumed, usualOf(ID.rice), false).flags).toEqual(["qty_assumed"]);
    expect(reviewLine({ ...assumed, qtyMilli: 20000 }, usualOf(ID.rice), true).flags).toEqual(["changed"]);
  });

  it("keeps a low-confidence `unclear` until the item is confirmed, and keeps rate flags", () => {
    const shaky = line({ confidence: 0.4, flags: ["unclear", "rate_old"] });
    expect(reviewLine(shaky, usualOf(ID.rice), true).flags).toEqual(["unclear", "rate_old"]);
    const unknown = line({
      itemId: null,
      confidence: 0,
      ratePaise: null,
      amountPaise: 0,
      flags: ["unclear"],
    });
    expect(reviewLine({ ...unknown, qtyMilli: 2000 }, undefined, true)).toMatchObject({
      flags: ["unclear"],
      usualQtyMilli: null,
    });
  });

  it("confirms a line with no item once the retailer types its rate (kept as said)", () => {
    const said = line({ itemId: null, confidence: 0, ratePaise: null, amountPaise: 0, flags: ["unclear"] });
    expect(reviewLine(said, undefined, false).flags).toEqual(["unclear"]);
    expect(reviewLine({ ...said, ratePaise: 4000, amountPaise: 4000 }, undefined, false).flags).toEqual([]);
  });

  it("without a usual row keeps a bare-number `unclear` until the retailer sets the quantity", () => {
    const bare = line({ itemId: ID.jeera, qtyMilli: 100000, flags: ["unclear"], usualQtyMilli: null });
    expect(reviewLine(bare, undefined, false).flags).toEqual(["unclear"]);
    expect(reviewLine({ ...bare, qtyMilli: 100 }, undefined, true).flags).toEqual([]);
  });

  it("shows the usual quantity only in the usual unit", () => {
    expect(reviewLine(line({ unit: "bag", qtyMilli: 1000 }), usualOf(ID.rice), true)).toMatchObject({
      flags: ["changed"],
      usualQtyMilli: null,
    });
  });
});

describe("large bare numbers with nothing to compare against", () => {
  it("flags `jeera 100` with no buyer as unclear", async () => {
    const result = await rules.extractOrder({ text: "jeera 100", lang: "en", catalogue: CATALOGUE });
    const [jeera] = buildDraft({ extract: result, ...ctx() });
    expect(jeera).toMatchObject({ itemId: ID.jeera, qtyMilli: 100000, unit: "kg" });
    expect(jeera?.flags).toContain("unclear");
  });

  it("does not flag a plausible bare number, or a large number said with its unit", () => {
    const draft = buildDraft({
      extract: extract([
        { itemId: ID.jeera, heard: "jeera 2", qty: 2, unit: null, confidence: 1, action: "set" },
        { itemId: ID.rice, heard: "rice 50 kg", qty: 50, unit: "kg", confidence: 1, action: "set" },
        { itemId: ID.eggs, heard: "eggs 30", qty: 30, unit: null, confidence: 1, action: "set" },
      ]),
      ...ctx(),
    });
    expect(draft.map((entry) => entry.flags.includes("unclear"))).toEqual([false, false, false]);
  });

  it("leaves known buyers to the 5x rule", () => {
    const [rice] = buildDraft({
      extract: extract([
        { itemId: ID.rice, heard: "rice 100", qty: 100, unit: null, confidence: 1, action: "set" },
      ]),
      ...ctx(CURRY_POINT),
    });
    // 100 kg against a usual 25 kg is 4x: changed, not unclear.
    expect(rice?.flags).toEqual(["changed"]);
  });

  it("uses a per-unit limit", () => {
    expect(BARE_QTY_LIMIT.kg).toBe(25);
    expect(isImplausibleBareQty(25000, "kg")).toBe(false);
    expect(isImplausibleBareQty(26000, "kg")).toBe(true);
    expect(isImplausibleBareQty(100000, "packet")).toBe(false);
    expect(isImplausibleBareQty(101000, "piece")).toBe(true);
    const meal = buildLine(
      {
        itemId: ID.mealMaker,
        heard: "meal maker 150",
        qtyMilli: 150000,
        unit: null,
        confidence: 1,
        fromUsual: false,
      },
      ctx(),
      0,
    );
    expect(meal.flags).toContain("unclear");
  });
});

describe("add fixes on an item already on the bill", () => {
  const start = (): DraftLine[] =>
    buildDraft({
      extract: extract([
        { itemId: ID.rice, heard: "rice 2", qty: 2, unit: "kg", confidence: 1, action: "set" },
      ]),
      ...ctx(),
    });

  it("adds to the quantity in the same unit", () => {
    const [rice] = applyFixOps(
      start(),
      [{ op: "add", itemId: ID.rice, qty: 1, unit: null, heard: "rice 1 add", confidence: 1 }],
      ctx(),
    );
    expect(rice).toMatchObject({ qtyMilli: 3000, unit: "kg", amountPaise: 16500 });
  });

  it("converts grams to the line's kilos before adding", () => {
    const [rice] = applyFixOps(
      start(),
      [{ op: "add", itemId: ID.rice, qty: 500, unit: "g", heard: "", confidence: 1 }],
      ctx(),
    );
    expect(rice).toMatchObject({ qtyMilli: 2500, unit: "kg" });
  });

  it("replaces only when said in a unit that cannot be added", () => {
    const [rice] = applyFixOps(
      start(),
      [{ op: "add", itemId: ID.rice, qty: 1, unit: "bag", heard: "", confidence: 1 }],
      ctx(),
    );
    expect(rice).toMatchObject({ qtyMilli: 1000, unit: "bag" });
  });

  it("keeps set semantics for set_qty", () => {
    const [rice] = applyFixOps(
      start(),
      [{ op: "set_qty", itemId: ID.rice, qty: 1, unit: null, heard: "" }],
      ctx(),
    );
    expect(rice?.qtyMilli).toBe(1000);
  });

  it("reads a spoken 'add' on the draft as adding", async () => {
    const draft = start();
    const ops = await rules.interpretFix({
      text: "rice 1 kilo add cheyyi",
      lang: "te",
      catalogue: CATALOGUE,
      draft,
    });
    expect(ops[0]).toMatchObject({ op: "add", itemId: ID.rice });
    expect(applyFixOps(draft, ops, ctx())[0]?.qtyMilli).toBe(3000);
  });
});

describe("bracketed pack sizes", () => {
  it("drops a bracketed pack size when the line has its own quantity", () => {
    expect(dropPackSizes("Rice 2 bags (25kg)").trim()).toBe("Rice 2 bags");
    expect(dropPackSizes("Atta (10 kg) 2\nOil [1 l] 3")).toBe("Atta   2\nOil   3");
  });

  it("unwraps brackets otherwise", () => {
    expect(dropPackSizes("Rice (25kg)").replace(/\s+/g, " ").trim()).toBe("Rice 25kg");
    expect(dropPackSizes("Dal (toor) 2").replace(/\s+/g, " ").trim()).toBe("Dal toor 2");
  });

  it("keeps the quantity said before the brackets in an order", async () => {
    const result = await rules.extractOrder({
      text: "Rice 2 bags (25kg)\nSugar 5",
      lang: "en",
      catalogue: CATALOGUE,
    });
    expect(result.lines.map((entry) => [entry.itemId, entry.qty, entry.unit])).toEqual([
      [ID.rice, 2, "bag"],
      [ID.sugar, 5, null],
    ]);
  });
});

describe("price-first rates", () => {
  it("reads 'Rs.150 pappu' and '150 rupees kandi pappu'", async () => {
    for (const text of ["Rs.150 pappu", "150 rupees kandi pappu", "₹150 kandi pappu"]) {
      const updates = await rules.extractRates({ text, lang: "te", catalogue: CATALOGUE });
      expect(
        updates.map((update) => [update.itemId, update.ratePaise]),
        text,
      ).toEqual([[ID.toorDal, 15000]]);
    }
  });

  it("still reads name-first rates, including Rs. before the number", async () => {
    const updates = await rules.extractRates({
      text: "pappu 150, oil Rs.135, sugar kilo 45",
      lang: "te",
      catalogue: CATALOGUE,
    });
    expect(updates.map((update) => [update.itemId, update.ratePaise, update.unit])).toEqual([
      [ID.toorDal, 15000, null],
      [ID.oil, 13500, null],
      [ID.sugar, 4500, "kg"],
    ]);
  });

  it("keeps name-first phrases apart when a name follows", () => {
    expect(splitRatePhrases("kandi pappu kilo 140 sugar kilo 45").map((phrase) => phrase.rupees)).toEqual([
      140, 45,
    ]);
  });
});

describe("buyer suggestions", () => {
  it("reports how many of the order's items are on each usual list", () => {
    const suggestions = suggestBuyers([ID.rice, ID.oil, ID.toorDal, ID.sugar], [CURRY_POINT, TIFFIN_CENTRE]);
    expect(suggestions).toEqual([
      expect.objectContaining({ buyerId: CURRY_POINT.buyerId, matchedCount: 3 }),
      expect.objectContaining({ buyerId: TIFFIN_CENTRE.buyerId, matchedCount: 1 }),
    ]);
  });
});
