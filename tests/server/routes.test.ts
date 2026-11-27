import { count } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { orders } from "@/db/schema";
import type { OrderWithSuggestions } from "@/lib/api-client";
import type { ApiResult } from "@/lib/errors";
import { setProvidersForTests } from "@/server/providers";
import { POST as postOrder, GET as listOrdersRoute } from "@/app/api/orders/route";
import { GET as getOrderRoute, PATCH as patchOrder } from "@/app/api/orders/[id]/route";
import { GET as sampleAudio } from "@/app/api/samples/[id]/audio/route";
import { expectConsistent, freshDb, useNoKeyProviders } from "./helpers";

/** Route handlers against an in-memory database, installed as the process-wide connection. */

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
});

const params = (id: string) => ({ params: Promise.resolve({ id }) });

function jsonRequest(url: string, method: string, body: unknown): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function read<T>(response: Response): Promise<ApiResult<T>> {
  return (await response.json()) as ApiResult<T>;
}

describe("POST /api/orders", () => {
  it("answers KEY_NOT_SET with HTTP 200 for an audio upload with no key, and saves no order", async () => {
    const form = new FormData();
    form.append("audio", new File([new Uint8Array([1, 2, 3])], "note.ogg", { type: "audio/ogg" }));
    form.append("source", "voice_note");
    const response = await postOrder(
      new Request("http://localhost/api/orders", { method: "POST", body: form }),
    );
    expect(response.status).toBe(200);
    const body = await read<OrderWithSuggestions>(response);
    expect(body).toMatchObject({ ok: false, error: { code: "KEY_NOT_SET" } });
    expect(db.select({ n: count() }).from(orders).get()?.n).toBe(0);
  });

  it("creates a draft from a typed list, reads it, picks a buyer and lists it", async () => {
    const created = await read<OrderWithSuggestions>(
      await postOrder(jsonRequest("/api/orders", "POST", { text: "Rice 2\nOil" })),
    );
    if (!created.ok) throw new Error(created.error.message);
    expect(created.data.order.billNo).toBe("KT-0001");
    expectConsistent(created.data.order);

    const id = String(created.data.order.id);
    const fetched = await read<OrderWithSuggestions>(
      await getOrderRoute(new Request(`http://localhost/api/orders/${id}`), params(id)),
    );
    expect(fetched.ok && fetched.data.order.id).toBe(created.data.order.id);

    const buyerId = created.data.suggestions[0]?.id;
    const patched = await read<OrderWithSuggestions>(
      await patchOrder(jsonRequest(`/api/orders/${id}`, "PATCH", { buyerId }), params(id)),
    );
    if (!patched.ok) throw new Error(patched.error.message);
    expect(patched.data.order.buyer?.id).toBe(buyerId);
    expectConsistent(patched.data.order);

    const listed = await read<unknown[]>(
      await listOrdersRoute(new Request("http://localhost/api/orders?scope=all")),
    );
    expect(listed.ok && listed.data).toHaveLength(1);
  });

  it("rejects a PATCH with two changes at once and an unknown order", async () => {
    const response = await patchOrder(
      jsonRequest("/api/orders/1", "PATCH", { buyerId: 1, status: "sent" }),
      params("1"),
    );
    expect(response.status).toBe(400);
    const missing = await getOrderRoute(new Request("http://localhost/api/orders/999"), params("999"));
    expect(missing.status).toBe(404);
    expect(await read(missing)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });

  it("answers RATE_MISSING through the route when sharing is blocked", async () => {
    const created = await read<OrderWithSuggestions>(
      await postOrder(jsonRequest("/api/orders", "POST", { text: "zzkrpt 2 kg" })),
    );
    // Unknown words stay on the draft as an unclear line with no item, which blocks sharing.
    if (!created.ok) throw new Error(created.error.message);
    expect(created.data.order.canShare).toBe(false);
    const id = String(created.data.order.id);
    const response = await patchOrder(
      jsonRequest(`/api/orders/${id}`, "PATCH", { status: "sent" }),
      params(id),
    );
    expect(response.status).toBe(409);
    expect(await read(response)).toMatchObject({ ok: false, error: { code: "RATE_MISSING" } });
  });
});

describe("GET /api/samples/:id/audio", () => {
  it("answers a JSON 404 when the sample has no recording", async () => {
    const response = await sampleAudio(
      new Request("http://localhost/api/samples/caterer-call/audio"),
      params("caterer-call"),
    );
    expect(response.status).toBe(404);
    expect(await read(response)).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });
});
