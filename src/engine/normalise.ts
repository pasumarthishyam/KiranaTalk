/**
 * Text normalisation shared by the quantity parser and the item matcher.
 * Every token keeps its original form (`raw`, for `heard`) and a lowercase NFC `key` for lookups.
 * Latin keys can also be folded so common romanisation variants compare equal
 * (pappu / papu / pappoo, chinthapandu / chintapandu); native script is only NFC-normalised.
 */

export interface Token {
  /** As written, with surrounding punctuation trimmed; original case and script. */
  raw: string;
  /** NFC lowercase form used for every lookup. */
  key: string;
  /** Set on a unit split from after a slash ("150/kg"): the number before it is a price per that unit. */
  per?: boolean;
}

/** Zero-width characters carry no meaning for matching and would otherwise split Indic words. */
const INVISIBLE = /[​-‍⁠﻿]/g;
/** A dot is kept only inside a number (1.5); a slash only after a digit (1/2, 150/kg). */
const STRAY_DOT = /(?<!\d)\.|\.(?!\d)/g;
const STRAY_SLASH = /(?<!\d)\/|\/(?![\p{L}\p{N}])/gu;
const SEPARATOR = /[^\p{L}\p{M}\p{N}./\s]+/gu;

/** Splits text into tokens on whitespace and punctuation, NFC-normalised. */
export function tokenise(text: string): Token[] {
  return text
    .normalize("NFC")
    .replace(INVISIBLE, "")
    .replace(STRAY_DOT, " ")
    .replace(STRAY_SLASH, " ")
    .replace(SEPARATOR, " ")
    .split(/\s+/)
    .filter((raw) => raw.length > 0)
    .map((raw) => ({ raw, key: raw.toLowerCase() }));
}

const LATIN_WORD = /^[a-z]+$/;

/**
 * Folds a lowercase Latin word to a rough phonetic key: ye→e at the start, ee→i, oo→u,
 * aspirates lose their h (th→t, dh→d, chh→ch, sh→s), w→v, z→j, q→k, repeated letters collapse,
 * and one trailing vowel is dropped (final vowel drift: pappu/pappa, mirchi/mirchy).
 * Anything that is not plain Latin letters (digits, Telugu, Devanagari) is returned unchanged.
 */
export function foldToken(key: string): string {
  if (!LATIN_WORD.test(key)) return key;
  const folded = key
    .replace(/^ye/, "e")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/chh/g, "ch")
    .replace(/([tdkgbjps])h/g, "$1")
    .replace(/ck/g, "k")
    .replace(/w/g, "v")
    .replace(/z/g, "j")
    .replace(/q/g, "k")
    .replace(/(.)\1+/g, "$1");
  return folded.length > 3 ? folded.replace(/[aeiouy]$/, "") : folded;
}

/** Tokenises and folds: the form the matcher compares. */
export function foldedTokens(text: string): string[] {
  return tokenise(text).map((token) => foldToken(token.key));
}
