import type { BillModel } from "@/bill/bill-model";
import type { Measure } from "@/bill/layout";
import type { OrderDTO, OrderLineDTO, ShopDTO } from "@/lib/api-types";

/** 0.55 x font size per character (grapheme-agnostic, good enough for geometry checks). */
export const fakeMeasure: Measure = (text, font) => {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? "16");
  return Array.from(text).length * size * 0.55;
};

export const FONTS = { stack: "Inter, 'Noto Sans Telugu', 'Noto Sans Devanagari', sans-serif" };

export const shop: ShopDTO = {
  id: 1,
  name: "Sri Lakshmi Kirana",
  phone: "98490 12345",
  language: "te",
  isDemo: true,
};

let nextId = 1;
export function line(
  partial: Partial<OrderLineDTO> & Pick<OrderLineDTO, "name" | "qtyMilli" | "unit">,
): OrderLineDTO {
  const id = nextId++;
  const ratePaise = partial.ratePaise === undefined ? 14000 : partial.ratePaise;
  return {
    id,
    itemId: id,
    heardText: partial.name,
    amountPaise: ratePaise === null ? 0 : Math.round((partial.qtyMilli * ratePaise) / 1000),
    confidence: 1,
    flags: [],
    usualQtyMilli: null,
    position: id,
    ratePaise,
    saidPrice: null,
    ...partial,
  };
}

export function order(partial: Partial<OrderDTO> = {}): OrderDTO {
  return {
    id: 42,
    billNo: "KT-0042",
    buyer: { id: 7, name: "Ramesh" },
    buyerSource: "picked",
    needsBuyer: false,
    language: "te",
    billNames: { shop: "Sri Lakshmi Kirana", buyer: "Ramesh" },
    source: "voice_note",
    status: "draft",
    transcript: null,
    hasAudio: false,
    lines: [],
    totalPaise: 0,
    canShare: true,
    notAvailable: [],
    speechProvider: "fixture",
    understandingProvider: "rules",
    processingMs: 900,
    // 27 Nov 2026 20:00 UTC = 28 Nov 2026 01:30 IST.
    createdAt: Date.UTC(2026, 10, 27, 20, 0),
    sentAt: null,
    ...partial,
  };
}

export function model(partial: Partial<BillModel> = {}): BillModel {
  return {
    shopName: "Sri Lakshmi Kirana",
    shopPhone: "98490 12345",
    billNo: "KT-0042",
    date: "28-11-2026",
    buyerName: "Ramesh",
    lines: [
      { name: "కంది పప్పు", qtyText: "1½ కిలో", rateText: "₹140", amountText: "₹210" },
      { name: "చక్కెర", qtyText: "2 కిలో", rateText: "₹45", amountText: "₹90" },
      { name: "Sunflower oil", qtyText: "1 లీటర్", rateText: "₹2,450", amountText: "₹2,450" },
    ],
    totalText: "₹2,750",
    notAvailable: [],
    labels: {
      title: "బిల్",
      to: "కొనుగోలుదారు",
      item: "వస్తువు",
      quantity: "పరిమాణం",
      rate: "ధర",
      amount: "మొత్తం",
      total: "మొత్తం బిల్లు",
      notAvailable: "అందుబాటులో లేవు",
      footer: "Made with Kirana Talk",
    },
    ...partial,
  };
}
