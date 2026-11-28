/**
 * Golden record of orders that say no price: the extract and the draft for each must stay exactly
 * as recorded. Parser work for other features (prices said in an order, brand words) is checked
 * against this file. Update a snapshot only when the change to that order is intended.
 */
import { describe, expect, it } from "vitest";
import { loadSeedSamples } from "@/db/seed-data";
import { buildDraft } from "@/engine/reconcile";
import { createRulesProvider } from "@/engine/rules-provider";
import type { Lang } from "@/engine/types";
import { CATALOGUE, CURRY_POINT, TIFFIN_CENTRE, ctx } from "./fixtures";

const rules = createRulesProvider();

const ORDERS: [text: string, lang: Lang][] = [
  [
    "Rice 2\nOil\nBatani 6\nChinthapandu 1 1/2\nChana pow 1/2\nTasting 1kg\nYendi mirchi 1/4\nMenthi 1\nMilmaker 2",
    "en",
  ],
  ["rice 2 kilo, no, 3 kilo", "en"],
  ["rice 2 kilo no 3 kilo sugar 1 kilo", "en"],
  ["biyyam rendu kilolu kaadu moodu kilolu", "te"],
  ["sugar 2 kg, kaadu 3", "te"],
  ["sugar 2 kilo, oil 1 packet, sugar 5 kilo", "en"],
  ["sugar 2 kilo, sugar", "en"],
  ["బియ్యం పది కిలోలు, కంది పప్పు రెండు కిలోలు, నూనె ఐదు ప్యాకెట్లు, ఉప్పు", "te"],
  ["दो किलो चावल, एक किलो अरहर दाल, तेल तीन पैकेट, डेढ़ किलो चीनी", "hi"],
  ["bhaiya do kilo chawal ek kilo arhar dal aur teen packet tel de do", "hi"],
  ["same as yesterday, rice one, no meal maker", "en"],
  ["same as yesterday rice one no meal maker", "en"],
  ["Palukul 2\nSealar\nMtr 1\nrice 2", "en"],
  ["jeera 100", "en"],
  ["dhai sau gram jeera", "hi"],
  ["oil 2 packet", "en"],
  ["uppu oka packet veyyi", "te"],
  ["kandi pappu 5 kilolu, chakkera 2 kilolu, nune 10 packetlu", "te"],
  ["atta 10 kg sugar 5 kg oil 3 packet", "en"],
  ["biyyam basta rendu", "te"],
  ["ara kilo pasupu, paavu kilo aavalu", "te"],
  ["rice 1 bag\nsugar 500 g\neggs 2 dozen", "en"],
  ["నమస్తే అన్నా, ఈ రోజు ఆర్డర్ రాసుకోండి. rice 2 బస్తాలు. oil 10 packets. కంది పప్పు 5 కిలోలు. అంతే అన్నా.", "te"],
];

describe("orders with no price stay as recorded", () => {
  const texts: [string, Lang][] = [
    ...ORDERS,
    ...loadSeedSamples().map((sample): [string, Lang] => [sample.transcript, sample.language]),
  ];
  for (const [text, lang] of texts) {
    it(text.slice(0, 60).replace(/\n/g, " / "), async () => {
      const extract = await rules.extractOrder({ text, lang, catalogue: CATALOGUE });
      expect(extract).toMatchSnapshot("extract");
      expect(buildDraft({ extract, ...ctx() })).toMatchSnapshot("draft, no buyer");
      for (const buyer of [CURRY_POINT, TIFFIN_CENTRE]) {
        const forBuyer = await rules.extractOrder({ text, lang, catalogue: CATALOGUE, buyer });
        expect(buildDraft({ extract: forBuyer, ...ctx(buyer) })).toMatchSnapshot(`draft, ${buyer.name}`);
      }
    });
  }
});
