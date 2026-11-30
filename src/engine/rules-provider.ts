/**
 * The deterministic understanding provider used when no Claude key is set (spec 7.4).
 * Text is split on new lines, commas and sentence punctuation; each piece is segmented into lines
 * (segment.ts), so run-on speech with no separators works too. Greetings and small talk are dropped,
 * "same as yesterday" phrases set `relativeToUsual`, and an item said twice keeps the last quantity.
 */
import { rupeesToPaise } from "@/lib/money";
import { readAmount } from "./amount-words";
import { matchTokens, type MatchResult } from "./match";
import { foldToken, tokenise, type Token } from "./normalise";
import { normaliseMoney } from "./order-prices";
import {
  HINDI_DO,
  REPEAT_PHRASES,
  VERB_STEMS_BEFORE_DO,
  actionOf,
  isCurrencyWord,
  isEachWord,
  isFiller,
  isFixJoinWord,
  isFixRequestWord,
  isPerWord,
  isRateWord,
  isTotalWord,
} from "./order-words";
import { dropPackSizes } from "./pack-sizes";
import { numberValue, quantityTokens, unitOf } from "./parse-quantity";
import { splitRatePhrases, type RatePhrase } from "./rate-phrases";
import { segmentOrder, type SegmentCorrection, type SegmentLine, type SegmentPrice } from "./segment";
import { transliterateName } from "./transliterate";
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

/** Ids below zero stand for draft lines kept as said (no catalogue item), so a fix can name them. */
const saidLineId = (index: number): number => -(index + 1);

/**
 * The draft as a catalogue that fixes are matched against first: its items, each with its line's
 * heard words as an extra alias, and every line kept as said ("MTR Sambar") as an item of its own,
 * with an id below zero, under its name in the three scripts.
 */
function draftCatalogue(catalogue: CatalogueItem[], draft: InterpretFixInput["draft"]): CatalogueItem[] {
  const heard = new Map<number, string[]>();
  const said: CatalogueItem[] = [];
  draft.forEach((line, index) => {
    const words = line.heardText.trim();
    if (line.itemId !== null) {
      heard.set(line.itemId, [...(heard.get(line.itemId) ?? []), ...(words === "" ? [] : [words])]);
      return;
    }
    if (words === "") return;
    said.push({
      id: saidLineId(index),
      nameEn: words,
      nameTe: transliterateName(words, "te"),
      nameHi: transliterateName(words, "hi"),
      aliases: [transliterateName(words, "en")],
      defaultUnit: line.unit,
      ratePaise: null,
      rateUpdatedAt: null,
      rateType: "fixed",
    });
  });
  return [
    ...catalogue
      .filter((item) => heard.has(item.id))
      .map((item) => ({ ...item, aliases: [...item.aliases, ...(heard.get(item.id) ?? [])] })),
    ...said,
  ];
}

/** Folded words written in Latin letters, so "సాంబార్" can find a line kept as "Sambar". */
const romanised = (words: readonly string[]): string[] =>
  words.map((word) => foldToken(transliterateName(word, "en").toLowerCase()));

/**
 * The item a fix names: a draft line first (also read in Latin letters, for a line kept as said in
 * another script than the fix was heard in), then the whole catalogue.
 */
function resolve(words: string[], onDraft: CatalogueItem[], catalogue: CatalogueItem[]): MatchResult {
  const first = matchTokens(words, onDraft);
  if (first.itemId !== null) return unlessListedBetter(first, words, catalogue);
  const latin = romanised(words);
  const said = saidLinesOf(onDraft);
  const second =
    said.length > 0 && latin.some((word, at) => word !== words[at])
      ? matchTokens(latin, said)
      : { itemId: null, confidence: 0 };
  return second.itemId !== null
    ? unlessListedBetter(second, words, catalogue)
    : matchTokens(words, catalogue);
}

/**
 * A line kept as said takes a fix only when the words fit it at least as well as they fit an item in
 * the shop's list: "sugar 2 kg" is Sugar, not the line "Sugar free", while "sambar" stays the line
 * "MTR Sambar" on the bill rather than Sambar Powder in the list.
 */
function unlessListedBetter(
  match: MatchResult,
  words: readonly string[],
  catalogue: CatalogueItem[],
): MatchResult {
  if (match.itemId === null || match.itemId >= 0 || match.confidence >= 1) return match;
  const listed = matchTokens(words, catalogue);
  return listed.itemId !== null && listed.confidence > match.confidence ? listed : match;
}

/** The lines kept as said within a draft catalogue; one array per draft catalogue, so its match index is reused. */
const saidLinesCache = new WeakMap<CatalogueItem[], CatalogueItem[]>();
function saidLinesOf(onDraft: CatalogueItem[]): CatalogueItem[] {
  let said = saidLinesCache.get(onDraft);
  if (!said) {
    said = onDraft.filter((item) => item.id < 0);
    saidLinesCache.set(onDraft, said);
  }
  return said;
}

function fixFor(line: SegmentLine, match: MatchResult, onDraft: ReadonlySet<number>): FixOp | null {
  const { heard, qty, unit } = line;
  const added = (): FixOp => ({
    op: "add",
    itemId: match.itemId,
    qty,
    unit,
    heard,
    confidence: match.confidence,
    ...(match.itemId === null && line.name !== "" ? { name: line.name } : {}),
  });
  if (line.action === "add") return added();
  if (match.itemId === null) return null;
  if (line.action === "remove") return { op: "remove", itemId: match.itemId, heard };
  if (!onDraft.has(match.itemId)) return added();
  return qty === null ? null : { op: "set_qty", itemId: match.itemId, qty, unit, heard };
}

/** A spoken rate in paise, or null when none was said or it is not a usable price (zero). */
function spokenRatePaise(phrase: RatePhrase): number | null {
  const paise = phrase.rupees === null ? null : rupeesToPaise(phrase.rupees);
  return paise !== null && paise > 0 ? paise : null;
}

const DIGITS = /^\d+(?:\.\d+)?$/;

/**
 * "sugar rate fifty", "పప్పు నూట యాభై రూపాయలు", "चीनी का रेट पचास रुपये", "rate 2 hundred": an amount
 * said in words straight after a rate word or straight before a currency word, written as digits,
 * so the rate reader (digits only) can take it. Number words anywhere else are left alone: they are
 * quantities. Text with no such amount comes back unchanged.
 */
function amountsAsDigits(segment: string): string {
  const tokens = quantityTokens(segment);
  const keys = tokens.map((token) => token.key);
  const out: string[] = [];
  let changed = false;
  let at = 0;
  while (at < tokens.length) {
    const read = readAmount(keys, at);
    // A plain number is already digits; "2 hundred" is not.
    const amount = read && DIGITS.test(keys[at] ?? "") && read.end === at + 1 ? null : read;
    const marked =
      amount !== null && (isCurrencyWord(keys[amount.end] ?? "") || isRateWord(keys[at - 1] ?? ""));
    if (amount && marked) {
      out.push(String(amount.value));
      at = amount.end;
      changed = true;
    } else {
      out.push(tokens[at]?.raw ?? "");
      at += 1;
    }
  }
  return changed ? out.filter((word) => word !== "").join(" ") : segment;
}

function ratesIn(segment: string, onDraft: CatalogueItem[], catalogue: CatalogueItem[]): FixOp[] {
  return splitRatePhrases(segment).flatMap((phrase): FixOp[] => {
    const ratePaise = spokenRatePaise(phrase);
    const { itemId } = resolve(phrase.words, onDraft, catalogue);
    return itemId === null || ratePaise === null
      ? []
      : [{ op: "set_rate", itemId, ratePaise, heard: phrase.heard }];
  });
}

/** The rates said in a segment, read from digits and from amounts said in words beside a rate or rupees word. */
function rateFixes(segment: string, onDraft: CatalogueItem[], catalogue: CatalogueItem[]): FixOp[] {
  return ratesIn(amountsAsDigits(segment), onDraft, catalogue);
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

/**
 * True for a word that could name an item: not a number or amount word, a unit, filler, an add or
 * remove word, or a money word.
 */
function couldNameItem(key: string): boolean {
  return (
    key !== "" &&
    numberValue(key) === null &&
    readAmount([key], 0) === null &&
    unitOf(key) === null &&
    !isFiller(key) &&
    actionOf(key) === undefined &&
    !isRateWord(key) &&
    !isCurrencyWord(key) &&
    !isPerWord(key) &&
    !isTotalWord(key) &&
    !isEachWord(key) &&
    key !== "half" &&
    key !== "quarter"
  );
}

/**
 * One fix per piece: drops the words that only ask for the change ("change", "make") and splits a
 * segment at a joining word ("... and ...", "... और ...") when both sides name something. "one and a
 * half kilo", "one hundred and forty" and "chawal aur ek kilo" have nothing to name on one side of
 * the word, so they stay whole and are read as before.
 */
function fixSegments(segment: string): string[] {
  const words = segment
    .split(/\s+/)
    .filter((part) => part !== "")
    .map((word) => {
      const [token, ...rest] = tokenise(word);
      return { word, key: rest.length === 0 ? (token?.key ?? "") : "" };
    })
    .filter(({ key }) => !isFixRequestWord(key));
  const pieces: string[][] = [[]];
  let from = 0;
  words.forEach(({ word, key }, at) => {
    const nextJoin = words.findIndex((other, index) => index > at && isFixJoinWord(other.key));
    const before = words.slice(from, at);
    const after = words.slice(at + 1, nextJoin < 0 ? words.length : nextJoin);
    const joins =
      isFixJoinWord(key) &&
      before.some((other) => couldNameItem(other.key)) &&
      after.some((other) => couldNameItem(other.key));
    if (joins) {
      pieces.push([]);
      from = at + 1;
    } else {
      pieces.at(-1)?.push(word);
    }
  });
  return pieces.map((piece) => piece.join(" ")).filter((piece) => piece !== "");
}

/**
 * Ids below zero become the names of the draft lines they stand for, so the fix reaches a line kept
 * as said.
 */
function namingSaidLines(ops: FixOp[], draft: InterpretFixInput["draft"]): FixOp[] {
  return ops.flatMap((op): FixOp[] => {
    if (op.itemId === null || op.itemId >= 0) return [op];
    const lineName = draft[-op.itemId - 1]?.heardText.trim() ?? "";
    if (lineName === "") return [];
    switch (op.op) {
      case "add":
        return [{ ...op, itemId: null, name: lineName, confidence: 1 }];
      case "set_qty":
        return [{ op: "set_qty", itemId: null, lineName, qty: op.qty, unit: op.unit, heard: op.heard }];
      case "remove":
        return [{ op: "remove", itemId: null, lineName, heard: op.heard }];
      case "set_rate":
        return [{ op: "set_rate", itemId: null, lineName, ratePaise: op.ratePaise, heard: op.heard }];
    }
  });
}

function interpretFix({ text, catalogue, draft }: InterpretFixInput): FixOp[] {
  const onDraft = draftCatalogue(catalogue, draft);
  const onDraftIds = new Set(onDraft.map((item) => item.id));
  const matched = (piece: SegmentLine): MatchResult =>
    piece.itemId !== null
      ? unlessListedBetter({ itemId: piece.itemId, confidence: piece.confidence }, piece.words, catalogue)
      : resolve(piece.words, onDraft, catalogue);
  const ops: FixOp[] = [];
  for (const segment of normaliseMoney(text).split(SEGMENT_BREAK).flatMap(fixSegments)) {
    const { tokens } = prepare(segment);
    // "pappu rate 150", "pappu 150 rupees", "pappu kiloki 150" and "pappu 150/kg" set a rate, never a
    // quantity of 150. A quantity said with its unit beside the price ("rice 2 kilo 100 rupees") is
    // kept as its own fix, before the rate.
    if (saysRate(tokens)) {
      for (const piece of segmentOrder(tokens, onDraft, { prices: true })) {
        if (piece.kind !== "line" || piece.qty === null || piece.unit === null) continue;
        const op = fixFor(piece, matched(piece), onDraftIds);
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
      const op = fixFor(piece, matched(piece), onDraftIds);
      if (op) ops.push(op);
    }
  }
  return namingSaidLines(ops, draft);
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
