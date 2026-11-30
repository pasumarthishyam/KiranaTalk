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

describe("rules provider: interpretFix on everyday speech", () => {
  const draft = [
    { itemId: ID.rice, heardText: "rice 2", qtyMilli: 2000, unit: "kg" as const },
    { itemId: ID.sugar, heardText: "sugar", qtyMilli: 1000, unit: "kg" as const },
    { itemId: null, heardText: "MTR Sambar", qtyMilli: 1000, unit: "piece" as const },
    { itemId: null, heardText: "పలుకులు", qtyMilli: 500, unit: "kg" as const },
  ];
  const fix = (text: string) => rules.interpretFix({ text, lang: "te", catalogue: CATALOGUE, draft });

  it("leaves out the words that only ask for the change", async () => {
    expect(await fix("Change rice to five kilos.")).toMatchObject([
      { op: "set_qty", itemId: ID.rice, qty: 5, unit: "kg" },
    ]);
    // "Make" is not Meal Maker.
    expect(await fix("Make the sugar three kilos.")).toMatchObject([
      { op: "set_qty", itemId: ID.sugar, qty: 3, unit: "kg" },
    ]);
    expect(await fix("బియ్యం ఐదు కిలోలు చేయండి.")).toMatchObject([
      { op: "set_qty", itemId: ID.rice, qty: 5, unit: "kg" },
    ]);
    expect(await fix("चावल तीन किलो कर दो।")).toMatchObject([
      { op: "set_qty", itemId: ID.rice, qty: 3, unit: "kg" },
    ]);
  });

  it("reads a rate said in words, in Telugu, Hindi and English", async () => {
    expect(await fix("Change the price of sugar to fifty rupees.")).toMatchObject([
      { op: "set_rate", itemId: ID.sugar, ratePaise: 5000 },
    ]);
    expect(await fix("sugar rate one hundred and forty")).toMatchObject([
      { op: "set_rate", itemId: ID.sugar, ratePaise: 14000 },
    ]);
    expect(await fix("బియ్యం రేటు అరవై రూపాయలు చేయండి.")).toMatchObject([
      { op: "set_rate", itemId: ID.rice, ratePaise: 6000 },
    ]);
    expect(await fix("चावल का रेट पचपन रुपये कर दो।")).toMatchObject([
      { op: "set_rate", itemId: ID.rice, ratePaise: 5500 },
    ]);
    // A number word that is a quantity stays one.
    expect(await fix("rice two kilo")).toMatchObject([{ op: "set_qty", itemId: ID.rice, qty: 2 }]);
  });

  it("reads two fixes joined by a joining word, and keeps a spoken amount whole", async () => {
    expect(await fix("Add one kg of salt and make the sugar rate 48.")).toMatchObject([
      { op: "add", itemId: ID.salt, qty: 1, unit: "kg" },
      { op: "set_rate", itemId: ID.sugar, ratePaise: 4800 },
    ]);
    expect(await fix("चावल तीन किलो कर दो और चीनी हटा दो।")).toMatchObject([
      { op: "set_qty", itemId: ID.rice, qty: 3, unit: "kg" },
      { op: "remove", itemId: ID.sugar },
    ]);
    expect(await fix("remove rice and sugar rate two hundred and ten rupees")).toMatchObject([
      { op: "remove", itemId: ID.rice },
      { op: "set_rate", itemId: ID.sugar, ratePaise: 21000 },
    ]);
  });

  it("changes a line kept as said, found by its name", async () => {
    expect(await fix("MTR Sambar 2 packets")).toEqual([
      {
        op: "set_qty",
        itemId: null,
        lineName: "MTR Sambar",
        qty: 2,
        unit: "packet",
        heard: "MTR Sambar 2 packets",
      },
    ]);
    expect(await fix("MTR Sambar rate 80")).toEqual([
      { op: "set_rate", itemId: null, lineName: "MTR Sambar", ratePaise: 8000, heard: "MTR Sambar rate 80" },
    ]);
    expect(await fix("పలుకులు ధర నూట ముప్పై రూపాయలు చేయండి.")).toMatchObject([
      { op: "set_rate", itemId: null, lineName: "పలుకులు", ratePaise: 13000 },
    ]);
    expect(await fix("పలుకులు 1 kg చేయండి.")).toMatchObject([
      { op: "set_qty", itemId: null, lineName: "పలుకులు", qty: 1, unit: "kg" },
    ]);
    expect(await fix("MTR Sambar theeseyi")).toMatchObject([
      { op: "remove", itemId: null, lineName: "MTR Sambar" },
    ]);
    expect(await fix("add 1 MTR Sambar")).toMatchObject([
      { op: "add", itemId: null, name: "MTR Sambar", qty: 1 },
    ]);
  });

  it("finds a line kept as said when the fix is heard in another script", async () => {
    expect(await fix("Remove palukulu.")).toMatchObject([
      { op: "remove", itemId: null, lineName: "పలుకులు" },
    ]);
    expect(await fix("MTR సాంబార్ రేటు 80")).toMatchObject([
      { op: "set_rate", itemId: null, lineName: "MTR Sambar", ratePaise: 8000 },
    ]);
  });

  it("adds an item that is in no list under its own name", async () => {
    expect(await fix("Add 2 packets of Colgate paste.")).toMatchObject([
      { op: "add", itemId: null, name: "Colgate paste", qty: 2, unit: "packet" },
    ]);
    expect(await fix("మ్యాగీ రెండు ప్యాకెట్లు యాడ్ చేయండి")).toMatchObject([
      { op: "add", itemId: null, name: "మ్యాగీ", qty: 2, unit: "packet" },
    ]);
    expect(await fix("add 2 kg onions at 40 rupees")).toMatchObject([
      { op: "add", itemId: null, name: "onions", qty: 2, unit: "kg" },
    ]);
    // Without "add", unknown words are chatter, whatever quantity comes with them.
    expect(await fix("give him 2 kg more")).toEqual([]);
    expect(await fix("the bill total is 2 kg")).toEqual([]);
    expect(await fix("ఎలా ఉన్నారు?")).toEqual([]);
    expect(await fix("hello, thank you")).toEqual([]);
  });

  it("keeps a number or a connector with 'and' in it whole", async () => {
    expect(await fix("rice one and a half kilo")).toMatchObject([
      { op: "set_qty", itemId: ID.rice, qty: 1.5, unit: "kg" },
    ]);
    expect(await fix("sugar 2 and a half kg")).toMatchObject([
      { op: "set_qty", itemId: ID.sugar, qty: 2.5, unit: "kg" },
    ]);
    expect(await fix("chawal aur ek kilo")).toMatchObject([
      { op: "set_qty", itemId: ID.rice, qty: 1, unit: "kg" },
    ]);
    expect(await fix("cheeni aur do kilo dena")).toMatchObject([
      { op: "set_qty", itemId: ID.sugar, qty: 2, unit: "kg" },
    ]);
  });

  it("reads a rate said in words beside a quantity in digits", async () => {
    expect(await fix("rice 2 kilo two hundred rupees")).toMatchObject([
      { op: "set_qty", itemId: ID.rice, qty: 2, unit: "kg" },
      { op: "set_rate", itemId: ID.rice, ratePaise: 20000 },
    ]);
    expect(await fix("rice rate 2 hundred")).toMatchObject([
      { op: "set_rate", itemId: ID.rice, ratePaise: 20000 },
    ]);
  });

  it("leaves a listed item to the list when a line kept as said only shares a word with it", async () => {
    const withSugarFree = [
      { itemId: ID.rice, heardText: "rice", qtyMilli: 2000, unit: "kg" as const },
      { itemId: null, heardText: "Sugar free", qtyMilli: 1000, unit: "piece" as const },
    ];
    const fixed = (text: string) =>
      rules.interpretFix({ text, lang: "en", catalogue: CATALOGUE, draft: withSugarFree });
    expect(await fixed("sugar 2 kg")).toMatchObject([{ op: "add", itemId: ID.sugar, qty: 2, unit: "kg" }]);
    expect(await fixed("add sugar 2 kg")).toMatchObject([
      { op: "add", itemId: ID.sugar, qty: 2, unit: "kg" },
    ]);
    // Its whole name still reaches the line.
    expect(await fixed("sugar free 3")).toMatchObject([
      { op: "set_qty", itemId: null, lineName: "Sugar free", qty: 3 },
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
