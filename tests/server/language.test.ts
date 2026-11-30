import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fillSeedNames } from "@/db/bootstrap";
import type { Db } from "@/db/client";
import { buyers, orders, shops } from "@/db/schema";
import type { Lang, SpeechProvider, TranscribeOptions } from "@/engine/types";
import { translator } from "@/i18n";
import { toBillModel } from "@/bill/bill-model";
import { createBuyer, getBuyer, listBuyers, repeatLastOrder } from "@/server/buyers";
import { completeOnboarding } from "@/server/onboarding";
import {
  applyVoiceFix,
  createOrder,
  editLines,
  listOrders,
  setOrderBuyer,
  setOrderStatus,
} from "@/server/orders";
import { setProvidersForTests } from "@/server/providers";
import { getStatus, toShopDTO, getShop, updateShop } from "@/server/shop";
import { buyerIdByIndex, freshDb, itemIdByName, lineFor, useNoKeyProviders } from "./helpers";

let db: Db;

beforeEach(() => {
  db = freshDb();
  useNoKeyProviders();
});

afterEach(() => setProvidersForTests(null));

const TELUGU_ORDER = "కంది పప్పు 5 కిలోలు, పంచదార 2 కిలోలు";
const ENGLISH_ORDER = "Two kg of sugar and five kg toor dal please";

/** A speech provider that hears `text` in `lang`, and records what it was asked to listen for. */
function hearing(text: string, lang: Lang | null, asked: TranscribeOptions[] = []): SpeechProvider {
  return {
    name: "sarvam",
    transcribe: async (_path, options) => {
      asked.push(options);
      return { text, lang };
    },
  };
}

describe("names follow the app's language", () => {
  it("shows the demo shop and buyers in Telugu, Hindi and English", () => {
    expect(getStatus(undefined, db).shop.name).toBe("సాయి కిరాణా & జనరల్ స్టోర్స్");
    expect(listBuyers(db).map((buyer) => buyer.name)).toContain("లక్ష్మి కర్రీ పాయింట్");

    updateShop({ language: "hi" }, db);
    expect(getStatus(undefined, db).shop.name).toBe("साई किराना & जनरल स्टोर्स");
    expect(listBuyers(db).map((buyer) => buyer.name)).toContain("लक्ष्मी करी पॉइंट");
    expect(getBuyer(buyerIdByIndex(db, 1), db).name).toBe("वेंकटेश्वर टिफिन सेंटर");

    updateShop({ language: "en" }, db);
    expect(getStatus(undefined, db).shop.name).toBe("Sai Kirana & General Stores");
    expect(
      listBuyers(db)
        .map((buyer) => buyer.name)
        .sort(),
    ).toEqual(["Lakshmi Curry Point", "Shubham Caterers", "Venkateswara Tiffin Centre"]);
  });

  it("names the buyer in today's orders and on the draft in the app's language", async () => {
    updateShop({ language: "en" }, db);
    const { order } = await createOrder(
      { kind: "text", text: TELUGU_ORDER, buyerId: buyerIdByIndex(db, 0) },
      db,
    );
    expect(order.buyer?.name).toBe("Lakshmi Curry Point");
    expect(listOrders({ scope: "today" }, db)[0]?.buyerName).toBe("Lakshmi Curry Point");
    updateShop({ language: "hi" }, db);
    expect(listOrders({ scope: "today" }, db)[0]?.buyerName).toBe("लक्ष्मी करी पॉइंट");
  });

  it("writes a buyer typed in Telugu in the other scripts, and leaves a Latin name as typed", () => {
    const typed = createBuyer("రవి హోటల్", db);
    const latin = createBuyer("Ravi Hotel", db);
    updateShop({ language: "hi" }, db);
    expect(getBuyer(typed.id, db).name).toBe("रवि होटल");
    expect(getBuyer(latin.id, db).name).toBe("Ravi Hotel");
    updateShop({ language: "en" }, db);
    expect(getBuyer(typed.id, db).name).toBe("Ravi Hotal");
  });

  it("drops the demo shop's proofread names once the retailer names the shop", () => {
    updateShop({ name: "రవి కిరాణా" }, db);
    updateShop({ language: "en" }, db);
    expect(toShopDTO(getShop(db)).name).toBe("Ravi Kirana");

    completeOnboarding({ shopName: "Sri Rama Stores", language: "te", items: [] }, db);
    const row = getShop(db);
    expect([row.nameTe, row.nameHi, row.nameEn]).toEqual([null, null, null]);
    expect(toShopDTO(row).name).toBe("Sri Rama Stores");
  });

  it("gives a demo shop seeded before this change its Hindi and English names, once", () => {
    db.update(shops).set({ nameTe: null, nameHi: null, nameEn: null }).run();
    db.update(buyers).set({ nameTe: null, nameHi: null, nameEn: null }).run();
    const renamed = buyerIdByIndex(db, 2);
    db.update(buyers).set({ name: "శుభం ఫంక్షన్ హాల్" }).where(eq(buyers.id, renamed)).run();

    expect(fillSeedNames(db)).toBe(3);
    expect(getShop(db).nameEn).toBe("Sai Kirana & General Stores");
    expect(
      db
        .select()
        .from(buyers)
        .where(eq(buyers.id, buyerIdByIndex(db, 0)))
        .get()?.nameHi,
    ).toBe("लक्ष्मी करी पॉइंट");
    expect(db.select().from(buyers).where(eq(buyers.id, renamed)).get()?.nameEn).toBeNull();
    expect(fillSeedNames(db)).toBe(0);
  });
});

describe("the list follows the language of the order", () => {
  it("writes a Telugu order in Telugu while the app is in English", async () => {
    updateShop({ language: "en" }, db);
    const { order } = await createOrder(
      { kind: "text", text: TELUGU_ORDER, buyerId: buyerIdByIndex(db, 0) },
      db,
    );
    expect(order.language).toBe("te");
    expect(lineFor(order, itemIdByName(db, "Toor Dal")).name).toBe("కంది పప్పు");
    expect(lineFor(order, itemIdByName(db, "Sugar")).name).toBe("పంచదార");
    // The screen around the list stays in the app's language; the bill is all in the order's.
    expect(order.buyer?.name).toBe("Lakshmi Curry Point");
    expect(order.billNames).toEqual({ shop: "సాయి కిరాణా & జనరల్ స్టోర్స్", buyer: "లక్ష్మి కర్రీ పాయింట్" });

    const bill = toBillModel(order, toShopDTO(getShop(db)), translator(order.language));
    expect(bill.shopName).toBe("సాయి కిరాణా & జనరల్ స్టోర్స్");
    expect(bill.buyerName).toBe("లక్ష్మి కర్రీ పాయింట్");
    expect(bill.labels.total).toBe(translator("te")("bill.total"));
    expect(bill.lines.map((line) => line.name)).toContain("కంది పప్పు");
  });

  it("writes an English order in English while the app is in Telugu", async () => {
    const { order } = await createOrder({ kind: "text", text: ENGLISH_ORDER }, db);
    expect(order.language).toBe("en");
    expect(lineFor(order, itemIdByName(db, "Sugar")).name).toBe("Sugar");
    expect(order.billNames.shop).toBe("Sai Kirana & General Stores");
  });

  it("keeps the app's language when the text does not tell one", async () => {
    const { order } = await createOrder({ kind: "text", text: "Rice 2\nSugar 5 kg" }, db);
    expect(db.select().from(orders).where(eq(orders.id, order.id)).get()?.language).toBeNull();
    expect(order.language).toBe("te");
    expect(lineFor(order, itemIdByName(db, "Sugar")).name).toBe("పంచదార");
    // Such an order goes on following the app's language.
    updateShop({ language: "hi" }, db);
    expect(
      lineFor((await setOrderBuyer(order.id, { buyerId: null }, db)).order, itemIdByName(db, "Sugar")).name,
    ).toBe("चीनी");
  });

  it("keeps an order in its own language when the app's language changes later", async () => {
    const { order } = await createOrder({ kind: "text", text: TELUGU_ORDER }, db);
    updateShop({ language: "hi" }, db);
    const again = setOrderBuyer(order.id, { buyerId: buyerIdByIndex(db, 0) }, db).order;
    expect(again.language).toBe("te");
    expect(lineFor(again, itemIdByName(db, "Sugar")).name).toBe("పంచదార");
    expect(again.buyer?.name).toBe("लक्ष्मी करी पॉइंट");
    expect(again.billNames.buyer).toBe("లక్ష్మి కర్రీ పాయింట్");
  });

  it("uses a sample's own language", async () => {
    updateShop({ language: "en" }, db);
    const { order } = await createOrder({ kind: "sample", sampleId: "curry-point-voice-note" }, db);
    expect(order.language).toBe("te");
  });

  it("lets the speech provider detect a recording's language and writes the list in it", async () => {
    updateShop({ language: "en" }, db);
    const asked: TranscribeOptions[] = [];
    useNoKeyProviders(hearing(TELUGU_ORDER, "te", asked));
    const { order } = await createOrder(
      { kind: "audio", filePath: "/tmp/note.ogg", source: "voice_note" },
      db,
    );
    expect(asked[0]?.lang).toBe("auto");
    expect(order.language).toBe("te");
    expect(lineFor(order, itemIdByName(db, "Toor Dal")).name).toBe("కంది పప్పు");
  });

  it("goes by the transcript when the provider names no language", async () => {
    useNoKeyProviders(hearing("चीनी दो किलो, चावल पांच किलो", null));
    const { order } = await createOrder({ kind: "audio", filePath: "/tmp/note.ogg", source: "mic" }, db);
    expect(order.language).toBe("hi");
    expect(lineFor(order, itemIdByName(db, "Sugar")).name).toBe("चीनी");
  });

  it("hears a spoken fix in whatever language is spoken, and names what is not available in the order's", async () => {
    updateShop({ language: "en" }, db);
    const { order } = await createOrder({ kind: "text", text: TELUGU_ORDER }, db);
    const asked: TranscribeOptions[] = [];
    useNoKeyProviders(hearing("పంచదార 3 కిలోలు", "te", asked));
    const fixed = await applyVoiceFix(order.id, { filePath: "/tmp/fix.ogg" }, db);
    expect(asked.map((options) => options.lang)).toEqual(["auto"]);
    expect(asked[0]?.keyterms).toContain("పంచదార");
    expect(lineFor(fixed.order, itemIdByName(db, "Sugar")).qtyMilli).toBe(3000);

    const sugar = lineFor(fixed.order, itemIdByName(db, "Sugar"));
    const after = editLines(order.id, [{ op: "remove", lineId: sugar.id, notAvailable: true }], db);
    expect(after.notAvailable).toEqual(["పంచదార"]);
  });

  it("applies a fix said in Hindi or English to a Telugu list", async () => {
    const { order } = await createOrder({ kind: "text", text: TELUGU_ORDER }, db);
    const sugar = itemIdByName(db, "Sugar");
    useNoKeyProviders(hearing("चीनी तीन किलो कर दो।", "hi"));
    const hindi = await applyVoiceFix(order.id, { filePath: "/tmp/fix.ogg" }, db);
    expect(hindi.applied).toBe(1);
    expect(lineFor(hindi.order, sugar).qtyMilli).toBe(3000);

    useNoKeyProviders(hearing("Change sugar to 4 kilos.", "en"));
    const english = await applyVoiceFix(order.id, { filePath: "/tmp/fix.ogg" }, db);
    expect(english.applied).toBe(1);
    expect(lineFor(english.order, sugar).qtyMilli).toBe(4000);
    // The list stays in the language of the order.
    expect(english.order.language).toBe("te");
    expect(lineFor(english.order, sugar).name).toBe("పంచదార");
  });

  it("hears a fix again in the order's language when the provider names another language", async () => {
    const { order } = await createOrder({ kind: "text", text: TELUGU_ORDER }, db);
    const asked: TranscribeOptions[] = [];
    setProvidersForTests({
      speech: {
        name: "sarvam",
        transcribe: async (_path, options) => {
          asked.push(options);
          // Taken for Kannada when left to detect; right when told to listen for Telugu.
          return options.lang === "auto"
            ? { text: "ಪಂಚದಾರ 3 ಕಿಲೋ", lang: null }
            : { text: "పంచదార 3 కిలోలు", lang: "te" };
        },
      },
    });
    const fixed = await applyVoiceFix(order.id, { filePath: "/tmp/fix.ogg" }, db);
    expect(asked.map((options) => options.lang)).toEqual(["auto", "te"]);
    expect(fixed.heard).toBe("పంచదార 3 కిలోలు");
    expect(lineFor(fixed.order, itemIdByName(db, "Sugar")).qtyMilli).toBe(3000);
  });

  it("repeats a buyer's last order in the language that order was in", async () => {
    const buyerId = buyerIdByIndex(db, 0);
    const { order } = await createOrder({ kind: "text", text: ENGLISH_ORDER, buyerId }, db);
    setOrderStatus(order.id, "sent", db);
    const repeat = repeatLastOrder(buyerId, db);
    expect(repeat.language).toBe("en");
    expect(lineFor(repeat, itemIdByName(db, "Sugar")).name).toBe("Sugar");
  });
});
