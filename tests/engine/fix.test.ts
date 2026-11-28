import { describe, expect, it } from "vitest";
import { applyFixOps } from "@/engine/fix";
import { buildDraft } from "@/engine/reconcile";
import { createRulesProvider } from "@/engine/rules-provider";
import type { DraftLine } from "@/engine/types";
import { CATALOGUE, CURRY_POINT, ID, ctx } from "./fixtures";

const rules = createRulesProvider();

async function startingDraft(): Promise<DraftLine[]> {
  const extract = await rules.extractOrder({
    text: "rice 2, oil, kandi pappu 1, sugar 2",
    lang: "te",
    catalogue: CATALOGUE,
  });
  return buildDraft({ extract, ...ctx() });
}

async function speakFix(draft: DraftLine[], text: string): Promise<DraftLine[]> {
  const ops = await rules.interpretFix({ text, lang: "te", catalogue: CATALOGUE, draft });
  return applyFixOps(draft, ops, ctx());
}

const brief = (lines: DraftLine[]) =>
  lines.map((line) => [
    line.itemId,
    line.qtyMilli,
    line.unit,
    line.ratePaise,
    line.amountPaise,
    line.flags,
    line.position,
  ]);

describe("applyFixOps", () => {
  it("applies the four spoken fixes end to end", async () => {
    const draft = await speakFix(
      await startingDraft(),
      "rice okati, sompu add cheyyi, oil theeseyi, pappu rate 150",
    );
    expect(brief(draft)).toEqual([
      [ID.rice, 1000, "kg", 5500, 5500, [], 0],
      [ID.toorDal, 1000, "kg", 15000, 15000, [], 1],
      [ID.sugar, 2000, "kg", 4500, 9000, [], 2],
      [ID.fennel, 1000, "kg", 30000, 30000, ["qty_assumed"], 3],
    ]);
  });

  it("keeps a spoken rate when the quantity changes later", async () => {
    const draft = await speakFix(await startingDraft(), "pappu rate 150, kandi pappu 3 kilo");
    expect(draft.find((line) => line.itemId === ID.toorDal)).toMatchObject({
      qtyMilli: 3000,
      ratePaise: 15000,
      amountPaise: 45000,
    });
  });

  it("re-prices when the unit changes, and adds unknown items as unclear lines", () => {
    const draft = applyFixOps(
      [],
      [
        { op: "set_qty", itemId: ID.oil, qty: 2, unit: "l", heard: "oil 2 litre" },
        { op: "add", itemId: null, qty: 1, unit: null, heard: "palukul", confidence: 0.3 },
      ],
      ctx(),
    );
    expect(brief(draft)).toEqual([
      [ID.oil, 2000, "l", null, 0, ["rate_missing"], 0],
      [null, 1000, "piece", null, 0, ["unclear"], 1],
    ]);
  });

  it("names an unknown item added by voice without its quantity words", () => {
    const draft = applyFixOps(
      [],
      [{ op: "add", itemId: null, qty: 2, unit: "kg", heard: "polukulu 2 kilo", confidence: 0 }],
      ctx(),
    );
    expect(draft[0]).toMatchObject({ itemId: null, heardText: "polukulu", qtyMilli: 2000, unit: "kg" });
  });

  it("flags a spoken rate that makes the amount more than 5 times the usual", () => {
    const extract = {
      relativeToUsual: false,
      lines: [
        { itemId: ID.toorDal, heard: "pappu 5", qty: 5, unit: null, confidence: 1, action: "set" as const },
      ],
      unmatched: [],
    };
    const buyer = {
      ...CURRY_POINT,
      usual: CURRY_POINT.usual.map((row) =>
        row.itemId === ID.toorDal ? { ...row, lastRatePaise: 14000, lastRateAt: ctx().now } : row,
      ),
    };
    const draft = buildDraft({ extract, ...ctx(buyer) });
    expect(draft[0]?.flags).toEqual([]);
    const typo = applyFixOps(
      draft,
      [{ op: "set_rate", itemId: ID.toorDal, ratePaise: 140000, heard: "pappu rate 1400" }],
      ctx(buyer),
    );
    expect(typo[0]).toMatchObject({ ratePaise: 140000, amountPaise: 700000, flags: ["unclear"] });
  });
});
