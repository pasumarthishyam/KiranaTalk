/**
 * Prices said inside an order ("maida 0.5 kg 80 rupees", "oka packet veyyi rupayalu", "kilo ki 150").
 * The parser only copies the said number into paise and records how it was worded (per unit, for the
 * whole line, or unsaid); it never decides the rate or multiplies. Amount words above ten are read
 * only here, inside a phrase that also has a currency, per, rate, each or total word, so "uppu oka
 * packet veyyi" (put one packet of salt) stays an order with no price.
 */
import { rupeesToPaise } from "@/lib/money";
import { readAmount } from "./amount-words";
import type { Token } from "./normalise";
import {
  CURRENCY_WORDS,
  EACH_PHRASES,
  isCurrencyWord,
  isLeadingPerWord,
  isPerWord,
  isPriceOneWord,
  isRateWord,
  isTotalWord,
  isWorthCurrencyWord,
  isWorthParticle,
} from "./order-words";
import { numberValue, quantityTokens, unitOf } from "./parse-quantity";
import { ARTICLE_ONE } from "./quantity-words";
import { MAX_SAID_PAISE, type SaidBasis, type Unit } from "./types";

export interface PricePhrase {
  /** Token range [start, end). */
  start: number;
  end: number;
  rupees: number;
  basis: SaidBasis;
  /** The unit the price was said for, when one was said. */
  unit: Unit | null;
  /** True when "one" was said before the unit ("oka packet veyyi rupayalu"). */
  ofOne: boolean;
  /** "100 rupees ka jeera": the price belongs to the item said after it. */
  forward: boolean;
  /** Said with a total word: the line's total, or the whole bill's when it closes an order of several lines. */
  total: boolean;
  /** The price in paise, or null when it is not usable (zero, or above MAX_SAID_PAISE). */
  paise: number | null;
}

type Shape = Omit<PricePhrase, "start" | "paise" | "forward" | "total"> & {
  forward?: boolean;
  total?: boolean;
};

const RUPEE_SIGN = /₹/g;
const RS_DOT = /\b(rs)\.[ \t]*/gi;
const RS_BEFORE_DIGITS = /\b(rs)(?=\d)/gi;
const RS_AFTER_DIGITS = /(\d)(rs)\b/gi;
const SLASH_DASH = /(\d)\s*\/-/g;
/** "x 2", "× 2", "* 2": the tokeniser drops × and *, so they become the letter x. */
const TIMES = /[ \t]*[×*][ \t]*(?=\d)/g;
/** "= 270" closes a typed line with its total. */
const EQUALS = /[ \t]*=[ \t]*(?=(?:rs[ \t]*)?\d)/gi;
/**
 * "Rs 1,450", "1,00,000 rupees", "1,450/-": a comma between digit groups is not a list separator, but
 * only next to money ("rice 2,250 g jeera" is two items).
 */
const GROUPED = new RegExp(
  String.raw`(?<=\brs[ \t]*)\d{1,3}(?:,\d{2,3})*,\d{3}(?![,\d])|(?<![\d,])\d{1,3}(?:,\d{2,3})*,\d{3}(?![,\d])(?=[ \t]*(?:\/-|(?:${CURRENCY_WORDS.join("|")})(?![\p{L}\p{M}])))`,
  "giu",
);
const ARTICLES = new Set(ARTICLE_ONE);
/** Typed multiplication signs as tokens: × and * are rewritten to "x" by `normaliseMoney`. */
export const TIMES_WORDS: ReadonlySet<string> = new Set(["x"]);

/**
 * Rewrites money notation before the text is split into segments: "₹80" and "Rs.80" become "Rs 80",
 * "80/-" becomes "80 Rs", "Rs 1,450" becomes "Rs 1450", "= 270" becomes "total 270" and "× 2" becomes
 * "x 2". Text with none of these comes back unchanged.
 */
export function normaliseMoney(text: string): string {
  return text
    .replace(RUPEE_SIGN, " Rs ")
    .replace(RS_DOT, "$1 ")
    .replace(RS_BEFORE_DIGITS, "$1 ")
    .replace(RS_AFTER_DIGITS, "$1 $2")
    .replace(GROUPED, (grouped) => grouped.replace(/,/g, ""))
    .replace(SLASH_DASH, "$1 Rs")
    .replace(TIMES, " x ")
    .replace(EQUALS, " total ");
}

/** A said amount in paise, or null when it cannot be a price: zero, negative or above MAX_SAID_PAISE. */
export function saidPaise(rupees: number): number | null {
  const paise = rupeesToPaise(rupees);
  return paise !== null && paise > 0 && paise <= MAX_SAID_PAISE ? paise : null;
}

/** A unit a price can be said for: one with no scaling (ml would need a factor, so it is left out). */
function priceUnit(keys: readonly string[], at: number, touching: boolean): Unit | null {
  const found = unitOf(keys[at] ?? "", touching);
  return found && found.factor === 1 ? found.unit : null;
}

const DIGITS = /^\d+(?:\.\d+)?$/;
/** A per-unit price said with no currency word ("oka packet 135") must be at least this many rupees. */
const MIN_UNMARKED_RUPEES = 10;

/**
 * An amount with its own unit word straight after it and no currency word is a quantity, never a price:
 * "motham moodu packetlu", "each 2 kg", "kilo ka 2 packet".
 */
const quantityAt = (keys: readonly string[], at: number): boolean => unitOf(keys[at] ?? "", true) !== null;

/** True when the token before `at` is a number (an article between counts through: "half a kilo"). */
function followsNumber(keys: readonly string[], at: number): boolean {
  let before = at - 1;
  if (ARTICLES.has(keys[before] ?? "")) before -= 1;
  const key = keys[before];
  if (key === undefined) return false;
  return numberValue(key) !== null || readAmount(keys, before)?.end === before + 1;
}

/** End of an EACH phrase ("each", "har ek") starting at `at`, or -1. */
function eachEnd(keys: readonly string[], at: number): number {
  const phrase = EACH_PHRASES.find((words) => words.every((word, offset) => keys[at + offset] === word));
  return phrase ? at + phrase.length : -1;
}

/**
 * What follows an amount: each, total, or a unit introduced by per, "a", a glued slash, or (after a
 * currency word) nothing; after a currency word, "ka"/"ki" says the amount buys the item after it.
 * Returns null when nothing marks the amount as a price.
 */
function afterAmount(
  tokens: readonly Token[],
  keys: readonly string[],
  at: number,
  rupees: number,
  currency: boolean,
): Shape | null {
  const each = eachEnd(keys, at);
  if (each >= 0) {
    const unit = priceUnit(keys, each, true);
    return { end: unit ? each + 1 : each, rupees, basis: "unit", unit, ofOne: false };
  }
  if (isTotalWord(keys[at] ?? ""))
    return { end: at + 1, rupees, basis: "line", unit: null, ofOne: false, total: true };
  const key = keys[at] ?? "";
  const perUnit = priceUnit(keys, at + 1, true);
  if ((isPerWord(key) || key === "a") && perUnit)
    return { end: at + 2, rupees, basis: "unit", unit: perUnit, ofOne: false };
  if (currency && isWorthParticle(key))
    return { end: at + 1, rupees, basis: "line", unit: null, ofOne: false, forward: true };
  const unit = priceUnit(keys, at, true);
  if (unit && (currency || tokens[at]?.per))
    return { end: at + 1, rupees, basis: "unit", unit, ofOne: false };
  return currency ? { end: at, rupees, basis: "unsaid", unit: null, ofOne: false } : null;
}

/**
 * [ONE] U PER N [CUR], or [ONE] U N CUR: "kg ki 80", "kilo 80 rupayalu", "oka packet veyyi rupayalu".
 * "oka packet 135" closing its segment is a price per packet with no currency word.
 */
function unitFirst(keys: readonly string[], at: number): Shape | null {
  const ofOne = isPriceOneWord(keys[at] ?? "") && priceUnit(keys, at + 1, false) !== null;
  const unitAt = ofOne ? at + 1 : at;
  const unit = priceUnit(keys, unitAt, false);
  // In "moodu packetlu veyyi rupayalu" the unit belongs to the quantity; the price is "veyyi rupayalu".
  if (!unit || followsNumber(keys, at)) return null;
  const linked = isPerWord(keys[unitAt + 1] ?? "") || isRateWord(keys[unitAt + 1] ?? "");
  const amount = readAmount(keys, linked ? unitAt + 2 : unitAt + 1);
  if (!amount) return null;
  const currency = isCurrencyWord(keys[amount.end] ?? "");
  if (!currency && quantityAt(keys, amount.end)) return null;
  const unmarked =
    ofOne &&
    !linked &&
    amount.end === unitAt + 2 &&
    amount.end === keys.length &&
    DIGITS.test(keys[unitAt + 1] ?? "") &&
    amount.value >= MIN_UNMARKED_RUPEES;
  if (!linked && !currency && !unmarked) return null;
  return { end: currency ? amount.end + 1 : amount.end, rupees: amount.value, basis: "unit", unit, ofOne };
}

/** PER U N [CUR]: "per kg 80", "prati kilo 80 rupayalu". */
function perFirst(keys: readonly string[], at: number): Shape | null {
  if (!isLeadingPerWord(keys[at] ?? "")) return null;
  const unit = priceUnit(keys, at + 1, true);
  const amount = unit ? readAmount(keys, at + 2) : null;
  if (!unit || !amount) return null;
  const currency = isCurrencyWord(keys[amount.end] ?? "");
  if (!currency && quantityAt(keys, amount.end)) return null;
  return {
    end: currency ? amount.end + 1 : amount.end,
    rupees: amount.value,
    basis: "unit",
    unit,
    ofOne: false,
  };
}

/** RATE N [CUR] [[PER] U]: "rate 80", "dhara 150 rupayalu", "rate 80 per kg". */
function rateFirst(keys: readonly string[], at: number): Shape | null {
  if (!isRateWord(keys[at] ?? "")) return null;
  const amount = readAmount(keys, at + 1);
  if (!amount) return null;
  let end = isCurrencyWord(keys[amount.end] ?? "") ? amount.end + 1 : amount.end;
  let unit: Unit | null = null;
  if (isPerWord(keys[end] ?? "") && priceUnit(keys, end + 1, true)) {
    unit = priceUnit(keys, end + 1, true);
    end += 2;
  } else if (priceUnit(keys, end, true)) {
    unit = priceUnit(keys, end, true);
    end += 1;
  }
  return { end, rupees: amount.value, basis: "unit", unit, ofOne: false };
}

/** EACH [U] N [CUR] or TOTAL N [CUR]: "okkokkati 1000", "each piece 6 rupees", "motham 400 rupayalu". */
function eachOrTotalFirst(keys: readonly string[], at: number): Shape | null {
  const each = eachEnd(keys, at);
  const total = isTotalWord(keys[at] ?? "");
  if (each < 0 && !total) return null;
  const unit = total ? null : priceUnit(keys, each, true);
  const amount = readAmount(keys, total ? at + 1 : unit ? each + 1 : each);
  if (!amount) return null;
  const currency = isCurrencyWord(keys[amount.end] ?? "");
  if (!currency && quantityAt(keys, amount.end)) return null;
  return {
    end: currency ? amount.end + 1 : amount.end,
    rupees: amount.value,
    basis: total ? "line" : "unit",
    unit,
    ofOne: false,
    total,
  };
}

/** CUR N ...: "Rs 80", "Rs 80 per kg", "Rs 100 ka jeera". */
function currencyFirst(tokens: readonly Token[], keys: readonly string[], at: number): Shape | null {
  if (!isCurrencyWord(keys[at] ?? "")) return null;
  const amount = readAmount(keys, at + 1);
  const shape = amount ? afterAmount(tokens, keys, amount.end, amount.value, true) : null;
  if (!amount || !shape) return null;
  // "sugar ₹ 2 kg": a stray sign before the only "number unit" of the segment leaves it a quantity.
  const bareUnit = shape.unit !== null && shape.end === amount.end + 1 && !tokens[amount.end]?.per;
  const otherNumber = keys.some((key, i) => (i < at || i >= shape.end) && numberValue(key) !== null);
  return bareUnit && !otherNumber ? null : shape;
}

/** N CUR ..., N PER U, N a U, N/U, N each, N total: "80 rupees", "80 per kg", "150/kg", "45 each". */
function numberFirst(tokens: readonly Token[], keys: readonly string[], at: number): Shape | null {
  const amount = readAmount(keys, at);
  if (!amount) return null;
  const after = keys[amount.end] ?? "";
  // "100 rupayalaki chakkera": rupees' worth of the item after it.
  if (isWorthCurrencyWord(after))
    return {
      end: amount.end + 1,
      rupees: amount.value,
      basis: "line",
      unit: null,
      ofOne: false,
      forward: true,
    };
  if (isCurrencyWord(after)) return afterAmount(tokens, keys, amount.end + 1, amount.value, true);
  return afterAmount(tokens, keys, amount.end, amount.value, false);
}

/**
 * Every price phrase in one segment's tokens, left to right, without overlaps. A phrase whose amount
 * is not usable (zero, or too large) is still returned with `paise` null, so its number is never
 * read as a quantity.
 */
export function findPricePhrases(tokens: readonly Token[]): PricePhrase[] {
  const keys = tokens.map((token) => token.key);
  const phrases: PricePhrase[] = [];
  let at = 0;
  while (at < keys.length) {
    // "Oil 1 packet x 2": a number after a times sign multiplies the quantity; it is never a price.
    const shape = TIMES_WORDS.has(keys[at - 1] ?? "")
      ? null
      : (unitFirst(keys, at) ??
        perFirst(keys, at) ??
        rateFirst(keys, at) ??
        eachOrTotalFirst(keys, at) ??
        currencyFirst(tokens, keys, at) ??
        numberFirst(tokens, keys, at));
    if (!shape) {
      at += 1;
      continue;
    }
    phrases.push({
      ...shape,
      forward: shape.forward ?? false,
      total: shape.total ?? false,
      start: at,
      paise: saidPaise(shape.rupees),
    });
    at = shape.end;
  }
  return phrases;
}

/**
 * The words heard for a line without the price said in them: "Palukul 2 packet 50 rupees" is
 * "Palukul 2 packet". A line that matched no item is named by its own words, and its price is
 * not part of the name. Text with no price in it comes back as it was.
 */
export function withoutPriceWords(heard: string, paise: number): string {
  const tokens = quantityTokens(normaliseMoney(heard));
  const priced = new Set<number>();
  for (const phrase of findPricePhrases(tokens)) {
    for (let at = phrase.start; at < phrase.end; at += 1) priced.add(at);
  }
  // A price said as a bare closing number ("Palukul 2 packet 50") has no price phrase of its own.
  const last = tokens.length - 1;
  const closing = tokens[last];
  if (priced.size === 0 && last > 0 && closing && saidPaise(Number(closing.key)) === paise) {
    priced.add(last);
  }
  if (priced.size === 0) return heard;
  const rest = tokens
    .filter((_, at) => !priced.has(at))
    .map((token) => token.raw)
    .filter((raw) => raw !== "")
    .join(" ");
  return rest.trim() === "" ? heard : rest;
}
