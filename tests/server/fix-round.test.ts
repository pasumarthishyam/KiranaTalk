/**
 * Server behaviour fixed in the second review round: quantity flags after edits, rate scope with an
 * unchanged rate, spoken rates in another unit, recordings of deleted orders, matched counts on
 * buyer suggestions, and the onboarding language.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as onboardingItemsRoute } from "@/app/api/onboarding/items/route";
import type { Db } from "@/db/client";
import { items, orders } from "@/db/schema";
import type { OnboardingItemsResult } from "@/lib/api-client";
import type { ApiResult } from "@/lib/errors";
import { buyerContext } from "@/server/buyers";
import { completeOnboarding, parseOnboardingItems, restoreDemo } from "@/server/onboarding";
import { createOrder, editLines } from "@/server/orders";
import { setProvidersForTests } from "@/server/providers";
import { applyRatesByVoice } from "@/server/rates";
import {
  buyerIdByIndex,
  expectConsistent,
  freshDb,
  itemIdByName,
  lineFor,
  useNoKeyProviders,
  usualRow,
} from "./helpers";

let db: Db;

beforeEach(() => {
  db = freshDb();
  useNoKeyProviders();
});

afterEach(() => setProvidersForTests(null));

const itemRow = (itemId: number) => db.select().from(items).where(eq(items.id, itemId)).get();

/** The first buyer whose usual list has Rice in its default unit (kg). */
function riceBuyer(): { buyerId: number; riceId: number; usualQtyMilli: number } {
  const riceId = itemIdByName(db, "Rice");
  for (let index = 0; index < 3; index += 1) {
    const buyerId = buyerIdByIndex(db, index);
    const row = buyerContext(buyerId, db).usual.find((usual) => usual.itemId === riceId);
    if (row && row.unit === itemRow(riceId)?.defaultUnit)
      return { buyerId, riceId, usualQtyMilli: row.usualQtyMilli };
  }
  throw new Error("no seeded buyer buys rice by the kilo");
}

describe("editLines recomputes quantity flags", () => {
  it("adds and removes `changed` and the usual quantity as the quantity moves", async () => {
    const { buyerId, riceId, usualQtyMilli } = riceBuyer();
    const { order } = await createOrder({ kind: "text", text: `Rice ${usualQtyMilli / 1000}`, buyerId }, db);
    const rice = lineFor(order, riceId);
    expect(rice.flags).not.toContain("changed");

    const moved = lineFor(
      editLines(order.id, [{ op: "update", lineId: rice.id, qtyMilli: usualQtyMilli + 1000 }], db),
      riceId,
    );
    expect(moved.flags).toContain("changed");
    expect(moved.usualQtyMilli).toBe(usualQtyMilli);

    const back = editLines(order.id, [{ op: "update", lineId: rice.id, qtyMilli: usualQtyMilli }], db);
    expect(lineFor(back, riceId).flags).not.toContain("changed");
    expectConsistent(back);
  });

  it("flags more than 5x the usual as unclear, and clears it when brought back", async () => {
    const { buyerId, riceId, usualQtyMilli } = riceBuyer();
    const { order } = await createOrder({ kind: "text", text: "Rice", buyerId }, db);
    const rice = lineFor(order, riceId);
    expect(rice.flags).toContain("qty_assumed");

    const big = lineFor(
      editLines(order.id, [{ op: "update", lineId: rice.id, qtyMilli: usualQtyMilli * 6 }], db),
      riceId,
    );
    expect(big.flags).toEqual(expect.arrayContaining(["changed", "unclear"]));
    expect(big.flags).not.toContain("qty_assumed");

    const fine = lineFor(
      editLines(order.id, [{ op: "update", lineId: rice.id, qtyMilli: usualQtyMilli * 2 }], db),
      riceId,
    );
    expect(fine.flags).toContain("changed");
    expect(fine.flags).not.toContain("unclear");
  });

  it("keeps `qty_assumed` on lines whose quantity was not touched", async () => {
    const { buyerId, riceId } = riceBuyer();
    const sugarId = itemIdByName(db, "Sugar");
    const { order } = await createOrder({ kind: "text", text: "Rice\nSugar 3 kg", buyerId }, db);
    const sugar = lineFor(order, sugarId);
    const edited = editLines(order.id, [{ op: "update", lineId: sugar.id, qtyMilli: 4000 }], db);
    expect(lineFor(edited, riceId).flags).toContain("qty_assumed");
  });

  it("keeps the unclear mark of an unmatched line when only its quantity changes", async () => {
    const { order } = await createOrder({ kind: "text", text: "Rice 2\nPalukul 2" }, db);
    const unknown = order.lines.find((line) => line.itemId === null);
    if (!unknown) throw new Error("expected an unmatched line");
    expect(unknown.flags).toContain("unclear");
    const edited = editLines(order.id, [{ op: "update", lineId: unknown.id, qtyMilli: 3000 }], db);
    expect(edited.lines.find((line) => line.id === unknown.id)?.flags).toContain("unclear");
  });

  it("marks a line added by hand against the usual list", async () => {
    const { buyerId, riceId, usualQtyMilli } = riceBuyer();
    const { order } = await createOrder({ kind: "text", text: "Sugar 2 kg", buyerId }, db);
    const edited = editLines(order.id, [{ op: "add", itemId: riceId, qtyMilli: usualQtyMilli + 1000 }], db);
    expect(lineFor(edited, riceId)).toMatchObject({
      usualQtyMilli,
      flags: expect.arrayContaining(["changed"]),
    });
  });
});

describe("editLines rate scope", () => {
  it("applies Everyone and Only this buyer even when the rate typed is the one shown", async () => {
    const lakshmi = buyerIdByIndex(db, 0);
    const sugarId = itemIdByName(db, "Sugar");
    const { order } = await createOrder({ kind: "text", text: "Sugar 5 kg", buyerId: lakshmi }, db);
    const sugar = lineFor(order, sugarId);
    const shown = sugar.ratePaise as number;

    // "Only this buyer" at the rate already shown stores it on the buyer's row.
    editLines(order.id, [{ op: "update", lineId: sugar.id, ratePaise: shown, rateScope: "buyer" }], db);
    expect(usualRow(db, lakshmi, sugarId)?.lastRatePaise).toBe(shown);

    // A buyer-only 4100, then "Everyone" at that same 4100: the shop rate moves and the buyer's own clears.
    editLines(order.id, [{ op: "update", lineId: sugar.id, ratePaise: 4100, rateScope: "buyer" }], db);
    const everyone = editLines(
      order.id,
      [{ op: "update", lineId: sugar.id, ratePaise: 4100, rateScope: "shop" }],
      db,
    );
    expect(itemRow(sugarId)?.ratePaise).toBe(4100);
    expect(usualRow(db, lakshmi, sugarId)?.lastRatePaise ?? null).toBeNull();
    expect(lineFor(everyone, sugarId).ratePaise).toBe(4100);
    expectConsistent(everyone);
  });
});

describe("applyRatesByVoice in another unit", () => {
  /** Rice in its default unit and in the other one of bag / kilo, both ways round. */
  function rice() {
    const riceId = itemIdByName(db, "Rice");
    const before = itemRow(riceId);
    if (!before) throw new Error("no rice");
    const own = before.defaultUnit === "bag" ? "bag" : "kilo";
    const other = before.defaultUnit === "bag" ? { word: "kilo", unit: "kg" } : { word: "bag", unit: "bag" };
    return { riceId, before, own, other };
  }

  it("does not move the unit or drop the rate when the shop already has a rate", async () => {
    const { riceId, before, other } = rice();
    expect(before.ratePaise).not.toBeNull();
    const result = await applyRatesByVoice({ transcript: `rice ${other.word} 1430` }, db);
    expect(result.changes).toEqual([
      expect.objectContaining({
        itemId: riceId,
        unit: other.unit,
        newRatePaise: 143000,
        applied: false,
        notAppliedReason: "other_unit",
        shopUnit: before.defaultUnit,
        shopRatePaise: before.ratePaise,
      }),
    ]);
    expect(itemRow(riceId)).toMatchObject({ defaultUnit: before.defaultUnit, ratePaise: before.ratePaise });
  });

  it("moves the default unit when the shop has no rate yet", async () => {
    const { riceId, other } = rice();
    db.update(items).set({ ratePaise: null, rateUpdatedAt: null }).where(eq(items.id, riceId)).run();
    const result = await applyRatesByVoice({ transcript: `rice ${other.word} 1430` }, db);
    expect(result.changes[0]).toMatchObject({ itemId: riceId, unit: other.unit, applied: true });
    expect(itemRow(riceId)).toMatchObject({ defaultUnit: other.unit, ratePaise: 143000 });
  });

  it("still applies a rate in the default unit", async () => {
    const { riceId, before, own } = rice();
    const result = await applyRatesByVoice({ transcript: `rice ${own} 1450` }, db);
    expect(result.changes[0]).toMatchObject({ itemId: riceId, unit: before.defaultUnit, applied: true });
    expect(itemRow(riceId)?.ratePaise).toBe(145000);
  });
});

describe("recordings of deleted orders", () => {
  let dir: string;
  let previous: string | undefined;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "kirana-audio-"));
    previous = process.env.DATA_DIR;
    process.env.DATA_DIR = dir;
    fs.mkdirSync(path.join(dir, "audio"), { recursive: true });
  });

  afterEach(() => {
    if (previous === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  async function orderWithAudio(file: string): Promise<void> {
    const { order } = await createOrder({ kind: "text", text: "Rice 2" }, db);
    db.update(orders).set({ audioPath: file }).where(eq(orders.id, order.id)).run();
  }

  it("restore demo deletes them, ignores missing files and never touches files outside DATA_DIR/audio", async () => {
    const kept = path.join(dir, "keep.ogg");
    const gone = path.join(dir, "audio", "a.ogg");
    fs.writeFileSync(kept, "x");
    fs.writeFileSync(gone, "x");
    await orderWithAudio(gone);
    await orderWithAudio(path.join(dir, "audio", "missing.ogg"));
    await orderWithAudio(kept);

    expect(() => restoreDemo(db)).not.toThrow();
    expect(fs.existsSync(gone)).toBe(false);
    expect(fs.existsSync(kept)).toBe(true);
  });

  it("onboarding deletes them", async () => {
    const gone = path.join(dir, "audio", "b.webm");
    fs.writeFileSync(gone, "x");
    await orderWithAudio(gone);
    completeOnboarding({ shopName: "Ravi Stores", language: "te", items: [] }, db);
    expect(fs.existsSync(gone)).toBe(false);
  });
});

describe("buyer suggestions", () => {
  it("carry how many of the order's items are on each usual list", async () => {
    const { buyerId, riceId } = riceBuyer();
    const { suggestions } = await createOrder({ kind: "text", text: "Rice 2\nSugar 1 kg" }, db);
    const usualIds = new Set(buyerContext(buyerId, db).usual.map((row) => row.itemId));
    const expected = [riceId, itemIdByName(db, "Sugar")].filter((id) => usualIds.has(id)).length;
    expect(suggestions.find((suggestion) => suggestion.id === buyerId)?.matchedCount).toBe(expected);
    expect(suggestions.every((suggestion) => typeof suggestion.matchedCount === "number")).toBe(true);
  });
});

describe("onboarding language", () => {
  it("names parsed items in the language picked, not the saved shop language", async () => {
    const toor = itemIdByName(db, "Toor Dal");
    const hindiName = itemRow(toor)?.nameHi;
    const parsed = await parseOnboardingItems({ transcript: "kandi pappu kilo 140" }, db, "hi");
    expect(parsed.items.find((item) => item.itemId === toor)?.name).toBe(hindiName);
  });

  it("takes an optional language in the route", async () => {
    const globalForDb = globalThis as typeof globalThis & { __kiranaDb?: Db };
    globalForDb.__kiranaDb = db;
    try {
      const toor = itemIdByName(db, "Toor Dal");
      const post = (body: unknown) =>
        onboardingItemsRoute(
          new Request("http://localhost/api/onboarding/items", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
        );
      const english = (await (
        await post({ transcript: "kandi pappu kilo 140", language: "en" })
      ).json()) as ApiResult<OnboardingItemsResult>;
      if (!english.ok) throw new Error(english.error.message);
      expect(english.data.items.find((item) => item.itemId === toor)?.name).toBe(itemRow(toor)?.nameEn);
      const bad = (await (
        await post({ transcript: "kandi pappu", language: "fr" })
      ).json()) as ApiResult<OnboardingItemsResult>;
      expect(bad.ok).toBe(false);
    } finally {
      delete globalForDb.__kiranaDb;
    }
  });
});
