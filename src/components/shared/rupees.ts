import { formatPaise, rupeesToPaise } from "@/lib/money";

/**
 * A typed rate ("140", "135.50", "1,450", "₹ 140") as paise. Empty means no rate (null); anything
 * that is not a price with at most two decimals is undefined, so the field can say so.
 */
export function parseRupees(text: string): number | null | undefined {
  const cleaned = text.replace(/[,\s₹]/g, "");
  if (cleaned === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return undefined;
  return rupeesToPaise(Number(cleaned)) ?? undefined;
}

/** A rate as the text a rate field starts with: "1450", "135.50", or "" for no rate. */
export function rateFieldText(paise: number | null): string {
  return paise === null ? "" : formatPaise(paise).replace(/,/g, "");
}
