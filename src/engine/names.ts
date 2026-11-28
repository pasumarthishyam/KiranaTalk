/** Names in a chosen language: catalogue items, and the shop's and buyers' own names. */
import { transliterateName } from "./transliterate";
import type { CatalogueItem, Lang } from "./types";

/** The name to print on a bill in `lang`, falling back to English when that name is blank. */
export function displayName(item: CatalogueItem, lang: Lang): string {
  if (lang === "te") return item.nameTe || item.nameEn;
  if (lang === "hi") return item.nameHi || item.nameEn;
  return item.nameEn;
}

/** A shop's or buyer's name: as typed, plus a proofread form per language where one is stored. */
export interface LocalNames {
  name: string;
  nameTe?: string | null;
  nameHi?: string | null;
  nameEn?: string | null;
}

/**
 * A shop's or buyer's name for a reader of `lang`: the stored form for that language when there
 * is one, otherwise the typed name written in that language's script.
 */
export function localName(names: LocalNames, lang: Lang): string {
  const stored = lang === "te" ? names.nameTe : lang === "hi" ? names.nameHi : names.nameEn;
  return stored?.trim() || transliterateName(names.name, lang);
}
