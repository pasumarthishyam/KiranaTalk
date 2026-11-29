import { describe, expect, it } from "vitest";
import { billFontStack } from "@/bill/fonts";
import {
  BILL_COLOURS,
  BILL_WIDTH,
  layoutBill,
  wrapText,
  type BillLayout,
  type TextCommand,
} from "@/bill/layout";
import { FONTS, fakeMeasure, model } from "./fixtures";

const texts = (layout: BillLayout, role?: string): TextCommand[] =>
  layout.commands.filter(
    (c): c is TextCommand => c.kind === "text" && (role === undefined || c.role === role),
  );

const left = (c: TextCommand) =>
  c.align === "left" ? c.x : c.align === "right" ? c.x - c.width : c.x - c.width / 2;
const right = (c: TextCommand) => left(c) + c.width;

const LONG_NAME = "Aashirvaad Shudh Chakki Whole Wheat Atta Premium Family Pack";

describe("layoutBill", () => {
  it("is 1080 px wide with a computed height", () => {
    const layout = layoutBill(model(), fakeMeasure, FONTS);
    expect(layout.width).toBe(BILL_WIDTH);
    expect(layout.height).toBeGreaterThan(800);
    expect(Number.isInteger(layout.height)).toBe(true);
  });

  it("puts four columns in place with every amount's right edge on the same x", () => {
    const layout = layoutBill(model(), fakeMeasure, FONTS);
    const headers = texts(layout, "header");
    expect(headers.map((h) => h.text)).toEqual(["వస్తువు", "పరిమాణం", "ధర", "మొత్తం"]);
    const [item, qty, rate, amount] = headers as [TextCommand, TextCommand, TextCommand, TextCommand];
    expect(item.align).toBe("left");
    expect(right(item)).toBeLessThan(left(qty));
    expect(right(qty)).toBeLessThan(left(rate));
    expect(right(rate)).toBeLessThan(left(amount));

    for (const role of ["qty", "rate", "amount"] as const) {
      const cells = texts(layout, role);
      expect(cells).toHaveLength(3);
      const header = { qty, rate, amount }[role];
      for (const cell of cells) {
        expect(cell.align).toBe("right");
        expect(right(cell)).toBeCloseTo(right(header), 6);
      }
    }
    const amounts = texts(layout, "amount").map(right);
    expect(new Set(amounts).size).toBe(1);
    // The total lines up with the amounts too.
    expect(right(texts(layout, "total")[0]!)).toBeCloseTo(amounts[0]!, 6);

    // Item names start at the item column and end before the quantity column.
    for (const name of texts(layout, "item")) {
      expect(left(name)).toBe(left(item));
      expect(right(name)).toBeLessThanOrEqual(left(qty));
    }
    // Numbers sit on the same baseline as the first line of their item.
    const rowBaselines = texts(layout, "item").map((c) => c.y);
    expect(texts(layout, "amount").map((c) => c.y)).toEqual(rowBaselines);
  });

  it("wraps long item names by words and pushes following rows down", () => {
    const short = layoutBill(model(), fakeMeasure, FONTS);
    const base = model();
    const long = layoutBill(
      model({ lines: [{ ...base.lines[0]!, name: LONG_NAME }, ...base.lines.slice(1)] }),
      fakeMeasure,
      FONTS,
    );
    const names = texts(long, "item");
    expect(names.length).toBeGreaterThan(3);
    const wrapped = names.slice(0, names.length - 2);
    expect(wrapped.map((c) => c.text).join(" ")).toBe(LONG_NAME);
    // Each wrapped line is below the previous one.
    for (let i = 1; i < wrapped.length; i += 1) expect(wrapped[i]!.y).toBeGreaterThan(wrapped[i - 1]!.y);

    const shift = (wrapped.length - 1) * 57;
    const shortAmounts = texts(short, "amount");
    const longAmounts = texts(long, "amount");
    expect(longAmounts[0]!.y).toBe(shortAmounts[0]!.y);
    expect(longAmounts[1]!.y - shortAmounts[1]!.y).toBe(shift);
    expect(longAmounts[2]!.y - shortAmounts[2]!.y).toBe(shift);
    expect(long.height - short.height).toBe(shift);
  });

  it("grows in height with the number of lines", () => {
    const base = model();
    const heights = [1, 2, 5, 12].map(
      (n) =>
        layoutBill(
          model({ lines: Array.from({ length: n }, (_, i) => base.lines[i % 3]!) }),
          fakeMeasure,
          FONTS,
        ).height,
    );
    for (let i = 1; i < heights.length; i += 1) expect(heights[i]!).toBeGreaterThan(heights[i - 1]!);
  });

  it("shows the not-available line only when something was not available", () => {
    const without = layoutBill(model(), fakeMeasure, FONTS);
    expect(texts(without, "notAvailable")).toHaveLength(0);

    const many = Array.from({ length: 12 }, (_, i) => `Item number ${i + 1}`);
    const withList = layoutBill(model({ notAvailable: many }), fakeMeasure, FONTS);
    const lines = texts(withList, "notAvailable");
    expect(lines.length).toBeGreaterThan(1);
    expect(lines[0]!.text.startsWith("అందుబాటులో లేవు: Item number 1,")).toBe(true);
    expect(lines.map((l) => l.text).join(" ")).toBe(`అందుబాటులో లేవు: ${many.join(", ")}`);
    expect(withList.height).toBeGreaterThan(without.height);
  });

  it("keeps every text command inside the sheet, with a font and colour on every command", () => {
    const base = model();
    const layouts = [
      layoutBill(model(), fakeMeasure, FONTS),
      layoutBill(
        model({
          shopName: "Sri Venkateswara Lakshmi Narasimha General and Kirana Merchants",
          buyerName: null,
          lines: [
            { ...base.lines[0]!, name: "Supercalifragilisticexpialidociousandthensome" },
            ...base.lines,
          ],
          notAvailable: ["Bournvita", "Horlicks", "Maggi masala"],
          totalText: "₹1,23,456.50",
        }),
        fakeMeasure,
        FONTS,
      ),
    ];
    for (const layout of layouts) {
      for (const command of layout.commands) {
        expect(command.colour).toMatch(/^#[0-9A-F]{6}$/);
        if (command.kind !== "text") continue;
        expect(command.font).toMatch(/^\d{3} \d+px /);
        expect(command.font.endsWith(FONTS.stack)).toBe(true);
        expect(left(command)).toBeGreaterThanOrEqual(0);
        expect(right(command)).toBeLessThanOrEqual(BILL_WIDTH);
        expect(command.y).toBeGreaterThan(0);
        expect(command.y).toBeLessThan(layout.height);
      }
    }
    // Buyer row disappears when there is no buyer.
    expect(texts(layouts[1]!, "buyer")).toHaveLength(0);
    expect(texts(layouts[0]!, "buyer").map((c) => c.text)).toEqual(["Ramesh"]);
  });

  it("draws the bill number in stamp red inside a stamp box, and the total large and blue", () => {
    const layout = layoutBill(model(), fakeMeasure, FONTS);
    const billNo = texts(layout, "billNo")[0]!;
    expect(billNo.text).toBe("KT-0042");
    expect(billNo.colour).toBe("#C22F2F");
    const stamp = layout.commands.find((c) => c.role === "stamp");
    expect(stamp?.kind).toBe("rect");
    const total = texts(layout, "total")[0]!;
    expect(total.font.startsWith("700 76px")).toBe(true);
    expect(total.colour).toBe(BILL_COLOURS.blue);
    expect(texts(layout, "shopName")[0]!.font.startsWith("700 54px")).toBe(true);
    const date = texts(layout, "date")[0]!;
    expect(date.align).toBe("right");
    expect(date.y).toBe(billNo.y);
  });

  it("gives native-script rows at least 1.5x line height", () => {
    const base = model();
    const layout = layoutBill(
      model({ lines: [{ ...base.lines[0]!, name: "కంది పప్పు లక్ష్మి బ్రాండ్ ప్రీమియం నాణ్యత గల పప్పు" }] }),
      fakeMeasure,
      FONTS,
    );
    const names = texts(layout, "item");
    expect(names.length).toBeGreaterThan(1);
    expect(names[1]!.y - names[0]!.y).toBeGreaterThanOrEqual(38 * 1.5);
  });
});

describe("layoutBill with very wide number columns", () => {
  /** [left, right] of everything drawn in a column: its header and every cell. */
  const span = (cells: TextCommand[]): [number, number] => [
    Math.min(...cells.map(left)),
    Math.max(...cells.map(right)),
  ];

  const columns = (layout: BillLayout) => {
    const [itemH, qtyH, rateH, amountH] = texts(layout, "header") as [
      TextCommand,
      TextCommand,
      TextCommand,
      TextCommand,
    ];
    return [
      span([itemH, ...texts(layout, "item")]),
      span([qtyH, ...texts(layout, "qty")]),
      span([rateH, ...texts(layout, "rate")]),
      span([amountH, ...texts(layout, "amount")]),
    ];
  };

  const expectSafe = (layout: BillLayout) => {
    const cols = columns(layout);
    for (let i = 1; i < cols.length; i += 1) expect(cols[i - 1]![1]).toBeLessThan(cols[i]![0]);
    for (const command of texts(layout)) {
      expect(left(command)).toBeGreaterThanOrEqual(0);
      expect(right(command)).toBeLessThanOrEqual(BILL_WIDTH);
    }
    // The total and its label never collide.
    const label = texts(layout, "totalLabel")[0]!;
    const total = texts(layout, "total")[0]!;
    expect(right(label) < left(total) || total.y > label.y).toBe(true);
  };

  it("keeps columns apart with lakh amounts (paise 123456750) and a long Telugu unit", () => {
    // 123456750 paise, as formatRupees prints it.
    const lakhs = "₹12,34,567.50";
    const qty = "1,000 క్వింటాళ్ళు బస్తాలు";
    const layout = layoutBill(
      model({
        lines: [
          { name: "కంది పప్పు లక్ష్మి బ్రాండ్ ప్రీమియం", qtyText: qty, rateText: lakhs, amountText: lakhs },
          { name: "Sunflower oil", qtyText: "2 కిలో", rateText: "₹140", amountText: lakhs },
        ],
        totalText: "₹1,23,45,675.00",
      }),
      fakeMeasure,
      FONTS,
    );
    expectSafe(layout);

    // Every item line fits in the room left of the quantity column.
    const [, qtyCol] = columns(layout) as [[number, number], [number, number]];
    for (const name of texts(layout, "item")) expect(right(name)).toBeLessThanOrEqual(qtyCol[0]);

    // The quantity is still all there, split only at spaces.
    const firstRowY = texts(layout, "amount")[0]!.y;
    const secondRowY = texts(layout, "amount")[1]!.y;
    const qtyFirstRow = texts(layout, "qty").filter((c) => c.y < secondRowY);
    expect(qtyFirstRow.map((c) => c.text).join(" ")).toBe(qty);
    expect(qtyFirstRow[0]!.y).toBe(firstRowY);
    // The row grew to hold every quantity line.
    expect(secondRowY).toBeGreaterThan(Math.max(...qtyFirstRow.map((c) => c.y)));

    // Header, item, qty, rate and amount share one smaller font size for this bill.
    const sizes = new Set(
      ["item", "qty", "rate", "amount"].flatMap((role) =>
        texts(layout, role).map((c) => /(\d+)px/.exec(c.font)?.[1]),
      ),
    );
    expect(sizes.size).toBe(1);
    expect(Number([...sizes][0])).toBeLessThan(38);
  });

  it("wraps the quantity at full size before shrinking anything", () => {
    const layout = layoutBill(
      model({
        lines: [
          { name: "Bellam", qtyText: "12 పెద్ద బస్తాలు", rateText: "₹2,450", amountText: "₹1,23,456.50" },
          { name: "Rice", qtyText: "1 కిలో", rateText: "₹60", amountText: "₹60" },
        ],
      }),
      fakeMeasure,
      FONTS,
    );
    expectSafe(layout);
    const qty = texts(layout, "qty");
    expect(qty.map((c) => c.text)).toEqual(["12 పెద్ద", "బస్తాలు", "1 కిలో"]);
    for (const c of qty) expect(c.font.startsWith("400 38px")).toBe(true);
    expect(qty[1]!.y - qty[0]!.y).toBe(57);
    expect(texts(layout, "amount")[1]!.y).toBe(qty[2]!.y);
  });

  it("leaves ordinary bills untouched: one quantity line per row at full size", () => {
    const layout = layoutBill(model(), fakeMeasure, FONTS);
    expectSafe(layout);
    expect(texts(layout, "qty")).toHaveLength(3);
    expect(texts(layout, "total")[0]!.y).toBe(texts(layout, "totalLabel")[0]!.y);
  });
});

describe("wrapText", () => {
  const font = "400 38px Inter";
  it("breaks at spaces and keeps punctuation with its word", () => {
    const lines = wrapText("Toor dal (1kg) premium", 9 * 38 * 0.55, font, fakeMeasure);
    expect(lines).toEqual(["Toor dal", "(1kg)", "premium"]);
  });

  it("breaks an over-long word between graphemes, never inside a Telugu cluster", () => {
    const word = "లక్ష్మిలక్ష్మిలక్ష్మి";
    const lines = wrapText(word, 6 * 38 * 0.55, font, fakeMeasure);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join("")).toBe(word);
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    const clusters = Array.from(segmenter.segment(word), (s) => s.segment);
    let offset = 0;
    const boundaries = new Set(clusters.map((c) => (offset += c.length)));
    offset = 0;
    for (const l of lines.slice(0, -1)) {
      offset += l.length;
      expect(boundaries.has(offset)).toBe(true);
    }
  });

  it("returns one empty line for empty text", () => {
    expect(wrapText("   ", 100, font, fakeMeasure)).toEqual([""]);
  });
});

describe("billFontStack", () => {
  it("puts Latin first, then Telugu and Devanagari, then fallbacks and sans-serif", () => {
    const stack = billFontStack({
      latin: "'inter', 'inter Fallback'",
      latinExt: "'interExt', 'interExt Fallback'",
      telugu: "'telugu', 'telugu Fallback'",
      devanagari: "'deva', 'deva Fallback'",
    });
    expect(stack).toBe(
      "'inter', 'interExt', 'telugu', 'deva', 'inter Fallback', 'interExt Fallback', 'telugu Fallback', 'deva Fallback', sans-serif",
    );
  });
});
