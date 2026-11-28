/** Bill total in integer paise, and whether the bill may be shared (spec 7.6). */
import type { DraftLine, DraftTotals } from "./types";

/**
 * Sums line amounts; Share needs at least one line and every line priced. A line that matched no
 * item counts once it has a rate: the rate list never prices one, so the retailer gave it, typed
 * on the line or said in the order, keeping the item as said ("oil box", "polukulu") for this bill.
 */
export function computeTotals(lines: DraftLine[]): DraftTotals {
  return {
    totalPaise: lines.reduce((sum, line) => sum + line.amountPaise, 0),
    canShare: lines.length > 0 && lines.every((line) => line.ratePaise !== null),
  };
}
