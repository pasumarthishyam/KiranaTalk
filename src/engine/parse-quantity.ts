/**
 * Finds quantities and units in order text (spec 7.5): digits, decimals, fractions (1/2, 1 1/2, ½, 1½),
 * glued forms (1kg, 2kgs, arakilo, kilonnara), the word tables in quantity-words.ts, number-before-unit
 * and unit-before-number ("kilo 2"). `findQuantityPhrases` reports every phrase so the rules provider can
 * segment run-on speech; `parseQuantity` picks the one quantity of a single line.
 */
import { tokenise, type Token } from "./normalise";
import {
  AND_WORDS,
  ARTICLE_ONE,
  ENGLISH_QUANTITY_WORDS,
  HALF_SUFFIXES,
  HINDI_QUANTITY_WORDS,
  NUMBER_ONLY_UNIT_WORDS,
  QUANTITY_MODIFIERS,
  QUANTITY_MULTIPLIERS,
  TELUGU_QUANTITY_WORDS,
  UNIT_WORDS,
  type QuantityWordRow,
} from "./quantity-words";
import type { Unit } from "./types";

const nfc = (word: string): string => word.normalize("NFC");

const WORD_VALUES = new Map<string, number>(
  [TELUGU_QUANTITY_WORDS, HINDI_QUANTITY_WORDS, ENGLISH_QUANTITY_WORDS].flatMap(
    (rows: readonly QuantityWordRow[]) =>
      rows.flatMap((row) => row.words.map((word) => [nfc(word), row.value] as const)),
  ),
);
const MODIFIERS = new Map(
  QUANTITY_MODIFIERS.flatMap((row) => row.words.map((word) => [nfc(word), row] as const)),
);
const MULTIPLIERS = new Map(
  QUANTITY_MULTIPLIERS.flatMap((row) => row.words.map((word) => [nfc(word), row.factor] as const)),
);
const UNITS = new Map(UNIT_WORDS.flatMap((row) => row.words.map((word) => [nfc(word), row] as const)));
const NUMBER_ONLY_UNITS = new Set(NUMBER_ONLY_UNIT_WORDS);
/** Unit words that may be glued to a number word ("arakilo"), longest first so "kilolu" wins over "kilo". */
const GLUABLE_UNITS = [...UNITS.keys()]
  .filter((word) => !NUMBER_ONLY_UNITS.has(word))
  .sort((a, b) => b.length - a.length);
const HALF_SUFFIXES_NFC = HALF_SUFFIXES.map(nfc);
const ARTICLES = new Set(ARTICLE_ONE);
const ANDS = new Set(AND_WORDS);

const GLYPHS: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75 };
const DECIMAL = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
const FRACTION = /^(\d+)\/(\d+)$/;
const GLYPH = /^(\d*)([½¼¾])$/;
const DIGITS = /^\d+$/;
/** A digit quantity glued to letters: 1kg, 2kgs, 1/2kg, 1½kg, 150/kg. */
const GLUED_NUMBER = /^(\d+(?:\.\d+)?|\d*[½¼¾]|\d+\/\d+)(\/?)(\p{L}[\p{L}\p{M}]*)$/u;
/** Dative "per" endings glued to a unit: kiloki, packetku, కిలోకి, ప్యాకెట్కి. */
const PER_SUFFIXES = ["ki", "ku", "కి", "కు"];

export interface QuantityPhrase {
  /** Token range [start, end). */
  start: number;
  end: number;
  /** Already scaled by the unit factor (500 ml = 0.5). Null for a unit said without a number. */
  qty: number | null;
  unit: Unit | null;
}

export interface ParsedQuantity {
  qty: number | null;
  unit: Unit | null;
  /** The text without the quantity and unit tokens. */
  rest: string;
}

/** Value of a digit token: 2, 1.5, 1/2, ½, 1½. */
export function digitValue(key: string): number | null {
  if (DECIMAL.test(key)) return Number(key);
  const fraction = FRACTION.exec(key);
  if (fraction) {
    const denominator = Number(fraction[2]);
    return denominator === 0 ? null : Number(fraction[1]) / denominator;
  }
  const glyph = GLYPH.exec(key);
  if (glyph) return Number(glyph[1] || 0) + (GLYPHS[glyph[2] ?? ""] ?? 0);
  return null;
}

/** Value of a number word, including Telugu "-nnara" compounds (moodunnara = 3.5). */
function wordValue(key: string): number | null {
  const direct = WORD_VALUES.get(key);
  if (direct !== undefined) return direct;
  for (const suffix of HALF_SUFFIXES_NFC) {
    if (key.length <= suffix.length || !key.endsWith(suffix)) continue;
    const base = WORD_VALUES.get(key.slice(0, -suffix.length));
    if (base !== undefined && Number.isInteger(base)) return base + 0.5;
  }
  return null;
}

/** Value of a digit or quantity-word token, or null. */
export const numberValue = (key: string): number | null => digitValue(key) ?? wordValue(key);

/** The unit a word names, with its factor. Single letters ("g", "l") count only next to a number. */
export function unitOf(key: string, touchingNumber = true): { unit: Unit; factor: number } | null {
  if (!touchingNumber && NUMBER_ONLY_UNITS.has(key)) return null;
  return UNITS.get(key) ?? null;
}

/**
 * Splits one token that hides a number and a unit: "1kg", "150/kg", "arakilo", "kilonnara" (1.5 kilo),
 * or a unit and a dative "per" ending: "kiloki" (kilo ki). "150/kg" keeps its slash in the number's raw
 * form and marks the unit `per`, so it still reads as 150 kg where only quantities count.
 */
function splitGlued(token: Token): Token[] {
  const glued = GLUED_NUMBER.exec(token.raw);
  if (glued && unitOf((glued[3] ?? "").toLowerCase())) {
    const [number = "", slash = "", unit = ""] = [glued[1], glued[2], glued[3]];
    return slash === ""
      ? [
          { raw: number, key: number },
          { raw: unit, key: unit.toLowerCase() },
        ]
      : [
          { raw: token.raw, key: number },
          { raw: "", key: unit.toLowerCase(), per: true },
        ];
  }
  if (digitValue(token.key) !== null) return [token];
  const sameLength = token.raw.length === token.key.length;
  for (const suffix of PER_SUFFIXES) {
    const unit = token.key.slice(0, -suffix.length);
    if (!token.key.endsWith(suffix) || unit === "" || NUMBER_ONLY_UNITS.has(unit) || !UNITS.has(unit))
      continue;
    return [
      { raw: sameLength ? token.raw.slice(0, unit.length) : unit, key: unit },
      { raw: sameLength ? token.raw.slice(unit.length) : suffix, key: suffix },
    ];
  }
  for (const unit of GLUABLE_UNITS) {
    if (token.key.length <= unit.length || !token.key.endsWith(unit)) continue;
    const prefix = token.key.slice(0, -unit.length);
    if (wordValue(prefix) === null) continue;
    return [
      { raw: sameLength ? token.raw.slice(0, prefix.length) : prefix, key: prefix },
      { raw: sameLength ? token.raw.slice(prefix.length) : unit, key: unit },
    ];
  }
  for (const suffix of HALF_SUFFIXES_NFC) {
    const unit = token.key.slice(0, -suffix.length);
    if (token.key.endsWith(suffix) && UNITS.get(unit)?.factor === 1) {
      return [
        { raw: token.raw, key: "1.5" },
        { raw: "", key: unit },
      ];
    }
  }
  return [token];
}

/** Tokenises text for quantity reading, splitting glued number-and-unit tokens. */
export function quantityTokens(text: string): Token[] {
  return tokenise(text).flatMap(splitGlued);
}

/** A whole number with an optional mixed fraction ("1 1/2") and "and a half". */
function readBase(keys: readonly string[], at: number): { value: number; end: number } | null {
  const key = keys[at];
  if (key === undefined) return null;
  const value = numberValue(key);
  if (value === null) {
    return ARTICLES.has(key) && unitOf(keys[at + 1] ?? "") ? { value: 1, end: at + 1 } : null;
  }
  let total = value;
  let end = at + 1;
  const next = keys[end];
  const fraction = next === undefined ? null : digitValue(next);
  if (DIGITS.test(key) && next !== undefined && !DECIMAL.test(next) && fraction !== null && fraction < 1) {
    total += fraction;
    end += 1;
  }
  if (ANDS.has(keys[end] ?? "")) {
    if (keys[end + 1] === "half") return { value: total + 0.5, end: end + 2 };
    if (ARTICLES.has(keys[end + 1] ?? "") && keys[end + 2] === "half")
      return { value: total + 0.5, end: end + 3 };
  }
  return { value: total, end };
}

/** Reads a full number at `at`: optional Hindi modifier, base, optional multiplier, optional "a" before a unit. */
function readNumber(keys: readonly string[], at: number): { value: number; end: number } | null {
  const modifier = MODIFIERS.get(keys[at] ?? "");
  const base = readBase(keys, modifier ? at + 1 : at);
  let value: number;
  let end: number;
  if (modifier && base) {
    value = base.value + modifier.offset;
    end = base.end;
  } else if (modifier && modifier.alone !== null) {
    value = modifier.alone;
    end = at + 1;
  } else if (!modifier && base) {
    value = base.value;
    end = base.end;
  } else {
    return null;
  }
  const factor = MULTIPLIERS.get(keys[end] ?? "");
  if (factor !== undefined) {
    value *= factor;
    end += 1;
  }
  if (ARTICLES.has(keys[end] ?? "") && unitOf(keys[end + 1] ?? "")) end += 1;
  return value > 0 ? { value, end } : null;
}

/** Every quantity phrase in the token list, left to right, without overlaps. */
export function findQuantityPhrases(tokens: readonly Token[]): QuantityPhrase[] {
  const keys = tokens.map((token) => token.key);
  const phrases: QuantityPhrase[] = [];
  let at = 0;
  while (at < keys.length) {
    const number = readNumber(keys, at);
    if (number) {
      const unit = unitOf(keys[number.end] ?? "");
      const phrase: QuantityPhrase = {
        start: at,
        end: unit ? number.end + 1 : number.end,
        qty: unit ? number.value * unit.factor : number.value,
        unit: unit?.unit ?? null,
      };
      // "basta moodu packetlu": a unit said alone straight before a number and unit is one quantity,
      // the later number and unit ("biyyam basta rendu" never gets here: basta owns its number).
      const last = phrases.at(-1);
      if (unit && last && last.qty === null && last.end === at)
        phrases[phrases.length - 1] = { ...phrase, start: last.start };
      else phrases.push(phrase);
      at = unit ? number.end + 1 : number.end;
      continue;
    }
    const unit = unitOf(keys[at] ?? "", false);
    if (unit) {
      const after = readNumber(keys, at + 1);
      const ownsNumber = after !== null && !unitOf(keys[after.end] ?? "");
      phrases.push({
        start: at,
        end: ownsNumber ? after.end : at + 1,
        qty: ownsNumber ? after.value * unit.factor : null,
        unit: unit.unit,
      });
      at = ownsNumber ? after.end : at + 1;
      continue;
    }
    at += 1;
  }
  return phrases;
}

/**
 * The quantity of one line: the last phrase with both a number and a unit; otherwise a bare number
 * at the end ("Rice 2") or the start ("2 rice"), plus a unit said on its own. A bare number in the
 * middle is left alone, since it is more likely part of the name.
 */
export function parseQuantity(text: string): ParsedQuantity {
  const tokens = quantityTokens(text);
  const phrases = findQuantityPhrases(tokens);
  const counted = phrases.filter((phrase) => phrase.qty !== null);
  const full = counted.filter((phrase) => phrase.unit !== null).at(-1);
  const bare = full
    ? undefined
    : (counted.find((phrase) => phrase.end === tokens.length) ??
      counted.find((phrase) => phrase.start === 0));
  const unitOnly = full ? undefined : phrases.filter((phrase) => phrase.qty === null).at(-1);
  const chosen = [full, bare, unitOnly].filter((phrase): phrase is QuantityPhrase => phrase !== undefined);
  const used = new Set(
    chosen.flatMap((phrase) => Array.from({ length: phrase.end - phrase.start }, (_, i) => phrase.start + i)),
  );
  return {
    qty: (full ?? bare)?.qty ?? null,
    unit: (full ?? unitOnly)?.unit ?? null,
    rest: tokens
      .filter((token, index) => !used.has(index) && token.raw !== "")
      .map((token) => token.raw)
      .join(" "),
  };
}
