import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { corrections, items, orders } from "@/db/schema";
import { createOrder, editLines, setOrderBuyer, setOrderStatus } from "@/server/orders";
import { setProvidersForTests } from "@/server/providers";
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

function correctionRows(orderId: number) {
  return db.select().from(corrections).where(eq(corrections.orderId, orderId)).all();
}

async function lakshmiOrder() {
  const lakshmi = buyerIdByIndex(db, 0);
  const created = await createOrder({ kind: "text", text: "Rice 2\nSugar 5 kg", buyerId: lakshmi }, db);
  return { lakshmi, order: created.order };
}

describe("editLines", () => {
  it("edits a quantity and writes a correction", async () => {
    const { order } = await lakshmiOrder();
    const rice = lineFor(order, itemIdByName(db, "Rice"));
    const edited = editLines(order.id, [{ op: "update", lineId: rice.id, qtyMilli: 3000 }], db);
    expect(lineFor(edited, rice.itemId as number).qtyMilli).toBe(3000);
    expectConsistent(edited);
    const rows = correctionRows(order.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ field: "qty", oldValue: "2000", newValue: "3000", orderLineId: rice.id });
  });

  it("saves a buyer-only rate on buyer_items and an everyone rate on the item", async () => {
    const { lakshmi, order } = await lakshmiOrder();
    const sugarId = itemIdByName(db, "Sugar");
    const sugar = lineFor(order, sugarId);
    const shopRateBefore = db.select().from(items).where(eq(items.id, sugarId)).get()?.ratePaise;

    const buyerOnly = editLines(
      order.id,
      [{ op: "update", lineId: sugar.id, ratePaise: 4100, rateScope: "buyer" }],
      db,
    );
    expect(lineFor(buyerOnly, sugarId).ratePaise).toBe(4100);
    expect(usualRow(db, lakshmi, sugarId)?.lastRatePaise).toBe(4100);
    expect(db.select().from(items).where(eq(items.id, sugarId)).get()?.ratePaise).toBe(shopRateBefore);
    expectConsistent(buyerOnly);

    const everyone = editLines(
      order.id,
      [{ op: "update", lineId: sugar.id, ratePaise: 4300, rateScope: "shop" }],
      db,
    );
    expect(lineFor(everyone, sugarId).ratePaise).toBe(4300);
    const item = db.select().from(items).where(eq(items.id, sugarId)).get();
    expect(item?.ratePaise).toBe(4300);
    expect(item?.rateUpdatedAt).not.toBeNull();
    expect(usualRow(db, lakshmi, sugarId)?.lastRatePaise ?? null).toBeNull();
    expectConsistent(everyone);

    expect(correctionRows(order.id).filter((row) => row.field === "rate")).toHaveLength(2);
  });

  it("keeps a rate typed with a new unit, even the old number, through later edits", async () => {
    const created = await createOrder({ kind: "text", text: "Sugar 5 kg" }, db);
    const sugarId = itemIdByName(db, "Sugar");
    const sugar = lineFor(created.order, sugarId);
    if (sugar.ratePaise === null) throw new Error("seeded Sugar has no rate");

    const perBag = editLines(
      created.order.id,
      [{ op: "update", lineId: sugar.id, unit: "bag", ratePaise: sugar.ratePaise, rateScope: "shop" }],
      db,
    );
    expect(lineFor(perBag, sugarId)).toMatchObject({ unit: "bag", ratePaise: sugar.ratePaise });
    expect(correctionRows(created.order.id).map((row) => row.field)).toContain("rate");
    // The shop rate stays per kg: a per-bag rate never replaces it.
    expect(db.select().from(items).where(eq(items.id, sugarId)).get()?.defaultUnit).toBe("kg");

    const later = editLines(created.order.id, [{ op: "update", lineId: sugar.id, qtyMilli: 2000 }], db);
    expect(lineFor(later, sugarId)).toMatchObject({
      unit: "bag",
      qtyMilli: 2000,
      ratePaise: sugar.ratePaise,
    });
    expectConsistent(later);
  });

  it("adds and removes lines, marking a removed item not available", async () => {
    const { order } = await lakshmiOrder();
    const ghee = itemIdByName(db, "Ghee");
    const added = editLines(order.id, [{ op: "add", itemId: ghee, qtyMilli: 2000 }], db);
    const gheeLine = lineFor(added, ghee);
    expect(gheeLine.qtyMilli).toBe(2000);
    expect(gheeLine.unit).toBe("kg");
    expect(gheeLine.ratePaise).not.toBeNull();
    expect(added.lines).toHaveLength(order.lines.length + 1);
    expectConsistent(added);

    const removed = editLines(order.id, [{ op: "remove", lineId: gheeLine.id, notAvailable: true }], db);
    expect(removed.lines).toHaveLength(order.lines.length);
    expect(removed.notAvailable).toEqual([gheeLine.name]);
    expectConsistent(removed);

    const fields = correctionRows(order.id).map((row) => row.field);
    expect(fields).toEqual(["added", "removed"]);
  });

  it("changing a line's item clears unclear and teaches the alias on send", async () => {
    const created = await createOrder({ kind: "text", text: "Rice 2\nzzkrpt 3 kg" }, db);
    const odd = created.order.lines.find((line) => line.itemId === null || line.flags.includes("unclear"));
    expect(odd).toBeDefined();
    const ghee = itemIdByName(db, "Ghee");
    const fixed = editLines(
      created.order.id,
      [{ op: "update", lineId: odd?.id as number, itemId: ghee }],
      db,
    );
    const line = lineFor(fixed, ghee);
    expect(line.flags).not.toContain("unclear");
    expect(correctionRows(created.order.id).map((row) => row.field)).toContain("item");
    expectConsistent(fixed);

    setOrderStatus(created.order.id, "sent", db);
    const aliases = db.select().from(items).where(eq(items.id, ghee)).get()?.aliases ?? [];
    expect(aliases).toContain(line.heardText.trim().toLowerCase());
  });

  it("blocks sending while a rate is blank, with RATE_MISSING", async () => {
    const created = await createOrder({ kind: "text", text: "Sugar 5 kg" }, db);
    const sugar = lineFor(created.order, itemIdByName(db, "Sugar"));
    const blank = editLines(
      created.order.id,
      [{ op: "update", lineId: sugar.id, ratePaise: null, rateScope: "shop" }],
      db,
    );
    expect(blank.canShare).toBe(false);
    expect(lineFor(blank, sugar.itemId as number).flags).toContain("rate_missing");
    expectConsistent(blank);
    expect(() => setOrderStatus(created.order.id, "sent", db)).toThrow(
      expect.objectContaining({ code: "RATE_MISSING" }),
    );
    expect(db.select().from(orders).where(eq(orders.id, created.order.id)).get()?.status).toBe("draft");
  });

  it("keeps edited lines when a buyer is picked after a correction", async () => {
    const created = await createOrder({ kind: "text", text: "Rice 2\nOil" }, db);
    const rice = lineFor(created.order, itemIdByName(db, "Rice"));
    editLines(created.order.id, [{ op: "update", lineId: rice.id, qtyMilli: 4000 }], db);
    const picked = setOrderBuyer(created.order.id, { buyerId: buyerIdByIndex(db, 0) }, db);
    expect(lineFor(picked.order, rice.itemId as number).qtyMilli).toBe(4000);
    expect(lineFor(picked.order, rice.itemId as number).ratePaise).toBe(143000);
    expectConsistent(picked.order);
  });

  it("refuses edits on a sent order", async () => {
    const created = await createOrder({ kind: "text", text: "Sugar 5 kg" }, db);
    setOrderStatus(created.order.id, "sent", db);
    const line = created.order.lines[0];
    expect(() =>
      editLines(created.order.id, [{ op: "update", lineId: line?.id as number, qtyMilli: 1000 }], db),
    ).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }));
  });
});
