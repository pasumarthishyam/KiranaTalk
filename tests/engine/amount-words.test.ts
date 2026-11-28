import { describe, expect, it } from "vitest";
import {
  ENGLISH_AMOUNT_WORDS,
  FUSED_HUNDRED_WORDS,
  HINDI_AMOUNT_WORDS,
  TELUGU_AMOUNT_WORDS,
  TELUGU_GLUED_TENS,
  readAmount,
} from "@/engine/amount-words";
import { tokenise } from "@/engine/normalise";

/** Reads the whole text as one amount; null when it is not one or words are left over. */
const amountOf = (text: string): number | null => {
  const keys = tokenise(text).map((token) => token.key);
  const read = readAmount(keys, 0);
  return read && read.end === keys.length ? read.value : null;
};

describe("amount word tables", () => {
  it("never gives one word two values", () => {
    const seen = new Map<string, number>();
    for (const row of [
      ...TELUGU_AMOUNT_WORDS,
      ...HINDI_AMOUNT_WORDS,
      ...ENGLISH_AMOUNT_WORDS,
      ...FUSED_HUNDRED_WORDS,
      ...TELUGU_GLUED_TENS,
    ]) {
      for (const word of row.words) {
        const key = word.normalize("NFC");
        expect(seen.get(key) ?? row.value, word).toBe(row.value);
        seen.set(key, row.value);
      }
    }
  });

  it("lists every Hindi number from 1 to 99 in Latin and Devanagari", () => {
    const values = HINDI_AMOUNT_WORDS.map((row) => row.value);
    expect(values).toEqual(Array.from({ length: 99 }, (_, i) => i + 1));
    for (const row of HINDI_AMOUNT_WORDS) {
      expect(
        row.words.some((word) => /^[a-z]+$/.test(word)),
        String(row.value),
      ).toBe(true);
      expect(
        row.words.some((word) => /[ऀ-ॿ]/.test(word)),
        String(row.value),
      ).toBe(true);
    }
  });
});

describe("readAmount: digits", () => {
  it.each([
    ["80", 80],
    ["45.50", 45.5],
    ["1450", 1450],
    ["2 hazaar", 2000],
    ["5 vandalu", 500],
  ])("%s", (text, value) => {
    expect(amountOf(text)).toBe(value);
  });
});

describe("readAmount: Telugu", () => {
  it.each([
    ["padi", 10],
    ["padihenu", 15],
    ["pandommidi", 19],
    ["iravai", 20],
    ["iravai aidu", 25],
    ["muppai", 30],
    ["nalabhai", 40],
    ["yabhai", 50],
    ["aravai", 60],
    ["debbhai", 70],
    ["enabhai", 80],
    ["tombhai tommidi", 99],
    ["vanda", 100],
    ["nooru", 100],
    ["noota yabhai", 150],
    ["noota muppai aidu", 135],
    ["rendu vandalu", 200],
    ["rendu vandala yabhai", 250],
    ["munnooru", 300],
    ["nannooru", 400],
    ["ainooru", 500],
    ["veyyi", 1000],
    ["rendu velu", 2000],
    ["rendu vela aidu vandalu", 2500],
    ["padi velu", 10000],
    ["tombhai tommidi vela tommidi vandala tombhai tommidi", 99999],
    ["ఇరవై", 20],
    ["ఇరవై ఐదు", 25],
    ["యాభై", 50],
    ["నూట ముప్పై ఐదు", 135],
    ["రెండు వందలు", 200],
    ["మున్నూరు", 300],
    ["వెయ్యి", 1000],
    ["వేయి", 1000],
    ["రెండు వేలు", 2000],
    ["మూడు వేల ఐదు వందలు", 3500],
  ])("%s", (text, value) => {
    expect(amountOf(text)).toBe(value);
  });
});

describe("readAmount: Hindi", () => {
  it.each([
    ["gyarah", 11],
    ["pachchis", 25],
    ["chalis", 40],
    ["saath", 60],
    ["assi", 80],
    ["ninyanve", 99],
    ["sau", 100],
    ["ek sau", 100],
    ["ek sau chalis", 140],
    ["do sau", 200],
    ["dedh sau", 150],
    ["dhai sau", 250],
    ["saadhe teen sau", 350],
    ["sawa sau", 125],
    ["paune do sau", 175],
    ["hazaar", 1000],
    ["ek hazaar", 1000],
    ["dedh hazaar", 1500],
    ["dhai hazaar", 2500],
    ["das hazaar paanch sau", 10500],
    ["पचास", 50],
    ["अस्सी", 80],
    ["एक सौ चालीस", 140],
    ["डेढ़ सौ", 150],
    ["ढाई सौ", 250],
    ["हज़ार", 1000],
    ["दो हजार", 2000],
  ])("%s", (text, value) => {
    expect(amountOf(text)).toBe(value);
  });
});

describe("readAmount: English", () => {
  it.each([
    ["eighty", 80],
    ["twenty five", 25],
    ["twenty-five", 25],
    ["nineteen", 19],
    ["hundred", 100],
    ["a hundred", 100],
    ["one hundred and fifty", 150],
    ["two hundred fifty", 250],
    ["a thousand", 1000],
    ["two thousand five hundred", 2500],
    ["ninety nine thousand nine hundred and ninety nine", 99999],
  ])("%s", (text, value) => {
    expect(amountOf(text)).toBe(value);
  });
});

describe("readAmount: colloquial hundreds, lakhs and spelling variants", () => {
  it.each([
    ["two fifty", 250],
    ["one fifty", 150],
    ["two fifty five", 255],
    ["rendu yabhai", 250],
    ["okati padi", 110],
    ["do pachas", 250],
    ["ek lakh", 100_000],
    ["lakh", 100_000],
    ["rendu lakshalu", 200_000],
    ["dedh lakh", 150_000],
    ["oka laksha yabhai velu", 150_000],
    ["एक लाख", 100_000],
    ["ఒక లక్ష", 100_000],
    ["2 lakh", 200_000],
    ["chha", 6],
    ["ఏభై", 50],
    ["vandha", 100],
    ["rendondala", 200],
    ["moodondala", 300],
    ["aidondala", 500],
    ["ఆరొందలు", 600],
    ["ఏడొందలు", 700],
    ["ఎనిమిదొందలు", 800],
    ["తొమ్మిదొందలు", 900],
    ["iravayyidu", 25],
    ["muppairendu", 32],
    ["ఇరవయ్యైదు", 25],
    ["अडतीस", 38],
    ["सडसठ", 67],
  ])("%s", (text, value) => {
    expect(amountOf(text)).toBe(value);
  });
});

describe("readAmount: what is not an amount", () => {
  it.each(["rice", "dedh", "saadhe teen", "velu", "kilo", "half", ""])("%s", (text) => {
    expect(
      readAmount(
        tokenise(text).map((token) => token.key),
        0,
      ),
    ).toBeNull();
  });

  it("stops at the first word that is not part of the amount", () => {
    expect(readAmount(["veyyi", "rupayalu"], 0)).toEqual({ value: 1000, end: 1 });
    expect(readAmount(["ek", "packet"], 0)).toEqual({ value: 1, end: 1 });
    expect(readAmount(["oka", "packet", "noota", "yabhai", "rupayalu"], 2)).toEqual({ value: 150, end: 4 });
  });
});
