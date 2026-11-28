/**
 * The deterministic understanding provider used when no Claude key is set (spec 7.4).
 * Text is split on new lines, commas and sentence punctuation; each piece is segmented into lines
 * (segment.ts), so run-on speech with no separators works too. Greetings and small talk are dropped,
 * "same as yesterday" phrases set `relativeToUsual`, and an item said twice keeps the last quantity.
 */
import { rupeesToPaise } from "@/lib/money";
import { matchTokens, type MatchResult } from "./match";
import { tokenise, type Token } from "./normalise";
import { normaliseMoney } from "./order-prices";
import {
  HINDI_DO,
  REPEAT_PHRASES,
  VERB_STEMS_BEFORE_DO,
  isCurrencyWord,
  isPerWord,
  isRateWord,
} from "./order-words";
import { dropPackSizes } from "./pack-sizes";
import { quantityTokens, unitOf } from "./parse-quantity";
import { splitRatePhrases, type RatePhrase } from "./rate-phrases";
import { segmentOrder, type SegmentCorrection, type SegmentLine, type SegmentPrice } from "./segment";
import type {
  CatalogueItem,
  ExtractOrderInput,
  ExtractResult,
  ExtractedLine,
  FixOp,
  InterpretFixInput,
  RateUpdate,
  SpokenCatalogueItem,
  SpokenTextInput,
  UnderstandingProvider,
} from "./types";

const SEGMENT_BREAK = /\r?\n|[,;!?।॥|]+|(?<!\d)\.|\.(?!\d)/;
const LINE_BREAK = /\r?\n/;
/** "1. " or "2) " starting a typed line numbers the list; it is never a quantity. */
const LIST_NUMBER = /^\s*\d{1,3}\s*[.)]\s+/;
/** Sentence punctuation marks a speech transcript rather than a typed list. */
const SENTENCE_END = /[!?।॥]|(?<!\d)\.|\.(?!\d)/;
/** Longest first, so "kal wala order" is removed whole rather than leaving "order" behind. */
const REPEAT = REPEAT_PHRASES.map((phrase) => tokenise(phrase).map((token) => token.key)).sort(
  (a, b) => b.length - a.length,
);
const STEMS = new Set(VERB_STEMS_BEFORE_DO.map((stem) => stem.normalize("NFC")));
const DO = new Set(HINDI_DO.map((word) => word.normalize("NFC")));
/** Unmatched words with no quantity are reported only when this short; longer runs are small talk. */
const MAX_UNMATCHED_WORDS = 3;

/** The no-key understanding provider: deterministic, synchronous work wrapped in promises. */
export function createRulesProvider(): UnderstandingProvider {
  return {
    name: "rules",
    extractOrder: (input) => Promise.resolve(extractOrder(withoutPackSizes(input))),
    interpretFix: (input) => Promise.resolve(interpretFix(withoutPackSizes(input))),
    extractRates: (input) => Promise.resolve(extractRates(withoutPackSizes(input))),
    extractCatalogueItems: (input) => Promise.resolve(extractCatalogueItems(withoutPackSizes(input))),
  };
}

/** "Rice 2 bags (25kg)": the bracketed pack size is not a correction of the quantity. */
function withoutPackSizes<T extends { text: string }>(input: T): T {
  return { ...input, text: dropPackSizes(input.text) };
}

function indexOfSequence(tokens: readonly Token[], phrase: readonly string[]): number {
  for (let at = 0; at + phrase.length <= tokens.length; at += 1) {
    if (phrase.every((key, offset) => tokens[at + offset]?.key === key)) return at;
  }
  return -1;
}

/** Tokenises one segment, removes "same as yesterday" phrases and merges Hindi "de do" style verbs. */
function prepare(segment: string): { tokens: Token[]; repeat: boolean } {
  let tokens = quantityTokens(segment);
  let repeat = false;
  for (const phrase of REPEAT) {
    for (let at = indexOfSequence(tokens, phrase); at >= 0; at = indexOfSequence(tokens, phrase)) {
      tokens = [...tokens.slice(0, at), ...tokens.slice(at + phrase.length)];
      repeat = true;
    }
  }
  const merged: Token[] = [];
  for (const token of tokens) {
    const last = merged.at(-1);
    if (last && DO.has(token.key) && STEMS.has(last.key))
      merged[merged.length - 1] = { raw: `${last.raw} ${token.raw}`, key: last.key };
    else merged.push(token);
  }
  return { tokens: merged, repeat };
}

const toExtracted = (line: SegmentLine): ExtractedLine => ({
  itemId: line.itemId,
  heard: line.heard,
  qty: line.qty,
  unit: line.unit,
  confidence: line.confidence,
  action: line.action,
  ...(line.price ? { price: line.price } : {}),
});

/** "rice 2 kilo, no, 3 kilo": the lone quantity replaces the one before it. */
function corrected(line: ExtractedLine, correction: SegmentCorrection): ExtractedLine {
  return {
    ...line,
    qty: correction.qty ?? line.qty,
    unit: correction.unit ?? line.unit,
    action: line.action === "remove" ? "set" : line.action,
  };
}

/**
 * "pappu 2 kilo, kilo ki 150": a price said with no item belongs to the line before. A later price
 * replaces an earlier one; a line being removed takes no price. "oka packet 50 rupayalu" on a line
 * with no quantity makes it one packet.
 */
function priced(line: ExtractedLine, piece: SegmentPrice): ExtractedLine {
  if (line.action === "remove") return line;
  const oneUnit = piece.ofOne && line.qty === null ? piece.price.unit : null;
  return oneUnit ? { ...line, qty: 1, unit: oneUnit, price: piece.price } : { ...line, price: piece.price };
}

/** Spec 7.3 rule 2: an item said twice keeps the last stated quantity (and price), at its first position. */
function mergeRepeats(lines: ExtractedLine[]): ExtractedLine[] {
  const merged: ExtractedLine[] = [];
  const positions = new Map<number, number>();
  for (const line of lines) {
    const at = line.itemId === null ? undefined : positions.get(line.itemId);
    const previous = at === undefined ? undefined : merged[at];
    if (at === undefined || !previous) {
      if (line.itemId !== null) positions.set(line.itemId, merged.length);
      merged.push(line);
      continue;
    }
    const price = line.price ?? previous.price;
    merged[at] = {
      ...line,
      qty: line.qty ?? previous.qty,
      unit: line.unit ?? previous.unit,
      ...(price ? { price } : {}),
    };
  }
  return merged;
}

/**
 * What to do with words that matched no item. In a typed list every line is meant as an item, so
 * "Palukul 2" and "Sealar" are kept for the retailer, and so is "Palukul 50 rupees". In speech (text
 * with sentence punctuation) unknown words are chatter ("300 people for lunch") unless they come with
 * a unit.
 */
function unknownKind(line: SegmentLine, spoken: boolean): "line" | "unmatched" | "ignore" {
  if (line.action === "remove") return "ignore";
  if (line.unit !== null || ((line.qty !== null || line.price) && !spoken)) return "line";
  return line.qty === null && !spoken && line.words.length <= MAX_UNMATCHED_WORDS ? "unmatched" : "ignore";
}

/**
 * Reads an order line by line. A lone quantity or price corrects the item before it only within the
 * same line, so a quantity or price on a line of its own never rewrites the previous line.
 */
function extractOrder({ text: said, catalogue }: ExtractOrderInput): ExtractResult {
  const text = normaliseMoney(said);
  const textLines = text.split(LINE_BREAK).map((line) => line.replace(LIST_NUMBER, ""));
  const spoken = textLines.some((line) => SENTENCE_END.test(line));
  const lines: ExtractedLine[] = [];
  const unmatched: string[] = [];
  let relativeToUsual = false;
  for (const textLine of textLines) {
    const firstOfLine = lines.length;
    for (const segment of textLine.split(SEGMENT_BREAK)) {
      const { tokens, repeat } = prepare(segment);
      relativeToUsual ||= repeat;
      for (const piece of segmentOrder(tokens, catalogue, { prices: true })) {
        // "sugar 2 kg, oil 1 packet, total 500 rupees": a total closing an order of several lines is the
        // bill's, not the last line's (unless lines already carry their own totals).
        if (
          piece.kind === "price" &&
          piece.total &&
          lines.length >= 2 &&
          !lines.some((line) => line.price?.basis === "line")
        )
          continue;
        if (piece.kind === "correction" || piece.kind === "price") {
          const last = lines.at(-1);
          if (last && lines.length > firstOfLine)
            lines[lines.length - 1] = piece.kind === "price" ? priced(last, piece) : corrected(last, piece);
          continue;
        }
        const kind = piece.itemId !== null ? "line" : unknownKind(piece, spoken);
        if (kind === "line") lines.push(toExtracted(piece));
        else if (kind === "unmatched") unmatched.push(piece.heard);
      }
    }
  }
  return { relativeToUsual, lines: mergeRepeats(lines), unmatched };
}

/** The draft's items, with each line's heard words as an extra alias, so fixes resolve against them first. */
function draftCatalogue(catalogue: CatalogueItem[], draft: InterpretFixInput["draft"]): CatalogueItem[] {
  const heard = new Map<number, string[]>();
  for (const line of draft) {
    if (line.itemId === null) continue;
    heard.set(
      line.itemId,
      [...(heard.get(line.itemId) ?? []), line.heardText].filter((text) => text.trim() !== ""),
    );
  }
  return catalogue
    .filter((item) => heard.has(item.id))
    .map((item) => ({ ...item, aliases: [...item.aliases, ...(heard.get(item.id) ?? [])] }));
}

function resolve(words: string[], onDraft: CatalogueItem[], catalogue: CatalogueItem[]): MatchResult {
  const first = matchTokens(words, onDraft);
  return first.itemId !== null ? first : matchTokens(words, catalogue);
}

function fixFor(line: SegmentLine, match: MatchResult, onDraft: ReadonlySet<number>): FixOp | null {
  const { heard, qty, unit } = line;
  if (line.action === "add")
    return { op: "add", itemId: match.itemId, qty, unit, heard, confidence: match.confidence };
  if (match.itemId === null) return null;
  if (line.action === "remove") return { op: "remove", itemId: match.itemId, heard };
  if (!onDraft.has(match.itemId))
    return { op: "add", itemId: match.itemId, qty, unit, heard, confidence: match.confidence };
  return qty === null ? null : { op: "set_qty", itemId: match.itemId, qty, unit, heard };
}

/** A spoken rate in paise, or null when none was said or it is not a usable price (zero). */
function spokenRatePaise(phrase: RatePhrase): number | null {
  const paise = phrase.rupees === null ? null : rupeesToPaise(phrase.rupees);
  return paise !== null && paise > 0 ? paise : null;
}

function rateFixes(segment: string, onDraft: CatalogueItem[], catalogue: CatalogueItem[]): FixOp[] {
  return splitRatePhrases(segment).flatMap((phrase): FixOp[] => {
    const ratePaise = spokenRatePaise(phrase);
    const { itemId } = resolve(phrase.words, onDraft, catalogue);
    return itemId === null || ratePaise === null
      ? []
      : [{ op: "set_rate", itemId, ratePaise, heard: phrase.heard }];
  });
}

/** A rate, currency or per word ("kilo ki", "per kg", "150/kg") in a fix: the fix sets a rate. */
function saysRate(tokens: readonly Token[]): boolean {
  return tokens.some(
    (token, at) =>
      isRateWord(token.key) ||
      isCurrencyWord(token.key) ||
      token.per === true ||
      (isPerWord(token.key) &&
        (unitOf(tokens[at - 1]?.key ?? "") !== null || unitOf(tokens[at + 1]?.key ?? "") !== null)),
  );
}

function interpretFix({ text, catalogue, draft }: InterpretFixInput): FixOp[] {
  const onDraft = draftCatalogue(catalogue, draft);
  const onDraftIds = new Set(onDraft.map((item) => item.id));
  const ops: FixOp[] = [];
  for (const segment of normaliseMoney(text).split(SEGMENT_BREAK)) {
    const { tokens } = prepare(segment);
    // "pappu rate 150", "pappu 150 rupees", "pappu kiloki 150" and "pappu 150/kg" set a rate, never a
    // quantity of 150. A quantity said with its unit beside the price ("rice 2 kilo 100 rupees") is
    // kept as its own fix, before the rate.
    if (saysRate(tokens)) {
      for (const piece of segmentOrder(tokens, onDraft, { prices: true })) {
        if (piece.kind !== "line" || piece.qty === null || piece.unit === null) continue;
        const match =
          piece.itemId !== null
            ? { itemId: piece.itemId, confidence: piece.confidence }
            : matchTokens(piece.words, catalogue);
        const op = fixFor(piece, match, onDraftIds);
        if (op && (op.op === "set_qty" || op.op === "add")) ops.push(op);
      }
      ops.push(...rateFixes(segment, onDraft, catalogue));
      continue;
    }
    for (const piece of segmentOrder(tokens, onDraft)) {
      if (piece.kind === "price") continue;
      const last = ops.at(-1);
      if (piece.kind === "correction") {
        if (last && (last.op === "set_qty" || last.op === "add") && piece.qty !== null) {
          ops[ops.length - 1] = { ...last, qty: piece.qty, unit: piece.unit ?? last.unit };
        }
        continue;
      }
      const match =
        piece.itemId !== null
          ? { itemId: piece.itemId, confidence: piece.confidence }
          : matchTokens(piece.words, catalogue);
      const op = fixFor(piece, match, onDraftIds);
      if (op) ops.push(op);
    }
  }
  return ops;
}

function extractRates({ text, catalogue }: SpokenTextInput): RateUpdate[] {
  return splitRatePhrases(text).flatMap((phrase): RateUpdate[] => {
    const ratePaise = spokenRatePaise(phrase);
    const { itemId } = matchTokens(phrase.words, catalogue);
    return itemId === null || ratePaise === null
      ? []
      : [{ itemId, ratePaise, unit: phrase.unit, heard: phrase.heard }];
  });
}

function extractCatalogueItems({ text, catalogue }: SpokenTextInput): SpokenCatalogueItem[] {
  return splitRatePhrases(text).flatMap((phrase): SpokenCatalogueItem[] => {
    if (phrase.words.length === 0) return [];
    const { itemId, confidence } = matchTokens(phrase.words, catalogue);
    return [
      {
        itemId,
        name: phrase.name,
        unit: phrase.unit,
        ratePaise: spokenRatePaise(phrase),
        confidence,
      },
    ];
  });
}
