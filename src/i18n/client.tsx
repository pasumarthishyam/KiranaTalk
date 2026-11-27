"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Lang } from "@/engine/types";
import { translator, type Translator } from "./index";

interface I18nValue {
  lang: Lang;
  t: Translator;
}

const I18nContext = createContext<I18nValue>({ lang: "en", t: translator("en") });

/** Makes the shop's language available to client components. Set once in the root layout. */
export function I18nProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  const value = useMemo(() => ({ lang, t: translator(lang) }), [lang]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** `const t = useT(); t("home.sayOrder")` */
export function useT(): Translator {
  return useContext(I18nContext).t;
}

export function useLang(): Lang {
  return useContext(I18nContext).lang;
}
