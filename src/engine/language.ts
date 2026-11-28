/**
 * Which language an order was spoken or typed in, so the bill can be written in the same one.
 * Native script decides it at once (Telugu letters mean Telugu, even with English item names mixed
 * in). Text in Latin letters only is judged by its small words: "rendu kilolu" is Telugu,
 * "do kilo chawal" is Hindi, "two kg of rice" is English. When nothing tells them apart
 * ("rice 2, sugar 5") the answer is null and the caller keeps the shop's own language.
 */
import { tokenise } from "./normalise";
import { ENGLISH_QUANTITY_WORDS, HINDI_QUANTITY_WORDS, TELUGU_QUANTITY_WORDS } from "./quantity-words";
import { scriptOf } from "./transliterate";
import type { Lang } from "./types";

const LATIN_WORD = /^[a-z]+$/;

const latin = (rows: readonly { words: readonly string[] }[]): string[] =>
  rows.flatMap((row) => row.words).filter((word) => LATIN_WORD.test(word));

/** Words that only a Telugu speaker writes, in Latin letters. Item names are left out on purpose. */
const TELUGU_MARKERS = new Set([
  ...latin(TELUGU_QUANTITY_WORDS),
  "kilolu",
  "bastalu",
  "basthalu",
  "packetlu",
  "anna",
  "annayya",
  "akka",
  "garu",
  "gaaru",
  "andi",
  "namaskaram",
  "inka",
  "inkaa",
  "kuda",
  "kooda",
  "mariyu",
  "kavali",
  "kaavali",
  "vaddu",
  "oddu",
  "ivvandi",
  "pampandi",
  "pampinchandi",
  "pettandi",
  "cheyyi",
  "cheyyandi",
  "theeseyi",
  "teeseyi",
  "rasukondi",
  "raasukondi",
  "ante",
  "anthe",
  "ee",
  "roju",
  "repu",
  "nunchi",
]);

/** Words that only a Hindi speaker writes, in Latin letters. */
const HINDI_MARKERS = new Set([
  ...latin(HINDI_QUANTITY_WORDS).filter((word) => word !== "do" && word !== "sat"),
  "bhaiya",
  "bhaiyya",
  "bhai",
  "ji",
  "aur",
  "bhi",
  "chahiye",
  "chaiye",
  "nahi",
  "nahin",
  "mat",
  "bhejo",
  "bhejna",
  "bhej",
  "dena",
  "dedo",
  "dijiye",
  "likho",
  "likhiye",
  "karo",
  "kar",
  "hai",
  "hain",
  "aaj",
  "kal",
  "bas",
  "wala",
  "wali",
  "thoda",
]);

/** Words that mark plain English. Unit and item words are shared by all three, so they are left out. */
const ENGLISH_MARKERS = new Set([
  ...latin(ENGLISH_QUANTITY_WORDS),
  "and",
  "please",
  "pls",
  "send",
  "need",
  "want",
  "the",
  "of",
  "with",
  "for",
  "also",
  "thanks",
  "thank",
  "hello",
  "today",
  "tomorrow",
  "add",
  "remove",
  "more",
  "each",
  "kilos",
  "litres",
  "liters",
  "packets",
  "bags",
  "pieces",
]);

/** The language `text` is in, or null when it cannot be told (Latin letters with no telling words). */
export function detectLanguage(text: string): Lang | null {
  let telugu = 0;
  let devanagari = 0;
  const score: Record<Lang, number> = { te: 0, hi: 0, en: 0 };
  for (const token of tokenise(text)) {
    if (/^[\d./]+$/.test(token.key)) continue;
    if (LATIN_WORD.test(token.key)) {
      if (TELUGU_MARKERS.has(token.key)) score.te += 1;
      if (HINDI_MARKERS.has(token.key)) score.hi += 1;
      if (ENGLISH_MARKERS.has(token.key)) score.en += 1;
      continue;
    }
    const script = scriptOf(token.key);
    if (script === "telugu") telugu += 1;
    else if (script === "devanagari") devanagari += 1;
  }
  if (telugu > 0 || devanagari > 0) return telugu >= devanagari ? "te" : "hi";
  const best = Math.max(score.te, score.hi, score.en);
  if (best === 0) return null;
  const leaders = (Object.keys(score) as Lang[]).filter((lang) => score[lang] === best);
  return leaders.length === 1 ? (leaders[0] ?? null) : null;
}
