import { describe, expect, it } from "vitest";
import { buildDraft } from "@/engine/reconcile";
import { priceLines, resolveRate } from "@/engine/pricing";
import { computeTotals } from "@/engine/totals";
import type { CatalogueItem, DraftLine } from "@/engine/types";
import { CATALOGUE, CURRY_POINT, DAY, ID, NOW, STALE_DAYS, ctx, usual } from "./fixtures";

const byId = (id: number): CatalogueItem => {
  const item = CATALOGUE.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`no item ${id}`);
  return item;
};

const priced = (itemId: number | null, qtyMilli: number, ratePaise: number | null): DraftLine => ({
  itemId,
  heardText: "",
  qtyMilli,
  unit: "kg",
  ratePaise,
  amountPaise: Math.round((qtyMilli * (ratePaise ?? 0)) / 1000),
  confidence: 1,
  flags: [],
  usualQtyMilli: null,
  position: 0,
});

describe("resolveRate", () => {
  const oil = byId(ID.oil);

  it("uses the buyer's rate before the shop rate", () => {
    expect(resolveRate(oil, usual(ID.oil, 10, "packet", 13000, NOW), NOW, STALE_DAYS)).toEqual({
      ratePaise: 13000,
      flags: [],
    });
    expect(resolveRate(oil, usual(ID.oil, 10, "packet"), NOW, STALE_DAYS)).toEqual({
      ratePaise: 13500,
      flags: [],
    });
    expect(resolveRate(oil, undefined, NOW, STALE_DAYS)).toEqual({ ratePaise: 13500, flags: [] });
  });

  it("only uses a rate for the unit it was set for", () => {
    expect(resolveRate(oil, usual(ID.oil, 1, "l", 15000, NOW), NOW, STALE_DAYS, "packet")).toEqual({
      ratePaise: 13500,
      flags: [],
    });
    expect(resolveRate(oil, undefined, NOW, STALE_DAYS, "l")).toEqual({
      ratePaise: null,
      flags: ["rate_missing"],
    });
  });

  it("leaves the rate blank and flags it when there is none", () => {
    expect(resolveRate(byId(ID.dhaniya), undefined, NOW, STALE_DAYS)).toEqual({
      ratePaise: null,
      flags: ["rate_missing"],
    });
  });

  it("flags a changing rate as old after 3 days and not before", () => {
    const rice = { ...byId(ID.rice), rateUpdatedAt: NOW };
    expect(resolveRate(rice, undefined, NOW + 2 * DAY, STALE_DAYS).flags).toEqual([]);
    expect(resolveRate(rice, undefined, NOW + 3 * DAY, STALE_DAYS).flags).toEqual([]);
    expect(resolveRate(rice, undefined, NOW + 3 * DAY + 1, STALE_DAYS).flags).toEqual(["rate_old"]);
    expect(resolveRate(rice, usual(ID.rice, 25, "kg", 5000, NOW - 4 * DAY), NOW, STALE_DAYS)).toEqual({
      ratePaise: 5000,
      flags: ["rate_old"],
    });
  });

  it("never flags a fixed rate as old", () => {
    const salt = { ...byId(ID.salt), rateUpdatedAt: NOW - 300 * DAY };
    expect(resolveRate(salt, undefined, NOW, STALE_DAYS)).toEqual({ ratePaise: 2500, flags: [] });
  });
});

describe("priceLines", () => {
  it("re-prices after a rate change and keeps the other flags", async () => {
    const extract = {
      relativeToUsual: false,
      lines: [{ itemId: ID.oil, heard: "oil", qty: null, unit: null, confidence: 1, action: "set" as const }],
      unmatched: [],
    };
    const draft = buildDraft({ extract, ...ctx(CURRY_POINT) });
    expect(draft[0]).toMatchObject({ ratePaise: 13000, amountPaise: 130000, flags: ["qty_assumed"] });
    const later = { ...CURRY_POINT, usual: [usual(ID.oil, 10, "packet", 14000, NOW - 5 * DAY)] };
    expect(priceLines(draft, ctx(later))[0]).toMatchObject({
      ratePaise: 14000,
      amountPaise: 140000,
      flags: ["rate_old", "qty_assumed"],
    });
    const noRate = CATALOGUE.map((item) => (item.id === ID.oil ? { ...item, ratePaise: null } : item));
    expect(priceLines(draft, { ...ctx(), catalogue: noRate })[0]).toMatchObject({
      ratePaise: null,
      amountPaise: 0,
      flags: ["rate_missing", "qty_assumed"],
    });
  });
});

describe("computeTotals", () => {
  it("adds integer paise with no float drift", () => {
    const lines = [priced(ID.rice, 250, 13999), priced(ID.sugar, 1500, 3333)];
    expect(lines.map((line) => line.amountPaise)).toEqual([3500, 5000]);
    expect(computeTotals(lines)).toEqual({ totalPaise: 8500, canShare: true });
    const many = Array.from({ length: 1000 }, () => priced(ID.rice, 333, 3333));
    const total = computeTotals(many).totalPaise;
    expect(total).toBe(1_110_000);
    expect(Number.isInteger(total)).toBe(true);
  });

  it("computes line amounts from paise and thousandths through the draft", () => {
    const extract = {
      relativeToUsual: false,
      lines: [
        {
          itemId: ID.tamarind,
          heard: "",
          qty: 0.25,
          unit: "kg" as const,
          confidence: 1,
          action: "set" as const,
        },
        { itemId: ID.sugar, heard: "", qty: 1.5, unit: "kg" as const, confidence: 1, action: "set" as const },
        {
          itemId: ID.redChilli,
          heard: "",
          qty: 0.1 + 0.2,
          unit: "kg" as const,
          confidence: 1,
          action: "set" as const,
        },
      ],
      unmatched: [],
    };
    const draft = buildDraft({ extract, ...ctx() });
    expect(draft.map((line) => [line.qtyMilli, line.amountPaise])).toEqual([
      [250, 4000],
      [1500, 6750],
      [300, 7800],
    ]);
    expect(computeTotals(draft)).toEqual({ totalPaise: 18550, canShare: true });
  });

  it("blocks sharing while a rate is blank, or when there are no lines", () => {
    expect(computeTotals([priced(ID.rice, 1000, 5500), priced(ID.dhaniya, 1000, null)])).toEqual({
      totalPaise: 5500,
      canShare: false,
    });
    expect(computeTotals([priced(null, 1000, null)]).canShare).toBe(false);
    expect(computeTotals([])).toEqual({ totalPaise: 0, canShare: false });
  });

  it("shares a line with no item once it has a typed rate (kept as said)", () => {
    expect(computeTotals([priced(ID.rice, 1000, 5500), priced(null, 2000, 4000)])).toEqual({
      totalPaise: 13500,
      canShare: true,
    });
  });
});
