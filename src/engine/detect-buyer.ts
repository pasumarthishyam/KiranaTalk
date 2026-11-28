/**
 * Buyers named in an order ("లక్ష్మి కర్రీ పాయింట్ నుంచి మాట్లాడుతున్నా"). Names are compared word
 * for word with no edit distance: "Raju" and "Raja", "Sunil" and "Sushil" are different people, and
 * a wrong buyer silently changes the rates on the bill. Only light spelling folds apply (see
 * `nameWord`), and anything doubtful is not a match.
 *
 * - `detectBuyer`: the one buyer to put on the order by itself. It needs a name of two words or
 *   more ("Anna", "Ganesh", "Hotel" alone are too common), heard in full, for exactly one buyer.
 * - `mentionedBuyers`: every buyer whose name is heard, one word or more, to suggest first.
 */
import { tokenise } from "./normalise";

export interface BuyerNames {
  buyerId: number;
  /** Every written form of the buyer's name (more scripts can be added later). */
  names: string[];
}

/** A one-word Latin name shorter than this ("Ravi" is 4) is too likely to be an ordinary word. */
const MIN_LATIN_LETTERS = 4;
/** The same for a native-script name, counted in letters without vowel signs (రవి is 2). */
const MIN_INDIC_LETTERS = 3;
const LATIN_WORD = /^[a-z]+$/;
/** Telugu case endings that may be written onto the last word of a name ("పాయింట్‌కి"). */
const CASE_ENDINGS = ["కి", "కు", "లో", "ది"];

/**
 * A name word in the form compared. NFC, lowercase and zero-width characters come from `tokenise`;
 * Latin words also take a few spelling folds that never turn one name into another: ee→i, oo→u,
 * w→v, an aspirate h after t, d, k, g, b or p dropped, and repeated letters collapsed (Shubham /
 * Shubam, Sreenu / Srinu). "sh" is kept: Sarma and Sharma, Sita and Shita are different names.
 * Vowels are never dropped or changed otherwise.
 */
function nameWord(key: string): string {
  if (!LATIN_WORD.test(key)) return key;
  return key
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/w/g, "v")
    .replace(/([tdkgbp])h/g, "$1")
    .replace(/(.)\1+/g, "$1");
}

/**
 * Words that often start a business name ("Sri Lakshmi Stores", "New Ravi Hotel"). Heard right
 * before a saved name that does not start with it, they mean a longer name that is not saved, so
 * the saved buyer is only suggested, never set.
 */
const NAME_PREFIXES = new Set(
  [
    ...["sri", "shri", "sree", "shree", "new", "om", "jai", "sai"],
    ...["శ్రీ", "న్యూ", "ఓం", "జై", "సాయి"],
    ...["श्री", "न्यू", "ओम", "जय", "साई"],
  ].map((word) => nameWord(word.normalize("NFC"))),
);

function nameWords(text: string): string[] {
  return tokenise(text).map((token) => nameWord(token.key));
}

/** A heard word is the name word, or, for the last word of a native-script name, it plus a case ending. */
function sameWord(heard: string, name: string, last: boolean): boolean {
  if (heard === name) return true;
  if (!last || LATIN_WORD.test(name) || !heard.startsWith(name)) return false;
  return CASE_ENDINGS.includes(heard.slice(name.length));
}

/** A one-word name long enough to be told apart from ordinary words. */
function longEnough(word: string): boolean {
  if (LATIN_WORD.test(word)) return word.length >= MIN_LATIN_LETTERS;
  return [...word].filter((char) => /\p{L}/u.test(char)).length >= MIN_INDIC_LETTERS;
}

interface Span {
  buyerId: number;
  start: number;
  end: number;
}

/** Every place a buyer's name is heard in `words`, as [start, end) runs. */
function spansIn(words: string[], buyers: readonly BuyerNames[]): Span[] {
  const spans: Span[] = [];
  for (const buyer of buyers) {
    for (const name of buyer.names) {
      const tokens = tokenise(name);
      if (tokens.length === 0) continue;
      // Length is judged as written, before folding ("Akka" is four letters, not "aka").
      if (tokens.length === 1 && !longEnough(tokens[0]?.key ?? "")) continue;
      const parts = tokens.map((token) => nameWord(token.key));
      for (let start = 0; start + parts.length <= words.length; start += 1) {
        const heard = parts.every((part, offset) =>
          sameWord(words[start + offset] ?? "", part, offset === parts.length - 1),
        );
        if (heard) spans.push({ buyerId: buyer.buyerId, start, end: start + parts.length });
      }
    }
  }
  return spans;
}

/** Spans not lying inside a longer span of another buyer ("Lakshmi" within "Lakshmi Curry Point"). */
function outermost(spans: Span[]): Span[] {
  return spans.filter(
    (span) =>
      !spans.some(
        (other) =>
          other.buyerId !== span.buyerId &&
          other.start <= span.start &&
          other.end >= span.end &&
          other.end - other.start > span.end - span.start,
      ),
  );
}

/**
 * Every buyer whose name (one word or more) is heard in `text`, in the order first heard. A name
 * heard only inside a longer heard name of another buyer does not count.
 */
export function mentionedBuyers(text: string, buyers: readonly BuyerNames[]): number[] {
  const spans = outermost(spansIn(nameWords(text), buyers)).sort((a, b) => a.start - b.start);
  return [...new Set(spans.map((span) => span.buyerId))];
}

/**
 * The buyer to put on the order without asking: the only buyer whose name of two words or more is
 * heard in full. None, or two or more, gives null.
 */
export function detectBuyer(text: string, buyers: readonly BuyerNames[]): number | null {
  const words = nameWords(text);
  const spans = outermost(spansIn(words, buyers)).filter((span) => span.end - span.start >= 2);
  // "sri lakshmi stores" is not the saved "Lakshmi Stores": a name prefix right before the match
  // means a longer name. Any such span makes the order doubtful, so no buyer is set.
  if (spans.some((span) => NAME_PREFIXES.has(words[span.start - 1] ?? ""))) return null;
  const ids = new Set(spans.map((span) => span.buyerId));
  return ids.size === 1 ? ([...ids][0] ?? null) : null;
}
