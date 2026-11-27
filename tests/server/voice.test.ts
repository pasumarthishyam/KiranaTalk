import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { count, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { corrections, items, orders } from "@/db/schema";
import { createOrder, applyVoiceFix } from "@/server/orders";
import { setProvidersForTests } from "@/server/providers";
import { applyRatesByVoice } from "@/server/rates";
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

let db: Db;

beforeEach(() => {
  db = freshDb();
  useNoKeyProviders();
});

afterEach(() => setProvidersForTests(null));

function orderCount(): number {
  return db.select({ n: count() }).from(orders).get()?.n ?? 0;
}

describe("audio without a speech key", () => {
  it("answers KEY_NOT_SET and saves no order", async () => {
    await expect(
      createOrder({ kind: "audio", filePath: path.join(os.tmpdir(), "note.ogg"), source: "voice_note" }, db),
    ).rejects.toMatchObject({ code: "KEY_NOT_SET" });
    expect(orderCount()).toBe(0);
  });

  it("transcribes with a configured provider and records its name", async () => {
    useNoKeyProviders(fakeSpeech("Rice 2, Sugar 5 kg"));
    const created = await createOrder({ kind: "audio", filePath: "/tmp/note.ogg", source: "call" }, db);
    expect(created.order.speechProvider).toBe("sarvam");
    expect(created.order.source).toBe("call");
    expect(created.order.hasAudio).toBe(true);
    expect(created.order.transcript).toBe("Rice 2, Sugar 5 kg");
    expectConsistent(created.order);
  });
});

describe("applyVoiceFix", () => {
  it("applies a spoken quantity change and writes a correction", async () => {
    const lakshmi = buyerIdByIndex(db, 0);
    const created = await createOrder({ kind: "text", text: "Rice 2\nSugar 5 kg", buyerId: lakshmi }, db);
    const rice = itemIdByName(db, "Rice");

    const fixed = await applyVoiceFix(created.order.id, { transcript: "rice 3" }, db);
    expect(fixed.heard).toBe("rice 3");
    expect(fixed.applied).toBeGreaterThanOrEqual(1);
    expect(lineFor(fixed.order, rice).qtyMilli).toBe(3000);
    expectConsistent(fixed.order);

    const rows = db.select().from(corrections).where(eq(corrections.orderId, created.order.id)).all();
    expect(rows.some((row) => row.field === "qty" && row.newValue === "3000")).toBe(true);
  });

  it("saves a spoken rate for the order's buyer only", async () => {
    const lakshmi = buyerIdByIndex(db, 0);
    const toor = itemIdByName(db, "Toor Dal");
    const created = await createOrder({ kind: "text", text: "kandi pappu 5 kg", buyerId: lakshmi }, db);
    const fixed = await applyVoiceFix(created.order.id, { transcript: "kandi pappu rate 160" }, db);
    expect(lineFor(fixed.order, toor).ratePaise).toBe(16000);
    expect(usualRow(db, lakshmi, toor)?.lastRatePaise).toBe(16000);
    expect(db.select().from(items).where(eq(items.id, toor)).get()?.ratePaise).toBe(15000);
    expectConsistent(fixed.order);
  });

  it("answers NOTHING_HEARD for an empty fix", async () => {
    const created = await createOrder({ kind: "text", text: "Rice 2" }, db);
    await expect(applyVoiceFix(created.order.id, { transcript: " " }, db)).rejects.toMatchObject({
      code: "NOTHING_HEARD",
    });
  });
});

describe("applyRatesByVoice", () => {
  it("sets the shop rate of each named item only", async () => {
    const toor = itemIdByName(db, "Toor Dal");
    const ghee = itemIdByName(db, "Ghee");
    const gheeBefore = db.select().from(items).where(eq(items.id, ghee)).get()?.ratePaise;

    const result = await applyRatesByVoice({ transcript: "kandi pappu 160" }, db);
    expect(result.heard).toBe("kandi pappu 160");
    const change = result.changes.find((c) => c.itemId === toor);
    expect(change).toMatchObject({ newRatePaise: 16000, oldRatePaise: 15000 });
    expect(db.select().from(items).where(eq(items.id, toor)).get()?.ratePaise).toBe(16000);
    expect(db.select().from(items).where(eq(items.id, ghee)).get()?.ratePaise).toBe(gheeBefore);
    expect(change?.unchanged).toBeUndefined();
  });

  it("marks a rate said at its current value as unchanged, and refreshes its date", async () => {
    const toor = itemIdByName(db, "Toor Dal");
    const before = db.select().from(items).where(eq(items.id, toor)).get();
    if (!before?.ratePaise) throw new Error("seeded Toor Dal has no rate");
    db.update(items).set({ rateUpdatedAt: 1 }).where(eq(items.id, toor)).run();

    const result = await applyRatesByVoice({ transcript: `kandi pappu ${before.ratePaise / 100}` }, db);
    const change = result.changes.find((c) => c.itemId === toor);
    expect(change).toMatchObject({
      oldRatePaise: before.ratePaise,
      newRatePaise: before.ratePaise,
      applied: true,
      unchanged: true,
    });
    const after = db.select().from(items).where(eq(items.id, toor)).get();
    expect(after?.ratePaise).toBe(before.ratePaise);
    expect(after?.rateUpdatedAt).toBeGreaterThan(1);
  });
});

describe("saveUpload", () => {
  it("refuses non-audio and streams audio to DATA_DIR/audio/<uuid><ext>", async () => {
    const { saveUpload } = await import("@/server/uploads");
    const bad = new File([new Uint8Array([1, 2, 3])], "notes.txt", { type: "text/plain" });
    await expect(saveUpload(bad, "order")).rejects.toMatchObject({ code: "AUDIO_UNSUPPORTED" });

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kirana-upload-"));
    const previous = process.env.DATA_DIR;
    process.env.DATA_DIR = dir;
    try {
      const saved = await saveUpload(
        new File([new Uint8Array([1, 2, 3, 4])], "Note.OGG", { type: "audio/ogg" }),
        "order",
      );
      expect(path.dirname(saved)).toBe(path.join(dir, "audio"));
      expect(path.basename(saved)).toMatch(/^[0-9a-f-]{36}\.ogg$/);
      expect(fs.readFileSync(saved)).toHaveLength(4);
    } finally {
      if (previous === undefined) delete process.env.DATA_DIR;
      else process.env.DATA_DIR = previous;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
