/**
 * Money is integer paise and quantity is integer thousandths (1.5 kg = 1500).
 * This file is the only place that turns them into text or multiplies them.
 */
const wholeRupees = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const rupeesAndPaise = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 145000 -> "1,450"; 13550 -> "135.50". Western digits in every language (spec 9). */
export function formatPaise(paise: number): string {
  return paise % 100 === 0 ? wholeRupees.format(paise / 100) : rupeesAndPaise.format(paise / 100);
}

/** 145000 -> "₹1,450" */
export function formatRupees(paise: number): string {
  return `₹${formatPaise(paise)}`;
}

const FRACTIONS: Record<number, string> = { 250: "¼", 500: "½", 750: "¾" };

/** 1500 -> "1½"; 250 -> "¼"; 2000 -> "2"; 1200 -> "1.2" */
export function formatQty(milli: number): string {
  const whole = Math.trunc(milli / 1000);
  const rest = milli - whole * 1000;
  if (rest === 0) return String(whole);
  const fraction = FRACTIONS[rest];
  if (fraction) return whole === 0 ? fraction : `${whole}${fraction}`;
  return String(Number((milli / 1000).toFixed(3)));
}

/** amount = round(qty_milli * rate_paise / 1000), all integers (spec 7.6). A blank rate counts as zero. */
export function lineAmountPaise(qtyMilli: number, ratePaise: number | null): number {
  if (ratePaise === null) return 0;
  return Math.round((qtyMilli * ratePaise) / 1000);
}

/**
 * The per-unit rate at which `qtyMilli` costs `amountPaise`, to the nearest paisa: ₹80 for 0.5 kg
 * is ₹160 a kg. Null when there is no quantity to divide by. The amount stays the said number; this
 * rate is for display and may not multiply back exactly (₹100 for 3 is ₹33.33 each).
 */
export function rateForAmount(amountPaise: number, qtyMilli: number): number | null {
  if (qtyMilli <= 0 || amountPaise < 0) return null;
  return Math.round((amountPaise * 1000) / qtyMilli);
}

/** 1.5 -> 1500. Rounds to the nearest thousandth so 0.1 + 0.2 style drift never reaches storage. */
export function qtyToMilli(qty: number): number {
  return Math.round(qty * 1000);
}

/** 135.5 rupees -> 13550 paise. Returns null for anything that is not a price. */
export function rupeesToPaise(rupees: number): number | null {
  if (!Number.isFinite(rupees) || rupees < 0) return null;
  return Math.round(rupees * 100);
}

/** 1 -> "KT-0001" */
export function formatBillNo(sequence: number): string {
  return `KT-${String(sequence).padStart(4, "0")}`;
}
