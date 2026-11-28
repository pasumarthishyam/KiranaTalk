import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/items/route";
import type { Db } from "@/db/client";
import { itemNames } from "@/engine";
import { addNamedItem, listItems } from "@/server/catalogue";
import { createOrder } from "@/server/orders";
import { setProvidersForTests } from "@/server/providers";
import { updateShop } from "@/server/shop";
import { freshDb, lineFor, useNoKeyProviders } from "./helpers";

/** The route handler reads the process-wide connection, so the test database is installed as it. */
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

describe("itemNames", () => {
  it("keeps a Telugu name and writes it in the other two scripts", () => {
    expect(itemNames("  బెల్లం  అచ్చు ")).toEqual({
      nameTe: "బెల్లం అచ్చు",
      nameHi: "बेल्लं अच्चु",
      nameEn: "Bellam Achchu",
    });
  });

  it("keeps a Hindi name and writes it in the other two scripts", () => {
    expect(itemNames("गुड़")).toEqual({ nameHi: "गुड़", nameTe: "గుడ్", nameEn: "Gur" });
  });

  it("keeps a name in Latin letters as the English name alone", () => {
    expect(itemNames("Jaggery block")).toEqual({ nameEn: "Jaggery block", nameTe: null, nameHi: null });
  });
});

describe("addNamedItem", () => {
  it("adds an item with its unit and rate, shown in each language", () => {
    const added = addNamedItem({ name: "బెల్లం అచ్చు", defaultUnit: "kg", ratePaise: 6500 }, db);
    expect(added).toMatchObject({
      name: "బెల్లం అచ్చు",
      nameEn: "Bellam Achchu",
      defaultUnit: "kg",
      ratePaise: 6500,
      rateType: "fixed",
      rateOld: false,
    });
    expect(added.rateUpdatedAt).not.toBeNull();

    updateShop({ language: "en" }, db);
    expect(listItems("achchu", db).map((item) => item.name)).toEqual(["Bellam Achchu"]);
    updateShop({ language: "hi" }, db);
    expect(listItems("achchu", db)[0]?.name).toBe("बेल्लं अच्चु");
  });

  it("adds an item with no rate yet", () => {
    const added = addNamedItem({ name: "Jaggery block", defaultUnit: "piece" }, db);
    expect(added).toMatchObject({ name: "Jaggery block", ratePaise: null, rateUpdatedAt: null });
  });

  it("refuses a name the shop already has, in any language or as an alias", () => {
    const before = listItems(undefined, db).length;
    for (const name of ["Sugar", "sugar ", "పంచదార", "चीनी", "chinthapandu"]) {
      expect(() => addNamedItem({ name, defaultUnit: "kg" }, db)).toThrow(
        expect.objectContaining({ code: "INVALID_INPUT" }),
      );
    }
    expect(listItems(undefined, db).length).toBe(before);
  });

  it("makes the new item orderable by its typed name and by its Latin spelling", async () => {
    const added = addNamedItem({ name: "బెల్లం అచ్చు", defaultUnit: "kg", ratePaise: 6500 }, db);
    const typed = await createOrder({ kind: "text", text: "బెల్లం అచ్చు 2 కిలోలు" }, db);
    expect(lineFor(typed.order, added.id)).toMatchObject({
      qtyMilli: 2000,
      ratePaise: 6500,
      amountPaise: 13000,
    });
    const latin = await createOrder({ kind: "text", text: "bellam achchu 3 kg" }, db);
    expect(lineFor(latin.order, added.id).qtyMilli).toBe(3000);
  });
});

describe("POST /api/items", () => {
  const post = (body: unknown) =>
    POST(new Request("http://localhost/api/items", { method: "POST", body: JSON.stringify(body) }));

  it("takes one typed name, or the three names spelt out", async () => {
    const named = await post({ name: "కుంకుమ పువ్వు", defaultUnit: "g", ratePaise: 30000 });
    expect(named.status).toBe(200);
    expect((await named.json()).data).toMatchObject({ nameTe: "కుంకుమ పువ్వు", nameEn: "Kunkuma Puvvu" });

    const spelt = await post({ nameEn: "Rock Candy", nameTe: "పటిక బెల్లం", defaultUnit: "packet" });
    expect((await spelt.json()).data).toMatchObject({
      nameEn: "Rock Candy",
      nameTe: "పటిక బెల్లం",
      nameHi: null,
    });
    expect(listItems("rock candy", db)).toHaveLength(1);
  });

  it("answers INVALID_INPUT for a blank name, a missing unit or a name already in the list", async () => {
    for (const body of [
      { name: "   ", defaultUnit: "kg" },
      { name: "Saffron" },
      { name: "Sugar", defaultUnit: "kg" },
    ]) {
      const response = await post(body);
      expect(response.status).toBe(400);
      expect((await response.json()).error.code).toBe("INVALID_INPUT");
    }
  });
});
