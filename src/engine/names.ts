/** Names in a chosen language: catalogue items, and the shop's and buyers' own names. */
import { scriptOf, transliterateName } from "./transliterate";
import type { CatalogueItem, Lang } from "./types";

/** The name to print on a bill in `lang`, falling back to English when that name is blank. */
export function displayName(item: CatalogueItem, lang: Lang): string {
  if (lang === "te") return item.nameTe || item.nameEn;
  if (lang === "hi") return item.nameHi || item.nameEn;
  return item.nameEn;
}

/**
 * The three names of an item the retailer adds himself, from the one name he typed or said.
 * A Telugu or Hindi name is kept as typed and written in the other two scripts, so the item reads
 * in every language and is found by a Latin spelling too. A name in Latin letters is kept as the
 * English name alone: it cannot be written back into Telugu or Hindi by rule, and `displayName`
 * falls back to it.
 */
export function itemNames(typed: string): Pick<CatalogueItem, "nameEn" | "nameTe" | "nameHi"> {
  const name = typed.normalize("NFC").replace(/\s+/g, " ").trim();
  const script = scriptOf(name);
  if (script === "latin") return { nameEn: name, nameTe: null, nameHi: null };
  return {
    nameEn: transliterateName(name, "en"),
    nameTe: script === "telugu" ? name : transliterateName(name, "te"),
    nameHi: script === "devanagari" ? name : transliterateName(name, "hi"),
  };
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
