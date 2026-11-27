/** An item's name in the shop's language, falling back to English when that name is blank. */
import type { CatalogueItem, Lang } from "./types";

/** The name to print on a bill in `lang`. */
export function displayName(item: CatalogueItem, lang: Lang): string {
  if (lang === "te") return item.nameTe || item.nameEn;
  if (lang === "hi") return item.nameHi || item.nameEn;
  return item.nameEn;
}
