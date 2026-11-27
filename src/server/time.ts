/** India has one time zone with no daylight saving: IST is always UTC+05:30. */
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** Epoch milliseconds of the IST midnight that starts the day containing `epochMs`. */
export function istDayStart(epochMs: number): number {
  return Math.floor((epochMs + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS;
}

/** "2026-11-28" for the IST day containing `epochMs`. */
export function istDayKey(epochMs: number): string {
  return new Date(istDayStart(epochMs) + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Median of integers; null for an empty list. Rounded to whole milliseconds. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid] ?? 0;
  if (sorted.length % 2 === 1) return upper;
  const lower = sorted[mid - 1] ?? upper;
  return Math.round((lower + upper) / 2);
}
