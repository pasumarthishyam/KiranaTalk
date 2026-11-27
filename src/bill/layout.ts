import type { BillModel } from "./bill-model";

/**
 * Pure layout for the bill image: model in, flat list of draw commands out.
 *
 * Text width comes from an injected `measure`, so the same layout runs against a browser canvas,
 * a server canvas (WhatsApp bot, later) or a fake in tests. Nothing here touches the DOM.
 * All coordinates are CSS pixels on a 1080 px wide sheet; `y` of a text command is its alphabetic
 * baseline.
 */

export type Measure = (text: string, font: string) => number;

export interface BillFonts {
  /** CSS font-family list, e.g. from `billFontStack()`. Latin first so digits come from Inter. */
  stack: string;
}

export type TextAlign = "left" | "right" | "center";

export interface TextCommand {
  kind: "text";
  /** What the text is, for tests and debugging ("item", "amount", "total", ...). */
  role: string;
  text: string;
  x: number;
  /** Alphabetic baseline. */
  y: number;
  font: string;
  colour: string;
  align: TextAlign;
  /** Measured width, so callers can check bounds without measuring again. */
  width: number;
}

export interface LineCommand {
  kind: "line";
  role: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  colour: string;
  lineWidth: number;
}

export interface RectCommand {
  kind: "rect";
  role: string;
  x: number;
  y: number;
  width: number;
  height: number;
  colour: string;
  /** true fills the rect; false strokes its outline with `lineWidth`. */
  fill: boolean;
  lineWidth: number;
  radius: number;
}

export type DrawCommand = TextCommand | LineCommand | RectCommand;

export interface BillLayout {
  width: number;
  height: number;
  commands: DrawCommand[];
}

export const BILL_COLOURS = {
  margin: "#FAF6EC",
  paper: "#FFFFFF",
  ink: "#16233F",
  blue: "#1F3FA6",
  stamp: "#C22F2F",
  muted: "#5E6370",
  ruleFine: "#9AA7CC",
  ruleHeavy: "#1F3FA6",
} as const;

export const BILL_WIDTH = 1080;

/** Paper-coloured band around the white sheet. */
const MARGIN = 36;
/** Space between the sheet's border and the content. */
const PADDING = 56;
const CONTENT_LEFT = MARGIN + PADDING;
const CONTENT_RIGHT = BILL_WIDTH - MARGIN - PADDING;
const CONTENT_WIDTH = CONTENT_RIGHT - CONTENT_LEFT;
const CENTRE = BILL_WIDTH / 2;

/** Native-script line height (Telugu vowel signs above, conjunct forms below). */
const LINE = 1.5;
const COLUMN_GUTTER = 32;
const MIN_ITEM_WIDTH = 240;

const TYPE = {
  shop: { size: 54, weight: 700 },
  phone: { size: 32, weight: 400 },
  title: { size: 38, weight: 700 },
  billNo: { size: 36, weight: 700 },
  date: { size: 34, weight: 400 },
  buyerLabel: { size: 30, weight: 400 },
  buyer: { size: 40, weight: 600 },
  header: { size: 30, weight: 600 },
  item: { size: 38, weight: 500 },
  cell: { size: 38, weight: 400 },
  amount: { size: 38, weight: 600 },
  totalLabel: { size: 40, weight: 700 },
  total: { size: 76, weight: 700 },
  notAvailable: { size: 32, weight: 400 },
  footer: { size: 26, weight: 400 },
} as const;

type TypeName = keyof typeof TYPE;

/** Rows of the item table: space above and below the text inside each ruled row. */
const ROW_PAD = 14;
const HEADER_PAD = 12;

export function fontFor(name: TypeName, fonts: BillFonts): string {
  const { size, weight } = TYPE[name];
  return `${weight} ${size}px ${fonts.stack}`;
}

function lineHeight(name: TypeName): number {
  return Math.ceil(TYPE[name].size * LINE);
}

/**
 * Baseline for text of `size` centred in a line box of `boxHeight` starting at `top`.
 * The 0.8 em ascent leaves about 0.45 em below the baseline at a 1.5 line height, which is
 * room for Telugu and Devanagari subjoined forms.
 */
function baselineIn(top: number, size: number, boxHeight: number): number {
  return Math.round(top + (boxHeight - size) / 2 + size * 0.8);
}

// ---------------------------------------------------------------------------------------------
// Word wrapping

interface Piece {
  text: string;
  /** A line may break before this piece. */
  breakBefore: boolean;
  space: boolean;
}

type SegmenterLike = {
  segment(input: string): Iterable<{ segment: string; isWordLike?: boolean }>;
};

function makeSegmenter(granularity: "word" | "grapheme"): SegmenterLike | null {
  const Segmenter = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  return Segmenter ? new Segmenter(undefined, { granularity }) : null;
}

const wordSegmenter = makeSegmenter("word");
const graphemeSegmenter = makeSegmenter("grapheme");

/**
 * Break opportunities: at whitespace, and between two word-like segments (scripts written
 * without spaces). Punctuation stays attached to its word, so "(1kg)" never splits.
 */
function pieces(text: string): Piece[] {
  if (!wordSegmenter) {
    return text.split(/(\s+)/).filter(Boolean).map((part, i) => {
      const space = /^\s+$/.test(part);
      return { text: part, space, breakBefore: i > 0 };
    });
  }
  const out: Piece[] = [];
  let previous: { space: boolean; wordLike: boolean } | null = null;
  for (const { segment, isWordLike } of wordSegmenter.segment(text)) {
    const space = /^\s+$/.test(segment);
    const wordLike = isWordLike === true;
    const breakBefore =
      previous !== null && (space || previous.space || (wordLike && previous.wordLike));
    if (!breakBefore && out.length > 0) {
      const last = out[out.length - 1]!;
      last.text += segment;
    } else {
      out.push({ text: segment, space, breakBefore });
    }
    previous = { space, wordLike };
  }
  return out;
}

function graphemes(text: string): string[] {
  if (!graphemeSegmenter) return Array.from(text);
  return Array.from(graphemeSegmenter.segment(text), (s) => s.segment);
}

/** Splits one over-long word at grapheme boundaries, never inside a cluster. */
function hardBreak(word: string, maxWidth: number, font: string, measure: Measure): string[] {
  const lines: string[] = [];
  let current = "";
  for (const g of graphemes(word)) {
    if (current && measure(current + g, font) > maxWidth) {
      lines.push(current);
      current = g;
    } else {
      current += g;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Greedy word wrap. Always returns at least one line (possibly empty). Leading and trailing
 * spaces of each line are dropped.
 */
export function wrapText(text: string, maxWidth: number, font: string, measure: Measure): string[] {
  const lines: string[] = [];
  let current = "";
  const push = () => {
    const trimmed = current.trim();
    if (trimmed) lines.push(trimmed);
    current = "";
  };
  for (const piece of pieces(text.trim())) {
    if (piece.space) {
      if (current) current += piece.text;
      continue;
    }
    const candidate = current + piece.text;
    if (measure(candidate.trim(), font) <= maxWidth) {
      current = candidate;
      continue;
    }
    push();
    if (measure(piece.text, font) <= maxWidth) {
      current = piece.text;
    } else {
      const parts = hardBreak(piece.text, maxWidth, font, measure);
      current = parts.pop() ?? "";
      lines.push(...parts);
    }
  }
  push();
  return lines.length > 0 ? lines : [""];
}

// ---------------------------------------------------------------------------------------------
// Layout

export function layoutBill(model: BillModel, measure: Measure, fonts: BillFonts): BillLayout {
  const commands: DrawCommand[] = [];
  const { labels } = model;

  const text = (
    role: string,
    type: TypeName,
    value: string,
    x: number,
    y: number,
    colour: string,
    align: TextAlign = "left",
  ): TextCommand => {
    const font = fontFor(type, fonts);
    const command: TextCommand = { kind: "text", role, text: value, x, y, font, colour, align, width: measure(value, font) };
    commands.push(command);
    return command;
  };
  const rule = (role: string, y: number, colour: string, lineWidth: number, x1 = CONTENT_LEFT, x2 = CONTENT_RIGHT) => {
    commands.push({ kind: "line", role, x1, y1: y, x2, y2: y, colour, lineWidth });
  };

  // Background and sheet come first; their height is patched once the content is laid out.
  const background: RectCommand = {
    kind: "rect", role: "background", x: 0, y: 0, width: BILL_WIDTH, height: 0,
    colour: BILL_COLOURS.margin, fill: true, lineWidth: 0, radius: 0,
  };
  const sheet: RectCommand = {
    kind: "rect", role: "sheet", x: MARGIN, y: MARGIN, width: BILL_WIDTH - 2 * MARGIN, height: 0,
    colour: BILL_COLOURS.paper, fill: true, lineWidth: 0, radius: 6,
  };
  const border: RectCommand = {
    kind: "rect", role: "border", x: MARGIN + 1, y: MARGIN + 1, width: BILL_WIDTH - 2 * MARGIN - 2, height: 0,
    colour: BILL_COLOURS.ruleFine, fill: false, lineWidth: 2, radius: 6,
  };
  commands.push(background, sheet, border);

  let y = MARGIN + PADDING;

  // Shop name and phone, centred.
  const shopFont = fontFor("shop", fonts);
  const shopLh = lineHeight("shop");
  for (const line of wrapText(model.shopName, CONTENT_WIDTH, shopFont, measure)) {
    text("shopName", "shop", line, CENTRE, baselineIn(y, TYPE.shop.size, shopLh), BILL_COLOURS.blue, "center");
    y += shopLh;
  }
  if (model.shopPhone.trim()) {
    const lh = Math.ceil(TYPE.phone.size * 1.4);
    text("phone", "phone", model.shopPhone, CENTRE, baselineIn(y, TYPE.phone.size, lh), BILL_COLOURS.muted, "center");
    y += lh;
  }

  // Blue double rule, like the printed head of a bill book.
  y += 20;
  rule("doubleRule", y, BILL_COLOURS.blue, 3);
  y += 7;
  rule("doubleRule", y, BILL_COLOURS.blue, 1.5);
  y += 30;

  // Bill title + stamped number on the left, date on the right.
  const rowH = 64;
  const rowBaseline = baselineIn(y, TYPE.title.size, rowH);
  const title = text("title", "title", labels.title, CONTENT_LEFT, rowBaseline, BILL_COLOURS.ink);
  const stampPadX = 16;
  const stampH = 56;
  const stampX = CONTENT_LEFT + title.width + 20;
  const billNoFont = fontFor("billNo", fonts);
  const billNoWidth = measure(model.billNo, billNoFont);
  commands.push({
    kind: "rect", role: "stamp", x: stampX, y: y + (rowH - stampH) / 2, width: billNoWidth + 2 * stampPadX,
    height: stampH, colour: BILL_COLOURS.stamp, fill: false, lineWidth: 2.5, radius: 8,
  });
  text("billNo", "billNo", model.billNo, stampX + stampPadX, rowBaseline, BILL_COLOURS.stamp);
  text("date", "date", model.date, CONTENT_RIGHT, rowBaseline, BILL_COLOURS.ink, "right");
  y += rowH;

  // Buyer.
  if (model.buyerName) {
    y += 16;
    const lh = lineHeight("buyer");
    const baseline = baselineIn(y, TYPE.buyer.size, lh);
    const label = text("buyerLabel", "buyerLabel", labels.to, CONTENT_LEFT, baseline, BILL_COLOURS.muted);
    const nameX = CONTENT_LEFT + label.width + 16;
    const nameLines = wrapText(model.buyerName, CONTENT_RIGHT - nameX, fontFor("buyer", fonts), measure);
    for (const line of nameLines) {
      text("buyer", "buyer", line, nameX, baselineIn(y, TYPE.buyer.size, lh), BILL_COLOURS.ink);
      y += lh;
    }
  }

  // Item table. Numeric columns are as wide as their widest cell; the item column takes the rest.
  y += 28;
  const headerFont = fontFor("header", fonts);
  const cellFont = fontFor("cell", fonts);
  const amountFont = fontFor("amount", fonts);
  const itemFont = fontFor("item", fonts);
  const widest = (header: string, cells: string[], font: string, min: number) =>
    Math.ceil(Math.max(min, measure(header, headerFont), ...cells.map((c) => measure(c, font))));

  const amountWidth = widest(labels.amount, model.lines.map((l) => l.amountText), amountFont, 140);
  const rateWidth = widest(labels.rate, model.lines.map((l) => l.rateText), cellFont, 110);
  const qtyWidth = widest(labels.quantity, model.lines.map((l) => l.qtyText), cellFont, 140);
  const amountRight = CONTENT_RIGHT;
  const rateRight = amountRight - amountWidth - COLUMN_GUTTER;
  const qtyRight = rateRight - rateWidth - COLUMN_GUTTER;
  const itemWidth = Math.max(MIN_ITEM_WIDTH, qtyRight - qtyWidth - COLUMN_GUTTER - CONTENT_LEFT);

  rule("tableTop", y, BILL_COLOURS.ruleFine, 1.5);
  const headerLh = lineHeight("header");
  const headerBaseline = baselineIn(y + HEADER_PAD, TYPE.header.size, headerLh);
  text("header", "header", labels.item, CONTENT_LEFT, headerBaseline, BILL_COLOURS.muted);
  text("header", "header", labels.quantity, qtyRight, headerBaseline, BILL_COLOURS.muted, "right");
  text("header", "header", labels.rate, rateRight, headerBaseline, BILL_COLOURS.muted, "right");
  text("header", "header", labels.amount, amountRight, headerBaseline, BILL_COLOURS.muted, "right");
  y += headerLh + 2 * HEADER_PAD;
  rule("headerRule", y, BILL_COLOURS.ruleFine, 2);

  const bodyLh = lineHeight("cell");
  model.lines.forEach((line, index) => {
    const nameLines = wrapText(line.name, itemWidth, itemFont, measure);
    const top = y + ROW_PAD;
    const firstBaseline = baselineIn(top, TYPE.cell.size, bodyLh);
    nameLines.forEach((nameLine, i) => {
      text("item", "item", nameLine, CONTENT_LEFT, baselineIn(top + i * bodyLh, TYPE.item.size, bodyLh), BILL_COLOURS.ink);
    });
    text("qty", "cell", line.qtyText, qtyRight, firstBaseline, BILL_COLOURS.ink, "right");
    text("rate", "cell", line.rateText, rateRight, firstBaseline, BILL_COLOURS.ink, "right");
    text("amount", "amount", line.amountText, amountRight, firstBaseline, BILL_COLOURS.ink, "right");
    y += nameLines.length * bodyLh + 2 * ROW_PAD;
    if (index < model.lines.length - 1) rule("rowRule", y, BILL_COLOURS.ruleFine, 1.5);
  });

  // Heavier rule, then the total.
  y += 2;
  rule("heavyRule", y, BILL_COLOURS.ruleHeavy, 3);
  const totalH = Math.ceil(TYPE.total.size * 1.4);
  y += 16;
  const totalBaseline = baselineIn(y, TYPE.total.size, totalH);
  text("totalLabel", "totalLabel", labels.total, CONTENT_LEFT, totalBaseline, BILL_COLOURS.ink);
  text("total", "total", model.totalText, amountRight, totalBaseline, BILL_COLOURS.blue, "right");
  y += totalH;

  // Items the shop did not have.
  if (model.notAvailable.length > 0) {
    y += 20;
    const font = fontFor("notAvailable", fonts);
    const lh = lineHeight("notAvailable");
    const sentence = `${labels.notAvailable}: ${model.notAvailable.join(", ")}`;
    for (const line of wrapText(sentence, CONTENT_WIDTH, font, measure)) {
      text("notAvailable", "notAvailable", line, CONTENT_LEFT, baselineIn(y, TYPE.notAvailable.size, lh), BILL_COLOURS.ink);
      y += lh;
    }
  }

  // Footer.
  y += 36;
  rule("footerRule", y, BILL_COLOURS.ruleFine, 1, CENTRE - 60, CENTRE + 60);
  y += 14;
  const footerLh = lineHeight("footer");
  text("footer", "footer", labels.footer, CENTRE, baselineIn(y, TYPE.footer.size, footerLh), BILL_COLOURS.muted, "center");
  y += footerLh;

  const height = Math.ceil(y + PADDING + MARGIN);
  background.height = height;
  sheet.height = height - 2 * MARGIN;
  border.height = height - 2 * MARGIN - 2;
  return { width: BILL_WIDTH, height, commands };
}
