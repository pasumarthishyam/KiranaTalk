"use client";

import { Check, ChevronDown, Globe } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { failureText } from "@/components/shared/voice";
import { Banner, Sheet, Spinner, cx } from "@/components/ui";
import { LANGS, type Lang } from "@/engine/types";
import { LANG_NAMES } from "@/i18n";
import { useT } from "@/i18n/client";
import { api } from "@/lib/api-client";

/** The header's language switch: the current language with a globe, opening three large choices. */
export function LanguageButton({ current }: { current: Lang }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState<Lang | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const busy = saving !== null || refreshing;

  const choose = async (lang: Lang) => {
    if (busy) return;
    if (lang === current) {
      setOpen(false);
      return;
    }
    setError(null);
    setSaving(lang);
    const result = await api.updateShop({ language: lang });
    if (!result.ok) {
      setSaving(null);
      setError(failureText(t, result));
      return;
    }
    startRefresh(() => {
      router.refresh();
      setSaving(null);
      setOpen(false);
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        aria-label={t("home.languageButton", { lang: LANG_NAMES[current] })}
        // A 48 px target around a bordered 40 px pill: it reads as a picker (globe, name, chevron)
        // even to someone who cannot read the language name in it.
        className="group inline-flex min-h-12 shrink-0 cursor-pointer items-center rounded-control pr-2 pl-1"
      >
        <span className="inline-flex h-10 items-center gap-1.5 rounded-control border border-rule-strong bg-card pr-2 pl-2.5 text-body font-semibold text-pen transition-colors duration-150 group-hover:bg-pen-wash group-active:bg-pen-ring on-night:border-gold/60 on-night:bg-white/[0.07] on-night:text-night-ink on-night:group-hover:bg-white/[0.12] on-night:group-active:bg-white/[0.16]">
          <Globe size={18} strokeWidth={2.1} aria-hidden className="on-night:text-brass-light" />
          <span lang={current}>{LANG_NAMES[current]}</span>
          <ChevronDown size={16} strokeWidth={2.2} aria-hidden className="text-ink-mute on-night:text-gold" />
        </span>
      </button>
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
        title={t("home.languageTitle")}
        description={t("home.languageDescription")}
        closeLabel={t("common.close")}
      >
        <div role="radiogroup" aria-label={t("home.languageTitle")} className="flex flex-col gap-3">
          {LANGS.map((lang) => {
            const selected = lang === current;
            return (
              <button
                key={lang}
                type="button"
                role="radio"
                aria-checked={selected}
                lang={lang}
                disabled={busy}
                onClick={() => void choose(lang)}
                className={cx(
                  "flex min-h-16 w-full items-center justify-between gap-3 rounded-card border px-5 py-3 text-left text-title font-semibold transition-colors duration-150",
                  selected ? "border-pen bg-pen-wash text-pen" : "border-rule-strong bg-card text-ink",
                  busy ? "cursor-progress" : "cursor-pointer hover:bg-paper active:bg-paper-deep",
                )}
              >
                <span>{LANG_NAMES[lang]}</span>
                {saving === lang ? (
                  <Spinner size={22} className="text-pen" />
                ) : selected ? (
                  <Check size={22} strokeWidth={2.5} aria-hidden />
                ) : null}
              </button>
            );
          })}
          {error ? <Banner tone="error">{error}</Banner> : null}
        </div>
      </Sheet>
    </>
  );
}
