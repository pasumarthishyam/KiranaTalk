import { describe, expect, it } from "vitest";
import { BLANK_CELL, formatBillDate, toBillModel } from "@/bill/bill-model";
import { billFileName } from "@/bill/render-png";
import { translator } from "@/i18n";
import { line, order, shop } from "./fixtures";

const sample = () =>
  order({
    lines: [
      line({ name: "కంది పప్పు", qtyMilli: 1500, unit: "kg", ratePaise: 14000 }),
      line({ name: "Sunflower oil", qtyMilli: 2000, unit: "l", ratePaise: 122500 }),
      line({ name: "సబ్బు", qtyMilli: 3000, unit: "piece", ratePaise: 3550 }),
    ],
    totalPaise: 21000 + 245000 + 10650,
    notAvailable: ["Bournvita"],
  });

describe("toBillModel with a price said in the order", () => {
  const saidLine = (qtyMilli: number, unit: "kg" | "packet", paise: number, ratePaise: number) =>
    line({
      name: "Said",
      qtyMilli,
      unit,
      ratePaise,
      amountPaise: paise,
      saidPrice: { paise, basis: "line", unit: null, read: "line", forQtyMilli: qtyMilli },
    });

  it("leaves the rate blank when the worked-out rate does not multiply back", () => {
    // ₹1,000 for 3 packets: ₹333.33 × 3 would print ₹999.99 against an amount of ₹1,000.
    const m = toBillModel(
      order({ lines: [saidLine(3000, "packet", 100000, 33333)] }),
      shop,
      translator("en"),
    );
    expect(m.lines[0]).toMatchObject({ rateText: BLANK_CELL, amountText: "₹1,000" });
  });

  it("prints the rate when it is exact", () => {
    // ₹80 for ½ kg is ₹160 a kg exactly.
    const m = toBillModel(order({ lines: [saidLine(500, "kg", 8000, 16000)] }), shop, translator("en"));
    expect(m.lines[0]).toMatchObject({ rateText: "₹160", amountText: "₹80" });
  });
});

describe("toBillModel", () => {
  it("formats a Telugu bill", () => {
    const m = toBillModel(sample(), shop, translator("te"));
    expect(m.shopName).toBe("Sri Lakshmi Kirana");
    expect(m.shopPhone).toBe("98490 12345");
    expect(m.billNo).toBe("KT-0042");
    expect(m.date).toBe("28-11-2026");
    expect(m.buyerName).toBe("Ramesh");
    expect(m.lines).toEqual([
      { name: "కంది పప్పు", qtyText: "1½ కిలో", rateText: "₹140", amountText: "₹210" },
      { name: "Sunflower oil", qtyText: "2 లీటర్", rateText: "₹1,225", amountText: "₹2,450" },
      { name: "సబ్బు", qtyText: "3 పీస్", rateText: "₹35.50", amountText: "₹106.50" },
    ]);
    expect(m.totalText).toBe("₹2,766.50");
    expect(m.notAvailable).toEqual(["Bournvita"]);
    expect(m.labels).toMatchObject({
      title: "బిల్లు",
      item: "వస్తువు",
      quantity: "పరిమాణం",
      rate: "ధర",
      amount: "మొత్తం",
      total: "మొత్తం బిల్లు",
      notAvailable: "అందుబాటులో లేవు",
    });
  });

  it("formats a Hindi bill", () => {
    const m = toBillModel(sample(), shop, translator("hi"));
    expect(m.lines.map((l) => l.qtyText)).toEqual(["1½ किलो", "2 लीटर", "3 पीस"]);
    expect(m.lines[0]).toMatchObject({ rateText: "₹140", amountText: "₹210" });
    expect(m.labels).toMatchObject({
      title: "बिल",
      item: "सामान",
      quantity: "मात्रा",
      rate: "दर",
      amount: "रकम",
      total: "कुल",
    });
    expect(m.date).toBe("28-11-2026");
  });

  it("formats an English bill", () => {
    const m = toBillModel(sample(), shop, translator("en"));
    expect(m.lines.map((l) => l.qtyText)).toEqual(["1½ kg", "2 L", "3 piece"]);
    expect(m.labels).toMatchObject({
      title: "Bill",
      item: "Item",
      quantity: "Quantity",
      rate: "Rate",
      amount: "Amount",
      total: "Total",
    });
    expect(m.labels.notAvailable).toBe("Not available");
    expect(m.labels.footer).toBe("Made with Kirana Talk");
  });

  it("uses Western digits and Indian grouping in every language", () => {
    const big = order({
      lines: [line({ name: "Rice", qtyMilli: 25000, unit: "bag", ratePaise: 145000 })],
      totalPaise: 3625000,
    });
    for (const lang of ["te", "hi", "en"] as const) {
      const m = toBillModel(big, shop, translator(lang));
      expect(m.totalText).toBe("₹36,250");
      expect(m.lines[0]?.amountText).toBe("₹36,250");
      expect(m.lines[0]?.qtyText.startsWith("25 ")).toBe(true);
    }
  });

  it("prefers sentAt over createdAt, in India time", () => {
    const sent = order({ sentAt: Date.UTC(2026, 11, 31, 18, 45) }); // 1 Jan 2027 00:15 IST
    expect(toBillModel(sent, shop, translator("en")).date).toBe("01-01-2027");
    expect(formatBillDate(Date.UTC(2026, 10, 28, 6, 0))).toBe("28-11-2026");
  });

  it("keeps lines with a blank rate, sorted by position, and handles no buyer", () => {
    const m = toBillModel(
      order({
        buyer: null,
        billNames: { shop: "Sri Lakshmi Kirana", buyer: null },
        lines: [
          line({ name: "second", qtyMilli: 250, unit: "kg", ratePaise: null, position: 2 }),
          line({ name: "first", qtyMilli: 1000, unit: "packet", position: 1 }),
        ],
      }),
      shop,
      translator("en"),
    );
    expect(m.buyerName).toBeNull();
    expect(m.lines.map((l) => l.name)).toEqual(["first", "second"]);
    expect(m.lines[1]).toEqual({
      name: "second",
      qtyText: "¼ kg",
      rateText: BLANK_CELL,
      amountText: BLANK_CELL,
    });
  });
});

describe("billFileName", () => {
  it("names the PNG after the bill number", () => {
    expect(billFileName("KT-0042")).toBe("KT-0042.png");
    expect(billFileName(" KT/7 ")).toBe("KT-7.png");
  });
});
