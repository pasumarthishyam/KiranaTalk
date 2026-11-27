"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Segmented, Spinner, useToast } from "@/components/ui";
import { LANGS, type Lang } from "@/engine/types";
import { useLang, useT } from "@/i18n/client";
import { LANG_NAMES } from "@/i18n";
import { api } from "@/lib/api-client";
import { failureKey } from "@/components/shared/voice";

const OPTIONS = LANGS.map((lang) => ({ value: lang, label: LANG_NAMES[lang], lang }));

/** The shop's language: saved at once, then the whole app re-renders in it. */
export function LanguageSwitch() {
  const t = useT();
  const current = useLang();
  const toast = useToast();
  const router = useRouter();
  const [chosen, setChosen] = useState<Lang>(current);
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();

  const change = async (next: Lang) => {
    if (next === chosen || saving) return;
    const previous = chosen;
    setChosen(next);
    setSaving(true);
    const result = await api.updateShop({ language: next });
    setSaving(false);
    if (!result.ok) {
      setChosen(previous);
      toast.show(t(failureKey(result)), { tone: "error" });
      return;
    }
    startRefresh(() => router.refresh());
  };

  const pending = saving || refreshing;

  return (
    <div className="flex flex-col gap-2">
      <span className="flex items-center gap-2 text-body font-medium text-ink">
        {t("more.language")}
        {pending ? <Spinner size={16} label={t("common.loading")} className="text-pen" /> : null}
      </span>
      <Segmented<Lang>
        aria-label={t("more.language")}
        value={chosen}
        onChange={(next) => void change(next)}
        options={OPTIONS}
        disabled={pending}
      />
    </div>
  );
}
