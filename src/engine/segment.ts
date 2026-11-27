/**
 * Turns one order segment (text already split on punctuation and new lines) into lines.
 * Quantity phrases are found first; the words between them are searched for items; then each phrase
 * is paired with the item beside it, read either as "item then quantity" (Telugu, typed lists) or
 * "quantity then item" (spoken Hindi), whichever pairs more phrases with items. A phrase with no words
 * of its own corrects the line before it ("rice 2 kilo no 3 kilo"). Add and remove words attach to the
 * nearest item in the direction their language puts it.
 */
import { matchTokens, type MatchResult } from "./match";
import { foldToken, type Token } from "./normalise";
import { actionOf, isConnector, isFiller } from "./order-words";
import { digitValue, findQuantityPhrases, type QuantityPhrase } from "./parse-quantity";
import type { CatalogueItem, LineAction, Unit } from "./types";

export interface SegmentLine {
  kind: "line";
  /** Null when the words matched no item well enough. */
  itemId: number | null;
  confidence: number;
  /** Original words of the line, script preserved. */
  heard: string;
  /** Folded item words, so a caller can re-match them against another catalogue. */
  words: string[];
  qty: number | null;
  unit: Unit | null;
  action: LineAction;
}

/** A quantity said with no item of its own: it replaces the quantity of the line before it. */
export interface SegmentCorrection {
  kind: "correction";
  qty: number | null;
  unit: Unit | null;
}

export type SegmentPiece = SegmentLine | SegmentCorrection;

interface Element {
  start: number;
  end: number;
  match: MatchResult;
  phrase: QuantityPhrase | null;
  action: LineAction;
  actionAt: number | null;
}

type Reading = "item-first" | "qty-first";

/** Longest item name, in words, tried as one span. */
const MAX_SPAN = 4;
/** Each span found costs this much, so one whole name beats the same words split into two items. */
const SPAN_COST = 0.05;
/** A number word is kept as part of a name when the name matches at least this much better with it. */
const NAME_WORD_GAIN = 0.1;

/** Splits one segment's tokens into item lines and lone-quantity corrections, in spoken order. */
export function segmentOrder(tokens: readonly Token[], catalogue: readonly CatalogueItem[]): SegmentPiece[] {
  const folded = tokens.map((token) => foldToken(token.key));
  const isWord = (i: number): boolean => {
    const token = tokens[i];
    return (
      token !== undefined &&
      !isFiller(token.key) &&
      actionOf(token.key) === undefined &&
      !/^[a-z]$/.test(token.key)
    );
  };
  const phrases = findQuantityPhrases(tokens).filter(
    (phrase) => !isNameWord(phrase, tokens, folded, isWord, catalogue),
  );
  const inPhrase = new Set(phrases.flatMap((phrase) => range(phrase.start, phrase.end)));
  const elements = findElements(
    range(0, tokens.length).filter((i) => !inPhrase.has(i) && isWord(i)),
    folded,
    catalogue,
  );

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

  const corrections = phrases.flatMap((phrase, index) =>
    pairs.has(index) ? [] : [{ phrase, gap: reading === "qty-first" ? index + 1 : index }],
  );
  const correctionGaps = new Set(corrections.map((correction) => correction.gap));
  range(0, tokens.length)
    .filter((i) => !inPhrase.has(i) && !correctionGaps.has(gapOf(i)))
    .forEach((i) => attachAction(i, tokens, elements));

  const pieces: { at: number; piece: SegmentPiece }[] = [
    ...elements.map((element) => ({ at: element.start, piece: toLine(element, tokens, folded) })),
    ...corrections.map(({ phrase }) => ({
      at: phrase.start,
      piece: { kind: "correction", qty: phrase.qty, unit: phrase.unit } satisfies SegmentCorrection,
    })),
  ];
  return pieces.sort((a, b) => a.at - b.at).map(({ piece }) => piece);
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
  const start = Math.min(extent.start, element.actionAt ?? extent.start);
  const end = Math.max(extent.end, (element.actionAt ?? -1) + 1);
  return {
    kind: "line",
    itemId: element.match.itemId,
    confidence: element.match.confidence,
    heard: tokens
      .slice(start, end)
      .map((token) => token.raw)
      .filter((raw) => raw !== "")
      .join(" "),
    words: folded.slice(element.start, element.end),
    qty: element.phrase?.qty ?? null,
    unit: element.phrase?.unit ?? null,
    action: element.action,
  };
}
