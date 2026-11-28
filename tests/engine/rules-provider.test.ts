import { describe, expect, it } from "vitest";
import { createRulesProvider } from "@/engine/rules-provider";
import type { ExtractResult, Lang } from "@/engine/types";
import { CATALOGUE, ID } from "./fixtures";

const rules = createRulesProvider();
const extract = (text: string, lang: Lang = "en") => rules.extractOrder({ text, lang, catalogue: CATALOGUE });
const lines = (result: ExtractResult) =>
  result.lines.map((line) => [line.itemId, line.qty, line.unit, line.action]);

describe("rules provider: extractOrder", () => {
  it("is named rules", () => {
    expect(rules.name).toBe("rules");
  });

  it("maps the real typed list from spec 7.4", async () => {
    const text = [
      "Rice 2",
      "Oil",
      "Batani 6",
      "Chinthapandu 1 1/2",
      "Chana pow 1/2",
      "Tasting 1kg",
      "Yendi mirchi 1/4",
      "Menthi 1",
      "Milmaker 2",
    ].join("\n");
    const result = await extract(text);
    expect(result.relativeToUsual).toBe(false);
    expect(result.unmatched).toEqual([]);
    expect(lines(result)).toEqual([
      [ID.rice, 2, null, "set"],
      [ID.oil, null, null, "set"],
      [ID.batani, 6, null, "set"],
      [ID.tamarind, 1.5, null, "set"],
      [ID.besan, 0.5, null, "set"],
      [ID.tastingSalt, 1, "kg", "set"],
      [ID.redChilli, 0.25, null, "set"],
      [ID.fenugreek, 1, null, "set"],
      [ID.mealMaker, 2, null, "set"],
    ]);
    expect(result.lines[3]?.heard).toBe("Chinthapandu 1 1/2");
  });

  it("ignores greetings and small talk", async () => {
    const result = await extract(
      "Namaste anna, ela unnaru? Biyyam 10 kilolu, kandi pappu 2 kilolu. Thank you sir!",
      "te",
    );
    expect(lines(result)).toEqual([
      [ID.rice, 10, "kg", "set"],
      [ID.toorDal, 2, "kg", "set"],
    ]);
    expect(result.unmatched).toEqual([]);
  });

  it("keeps the last quantity when one is corrected mid-speech", async () => {
    expect(lines(await extract("rice 2 kilo, no, 3 kilo"))).toEqual([[ID.rice, 3, "kg", "set"]]);
    expect(lines(await extract("rice 2 kilo no 3 kilo sugar 1 kilo"))).toEqual([
      [ID.rice, 3, "kg", "set"],
      [ID.sugar, 1, "kg", "set"],
    ]);
    expect(lines(await extract("biyyam rendu kilolu kaadu moodu kilolu"))).toEqual([
      [ID.rice, 3, "kg", "set"],
    ]);
  });

  it("keeps the last quantity when the same item is said twice, at its first position", async () => {
    expect(lines(await extract("sugar 2 kilo, oil 1 packet, sugar 5 kilo"))).toEqual([
      [ID.sugar, 5, "kg", "set"],
      [ID.oil, 1, "packet", "set"],
    ]);
    expect(lines(await extract("sugar 2 kilo, sugar"))).toEqual([[ID.sugar, 2, "kg", "set"]]);
  });

  it("reads a Telugu-script order and keeps the heard words in Telugu", async () => {
    const result = await extract("బియ్యం పది కిలోలు, కంది పప్పు రెండు కిలోలు, నూనె ఐదు ప్యాకెట్లు, ఉప్పు", "te");
    expect(lines(result)).toEqual([
      [ID.rice, 10, "kg", "set"],
      [ID.toorDal, 2, "kg", "set"],
      [ID.oil, 5, "packet", "set"],
      [ID.salt, null, null, "set"],
    ]);
    expect(result.lines[1]?.heard).toBe("కంది పప్పు రెండు కిలోలు");
  });

  it("reads a Hindi-script order in either word order", async () => {
    const result = await extract("दो किलो चावल, एक किलो अरहर दाल, तेल तीन पैकेट, डेढ़ किलो चीनी", "hi");
    expect(lines(result)).toEqual([
      [ID.rice, 2, "kg", "set"],
      [ID.toorDal, 1, "kg", "set"],
      [ID.oil, 3, "packet", "set"],
      [ID.sugar, 1.5, "kg", "set"],
    ]);
  });

  it("segments a run-on Telugu transcript with no separators", async () => {
    const result = await extract(
      "anna biyyam padi kilolu kandi pappu rendu kilolu nune aidu packets sompu pavu kilo inka uppu",
      "te",
    );
    expect(lines(result)).toEqual([
      [ID.rice, 10, "kg", "set"],
      [ID.toorDal, 2, "kg", "set"],
      [ID.oil, 5, "packet", "set"],
      [ID.fennel, 0.25, "kg", "set"],
      [ID.salt, null, null, "set"],
    ]);
  });

  it("segments a run-on Hindi transcript that puts the quantity first", async () => {
    const result = await extract("bhaiya do kilo chawal ek kilo arhar dal aur teen packet tel de do", "hi");
    expect(lines(result)).toEqual([
      [ID.rice, 2, "kg", "set"],
      [ID.toorDal, 1, "kg", "set"],
      [ID.oil, 3, "packet", "set"],
    ]);
  });

  it.each([
    "same as yesterday",
    "Same as yesterday please",
    "kal jaisa",
    "कल जैसा",
    "ninnati lage",
    "నిన్నటి లాగే",
    "నిన్నటి ఆర్డర్ పంపండి",
    "repeat order",
  ])("detects a repeat of the usual order: %s", async (text) => {
    const result = await extract(text);
    expect(result.relativeToUsual).toBe(true);
    expect(result.lines).toEqual([]);
    expect(result.unmatched).toEqual([]);
  });

  it("reads 'same as yesterday, rice one, no meal maker' as changes to the usual list", async () => {
    const result = await extract("same as yesterday, rice one, no meal maker");
    expect(result.relativeToUsual).toBe(true);
    expect(lines(result)).toEqual([
      [ID.rice, 1, null, "set"],
      [ID.mealMaker, null, null, "remove"],
    ]);
    const runOn = await extract("same as yesterday rice one no meal maker");
    expect(lines(runOn)).toEqual(lines(result));
  });

  it.each([
    ["oil vaddu", ID.oil, "remove"],
    ["నూనె వద్దు", ID.oil, "remove"],
    ["chawal nahi", ID.rice, "remove"],
    ["चावल नहीं", ID.rice, "remove"],
    ["tel mat dena", ID.oil, "remove"],
    ["oil theeseyi", ID.oil, "remove"],
    ["నూనె తీసేయి", ID.oil, "remove"],
    ["cancel sugar", ID.sugar, "remove"],
    ["sompu add cheyyi", ID.fennel, "add"],
    ["సోంపు కలపండి", ID.fennel, "add"],
    ["saunf jodo", ID.fennel, "add"],
    ["add sugar", ID.sugar, "add"],
  ] as const)("reads add and remove words: %s", async (text, itemId, action) => {
    expect(lines(await extract(text))).toEqual([[itemId, null, null, action]]);
  });

  it("keeps unknown words for the retailer instead of guessing", async () => {
    const result = await extract("Palukul 2\nSealar\nMtr 1\nrice 2");
    expect(lines(result)).toEqual([
      [null, 2, null, "set"],
      [null, 1, null, "set"],
      [ID.rice, 2, null, "set"],
    ]);
    expect(result.lines[0]?.heard).toBe("Palukul 2");
    expect(result.unmatched).toEqual(["Sealar"]);
  });
});

describe("rules provider: interpretFix", () => {
  const draft = [
    { itemId: ID.rice, heardText: "rice 2", qtyMilli: 2000, unit: "kg" as const },
    { itemId: ID.oil, heardText: "oil", qtyMilli: 1000, unit: "packet" as const },
    { itemId: ID.toorDal, heardText: "kandi pappu 1", qtyMilli: 1000, unit: "kg" as const },
  ];
  const fix = (text: string) => rules.interpretFix({ text, lang: "te", catalogue: CATALOGUE, draft });

  it("reads the four kinds of fix", async () => {
    expect(await fix("rice okati")).toEqual([
      { op: "set_qty", itemId: ID.rice, qty: 1, unit: null, heard: "rice okati" },
    ]);
    expect(await fix("sompu add cheyyi")).toEqual([
      { op: "add", itemId: ID.fennel, qty: null, unit: null, heard: "sompu add", confidence: 1 },
    ]);
    expect(await fix("oil theeseyi")).toEqual([{ op: "remove", itemId: ID.oil, heard: "oil theeseyi" }]);
    expect(await fix("pappu rate 150")).toEqual([
      { op: "set_rate", itemId: ID.toorDal, ratePaise: 15000, heard: "pappu rate 150" },
    ]);
  });

  it("reads several fixes in one breath and resolves names against the draft first", async () => {
    expect(await fix("biyyam moodu kilolu, sugar 2 kilo, nune vaddu")).toEqual([
      { op: "set_qty", itemId: ID.rice, qty: 3, unit: "kg", heard: "biyyam moodu kilolu" },
      { op: "add", itemId: ID.sugar, qty: 2, unit: "kg", heard: "sugar 2 kilo", confidence: 1 },
      { op: "remove", itemId: ID.oil, heard: "nune vaddu" },
    ]);
    // "pappu" alone would be toor dal anyway; the draft's own heard words also resolve.
    expect(await fix("kandi pappu 3")).toEqual([
      { op: "set_qty", itemId: ID.toorDal, qty: 3, unit: null, heard: "kandi pappu 3" },
    ]);
  });

  it("reads a price said with a currency word as a rate, never a quantity", async () => {
    expect(await fix("pappu 150 rupees")).toEqual([
      { op: "set_rate", itemId: ID.toorDal, ratePaise: 15000, heard: "pappu 150 rupees" },
    ]);
    expect(await fix("₹150 pappu")).toEqual([
      { op: "set_rate", itemId: ID.toorDal, ratePaise: 15000, heard: "Rs 150 pappu" },
    ]);
  });

  it("reads a per word as a rate too", async () => {
    expect(await fix("pappu kiloki 150")).toEqual([
      { op: "set_rate", itemId: ID.toorDal, ratePaise: 15000, heard: "pappu kilo ki 150" },
    ]);
    expect(await fix("pappu 150 per kg")).toEqual([
      { op: "set_rate", itemId: ID.toorDal, ratePaise: 15000, heard: "pappu 150 per kg" },
    ]);
    expect(await fix("pappu 150/kg")).toEqual([
      { op: "set_rate", itemId: ID.toorDal, ratePaise: 15000, heard: "pappu 150/kg" },
    ]);
  });

  it("keeps a quantity said with its unit beside a price as its own fix", async () => {
    expect(await fix("rice 2 kilo 100 rupees")).toEqual([
      { op: "set_qty", itemId: ID.rice, qty: 2, unit: "kg", heard: "rice 2 kilo 100 rupees" },
      { op: "set_rate", itemId: ID.rice, ratePaise: 10000, heard: "rice 2 kilo 100 rupees" },
    ]);
  });
});

describe("rules provider: extractOrder with prices", () => {
  it("attaches a price said after the order to its line", async () => {
    const result = await extract("Lalitha biyyam basta moodu packetlu, oka packet veyyi rupayalu", "te");
    expect(result.lines).toEqual([
      {
        itemId: ID.rice,
        heard: "Lalitha biyyam basta moodu packetlu",
        qty: 3,
        unit: "packet",
        confidence: 1,
        action: "set",
        price: { paise: 100000, basis: "unit", unit: "packet" },
      },
    ]);
    expect(result.unmatched).toEqual([]);
  });

  it("leaves the price key out when no price was said", async () => {
    const result = await extract("rice 2 kilo, sugar 1 kilo");
    expect(result.lines.map((line) => Object.keys(line).includes("price"))).toEqual([false, false]);
  });
});

describe("rules provider: extractRates", () => {
  const rates = (text: string) => rules.extractRates({ text, lang: "te", catalogue: CATALOGUE });

  it("reads item and rate pairs in paise", async () => {
    expect(await rates("pappu 150, oil 135")).toEqual([
      { itemId: ID.toorDal, ratePaise: 15000, unit: null, heard: "pappu 150" },
      { itemId: ID.oil, ratePaise: 13500, unit: null, heard: "oil 135" },
    ]);
  });

  it("accepts a rates prefix, units, currency words and run-on speech", async () => {
    expect(await rates("Rates: kandi pappu kilo 140, sugar ₹45.50 per kg, oil 135 rupees packet")).toEqual([
      { itemId: ID.toorDal, ratePaise: 14000, unit: "kg", heard: "kandi pappu kilo 140" },
      { itemId: ID.sugar, ratePaise: 4550, unit: "kg", heard: "sugar 45.50 per kg" },
      { itemId: ID.oil, ratePaise: 13500, unit: "packet", heard: "oil 135 rupees packet" },
    ]);
    const runOn = await rates("pappu 150 oil 135 sugar 45");
    expect(runOn.map((update) => [update.itemId, update.ratePaise])).toEqual([
      [ID.toorDal, 15000],
      [ID.oil, 13500],
      [ID.sugar, 4500],
    ]);
  });

  it("skips names it cannot match and names without a rate", async () => {
    expect(await rates("palukul 80, sugar")).toEqual([]);
  });
});

describe("rules provider: extractCatalogueItems", () => {
  it("reads onboarding speech, keeping unknown names as new items", async () => {
    const items = await rules.extractCatalogueItems({
      text: "kandi pappu kilo 140, sugar kilo 45, oil packet 135, Palukul kilo 80, dhaniya",
      lang: "te",
      catalogue: CATALOGUE,
    });
    expect(items.map(({ itemId, name, unit, ratePaise }) => ({ itemId, name, unit, ratePaise }))).toEqual([
      { itemId: ID.toorDal, name: "kandi pappu", unit: "kg", ratePaise: 14000 },
      { itemId: ID.sugar, name: "sugar", unit: "kg", ratePaise: 4500 },
      { itemId: ID.oil, name: "oil", unit: "packet", ratePaise: 13500 },
      { itemId: null, name: "Palukul", unit: "kg", ratePaise: 8000 },
      { itemId: ID.dhaniya, name: "dhaniya", unit: null, ratePaise: null },
    ]);
  });
});
