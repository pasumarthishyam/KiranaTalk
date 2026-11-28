/** Line flag helpers shared by pricing, said prices and line building. */
import { LINE_FLAGS, type LineFlag } from "./types";

/** Flags that come from pricing, kept apart from the quantity and match flags. */
export const PRICE_FLAGS: readonly LineFlag[] = ["rate_missing", "rate_old", "rate_check"];

/** Lists flags in their canonical order without repeats, so drafts compare predictably. */
export function sortFlags(flags: readonly LineFlag[]): LineFlag[] {
  return LINE_FLAGS.filter((flag) => flags.includes(flag));
}
