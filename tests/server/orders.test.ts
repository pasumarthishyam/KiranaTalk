import { count, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { orders } from "@/db/schema";
import { getBuyer, repeatLastOrder } from "@/server/buyers";
import { setShopRate } from "@/server/catalogue";
import type { SpeechProvider } from "@/engine/types";
import {
  applyVoiceFix,
  createOrder,
  editLines,
  getOrder,
  keytermsFor,
  listOrders,
  orderKeyterms,
  setOrderBuyer,
  setOrderStatus,
} from "@/server/orders";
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

const SAME_AS_USUAL = "నిన్నటి ఆర్డర్ లాగే పంపించండి. ఇడ్లీ రవ్వ 30 కిలోలు";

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

  it("puts the buyer named in a spoken sample on the order, marked as heard", async () => {
    const caterer = buyerIdByIndex(db, 2);
    const result = await createOrder({ kind: "sample", sampleId: "caterer-call" }, db);
    expect(result.order.source).toBe("sample");
    expect(result.order.speechProvider).toBe("fixture");
    expect(result.order.buyer?.id).toBe(caterer);
    expect(result.order.buyerSource).toBe("heard");
    expect(result.order.needsBuyer).toBe(false);
    expect(result.suggestions[0]?.id).toBe(caterer);
    expect(result.suggestions.length).toBeLessThanOrEqual(6);
    expectConsistent(result.order);

    // Reading it back keeps the buyer and the same suggestion order.
    const read = getOrder(result.order.id, db);
    expect(read.order.buyerSource).toBe("heard");
    expect(read.suggestions[0]?.id).toBe(caterer);
  });

  it("hears a buyer in another script than the name was saved in", async () => {
    // The seed buyers are saved in Telugu script, with Hindi and English forms beside it.
    const curryPoint = buyerIdByIndex(db, 0);
    const english = await createOrder({ kind: "text", text: "Lakshmi Curry Point nundi, sugar 2 kg" }, db);
    expect(english.order.buyer?.id).toBe(curryPoint);
    expect(english.order.buyerSource).toBe("heard");
    const hindi = await createOrder({ kind: "text", text: "लक्ष्मी करी पॉइंट से, चीनी 2 किलो" }, db);
    expect(hindi.order.buyer?.id).toBe(curryPoint);
    expect(hindi.order.buyerSource).toBe("heard");
  });

  it('fills in the usual list for a spoken "same as yesterday" sample that names its buyer', async () => {
    const tiffin = buyerIdByIndex(db, 1);
    const result = await createOrder({ kind: "sample", sampleId: "tiffin-centre-same-as-yesterday" }, db);
    expect(result.order.buyer?.id).toBe(tiffin);
    expect(result.order.buyerSource).toBe("heard");
    expect(result.order.needsBuyer).toBe(false);
    expect(lineFor(result.order, itemIdByName(db, "Idli Rava")).qtyMilli).toBe(30000);
    expect(result.order.lines.length).toBeGreaterThan(10);
    expectConsistent(result.order);
  });

  it("leaves the typed sample without a buyer and suggests its buyer first", async () => {
    const lakshmi = buyerIdByIndex(db, 0);
    const result = await createOrder({ kind: "sample", sampleId: "curry-point-typed-list" }, db);
    expect(result.order.buyer).toBeNull();
    expect(result.order.buyerSource).toBeNull();
    expect(result.suggestions[0]?.id).toBe(lakshmi);
    expect(result.suggestions[0]?.score).toBeGreaterThan(0);
    expect(getOrder(result.order.id, db).suggestions[0]?.id).toBe(lakshmi);
  });

  it("marks an order picked when the buyer was given with it", async () => {
    const lakshmi = buyerIdByIndex(db, 0);
    const result = await createOrder({ kind: "text", text: "Rice 2", buyerId: lakshmi }, db);
    expect(result.order.buyerSource).toBe("picked");
  });

  it("hears a buyer's name in a typed or spoken order", async () => {
    const shubham = buyerIdByIndex(db, 2);
    const result = await createOrder(
      { kind: "transcript", transcript: "శుభం క్యాటరర్స్ నుంచి. నెయ్యి 2 కిలోలు", source: "mic" },
      db,
    );
    expect(result.order.buyer?.id).toBe(shubham);
    expect(result.order.buyerSource).toBe("heard");
  });

  it('asks for the buyer when "same as yesterday" names no one', async () => {
    const result = await createOrder({ kind: "text", text: "నిన్నటి ఆర్డర్ లాగే పంపించండి. ఇడ్లీ రవ్వ 30 కిలోలు" }, db);
    expect(result.order.buyer).toBeNull();
    expect(result.order.needsBuyer).toBe(true);
    const picked = setOrderBuyer(result.order.id, { buyerId: buyerIdByIndex(db, 1) }, db);
    expect(picked.order.needsBuyer).toBe(false);
    expect(picked.order.lines.length).toBeGreaterThan(10);
  });

  it('still fills in the usual list when a line was edited before the buyer of a "same as yesterday" order', async () => {
    const tiffin = buyerIdByIndex(db, 1);
    const idliRava = itemIdByName(db, "Idli Rava");
    const result = await createOrder({ kind: "text", text: "నిన్నటి ఆర్డర్ లాగే పంపించండి. ఇడ్లీ రవ్వ 30 కిలోలు" }, db);
    const line = lineFor(result.order, idliRava);
    const edited = editLines(result.order.id, [{ op: "update", lineId: line.id, qtyMilli: 25000 }], db);
    expect(edited.lines).toHaveLength(1);

    const picked = setOrderBuyer(result.order.id, { buyerId: tiffin }, db);
    expect(picked.order.needsBuyer).toBe(false);
    expect(picked.order.lines.length).toBeGreaterThan(10);
    // The edited line is kept as the retailer left it, first, and not doubled by the usual list.
    expect(picked.order.lines[0]?.id).toBe(line.id);
    expect(lineFor(picked.order, idliRava).qtyMilli).toBe(25000);
    expect(picked.order.lines.filter((row) => row.itemId === idliRava)).toHaveLength(1);
    expectConsistent(picked.order);
  });

  it("does not bring back a usual item the retailer removed before picking the buyer", async () => {
    const tiffin = buyerIdByIndex(db, 1);
    const result = await createOrder(
      { kind: "text", text: "నిన్నటి ఆర్డర్ లాగే పంపించండి. ఇడ్లీ రవ్వ 30 కిలోలు, sugar 5 kg" },
      db,
    );
    const sugar = itemIdByName(db, "Sugar");
    editLines(result.order.id, [{ op: "remove", lineId: lineFor(result.order, sugar).id }], db);
    const picked = setOrderBuyer(result.order.id, { buyerId: tiffin }, db);
    expect(picked.order.lines.length).toBeGreaterThan(10);
    expect(picked.order.lines.some((row) => row.itemId === sugar)).toBe(false);
  });

  it("does not bring back an item the retailer changed into another item", async () => {
    const tiffin = buyerIdByIndex(db, 1);
    const sugar = itemIdByName(db, "Sugar");
    const idliRava = itemIdByName(db, "Idli Rava");
    const result = await createOrder({ kind: "text", text: SAME_AS_USUAL }, db);
    editLines(
      result.order.id,
      [{ op: "update", lineId: lineFor(result.order, idliRava).id, itemId: sugar }],
      db,
    );
    const picked = setOrderBuyer(result.order.id, { buyerId: tiffin }, db);
    expect(picked.order.lines.some((row) => row.itemId === idliRava)).toBe(false);
    expect(lineFor(picked.order, sugar).qtyMilli).toBe(30000);
    expect(picked.order.lines.filter((row) => row.itemId === sugar)).toHaveLength(1);
  });

  it("swaps one buyer's usual list for another's after an edit, and clears it with the buyer", async () => {
    const tiffin = buyerIdByIndex(db, 1);
    const lakshmi = buyerIdByIndex(db, 0);
    const idliRava = itemIdByName(db, "Idli Rava");
    const result = await createOrder({ kind: "text", text: SAME_AS_USUAL }, db);
    const edited = editLines(
      result.order.id,
      [{ op: "update", lineId: lineFor(result.order, idliRava).id, qtyMilli: 25000 }],
      db,
    );
    const lineId = lineFor(edited, idliRava).id;

    const withTiffin = setOrderBuyer(result.order.id, { buyerId: tiffin }, db);
    const tiffinCount = withTiffin.order.lines.length;
    expect(tiffinCount).toBeGreaterThan(10);

    // No buyer: the filled-in usual lines go; the retailer's edited line stays.
    const cleared = setOrderBuyer(result.order.id, { buyerId: null }, db);
    expect(cleared.order.lines.map((row) => row.id)).toEqual([lineId]);
    expect(cleared.order.needsBuyer).toBe(true);

    // Another buyer: only their usual list, not both piled up.
    const withLakshmi = setOrderBuyer(result.order.id, { buyerId: lakshmi }, db);
    const usualCount = getBuyer(lakshmi, db).usual.filter((row) => row.itemId !== idliRava).length;
    expect(withLakshmi.order.lines).toHaveLength(1 + usualCount);
    expect(lineFor(withLakshmi.order, idliRava)).toMatchObject({ id: lineId, qtyMilli: 25000 });
    expectConsistent(withLakshmi.order);
  });

  it("replaces a heard buyer's usual list when the buyer is changed after an edit", async () => {
    const tiffin = buyerIdByIndex(db, 1);
    const lakshmi = buyerIdByIndex(db, 0);
    const created = await createOrder({ kind: "sample", sampleId: "tiffin-centre-same-as-yesterday" }, db);
    expect(created.order.buyer?.id).toBe(tiffin);
    const poha = itemIdByName(db, "Poha");
    const edited = editLines(
      created.order.id,
      [{ op: "update", lineId: lineFor(created.order, poha).id, qtyMilli: 7000 }],
      db,
    );
    // A tiffin-centre usual item the order never named and the retailer never touched.
    const coconut = itemIdByName(db, "Coconut");
    const tiffinOnly = lineFor(edited, coconut);
    expect(getBuyer(lakshmi, db).usual.some((usual) => usual.itemId === coconut)).toBe(false);

    const changed = setOrderBuyer(created.order.id, { buyerId: lakshmi }, db);
    expect(changed.order.lines.some((row) => row.itemId === tiffinOnly?.itemId)).toBe(false);
    expect(lineFor(changed.order, poha).qtyMilli).toBe(7000);
    for (const usual of getBuyer(lakshmi, db).usual) {
      expect(changed.order.lines.some((row) => row.itemId === usual.itemId)).toBe(true);
    }
  });

  it("suggests first a buyer whose one-word name is said, without putting them on the order", async () => {
    const ganesh = setOrderBuyer(
      (await createOrder({ kind: "text", text: "Rice 1" }, db)).order.id,
      { newBuyerName: "Ganesh" },
      db,
    ).order.buyer?.id;
    const result = await createOrder({ kind: "text", text: "Ganesh order: Rice 2\nOil" }, db);
    expect(result.order.buyer).toBeNull();
    expect(result.suggestions[0]).toMatchObject({ id: ganesh, mentioned: true });
    expect(getOrder(result.order.id, db).suggestions[0]).toMatchObject({ id: ganesh, mentioned: true });
  });

  it("does not take a different buyer whose name only looks alike", async () => {
    const created = await createOrder({ kind: "text", text: "Rice 1" }, db);
    setOrderBuyer(created.order.id, { newBuyerName: "Raja Traders" }, db);
    const result = await createOrder({ kind: "text", text: "raju traders: Rice 2" }, db);
    expect(result.order.buyer).toBeNull();
    expect(result.suggestions.some((buyer) => buyer.mentioned)).toBe(false);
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

describe("speech hints", () => {
  const names = ["లక్ష్మి కర్రీ పాయింట్", "వెంకటేశ్వర టిఫిన్ సెంటర్", "శుభం క్యాటరర్స్"];

  it("lists item names first, then recent buyers' names, within 50 terms, for a new order", () => {
    for (const buyerId of [null, buyerIdByIndex(db, 0)]) {
      const terms = orderKeyterms(buyerId, db);
      expect(terms.length).toBeLessThanOrEqual(50);
      expect(terms.slice(-names.length).sort()).toEqual([...names].sort());
      expect(terms.length).toBeGreaterThan(names.length);
      expect(keytermsFor(buyerId, db).some((term) => names.includes(term))).toBe(false);
    }
  });

  it("sends buyer names when transcribing a new order, but item hints only for a voice fix", async () => {
    const heard: string[][] = [];
    const speech: SpeechProvider = {
      name: "sarvam",
      transcribe: async (_file, options) => {
        heard.push(options.keyterms ?? []);
        return { text: "Rice 2" };
      },
    };
    useNoKeyProviders(speech);
    const created = await createOrder({ kind: "audio", filePath: "order.ogg", source: "voice_note" }, db);
    await applyVoiceFix(created.order.id, { filePath: "fix.ogg" }, db).catch(() => undefined);
    expect(heard).toHaveLength(2);
    expect(names.every((name) => heard[0]?.includes(name))).toBe(true);
    expect(heard[1]?.some((term) => names.includes(term))).toBe(false);
    expect(heard[1]?.length).toBeGreaterThan(0);
  });
});

describe("setOrderBuyer", () => {
  it("rebuilds the lines from the extract against the buyer's usual list", async () => {
    const lakshmi = buyerIdByIndex(db, 0);
    const rice = itemIdByName(db, "Rice");
    const oil = itemIdByName(db, "Sunflower Oil");
    const created = await createOrder({ kind: "text", text: "Rice 2\nOil" }, db);
    expectConsistent(created.order);

    expect(created.order.buyerSource).toBeNull();

    const picked = setOrderBuyer(created.order.id, { buyerId: lakshmi }, db);
    expect(picked.order.buyer?.id).toBe(lakshmi);
    expect(picked.order.buyerSource).toBe("picked");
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
    expect(named.order.buyerSource).toBe("picked");
    const cleared = setOrderBuyer(created.order.id, { buyerId: null }, db);
    expect(cleared.order.buyer).toBeNull();
    expect(cleared.order.buyerSource).toBeNull();
    const stored = db.select().from(orders).where(eq(orders.id, created.order.id)).get();
    expect(stored?.buyerSource).toBeNull();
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
