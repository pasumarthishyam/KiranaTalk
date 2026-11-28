import { count, eq, isNotNull } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { buyers, items, orders } from "@/db/schema";
import { seedRateUpdatedAt } from "@/db/seed-data";
import { listItems } from "@/server/catalogue";
import { completeOnboarding, parseOnboardingItems, restoreDemo } from "@/server/onboarding";
import { createOrder, editLines, setOrderStatus } from "@/server/orders";
import { setProvidersForTests } from "@/server/providers";
import { listSamples } from "@/server/samples";
import { getShop } from "@/server/shop";
import { getStats } from "@/server/stats";
import { istDayKey } from "@/server/time";
import { freshDb, itemIdByName, lineFor, useNoKeyProviders } from "./helpers";

let db: Db;

beforeEach(() => {
  db = freshDb();
  useNoKeyProviders();
});

afterEach(() => setProvidersForTests(null));

const total = (table: typeof orders | typeof buyers | typeof items) =>
  db.select({ n: count() }).from(table).get()?.n ?? 0;

describe("onboarding", () => {
  it("parses spoken items without saving anything", async () => {
    const before = listItems(undefined, db);
    const parsed = await parseOnboardingItems({ transcript: "kandi pappu kilo 140, ghee 600" }, db);
    expect(parsed.items.length).toBeGreaterThanOrEqual(1);
    expect(parsed.items.some((item) => item.itemId === itemIdByName(db, "Toor Dal"))).toBe(true);
    expect(listItems(undefined, db)).toEqual(before);
  });

  it("replaces the demo shop, then restore brings the demo back", async () => {
    await createOrder({ kind: "text", text: "Rice 2" }, db);
    const toor = itemIdByName(db, "Toor Dal");
    const shop = completeOnboarding(
      {
        shopName: "Ravi Stores",
        language: "hi",
        phone: "98480 00000",
        items: [
          { itemId: toor, name: "Toor Dal", unit: "kg", ratePaise: 14000 },
          { itemId: null, name: "Palukul", unit: "packet", ratePaise: 2000 },
        ],
      },
      db,
    );
    expect(shop).toMatchObject({ name: "Ravi Stores", language: "hi", phone: "98480 00000", isDemo: false });
    expect(total(orders)).toBe(0);
    expect(total(buyers)).toBe(0);
    const priced = db.select().from(items).where(isNotNull(items.ratePaise)).all();
    expect(priced.map((item) => item.nameEn).sort()).toEqual(["Palukul", "Toor Dal"]);
    expect(priced.find((item) => item.id === toor)?.ratePaise).toBe(14000);
    expect(total(items)).toBe(121);

    // Bill numbers start again for the new shop.
    const first = await createOrder({ kind: "text", text: "Toor dal 2 kg" }, db);
    expect(first.order.billNo).toBe("KT-0001");

    const demo = restoreDemo(db);
    expect(demo.isDemo).toBe(true);
    expect(getShop(db).language).toBe("te");
    expect(total(buyers)).toBe(3);
    expect(total(items)).toBe(120);
    expect(total(orders)).toBe(0);
    expect(db.select().from(items).where(eq(items.id, 1)).get()?.nameEn).toBe("Rice");
  });
});

describe("demo seed", () => {
  it("dates a rate back only where rateAgeDays says so", () => {
    const now = Date.UTC(2026, 10, 28);
    const day = 24 * 60 * 60 * 1000;
    expect(seedRateUpdatedAt({ rateRupees: 190, rateAgeDays: 5 }, now)).toBe(now - 5 * day);
    expect(seedRateUpdatedAt({ rateRupees: 190 }, now)).toBe(now);
    expect(seedRateUpdatedAt({ rateRupees: null, rateAgeDays: 5 }, now)).toBeNull();
  });

  it("flags groundnut oil as an old rate, and only it, without blocking Share", async () => {
    const created = await createOrder({ kind: "text", text: "Groundnut oil 2 l\nSugar 5 kg" }, db);
    expect(lineFor(created.order, itemIdByName(db, "Groundnut Oil")).flags).toContain("rate_old");
    expect(lineFor(created.order, itemIdByName(db, "Sugar")).flags).not.toContain("rate_old");
    expect(created.order.canShare).toBe(true);
    expect(
      listItems(undefined, db)
        .filter((item) => item.rateOld)
        .map((item) => item.nameEn),
    ).toEqual(["Groundnut Oil"]);
  });
});

describe("samples", () => {
  it("lists the four samples with titles in the shop language", () => {
    const samples = listSamples(db);
    expect(samples).toHaveLength(4);
    expect(samples[0]?.title).toBe("కర్రీ పాయింట్ వాయిస్ నోట్");
    for (const sample of samples) {
      if (sample.audioUrl !== null) expect(sample.audioUrl).toBe(`/api/samples/${sample.id}/audio`);
    }
  });
});

describe("getStats", () => {
  it("counts orders, processing time and unedited lines on sent orders", async () => {
    const empty = getStats(db);
    expect(empty).toMatchObject({
      ordersTotal: 0,
      ordersSent: 0,
      medianProcessingMs: null,
      linesUneditedShare: null,
    });
    expect(empty.days).toHaveLength(14);

    const a = await createOrder({ kind: "text", text: "Rice 2\nSugar 5 kg" }, db);
    const b = await createOrder({ kind: "text", text: "Ghee 1 kg\nSugar 2 kg" }, db);
    const sugar = lineFor(a.order, itemIdByName(db, "Sugar"));
    editLines(a.order.id, [{ op: "update", lineId: sugar.id, qtyMilli: 6000 }], db);
    setOrderStatus(a.order.id, "sent", db);
    setOrderStatus(b.order.id, "sent", db);

    const lines = a.order.lines.length + b.order.lines.length;
    const stats = getStats(db);
    expect(stats.ordersTotal).toBe(2);
    expect(stats.ordersSent).toBe(2);
    expect(stats.medianProcessingMs).not.toBeNull();
    expect(stats.linesUneditedShare).toBeCloseTo((lines - 1) / lines, 10);
    const today = stats.days.at(-1);
    expect(today?.day).toBe(istDayKey(Date.now()));
    expect(today).toMatchObject({ orders: 2, lines, linesUnedited: lines - 1 });
  });
});
