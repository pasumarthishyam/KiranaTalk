import fs from "node:fs";
import path from "node:path";
import { count, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { items, orders, shops } from "@/db/schema";
import type { OrderWithSuggestions } from "@/lib/api-client";
import type { OrderDTO } from "@/lib/api-types";
import type { ApiResult } from "@/lib/errors";
import { AppError } from "@/lib/errors";
import { saveNewDraft } from "@/server/drafts";
import { fail } from "@/server/http";
import { createOrder, editLines, listOrders, setOrderBuyer, setOrderStatus } from "@/server/orders";
import { setProvidersForTests } from "@/server/providers";
import { getStats } from "@/server/stats";
import { POST as postBuyer } from "@/app/api/buyers/route";
import { POST as postOnboardingItems } from "@/app/api/onboarding/items/route";
import { POST as postFix } from "@/app/api/orders/[id]/fix/route";
import { POST as postOrder } from "@/app/api/orders/route";
import { POST as postRates } from "@/app/api/rates/voice/route";
import { GET as sampleAudio } from "@/app/api/samples/[id]/audio/route";
import {
  buyerIdByIndex,
  expectConsistent,
  fakeSpeech,
  freshDb,
  itemIdByName,
  lineFor,
  useNoKeyProviders,
  usualRow,
} from "./helpers";

/** Review checks: rate scopes across units, bill numbers, status, uploads, IST days, route hygiene. */

const globalForDb = globalThis as typeof globalThis & { __kiranaDb?: Db };
let db: Db;

beforeEach(() => {
  db = freshDb();
  globalForDb.__kiranaDb = db;
  useNoKeyProviders();
});

afterEach(() => {
  setProvidersForTests(null);
  delete globalForDb.__kiranaDb;
  vi.restoreAllMocks();
});

const params = (id: string) => ({ params: Promise.resolve({ id }) });

async function read<T>(response: Response): Promise<ApiResult<T>> {
  return (await response.json()) as ApiResult<T>;
}

function itemRow(itemId: number) {
  const row = db.select().from(items).where(eq(items.id, itemId)).get();
  if (!row) throw new Error(`no item ${itemId}`);
  return row;
}

function audioForm(): FormData {
  const form = new FormData();
  form.append("audio", new File([new Uint8Array([1, 2, 3])], "note.ogg", { type: "audio/ogg" }));
  return form;
}

/** A Sugar line in bags on a draft, while the shop rate for Sugar is per kg. */
async function bagLine(buyerId: number | null = null) {
  const sugarId = itemIdByName(db, "Sugar");
  const created = await createOrder({ kind: "text", text: "Rice 2", buyerId }, db);
  const added = editLines(
    created.order.id,
    [{ op: "add", itemId: sugarId, qtyMilli: 1000, unit: "bag" }],
    db,
  );
  const line = added.lines.find((candidate) => candidate.itemId === sugarId && candidate.unit === "bag");
  if (!line) throw new Error("no bag line");
  return { sugarId, orderId: created.order.id, line };
}

describe("an Everyone rate set in a unit other than the item's", () => {
  it("keeps the per-kg shop rate and keeps the typed rate on this bill only", async () => {
    const { sugarId, orderId, line } = await bagLine();
    const before = itemRow(sugarId);
    expect(before.defaultUnit).not.toBe("bag");
    expect(before.ratePaise).not.toBeNull();
    expect(line.flags).toContain("rate_missing");

    const edited = editLines(
      orderId,
      [{ op: "update", lineId: line.id, ratePaise: 200000, rateScope: "shop" }],
      db,
    );
    const after = itemRow(sugarId);
    expect(after.defaultUnit).toBe(before.defaultUnit);
    expect(after.ratePaise).toBe(before.ratePaise);
    const bag = edited.lines.find((candidate) => candidate.id === line.id) as OrderDTO["lines"][number];
    expect(bag.ratePaise).toBe(200000);
    expect(bag.flags).not.toContain("rate_missing");
    expect(edited.canShare).toBe(true);
    expectConsistent(edited);

    // Later edits and picking a buyer re-price the bill; the typed rate must survive both.
    const requantified = editLines(orderId, [{ op: "update", lineId: line.id, qtyMilli: 2000 }], db);
    expect(requantified.lines.find((candidate) => candidate.id === line.id)?.amountPaise).toBe(400000);
    expectConsistent(requantified);
    const picked = setOrderBuyer(orderId, { buyerId: buyerIdByIndex(db, 1) }, db);
    expect(picked.order.lines.find((candidate) => candidate.id === line.id)?.ratePaise).toBe(200000);
    expectConsistent(picked.order);
    expect(setOrderStatus(orderId, "sent", db).status).toBe("sent");
  });

  it("does not clear the buyer's own per-kg rate", async () => {
    const lakshmi = buyerIdByIndex(db, 0);
    const created = await createOrder({ kind: "text", text: "Sugar 5 kg", buyerId: lakshmi }, db);
    const sugarId = itemIdByName(db, "Sugar");
    const kg = lineFor(created.order, sugarId);
    editLines(created.order.id, [{ op: "update", lineId: kg.id, ratePaise: 4100, rateScope: "buyer" }], db);
    const added = editLines(
      created.order.id,
      [{ op: "add", itemId: sugarId, qtyMilli: 1000, unit: "bag" }],
      db,
    );
    const bag = added.lines.find((candidate) => candidate.unit === "bag");
    editLines(
      created.order.id,
      [{ op: "update", lineId: bag?.id as number, ratePaise: 200000, rateScope: "shop" }],
      db,
    );
    expect(usualRow(db, lakshmi, sugarId)).toMatchObject({ unit: kg.unit, lastRatePaise: 4100 });
  });

  it("moves the default unit when the shop has no rate yet, so nothing is lost", async () => {
    const sugarId = itemIdByName(db, "Sugar");
    db.update(items).set({ ratePaise: null, rateUpdatedAt: null }).where(eq(items.id, sugarId)).run();
    const { orderId, line } = await bagLine();
    const edited = editLines(
      orderId,
      [{ op: "update", lineId: line.id, ratePaise: 200000, rateScope: "shop" }],
      db,
    );
    expect(itemRow(sugarId)).toMatchObject({ defaultUnit: "bag", ratePaise: 200000 });
    expectConsistent(edited);
  });
});

describe("bill numbers", () => {
  it("are sequential and a failed create leaves no gap and no duplicate", async () => {
    const first = await createOrder({ kind: "text", text: "Rice 2" }, db);
    expect(first.order.billNo).toBe("KT-0001");
    expect(() =>
      saveNewDraft(
        {
          buyerId: null,
          source: "text",
          audioPath: null,
          transcript: "x",
          extract: null,
          lines: [
            {
              itemId: 999_999,
              heardText: "x",
              qtyMilli: 1000,
              unit: "kg",
              ratePaise: 100,
              amountPaise: 100,
              confidence: 1,
              flags: [],
              usualQtyMilli: null,
              position: 0,
            },
          ],
          speechProvider: "none",
          understandingProvider: "rules",
          processingMs: 1,
        },
        db,
      ),
    ).toThrow();
    expect(db.select({ n: count() }).from(orders).get()?.n).toBe(1);
    expect(db.select().from(shops).get()?.lastBillSeq).toBe(1);
    const second = await createOrder({ kind: "text", text: "Oil" }, db);
    expect(second.order.billNo).toBe("KT-0002");
  });
});

describe("status", () => {
  it("only moves forward", async () => {
    const created = await createOrder({ kind: "text", text: "Sugar 5 kg" }, db);
    const id = created.order.id;
    expect(() => setOrderStatus(id, "confirmed", db)).toThrow(
      expect.objectContaining({ code: "INVALID_INPUT" }),
    );
    setOrderStatus(id, "sent", db);
    expect(() => setOrderStatus(id, "draft", db)).toThrow(expect.objectContaining({ code: "INVALID_INPUT" }));
    setOrderStatus(id, "packed", db);
    expect(() => setOrderStatus(id, "confirmed", db)).toThrow(
      expect.objectContaining({ code: "INVALID_INPUT" }),
    );
    expect(setOrderStatus(id, "packed", db).status).toBe("packed");
  });
});

describe("uploads", () => {
  it("answers KEY_NOT_SET with HTTP 200 on every audio route when no key is set", async () => {
    const created = await createOrder({ kind: "text", text: "Rice 2" }, db);
    const id = String(created.order.id);
    const post = (url: string) =>
      new Request(`http://localhost${url}`, { method: "POST", body: audioForm() });
    const responses = [
      await postFix(post(`/api/orders/${id}/fix`), params(id)),
      await postRates(post("/api/rates/voice")),
      await postOnboardingItems(post("/api/onboarding/items")),
    ];
    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(await read(response)).toMatchObject({ ok: false, error: { code: "KEY_NOT_SET" } });
    }
  });

  it("refuses a body declared over 25 MB before reading it", async () => {
    useNoKeyProviders(fakeSpeech("Rice 2"));
    const request = new Request("http://localhost/api/orders", {
      method: "POST",
      headers: {
        "content-type": "multipart/form-data; boundary=x",
        "content-length": String(30 * 1024 * 1024),
      },
      body: "--x--",
    });
    const response = await postOrder(request);
    expect(response.status).toBe(413);
    expect(await read(response)).toMatchObject({ ok: false, error: { code: "AUDIO_TOO_LARGE" } });
  });

  it("never serves a file outside the samples folder", async () => {
    for (const id of ["../../package.json", "..\\..\\package.json", "%2e%2e%2fpackage.json"]) {
      const response = await sampleAudio(new Request("http://localhost/api/samples/x/audio"), params(id));
      expect(response.status).toBe(404);
      expect(await read(response)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
    }
  });
});

describe("India days", () => {
  it("counts today and per-day stats from IST midnight, not UTC", () => {
    const draft = (createdAt: number) =>
      saveNewDraft(
        {
          buyerId: null,
          source: "text",
          audioPath: null,
          transcript: "Rice 2",
          extract: null,
          lines: [],
          speechProvider: "none",
          understandingProvider: "rules",
          processingMs: 10,
          now: createdAt,
        },
        db,
      );
    const lateYesterday = Date.UTC(2026, 10, 27, 18, 15); // 23:45 IST on 27 Nov
    const earlyToday = Date.UTC(2026, 10, 27, 18, 45); // 00:15 IST on 28 Nov
    draft(lateYesterday);
    const todayId = draft(earlyToday);
    const now = Date.UTC(2026, 10, 28, 6, 0); // 11:30 IST on 28 Nov

    expect(listOrders({ scope: "today" }, db, now).map((order) => order.id)).toEqual([todayId]);
    const days = getStats(db, now).days;
    expect(days.at(-1)).toMatchObject({ day: "2026-11-28", orders: 1 });
    expect(days.at(-2)).toMatchObject({ day: "2026-11-27", orders: 1 });
  });
});

describe("errors", () => {
  it("never leaks a message, stack or key from an unexpected error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = fail(new Error("sk-ant-secret at Object.<anonymous> (orders.ts:1:1)"));
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).not.toContain("sk-ant");
    expect(text).not.toContain("orders.ts");
    expect(JSON.parse(text)).toEqual({
      ok: false,
      error: { code: "INTERNAL", message: "Something went wrong." },
    });
    expect(fail(new AppError("KEY_NOT_SET")).status).toBe(200);
  });

  it("answers INVALID_INPUT for broken JSON and oversized text", async () => {
    const broken = await postBuyer(
      new Request("http://localhost/api/buyers", {
        method: "POST",
        body: "{",
        headers: { "content-type": "application/json" },
      }),
    );
    expect(broken.status).toBe(400);
    expect(await read(broken)).toMatchObject({ ok: false, error: { code: "INVALID_INPUT" } });

    const huge = await postOrder(
      new Request("http://localhost/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "rice 2 ".repeat(5000) }),
      }),
    );
    expect(huge.status).toBe(400);
    expect(await read<OrderWithSuggestions>(huge)).toMatchObject({
      ok: false,
      error: { code: "INVALID_INPUT" },
    });
  });
});

describe("route files", () => {
  const root = path.join(process.cwd(), "src", "app", "api");
  const files = fs
    .readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith("route.ts"))
    .map((file) => path.join(root, file));

  it("are all force-dynamic, await their params and never open the database at load", () => {
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const source = fs.readFileSync(file, "utf8");
      expect(source, file).toContain('export const dynamic = "force-dynamic";');
      if (source.includes("context.params")) expect(source, file).toMatch(/await context\.params/);
      expect(source, file).not.toMatch(/^(const|let|var)\s+\w+\s*=\s*getDb\(/m);
      expect(source, file).toMatch(/route\(async/);
    }
  });
});
