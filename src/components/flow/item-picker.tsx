"use client";

import { Check, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { VoiceProblem } from "@/components/shared/voice-problem";
import { cleanSpoken, failureText, heardText, micStateOf, toUpload } from "@/components/shared/voice";
import { Banner, Card, ListRow, MicButton, SkeletonRows, TextField } from "@/components/ui";
import { useLang, useT } from "@/i18n/client";
import { api } from "@/lib/api-client";
import type { ItemDTO } from "@/lib/api-types";
import { formatRupees } from "@/lib/money";
import { useVoiceInput, type VoiceMode } from "@/voice/use-voice-input";
import { useHydrated } from "./use-hydrated";

interface ItemPickerProps {
  /** The words heard for an unmatched line, shown as a reminder. */
  heard: string | null;
  selectedId: number | null;
  /** The app's capture mode: recorded for the speech provider when it has a key, else browser typing. */
  voiceMode: VoiceMode;
  onPick: (item: ItemDTO) => void;
  /** Keeps the words searched for as the item's name, for something not in the shop's list. */
  onKeep?: (name: string) => void;
}

type Loaded = { key: string; items: ItemDTO[] } | { key: string; error: string };

/** True when one of the item's names is exactly what was searched for. */
function namedExactly(item: ItemDTO, needle: string): boolean {
  const wanted = needle.toLocaleLowerCase();
  return [item.name, item.nameEn, item.nameTe, item.nameHi].some(
    (name) => name?.trim().toLocaleLowerCase() === wanted,
  );
}

/**
 * The shop's items, searchable by typing or by saying the name. One tap picks. Words that match
 * no item can be kept as they are ("oil box", "polukulu"): a shop sells more than its list.
 */
export function ItemPicker({ heard, selectedId, voiceMode, onPick, onKeep }: ItemPickerProps) {
  const t = useT();
  const lang = useLang();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [hearing, setHearing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const hydrated = useHydrated();
  const needle = query.trim();
  const key = `${attempt}:${needle}`;

  const voice = useVoiceInput({
    lang,
    mode: voiceMode,
    onResult: async (result) => {
      // A browser transcript is used as is; a recording is written down by the speech provider.
      setHearing(true);
      const heardWords = await heardText(toUpload(result, "item-name"));
      setHearing(false);
      if (heardWords.ok) setQuery(cleanSpoken(heardWords.data));
      else setProblem(failureText(t, heardWords));
    },
  });
  const listening = voice.state === "listening" || voice.state === "working" || hearing;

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
  const toggleMic = () => {
    setProblem(null);
    if (voice.state === "listening") voice.stop();
    else voice.start();
  };
  const typeInstead = () => {
    voice.reset();
    inputRef.current?.focus();
  };

  const keepable =
    onKeep !== undefined &&
    needle !== "" &&
    !listening &&
    current !== null &&
    !("error" in current) &&
    !current.items.some((item) => namedExactly(item, needle));
  const keepRow =
    keepable && onKeep ? (
      <Card>
        <ListRow
          icon={Plus}
          iconTone="pen"
          title={t("draft.keepAsSaid", { name: needle })}
          subtitle={t("draft.notInList")}
          hideChevron
          onClick={() => onKeep(needle)}
        />
      </Card>
    ) : null;

  return (
    <div className="flex flex-col gap-4">
      {heard ? (
        <p className="break-words rounded-control bg-marker px-3 py-2 text-caption font-medium text-marker-ink">
          {t("draft.heardQuote", { text: heard })}
        </p>
      ) : null}
      <div className="flex items-end gap-3">
        <TextField
          ref={inputRef}
          className="min-w-0 flex-1"
          type="search"
          label={t("draft.searchLabel")}
          placeholder={t("draft.searchPlaceholder")}
          value={voice.state === "listening" && voice.interimText ? voice.interimText : query}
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
              state={micStateOf(voice, hearing)}
              level={voice.level}
              seconds={voice.seconds}
              onPress={toggleMic}
              labels={{
                idle: t("draft.sayItem"),
                listening: t("voice.tapToStop"),
                working: t("voice.working"),
              }}
            />
          </div>
        ) : null}
      </div>
      {voice.state === "error" && voice.error ? (
        <VoiceProblem error={voice.error} mode={voiceMode} onRetry={toggleMic} onTypeInstead={typeInstead} />
      ) : null}
      {problem ? <Banner tone="error">{problem}</Banner> : null}

      <div aria-busy={current === null} className="flex flex-col gap-4">
        {current === null ? (
          <Card>
            <SkeletonRows rows={4} />
          </Card>
        ) : "error" in current ? (
          <Banner tone="error" action={{ label: t("common.retry"), onClick: () => setAttempt((n) => n + 1) }}>
            {current.error}
          </Banner>
        ) : current.items.length === 0 ? (
          <>
            <p role="status" className="px-1 pt-2 text-body text-ink-mute">
              {t("draft.noMatch", { query: needle })}
            </p>
            {keepRow}
          </>
        ) : (
          <>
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
            {keepRow}
          </>
        )}
      </div>
    </div>
  );
}
