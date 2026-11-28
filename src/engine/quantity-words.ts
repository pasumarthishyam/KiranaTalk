/**
 * Quantity and unit words (spec 7.5), in one place so the owner can proofread them with the retailer.
 * Every word is lowercase; Telugu and Devanagari entries are written as they are typed (NFC).
 * Matching is exact per word, so add spelling variants as new entries rather than relying on folding.
 */
import type { Unit } from "./types";

export interface QuantityWordRow {
  value: number;
  words: readonly string[];
}

/** Telugu: Latin spellings first, then Telugu script. */
export const TELUGU_QUANTITY_WORDS: readonly QuantityWordRow[] = [
  { value: 0.25, words: ["paavu", "pavu", "పావు"] },
  { value: 0.5, words: ["ara", "arra", "అర"] },
  { value: 0.75, words: ["muppaavu", "muppavu", "mupavu", "ముప్పావు"] },
  { value: 1.5, words: ["okatinnara", "okatinara", "okkatinnara", "ఒకటిన్నర"] },
  { value: 2.5, words: ["rendunnara", "rendunara", "రెండున్నర"] },
  { value: 1, words: ["okati", "okkati", "oka", "okka", "okkate", "ఒకటి", "ఒక", "ఒక్క", "ఒక్కటి"] },
  { value: 2, words: ["rendu", "రెండు"] },
  { value: 3, words: ["moodu", "mudu", "మూడు"] },
  { value: 4, words: ["naalugu", "nalugu", "naalgu", "నాలుగు"] },
  { value: 5, words: ["aidu", "aydu", "ayidu", "ఐదు", "అయిదు"] },
  { value: 6, words: ["aaru", "aru", "ఆరు"] },
  { value: 7, words: ["edu", "eedu", "ఏడు"] },
  { value: 8, words: ["enimidi", "enmidi", "enimidhi", "ఎనిమిది"] },
  { value: 9, words: ["tommidi", "thommidi", "tommidhi", "తొమ్మిది"] },
  { value: 10, words: ["padi", "padhi", "పది"] },
];

/** Hindi: Latin spellings first, then Devanagari. */
export const HINDI_QUANTITY_WORDS: readonly QuantityWordRow[] = [
  { value: 0.25, words: ["paav", "pav", "pao", "पाव"] },
  { value: 0.5, words: ["aadha", "adha", "aadhi", "adhi", "aadhe", "आधा", "आधी", "आधे"] },
  { value: 0.75, words: ["pauna", "pona", "पौना"] },
  { value: 1.5, words: ["dedh", "derh", "dhed", "डेढ़", "डेढ"] },
  { value: 2.5, words: ["dhai", "dhaai", "adhai", "adhaai", "ढाई", "अढ़ाई", "अढाई"] },
  { value: 1, words: ["ek", "एक"] },
  { value: 2, words: ["do", "दो"] },
  { value: 3, words: ["teen", "तीन"] },
  { value: 4, words: ["chaar", "char", "चार"] },
  { value: 5, words: ["paanch", "panch", "पांच", "पाँच"] },
  { value: 6, words: ["chhah", "chha", "chhe", "chah", "chhai", "छह", "छः", "छे"] },
  { value: 7, words: ["saat", "sat", "सात"] },
  { value: 8, words: ["aath", "ath", "आठ"] },
  { value: 9, words: ["nau", "नौ"] },
  { value: 10, words: ["das", "dus", "दस"] },
];

export const ENGLISH_QUANTITY_WORDS: readonly QuantityWordRow[] = [
  { value: 0.25, words: ["quarter"] },
  { value: 0.5, words: ["half"] },
  { value: 1, words: ["one"] },
  { value: 2, words: ["two"] },
  { value: 3, words: ["three"] },
  { value: 4, words: ["four"] },
  { value: 5, words: ["five"] },
  { value: 6, words: ["six"] },
  { value: 7, words: ["seven"] },
  { value: 8, words: ["eight"] },
  { value: 9, words: ["nine"] },
  { value: 10, words: ["ten"] },
];

/**
 * Telugu "and a half" suffix glued to a number or unit word: moodunnara = 3.5, kilonnara = 1.5 kilo.
 * okatinnara and rendunnara are also listed above because they are the common ones.
 */
export const HALF_SUFFIXES: readonly string[] = ["nnara", "nara", "న్నర"];

/**
 * Hindi words said before a number. `offset` is added to the number that follows
 * (sawa do = 2.25, saadhe teen = 3.5, paune do = 1.75); `alone` is the value when no number follows.
 */
export const QUANTITY_MODIFIERS: readonly {
  words: readonly string[];
  offset: number;
  alone: number | null;
}[] = [
  { words: ["sawa", "sava", "सवा"], offset: 0.25, alone: 1.25 },
  { words: ["saadhe", "sadhe", "saade", "sade", "साढ़े", "साढे"], offset: 0.5, alone: null },
  { words: ["paune", "pone", "पौने"], offset: -0.25, alone: null },
];

/** Words said after a number that multiply it: dhai sau gram = 250 g, rendu vandala grams = 200 g. */
export const QUANTITY_MULTIPLIERS: readonly { words: readonly string[]; factor: number }[] = [
  { words: ["sau", "सौ", "hundred", "vanda", "vandala", "vandalu", "వంద", "వందల", "వందలు"], factor: 100 },
];

export interface UnitWordRow {
  unit: Unit;
  /** The spoken number is multiplied by this before use: 500 ml = 0.5 l. */
  factor: number;
  words: readonly string[];
}

export const UNIT_WORDS: readonly UnitWordRow[] = [
  {
    unit: "kg",
    factor: 1,
    words: [
      "kg",
      "kgs",
      "kilo",
      "kilos",
      "kilolu",
      "kilogram",
      "kilograms",
      "keji",
      "కిలో",
      "కిలోలు",
      "కేజీ",
      "కేజీలు",
      "किलो",
      "केजी",
    ],
  },
  {
    unit: "g",
    factor: 1,
    words: ["g", "gm", "gms", "gram", "grams", "gramulu", "grm", "గ్రాము", "గ్రాములు", "గ్రాం", "ग्राम"],
  },
  {
    unit: "l",
    factor: 1,
    words: [
      "l",
      "lt",
      "ltr",
      "ltrs",
      "litre",
      "litres",
      "liter",
      "liters",
      "leeter",
      "లీటర్",
      "లీటరు",
      "లీటర్లు",
      "लीटर",
    ],
  },
  { unit: "l", factor: 0.001, words: ["ml", "mls", "millilitre", "milliliter"] },
  {
    unit: "packet",
    factor: 1,
    words: [
      "packet",
      "packets",
      "packetlu",
      "pkt",
      "pkts",
      "pack",
      "packs",
      "paket",
      "paketlu",
      "ప్యాకెట్",
      "ప్యాకెట్లు",
      "పాకెట్",
      "పాకెట్లు",
      "पैकेट",
      "पाकेट",
    ],
  },
  {
    unit: "bag",
    factor: 1,
    words: [
      "bag",
      "bags",
      "basta",
      "bastha",
      "bastalu",
      "basthalu",
      "bori",
      "బస్తా",
      "బస్తాలు",
      "बोरी",
      "बोरा",
      "बैग",
    ],
  },
  { unit: "dozen", factor: 1, words: ["dozen", "dozens", "doz", "dzn", "darjan", "డజను", "డజన్", "दर्जन"] },
  { unit: "piece", factor: 1, words: ["piece", "pieces", "pcs", "pc", "పీస్", "पीस"] },
];

/** Single-letter unit words count only when they touch a number ("250 g", "1l"), so "Parle G" stays a name. */
export const NUMBER_ONLY_UNIT_WORDS: readonly string[] = ["g", "l"];

/** English article read as 1 when it comes straight before a unit: "a kilo". */
export const ARTICLE_ONE: readonly string[] = ["a", "an"];

/** English "and a half" after a number: "one and a half kilo". */
export const AND_WORDS: readonly string[] = ["and"];
