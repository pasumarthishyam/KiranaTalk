/**
 * Splits rate speech into (name, unit, rupees) phrases: "rates: pappu 150, oil packet 135",
 * "kandi pappu kilo 140 sugar kilo 45". A number closes its phrase; units and currency words right
 * after it still belong to it, and the next name word starts a new phrase. When a phrase holds several
 * numbers ("oil 1 litre 135") the last is the rate. Rates are read from digits only.
 */
import { foldToken, type Token } from "./normalise";
import { isCurrencyWord, isFiller, isRateWord } from "./order-words";
import { quantityTokens, unitOf } from "./parse-quantity";
import type { Unit } from "./types";

export interface RatePhrase {
  /** Name words as said, original script. */
  name: string;
  /** Folded name words, for matching. */
  words: string[];
  unit: Unit | null;
  rupees: number | null;
  /** The whole phrase as said. */
  heard: string;
}

const SEPARATORS = /\r?\n|[,;!?।|:]+|(?<!\d)\.|\.(?!\d)/;
const RUPEES = /^(?:rs)?(\d+(?:\.\d+)?)(?:rs)?$/;

/** Every (name, unit, rupees) phrase in rate or onboarding speech, in order. */
export function splitRatePhrases(text: string): RatePhrase[] {
  return text.split(SEPARATORS).flatMap((segment) => phrasesOf(quantityTokens(segment)));
}

function phrasesOf(tokens: Token[]): RatePhrase[] {
  const phrases: RatePhrase[] = [];
  let names: Token[] = [];
  let all: Token[] = [];
  let unit: Unit | null = null;
  let rupees: number | null = null;
  const close = (): void => {
    if (names.length > 0 || rupees !== null) {
      phrases.push({
        name: names.map((token) => token.raw).join(" "),
        words: names.map((token) => foldToken(token.key)),
        unit,
        rupees,
        heard: all
          .map((token) => token.raw)
          .filter((raw) => raw !== "")
          .join(" "),
      });
    }
    names = [];
    all = [];
    unit = null;
    rupees = null;
  };
  for (const token of tokens) {
    const amount = RUPEES.exec(token.key);
    const tokenUnit = unitOf(token.key, rupees !== null);
    if (amount) {
      rupees = Number(amount[1]);
    } else if (tokenUnit) {
      unit = tokenUnit.unit;
    } else if (!isFiller(token.key) && !isRateWord(token.key) && !isCurrencyWord(token.key)) {
      if (rupees !== null) close();
      names.push(token);
    }
    all.push(token);
  }
  close();
  return phrases;
}
