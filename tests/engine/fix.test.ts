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

  describe("a line kept as said (not in the shop's list)", () => {
    const start = (): DraftLine[] =>
      applyFixOps(
        [],
        [
          { op: "set_qty", itemId: ID.rice, qty: 2, unit: "kg", heard: "rice 2" },
          { op: "add", itemId: null, qty: 1, unit: null, heard: "MTR Sambar", confidence: 0.2 },
        ],
        ctx(),
      );
    const said = (lines: DraftLine[]) => lines.find((line) => line.itemId === null);

    it("takes a spoken rate, for this bill, and is no longer unclear", () => {
      expect(said(start())).toMatchObject({ heardText: "MTR Sambar", ratePaise: null, flags: ["unclear"] });
      const draft = applyFixOps(
        start(),
        [{ op: "set_rate", itemId: null, lineName: "mtr  sambar", ratePaise: 7500, heard: "MTR Sambar 75" }],
        ctx(),
      );
      expect(said(draft)).toMatchObject({ qtyMilli: 1000, ratePaise: 7500, amountPaise: 7500, flags: [] });
      expect(draft[0]).toMatchObject({ itemId: ID.rice, ratePaise: 5500 });
    });

    it("takes a new quantity and keeps its rate while the unit stays", () => {
      const rated = applyFixOps(
        start(),
        [{ op: "set_rate", itemId: null, lineName: "MTR Sambar", ratePaise: 7500, heard: "" }],
        ctx(),
      );
      const more = applyFixOps(
        rated,
        [{ op: "set_qty", itemId: null, lineName: "MTR Sambar", qty: 3, unit: null, heard: "" }],
        ctx(),
      );
      expect(said(more)).toMatchObject({
        qtyMilli: 3000,
        unit: "piece",
        ratePaise: 7500,
        amountPaise: 22500,
      });
      // In another unit the rate goes with the unit it was said for.
      const packets = applyFixOps(
        more,
        [{ op: "set_qty", itemId: null, lineName: "MTR Sambar", qty: 2, unit: "packet", heard: "" }],
        ctx(),
      );
      expect(said(packets)).toMatchObject({
        qtyMilli: 2000,
        unit: "packet",
        ratePaise: null,
        amountPaise: 0,
        flags: ["unclear"],
      });
    });

    it("gets more of it on top with add, instead of a second line", () => {
      const draft = applyFixOps(
        start(),
        [
          {
            op: "add",
            itemId: null,
            qty: 2,
            unit: null,
            heard: "add 2 MTR Sambar",
            confidence: 1,
            name: "MTR Sambar",
          },
        ],
        ctx(),
      );
      expect(draft).toHaveLength(2);
      expect(said(draft)).toMatchObject({ heardText: "MTR Sambar", qtyMilli: 3000 });
    });

    it("is found by its whole name when the name has a number in it", () => {
      const named = applyFixOps(
        [],
        [{ op: "add", itemId: null, qty: 1, unit: "piece", heard: "", confidence: 1, name: "Dettol" }],
        ctx(),
      ).map((line) => ({ ...line, heardText: "Dettol 500 ml" }));
      const draft = applyFixOps(
        named,
        [
          { op: "add", itemId: null, qty: 2, unit: null, heard: "", confidence: 1, name: "Dettol 500 ml" },
          { op: "set_rate", itemId: null, lineName: "Dettol 500 ml", ratePaise: 9900, heard: "" },
        ],
        ctx(),
      );
      expect(draft).toHaveLength(1);
      expect(draft[0]).toMatchObject({
        heardText: "Dettol 500 ml",
        qtyMilli: 3000,
        unit: "piece",
        ratePaise: 9900,
        amountPaise: 29700,
      });
    });

    it("is removed by name, and a name on no line changes nothing", () => {
      const untouched = applyFixOps(
        start(),
        [
          { op: "remove", itemId: null, lineName: "Maggi", heard: "" },
          { op: "set_rate", itemId: null, lineName: "", ratePaise: 100, heard: "" },
        ],
        ctx(),
      );
      expect(untouched).toEqual(start());
      const removed = applyFixOps(
        start(),
        [{ op: "remove", itemId: null, lineName: "MTR Sambar", heard: "" }],
        ctx(),
      );
      expect(removed.map((line) => line.itemId)).toEqual([ID.rice]);
    });

    it("is named by the name given with a new item, and takes the rate said with it", () => {
      const draft = applyFixOps(
        start(),
        [
          {
            op: "add",
            itemId: null,
            qty: 2,
            unit: "packet",
            heard: "మ్యాగీ రెండు ప్యాకెట్లు యాడ్ చేయండి",
            confidence: 0.8,
            name: "మ్యాగీ",
          },
          { op: "set_rate", itemId: null, lineName: "మ్యాగీ", ratePaise: 1400, heard: "" },
        ],
        ctx(),
      );
      expect(draft[2]).toMatchObject({
        itemId: null,
        heardText: "మ్యాగీ",
        qtyMilli: 2000,
        unit: "packet",
        ratePaise: 1400,
        amountPaise: 2800,
        position: 2,
      });
    });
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
