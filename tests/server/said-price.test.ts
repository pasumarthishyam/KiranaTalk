import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { corrections, items } from "@/db/schema";
import type { OrderDTO } from "@/lib/api-types";
import { repeatLastOrder } from "@/server/buyers";
import { applyVoiceFix, createOrder, editLines, setOrderBuyer, setOrderStatus } from "@/server/orders";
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

/**
 * A price said inside the order wins over the rate list on this bill: created through the real
 * no-key path (rules provider, seed catalogue), then edited, flipped, given a buyer and sent.
 */

let db: Db;

beforeEach(() => {
  db = freshDb();
  useNoKeyProviders();
});

afterEach(() => setProvidersForTests(null));

const MAIDA_ORDER = "maida pindi 0.5 kg 80 rupees";

async function maidaOrder(): Promise<{ order: OrderDTO; lineId: number; maida: number }> {
  const { order } = await createOrder({ kind: "text", text: MAIDA_ORDER }, db);
  const maida = itemIdByName(db, "Maida");
  return { order, lineId: lineFor(order, maida).id, maida };
}

function shopRate(itemId: number): number | null {
  return db.select({ rate: items.ratePaise }).from(items).where(eq(items.id, itemId)).get()?.rate ?? null;
}

describe("a price said in the order", () => {
  it("makes ₹80 the amount for the half kilo said", async () => {
    const { order, maida } = await maidaOrder();
    expect(order.lines).toHaveLength(1);
    const line = lineFor(order, maida);
    expect(line.qtyMilli).toBe(500);
    expect(line.unit).toBe("kg");
    expect(line.amountPaise).toBe(8000);
    expect(line.ratePaise).toBe(16000);
    expect(line.saidPrice?.read).toBe("line");
    expect(order.totalPaise).toBe(8000);
    expectConsistentSaid(order);
  });

  it("reads a price said per packet as the rate", async () => {
    const { order } = await createOrder(
      { kind: "text", text: "Lalitha biyyam basta moodu packetlu, oka packet veyyi rupayalu" },
      db,
    );
    expect(order.lines).toHaveLength(1);
    const line = lineFor(order, itemIdByName(db, "Rice"));
    expect(line.qtyMilli).toBe(3000);
    expect(line.unit).toBe("packet");
    expect(line.ratePaise).toBe(100000);
    expect(line.amountPaise).toBe(300000);
    expect(order.totalPaise).toBe(300000);
    expect(order.canShare).toBe(true);
  });

  it("scales with a quantity change in the same unit", async () => {
    const { order, lineId, maida } = await maidaOrder();
    const edited = editLines(order.id, [{ op: "update", lineId, qtyMilli: 1000 }], db);
    const line = lineFor(edited, maida);
    expect(line.amountPaise).toBe(16000);
    expect(line.saidPrice?.paise).toBe(8000);
    expect(edited.totalPaise).toBe(16000);
  });

  it("is dropped by a unit change, and the rate list prices the line", async () => {
    const { order, lineId, maida } = await maidaOrder();
    const edited = editLines(order.id, [{ op: "update", lineId, unit: "g", qtyMilli: 500_000 }], db);
    const line = lineFor(edited, maida);
    expect(line.saidPrice).toBeNull();
    expect(line.flags).not.toContain("rate_check");
    // The rate list has maida per kilo only, so in grams the line needs a rate: no said ₹80 left.
    expect(line.ratePaise).toBeNull();
    expect(line.amountPaise).toBe(0);
    expect(line.flags).toContain("rate_missing");
    expect(edited.totalPaise).toBe(0);
    expectConsistentSaid(edited);
  });

  it("is dropped by a rate typed by hand", async () => {
    const { order, lineId, maida } = await maidaOrder();
    const edited = editLines(order.id, [{ op: "update", lineId, ratePaise: 5000, rateScope: "shop" }], db);
    const line = lineFor(edited, maida);
    expect(line.saidPrice).toBeNull();
    expect(line.ratePaise).toBe(5000);
    expect(line.amountPaise).toBe(2500);
    expect(line.flags).not.toContain("rate_check");
  });

  it("is dropped when the line becomes another item", async () => {
    const { order, lineId } = await maidaOrder();
    const sugar = itemIdByName(db, "Sugar");
    const edited = editLines(order.id, [{ op: "update", lineId, itemId: sugar }], db);
    const line = lineFor(edited, sugar);
    expect(line.saidPrice).toBeNull();
    expect(line.ratePaise).toBe(shopRate(sugar));
  });

  it("can be read per unit instead, and back", async () => {
    const { order, lineId, maida } = await maidaOrder();
    const perKg = editLines(order.id, [{ op: "update", lineId, saidRead: "unit" }], db);
    const unitLine = lineFor(perKg, maida);
    expect(unitLine.saidPrice?.read).toBe("unit");
    expect(unitLine.ratePaise).toBe(8000);
    expect(unitLine.amountPaise).toBe(4000);
    expect(perKg.totalPaise).toBe(4000);

    const back = editLines(order.id, [{ op: "update", lineId, saidRead: "line" }], db);
    const lineRead = lineFor(back, maida);
    expect(lineRead.saidPrice?.read).toBe("line");
    expect(lineRead.amountPaise).toBe(8000);
    expect(back.totalPaise).toBe(8000);
  });

  it("refuses a reading change on a line with no said price", async () => {
    const { order } = await createOrder({ kind: "text", text: "Sugar 5 kg" }, db);
    const lineId = order.lines[0]?.id ?? 0;
    expect(() => editLines(order.id, [{ op: "update", lineId, saidRead: "line" }], db)).toThrow(
      expect.objectContaining({ code: "INVALID_INPUT" }),
    );
  });

  it("survives a buyer picked before any correction", async () => {
    const { order, maida } = await maidaOrder();
    const picked = setOrderBuyer(order.id, { buyerId: buyerIdByIndex(db, 0) }, db);
    const line = lineFor(picked.order, maida);
    expect(line.saidPrice?.paise).toBe(8000);
    expect(line.amountPaise).toBe(8000);
  });

  it("survives a buyer picked after a correction", async () => {
    const { order, lineId, maida } = await maidaOrder();
    editLines(order.id, [{ op: "update", lineId, qtyMilli: 1000 }], db);
    const picked = setOrderBuyer(order.id, { buyerId: buyerIdByIndex(db, 0) }, db);
    const line = lineFor(picked.order, maida);
    expect(line.saidPrice?.paise).toBe(8000);
    expect(line.amountPaise).toBe(16000);
  });

  it("survives a voice fix to another line", async () => {
    const { order, maida } = await maidaOrder();
    const fixed = await applyVoiceFix(order.id, { transcript: "sugar 5 kg add cheyyi" }, db);
    expect(fixed.order.lines.length).toBe(2);
    const line = lineFor(fixed.order, maida);
    expect(line.saidPrice?.paise).toBe(8000);
    expect(line.amountPaise).toBe(8000);
  });

  it("changes quantity and reading in one edit", async () => {
    const { order, lineId, maida } = await maidaOrder();
    const edited = editLines(order.id, [{ op: "update", lineId, qtyMilli: 1000, saidRead: "unit" }], db);
    const line = lineFor(edited, maida);
    expect(line.saidPrice?.read).toBe("unit");
    expect(line.ratePaise).toBe(8000);
    expect(line.amountPaise).toBe(8000);
    expect(rateCorrections(order.id)).toEqual([{ oldValue: "16000", newValue: "8000" }]);
  });

  it("records a rate correction only when the reading changes", async () => {
    const { order, lineId } = await maidaOrder();
    editLines(order.id, [{ op: "update", lineId, qtyMilli: 1000, saidRead: "line" }], db);
    expect(rateCorrections(order.id)).toEqual([]);
    editLines(order.id, [{ op: "update", lineId, saidRead: "unit" }], db);
    expect(rateCorrections(order.id)).toEqual([{ oldValue: "16000", newValue: "8000" }]);
  });

  it.each([
    ["a unit change", { unit: "g" as const }],
    ["a typed rate", { ratePaise: 5000 }],
    ["another item", { itemId: 0 }],
  ])("refuses a reading change together with %s", async (_name, change) => {
    const { order, lineId } = await maidaOrder();
    const itemId = "itemId" in change ? { itemId: itemIdByName(db, "Sugar") } : {};
    expect(() =>
      editLines(order.id, [{ op: "update", lineId, saidRead: "unit", ...change, ...itemId }], db),
    ).toThrow(expect.objectContaining({ code: "INVALID_INPUT", message: expect.stringMatching(/not both/) }));
  });

  it("records the rate change when a blank rate replaces a said price", async () => {
    const { order, lineId, maida } = await maidaOrder();
    const edited = editLines(order.id, [{ op: "update", lineId, ratePaise: null }], db);
    const line = lineFor(edited, maida);
    expect(line.saidPrice).toBeNull();
    expect(line.ratePaise).toBe(4200);
    expect(rateCorrections(order.id)).toEqual([{ oldValue: "16000", newValue: null }]);
    expect(shopRate(maida)).toBe(4200);
  });

  it("marks a price said per a unit the line is not in, and applies it once read for the line", async () => {
    const { order } = await createOrder({ kind: "text", text: "rice 2 kg, packet ki 1000" }, db);
    const rice = itemIdByName(db, "Rice");
    const line = lineFor(order, rice);
    expect(line.ratePaise).toBeNull();
    expect(line.flags).toEqual(expect.arrayContaining(["rate_missing", "rate_check"]));
    expect(line.saidPrice).toMatchObject({ paise: 100000, unit: "packet", read: "unit" });
    expect(order.canShare).toBe(false);

    const flipped = editLines(order.id, [{ op: "update", lineId: line.id, saidRead: "line" }], db);
    const read = lineFor(flipped, rice);
    expect(read.amountPaise).toBe(100000);
    expect(read.ratePaise).toBe(50000);
    expect(read.flags).not.toContain("rate_missing");
    expect(read.flags).not.toContain("rate_check");
    expect(flipped.canShare).toBe(true);
  });

  it("goes with its line when the line is removed", async () => {
    const { order, lineId } = await maidaOrder();
    const edited = editLines(order.id, [{ op: "remove", lineId }], db);
    expect(edited.lines).toEqual([]);
    expect(edited.totalPaise).toBe(0);
  });

  it("stays, in its own unit, when an unknown line gets its item", async () => {
    const { order } = await createOrder({ kind: "text", text: "xyzzy 3 packets, oka packet 50 rupees" }, db);
    const unknown = order.lines.find((line) => line.itemId === null);
    expect(unknown?.saidPrice).toMatchObject({ paise: 5000 });
    expect(unknown?.unit).toBe("packet");
    const sugar = itemIdByName(db, "Sugar");
    const picked = editLines(order.id, [{ op: "update", lineId: unknown?.id ?? 0, itemId: sugar }], db);
    const line = lineFor(picked, sugar);
    expect(line.unit).toBe("packet");
    expect(line.saidPrice?.paise).toBe(5000);
    expect(line.ratePaise).toBe(5000);
    expect(line.amountPaise).toBe(15000);
  });

  it("is not carried into a repeat of the bill", async () => {
    const lakshmi = buyerIdByIndex(db, 0);
    const { order } = await maidaOrder();
    setOrderBuyer(order.id, { buyerId: lakshmi }, db);
    setOrderStatus(order.id, "sent", db);
    const repeat = repeatLastOrder(lakshmi, db);
    expect(repeat.lines.length).toBeGreaterThan(0);
    expect(repeat.lines.every((line) => line.saidPrice === null)).toBe(true);
  });
});

describe("sending a bill with a said price", () => {
  it("teaches the buyer the said rate when it looked right, never the shop", async () => {
    const lakshmi = buyerIdByIndex(db, 0);
    const maida = itemIdByName(db, "Maida");
    // ₹90 for 2 kg is ₹45 a kilo, near the shop's ₹42: no check mark.
    const { order } = await createOrder(
      { kind: "text", text: "maida pindi 2 kg 90 rupees", buyerId: lakshmi },
      db,
    );
    expect(lineFor(order, maida).flags).not.toContain("rate_check");
    setOrderStatus(order.id, "sent", db);
    expect(usualRow(db, lakshmi, maida)?.lastRatePaise).toBe(4500);
    expect(shopRate(maida)).toBe(4200);
  });

  it("does not teach a doubtful said price, so her next plain order is at the usual rate", async () => {
    const lakshmi = buyerIdByIndex(db, 0);
    const maida = itemIdByName(db, "Maida");
    // ₹80 for ½ kg is ₹160 a kilo, far from ₹42: marked for a check.
    const { order } = await createOrder({ kind: "text", text: MAIDA_ORDER, buyerId: lakshmi }, db);
    expect(lineFor(order, maida).flags).toContain("rate_check");
    setOrderStatus(order.id, "sent", db);
    const row = usualRow(db, lakshmi, maida);
    expect(row?.usualQtyMilli).toBe(500);
    expect(row?.lastRatePaise).toBeNull();
    expect(shopRate(maida)).toBe(4200);

    const next = await createOrder({ kind: "text", text: "maida 2 kg", buyerId: lakshmi }, db);
    expect(lineFor(next.order, maida)).toMatchObject({ ratePaise: 4200, amountPaise: 8400 });
  });
});

function rateCorrections(orderId: number) {
  return db
    .select({ oldValue: corrections.oldValue, newValue: corrections.newValue })
    .from(corrections)
    .where(and(eq(corrections.orderId, orderId), eq(corrections.field, "rate")))
    .all();
}

/** Totals add up; a said-price line's amount is the said number, not qty × rate rounded. */
function expectConsistentSaid(order: OrderDTO): void {
  const plain = { ...order, lines: order.lines.filter((line) => line.saidPrice === null) };
  expectConsistent({ ...plain, totalPaise: plain.lines.reduce((sum, line) => sum + line.amountPaise, 0) });
  expect(order.totalPaise).toBe(order.lines.reduce((sum, line) => sum + line.amountPaise, 0));
}
