import { describe, expect, it } from "vitest";
import { DEMO_EXAMPLES, demoTurn } from "@/components/flow/demo-examples";

const langsOf = (shopLang: "te" | "hi" | "en", turns: number) =>
  Array.from({ length: turns }, (_, turn) => demoTurn(turn, shopLang).lang);

describe("demoTurn", () => {
  it("starts in the shop's language and takes turns in a fixed order", () => {
    expect(langsOf("te", 4)).toEqual(["te", "hi", "en", "te"]);
    expect(langsOf("hi", 4)).toEqual(["hi", "en", "te", "hi"]);
    expect(langsOf("en", 4)).toEqual(["en", "te", "hi", "en"]);
  });

  it("says every item in every language over nine turns, then repeats", () => {
    const seen = new Set(
      Array.from({ length: 9 }, (_, turn) => {
        const { lang, example } = demoTurn(turn, "te");
        return `${lang}:${DEMO_EXAMPLES.indexOf(example)}`;
      }),
    );
    expect(seen.size).toBe(9);
    expect(demoTurn(9, "te")).toEqual(demoTurn(0, "te"));
  });

  it("changes the item from one turn to the next", () => {
    for (let turn = 0; turn < 9; turn++) {
      expect(demoTurn(turn + 1, "hi").example).not.toBe(demoTurn(turn, "hi").example);
    }
  });
});
