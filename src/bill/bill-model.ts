import type { MessageKey, Translator } from "@/i18n";
import type { OrderDTO, ShopDTO } from "@/lib/api-types";
import { formatQty, formatRupees, lineAmountPaise } from "@/lib/money";

/**
 * Everything the bill image shows, already turned into text. The layout and drawing steps never
 * format money, quantities or dates themselves, so this is the one place to change what the
 * buyer reads. Pure: no DOM, no canvas, no clock.
 */
export interface BillLine {
  name: string;
  /** "1½ కిలో" */
  qtyText: string;
  /** "₹140"; "—" when the rate is blank. */
  rateText: string;
  /** "₹210"; "—" when the rate is blank. */
  amountText: string;
}

export interface BillLabels {
  title: string;
  /** Prefix for the buyer's name ("To"). */
  to: string;
  item: string;
  quantity: string;
  rate: string;
  amount: string;
  total: string;
  notAvailable: string;
  footer: string;
}

export interface BillModel {
  shopName: string;
  shopPhone: string;
  /** "KT-0042" */
  billNo: string;
  /** "28-11-2026" in India time. */
  date: string;
  buyerName: string | null;
  lines: BillLine[];
  /** "₹2,750" */
  totalText: string;
  notAvailable: string[];
  labels: BillLabels;
}

/** Shown in the rate and amount columns while a rate is blank. */
export const BLANK_CELL = "—";

const IST_DATE = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/** Epoch milliseconds -> "dd-mm-yyyy" in Asia/Kolkata, with Western digits. */
export function formatBillDate(epochMs: number): string {
  const parts = IST_DATE.formatToParts(new Date(epochMs));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("day")}-${part("month")}-${part("year")}`;
}

/**
 * `t` is the translator for the order's language (`order.language`): the buyer reads the bill in
 * the language they ordered in, whatever language the retailer's app is set to. The shop's and the
 * buyer's names come ready in that language in `order.billNames`.
 */
export function toBillModel(order: OrderDTO, shop: ShopDTO, t: Translator): BillModel {
  const lines = [...order.lines]
    .sort((a, b) => a.position - b.position)
    .map((line): BillLine => {
      const unitKey: MessageKey = `units.${line.unit}`;
      const rate = line.ratePaise;
      // A price said for the whole line ("3 packets ₹1,000") has a worked-out rate that may not
      // multiply back (₹333.33 × 3); the buyer would read a sum that does not add up, so the rate
      // cell is left blank unless it is exact (½ kg at ₹160 is ₹80).
      const rateInexact =
        rate !== null &&
        line.saidPrice?.read === "line" &&
        lineAmountPaise(line.qtyMilli, rate) !== line.amountPaise;
      return {
        name: line.name,
        qtyText: `${formatQty(line.qtyMilli)} ${t(unitKey)}`,
        rateText: rate === null || rateInexact ? BLANK_CELL : formatRupees(rate),
        amountText: rate === null ? BLANK_CELL : formatRupees(line.amountPaise),
      };
    });

  return {
    shopName: order.billNames.shop,
    shopPhone: shop.phone,
    billNo: order.billNo,
    date: formatBillDate(order.sentAt ?? order.createdAt),
    buyerName: order.billNames.buyer,
    lines,
    totalText: formatRupees(order.totalPaise),
    notAvailable: [...order.notAvailable],
    labels: {
      title: t("bill.title"),
      to: t("bill.to"),
      item: t("bill.item"),
      quantity: t("bill.quantity"),
      rate: t("bill.rate"),
      amount: t("bill.amount"),
      total: t("bill.total"),
      notAvailable: t("bill.notAvailable"),
      footer: t("bill.footer"),
    },
  };
}
