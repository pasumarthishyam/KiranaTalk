import { describe, expect, it } from "vitest";
import { parseQuantity } from "@/engine/parse-quantity";

/** Every row of the spec 7.5 table: [value, Telugu Latin, Telugu script, Hindi Latin, Hindi script]. */
const TABLE: [number, string, string, string, string][] = [
  [0.25, "paavu", "పావు", "paav", "पाव"],
  [0.5, "ara", "అర", "aadha", "आधा"],
  [0.75, "muppaavu", "ముప్పావు", "pauna", "पौना"],
  [1.5, "okatinnara", "ఒకటిన్నర", "dedh", "डेढ़"],
  [2.5, "rendunnara", "రెండున్నర", "dhai", "ढाई"],
  [1, "okati", "ఒకటి", "ek", "एक"],
  [2, "rendu", "రెండు", "do", "दो"],
  [3, "moodu", "మూడు", "teen", "तीन"],
  [4, "naalugu", "నాలుగు", "chaar", "चार"],
  [5, "aidu", "ఐదు", "paanch", "पांच"],
  [6, "aaru", "ఆరు", "chhah", "छह"],
  [7, "edu", "ఏడు", "saat", "सात"],
  [8, "enimidi", "ఎనిమిది", "aath", "आठ"],
  [9, "tommidi", "తొమ్మిది", "nau", "नौ"],
  [10, "padi", "పది", "das", "दस"],
];

describe("parseQuantity: spec 7.5 word table", () => {
  for (const [value, teLatin, teScript, hiLatin, hiScript] of TABLE) {
    it(`reads ${value} in Telugu and Hindi, Latin and native script`, () => {
      expect(parseQuantity(`biyyam ${teLatin} kilo`)).toEqual({ qty: value, unit: "kg", rest: "biyyam" });
      expect(parseQuantity(`బియ్యం ${teScript} కిలోలు`)).toEqual({ qty: value, unit: "kg", rest: "బియ్యం" });
      expect(parseQuantity(`${hiLatin} kilo chawal`)).toEqual({ qty: value, unit: "kg", rest: "chawal" });
      expect(parseQuantity(`${hiScript} किलो चावल`)).toEqual({ qty: value, unit: "kg", rest: "चावल" });
    });
  }
});

describe("parseQuantity: digits and fractions", () => {
  it.each([
    ["Chinthapandu 1 1/2", 1.5, null, "Chinthapandu"],
    ["Tasting 1kg", 1, "kg", "Tasting"],
    ["hing 250 g", 250, "g", "hing"],
    ["Chana pow 1/2", 0.5, null, "Chana pow"],
    ["Yendi mirchi 1/4", 0.25, null, "Yendi mirchi"],
    ["sugar ½", 0.5, null, "sugar"],
    ["sugar ¼ kg", 0.25, "kg", "sugar"],
    ["sugar ¾kg", 0.75, "kg", "sugar"],
    ["dal 1½ kg", 1.5, "kg", "dal"],
    ["dal 1 ½ kg", 1.5, "kg", "dal"],
    ["rice 2kgs", 2, "kg", "rice"],
    ["rice 2.5 KG", 2.5, "kg", "rice"],
    ["oil 500 ml", 0.5, "l", "oil"],
    ["oil 1l", 1, "l", "oil"],
    ["Rice 2", 2, null, "Rice"],
    ["2 rice", 2, null, "rice"],
  ] as const)("%s", (text, qty, unit, rest) => {
    expect(parseQuantity(text)).toEqual({ qty, unit, rest });
  });
});

describe("parseQuantity: words, order and glued forms", () => {
  it.each([
    ["rice kilo 2", 2, "kg", "rice"],
    ["sugar half kilo", 0.5, "kg", "sugar"],
    ["sugar half a kilo", 0.5, "kg", "sugar"],
    ["sugar a kilo", 1, "kg", "sugar"],
    ["sugar one and a half kilo", 1.5, "kg", "sugar"],
    ["pappu arakilo", 0.5, "kg", "pappu"],
    ["పప్పు అరకిలో", 0.5, "kg", "పప్పు"],
    ["pappu pavukilo", 0.25, "kg", "pappu"],
    ["pappu kilonnara", 1.5, "kg", "pappu"],
    ["పప్పు కిలోన్నర", 1.5, "kg", "పప్పు"],
    ["pappu moodunnara kilolu", 3.5, "kg", "pappu"],
    ["sawa kilo cheeni", 1.25, "kg", "cheeni"],
    ["sawa do kilo cheeni", 2.25, "kg", "cheeni"],
    ["saadhe teen kilo atta", 3.5, "kg", "atta"],
    ["paune do kilo atta", 1.75, "kg", "atta"],
    ["dhai sau gram jeera", 250, "g", "jeera"],
    ["eggs rendu dozen", 2, "dozen", "eggs"],
    ["oil packet 3", 3, "packet", "oil"],
    ["oil rendu ప్యాకెట్లు", 2, "packet", "oil"],
    ["rice oka basta", 1, "bag", "rice"],
    ["soap 4 pcs", 4, "piece", "soap"],
    ["oil 2 लीटर", 2, "l", "oil"],
  ] as const)("%s", (text, qty, unit, rest) => {
    expect(parseQuantity(text)).toEqual({ qty, unit, rest });
  });

  it("leaves digits and letters inside names alone", () => {
    expect(parseQuantity("7up 2")).toEqual({ qty: 2, unit: null, rest: "7up" });
    expect(parseQuantity("Parle G 2")).toEqual({ qty: 2, unit: null, rest: "Parle G" });
    expect(parseQuantity("555 soap 3 pieces")).toEqual({ qty: 3, unit: "piece", rest: "555 soap" });
  });

  it("reads a unit said before a number and unit as one quantity, in the later unit", () => {
    expect(parseQuantity("biyyam basta moodu packetlu")).toEqual({ qty: 3, unit: "packet", rest: "biyyam" });
    expect(parseQuantity("బియ్యం బస్తా మూడు ప్యాకెట్లు")).toEqual({ qty: 3, unit: "packet", rest: "బియ్యం" });
    expect(parseQuantity("biyyam basta rendu")).toEqual({ qty: 2, unit: "bag", rest: "biyyam" });
  });

  it("keeps reading glued per forms as quantities where only quantities count", () => {
    expect(parseQuantity("sugar 150/kg")).toEqual({ qty: 150, unit: "kg", rest: "sugar" });
    expect(parseQuantity("pappu kiloki")).toEqual({ qty: null, unit: "kg", rest: "pappu ki" });
    expect(parseQuantity("పప్పు కిలోకి")).toEqual({ qty: null, unit: "kg", rest: "పప్పు కి" });
  });

  it("returns no quantity when none is said, keeping a lone unit", () => {
    expect(parseQuantity("Oil")).toEqual({ qty: null, unit: null, rest: "Oil" });
    expect(parseQuantity("oil packet")).toEqual({ qty: null, unit: "packet", rest: "oil" });
  });
});
