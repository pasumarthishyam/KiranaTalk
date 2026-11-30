/**
 * Non-quantity words the rules provider listens for: "same as yesterday" phrases, add and remove
 * words, rate words, and filler (greetings, politeness, small talk) that is never an item.
 * Lowercase; Telugu and Devanagari as typed. The owner can proofread these like quantity-words.ts.
 */
import type { LineAction } from "./types";

/** Phrases meaning "repeat the usual order" (spec 7.4). Matched as whole-word sequences. */
export const REPEAT_PHRASES: readonly string[] = [
  // English
  "same as yesterday",
  "same like yesterday",
  "same as last time",
  "same as usual",
  "same order",
  "yesterday order",
  "yesterdays order",
  "repeat order",
  "repeat the order",
  "repeat yesterday",
  "order repeat",
  "usual order",
  // Telugu
  "ninnati lage",
  "ninnati laage",
  "ninnatilage",
  "ninnati laga",
  "ninna lage",
  "ninna laage",
  "ninnati order",
  "ninnati list",
  "eppati lage",
  "eppatilage",
  "నిన్నటి లాగే",
  "నిన్నటిలాగే",
  "నిన్న లాగే",
  "నిన్నటి లాగా",
  "నిన్నటి ఆర్డర్",
  "నిన్నటి లిస్ట్",
  "ఎప్పటి లాగే",
  "ఎప్పటిలాగే",
  "రిపీట్ ఆర్డర్",
  // Hindi
  "kal jaisa",
  "kal jaise",
  "kal jaisi",
  "kal wala",
  "kal vala",
  "kal wali",
  "kal ka order",
  "kal wala order",
  "pichhli baar jaisa",
  "pichli baar jaisa",
  "wahi order",
  "कल जैसा",
  "कल जैसे",
  "कल जैसी",
  "कल वाला",
  "कल वाली",
  "कल का ऑर्डर",
  "पिछली बार जैसा",
  "वही ऑर्डर",
  "रिपीट ऑर्डर",
];

export type ActionDirection = "before" | "after" | "either";

/**
 * Add and remove words. `direction` says where the item usually is: "after" for English
 * ("no meal maker"), "before" for Telugu and Hindi ("oil theeseyi", "chawal nahi"),
 * "either" when both orders are common ("cancel oil", "oil cancel").
 */
export const ACTION_WORDS: readonly {
  action: LineAction;
  direction: ActionDirection;
  words: readonly string[];
}[] = [
  { action: "remove", direction: "after", words: ["no", "remove", "minus", "without"] },
  {
    action: "remove",
    direction: "either",
    // The English words also arrive written in Telugu or Devanagari ("ఆయిల్ రిమూవ్ చేయి").
    words: ["cancel", "delete", "రిమూవ్", "డిలీట్", "క్యాన్సిల్", "रिमूव", "डिलीट", "कैंसिल"],
  },
  {
    action: "remove",
    direction: "before",
    words: [
      "vaddu",
      "vaddhu",
      "vadhu",
      "వద్దు",
      "theeseyi",
      "teeseyi",
      "theesey",
      "teesey",
      "tiseyi",
      "theeseyandi",
      "teeseyandi",
      "theesi",
      "తీసేయి",
      "తీసెయ్",
      "తీసేయండి",
      "nahi",
      "nahin",
      "nai",
      "नहीं",
      "नही",
      "mat",
      "मत",
      "hatao",
      "hata",
      "हटाओ",
      "हटा",
      "nikalo",
      "nikal",
      "निकालो",
      "निकाल",
    ],
  },
  { action: "add", direction: "after", words: ["plus"] },
  { action: "add", direction: "either", words: ["add", "యాడ్", "ఆడ్", "ऐड", "एड"] },
  {
    action: "add",
    direction: "before",
    words: [
      "kalapandi",
      "kalupu",
      "kalapu",
      "kalipi",
      "కలపండి",
      "కలుపు",
      "cherchu",
      "cherchandi",
      "చేర్చు",
      "చేర్చండి",
      "jodo",
      "jod",
      "जोड़ो",
      "जोड़",
    ],
  },
];

/**
 * Hindi verb stems that swallow a following "do" ("give"), so "de do", "hata do" and "jod do"
 * are not read as the number two. The merged token keeps the stem's meaning (filler or action).
 */
export const VERB_STEMS_BEFORE_DO: readonly string[] = [
  "de",
  "bhej",
  "kar",
  "rakh",
  "hata",
  "jod",
  "nikal",
  "दे",
  "भेज",
  "कर",
  "रख",
  "हटा",
  "जोड़",
  "निकाल",
];
export const HINDI_DO: readonly string[] = ["do", "दो"];

/**
 * Words that join two items ("rice 2 kilo aur 3 kilo chini"). A quantity said straight after one
 * belongs to the next item, never corrects the one before. Also listed as filler.
 */
export const CONNECTOR_WORDS: readonly string[] = [
  "and",
  "also",
  "then",
  "next",
  "aur",
  "phir",
  "fir",
  "inka",
  "inkaa",
  "mariyu",
  "kuda",
  "kooda",
  "और",
  "फिर",
  "ఇంకా",
  "మరియు",
  "కూడా",
];

/**
 * Words that only ask for a change in a spoken fix ("change rice to 5 kilos", "sugar rate 50 ga
 * marchu", "चावल तीन किलो बदलो"). They never name an item, so a fix is read without them. Used for
 * fixes only: in an order they are left to the matcher.
 */
export const FIX_REQUEST_WORDS: readonly string[] = [
  // English
  "change",
  "changed",
  "make",
  "set",
  "update",
  "edit",
  "modify",
  "correct",
  "quantity",
  "qty",
  "put",
  "keep",
  "it",
  "its",
  "into",
  "at",
  "from",
  "should",
  "be",
  "instead",
  "now",
  // Telugu
  "marchu",
  "maarchu",
  "marchandi",
  "maarchandi",
  "marchi",
  "cheyali",
  "pettu",
  "ga",
  "gaa",
  "మార్చు",
  "మార్చండి",
  "మార్చి",
  "మార్చాలి",
  "చేయాలి",
  "చెయ్యాలి",
  "చెయ్యండి",
  "చేసేయ్",
  "పెట్టు",
  "గా",
  "చేంజ్",
  "ఛేంజ్",
  "అప్డేట్",
  "క్వాంటిటీ",
  // Hindi
  "badlo",
  "badal",
  "badalo",
  "badaldo",
  "kardo",
  "karna",
  "kijiye",
  "kariye",
  "banao",
  "bana",
  "बदलो",
  "बदल",
  "बदलकर",
  "करना",
  "करदो",
  "कीजिए",
  "करिए",
  "बनाओ",
  "बना",
  "चेंज",
  "अपडेट",
  "क्वांटिटी",
];

/**
 * Words that join two fixes said in one breath ("add 1 kg onions and make the sugar rate 48"). A fix
 * is split at them, unless they sit inside a number ("one hundred and forty").
 */
export const FIX_JOIN_WORDS: readonly string[] = ["and", "aur", "और", "mariyu", "మరియు"];

/** Words that name a rate rather than an item ("pappu rate 150", "rates: ..."). */
export const RATE_WORDS: readonly string[] = [
  "rate",
  "rates",
  "price",
  "prices",
  "dhara",
  "dharalu",
  "ధర",
  "ధరలు",
  "రేటు",
  "రేట్",
  "రేట్లు",
  "bhav",
  "bhaav",
  "daam",
  "keemat",
  "kimat",
  "भाव",
  "दाम",
  "कीमत",
  "रेट",
];

/**
 * Telugu oblique and dative currency forms, which say "this many rupees' worth of" the item after them:
 * "100 rupayalaki chakkera", "100 rupayala chakkera". They are currency words too.
 */
export const WORTH_CURRENCY_WORDS: readonly string[] = [
  "rupayala",
  "rupayalaki",
  "rupayalaku",
  "rupaayala",
  "రూపాయల",
  "రూపాయలకి",
  "రూపాయలకు",
];

/** Currency words around a spoken price ("150 rupees", "Rs 80"). "₹" and "Rs." are rewritten to "Rs" first. */
export const CURRENCY_WORDS: readonly string[] = [
  "rs",
  "inr",
  "rupees",
  "rupee",
  "rupay",
  "rupaye",
  "rupaiye",
  "rupaya",
  "rupaiya",
  "rupya",
  "rupiya",
  "rupiye",
  "roopaye",
  "roopay",
  "rupayalu",
  "rupaayalu",
  "roopayalu",
  "rupayilu",
  "rupai",
  "రూపాయలు",
  "రూపాయి",
  "రూపాయ",
  "రూపాయిలు",
  "రూ",
  "रुपये",
  "रुपए",
  "रुपया",
  "रूपये",
  "रूपए",
  "रूपया",
  "रुपैया",
  "रू",
  "रु",
  ...WORTH_CURRENCY_WORDS,
];

/** Hindi particles after a currency word that say "worth of" the item after them: "100 rupees ka jeera". */
export const WORTH_PARTICLES: readonly string[] = ["ka", "ki", "ke", "kaa", "का", "की", "के"];

/**
 * Words that make a number a price per unit: "80 per kg", "kilo ki 80", "packet ku 135", "kilo ka 60".
 * English "a" counts too, but only in the number-first form "80 a kilo" (order-prices.ts).
 */
export const PER_WORDS: readonly string[] = [
  "per",
  "prati",
  "prathi",
  "har",
  "ki",
  "ku",
  "ka",
  "ke",
  "ko",
  "కి",
  "కు",
  "ప్రతి",
  "का",
  "की",
  "के",
  "को",
  "प्रति",
  "हर",
];

/** PER words that can open a price before its unit: "per kg 80", "prati kilo 80", "har kilo 60". */
export const LEADING_PER_WORDS: readonly string[] = ["per", "prati", "prathi", "har", "ప్రతి", "प्रति", "हर"];

/** Words saying a price is for one of the items: "okkokkati 1000", "45 each", "har ek 50". Whole phrases. */
export const EACH_WORDS: readonly string[] = [
  "each",
  "okkokkati",
  "okkokkatiki",
  "okkokkadi",
  "okkokkadaniki",
  "ఒక్కొక్కటి",
  "ఒక్కొక్కటికి",
  "ఒక్కోటి",
  "har ek",
  "ek ek",
  "हर एक",
  "एक एक",
];

/** Words saying a price is for the whole line: "total 3000", "motham 400 rupayalu". */
export const TOTAL_WORDS: readonly string[] = [
  "total",
  "totally",
  "motham",
  "mottham",
  "motthamu",
  "మొత్తం",
  "kul",
  "कुल",
  "टोटल",
  "టోటల్",
];

/** "one" before a unit in a price per unit: "oka packet veyyi rupayalu", "ek packet hazaar rupaye". */
export const PRICE_ONE_WORDS: readonly string[] = [
  "oka",
  "okka",
  "okati",
  "okkati",
  "ఒక",
  "ఒక్క",
  "ఒకటి",
  "ek",
  "एक",
  "one",
  "a",
  "an",
];

/**
 * Words that mark a spoken correction ("rice 2 kilo no 3 kilo", "sugar 2 kg, kaadu 3"). A bare number
 * after a quantity is never read as a price in a segment that has one.
 */
export const CORRECTION_WORDS: readonly string[] = [
  "no",
  "not",
  "kaadu",
  "kadu",
  "kaadhu",
  "కాదు",
  "nahi",
  "nahin",
  "nai",
  "नहीं",
  "नही",
  "sorry",
  "actually",
  "wait",
  "mean",
  "ante",
  "అంటే",
  "matlab",
  "मतलब",
];

/**
 * Common grocery brand words. An unmatched run of these straight before an item ("Lalitha biyyam",
 * "India Gate basmati") is part of that item's words, not a line of its own. Multi-word brands are
 * listed whole; each of their words counts. Keep this modest: a word here is never reported as unclear.
 */
export const BRAND_WORDS: readonly string[] = [
  "lalitha",
  "lalita",
  "లలిత",
  "india gate",
  "ఇండియా గేట్",
  "इंडिया गेट",
  "daawat",
  "dawat",
  "దావత్",
  "दावत",
  "kohinoor",
  "fortune",
  "ఫార్చూన్",
  "फॉर्च्यून",
  "freedom",
  "ఫ్రీడమ్",
  "gold drop",
  "golddrop",
  "గోల్డ్ డ్రాప్",
  "sundrop",
  "sunpure",
  "saffola",
  "aashirvaad",
  "ashirvad",
  "aashirvad",
  "ఆశీర్వాద్",
  "आशीर्वाद",
  "pillsbury",
  "tata",
  "టాటా",
  "टाटा",
  "patanjali",
  "पतंजलि",
  "everest",
  "aachi",
  "amul",
  "अमूल",
  "brand",
];

/** Greetings, politeness, connectors and small talk. Never part of an item name. */
export const FILLER_WORDS: readonly string[] = [
  // English
  "hello",
  "hi",
  "hey",
  "morning",
  "evening",
  "sir",
  "madam",
  "please",
  "pls",
  "plz",
  "thanks",
  "thank",
  "you",
  "ok",
  "okay",
  "yes",
  "yeah",
  "and",
  "also",
  "then",
  "next",
  "give",
  "send",
  "need",
  "want",
  "i",
  "me",
  "my",
  "we",
  "us",
  "our",
  "the",
  "a",
  "an",
  "with",
  "of",
  "for",
  "to",
  "is",
  "it",
  "this",
  "that",
  "some",
  "today",
  "tomorrow",
  "order",
  "list",
  "how",
  "are",
  "sorry",
  "mean",
  "actually",
  "wait",
  "bro",
  // Telugu (Latin)
  "namaste",
  "namaskaram",
  "namaskaramandi",
  "anna",
  "annayya",
  "akka",
  "amma",
  "garu",
  "gaaru",
  "andi",
  "babu",
  "sare",
  "sari",
  "inka",
  "inkaa",
  "kuda",
  "kooda",
  "mariyu",
  "kavali",
  "kaavali",
  "kavalandi",
  "ivvandi",
  "ivvu",
  "pampandi",
  "pampu",
  "pampinchandi",
  "pettandi",
  "cheyyi",
  "cheyyandi",
  "cheyandi",
  "chey",
  "ela",
  "unnaru",
  "bagunnara",
  "baagunnara",
  "bagunnaru",
  "chala",
  "dhanyavadalu",
  "ante",
  "kaadu",
  "kadu",
  "ayyo",
  "avunu",
  "naaku",
  "maaku",
  "ivala",
  "ivvala",
  "eeroju",
  "repu",
  "lage",
  "pampinchandi",
  "matram",
  "maatram",
  "veyandi",
  "unnayi",
  "anthe",
  "cheppandi",
  "saar",
  "nunchi",
  "extra",
  "konchem",
  "tondaraga",
  "thondaraga",
  // Telugu script
  "నమస్తే",
  "నమస్కారం",
  "నమస్కారమండి",
  "అన్నా",
  "అన్న",
  "అన్నయ్య",
  "అక్కా",
  "అమ్మా",
  "గారు",
  "అండి",
  "బాబు",
  "సరే",
  "ఇంకా",
  "కూడా",
  "మరియు",
  "కావాలి",
  "ఇవ్వండి",
  "పంపండి",
  "పంపు",
  "పెట్టండి",
  "చేయి",
  "చెయ్యి",
  "చేయండి",
  "ఎలా",
  "ఉన్నారు",
  "బాగున్నారా",
  "చాలా",
  "ధన్యవాదాలు",
  "అంటే",
  "కాదు",
  "సారీ",
  "నాకు",
  "మాకు",
  "ఈరోజు",
  "రేపు",
  "ఆర్డర్",
  "లిస్ట్",
  "లాగే",
  "పంపించండి",
  "పంపించు",
  "పంపిస్తాను",
  "మాత్రం",
  "వేయండి",
  "వేయి",
  "ఉన్నాయి",
  "అంతే",
  "థాంక్యూ",
  "చెప్పండి",
  "సార్",
  "నుంచి",
  "కొంచెం",
  "తొందరగా",
  // Hindi (Latin)
  "namaskar",
  "bhaiya",
  "bhaiyya",
  "bhai",
  "bhaisahab",
  "ji",
  "haan",
  "aur",
  "bhi",
  "phir",
  "fir",
  "chahiye",
  "chaiye",
  "chahie",
  "dena",
  "dijiye",
  "de",
  "bhej",
  "bhejo",
  "bhejna",
  "bhejiye",
  "kar",
  "karo",
  "rakh",
  "rakho",
  "kaise",
  "ho",
  "kya",
  "haal",
  "hai",
  "hain",
  "shukriya",
  "dhanyavaad",
  "matlab",
  "mujhe",
  "hume",
  "humein",
  "aaj",
  "kal",
  "ka",
  "ki",
  "ke",
  "ko",
  "se",
  "mein",
  "accha",
  "achha",
  "sab",
  "theek",
  "thik",
  "bas",
  // Hindi (Devanagari)
  "नमस्ते",
  "नमस्कार",
  "भैया",
  "भाई",
  "जी",
  "हाँ",
  "हां",
  "और",
  "भी",
  "फिर",
  "चाहिए",
  "देना",
  "दीजिए",
  "दे",
  "भेज",
  "भेजो",
  "भेजना",
  "कर",
  "करो",
  "रख",
  "कैसे",
  "हो",
  "क्या",
  "हाल",
  "है",
  "हैं",
  "शुक्रिया",
  "धन्यवाद",
  "मतलब",
  "मुझे",
  "हमें",
  "आज",
  "कल",
  "का",
  "की",
  "के",
  "को",
  "से",
  "में",
  "अच्छा",
  "सब",
  "ठीक",
  "बस",
];

const nfcSet = (words: readonly string[]): ReadonlySet<string> =>
  new Set(words.map((word) => word.normalize("NFC")));
const FILLERS = nfcSet(FILLER_WORDS);
const RATES = nfcSet(RATE_WORDS);
const CONNECTORS = nfcSet(CONNECTOR_WORDS);
const CURRENCIES = nfcSet(CURRENCY_WORDS);
const PERS = nfcSet(PER_WORDS);
const LEADING_PERS = nfcSet(LEADING_PER_WORDS);
const TOTALS = nfcSet(TOTAL_WORDS);
const PRICE_ONES = nfcSet(PRICE_ONE_WORDS);
const CORRECTIONS = nfcSet(CORRECTION_WORDS);
const BRANDS = nfcSet(BRAND_WORDS.flatMap((brand) => brand.split(" ")));
const ACTIONS = new Map(
  ACTION_WORDS.flatMap(({ action, direction, words }) =>
    words.map((word) => [word.normalize("NFC"), { action, direction }] as const),
  ),
);

const FIX_REQUESTS = nfcSet(FIX_REQUEST_WORDS);
const FIX_JOINS = nfcSet(FIX_JOIN_WORDS);

export const isFixRequestWord = (key: string): boolean => FIX_REQUESTS.has(key);
export const isFixJoinWord = (key: string): boolean => FIX_JOINS.has(key);
export const isFiller = (key: string): boolean => FILLERS.has(key);
export const isRateWord = (key: string): boolean => RATES.has(key);
export const isConnector = (key: string): boolean => CONNECTORS.has(key);
export const isCurrencyWord = (key: string): boolean => CURRENCIES.has(key);
const WORTH_CURRENCIES = nfcSet(WORTH_CURRENCY_WORDS);
const WORTHS = nfcSet(WORTH_PARTICLES);
export const isWorthCurrencyWord = (key: string): boolean => WORTH_CURRENCIES.has(key);
export const isWorthParticle = (key: string): boolean => WORTHS.has(key);
export const isPerWord = (key: string): boolean => PERS.has(key);
export const isLeadingPerWord = (key: string): boolean => LEADING_PERS.has(key);
export const isTotalWord = (key: string): boolean => TOTALS.has(key);
export const isPriceOneWord = (key: string): boolean => PRICE_ONES.has(key);
export const isCorrectionWord = (key: string): boolean => CORRECTIONS.has(key);
/** True for a word of any listed brand ("india", "gate", "lalitha"). */
export const isBrandWord = (key: string): boolean => BRANDS.has(key);
/** EACH_WORDS as token keys, longest first, for whole-phrase matching. */
export const EACH_PHRASES: readonly (readonly string[])[] = EACH_WORDS.map((phrase) =>
  phrase.normalize("NFC").split(" "),
).sort((a, b) => b.length - a.length);
/** True for a single-token EACH word ("each", "okkokkati"); phrases are matched with EACH_PHRASES. */
export const isEachWord = (key: string): boolean =>
  EACH_PHRASES.some((phrase) => phrase.length === 1 && phrase[0] === key);
export const actionOf = (key: string): { action: LineAction; direction: ActionDirection } | undefined =>
  ACTIONS.get(key);
