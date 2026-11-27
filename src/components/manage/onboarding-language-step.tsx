"use client";

import { Check } from "lucide-react";
import type { RefObject } from "react";
import { cx } from "@/components/ui";
import { LANGS, type Lang } from "@/engine/types";
import { useT } from "@/i18n/client";
import { LANG_NAMES } from "@/i18n";

interface LanguageStepProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  lang: Lang;
  onLang: (lang: Lang) => void;
}

/** Step 1: three large language buttons. The flow switches language as soon as one is tapped. */
export function LanguageStep({ headingRef, lang, onLang }: LanguageStepProps) {
  const t = useT();
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 ref={headingRef} tabIndex={-1} className="text-title font-semibold text-ink outline-none">
          {t("onboarding.languageQuestion")}
        </h2>
        <p className="mt-1 text-body text-ink-mute">{t("onboarding.languageHint")}</p>
      </div>
      <div role="group" aria-label={t("onboarding.languageQuestion")} className="flex flex-col gap-3">
        {LANGS.map((option) => {
          const selected = option === lang;
          return (
            <button
              key={option}
              type="button"
              lang={option}
              aria-pressed={selected}
              onClick={() => onLang(option)}
              className={cx(
                "flex min-h-16 w-full cursor-pointer items-center justify-between gap-3 rounded-card border px-5 py-3 text-left text-title font-semibold shadow-card transition-[background-color,border-color,color] duration-150 ease-pen active:scale-[0.99]",
                selected
                  ? "border-pen bg-pen-wash text-pen ring-1 ring-pen"
                  : "border-rule bg-card text-ink hover:bg-paper",
              )}
            >
              {LANG_NAMES[option]}
              {selected ? <Check size={22} strokeWidth={2.5} aria-hidden className="shrink-0" /> : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}
