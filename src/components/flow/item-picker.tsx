"use client";

import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { cleanSpoken, failureText, voiceErrorKey } from "@/components/shared/voice";
import { Banner, Card, ListRow, MicButton, SkeletonRows, TextField, type MicState } from "@/components/ui";
import { useLang, useT } from "@/i18n/client";
import { api } from "@/lib/api-client";
import type { ItemDTO } from "@/lib/api-types";
import { formatRupees } from "@/lib/money";
import { useVoiceInput } from "@/voice/use-voice-input";
import { useHydrated } from "./use-hydrated";

interface ItemPickerProps {
  /** The words heard for an unmatched line, shown as a reminder. */
  heard: string | null;
  selectedId: number | null;
  onPick: (item: ItemDTO) => void;
}

type Loaded = { key: string; items: ItemDTO[] } | { key: string; error: string };

/** The shop's items, searchable by typing or by saying the name. One tap picks. */
export function ItemPicker({ heard, selectedId, onPick }: ItemPickerProps) {
  const t = useT();
  const lang = useLang();
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const hydrated = useHydrated();
  const needle = query.trim();
  const key = `${attempt}:${needle}`;

  const voice = useVoiceInput({
    lang,
    mode: "browser",
    onResult: (result) => {
      if (result.kind === "transcript") setQuery(cleanSpoken(result.text));
    },
  });
  const listening = voice.state === "listening" || voice.state === "working";
  const micState: MicState =
    voice.state === "listening" ? "listening" : voice.state === "working" ? "working" : "idle";

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(
      async () => {
        const result = await api.listItems(needle || undefined);
        if (cancelled) return;
        setLoaded(result.ok ? { key, items: result.data } : { key, error: failureText(t, result) });
      },
      needle ? 200 : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [key, needle, t]);

  const current = loaded?.key === key ? loaded : null;

  return (
    <div className="flex flex-col gap-4">
      {heard ? (
        <p className="break-words rounded-control bg-marker px-3 py-2 text-caption font-medium text-marker-ink">
          {t("draft.heardQuote", { text: heard })}
        </p>
      ) : null}
      <div className="flex items-end gap-3">
        <TextField
          className="min-w-0 flex-1"
          type="search"
          label={t("draft.searchLabel")}
          placeholder={t("draft.searchPlaceholder")}
          value={listening && voice.interimText ? voice.interimText : query}
          onChange={(event) => setQuery(event.target.value)}
          readOnly={listening}
          autoComplete="off"
          enterKeyHint="search"
        />
        {hydrated && voice.supported ? (
          // A box as tall as the input (52 px), so the mic and its halo centre on the field.
          <div className="flex h-13 shrink-0 items-center">
            <MicButton
              size="compact"
              state={micState}
              level={voice.level}
              seconds={voice.seconds}
              onPress={() => (voice.state === "listening" ? voice.stop() : voice.start())}
              labels={{
                idle: t("draft.sayItem"),
                listening: t("voice.tapToStop"),
                working: t("voice.working"),
              }}
            />
          </div>
        ) : null}
      </div>
      {voice.state === "error" ? (
        <Banner tone="warning">{t(voiceErrorKey(voice.error, "browser"))}</Banner>
      ) : null}

      <div aria-busy={current === null}>
        {current === null ? (
          <Card>
            <SkeletonRows rows={4} />
          </Card>
        ) : "error" in current ? (
          <Banner tone="error" action={{ label: t("common.retry"), onClick: () => setAttempt((n) => n + 1) }}>
            {current.error}
          </Banner>
        ) : current.items.length === 0 ? (
          <p role="status" className="px-1 py-4 text-body text-ink-mute">
            {t("draft.noMatch", { query: needle })}
          </p>
        ) : (
          <Card className="divide-y divide-rule">
            {current.items.map((item) => (
              <ListRow
                key={item.id}
                title={item.name}
                subtitle={
                  item.ratePaise === null ? (
                    t("draft.noRate")
                  ) : (
                    <>
                      <span className="num">{formatRupees(item.ratePaise)}</span>{" "}
                      {t("draft.ratePer", { unit: t(`units.${item.defaultUnit}`) })}
                    </>
                  )
                }
                trailing={
                  item.id === selectedId ? (
                    <Check size={22} strokeWidth={2.5} aria-hidden className="text-pen" />
                  ) : undefined
                }
                onClick={() => onPick(item)}
              />
            ))}
          </Card>
        )}
      </div>
    </div>
  );
}
