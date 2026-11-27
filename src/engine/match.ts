/**
 * Fuzzy item matching for the rules provider (spec 7.4): token overlap plus edit distance over each
 * item's three names and aliases, compared as folded tokens (see normalise.ts). Typed short forms
 * score through prefixes ("chana pow" → "chana powder") and through the joined form
 * ("milmaker" → "meal maker"). Two items scoring the same (within TIE_MARGIN) is never a match.
 *
 * The index is built once per catalogue array (keyed on its identity). It also memoises each query
 * word's similarity to every name word, and whole results, because the segmenter tries many
 * overlapping spans of the same words.
 */
import { foldedTokens } from "./normalise";
import { MIN_MATCH_CONFIDENCE, type CatalogueItem } from "./types";

export interface MatchResult {
  itemId: number | null;
  confidence: number;
}

interface NameEntry {
  itemId: number;
  /** Positions in the index vocabulary. */
  tokens: number[];
  compact: string;
  compactLetters: number;
}

interface CatalogueIndex {
  entries: NameEntry[];
  /** Every distinct name word, with its letter count. */
  vocabulary: { word: string; letters: number }[];
  similarity: Map<string, Float64Array>;
  results: Map<string, MatchResult>;
}

/** Runner-up within this score of the best counts as a tie; a tie matches nothing and its confidence is scaled by this. */
const TIE_MARGIN = 0.02;
const TIE_PENALTY = 0.7;
/** Joined forms shorter than this are too short for edit distance to mean anything. */
const MIN_COMPACT_LENGTH = 4;
const MIN_PREFIX_LETTERS = 3;
/** Memo tables are cleared past this size so a long-lived catalogue cannot grow them without bound. */
const MEMO_LIMIT = 20_000;

/**
 * Letters, not counting combining marks: Telugu and Devanagari vowel signs are separate code units,
 * so "ఉంది" is 4 units but only 2 letters, and must not count as a near-spelling of "కంది".
 */
const letterCount = (text: string): number => text.replace(/\p{M}/gu, "").length;

const indexCache = new WeakMap<readonly CatalogueItem[], CatalogueIndex>();

function buildIndex(catalogue: readonly CatalogueItem[]): CatalogueIndex {
  const vocabulary: CatalogueIndex["vocabulary"] = [];
  const positions = new Map<string, number>();
  const position = (word: string): number => {
    let at = positions.get(word);
    if (at === undefined) {
      at = vocabulary.length;
      positions.set(word, at);
      vocabulary.push({ word, letters: letterCount(word) });
    }
    return at;
  };
  const entries: NameEntry[] = [];
  for (const item of catalogue) {
    const seen = new Set<string>();
    for (const name of [item.nameEn, item.nameTe, item.nameHi, ...item.aliases]) {
      if (!name) continue;
      const words = foldedTokens(name);
      const compact = words.join("");
      if (compact === "" || seen.has(compact)) continue;
      seen.add(compact);
      entries.push({
        itemId: item.id,
        tokens: words.map(position),
        compact,
        compactLetters: letterCount(compact),
      });
    }
  }
  return { entries, vocabulary, similarity: new Map(), results: new Map() };
}

function indexFor(catalogue: readonly CatalogueItem[]): CatalogueIndex {
  let index = indexCache.get(catalogue);
  if (!index) {
    index = buildIndex(catalogue);
    indexCache.set(catalogue, index);
  }
  return index;
}

/** Levenshtein distance over UTF-16 units (Telugu and Devanagari are in the BMP). */
function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const substitution = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      current.push(Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, substitution));
    }
    previous = current;
  }
  return previous[b.length] ?? 0;
}

/** Edits allowed before two forms stop counting as spellings of one word: none up to 3 letters, then one per 4 (of the shorter). */
const allowedEdits = (letters: number): number => (letters <= 3 ? 0 : Math.max(1, Math.floor(letters / 4)));

/** 1 − distance / length, or 0 when the forms are too far apart to be variants. */
function closeness(a: string, b: string, letters: number): number {
  const allowed = allowedEdits(letters);
  if (Math.abs(a.length - b.length) > allowed) return 0;
  const distance = editDistance(a, b);
  return distance > allowed ? 0 : 1 - distance / Math.max(a.length, b.length);
}

/**
 * 0..1 similarity of a folded query word to a folded name word. A typed short form that starts the
 * name word ("pow" for "powder") scores by its share. The reverse is not a match: a short name word
 * at the start of a longer unknown word ("pal" from "palli" in "palukul") says nothing about it.
 */
function wordSimilarity(query: string, queryLetters: number, name: string, nameLetters: number): number {
  if (query === name) return 1;
  const prefix =
    queryLetters >= MIN_PREFIX_LETTERS && query.length < name.length && name.startsWith(query)
      ? 0.6 + 0.3 * (query.length / name.length)
      : 0;
  return Math.max(prefix, closeness(query, name, Math.min(queryLetters, nameLetters)));
}

/** Similarity of one query word to every vocabulary word, memoised per catalogue. */
function similarityRow(index: CatalogueIndex, word: string): Float64Array {
  let row = index.similarity.get(word);
  if (!row) {
    if (index.similarity.size >= MEMO_LIMIT) index.similarity.clear();
    const letters = letterCount(word);
    row = Float64Array.from(index.vocabulary, (name) =>
      wordSimilarity(word, letters, name.word, name.letters),
    );
    index.similarity.set(word, row);
  }
  return row;
}

function scoreEntry(
  rows: readonly Float64Array[],
  compact: string,
  compactLetters: number,
  entry: NameEntry,
): number {
  if (compact === entry.compact) return 1;
  let precision = 0;
  for (const row of rows) precision += Math.max(...entry.tokens.map((t) => row[t] ?? 0));
  let recall = 0;
  for (const t of entry.tokens) recall += Math.max(...rows.map((row) => row[t] ?? 0));
  const tokenScore = (0.6 * precision) / rows.length + (0.4 * recall) / entry.tokens.length;
  const joinable = compact.length >= MIN_COMPACT_LENGTH && entry.compact.length >= MIN_COMPACT_LENGTH;
  const joined = joinable
    ? closeness(compact, entry.compact, Math.min(compactLetters, entry.compactLetters))
    : 0;
  return Math.max(tokenScore, joined);
}

function rank(index: CatalogueIndex, query: readonly string[]): MatchResult {
  const rows = query.map((word) => similarityRow(index, word));
  const compact = query.join("");
  const compactLetters = letterCount(compact);
  const bestByItem = new Map<number, number>();
  for (const entry of index.entries) {
    const score = scoreEntry(rows, compact, compactLetters, entry);
    if (score > (bestByItem.get(entry.itemId) ?? 0)) bestByItem.set(entry.itemId, score);
  }
  let best: { itemId: number; score: number } | null = null;
  let runnerUp = 0;
  for (const [itemId, score] of bestByItem) {
    if (!best || score > best.score) {
      runnerUp = best?.score ?? 0;
      best = { itemId, score };
    } else if (score > runnerUp) {
      runnerUp = score;
    }
  }
  if (!best) return { itemId: null, confidence: 0 };
  const tied = runnerUp >= best.score - TIE_MARGIN;
  const confidence = Math.round((tied ? best.score * TIE_PENALTY : best.score) * 100) / 100;
  // A tie is never a match, however strong: picking one of two equal candidates would be a guess.
  return { itemId: !tied && confidence >= MIN_MATCH_CONFIDENCE ? best.itemId : null, confidence };
}

/** Matches already-folded words. Used by the segmenter, which tries many spans of one line. */
export function matchTokens(query: readonly string[], catalogue: readonly CatalogueItem[]): MatchResult {
  if (query.length === 0) return { itemId: null, confidence: 0 };
  const index = indexFor(catalogue);
  const key = query.join(" ");
  let result = index.results.get(key);
  if (!result) {
    if (index.results.size >= MEMO_LIMIT) index.results.clear();
    result = rank(index, query);
    index.results.set(key, result);
  }
  return result;
}

/** Best catalogue item for a piece of text (an item name without its quantity). */
export function matchItem(text: string, catalogue: readonly CatalogueItem[]): MatchResult {
  return matchTokens(foldedTokens(text), catalogue);
}
