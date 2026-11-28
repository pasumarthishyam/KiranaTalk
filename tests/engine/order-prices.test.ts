/**
 * Prices said inside an order, read by the no-key rules provider: the said number is copied into
 * `ExtractedLine.price` with how it was worded, and attached to its line. Orders with no price are
 * covered by golden.test.ts.
 */
import { describe, expect, it } from "vitest";
import { seedCatalogueItems } from "@/db/seed-data";
import { tokenise } from "@/engine/normalise";
import { findPricePhrases, normaliseMoney } from "@/engine/order-prices";
import { createRulesProvider } from "@/engine/rules-provider";
import type { CatalogueItem, ExtractResult, Lang, SaidPrice } from "@/engine/types";
import { CATALOGUE, ID } from "./fixtures";

const MAIDA_ID = 101;
const CATALOGUE_WITH_MAIDA: CatalogueItem[] = [
  ...CATALOGUE,
  {
    id: MAIDA_ID,
    nameEn: "Maida",
    nameTe: "మైదా",
    nameHi: "मैदा",
    aliases: ["maida pindi", "మైదా", "मैदा"],
    defaultUnit: "kg",
    ratePaise: 4200,
    rateUpdatedAt: null,
    rateType: "changing",
  },
];

const rules = createRulesProvider();
const extract = (text: string, lang: Lang = "te") =>
  rules.extractOrder({ text, lang, catalogue: CATALOGUE_WITH_MAIDA });
const brief = (result: ExtractResult) =>
  result.lines.map((line) => [line.itemId, line.qty, line.unit, line.action, line.price ?? null]);

const unsaid = (rupees: number): SaidPrice => ({ paise: rupees * 100, basis: "unsaid", unit: null });
const perUnit = (rupees: number, unit: SaidPrice["unit"] = null): SaidPrice => ({
  paise: rupees * 100,
  basis: "unit",
  unit,
});
const forLine = (rupees: number): SaidPrice => ({ paise: rupees * 100, basis: "line", unit: null });

describe("normaliseMoney", () => {
  it.each([
    ["maida 0.5 kg ₹80", "maida 0.5 kg  Rs 80"],
    ["Sugar 2kg Rs.90", "Sugar 2kg Rs 90"],
    ["oil Rs150", "oil Rs 150"],
    ["oil 150rs", "oil 150 rs"],
    ["Oil 1 packet 135/-", "Oil 1 packet 135 Rs"],
    ["sugar 1,450 rupees", "sugar 1450 rupees"],
    ["Rs 1,00,000 and 10,000 rupees", "Rs 100000 and 10000 rupees"],
    ["rice 1,450/-", "rice 1450 Rs"],
    ["Oil 1L x 2 = 270", "Oil 1L x 2 total 270"],
    ["Oil 1 packet × 2", "Oil 1 packet x 2"],
    ["sugar Rs.\n2 kg", "sugar Rs \n2 kg"],
  ])("%s", (text, expected) => {
    expect(normaliseMoney(text)).toBe(expected);
  });

  it("returns text with no money notation unchanged", () => {
    for (const text of [
      "Rice 2\nOil\nChinthapandu 1 1/2",
      "rice 2 kilo, no, 3 kilo",
      "Namaste anna, ela unnaru? Biyyam 10 kilolu.",
      "Mrs. Rao 2 kg, hrs. 3",
      "rice 2, 3 kilo",
      "rice 2,250 g jeera",
    ]) {
      expect(normaliseMoney(text)).toBe(text);
    }
  });
});

describe("findPricePhrases", () => {
  const phrases = (text: string) =>
    findPricePhrases(tokenise(normaliseMoney(text))).map(({ start, end, rupees, basis, unit, ofOne }) => ({
      start,
      end,
      rupees,
      basis,
      unit,
      ofOne,
    }));

  it("reads the unit-first form with 'one', and leaves the quantity's own unit alone", () => {
    expect(phrases("oka packet veyyi rupayalu")).toEqual([
      { start: 0, end: 4, rupees: 1000, basis: "unit", unit: "packet", ofOne: true },
    ]);
    // "packetlu" follows a number, so it belongs to the quantity; the price is "veyyi rupayalu".
    expect(phrases("moodu packetlu veyyi rupayalu")).toEqual([
      { start: 2, end: 4, rupees: 1000, basis: "unsaid", unit: null, ofOne: false },
    ]);
  });

  it("needs a money word before reading amount words", () => {
    expect(phrases("uppu oka packet veyyi")).toEqual([]);
    expect(phrases("dhai sau gram jeera")).toEqual([]);
    expect(phrases("rice 2 kilo")).toEqual([]);
  });

  it("returns an unusable amount with no paise, so it is still consumed", () => {
    const [zero] = findPricePhrases(tokenise("sugar 0 rupees"));
    expect(zero).toMatchObject({ start: 1, end: 3, paise: null });
    const [huge] = findPricePhrases(tokenise(normaliseMoney("sugar 50,00,000 rupees")));
    expect(huge).toMatchObject({ rupees: 5_000_000, paise: null });
  });
});

describe("rules provider: prices said in an order", () => {
  it("reads the owner's two examples", async () => {
    for (const text of ["maida pindi 0.5 kg 80 rupees", "maida 0.5 kg ₹80"]) {
      const result = await extract(text, "en");
      expect(brief(result), text).toEqual([[MAIDA_ID, 0.5, "kg", "set", unsaid(80)]]);
      expect(result.unmatched, text).toEqual([]);
    }
    for (const text of [
      "Lalitha biyyam basta moodu packetlu, oka packet veyyi rupayalu",
      "లలిత బియ్యం బస్తా మూడు ప్యాకెట్లు, ఒక ప్యాకెట్ వెయ్యి రూపాయలు",
    ]) {
      const result = await extract(text);
      expect(brief(result), text).toEqual([[ID.rice, 3, "packet", "set", perUnit(1000, "packet")]]);
      expect(result.unmatched, text).toEqual([]);
    }
    const [rice] = (await extract("Lalitha biyyam basta moodu packetlu, oka packet veyyi rupayalu")).lines;
    expect(rice?.heard).toBe("Lalitha biyyam basta moodu packetlu");
  });

  it.each([
    ["kandi pappu 2 kilo, kilo ki 150", ID.toorDal, 2, "kg", perUnit(150, "kg")],
    ["chakkera 5 kilolu kilo 46 rupayalu", ID.sugar, 5, "kg", perUnit(46, "kg")],
    ["sugar 2 kg 48 per kg", ID.sugar, 2, "kg", perUnit(48, "kg")],
    ["atta 10 kg 50/kg", ID.atta, 10, "kg", perUnit(50, "kg")],
    ["pappu 3 kg rate 145", ID.toorDal, 3, "kg", perUnit(145)],
    ["oil 3 packet okkokkati 140", ID.oil, 3, "packet", perUnit(140)],
    ["do kilo chawal, kilo ka 60", ID.rice, 2, "kg", perUnit(60, "kg")],
    ["teen packet tel ek packet ek sau chalis rupaye", ID.oil, 3, "packet", perUnit(140, "packet")],
    ["तीन पैकेट तेल एक पैकेट एक सौ चालीस रुपये", ID.oil, 3, "packet", perUnit(140, "packet")],
    ["cheeni do kilo 50 rupaye kilo", ID.sugar, 2, "kg", perUnit(50, "kg")],
    ["अरहर दाल दो किलो डेढ़ सौ रुपये किलो", ID.toorDal, 2, "kg", perUnit(150, "kg")],
    ["eggs 2 dozen 90 a dozen", ID.eggs, 2, "dozen", perUnit(90, "dozen")],
    ["essence 3 pieces 45 each", ID.biryaniEssence, 3, "piece", perUnit(45)],
    ["Rs.150 pappu 2 kg", ID.toorDal, 2, "kg", unsaid(150)],
    ["ghee 2 kg total 1300", ID.ghee, 2, "kg", forLine(1300)],
    ["oil 3 packet motham 400 rupayalu", ID.oil, 3, "packet", forLine(400)],
    ["maida 500 g, kilo 80 rupayalu", MAIDA_ID, 500, "g", perUnit(80, "kg")],
    ["rice 2 kg, packet ki 1000", ID.rice, 2, "kg", perUnit(1000, "packet")],
    ["nune aidu packetlu, packet ki noota muppai aidu rupayalu", ID.oil, 5, "packet", perUnit(135, "packet")],
    ["sugar 25 kg 1,450 rupees", ID.sugar, 25, "kg", unsaid(1450)],
    ["Sugar 1kg 45", ID.sugar, 1, "kg", unsaid(45)],
    ["oil 2 packet 135", ID.oil, 2, "packet", unsaid(135)],
    ["biyyam rendu kilolu, kilo yabhai rupayalu", ID.rice, 2, "kg", perUnit(50, "kg")],
    ["ek kilo chawal saath rupaye kilo", ID.rice, 1, "kg", perUnit(60, "kg")],
    ["chawal 5 kilo, 2 hazaar rupaye total", ID.rice, 5, "kg", forLine(2000)],
    ["uppu kiloki 25 rupayalu", ID.salt, null, null, perUnit(25, "kg")],
    ["nune rendu ప్యాకెట్లు, ప్యాకెట్‌కి 135", ID.oil, 2, "packet", perUnit(135, "packet")],
    ["sugar half a kilo 45 rupees", ID.sugar, 0.5, "kg", unsaid(45)],
    ["Sugar 2 kg 46 Rs per kg", ID.sugar, 2, "kg", perUnit(46, "kg")],
    ["rice 2 kilo, rate 55", ID.rice, 2, "kg", perUnit(55)],
  ] as const)("%s", async (text, itemId, qty, unit, price) => {
    expect(brief(await extract(text))).toEqual([[itemId, qty, unit, "set", price]]);
  });

  it("makes a line with no quantity one unit when the price was said for one", async () => {
    expect(brief(await extract("uppu oka packet 50 rupayalu"))).toEqual([
      [ID.salt, 1, "packet", "set", perUnit(50, "packet")],
    ]);
    expect(brief(await extract("chakkera, oka kilo 46 rupayalu"))).toEqual([
      [ID.sugar, 1, "kg", "set", perUnit(46, "kg")],
    ]);
    // Without "one" the quantity stays unsaid.
    expect(brief(await extract("same as yesterday, rice 60 rupees kilo", "en"))).toEqual([
      [ID.rice, null, null, "set", perUnit(60, "kg")],
    ]);
  });

  it("reads a typed list with a price on every line", async () => {
    const result = await extract("Rice 5kg ₹300\nSugar 2kg Rs.90\nOil 1 packet 135/-", "en");
    expect(brief(result)).toEqual([
      [ID.rice, 5, "kg", "set", unsaid(300)],
      [ID.sugar, 2, "kg", "set", unsaid(90)],
      [ID.oil, 1, "packet", "set", unsaid(135)],
    ]);
    expect(result.unmatched).toEqual([]);
  });

  it("gives each price to its own item in one breath", async () => {
    expect(brief(await extract("pappu 2 kilo 150 rupees kilo, sugar 3 kilo 46 rupees kilo"))).toEqual([
      [ID.toorDal, 2, "kg", "set", perUnit(150, "kg")],
      [ID.sugar, 3, "kg", "set", perUnit(46, "kg")],
    ]);
    expect(brief(await extract("sugar 2 kg aur oil 1 packet 135 rupees", "hi"))).toEqual([
      [ID.sugar, 2, "kg", "set", null],
      [ID.oil, 1, "packet", "set", unsaid(135)],
    ]);
  });

  it("keeps the last price when one is corrected, and covers the price words in heard", async () => {
    const result = await extract("pappu 2 kg 150 rupees, kaadu 160 rupees");
    expect(brief(result)).toEqual([[ID.toorDal, 2, "kg", "set", unsaid(160)]]);
    expect(result.lines[0]?.heard).toBe("pappu 2 kg 150 rupees");
  });

  it("keeps the later price when an item is said twice", async () => {
    expect(brief(await extract("sugar 2 kg 45 rupees, oil 1 packet, sugar 3 kg"))).toEqual([
      [ID.sugar, 3, "kg", "set", unsaid(45)],
      [ID.oil, 1, "packet", "set", null],
    ]);
    expect(brief(await extract("sugar 2 kg 45 rupees, sugar 3 kg 46 rupees"))).toEqual([
      [ID.sugar, 3, "kg", "set", unsaid(46)],
    ]);
  });

  it("drops a price that cannot be one, keeping the quantity", async () => {
    expect(brief(await extract("sugar 1 kg 0 rupees"))).toEqual([[ID.sugar, 1, "kg", "set", null]]);
    expect(brief(await extract("sugar 1 kg 50,00,000 rupees"))).toEqual([[ID.sugar, 1, "kg", "set", null]]);
  });

  it("never carries a price on its own typed line to the line above, or makes it a line", async () => {
    const result = await extract("Sugar 2kg\nRs 90", "en");
    expect(brief(result)).toEqual([[ID.sugar, 2, "kg", "set", null]]);
    expect(result.unmatched).toEqual([]);
  });

  it("drops a price said on a line being removed", async () => {
    expect(brief(await extract("cancel sugar 50 rupees", "en"))).toEqual([
      [ID.sugar, null, null, "remove", null],
    ]);
  });

  it("keeps an unknown typed item with its price for the retailer", async () => {
    const result = await extract("Palukul 2 packet 50 rupees", "en");
    expect(brief(result)).toEqual([[null, 2, "packet", "set", unsaid(50)]]);
    expect(result.lines[0]?.heard).toBe("Palukul 2 packet 50 rupees");
  });

  it("folds listed brand words into the item, and keeps any other unknown word unclear", async () => {
    const brand = await extract("India Gate biyyam 1 bag Rs 1,450", "en");
    expect(brief(brand)).toEqual([[ID.rice, 1, "bag", "set", unsaid(1450)]]);
    expect(brand.lines[0]?.heard).toBe("India Gate biyyam 1 bag Rs 1450");
    expect(brand.unmatched).toEqual([]);
    const unknown = await extract("Sunrise biyyam 5 kilo", "en");
    expect(brief(unknown)).toEqual([[ID.rice, 5, "kg", "set", null]]);
    expect(unknown.unmatched).toEqual(["Sunrise"]);
  });
});

describe("rules provider: orders with no price are read as before", () => {
  it.each([
    ["rice 2 kilo, no, 3 kilo", [[ID.rice, 3, "kg", "set", null]]],
    ["rice 2 kilo no 3 kilo", [[ID.rice, 3, "kg", "set", null]]],
    ["sugar 2 kg, kaadu 3", [[ID.sugar, 3, "kg", "set", null]]],
    ["biyyam rendu kilolu kaadu moodu kilolu", [[ID.rice, 3, "kg", "set", null]]],
    ["jeera 100", [[ID.jeera, 100, null, "set", null]]],
    ["dhai sau gram jeera", [[ID.jeera, 250, "g", "set", null]]],
    ["Chinthapandu 1 1/2", [[ID.tamarind, 1.5, null, "set", null]]],
    ["rice 2", [[ID.rice, 2, null, "set", null]]],
    ["biyyam basta rendu", [[ID.rice, 2, "bag", "set", null]]],
  ] as const)("%s", async (text, expected) => {
    const result = await extract(text);
    expect(brief(result)).toEqual(expected);
    expect(result.lines.every((line) => !("price" in line))).toBe(true);
  });

  it("reads 'uppu oka packet veyyi' as putting one packet of salt, with no price", async () => {
    const result = await rules.extractOrder({
      text: "uppu oka packet veyyi",
      lang: "te",
      catalogue: CATALOGUE,
    });
    expect(brief(result)).toEqual([[ID.salt, 1, "packet", "set", null]]);
    expect(result.lines.every((line) => !("price" in line))).toBe(true);
  });
});

describe("rules provider: prices, second review", () => {
  type Row = readonly [number | null, number | null, string | null, string, SaidPrice | null];
  const cases = (rows: readonly (readonly [string, readonly Row[]])[]) =>
    it.each(rows)("%s", async (text, expected) => {
      expect(brief(await extract(text))).toEqual(expected);
    });

  describe("1. a total or each word before a quantity leaves it a quantity", () => {
    cases([
      ["nune motham moodu packetlu", [[ID.oil, 3, "packet", "set", null]]],
      ["rice total 5 kilo", [[ID.rice, 5, "kg", "set", null]]],
      [
        "rice aur sugar each 2 kg",
        [
          [ID.rice, null, null, "set", null],
          [ID.sugar, 2, "kg", "set", null],
        ],
      ],
      [
        "chawal aur cheeni har ek do kilo",
        [
          [ID.rice, null, null, "set", null],
          [ID.sugar, 2, "kg", "set", null],
        ],
      ],
      [
        "rice, dal okkokkati rendu kilolu",
        [
          [ID.rice, null, null, "set", null],
          [null, 2, "kg", "set", null],
        ],
      ],
    ]);
  });

  describe("2. a per word before a quantity leaves it a quantity", () => {
    cases([["aata kilo ka 2 packet", [[ID.atta, 2, "packet", "set", null]]]]);
  });

  describe("3. no or nahi between two prices corrects the price", () => {
    cases([
      ["sugar 1 kg 45 rupees no 50 rupees", [[ID.sugar, 1, "kg", "set", unsaid(50)]]],
      ["cheeni 1 kilo 45 rupaye nahi 50 rupaye", [[ID.sugar, 1, "kg", "set", unsaid(50)]]],
    ]);
  });

  describe("4. a corrected price keeps the quantity from 'oka kilo'", () => {
    cases([["chakkera oka kilo 45 rupayalu kaadu 50 rupayalu", [[ID.sugar, 1, "kg", "set", unsaid(50)]]]]);
  });

  describe("5. a stray unmatched word never takes the item's price", () => {
    cases([
      ["sugar 2 kg pettu 90 rupees", [[ID.sugar, 2, "kg", "set", unsaid(90)]]],
      ["sugar 2 kg brand 90 rupees", [[ID.sugar, 2, "kg", "set", unsaid(90)]]],
    ]);

    it("oil 2 packet good quality 135 rupees (seed catalogue, where 'quality' is a weak match)", async () => {
      const seed = seedCatalogueItems(undefined, 0);
      const idOf = (nameEn: string) => seed.find((item) => item.nameEn === nameEn)?.id;
      const result = await rules.extractOrder({
        text: "oil 2 packet good quality 135 rupees",
        lang: "en",
        catalogue: seed,
      });
      expect(brief(result)[0]).toEqual([idOf("Sunflower Oil"), 2, "packet", "set", unsaid(135)]);
      expect(result.lines.slice(1).every((line) => !("price" in line))).toBe(true);
    });
  });

  describe("6. a total closing an order of several lines is the bill's", () => {
    const twoLines: Row[] = [
      [ID.sugar, 2, "kg", "set", null],
      [ID.oil, 1, "packet", "set", null],
    ];
    cases([
      ["sugar 2 kg, oil 1 packet, total 500 rupees", twoLines],
      ["Sugar 2 kg. Oil 1 packet. Total 500 rupees.", twoLines],
      ["cheeni 2 kilo tel 1 packet kul 500 rupaye", twoLines],
      ["oil 1 packet, total 500 rupees", [[ID.oil, 1, "packet", "set", forLine(500)]]],
    ]);
  });

  describe("7. 'N rupees ka' buys N rupees' worth of the item after it", () => {
    cases([
      [
        "sugar 2 kg 90 rupees aur 100 rupees ka jeera",
        [
          [ID.sugar, 2, "kg", "set", unsaid(90)],
          [ID.jeera, null, null, "set", forLine(100)],
        ],
      ],
      ["100 rupees ki sugar", [[ID.sugar, null, null, "set", forLine(100)]]],
      ["100 rupayalaki chakkera", [[ID.sugar, null, null, "set", forLine(100)]]],
      ["100 రూపాయలకి చక్కెర", [[ID.sugar, null, null, "set", forLine(100)]]],
    ]);
  });

  describe("8. typed multiplication multiplies the quantity; '= N' is the line total", () => {
    cases([
      ["Oil 1L x 2 = 270", [[ID.oil, 2, "l", "set", forLine(270)]]],
      ["Oil 1 packet x 2 = 270", [[ID.oil, 2, "packet", "set", forLine(270)]]],
      ["Oil 2 packet * 3", [[ID.oil, 6, "packet", "set", null]]],
    ]);
  });

  describe("9. a bare number after a quantity is a price only when it plainly is one", () => {
    cases([
      ["rice 2 kilo 3", [[ID.rice, 3, "kg", "set", null]]],
      ["oil 1 packet 2", [[ID.oil, 2, "packet", "set", null]]],
      ["eggs 1 dozen 2", [[ID.eggs, 2, "dozen", "set", null]]],
      [
        "rice 5 kg 2 dal 1 kg",
        [
          [ID.rice, 2, "kg", "set", null],
          [null, 1, "kg", "set", null],
        ],
      ],
      ["rice 2 kg 28 november", [[ID.rice, 28, "kg", "set", null]]],
      [
        "sugar 1 kg 45 oil 2 packet",
        [
          [ID.sugar, 1, "kg", "set", unsaid(45)],
          [ID.oil, 2, "packet", "set", null],
        ],
      ],
    ]);
  });

  describe("10. digit groups are joined only next to money", () => {
    cases([
      [
        "rice 2,250 g jeera",
        [
          [ID.rice, 2, null, "set", null],
          [ID.jeera, 250, "g", "set", null],
        ],
      ],
      ["sugar 25 kg Rs 1,450", [[ID.sugar, 25, "kg", "set", unsaid(1450)]]],
    ]);
  });

  describe("11. colloquial hundreds inside a price", () => {
    cases([
      ["sugar 2 kg two fifty rupees", [[ID.sugar, 2, "kg", "set", unsaid(250)]]],
      ["chakkera moodu kilolu rendu yabhai rupayalu", [[ID.sugar, 3, "kg", "set", unsaid(250)]]],
      ["sugar 2 kg one fifty rupees", [[ID.sugar, 2, "kg", "set", unsaid(150)]]],
    ]);
  });

  describe("12. 'one unit N' closing a segment is a price per unit; lakh amounts", () => {
    cases([
      ["nune rendu packetlu oka packet 135", [[ID.oil, 2, "packet", "set", perUnit(135, "packet")]]],
      ["tel do packet ek packet 135", [[ID.oil, 2, "packet", "set", perUnit(135, "packet")]]],
      ["biyyam rendu bastalu, oka basta 1450", [[ID.rice, 2, "bag", "set", perUnit(1450, "bag")]]],
      ["ghee 100 kg total oka laksha rupayalu", [[ID.ghee, 100, "kg", "set", forLine(100000)]]],
      ["ghee 100 kg 1 lakh rupees", [[ID.ghee, 100, "kg", "set", unsaid(100000)]]],
    ]);
  });

  describe("14. a price per piece keeps its unit", () => {
    cases([["eggs 1 dozen 6 rupees per piece", [[ID.eggs, 1, "dozen", "set", perUnit(6, "piece")]]]]);
  });

  describe("15. Rs. at the end of a line never joins the next line", () => {
    cases([
      [
        "sugar 2 kg Rs.\noil 1 packet",
        [
          [ID.sugar, 2, "kg", "set", null],
          [ID.oil, 1, "packet", "set", null],
        ],
      ],
    ]);
  });

  describe("16. word-table gaps", () => {
    cases([
      ["cheeni chha kilo", [[ID.sugar, 6, "kg", "set", null]]],
      ["sugar 2 kg ఏభై రూపాయలు", [[ID.sugar, 2, "kg", "set", unsaid(50)]]],
      ["sugar 2 kg vandha rupayalu", [[ID.sugar, 2, "kg", "set", unsaid(100)]]],
      ["ghee 1 kg aidondala rupayalu", [[ID.ghee, 1, "kg", "set", unsaid(500)]]],
      ["ghee 1 kg ఏడొందలు రూపాయలు", [[ID.ghee, 1, "kg", "set", unsaid(700)]]],
      ["sugar 1 kg iravayyidu rupayalu", [[ID.sugar, 1, "kg", "set", unsaid(25)]]],
      ["चीनी 1 किलो अडतीस रुपये", [[ID.sugar, 1, "kg", "set", unsaid(38)]]],
    ]);
  });

  describe("17. a currency sign before the only quantity leaves it the quantity", () => {
    cases([["sugar ₹ 2 kg", [[ID.sugar, 2, "kg", "set", null]]]]);
  });
});

describe("rules provider: a unit and number after the item's own quantity is a price per unit", () => {
  type Row = readonly [number | null, number | null, string | null, string, SaidPrice | null];
  it.each([
    ["oil 10 packets packet 150", [[ID.oil, 10, "packet", "set", perUnit(150, "packet")]]],
    ["toor dal 2 kg 1 kg 140", [[ID.toorDal, 2, "kg", "set", perUnit(140, "kg")]]],
    ["rice 2 bag 1 bag 1450", [[ID.rice, 2, "bag", "set", perUnit(1450, "bag")]]],
    ["nune padi packetlu packet 150", [[ID.oil, 10, "packet", "set", perUnit(150, "packet")]]],
    ["tel das packet ek packet 150", [[ID.oil, 10, "packet", "set", perUnit(150, "packet")]]],
    [
      "oil 10 packets packet 150 sugar 2 kg",
      [
        [ID.oil, 10, "packet", "set", perUnit(150, "packet")],
        [ID.sugar, 2, "kg", "set", null],
      ],
    ],
    // Read as before: no quantity of its own, a correction, a unit after the number, a small number.
    ["oil packet 150", [[ID.oil, 150, "packet", "set", null]]],
    ["sugar 2 kg 1 kg", [[ID.sugar, 1, "kg", "set", null]]],
    ["toor dal 2 kg 1 kg 140 kg", [[ID.toorDal, 140, "kg", "set", null]]],
    ["oil 10 packets packet 5", [[ID.oil, 5, "packet", "set", null]]],
    ["rice 2 kilo no 3 kilo", [[ID.rice, 3, "kg", "set", null]]],
  ] as const satisfies readonly (readonly [string, readonly Row[]])[])("%s", async (text, expected) => {
    expect(brief(await extract(text))).toEqual(expected);
  });
});
