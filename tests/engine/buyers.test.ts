import { describe, expect, it } from "vitest";
import { learnFromOrder } from "@/engine/learn";
import { displayName } from "@/engine/names";
import { suggestBuyers } from "@/engine/suggest-buyer";
import type { BuyerContext, DraftLine } from "@/engine/types";
import { CATALOGUE, CURRY_POINT, ID, TIFFIN_CENTRE, usual } from "./fixtures";

describe("suggestBuyers", () => {
  it("ranks buyers by Jaccard overlap, best first", () => {
    const suggestions = suggestBuyers(
      [ID.rice, ID.oil, ID.toorDal, ID.mealMaker],
      [TIFFIN_CENTRE, CURRY_POINT],
    );
    expect(suggestions.map((suggestion) => suggestion.buyerId)).toEqual([
      CURRY_POINT.buyerId,
      TIFFIN_CENTRE.buyerId,
    ]);
    expect(suggestions[0]?.score).toBeCloseTo(4 / 7);
    expect(suggestions[1]?.score).toBeCloseTo(1 / 8);
  });

  it("breaks ties by the larger usual list", () => {
    const small: BuyerContext = { buyerId: 7, name: "Small", usual: [usual(ID.rice, 1, "kg")] };
    const large: BuyerContext = {
      buyerId: 8,
      name: "Large",
      usual: [usual(ID.sugar, 1, "kg"), usual(ID.salt, 1, "kg")],
    };
    expect(suggestBuyers([ID.oil], [small, large])).toEqual([
      { buyerId: 8, score: 0, matchedCount: 0 },
      { buyerId: 7, score: 0, matchedCount: 0 },
    ]);
  });
});

describe("learnFromOrder", () => {
  const line = (itemId: number | null, qtyMilli: number, ratePaise: number | null): DraftLine => ({
    itemId,
    heardText: "",
    qtyMilli,
    unit: "kg",
    ratePaise,
    amountPaise: 0,
    confidence: 1,
    flags: [],
    usualQtyMilli: null,
    position: 0,
  });

  it("moves usual quantities to the latest order, counts it and records the rate", () => {
    const updates = learnFromOrder(
      [
        line(ID.rice, 30000, 5600),
        line(ID.sugar, 2000, 4500),
        line(ID.toorDal, 5000, null),
        line(null, 1000, null),
      ],
      CURRY_POINT.usual,
    );
    expect(updates).toEqual([
      { itemId: ID.rice, usualQtyMilli: 30000, unit: "kg", lastRatePaise: 5600, timesOrdered: 5 },
      { itemId: ID.sugar, usualQtyMilli: 2000, unit: "kg", lastRatePaise: 4500, timesOrdered: 1 },
      { itemId: ID.toorDal, usualQtyMilli: 5000, unit: "kg", lastRatePaise: null, timesOrdered: 5 },
    ]);
  });

  it("keeps the last rate when the bill's rate is a doubtful said price", () => {
    const said = { paise: 8000, basis: "unsaid", unit: null, read: "line", forQtyMilli: 500 } as const;
    const doubtful: DraftLine = {
      ...line(ID.oil, 500, 16000),
      unit: "packet",
      saidPrice: said,
      flags: ["rate_check"],
    };
    const plain: DraftLine = { ...line(ID.rice, 500, 16000), saidPrice: said };
    const updates = learnFromOrder([doubtful, plain], CURRY_POINT.usual);
    // Oil keeps her ₹130 a packet; quantity and count are still learned.
    expect(updates).toEqual([
      { itemId: ID.oil, usualQtyMilli: 500, unit: "packet", lastRatePaise: 13000, timesOrdered: 5 },
      { itemId: ID.rice, usualQtyMilli: 500, unit: "kg", lastRatePaise: 16000, timesOrdered: 5 },
    ]);
  });
});

describe("displayName", () => {
  const rice = CATALOGUE.find((item) => item.id === ID.rice);
  it("uses the shop language and falls back to English", () => {
    if (!rice) throw new Error("fixture");
    expect(displayName(rice, "te")).toBe("బియ్యం");
    expect(displayName(rice, "hi")).toBe("चावल");
    expect(displayName(rice, "en")).toBe("Rice");
    expect(displayName({ ...rice, nameTe: null }, "te")).toBe("Rice");
  });
});
