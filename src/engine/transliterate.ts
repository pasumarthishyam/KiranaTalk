/**
 * Writes a name in another script, so a shop or buyer typed once in Telugu can be read by someone
 * who has the app in Hindi or English. Rule-based and deliberately plain:
 * - Telugu <-> Devanagari: the two Unicode blocks are laid out alike, so letters move by offset,
 *   with the few that Hindi or Telugu does not use swapped for the nearest one.
 * - Telugu or Devanagari -> Latin: a simple romanisation with no diacritics ("Lakshmi").
 * - Latin is never rewritten: a rule cannot tell which of two Indic letters "t" or "a" stands for,
 *   so a name typed in English stays as typed in every language.
 * A proofread name stored for a language always wins over this (see `localName`).
 */
import type { Lang } from "./types";

export type Script = "telugu" | "devanagari" | "latin";

const TELUGU = 0x0c00;
const DEVANAGARI = 0x0900;

const SCRIPT_OF_LANG: Record<Lang, Script> = { te: "telugu", hi: "devanagari", en: "latin" };

/** Offsets inside an Indic block (the same in both). */
const VIRAMA = 0x4d;
const NUKTA = 0x3c;
const ANUSVARA = 0x02;

function blockOf(code: number): Script | null {
  if (code >= TELUGU && code <= TELUGU + 0x7f) return "telugu";
  if (code >= DEVANAGARI && code <= DEVANAGARI + 0x7f) return "devanagari";
  return null;
}

const offsetOf = (code: number): number => code & 0x7f;
const isConsonant = (offset: number): boolean => offset >= 0x15 && offset <= 0x39;
const isVowelSign = (offset: number): boolean => offset >= 0x3e && offset <= 0x4c;
const isDigit = (offset: number): boolean => offset >= 0x66 && offset <= 0x6f;
/** Devanagari letters written with a built-in nukta (क़ ... य़) and their plain forms. */
const PRECOMPOSED_NUKTA: Record<number, number> = {
  0x58: 0x15,
  0x59: 0x16,
  0x5a: 0x17,
  0x5b: 0x1c,
  0x5c: 0x21,
  0x5d: 0x22,
  0x5e: 0x2b,
  0x5f: 0x2f,
};

/** The script most of the letters in `text` are written in; Latin when there are no Indic letters. */
export function scriptOf(text: string): Script {
  let telugu = 0;
  let devanagari = 0;
  for (const char of text) {
    const block = blockOf(char.codePointAt(0) ?? 0);
    if (block === "telugu") telugu += 1;
    else if (block === "devanagari") devanagari += 1;
  }
  if (telugu === 0 && devanagari === 0) return "latin";
  return telugu >= devanagari ? "telugu" : "devanagari";
}

/** Telugu letters Hindi does not write: short e and o, and the two extra r/l letters. */
const TELUGU_TO_DEVANAGARI: Record<number, number> = {
  0x0e: 0x0f,
  0x12: 0x13,
  0x46: 0x47,
  0x4a: 0x4b,
  0x31: 0x30,
  0x34: 0x33,
};

/** Devanagari letters Telugu does not write: candra e and o, the chandrabindu, ऩ. */
const DEVANAGARI_TO_TELUGU: Record<number, number> = {
  0x01: 0x02,
  0x0d: 0x0e,
  0x11: 0x06,
  0x29: 0x28,
  0x45: 0x46,
  0x49: 0x3e,
};

const WORD_SPLIT = /(\s+)/;

function teluguWordToDevanagari(word: string): string {
  const out: number[] = [];
  for (const char of word) {
    const code = char.codePointAt(0) ?? 0;
    if (blockOf(code) !== "telugu") {
      out.push(code);
      continue;
    }
    const offset = offsetOf(code);
    if (isDigit(offset)) out.push(0x30 + offset - 0x66);
    else out.push(DEVANAGARI + (TELUGU_TO_DEVANAGARI[offset] ?? offset));
  }
  // Hindi does not write the halant that ends a Telugu word ("స్టోర్స్" -> "स्टोर्स").
  while (out.length > 1 && out[out.length - 1] === DEVANAGARI + VIRAMA) out.pop();
  return String.fromCodePoint(...out);
}

function devanagariWordToTelugu(word: string): string {
  const out: number[] = [];
  for (const char of word) {
    const code = char.codePointAt(0) ?? 0;
    if (blockOf(code) !== "devanagari") {
      out.push(code);
      continue;
    }
    let offset = offsetOf(code);
    if (offset === NUKTA) continue;
    if (offset === 0x64 || offset === 0x65) {
      out.push(code);
      continue;
    }
    if (isDigit(offset)) {
      out.push(0x30 + offset - 0x66);
      continue;
    }
    offset = PRECOMPOSED_NUKTA[offset] ?? offset;
    out.push(TELUGU + (DEVANAGARI_TO_TELUGU[offset] ?? offset));
  }
  // A Hindi word ending in a bare consonant is said without the vowel ("स्टोर" is "stor"), which
  // Telugu writes with a halant. A final conjunct keeps its vowel ("मित्र" is "mitra").
  const last = out[out.length - 1];
  const before = out[out.length - 2];
  if (
    out.length > 1 &&
    last !== undefined &&
    blockOf(last) === "telugu" &&
    isConsonant(offsetOf(last)) &&
    before !== TELUGU + VIRAMA
  ) {
    out.push(TELUGU + VIRAMA);
  }
  return String.fromCodePoint(...out);
}

const VOWELS: Record<number, string> = {
  0x05: "a",
  0x06: "a",
  0x07: "i",
  0x08: "i",
  0x09: "u",
  0x0a: "u",
  0x0b: "ri",
  0x0d: "e",
  0x0e: "e",
  0x0f: "e",
  0x10: "ai",
  0x11: "o",
  0x12: "o",
  0x13: "o",
  0x14: "au",
};

const VOWEL_SIGNS: Record<number, string> = {
  0x3e: "a",
  0x3f: "i",
  0x40: "i",
  0x41: "u",
  0x42: "u",
  0x43: "ri",
  0x44: "ri",
  0x45: "e",
  0x46: "e",
  0x47: "e",
  0x48: "ai",
  0x49: "o",
  0x4a: "o",
  0x4b: "o",
  0x4c: "au",
};

const CONSONANTS: Record<number, string> = {
  0x15: "k",
  0x16: "kh",
  0x17: "g",
  0x18: "gh",
  0x19: "ng",
  0x1a: "ch",
  0x1b: "chh",
  0x1c: "j",
  0x1d: "jh",
  0x1e: "ny",
  0x1f: "t",
  0x20: "th",
  0x21: "d",
  0x22: "dh",
  0x23: "n",
  0x24: "t",
  0x25: "th",
  0x26: "d",
  0x27: "dh",
  0x28: "n",
  0x29: "n",
  0x2a: "p",
  0x2b: "ph",
  0x2c: "b",
  0x2d: "bh",
  0x2e: "m",
  0x2f: "y",
  0x30: "r",
  0x31: "r",
  0x32: "l",
  0x33: "l",
  0x34: "l",
  0x35: "v",
  0x36: "sh",
  0x37: "sh",
  0x38: "s",
  0x39: "h",
};

/** Devanagari consonants with a nukta are other sounds: ज़ is z, फ़ is f, ड़ is a flapped r. */
const NUKTA_CONSONANTS: Record<number, string> = {
  0x15: "q",
  0x16: "kh",
  0x17: "g",
  0x1c: "z",
  0x21: "r",
  0x22: "rh",
  0x2b: "f",
  0x2f: "y",
};

const LABIALS = new Set([0x2a, 0x2b, 0x2c, 0x2d, 0x2e]);

interface Letter {
  /** Offset inside the Indic block, or -1 for a character from outside it. */
  offset: number;
  nukta: boolean;
  raw: string;
}

function lettersOf(word: string, script: "telugu" | "devanagari"): Letter[] {
  const letters: Letter[] = [];
  for (const char of word) {
    const code = char.codePointAt(0) ?? 0;
    if (blockOf(code) !== script) {
      letters.push({ offset: -1, nukta: false, raw: char });
      continue;
    }
    const offset = offsetOf(code);
    const previous = letters[letters.length - 1];
    if (offset === NUKTA) {
      if (previous) previous.nukta = true;
      continue;
    }
    const plain = script === "devanagari" ? PRECOMPOSED_NUKTA[offset] : undefined;
    if (plain !== undefined) letters.push({ offset: plain, nukta: true, raw: char });
    else letters.push({ offset, nukta: false, raw: char });
  }
  return letters;
}

function indicWordToLatin(word: string, script: "telugu" | "devanagari"): string {
  const letters = lettersOf(word, script);
  let out = "";
  letters.forEach((letter, index) => {
    const { offset } = letter;
    const next = letters[index + 1];
    if (offset < 0) {
      out += letter.raw;
    } else if (isDigit(offset)) {
      out += String(offset - 0x66);
    } else if (isConsonant(offset)) {
      // In Telugu ఫ is nearly always the f of a borrowed word (టిఫిన్, ఫోన్).
      const telugu_f = script === "telugu" && offset === 0x2b;
      out += letter.nukta ? (NUKTA_CONSONANTS[offset] ?? "") : telugu_f ? "f" : (CONSONANTS[offset] ?? "");
      const followed = next !== undefined && next.offset >= 0;
      if (followed && (isVowelSign(next.offset) || next.offset === VIRAMA)) return;
      // The vowel built into a consonant. Hindi drops it at the end of a word ("राम" is "Ram")
      // unless the word ends in a conjunct ("मित्र" is "Mitra"); Telugu keeps it ("రామ" is "Rama").
      const previous = letters[index - 1];
      const wordEnd = next === undefined;
      const silent = script === "devanagari" && wordEnd && index > 0 && previous?.offset !== VIRAMA;
      if (!silent) out += "a";
    } else if (isVowelSign(offset)) {
      out += VOWEL_SIGNS[offset] ?? "";
    } else if (offset === ANUSVARA || offset === 0x01) {
      const beforeLabial = next !== undefined && LABIALS.has(next.offset);
      out += beforeLabial || next === undefined ? "m" : "n";
    } else if (offset === 0x03) {
      out += "h";
    } else if (offset !== VIRAMA) {
      out += VOWELS[offset] ?? "";
    }
  });
  return out.replace(/^\p{Ll}/u, (first) => first.toUpperCase());
}

function wordTo(word: string, target: Script): string {
  const source = scriptOf(word);
  if (source === "latin" || source === target) return word;
  if (target === "latin") return indicWordToLatin(word, source);
  return source === "telugu" ? teluguWordToDevanagari(word) : devanagariWordToTelugu(word);
}

/**
 * `name` in the script of `lang`, word by word, so a mixed name ("Sri లక్ష్మి Stores") keeps its
 * Latin words. Spaces, digits and punctuation pass through.
 */
export function transliterateName(name: string, lang: Lang): string {
  const target = SCRIPT_OF_LANG[lang];
  return name
    .normalize("NFC")
    .split(WORD_SPLIT)
    .map((part) => (/^\s*$/.test(part) ? part : wordTo(part, target)))
    .join("");
}
