/**
 * Rupee amounts said as words, up to 99,999, in Telugu, Hindi and English, in one place so the owner can
 * proofread them with the retailer. These are read only inside a price phrase (order-prices.ts), never as
 * quantities: "veyyi" (1000) is also the verb "put", and Hindi "saath" (60) also means "with".
 * Every word is lowercase; Telugu and Devanagari entries are written as they are typed (NFC).
 */
import { AND_WORDS, ARTICLE_ONE, QUANTITY_MODIFIERS } from "./quantity-words";

export interface AmountWordRow {
  value: number;
  words: readonly string[];
}

/** Telugu 1 to 19 and the tens. "iravai aidu" (25) is read as a tens word followed by a unit word. */
export const TELUGU_AMOUNT_WORDS: readonly AmountWordRow[] = [
  { value: 1, words: ["okati", "okkati", "oka", "okka", "ఒకటి", "ఒక", "ఒక్క", "ఒక్కటి"] },
  { value: 2, words: ["rendu", "రెండు"] },
  { value: 3, words: ["moodu", "mudu", "మూడు"] },
  { value: 4, words: ["naalugu", "nalugu", "naalgu", "నాలుగు"] },
  { value: 5, words: ["aidu", "aydu", "ayidu", "ఐదు", "అయిదు"] },
  { value: 6, words: ["aaru", "aru", "ఆరు"] },
  { value: 7, words: ["edu", "eedu", "ఏడు"] },
  { value: 8, words: ["enimidi", "enmidi", "enimidhi", "ఎనిమిది"] },
  { value: 9, words: ["tommidi", "thommidi", "tommidhi", "తొమ్మిది"] },
  { value: 10, words: ["padi", "padhi", "పది"] },
  { value: 11, words: ["padakondu", "padhakondu", "పదకొండు"] },
  { value: 12, words: ["pannendu", "panendu", "పన్నెండు"] },
  { value: 13, words: ["padamoodu", "padhamoodu", "padamudu", "పదమూడు"] },
  { value: 14, words: ["padhnalugu", "padnalugu", "padunalugu", "పధ్నాలుగు", "పద్నాలుగు"] },
  { value: 15, words: ["padihenu", "padhihenu", "padihen", "పదిహేను"] },
  { value: 16, words: ["padahaaru", "padaharu", "padhaharu", "పదహారు"] },
  { value: 17, words: ["padihedu", "padhihedu", "పదిహేడు"] },
  { value: 18, words: ["paddenimidi", "padhenimidi", "padenimidi", "పద్దెనిమిది"] },
  { value: 19, words: ["pandommidi", "pandhommidi", "పందొమ్మిది"] },
  { value: 20, words: ["iravai", "iravay", "iruvai", "ఇరవై"] },
  { value: 30, words: ["muppai", "muppay", "muppayi", "muppei", "ముప్పై", "ముప్ఫై"] },
  { value: 40, words: ["nalabhai", "nalabai", "nalubhai", "nalabay", "నలభై"] },
  { value: 50, words: ["yabhai", "yabai", "yaabhai", "yaabai", "ebhai", "యాభై", "యాబై", "ఏభై"] },
  { value: 60, words: ["aravai", "aravay", "అరవై"] },
  { value: 70, words: ["debbhai", "debbai", "debhai", "debbay", "డెబ్బై"] },
  { value: 80, words: ["enabhai", "enabai", "enbhai", "enabay", "ఎనభై", "ఎనబై"] },
  { value: 90, words: ["tombhai", "tombai", "thombhai", "thombai", "తొంభై", "తొంబై"] },
];

/** Hindi 1 to 99: every number has its own word, so the whole table is listed. */
export const HINDI_AMOUNT_WORDS: readonly AmountWordRow[] = [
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
  { value: 11, words: ["gyarah", "gyaarah", "gyara", "ग्यारह"] },
  { value: 12, words: ["barah", "baarah", "bara", "बारह"] },
  { value: 13, words: ["terah", "tera", "तेरह"] },
  { value: 14, words: ["chaudah", "chauda", "चौदह"] },
  { value: 15, words: ["pandrah", "pandra", "पंद्रह", "पन्द्रह"] },
  { value: 16, words: ["solah", "sola", "सोलह"] },
  { value: 17, words: ["satrah", "satra", "सत्रह"] },
  { value: 18, words: ["atharah", "athara", "अठारह"] },
  { value: 19, words: ["unnis", "unees", "उन्नीस"] },
  { value: 20, words: ["bees", "bis", "बीस"] },
  { value: 21, words: ["ikkis", "ikkees", "इक्कीस"] },
  { value: 22, words: ["baais", "bais", "बाईस"] },
  { value: 23, words: ["teis", "teyees", "तेईस"] },
  { value: 24, words: ["chaubis", "chaubees", "चौबीस"] },
  { value: 25, words: ["pachchis", "pachis", "pachees", "पच्चीस"] },
  { value: 26, words: ["chhabbis", "chhabbees", "छब्बीस"] },
  { value: 27, words: ["sattais", "sattaees", "सत्ताईस"] },
  { value: 28, words: ["atthais", "athaees", "अट्ठाईस"] },
  { value: 29, words: ["untis", "unatees", "उनतीस"] },
  { value: 30, words: ["tees", "tis", "तीस"] },
  { value: 31, words: ["ikattis", "iktees", "इकतीस"] },
  { value: 32, words: ["battis", "battees", "बत्तीस"] },
  { value: 33, words: ["taintis", "taintees", "तैंतीस"] },
  { value: 34, words: ["chautis", "chauntees", "चौंतीस"] },
  { value: 35, words: ["paintis", "paintees", "पैंतीस"] },
  { value: 36, words: ["chhattis", "chhattees", "छत्तीस"] },
  { value: 37, words: ["saintis", "saintees", "सैंतीस"] },
  { value: 38, words: ["artis", "adtees", "अड़तीस", "अडतीस"] },
  { value: 39, words: ["untalis", "unchalees", "उनतालीस"] },
  { value: 40, words: ["chalis", "chaalis", "chalees", "चालीस"] },
  { value: 41, words: ["iktalis", "iktalees", "इकतालीस"] },
  { value: 42, words: ["bayalis", "bayalees", "बयालीस"] },
  { value: 43, words: ["tetalis", "taintalees", "तैंतालीस"] },
  { value: 44, words: ["chavalis", "chauvalees", "चवालीस"] },
  { value: 45, words: ["paintalis", "paintalees", "पैंतालीस"] },
  { value: 46, words: ["chhiyalis", "chhiyalees", "छियालीस"] },
  { value: 47, words: ["saintalis", "saintalees", "सैंतालीस"] },
  { value: 48, words: ["artalis", "adtalees", "अड़तालीस", "अडतालीस"] },
  { value: 49, words: ["unchas", "unchaas", "उनचास"] },
  { value: 50, words: ["pachas", "pachaas", "पचास"] },
  { value: 51, words: ["ikyavan", "ikyaavan", "इक्यावन"] },
  { value: 52, words: ["bavan", "baavan", "बावन"] },
  { value: 53, words: ["tirpan", "tirepan", "तिरपन"] },
  { value: 54, words: ["chauvan", "chauvvan", "चौवन"] },
  { value: 55, words: ["pachpan", "पचपन"] },
  { value: 56, words: ["chhappan", "छप्पन"] },
  { value: 57, words: ["sattavan", "sattaavan", "सत्तावन"] },
  { value: 58, words: ["atthavan", "athaavan", "अट्ठावन"] },
  { value: 59, words: ["unsath", "unsaath", "उनसठ"] },
  { value: 60, words: ["saath", "sath", "साठ"] },
  { value: 61, words: ["iksath", "iksaath", "इकसठ"] },
  { value: 62, words: ["basath", "baasath", "बासठ"] },
  { value: 63, words: ["tirsath", "tiresath", "तिरसठ"] },
  { value: 64, words: ["chaunsath", "chausath", "चौंसठ"] },
  { value: 65, words: ["painsath", "paisath", "पैंसठ"] },
  { value: 66, words: ["chhiyasath", "chhiyaasath", "छियासठ"] },
  { value: 67, words: ["sadsath", "sarsath", "सड़सठ", "सडसठ"] },
  { value: 68, words: ["arsath", "adsath", "अड़सठ", "अडसठ"] },
  { value: 69, words: ["unhattar", "unahattar", "उनहत्तर"] },
  { value: 70, words: ["sattar", "sattarr", "सत्तर"] },
  { value: 71, words: ["ikhattar", "ikahattar", "इकहत्तर"] },
  { value: 72, words: ["bahattar", "bahatar", "बहत्तर"] },
  { value: 73, words: ["tihattar", "tihatar", "तिहत्तर"] },
  { value: 74, words: ["chauhattar", "chauhatar", "चौहत्तर"] },
  { value: 75, words: ["pachhattar", "pachattar", "पचहत्तर"] },
  { value: 76, words: ["chhihattar", "chhihatar", "छिहत्तर"] },
  { value: 77, words: ["satattar", "sathattar", "सतहत्तर"] },
  { value: 78, words: ["athattar", "athhattar", "अठहत्तर"] },
  { value: 79, words: ["unasi", "unaasi", "उन्यासी", "उनासी"] },
  { value: 80, words: ["assi", "assee", "अस्सी"] },
  { value: 81, words: ["ikyasi", "ikyaasi", "इक्यासी"] },
  { value: 82, words: ["bayasi", "bayaasi", "बयासी"] },
  { value: 83, words: ["tirasi", "tiraasi", "तिरासी"] },
  { value: 84, words: ["chaurasi", "chauraasi", "चौरासी"] },
  { value: 85, words: ["pachasi", "pachaasi", "पचासी"] },
  { value: 86, words: ["chhiyasi", "chhiyaasi", "छियासी"] },
  { value: 87, words: ["sattasi", "sattaasi", "सत्तासी"] },
  { value: 88, words: ["atthasi", "athaasi", "अट्ठासी"] },
  { value: 89, words: ["navasi", "navaasi", "नवासी"] },
  { value: 90, words: ["nabbe", "nabbey", "नब्बे"] },
  { value: 91, words: ["ikyanve", "ikyaanve", "इक्यानवे"] },
  { value: 92, words: ["banve", "baanve", "बानवे"] },
  { value: 93, words: ["tiranve", "tiraanve", "तिरानवे"] },
  { value: 94, words: ["chauranve", "chauraanve", "चौरानवे"] },
  { value: 95, words: ["pachanve", "pachaanve", "पचानवे"] },
  { value: 96, words: ["chhiyanve", "chhiyaanve", "छियानवे"] },
  { value: 97, words: ["sattanve", "sattaanve", "सत्तानवे"] },
  { value: 98, words: ["atthanve", "athaanve", "अट्ठानवे"] },
  { value: 99, words: ["ninyanve", "ninyaanve", "निन्यानवे"] },
];

/** English 1 to 19 and the tens. "twenty five" and "twenty-five" are read as a tens word and a unit word. */
export const ENGLISH_AMOUNT_WORDS: readonly AmountWordRow[] = [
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
  { value: 11, words: ["eleven"] },
  { value: 12, words: ["twelve"] },
  { value: 13, words: ["thirteen"] },
  { value: 14, words: ["fourteen"] },
  { value: 15, words: ["fifteen"] },
  { value: 16, words: ["sixteen"] },
  { value: 17, words: ["seventeen"] },
  { value: 18, words: ["eighteen"] },
  { value: 19, words: ["nineteen"] },
  { value: 20, words: ["twenty"] },
  { value: 30, words: ["thirty"] },
  { value: 40, words: ["forty", "fourty"] },
  { value: 50, words: ["fifty"] },
  { value: 60, words: ["sixty"] },
  { value: 70, words: ["seventy"] },
  { value: 80, words: ["eighty"] },
  { value: 90, words: ["ninety"] },
];

/**
 * Hundred words. Said alone they mean 100 ("noota yabhai" = 150, "sau" = 100); after a count they
 * multiply it ("rendu vandala yabhai" = 250, "do sau" = 200, "dhai sau" = 250).
 */
export const HUNDRED_WORDS: readonly string[] = [
  "vanda",
  "vandha",
  "vandalu",
  "vandala",
  "nooru",
  "nuru",
  "noota",
  "nuta",
  "వంద",
  "వందలు",
  "వందల",
  "నూరు",
  "నూట",
  "sau",
  "sow",
  "सौ",
  "hundred",
  "hundreds",
];

/** Telugu hundreds said as one word. */
export const FUSED_HUNDRED_WORDS: readonly AmountWordRow[] = [
  { value: 200, words: ["rendondalu", "rendondala", "rendonda", "రెండొందలు", "రెండొందల"] },
  {
    value: 300,
    words: ["munnooru", "munnuru", "moodondalu", "moodondala", "మున్నూరు", "మూడొందలు", "మూడొందల"],
  },
  {
    value: 400,
    words: ["nannooru", "nannuru", "nalugondalu", "nalugondala", "నన్నూరు", "నాలుగొందలు", "నాలుగొందల"],
  },
  { value: 500, words: ["ainooru", "ainuru", "aidondalu", "aidondala", "ఐనూరు", "ఐదొందలు", "ఐదొందల"] },
  { value: 600, words: ["aarondalu", "aarondala", "ఆరొందలు", "ఆరొందల"] },
  { value: 700, words: ["edondalu", "edondala", "ఏడొందలు", "ఏడొందల"] },
  { value: 800, words: ["enimidondalu", "enimidondala", "ఎనిమిదొందలు", "ఎనిమిదొందల"] },
  { value: 900, words: ["tommidondalu", "tommidondala", "తొమ్మిదొందలు", "తొమ్మిదొందల"] },
];

/** Telugu tens stems and the unit endings they take when said as one word ("iravayyidu" = 25). */
const LATIN_TENS_STEMS: readonly (readonly [number, string])[] = [
  [20, "irav"],
  [30, "mupp"],
  [40, "nalabh"],
  [40, "nalab"],
  [50, "yabh"],
  [50, "yab"],
  [60, "arav"],
  [70, "debbh"],
  [70, "debb"],
  [80, "enabh"],
  [80, "enab"],
  [90, "tombh"],
  [90, "tomb"],
];
const LATIN_UNIT_ENDINGS: readonly (readonly [number, readonly string[]])[] = [
  [1, ["ayyokati", "aiokati"]],
  [2, ["airendu", "ayyirendu"]],
  [3, ["aimoodu", "ayyimoodu"]],
  [4, ["ainalugu", "ainaalugu"]],
  [5, ["ayyidu", "ayyaidu", "aiaidu"]],
  [6, ["ayyaaru", "aiaaru"]],
  [7, ["ayyedu", "aiedu"]],
  [8, ["ayyenimidi", "aienimidi"]],
  [9, ["aitommidi", "ayyitommidi"]],
];
const SCRIPT_TENS_STEMS: readonly (readonly [number, string])[] = [
  [20, "ఇరవ"],
  [30, "ముప్ప"],
  [40, "నలభ"],
  [50, "యాభ"],
  [50, "ఏభ"],
  [60, "అరవ"],
  [70, "డెబ్బ"],
  [80, "ఎనభ"],
  [90, "తొంభ"],
  [90, "తొంబ"],
];
const SCRIPT_UNIT_ENDINGS: readonly (readonly [number, readonly string[]])[] = [
  [1, ["య్యొకటి"]],
  [2, ["ైరెండు"]],
  [3, ["ైమూడు"]],
  [4, ["ైనాలుగు"]],
  [5, ["య్యైదు", "ైఐదు"]],
  [6, ["య్యారు"]],
  [7, ["య్యేడు"]],
  [8, ["య్యెనిమిది"]],
  [9, ["ైతొమ్మిది"]],
];

/** Telugu 21 to 99 said as one word by sandhi: "iravayyidu", "muppairendu", "ఇరవయ్యైదు". */
export const TELUGU_GLUED_TENS: readonly AmountWordRow[] = [
  ...LATIN_TENS_STEMS.flatMap(([tens, stem]) =>
    LATIN_UNIT_ENDINGS.map(([unit, endings]) => ({
      value: tens + unit,
      words: endings.map((ending) => stem + ending),
    })),
  ),
  ...SCRIPT_TENS_STEMS.flatMap(([tens, stem]) =>
    SCRIPT_UNIT_ENDINGS.map(([unit, endings]) => ({
      value: tens + unit,
      words: endings.map((ending) => stem + ending),
    })),
  ),
];

/**
 * Thousand words. `alone` words mean 1000 with no count before them ("veyyi rupayalu"); the plural forms
 * only follow a count ("rendu velu" = 2000, "rendu vela aidu vandalu" = 2500).
 */
export const THOUSAND_WORDS: readonly { alone: boolean; words: readonly string[] }[] = [
  {
    alone: true,
    words: ["veyyi", "veyi", "వెయ్యి", "వేయి", "hazaar", "hazar", "hajar", "hajaar", "हज़ार", "हजार", "thousand"],
  },
  { alone: false, words: ["vela", "velu", "veelu", "వేల", "వేలు", "thousands"] },
];

/** Lakh words (100,000). Said alone or after a count: "rendu lakshalu", "dedh lakh". */
export const LAKH_WORDS: readonly string[] = [
  "lakh",
  "lakhs",
  "laakh",
  "lac",
  "lacs",
  "laksha",
  "lakshalu",
  "lakshala",
  "లక్ష",
  "లక్షలు",
  "లక్షల",
  "लाख",
];

/** Hindi fractions said before a hundred or a thousand: "dedh sau" = 150, "dhai hazaar" = 2500. */
export const SCALE_FRACTIONS: readonly AmountWordRow[] = [
  { value: 1.5, words: ["dedh", "derh", "dhed", "डेढ़", "डेढ"] },
  { value: 2.5, words: ["dhai", "dhaai", "adhai", "adhaai", "ढाई", "अढ़ाई", "अढाई"] },
];

const nfc = (word: string): string => word.normalize("NFC");

const SMALL = new Map<string, number>(
  [TELUGU_AMOUNT_WORDS, TELUGU_GLUED_TENS, HINDI_AMOUNT_WORDS, ENGLISH_AMOUNT_WORDS].flatMap((rows) =>
    rows.flatMap((row) => row.words.map((word) => [nfc(word), row.value] as const)),
  ),
);
const HUNDREDS = new Set(HUNDRED_WORDS.map(nfc));
const FUSED = new Map(
  FUSED_HUNDRED_WORDS.flatMap((row) => row.words.map((word) => [nfc(word), row.value] as const)),
);
const THOUSANDS = new Map(
  THOUSAND_WORDS.flatMap((row) => row.words.map((word) => [nfc(word), row.alone] as const)),
);
const LAKHS = new Set(LAKH_WORDS.map(nfc));
const FRACTIONS = new Map(
  SCALE_FRACTIONS.flatMap((row) => row.words.map((word) => [nfc(word), row.value] as const)),
);
const MODIFIERS = new Map(
  QUANTITY_MODIFIERS.flatMap((row) => row.words.map((word) => [nfc(word), row] as const)),
);
const ARTICLES = new Set(ARTICLE_ONE);
const ANDS = new Set(AND_WORDS);
const DIGITS = /^\d+(?:\.\d+)?$/;

export interface AmountRead {
  value: number;
  /** Index just past the last word read. */
  end: number;
}

const isTens = (value: number | undefined): boolean =>
  value !== undefined && value >= 10 && value <= 90 && value % 10 === 0;

/** 1 to 99: one word, or a tens word followed by a unit word ("iravai aidu", "twenty five"). */
function readSmall(keys: readonly string[], at: number): AmountRead | null {
  const value = SMALL.get(keys[at] ?? "");
  if (value === undefined) return null;
  const next = SMALL.get(keys[at + 1] ?? "");
  if (value >= 20 && isTens(value) && next !== undefined && next < 10)
    return { value: value + next, end: at + 2 };
  return { value, end: at + 1 };
}

/** A count before a hundred or thousand word, which may be a fraction ("dedh", "saadhe teen", "sawa"). */
function readCount(keys: readonly string[], at: number): AmountRead | null {
  const key = keys[at] ?? "";
  const fraction = FRACTIONS.get(key);
  if (fraction !== undefined) return { value: fraction, end: at + 1 };
  const modifier = MODIFIERS.get(key);
  if (modifier) {
    const base = readSmall(keys, at + 1);
    if (base) return { value: base.value + modifier.offset, end: base.end };
    return modifier.alone === null ? null : { value: modifier.alone, end: at + 1 };
  }
  const next = keys[at + 1] ?? "";
  if (ARTICLES.has(key) && (HUNDREDS.has(next) || THOUSANDS.has(next) || LAKHS.has(next)))
    return { value: 1, end: at + 1 };
  return readSmall(keys, at);
}

/**
 * Up to 999: an optional hundreds part, then an optional 1 to 99 (with English "and" between). A unit
 * word straight before a tens word is the colloquial hundreds: "two fifty" = 250, "rendu yabhai" = 250.
 */
function readBelowThousand(keys: readonly string[], at: number): AmountRead | null {
  let hundreds: AmountRead | null = null;
  const fused = FUSED.get(keys[at] ?? "");
  const count = readCount(keys, at);
  const single = SMALL.get(keys[at] ?? "");
  if (fused !== undefined) hundreds = { value: fused, end: at + 1 };
  else if (count && HUNDREDS.has(keys[count.end] ?? ""))
    hundreds = { value: count.value * 100, end: count.end + 1 };
  else if (HUNDREDS.has(keys[at] ?? "")) hundreds = { value: 100, end: at + 1 };
  else if (single !== undefined && single < 10 && isTens(SMALL.get(keys[at + 1] ?? "")))
    hundreds = { value: single * 100, end: at + 1 };
  if (!hundreds) return count;
  const afterAnd = ANDS.has(keys[hundreds.end] ?? "") ? hundreds.end + 1 : hundreds.end;
  const rest = readSmall(keys, afterAnd);
  return rest ? { value: hundreds.value + rest.value, end: rest.end } : hundreds;
}

/** `scaled` plus whatever whole amount follows (after an optional "and"); null when not whole. */
function withRest(
  keys: readonly string[],
  scaled: number,
  end: number,
  readRest: (keys: readonly string[], at: number) => AmountRead | null,
): AmountRead | null {
  const afterAnd = ANDS.has(keys[end] ?? "") ? end + 1 : end;
  const rest = readRest(keys, afterAnd);
  const whole = rest !== null && Number.isInteger(rest.value);
  const value = whole ? scaled + rest.value : scaled;
  return Number.isInteger(value) ? { value, end: whole ? rest.end : end } : null;
}

/** Words up to 99,999: [count] thousand word [rest], or below a thousand. */
function readBelowLakh(keys: readonly string[], at: number): AmountRead | null {
  const first = readBelowThousand(keys, at);
  const thousandAt = first ? first.end : at;
  const alone = THOUSANDS.get(keys[thousandAt] ?? "");
  if (alone !== undefined && (first !== null || alone))
    return withRest(keys, (first?.value ?? 1) * 1000, thousandAt + 1, readBelowThousand);
  return first && Number.isInteger(first.value) ? first : null;
}

/**
 * Reads a rupee amount at `at`: digits ("80", "45.50", optionally followed by a hundred, thousand or
 * lakh word, "2 hazaar") or words ("noota muppai aidu", "ek sau chalis", "dedh sau", "veyyi",
 * "rendu lakshalu"). Returns null when no amount starts there, or when the words make no whole number
 * ("dedh" alone).
 */
export function readAmount(keys: readonly string[], at: number): AmountRead | null {
  const key = keys[at];
  if (key === undefined) return null;
  if (DIGITS.test(key)) {
    const value = Number(key);
    const next = keys[at + 1] ?? "";
    if (HUNDREDS.has(next)) return { value: value * 100, end: at + 2 };
    if (THOUSANDS.has(next)) return { value: value * 1000, end: at + 2 };
    if (LAKHS.has(next)) return { value: value * 100_000, end: at + 2 };
    return { value, end: at + 1 };
  }
  const count = readBelowThousand(keys, at);
  const lakhAt = count ? count.end : at;
  if (LAKHS.has(keys[lakhAt] ?? ""))
    return withRest(keys, (count?.value ?? 1) * 100_000, lakhAt + 1, readBelowLakh);
  return readBelowLakh(keys, at);
}
