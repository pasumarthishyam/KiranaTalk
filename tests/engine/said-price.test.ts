import { describe, expect, it } from "vitest";
import { applyFixOps } from "@/engine/fix";
import { priceLines } from "@/engine/pricing";
import { buildDraft } from "@/engine/reconcile";
import { applySaidPrice, flipSaidRead, withSaidQty } from "@/engine/said-price";
import { computeTotals } from "@/engine/totals";
import type {
  BuyerContext,
  CatalogueItem,
  DraftLine,
  ExtractedLine,
  ExtractResult,
  SaidPrice,
} from "@/engine/types";
import {
  amountForQty,
  gramAmountAtKiloRate,
  gramRateFromKiloRate,
  kiloRateFromGramRate,
  rateMultiple,
} from "@/lib/money";
import { CATALOGUE, CURRY_POINT, DAY, ID, NOW, ctx, usual } from "./fixtures";

const MAIDA = 99;
const maida = (ratePaise: number | null): CatalogueItem => ({
  id: MAIDA,
  nameEn: "Maida",
  nameTe: "మైదా",
  nameHi: "मैदा",
  aliases: ["maida"],
  defaultUnit: "kg",
  ratePaise,
  rateUpdatedAt: ratePaise === null ? null : NOW - DAY,
  rateType: "changing",
});
const withMaida = (ratePaise: number | null, buyer?: BuyerContext) => ({
  ...ctx(buyer),
  catalogue: [...CATALOGUE, maida(ratePaise)],
});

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
const price = (rupees: number, basis: SaidPrice["basis"], unit: SaidPrice["unit"] = null): SaidPrice => ({
  paise: rupees * 100,
  basis,
  unit,
});
const one = (lines: DraftLine[]): DraftLine => {
  const [first] = lines;
  if (!first) throw new Error("no line");
  return first;
};
const priced = (l: DraftLine) => [l.qtyMilli, l.unit, l.ratePaise, l.amountPaise, l.flags];
const draftOf = (lines: ExtractedLine[], context = ctx()) =>
  buildDraft({ extract: result(lines), ...context });
const setQty = (
  draft: DraftLine[],
  itemId: number,
  qty: number,
  unit: DraftLine["unit"] | null,
  context = ctx(),
) => applyFixOps(draft, [{ op: "set_qty", itemId, qty, unit, heard: "" }], context);

/** "maida ara kilo 80 rupees" */
const halfKiloMaida = line({
  itemId: MAIDA,
  heard: "maida ara kilo 80",
  qty: 0.5,
  unit: "kg",
  price: price(80, "unsaid"),
});

describe("money helpers for said prices", () => {
  it("converts kilo and gram rates and keeps gram amounts exact", () => {
    expect(kiloRateFromGramRate(40)).toBe(40000);
    expect(gramRateFromKiloRate(5500)).toBe(6);
    expect(gramAmountAtKiloRate(250_000, 5500)).toBe(1375);
    expect(rateMultiple(4500, 15000)).toBeCloseTo(3.333, 3);
    expect(rateMultiple(15000, 4500)).toBe(rateMultiple(4500, 15000));
    expect(rateMultiple(0, 100)).toBe(Number.POSITIVE_INFINITY);
  });

  it("scales an amount said for one quantity to another, exact when they are equal", () => {
    expect(amountForQty(8000, 500, 1000)).toBe(16000);
    expect(amountForQty(40000, 3000, 3000)).toBe(40000);
    expect(amountForQty(40000, 3000, 1000)).toBe(13333);
    expect(amountForQty(500, 0, 7000)).toBe(500);
  });
});

describe("reading a said price", () => {
  it("reads an unworded price on half a kilo as the price of that half kilo", () => {
    expect(one(draftOf([halfKiloMaida], withMaida(null)))).toMatchObject({
      itemId: MAIDA,
      qtyMilli: 500,
      unit: "kg",
      ratePaise: 16000,
      amountPaise: 8000,
      flags: [],
      saidPrice: { paise: 8000, basis: "unsaid", unit: null, read: "line", forQtyMilli: 500 },
    });
  });

  it("reads an unworded price per unit when the quantity is exactly 1 or was not said", () => {
    const kilo = one(
      draftOf([line({ itemId: MAIDA, qty: 1, unit: "kg", price: price(80, "unsaid") })], withMaida(null)),
    );
    expect(priced(kilo)).toEqual([1000, "kg", 8000, 8000, []]);
    expect(kilo.saidPrice).toMatchObject({ read: "unit", forQtyMilli: 1000 });
    const unsaidQty = one(draftOf([line({ itemId: MAIDA, price: price(80, "unsaid") })], withMaida(null)));
    expect(priced(unsaidQty)).toEqual([1000, "kg", 8000, 8000, ["qty_assumed"]]);
    expect(unsaidQty.saidPrice).toMatchObject({ read: "unit", forQtyMilli: null });
  });

  it("reads an unworded price that carries its own unit per unit", () => {
    const oil = one(draftOf([line({ itemId: ID.oil, qty: 3, price: price(140, "unsaid", "packet") })]));
    expect(priced(oil)).toEqual([3000, "packet", 14000, 42000, []]);
    // Per packet on a kilo line: the mismatch marks, never ₹1,000 for the whole 2 kg.
    const rice = one(
      draftOf([line({ itemId: ID.rice, qty: 2, unit: "kg", price: price(1000, "unsaid", "packet") })]),
    );
    expect(priced(rice)).toEqual([2000, "kg", null, 0, ["rate_missing", "rate_check"]]);
    expect(rice.saidPrice?.read).toBe("unit");
  });

  it("reads an unworded price whose unit only repeats the quantity's as the price of that quantity", () => {
    // "maida 0.5 kg ₹80" as a model may report it: unworded, with the quantity's unit on the price.
    const half = one(
      draftOf(
        [line({ itemId: MAIDA, heard: "maida", qty: 0.5, unit: "kg", price: price(80, "unsaid", "kg") })],
        withMaida(null),
      ),
    );
    expect(priced(half)).toEqual([500, "kg", 16000, 8000, []]);
    expect(half.saidPrice).toEqual({
      paise: 8000,
      basis: "unsaid",
      unit: null,
      read: "line",
      forQtyMilli: 500,
    });
    // Exactly one kilo is the rate either way.
    const kilo = one(
      draftOf(
        [line({ itemId: MAIDA, qty: 1, unit: "kg", price: price(80, "unsaid", "kg") })],
        withMaida(null),
      ),
    );
    expect(priced(kilo)).toEqual([1000, "kg", 8000, 8000, []]);
    // A line kept as said is read the same way.
    const said = one(
      draftOf([line({ heard: "Palukul", qty: 0.5, unit: "kg", price: price(120, "unsaid", "kg") })]),
    );
    expect(priced(said)).toEqual([500, "kg", 24000, 12000, ["unclear"]]);
    // A saved rate that fits the per-kilo reading better still marks the line for a look.
    const doubtful = one(
      draftOf(
        [line({ itemId: MAIDA, qty: 2, unit: "kg", price: price(45, "unsaid", "kg") })],
        withMaida(4600),
      ),
    );
    expect(priced(doubtful)).toEqual([2000, "kg", 2250, 4500, ["rate_check"]]);
    // A price worded per unit keeps its unit.
    const worded = one(
      draftOf(
        [line({ itemId: MAIDA, qty: 0.5, unit: "kg", price: price(80, "unit", "kg") })],
        withMaida(null),
      ),
    );
    expect(priced(worded)).toEqual([500, "kg", 8000, 4000, []]);
  });

  it("takes a price per packet, and the packet as the unit next to a said quantity", () => {
    // "rice 3, packet ki 1000": no unit with the 3, so the price's unit is the line's.
    const draft = draftOf([line({ itemId: ID.rice, qty: 3, price: price(1000, "unit", "packet") })]);
    expect(priced(one(draft))).toEqual([3000, "packet", 100000, 300000, []]);
    expect(one(draft).saidPrice).toEqual({
      paise: 100000,
      basis: "unit",
      unit: "packet",
      read: "unit",
      forQtyMilli: 3000,
    });
  });

  it("keeps a line total exactly when it does not divide evenly", () => {
    const draft = draftOf([line({ itemId: ID.rice, qty: 3, unit: "packet", price: price(400, "line") })]);
    expect(priced(one(draft))).toEqual([3000, "packet", 13333, 40000, []]);
    expect(computeTotals(draft)).toEqual({ totalPaise: 40000, canShare: true });
  });

  it("converts a per-kilo price on a gram line and a per-gram price on a kilo line", () => {
    const draft = draftOf([
      // ₹1,255.50 a kilo is 125.55 paise a gram: shown as 126, charged exactly.
      line({ itemId: ID.hing, qty: 50, unit: "g", price: { paise: 125550, basis: "unit", unit: "kg" } }),
      line({ itemId: ID.jeera, qty: 0.25, unit: "kg", price: { paise: 40, basis: "unit", unit: "g" } }),
      // "hing 0.1 kg, kilo 1200": the line is in grams, the price per kilo still applies.
      line({ itemId: ID.hing, qty: 0.1, unit: "kg", price: price(1200, "unit", "kg") }),
    ]);
    expect(draft.map(priced)).toEqual([
      [100_000, "g", 120, 12000, []],
      [250, "kg", 40000, 10000, []],
    ]);
    const grams = draftOf([
      line({ itemId: ID.hing, qty: 50, unit: "g", price: { paise: 125550, basis: "unit", unit: "kg" } }),
    ]);
    expect(priced(one(grams))).toEqual([50_000, "g", 126, 6278, []]);
    // "hing 0.1 kg 15 rupees": ₹15 for the 100 g the line holds.
    const unsaid = one(
      draftOf([line({ itemId: ID.hing, qty: 0.1, unit: "kg", price: price(15, "unsaid") })]),
    );
    expect(priced(unsaid)).toEqual([100_000, "g", 15, 1500, ["rate_check"]]);
    expect(unsaid.saidPrice).toMatchObject({ read: "line", forQtyMilli: 100_000 });
  });

  it("gives no rate and both marks when the price is for a unit the line is not in", () => {
    const draft = draftOf([
      line({ itemId: ID.rice, qty: 2, unit: "kg", price: price(1000, "unit", "packet") }),
    ]);
    expect(priced(one(draft))).toEqual([2000, "kg", null, 0, ["rate_missing", "rate_check"]]);
    expect(one(draft).saidPrice).toEqual({
      paise: 100000,
      basis: "unit",
      unit: "packet",
      read: "unit",
      forQtyMilli: 2000,
    });
    expect(computeTotals(draft).canShare).toBe(false);
  });

  it("treats a quantity of 0 as no quantity: read per unit, never divided", () => {
    const zero = one(
      draftOf([line({ itemId: MAIDA, qty: 0, unit: "kg", price: price(80, "unsaid") })], withMaida(null)),
    );
    expect(priced(zero)).toEqual([0, "kg", 8000, 0, []]);
    expect(zero.saidPrice).toMatchObject({ read: "unit", forQtyMilli: null });
    const total = one(
      draftOf([line({ itemId: MAIDA, qty: 0, unit: "kg", price: price(80, "line") })], withMaida(null)),
    );
    expect(priced(total)).toEqual([0, "kg", 8000, 0, []]);
    expect(
      applySaidPrice(
        { paise: 8000, basis: "line", unit: null },
        0,
        { qtyMilli: 0, unit: "kg" },
        null,
        "line",
      ),
    ).toMatchObject({ ratePaise: 8000, amountPaise: 0, saidPrice: { read: "unit", forQtyMilli: null } });
  });

  it("ignores a price that is zero, not whole paise or too large", () => {
    for (const bad of [0, 80.5, 100_000_001]) {
      const draft = draftOf([
        line({ itemId: ID.sugar, qty: 2, unit: "kg", price: { paise: bad, basis: "unit", unit: null } }),
      ]);
      expect(priced(one(draft))).toEqual([2000, "kg", 4500, 9000, []]);
      expect(one(draft)).not.toHaveProperty("saidPrice");
    }
  });
});

describe("the yellow check mark", () => {
  it("marks an unworded price that fits the saved rate better read the other way", () => {
    // Saved ₹70 a kilo: ₹80 a kilo fits better than ₹160 a kilo, so the retailer is asked to look.
    expect(priced(one(draftOf([halfKiloMaida], withMaida(7000))))).toEqual([
      500,
      "kg",
      16000,
      8000,
      ["rate_check"],
    ]);
    // Saved ₹150 a kilo: the half-kilo reading fits, no mark.
    expect(priced(one(draftOf([halfKiloMaida], withMaida(15000))))).toEqual([500, "kg", 16000, 8000, []]);
  });

  it("marks a rate more than 3 times above or below the saved one, and not at exactly 3", () => {
    const sugarAt = (rupees: number) =>
      one(draftOf([line({ itemId: ID.sugar, qty: 1, unit: "kg", price: price(rupees, "unit", "kg") })]))
        .flags;
    expect(sugarAt(150)).toEqual(["rate_check"]);
    expect(sugarAt(14)).toEqual(["rate_check"]);
    expect(sugarAt(135)).toEqual([]);
    expect(sugarAt(15)).toEqual([]);
  });

  it("raises no mark with no saved rate, and replaces rate_missing", () => {
    const draft = draftOf([line({ itemId: ID.dhaniya, qty: 1, unit: "kg", price: price(500, "unit") })]);
    expect(priced(one(draft))).toEqual([1000, "kg", 50000, 50000, []]);
  });

  it("follows a reading the retailer forced, with no mark", () => {
    const halfKilo = { qtyMilli: 500, unit: "kg" as const };
    expect(applySaidPrice({ paise: 8000, basis: "unsaid", unit: null }, 500, halfKilo, 7000, "unit")).toEqual(
      {
        ratePaise: 8000,
        amountPaise: 4000,
        saidPrice: { paise: 8000, basis: "unsaid", unit: null, read: "unit", forQtyMilli: 500 },
        flags: [],
      },
    );
    // Forced far from the saved rate: still no mark.
    expect(
      applySaidPrice({ paise: 8000, basis: "unit", unit: null }, 500, halfKilo, 1000, "line").flags,
    ).toEqual([]);
    // Forcing per unit on a price for another unit is still marked.
    expect(
      applySaidPrice({ paise: 8000, basis: "unit", unit: "packet" }, 500, halfKilo, 7000, "unit").flags,
    ).toEqual(["rate_missing", "rate_check"]);
  });

  it("flips a built line between the two readings and clears the mark", () => {
    const built = one(draftOf([halfKiloMaida], withMaida(7000)));
    const perKilo = flipSaidRead(built, "unit");
    expect(priced(perKilo)).toEqual([500, "kg", 8000, 4000, []]);
    expect(perKilo.saidPrice).toEqual({
      paise: 8000,
      basis: "unsaid",
      unit: null,
      read: "unit",
      forQtyMilli: 500,
    });
    expect(priced(flipSaidRead(perKilo, "line"))).toEqual([500, "kg", 16000, 8000, []]);
    const plain = one(draftOf([line({ itemId: ID.sugar, qty: 1 })]));
    expect(flipSaidRead(plain, "line")).toBe(plain);
  });

  it("flips after a quantity edit using the quantity the price was said for", () => {
    const edited = one(setQty(draftOf([halfKiloMaida], withMaida(15000)), MAIDA, 1, null, withMaida(15000)));
    expect(priced(edited)).toEqual([1000, "kg", 16000, 16000, []]);
    const perKilo = flipSaidRead(edited, "unit");
    expect(priced(perKilo)).toEqual([1000, "kg", 8000, 8000, []]);
    expect(priced(flipSaidRead(perKilo, "line"))).toEqual([1000, "kg", 16000, 16000, []]);
  });

  it("clears the mismatch marks when the retailer forces the line reading", () => {
    const mismatch = one(
      draftOf([line({ itemId: ID.rice, qty: 2, unit: "kg", price: price(1000, "unit", "packet") })]),
    );
    const forced = flipSaidRead(mismatch, "line");
    expect(priced(forced)).toEqual([2000, "kg", 50000, 100000, []]);
    expect(forced.saidPrice).toMatchObject({ read: "line", forQtyMilli: 2000 });
    expect(computeTotals([forced]).canShare).toBe(true);
  });

  it("flips to the line reading with no quantity said by taking the line's quantity", () => {
    const assumed = one(draftOf([line({ itemId: ID.oil, price: price(1000, "unsaid") })], ctx(CURRY_POINT)));
    expect(priced(assumed)).toEqual([
      10000,
      "packet",
      100000,
      1000000,
      ["unclear", "rate_check", "qty_assumed"],
    ]);
    // The quantity flags are the caller's to recompute (reviewLine) after a flip.
    const total = flipSaidRead(assumed, "line");
    expect(priced(total)).toEqual([10000, "packet", 10000, 100000, ["unclear", "qty_assumed"]]);
    expect(total.saidPrice).toMatchObject({ read: "line", forQtyMilli: 10000 });
  });
});

describe("a said price against the saved rates", () => {
  it("wins over the buyer's rate and the shop rate, and replaces rate_old", () => {
    const stale: BuyerContext = {
      ...CURRY_POINT,
      usual: [usual(ID.oil, 10, "packet", 13000, NOW - 5 * DAY)],
    };
    const plain = draftOf([line({ itemId: ID.oil, qty: 2 })], ctx(stale));
    expect(priced(one(plain))).toEqual([2000, "packet", 13000, 26000, ["changed", "rate_old"]]);
    const draft = draftOf(
      [
        line({ itemId: ID.oil, qty: 2, price: price(140, "unit") }),
        line({ itemId: ID.sugar, qty: 2, unit: "kg", price: price(50, "unit", "kg") }),
      ],
      ctx(stale),
    );
    expect(draft.map(priced)).toEqual([
      [2000, "packet", 14000, 28000, ["changed"]],
      [2000, "kg", 5000, 10000, []],
    ]);
  });

  it("is not re-priced from the list by priceLines after the buyer changes", () => {
    const draft = draftOf([
      line({ itemId: ID.oil, qty: 3, unit: "packet", price: price(400, "line") }),
      line({ heard: "Palukul 3 packets 400", qty: 3, unit: "packet", price: price(400, "line") }),
      line({ itemId: ID.sugar, qty: 2, unit: "kg" }),
    ]);
    const later: BuyerContext = {
      ...CURRY_POINT,
      usual: [usual(ID.oil, 3, "packet", 12000, NOW - 5 * DAY), usual(ID.sugar, 2, "kg", 4000, NOW)],
    };
    const repriced = priceLines(draft, ctx(later));
    expect(repriced[0]).toEqual(draft[0]);
    expect(repriced[1]).toEqual(draft[1]);
    expect(repriced[1]?.amountPaise).toBe(40000);
    expect(repriced[2]).toMatchObject({ ratePaise: 4000, amountPaise: 8000 });
  });

  it("brings the amount in line with a quantity changed in place before priceLines", () => {
    const draft = draftOf(
      [
        halfKiloMaida,
        line({ heard: "Palukul 3 packets 400", qty: 3, unit: "packet", price: price(400, "line") }),
      ],
      withMaida(15000),
    );
    const edited = draft.map((l) => ({ ...l, qtyMilli: l.itemId === MAIDA ? 750 : 6000 }));
    const repriced = priceLines(edited, withMaida(15000));
    expect(repriced.map(priced)).toEqual([
      [750, "kg", 16000, 12000, []],
      [6000, "packet", 13333, 80000, ["unclear"]],
    ]);
    expect(repriced.map((l) => l.saidPrice)).toEqual(draft.map((l) => l.saidPrice));
  });
});

describe("fixes on a said-price line", () => {
  it("keeps the price as said when the quantity changes", () => {
    const draft = draftOf([halfKiloMaida], withMaida(15000));
    const fixed = one(setQty(draft, MAIDA, 1, null, withMaida(15000)));
    expect(priced(fixed)).toEqual([1000, "kg", 16000, 16000, []]);
    expect(fixed.saidPrice).toEqual(one(draft).saidPrice);
  });

  it("does not drift when the same quantity is restated, on a packet line", () => {
    const draft = draftOf([line({ itemId: ID.rice, qty: 3, unit: "packet", price: price(400, "line") })]);
    const same = setQty(draft, ID.rice, 3, null);
    expect(one(same)).toEqual(one(draft));
    const doubled = setQty(same, ID.rice, 6, null);
    expect(priced(one(doubled))).toEqual([6000, "packet", 13333, 80000, []]);
    expect(one(setQty(doubled, ID.rice, 3, null))).toEqual(one(draft));
  });

  it("scales a gram line exactly from what was said, and keeps the saved-rate mark", () => {
    // "hing 300 g 50 rupees": ₹50 for 300 g, against a saved 120 paise a gram.
    const draft = draftOf([line({ itemId: ID.hing, qty: 300, unit: "g", price: price(50, "unsaid") })]);
    expect(priced(one(draft))).toEqual([300_000, "g", 17, 5000, ["rate_check"]]);
    expect(one(setQty(draft, ID.hing, 300, "g"))).toEqual(one(draft));
    const doubled = one(setQty(draft, ID.hing, 600, "g"));
    expect(priced(doubled)).toEqual([600_000, "g", 17, 10000, ["rate_check"]]);
    expect(doubled.saidPrice).toEqual(one(draft).saidPrice);
  });

  it("keeps a unit read as it is, exact for grams at a per-kilo price", () => {
    const draft = draftOf([
      line({ itemId: ID.rice, qty: 3, price: price(1000, "unit", "packet") }),
      line({ itemId: ID.hing, qty: 50, unit: "g", price: { paise: 125550, basis: "unit", unit: "kg" } }),
    ]);
    const fixed = applyFixOps(
      draft,
      [
        { op: "set_qty", itemId: ID.rice, qty: 5, unit: null, heard: "rice 5" },
        { op: "add", itemId: ID.hing, qty: 50, unit: "g", heard: "hing inko 50 grams", confidence: 1 },
      ],
      ctx(),
    );
    expect(fixed.map(priced)).toEqual([
      [5000, "packet", 100000, 500000, []],
      [100_000, "g", 126, 12555, []],
    ]);
    expect(fixed.map((l) => l.saidPrice)).toEqual(draft.map((l) => l.saidPrice));
  });

  it("recomputes the price marks for the new quantity instead of copying them", () => {
    const stuck: DraftLine = {
      itemId: MAIDA,
      heardText: "maida",
      qtyMilli: 0,
      unit: "kg",
      ratePaise: null,
      amountPaise: 0,
      confidence: 1,
      flags: ["rate_missing"],
      usualQtyMilli: null,
      position: 0,
      saidPrice: { paise: 8000, basis: "unsaid", unit: null, read: "line", forQtyMilli: 500 },
    };
    expect(priced(withSaidQty(stuck, 1000))).toEqual([1000, "kg", 16000, 16000, []]);
    const mismatch = one(
      draftOf([line({ itemId: ID.rice, qty: 2, unit: "kg", price: price(1000, "unit", "packet") })]),
    );
    expect(priced(withSaidQty(mismatch, 3000))).toEqual([
      3000,
      "kg",
      null,
      0,
      ["rate_missing", "rate_check"],
    ]);
  });

  it("drops the said price and re-prices from the list when the unit changes", () => {
    const draft = draftOf([line({ itemId: ID.rice, qty: 3, price: price(1000, "unit", "packet") })]);
    const fixed = one(setQty(draft, ID.rice, 2, "kg"));
    expect(priced(fixed)).toEqual([2000, "kg", 5500, 11000, []]);
    expect(fixed).not.toHaveProperty("saidPrice");
  });

  it("lets a spoken rate replace the said price and its mark", () => {
    const draft = draftOf([halfKiloMaida], withMaida(7000));
    expect(one(draft).flags).toEqual(["rate_check"]);
    const fixed = applyFixOps(
      draft,
      [{ op: "set_rate", itemId: MAIDA, ratePaise: 9000, heard: "maida rate 90" }],
      withMaida(7000),
    );
    expect(priced(one(fixed))).toEqual([500, "kg", 9000, 4500, []]);
    expect(one(fixed)).not.toHaveProperty("saidPrice");
  });

  it("withSaidQty on a line with no said price only changes the quantity and amount", () => {
    const plain = one(draftOf([line({ itemId: ID.sugar, qty: 1, unit: "kg" })]));
    const more = withSaidQty(plain, 3000);
    expect(priced(more)).toEqual([3000, "kg", 4500, 13500, []]);
    expect(more).not.toHaveProperty("saidPrice");
  });
});

describe("said prices through reconcile", () => {
  it("keeps a price on an unknown item, named without the price words", () => {
    const draft = draftOf([
      line({ heard: "Palukul 2 kilo 100", qty: 2, unit: "kg", price: price(100, "unsaid") }),
    ]);
    expect(one(draft)).toMatchObject({
      itemId: null,
      heardText: "Palukul",
      qtyMilli: 2000,
      unit: "kg",
      ratePaise: 5000,
      amountPaise: 10000,
      flags: ["unclear"],
      saidPrice: { paise: 10000, basis: "unsaid", unit: null, read: "line", forQtyMilli: 2000 },
    });
    // An item kept as said can be billed once it has a rate, and the said price is one.
    expect(computeTotals(draft).canShare).toBe(true);
  });

  it("names an unknown item without its price words, however the price was worded", () => {
    const named = (heard: string, rupees: number) =>
      one(draftOf([line({ heard, qty: 2, unit: "packet", price: price(rupees, "unsaid") })])).heardText;
    expect(named("Palukul 2 packet 50 rupees", 50)).toBe("Palukul");
    expect(named("Palukul 2 packet ₹50", 50)).toBe("Palukul");
    expect(named("Palukul 2 packet Rs.1,450", 1450)).toBe("Palukul");
    expect(named("polukulu 2 packet 60 rupayalu", 60)).toBe("polukulu");
    // No price words at all: the name is the words heard, less the quantity, as for any such line.
    expect(named("oil box 2 packet", 50)).toBe("oil box");
  });

  it("takes a price on one usual item in 'same as yesterday'", () => {
    const draft = buildDraft({
      extract: result([line({ itemId: ID.oil, heard: "oil 140", price: price(140, "unit") })], {
        relativeToUsual: true,
      }),
      ...ctx(CURRY_POINT),
    });
    expect(draft).toHaveLength(CURRY_POINT.usual.length);
    const oil = draft.find((l) => l.itemId === ID.oil);
    expect(oil && priced(oil)).toEqual([10000, "packet", 14000, 140000, []]);
    expect(oil?.saidPrice).toEqual({
      paise: 14000,
      basis: "unit",
      unit: null,
      read: "unit",
      forQtyMilli: null,
    });
    expect(draft.filter((l) => l.itemId !== ID.oil).some((l) => "saidPrice" in l)).toBe(false);
  });

  it("reads a price by the quantity said with it, not by the merged total", () => {
    // "sugar 1 kg 50", then "sugar 1 kg add": ₹50 a kilo for 2 kg.
    const added = one(
      draftOf([
        line({ itemId: ID.sugar, qty: 1, unit: "kg", price: price(50, "unsaid") }),
        line({ itemId: ID.sugar, qty: 1, unit: "kg", action: "add" }),
      ]),
    );
    expect(priced(added)).toEqual([2000, "kg", 5000, 10000, []]);
    expect(added.saidPrice).toMatchObject({ read: "unit", forQtyMilli: 1000 });

    // "same as yesterday, oil 1 extra 140" on a usual 10: ₹140 a packet for all 11.
    const relative = buildDraft({
      extract: result([line({ itemId: ID.oil, qty: 1, action: "add", price: price(140, "unsaid") })], {
        relativeToUsual: true,
      }),
      ...ctx(CURRY_POINT),
    });
    const oil = relative.find((l) => l.itemId === ID.oil);
    expect(oil && priced(oil)).toEqual([11000, "packet", 14000, 154000, ["changed"]]);
  });

  it("scales an earlier price said with a quantity to a later quantity in the same unit", () => {
    // "rice 2 kg 100", then "rice 3 kg": ₹100 for 2 kg is ₹150 for 3 kg.
    for (const firstUnit of ["kg", null] as const) {
      const rice = one(
        draftOf([
          line({ itemId: ID.rice, qty: 2, unit: firstUnit, price: price(100, "unsaid") }),
          line({ itemId: ID.rice, qty: 3, unit: "kg" }),
        ]),
      );
      expect(priced(rice)).toEqual([3000, "kg", 5000, 15000, []]);
      expect(rice.saidPrice).toMatchObject({ paise: 10000, read: "line", forQtyMilli: 2000 });
    }
    // "sugar 500 g 30", then "sugar 1 kg": grams and kilos convert.
    const sugar = one(
      draftOf([
        line({ itemId: ID.sugar, qty: 500, unit: "g", price: price(30, "unsaid") }),
        line({ itemId: ID.sugar, qty: 1, unit: "kg" }),
      ]),
    );
    expect(priced(sugar)).toEqual([1000, "kg", 6000, 6000, []]);
  });

  it("drops an earlier price when a later line moves the item to another unit", () => {
    const rice = one(
      draftOf([
        line({ itemId: ID.rice, qty: 2, unit: "kg", price: price(100, "unsaid") }),
        line({ itemId: ID.rice, qty: 1, unit: "bag" }),
      ]),
    );
    expect(priced(rice)).toEqual([1000, "bag", null, 0, ["rate_missing"]]);
    expect(rice).not.toHaveProperty("saidPrice");
  });

  it("lets a later price replace an earlier one with the quantity said with it", () => {
    const draft = draftOf(
      [
        line({ itemId: ID.sugar, qty: 2, unit: "kg", price: price(50, "unit") }),
        line({ itemId: ID.oil, qty: 1, price: price(140, "unit") }),
        line({ itemId: ID.sugar, qty: 3 }),
        line({ itemId: ID.oil, qty: 1, price: price(150, "unit") }),
        halfKiloMaida,
        line({ itemId: MAIDA, qty: 1, unit: "kg", price: price(150, "unsaid") }),
      ],
      withMaida(null),
    );
    expect(draft.map((l) => [l.itemId, l.qtyMilli, l.ratePaise, l.amountPaise])).toEqual([
      [ID.sugar, 3000, 5000, 15000],
      [ID.oil, 1000, 15000, 15000],
      [MAIDA, 1000, 15000, 15000],
    ]);
    expect(draft[2]?.saidPrice).toMatchObject({ paise: 15000, read: "unit", forQtyMilli: 1000 });
  });

  it("builds an order with no prices exactly as before, with no saidPrice key", () => {
    const draft = draftOf([
      line({ itemId: ID.sugar, qty: 2, unit: "kg" }),
      line({ heard: "Sealar", qty: 1 }),
    ]);
    expect(draft).toEqual([
      {
        itemId: ID.sugar,
        heardText: "",
        qtyMilli: 2000,
        unit: "kg",
        ratePaise: 4500,
        amountPaise: 9000,
        confidence: 1,
        flags: [],
        usualQtyMilli: null,
        position: 0,
      },
      {
        itemId: null,
        heardText: "Sealar",
        qtyMilli: 1000,
        unit: "piece",
        ratePaise: null,
        amountPaise: 0,
        confidence: 1,
        flags: ["unclear"],
        usualQtyMilli: null,
        position: 1,
      },
    ]);
    expect(draft.some((l) => "saidPrice" in l)).toBe(false);
  });
});
