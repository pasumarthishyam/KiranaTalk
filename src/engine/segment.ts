/**
 * Turns one order segment (text already split on punctuation and new lines) into lines.
 * Quantity phrases are found first; the words between them are searched for items; then each phrase
 * is paired with the item beside it, read either as "item then quantity" (Telugu, typed lists) or
 * "quantity then item" (spoken Hindi), whichever pairs more phrases with items. A phrase with no words
 * of its own corrects the line before it ("rice 2 kilo no 3 kilo"). Add and remove words attach to the
 * nearest item in the direction their language puts it.
 *
 * In order mode (`prices`), prices said in the segment (order-prices.ts) are found first and hidden from
 * the quantity reader; each attaches to the item said before it, or the first after it, or comes back
 * as a price of its own for the caller to give to the line before. Brand words straight before an item
 * ("Lalitha biyyam") join that item's heard words instead of making a line of their own.
 */
import { matchTokens, type MatchResult } from "./match";
import { foldToken, type Token } from "./normalise";
import { TIMES_WORDS, findPricePhrases, saidPaise } from "./order-prices";
import {
  actionOf,
  isBrandWord,
  isConnector,
  isCorrectionWord,
  isCurrencyWord,
  isEachWord,
  isFiller,
  isPerWord,
  isPriceOneWord,
  isRateWord,
  isTotalWord,
} from "./order-words";
import { digitValue, findQuantityPhrases, numberValue, unitOf, type QuantityPhrase } from "./parse-quantity";
import type { CatalogueItem, LineAction, SaidPrice, Unit } from "./types";

export interface SegmentLine {
  kind: "line";
  /** Null when the words matched no item well enough. */
  itemId: number | null;
  confidence: number;
  /** Original words of the line, script preserved. */
  heard: string;
  /** Folded item words, so a caller can re-match them against another catalogue. */
  words: string[];
  /** The item's own words as said, without the quantity, price and add or remove words around them. */
  name: string;
  qty: number | null;
  unit: Unit | null;
  action: LineAction;
  /** A price said for this line (order mode only). Absent when none was said. */
  price?: SaidPrice;
}

/** A quantity said with no item of its own: it replaces the quantity of the line before it. */
export interface SegmentCorrection {
  kind: "correction";
  qty: number | null;
  unit: Unit | null;
}

/** A price said with no item in its segment ("pappu 2 kilo, kilo ki 150"): it belongs to the line before. */
export interface SegmentPrice {
  kind: "price";
  price: SaidPrice;
  /** "one" was said before the unit: a line with no quantity becomes 1 of that unit. */
  ofOne: boolean;
  /**
   * Said with a total word and no item of its own ("..., total 500 rupees"): the caller decides whether
   * it is the bill's total (an order of several lines) or the one line's.
   */
  total: boolean;
}

export type SegmentPiece = SegmentLine | SegmentCorrection | SegmentPrice;

export interface SegmentOptions {
  /** Order mode: read prices said in the segment and fold brand words into items. */
  prices?: boolean;
}

/** A price found in the segment, by token range; `paise` is null when the amount is not usable. */
interface FoundPrice {
  start: number;
  end: number;
  paise: number | null;
  price: SaidPrice;
  ofOne: boolean;
  forward: boolean;
  total: boolean;
}

interface Element {
  start: number;
  end: number;
  match: MatchResult;
  phrase: QuantityPhrase | null;
  action: LineAction;
  actionAt: number | null;
  /** Where the heard words start when brand words before the item were folded in. */
  heardStart: number | null;
  /** The last usable price said for this element, and the range of all its price words. */
  price: SaidPrice | null;
  priceSpan: { start: number; end: number } | null;
  /** The unit of a price said for one ("oka kilo 45 rupayalu"): a line with no quantity is one of it. */
  oneUnit: Unit | null;
}

type Reading = "item-first" | "qty-first";

/** Longest item name, in words, tried as one span. */
const MAX_SPAN = 4;
/** Each span found costs this much, so one whole name beats the same words split into two items. */
const SPAN_COST = 0.05;
/** A number word is kept as part of a name when the name matches at least this much better with it. */
const NAME_WORD_GAIN = 0.1;

/** Leftover price words never name an item: "rupees", "rate", "per", "total", "each". */
const isMoneyWord = (key: string): boolean =>
  isCurrencyWord(key) || isRateWord(key) || isPerWord(key) || isTotalWord(key) || isEachWord(key);

const DIGITS = /^\d+(?:\.\d+)?$/;
/** A bare number after a quantity is read as a price only from this many rupees ("Sugar 1kg 45"). */
const MIN_BARE_PRICE = 10;

/**
 * Splits one segment's tokens into item lines and lone-quantity corrections, in spoken order. With
 * `prices` on, also reads prices said in the segment; without it the result is exactly as before.
 */
export function segmentOrder(
  original: readonly Token[],
  catalogue: readonly CatalogueItem[],
  options: SegmentOptions = {},
): SegmentPiece[] {
  const orderMode = options.prices === true;
  const pricePhrases = orderMode ? findPricePhrases(original) : [];
  const inPrice = new Set(pricePhrases.flatMap((phrase) => range(phrase.start, phrase.end)));
  // Price words are blanked, not removed, so every position still points at the same word.
  const tokens = original.map((token, i) => (inPrice.has(i) ? { raw: token.raw, key: "" } : token));
  const folded = tokens.map((token) => foldToken(token.key));
  const isWord = (i: number): boolean => {
    const token = tokens[i];
    return (
      token !== undefined &&
      !inPrice.has(i) &&
      !isFiller(token.key) &&
      actionOf(token.key) === undefined &&
      !/^[a-z]$/.test(token.key) &&
      !(orderMode && isMoneyWord(token.key))
    );
  };
  const phrases = findQuantityPhrases(tokens).filter(
    (phrase) => !isNameWord(phrase, tokens, folded, isWord, catalogue),
  );
  const inPhrase = new Set(phrases.flatMap((phrase) => range(phrase.start, phrase.end)));
  const found = findElements(
    range(0, tokens.length).filter((i) => !inPhrase.has(i) && isWord(i)),
    folded,
    catalogue,
  );
  const elements = orderMode ? foldBrands(found, tokens) : found;

  const gapOf = (position: number): number => phrases.filter((phrase) => phrase.end <= position).length;
  const itemFirst = pairPhrases(elements, phrases, gapOf, "item-first");
  const qtyFirst = pairPhrases(elements, phrases, gapOf, "qty-first");
  const reading: Reading = qtyFirst.score > itemFirst.score ? "qty-first" : "item-first";
  const pairs = reading === "qty-first" ? qtyFirst.pairs : itemFirst.pairs;
  if (reading === "item-first") pairAfterConnector(elements, phrases, pairs, gapOf, tokens);
  pairs.forEach((elementIndex, phraseIndex) => {
    const element = elements[elementIndex];
    if (element) element.phrase = phrases[phraseIndex] ?? null;
  });

  const prices: FoundPrice[] = pricePhrases.map((phrase) => ({
    start: phrase.start,
    end: phrase.end,
    paise: phrase.paise,
    price: { paise: phrase.paise ?? 0, basis: phrase.basis, unit: phrase.unit },
    ofOne: phrase.ofOne,
    forward: phrase.forward,
    total: phrase.total,
  }));
  const multiplied = orderMode ? multiply(tokens, phrases, pairs, elements) : new Set<number>();
  const perUnit = orderMode
    ? unitPricesAfterQuantity(tokens, phrases, pairs, elements, isWord, inPrice, multiplied)
    : { prices: [], used: new Set<number>() };
  const consumed = new Set([...multiplied, ...perUnit.used]);
  const bare = orderMode
    ? barePrices(tokens, phrases, pairs, elements, isWord, inPrice, consumed)
    : new Map<number, FoundPrice>();
  prices.push(...perUnit.prices, ...bare.values());
  prices.sort((a, b) => a.start - b.start);

  const corrections = phrases.flatMap((phrase, index) =>
    pairs.has(index) || bare.has(index) || consumed.has(index)
      ? []
      : [{ phrase, gap: reading === "qty-first" ? index + 1 : index }],
  );
  const correctionGaps = new Set(corrections.map((correction) => correction.gap));
  const priceCorrections = orderMode ? correctsPrice(tokens, pricePhrases, isWord) : new Set<number>();
  range(0, tokens.length)
    .filter((i) => !inPhrase.has(i) && !correctionGaps.has(gapOf(i)) && !priceCorrections.has(i))
    .forEach((i) => attachAction(i, tokens, elements));

  const alone = attachPrices(prices, elements);

  const pieces: { at: number; piece: SegmentPiece }[] = [
    ...elements.map((element) => ({ at: element.start, piece: toLine(element, tokens, folded) })),
    ...corrections.map(({ phrase }) => ({
      at: phrase.start,
      piece: { kind: "correction", qty: phrase.qty, unit: phrase.unit } satisfies SegmentCorrection,
    })),
    ...alone.map((price) => ({
      at: price.start,
      piece: {
        kind: "price",
        price: price.price,
        ofOne: price.ofOne,
        total: price.total,
      } satisfies SegmentPrice,
    })),
  ];
  return pieces.sort((a, b) => a.at - b.at).map(({ piece }) => piece);
}

/**
 * Unmatched words straight before an item, all of them brand words ("Lalitha biyyam", "India Gate
 * basmati"), are part of that item's heard words rather than an unclear line of their own.
 */
function foldBrands(elements: Element[], tokens: readonly Token[]): Element[] {
  return elements.filter((element, index) => {
    const next = elements[index + 1];
    const brand =
      element.match.itemId === null &&
      next !== undefined &&
      next.match.itemId !== null &&
      next.start === element.end &&
      range(element.start, element.end).every((i) => isBrandWord(tokens[i]?.key ?? ""));
    if (brand) next.heardStart = element.start;
    return !brand;
  });
}

/**
 * "Oil 1L x 2": a number after a times sign multiplies the quantity before it (2 l). Returns the
 * indices of the phrases used up as multipliers.
 */
function multiply(
  tokens: readonly Token[],
  phrases: readonly QuantityPhrase[],
  pairs: ReadonlyMap<number, number>,
  elements: readonly Element[],
): Set<number> {
  const used = new Set<number>();
  phrases.forEach((phrase, index) => {
    const previous = phrases[index - 1];
    const pairedWith = pairs.get(index - 1);
    const element = pairedWith === undefined ? undefined : elements[pairedWith];
    const factor = Number(tokens[phrase.start]?.key ?? "");
    if (
      pairs.has(index) ||
      !previous ||
      !element ||
      element.phrase !== previous ||
      previous.qty === null ||
      phrase.unit !== null ||
      phrase.end - phrase.start !== 1 ||
      !DIGITS.test(tokens[phrase.start]?.key ?? "") ||
      !(factor > 0) ||
      previous.end !== phrase.start - 1 ||
      !TIMES_WORDS.has(tokens[previous.end]?.key ?? "")
    )
      return;
    element.phrase = { ...previous, end: phrase.end, qty: previous.qty * factor };
    used.add(index);
  });
  return used;
}

/**
 * A bare number straight after a complete "item quantity unit" ("Sugar 1kg 45", "oil 2 packet 135") is a
 * price with no word saying which kind. Only digits count, of at least 10 and more than the quantity;
 * the quantity must have its own unit; the number must close the segment or come straight before
 * another item. A segment with a correction word ("rice 2 kilo no 3 kilo") keeps reading it as a
 * correction, and so does anything else ("rice 2 kilo 3", "rice 2 kg 28 november").
 */
function barePrices(
  tokens: readonly Token[],
  phrases: readonly QuantityPhrase[],
  pairs: ReadonlyMap<number, number>,
  elements: readonly Element[],
  isWord: (i: number) => boolean,
  inPrice: ReadonlySet<number>,
  multiplied: ReadonlySet<number>,
): Map<number, FoundPrice> {
  const bare = new Map<number, FoundPrice>();
  if (isCorrecting(tokens)) return bare;
  phrases.forEach((phrase, index) => {
    const previous = phrases[index - 1];
    const key = tokens[phrase.start]?.key ?? "";
    const value = Number(key);
    const pairedWith = pairs.get(index - 1);
    const element = pairedWith === undefined ? undefined : elements[pairedWith];
    if (
      pairs.has(index) ||
      multiplied.has(index) ||
      !previous ||
      !element ||
      phrase.end - phrase.start !== 1 ||
      phrase.unit !== null ||
      !DIGITS.test(key) ||
      previous.qty === null ||
      previous.unit === null ||
      value < MIN_BARE_PRICE ||
      value <= previous.qty ||
      TIMES_WORDS.has(tokens[phrase.start - 1]?.key ?? "")
    )
      return;
    const between = range(previous.end, phrase.start);
    if (!between.every((i) => (i >= element.start && i < element.end) || !isWord(i))) return;
    if (!closesAt(phrase.end, tokens, elements, isWord, inPrice)) return;
    bare.set(index, unmarkedPrice(phrase.start, phrase.end, value, null));
  });
  return bare;
}

/**
 * "oil 10 packets packet 150", "toor dal 2 kg 1 kg 140", "rice 2 bag 1 bag 1450": after an item's own
 * quantity, "[unit] N" or "[1] unit N" closing the segment is a price per that unit, not a new quantity.
 * N is one digits-only number of at least 10, not followed by a unit. An item with no quantity of its
 * own ("oil packet 150") and the correction forms ("sugar 2 kg 1 kg", "rice 2 kilo no 3 kilo") are
 * read as before. Returns the prices and the phrase indices they used up.
 */
function unitPricesAfterQuantity(
  tokens: readonly Token[],
  phrases: readonly QuantityPhrase[],
  pairs: ReadonlyMap<number, number>,
  elements: readonly Element[],
  isWord: (i: number) => boolean,
  inPrice: ReadonlySet<number>,
  multiplied: ReadonlySet<number>,
): { prices: FoundPrice[]; used: Set<number> } {
  const prices: FoundPrice[] = [];
  const used = new Set<number>();
  if (isCorrecting(tokens)) return { prices, used };
  const free = (index: number): boolean => !pairs.has(index) && !multiplied.has(index) && !used.has(index);
  phrases.forEach((phrase, index) => {
    const previous = phrases[index - 1];
    const pairedWith = pairs.get(index - 1);
    const element = pairedWith === undefined ? undefined : elements[pairedWith];
    if (!free(index) || !previous || !element || previous.qty === null || previous.unit === null) return;
    const between = range(previous.end, phrase.start);
    if (!between.every((i) => (i >= element.start && i < element.end) || !isWord(i))) return;
    const keyAt = (i: number): string => tokens[i]?.key ?? "";
    const unitFactor = (i: number): number | undefined => unitOf(keyAt(i), true)?.factor;
    // "packet 150": the unit said first owns the number.
    const unitFirst =
      phrase.end - phrase.start === 2 &&
      unitFactor(phrase.start) === 1 &&
      DIGITS.test(keyAt(phrase.start + 1));
    // "1 kg 140": one of the unit, then the number as a phrase of its own.
    const next = phrases[index + 1];
    const one = numberValue(keyAt(phrase.start)) === 1 || isPriceOneWord(keyAt(phrase.start));
    const oneFirst =
      !unitFirst &&
      next !== undefined &&
      free(index + 1) &&
      phrase.end - phrase.start === 2 &&
      one &&
      unitFactor(phrase.start + 1) === 1 &&
      next.start === phrase.end &&
      next.end - next.start === 1 &&
      next.unit === null &&
      DIGITS.test(keyAt(next.start));
    if (!unitFirst && !oneFirst) return;
    const amountAt = unitFirst ? phrase.start + 1 : (next?.start ?? phrase.end);
    const end = amountAt + 1;
    const value = Number(keyAt(amountAt));
    if (phrase.unit === null || value < MIN_BARE_PRICE || !closesAt(end, tokens, elements, isWord, inPrice))
      return;
    prices.push(unmarkedPrice(phrase.start, end, value, phrase.unit));
    used.add(index);
    if (oneFirst) used.add(index + 1);
  });
  return { prices, used };
}

/** True when the segment has a correction or remove word ("no", "kaadu", "nahi"). */
const isCorrecting = (tokens: readonly Token[]): boolean =>
  tokens.some((token) => isCorrectionWord(token.key) || actionOf(token.key)?.action === "remove");

/** True when nothing but filler follows `at`, or the next words start a matched item. */
function closesAt(
  at: number,
  tokens: readonly Token[],
  elements: readonly Element[],
  isWord: (i: number) => boolean,
  inPrice: ReadonlySet<number>,
): boolean {
  let next = at;
  while (next < tokens.length && !isWord(next) && !inPrice.has(next)) next += 1;
  return (
    next === tokens.length || elements.some((other) => other.start === next && other.match.itemId !== null)
  );
}

/** A price read from a plain number with no currency word: per `unit` when one was said, else unsaid. */
function unmarkedPrice(start: number, end: number, rupees: number, unit: Unit | null): FoundPrice {
  const paise = saidPaise(rupees);
  return {
    start,
    end,
    paise,
    price: { paise: paise ?? 0, basis: unit === null ? "unsaid" : "unit", unit },
    ofOne: false,
    forward: false,
    total: false,
  };
}

/**
 * "sugar 1 kg 45 rupees no 50 rupees": a remove or correction word standing between two prices, with
 * no item words beside it, corrects the price; it never removes the line.
 */
function correctsPrice(
  tokens: readonly Token[],
  prices: readonly { start: number; end: number }[],
  isWord: (i: number) => boolean,
): Set<number> {
  const words = new Set<number>();
  tokens.forEach((token, at) => {
    if (actionOf(token.key) === undefined) return;
    const before = prices.filter((price) => price.end <= at).at(-1);
    const after = prices.find((price) => price.start > at);
    if (!before || !after) return;
    const gap = [...range(before.end, at), ...range(at + 1, after.start)];
    if (gap.every((i) => !isWord(i))) words.add(at);
  });
  return words;
}

/** A matched item said with no quantity takes a price only when matched at least this well. */
const PRICE_MATCH_CONFIDENCE = 0.9;

/**
 * An element a price can belong to: words said with a quantity, or a clearly matched item. A weak
 * match with no quantity ("good quality" read as an item) is more likely chatter than the priced item.
 */
const takesPrice = (element: Element): boolean =>
  element.phrase !== null ||
  (element.match.itemId !== null && element.match.confidence >= PRICE_MATCH_CONFIDENCE);

/**
 * Gives each usable price to the element said before it (the one starting latest before the price),
 * or else the first element after it ("Rs.150 pappu 2 kg"); "100 rupees ka jeera" looks after it
 * first. Stray unmatched words with no quantity ("sugar 2 kg pettu 90 rupees") never take a price.
 * A later price replaces an earlier one. A total said after two or more items ("cheeni 2 kilo tel 1
 * packet kul 500 rupaye") is returned with the prices that found no element, for the caller to decide.
 */
function attachPrices(prices: readonly FoundPrice[], all: Element[]): FoundPrice[] {
  const elements = all.filter(takesPrice);
  const alone: FoundPrice[] = [];
  for (const price of prices) {
    if (price.paise === null) continue;
    const before = elements
      .filter((element) => extentOf(element).start < price.start)
      .reduce<Element | undefined>(
        (latest, element) => (!latest || extentOf(element).start > extentOf(latest).start ? element : latest),
        undefined,
      );
    const after = elements.find((element) => extentOf(element).start >= price.end);
    const billTotal = price.total && !after && elements.length >= 2;
    const target = billTotal ? undefined : price.forward ? (after ?? before) : (before ?? after);
    if (!target) {
      alone.push(price);
      continue;
    }
    target.price = price.price;
    if (price.ofOne && price.price.unit !== null) target.oneUnit = price.price.unit;
    target.priceSpan = {
      start: Math.min(target.priceSpan?.start ?? price.start, price.start),
      end: Math.max(target.priceSpan?.end ?? price.end, price.end),
    };
  }
  return alone;
}

const range = (from: number, to: number): number[] =>
  Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);

/**
 * A lone number word with no unit that reads better as part of the name next to it
 * ("pav bhaji masala") is a name word, not a quantity.
 */
function isNameWord(
  phrase: QuantityPhrase,
  tokens: readonly Token[],
  folded: readonly string[],
  isWord: (i: number) => boolean,
  catalogue: readonly CatalogueItem[],
): boolean {
  const at = phrase.start;
  const key = tokens[at]?.key ?? "";
  if (phrase.end - at !== 1 || phrase.unit !== null || digitValue(key) !== null) return false;
  const neighbour = (i: number): boolean => isWord(i) && digitValue(tokens[i]?.key ?? "") === null;
  const before: string[] = [];
  for (let i = at - 1; i >= 0 && before.length < MAX_SPAN - 1 && neighbour(i); i -= 1)
    before.unshift(folded[i] ?? "");
  const after: string[] = [];
  for (let i = at + 1; i < tokens.length && after.length < MAX_SPAN - 1 && neighbour(i); i += 1)
    after.push(folded[i] ?? "");
  const word = folded[at] ?? "";
  let withWord = 0;
  let without = 0;
  for (let k = 1; k <= MAX_SPAN - 1; k += 1) {
    if (k <= before.length) {
      const side = before.slice(-k);
      withWord = Math.max(withWord, matched(matchTokens([...side, word], catalogue)));
      without = Math.max(without, matched(matchTokens(side, catalogue)));
    }
    if (k <= after.length) {
      const side = after.slice(0, k);
      withWord = Math.max(withWord, matched(matchTokens([word, ...side], catalogue)));
      without = Math.max(without, matched(matchTokens(side, catalogue)));
    }
  }
  return withWord > 0 && withWord >= without + NAME_WORD_GAIN;
}

const matched = (match: MatchResult): number => (match.itemId === null ? 0 : match.confidence);

/**
 * Finds item spans among the content words. Runs of adjacent words are segmented by dynamic
 * programming, valuing a span of length L at L × (confidence − 0.5) − SPAN_COST, so a word that weakens a match
 * is left out of it. Words that match nothing are grouped into unknown elements.
 */
function findElements(
  words: number[],
  folded: readonly string[],
  catalogue: readonly CatalogueItem[],
): Element[] {
  const runs: number[][] = [];
  for (const index of words) {
    const run = runs.at(-1);
    if (run && run.at(-1) === index - 1) run.push(index);
    else runs.push([index]);
  }
  return runs.flatMap((run) => segmentRun(run, folded, catalogue));
}

function segmentRun(
  run: number[],
  folded: readonly string[],
  catalogue: readonly CatalogueItem[],
): Element[] {
  const size = run.length;
  const value = new Array<number>(size + 1).fill(0);
  const choice = new Array<{ length: number; match: MatchResult } | null>(size + 1).fill(null);
  for (let p = size - 1; p >= 0; p -= 1) {
    value[p] = value[p + 1] ?? 0;
    for (let length = 1; length <= Math.min(MAX_SPAN, size - p); length += 1) {
      const match = matchTokens(
        run.slice(p, p + length).map((i) => folded[i] ?? ""),
        catalogue,
      );
      if (match.itemId === null) continue;
      const total = length * (match.confidence - 0.5) - SPAN_COST + (value[p + length] ?? 0);
      if (total > (value[p] ?? 0)) {
        value[p] = total;
        choice[p] = { length, match };
      }
    }
  }
  const elements: Element[] = [];
  const blank = (start: number, end: number, match: MatchResult): Element => ({
    start,
    end,
    match,
    phrase: null,
    action: "set",
    actionAt: null,
    heardStart: null,
    price: null,
    priceSpan: null,
    oneUnit: null,
  });
  let p = 0;
  while (p < size) {
    const picked = choice[p];
    const start = run[p] ?? 0;
    if (picked) {
      elements.push(blank(start, start + picked.length, picked.match));
      p += picked.length;
      continue;
    }
    const last = elements.at(-1);
    if (last && last.match.itemId === null && last.end === start) last.end += 1;
    else elements.push(blank(start, start + 1, { itemId: null, confidence: 0 }));
    p += 1;
  }
  for (const element of elements) {
    if (element.match.itemId === null) {
      element.match = {
        itemId: null,
        confidence: matchTokens(folded.slice(element.start, element.end), catalogue).confidence,
      };
    }
  }
  return elements;
}

/**
 * Pairs each phrase with an element: the last one before it ("item-first") or the first one after it
 * ("qty-first"), preferring a matched item over unknown words in the same gap. Scores 1 per item
 * paired and 0.5 per unknown paired.
 */
function pairPhrases(
  elements: readonly Element[],
  phrases: readonly QuantityPhrase[],
  gapOf: (position: number) => number,
  reading: Reading,
): { pairs: Map<number, number>; score: number } {
  const pairs = new Map<number, number>();
  let score = 0;
  phrases.forEach((_, phraseIndex) => {
    const gap = reading === "item-first" ? phraseIndex : phraseIndex + 1;
    const inGap = elements
      .map((element, index) => ({ element, index }))
      .filter(({ element }) => gapOf(element.start) === gap);
    const items = inGap.filter(({ element }) => element.match.itemId !== null);
    const pool = items.length > 0 ? items : inGap;
    const chosen = reading === "item-first" ? pool.at(-1) : pool[0];
    if (!chosen) return;
    pairs.set(phraseIndex, chosen.index);
    score += chosen.element.match.itemId === null ? 0.5 : 1;
  });
  return { pairs, score };
}

/**
 * Item-first speech can switch order after a connector: "rice 2 kilo aur 3 kilo chini". A phrase
 * left unpaired whose only words before it are connectors ("aur", "inka", "and") takes the first
 * unquantified item after it instead of correcting the line before. Without a connector
 * ("rice 2 kilo, no, 3 kilo") it stays a correction.
 */
function pairAfterConnector(
  elements: readonly Element[],
  phrases: readonly QuantityPhrase[],
  pairs: Map<number, number>,
  gapOf: (position: number) => number,
  tokens: readonly Token[],
): void {
  phrases.forEach((phrase, phraseIndex) => {
    if (pairs.has(phraseIndex)) return;
    const between = range(phrases[phraseIndex - 1]?.end ?? 0, phrase.start).map((i) => tokens[i]?.key ?? "");
    if (between.length === 0 || !between.every(isConnector)) return;
    const paired = new Set(pairs.values());
    const next = elements.findIndex(
      (element, index) =>
        gapOf(element.start) === phraseIndex + 1 && element.match.itemId !== null && !paired.has(index),
    );
    if (next >= 0) pairs.set(phraseIndex, next);
  });
}

const extentOf = (element: Element): { start: number; end: number } => ({
  start: Math.min(element.start, element.phrase?.start ?? element.start),
  end: Math.max(element.end, element.phrase?.end ?? element.end),
});

/** Gives the add or remove word at `at` (if it is one) to the nearest element in its direction. */
function attachAction(at: number, tokens: readonly Token[], elements: Element[]): void {
  const word = actionOf(tokens[at]?.key ?? "");
  if (!word) return;
  let previous: Element | undefined;
  let next: Element | undefined;
  for (const element of elements) {
    const extent = extentOf(element);
    if (extent.end <= at && (!previous || extent.end > extentOf(previous).end)) previous = element;
    if (extent.start > at && (!next || extent.start < extentOf(next).start)) next = element;
  }
  let target: Element | undefined;
  if (word.direction === "after") target = next ?? previous;
  else if (word.direction === "before") target = previous ?? next;
  else if (previous && next)
    target = at - extentOf(previous).end + 1 <= extentOf(next).start - at ? previous : next;
  else target = previous ?? next;
  if (target) {
    target.action = word.action;
    target.actionAt = at;
  }
}

function toLine(element: Element, tokens: readonly Token[], folded: readonly string[]): SegmentLine {
  const extent = extentOf(element);
  const start = Math.min(
    extent.start,
    element.actionAt ?? extent.start,
    element.heardStart ?? extent.start,
    element.priceSpan?.start ?? extent.start,
  );
  const end = Math.max(extent.end, (element.actionAt ?? -1) + 1, element.priceSpan?.end ?? extent.end);
  const price = element.action === "remove" ? null : element.price;
  const qty = element.phrase?.qty ?? null;
  // "uppu oka packet 50 rupayalu": a price for one unit, on a line with no quantity, is one of that unit,
  // even when a later price corrects the amount ("oka kilo 45 rupayalu kaadu 50 rupayalu").
  const oneUnit = price && qty === null ? element.oneUnit : null;
  const line: SegmentLine = {
    kind: "line",
    itemId: element.match.itemId,
    confidence: element.match.confidence,
    heard: tokens
      .slice(start, end)
      .map((token) => token.raw)
      .filter((raw) => raw !== "")
      .join(" "),
    words: folded.slice(element.start, element.end),
    name: tokens
      .slice(element.start, element.end)
      .map((token) => token.raw)
      .filter((raw) => raw !== "")
      .join(" "),
    qty: oneUnit ? 1 : qty,
    unit: oneUnit ?? element.phrase?.unit ?? null,
    action: element.action,
  };
  if (price) line.price = price;
  return line;
}
