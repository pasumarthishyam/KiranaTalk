import { describe, expect, it } from "vitest";
import { matchItem } from "@/engine/match";
import { foldToken, tokenise } from "@/engine/normalise";
import { MIN_MATCH_CONFIDENCE } from "@/engine/types";
import { CATALOGUE, ID } from "./fixtures";

describe("normalise", () => {
  it("folds common romanisation variants to one key", () => {
    expect(foldToken("chinthapandu")).toBe(foldToken("chintapandu"));
    expect(foldToken("pappu")).toBe(foldToken("papu"));
    expect(foldToken("jeera")).toBe(foldToken("jira"));
    expect(foldToken("haldee")).toBe(foldToken("haldi"));
    expect(foldToken("mirchi")).toBe(foldToken("mirchy"));
    expect(foldToken("yendu")).toBe(foldToken("endu"));
  });

  it("strips punctuation, lowercases and NFC-normalises native script", () => {
    expect(tokenise("Rice-2, OIL!").map((token) => token.key)).toEqual(["rice", "2", "oil"]);
    expect(tokenise("1.5 kg.").map((token) => token.key)).toEqual(["1.5", "kg"]);
    const decomposed = "डेढ़";
    expect(tokenise(decomposed)[0]?.key).toBe("डेढ़".normalize("NFC"));
    expect(tokenise("సన్‌ఫ్లవర్")[0]?.key).toBe("సన్ఫ్లవర్");
  });
});

describe("matchItem", () => {
  it.each([
    ["Rice", ID.rice],
    ["Oil", ID.oil],
    ["Batani", ID.batani],
    ["Chinthapandu", ID.tamarind],
    ["chintapandu", ID.tamarind],
    ["Chana pow", ID.besan],
    ["Tasting", ID.tastingSalt],
    ["Yendi mirchi", ID.redChilli],
    ["Menthi", ID.fenugreek],
    ["Milmaker", ID.mealMaker],
    ["meal maker", ID.mealMaker],
    ["kandi papu", ID.toorDal],
    ["pappu", ID.toorDal],
    ["sompu", ID.fennel],
    ["salt", ID.salt],
    ["కంది పప్పు", ID.toorDal],
    ["నూనె", ID.oil],
    ["चावल", ID.rice],
    ["अरहर दाल", ID.toorDal],
  ])("%s", (text, itemId) => {
    const result = matchItem(text, CATALOGUE);
    expect(result.itemId).toBe(itemId);
    expect(result.confidence).toBeGreaterThanOrEqual(MIN_MATCH_CONFIDENCE);
  });

  it("returns null below the confidence floor and never guesses unknown words", () => {
    for (const word of ["Palukul", "Sealar", "Mtr", "xyz"]) {
      const result = matchItem(word, CATALOGUE);
      expect(result.itemId).toBeNull();
      expect(result.confidence).toBeLessThan(MIN_MATCH_CONFIDENCE);
    }
  });

  it("treats a word shared by several items as unsure", () => {
    expect(matchItem("dal", CATALOGUE).itemId).toBeNull();
  });
});
