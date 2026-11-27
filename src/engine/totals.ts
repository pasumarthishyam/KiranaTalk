/** Bill total in integer paise, and whether the bill may be shared (spec 7.6). */
import type { DraftLine, DraftTotals } from "./types";

/** Sums line amounts; Share needs at least one line and every line priced and matched. */
export function computeTotals(lines: DraftLine[]): DraftTotals {
  return {
    totalPaise: lines.reduce((sum, line) => sum + line.amountPaise, 0),
    canShare: lines.length > 0 && lines.every((line) => line.ratePaise !== null && line.itemId !== null),
  };
}
