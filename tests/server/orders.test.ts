import { count, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { orders } from "@/db/schema";
import { getBuyer, repeatLastOrder } from "@/server/buyers";
import { setShopRate } from "@/server/catalogue";
import { createOrder, getOrder, listOrders, setOrderBuyer, setOrderStatus } from "@/server/orders";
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

describe("createOrder", () => {
  it("turns a typed list into a priced draft with sequential bill numbers", async () => {
    const first = await createOrder({ kind: "text", text: "Rice 2\nBatani 6\nChinthapandu 1 1/2" }, db);
    expect(first.order.billNo).toBe("KT-0001");
    expect(first.order.status).toBe("draft");
    expect(first.order.source).toBe("text");
    expect(first.order.speechProvider).toBe("none");
    expect(first.order.understandingProvider).toBe("rules");
    expect(first.order.lines.length).toBeGreaterThanOrEqual(3);
    expect(lineFor(first.order, itemIdByName(db, "Dried Peas")).qtyMilli).toBe(6000);
    expect(lineFor(first.order, itemIdByName(db, "Tamarind")).qtyMilli).toBe(1500);
    expect(first.order.totalPaise).toBeGreaterThan(0);
    expectConsistent(first.order);

    const second = await createOrder({ kind: "text", text: "Sugar 5 kg" }, db);
    expect(second.order.billNo).toBe("KT-0002");
    expectConsistent(second.order);

    const stored = db.select().from(orders).where(eq(orders.id, first.order.id)).get();
    expect(stored?.extract?.lines.length).toBeGreaterThan(0);
    expect(stored?.transcript).toBe("Rice 2\nBatani 6\nChinthapandu 1 1/2");
  });

  it("answers NOTHING_HEARD for an empty transcript and saves nothing", async () => {
    await expect(
      createOrder({ kind: "transcript", transcript: "   ", source: "mic" }, db),
    ).rejects.toMatchObject({
      code: "NOTHING_HEARD",
    });
    expect(db.select({ n: count() }).from(orders).get()?.n).toBe(0);
  });

  it("puts a sample order's buyer first in the suggestions", async () => {
    const caterer = buyerIdByIndex(db, 2);
    const result = await createOrder({ kind: "sample", sampleId: "caterer-call" }, db);
    expect(result.order.source).toBe("sample");
    expect(result.order.speechProvider).toBe("fixture");
    expect(result.order.buyer).toBeNull();
    expect(result.suggestions[0]?.id).toBe(caterer);
    expect(result.suggestions.length).toBeLessThanOrEqual(6);
    expectConsistent(result.order);

    // Reading it back keeps the same suggestion order.
    expect(getOrder(result.order.id, db).suggestions[0]?.id).toBe(caterer);
  });

  it("lists today's orders newest first", async () => {
    const a = await createOrder({ kind: "text", text: "Sugar 5 kg" }, db);
    const b = await createOrder({ kind: "text", text: "Rice 1" }, db);
    const today = listOrders({ scope: "today" }, db);
    expect(today.map((row) => row.id)).toEqual([b.order.id, a.order.id]);
    expect(today[0]?.itemCount).toBeGreaterThan(0);
    expect(listOrders({ scope: "today" }, db, Date.now() + 2 * 24 * 60 * 60 * 1000)).toEqual([]);
  });
});

describe("setOrderBuyer", () => {
  it("rebuilds the lines from the extract against the buyer's usual list", async () => {
    const lakshmi = buyerIdByIndex(db, 0);
    const rice = itemIdByName(db, "Rice");
    const oil = itemIdByName(db, "Sunflower Oil");
    const created = await createOrder({ kind: "text", text: "Rice 2\nOil" }, db);
    expectConsistent(created.order);

    const picked = setOrderBuyer(created.order.id, { buyerId: lakshmi }, db);
    expect(picked.order.buyer?.id).toBe(lakshmi);
    const riceLine = lineFor(picked.order, rice);
    expect(riceLine.qtyMilli).toBe(2000);
    expect(riceLine.unit).toBe("bag");
    expect(riceLine.ratePaise).toBe(143000); // Lakshmi's own rice rate beats the shop rate.
    const oilLine = lineFor(picked.order, oil);
    expect(oilLine.qtyMilli).toBe(10000); // "Oil" with no quantity takes her usual 10 packets.
    expect(oilLine.unit).toBe("packet");
    expect(oilLine.flags).toContain("qty_assumed");
    expectConsistent(picked.order);
  });

  it("creates a new buyer by name and can clear the buyer again", async () => {
    const created = await createOrder({ kind: "text", text: "Rice 2" }, db);
    const named = setOrderBuyer(created.order.id, { newBuyerName: "Ravi Hotel" }, db);
    expect(named.order.buyer?.name).toBe("Ravi Hotel");
    const cleared = setOrderBuyer(created.order.id, { buyerId: null }, db);
    expect(cleared.order.buyer).toBeNull();
    expectConsistent(cleared.order);
  });
});

describe("setOrderStatus and repeat", () => {
  it("sends an order, teaches the usual list and stamps sent_at; then repeats it", async () => {
    const lakshmi = buyerIdByIndex(db, 0);
    const rice = itemIdByName(db, "Rice");
    const before = usualRow(db, lakshmi, rice);
    const created = await createOrder({ kind: "text", text: "Rice 3", buyerId: lakshmi }, db);
    expect(created.order.buyer?.id).toBe(lakshmi);

    const sent = setOrderStatus(created.order.id, "sent", db);
    expect(sent.status).toBe("sent");
    expect(sent.sentAt).not.toBeNull();
    const after = usualRow(db, lakshmi, rice);
    expect(after?.timesOrdered).toBe((before?.timesOrdered ?? 0) + 1);

    expect(setOrderStatus(created.order.id, "confirmed", db).status).toBe("confirmed");
    expect(() => setOrderStatus(created.order.id, "draft", db)).toThrow();

    const repeat = repeatLastOrder(lakshmi, db);
    expect(repeat.billNo).toBe("KT-0002");
    expect(repeat.buyer?.id).toBe(lakshmi);
    expect(lineFor(repeat, rice).qtyMilli).toBe(3000);
    expectConsistent(repeat);

    const buyer = getBuyer(lakshmi, db);
    expect(buyer.orders.map((row) => row.id)).toEqual([repeat.id, created.order.id]);
    expect(buyer.usual.length).toBeGreaterThan(10);
  });
});

describe("learning rates on send", () => {
  it("keeps a buyer on the shop rate when they were charged it, so later rate changes reach them", async () => {
    const lakshmi = buyerIdByIndex(db, 0);
    const sugar = itemIdByName(db, "Sugar");
    const first = await createOrder({ kind: "text", text: "Sugar 5 kg", buyerId: lakshmi }, db);
    const charged = lineFor(first.order, sugar).ratePaise;
    setOrderStatus(first.order.id, "sent", db);
    expect(usualRow(db, lakshmi, sugar)?.lastRatePaise ?? null).toBeNull();

    setShopRate(sugar, (charged ?? 0) + 500, db);
    const second = await createOrder({ kind: "text", text: "Sugar 5 kg", buyerId: lakshmi }, db);
    expect(lineFor(second.order, sugar).ratePaise).toBe((charged ?? 0) + 500);

    // Her own rice rate is remembered as her own.
    const rice = itemIdByName(db, "Rice");
    const third = await createOrder({ kind: "text", text: "Rice 2", buyerId: lakshmi }, db);
    setOrderStatus(third.order.id, "sent", db);
    expect(usualRow(db, lakshmi, rice)?.lastRatePaise).toBe(143000);
  });
});
