import type { Lang } from "@/engine/types";
import en from "./en.json";
import hi from "./hi.json";
import te from "./te.json";

/**
 * UI copy lives in `en.json`, `te.json` and `hi.json`; components never hardcode text (spec 9).
 * `en.json` defines the key set. The other two must have the same shape, which the type check
 * enforces through `Dictionary`, so a missing translation fails `npm run typecheck`.
 */
export type Dictionary = typeof en;

type Leaves<T, Prefix extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Leaves<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

/** Every valid key, e.g. "home.sayOrder". */
export type MessageKey = Leaves<Dictionary>;

const dictionaries: Record<Lang, Dictionary> = { en, te: te satisfies Dictionary, hi: hi satisfies Dictionary };

export const LANG_NAMES: Record<Lang, string> = { te: "తెలుగు", hi: "हिन्दी", en: "English" };

/** BCP-47 tags for `<html lang>`, speech recognition and Sarvam. */
export const LANG_TAGS: Record<Lang, string> = { te: "te-IN", hi: "hi-IN", en: "en-IN" };

function lookup(dictionary: Dictionary, key: string): string | undefined {
  let node: unknown = dictionary;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : undefined;
}

export type MessageVars = Record<string, string | number>;

/** Translates `key` into `lang`, filling `{name}` placeholders. Falls back to English, then the key. */
export function translate(lang: Lang, key: MessageKey, vars?: MessageVars): string {
  const template = lookup(dictionaries[lang], key) ?? lookup(dictionaries.en, key) ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}

export type Translator = (key: MessageKey, vars?: MessageVars) => string;

export function translator(lang: Lang): Translator {
  return (key, vars) => translate(lang, key, vars);
}

export function isLang(value: unknown): value is Lang {
  return value === "te" || value === "hi" || value === "en";
}
