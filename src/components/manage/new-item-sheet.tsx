"use client";

import { useRef, useState, type FormEvent } from "react";
import { parseRupees } from "@/components/shared/rupees";
import { UnitPicker } from "@/components/shared/unit-picker";
import { VoiceProblem } from "@/components/shared/voice-problem";
import { cleanSpoken, failureText, heardText, micStateOf, toUpload } from "@/components/shared/voice";
import { Banner, Button, MicButton, NumberField, Sheet, TextField } from "@/components/ui";
import type { Unit } from "@/engine/types";
import { useLang, useT } from "@/i18n/client";
import { api } from "@/lib/api-client";
import type { ItemDTO } from "@/lib/api-types";
import { useVoiceInput, type VoiceMode } from "@/voice/use-voice-input";

interface NewItemSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  voiceMode: VoiceMode;
  /** The shop's items, to say at once when the name is already one of them. */
  items: readonly ItemDTO[];
  /** A name to start from, e.g. the search that found nothing. */
  initialName?: string;
  onAdded: (item: ItemDTO) => void;
}

const sameName = (a: string, b: string | null): boolean =>
  b !== null && a.localeCompare(b.trim(), undefined, { sensitivity: "accent" }) === 0;

/** "New item" on the Rates tab: say or type the name, pick how it is sold, give its rate. */
export function NewItemSheet({
  open,
  onOpenChange,
  voiceMode,
  items,
  initialName,
  onAdded,
}: NewItemSheetProps) {
  const t = useT();
  const lang = useLang();
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("rates.newItem")}
      description={t("rates.newItemHint")}
      closeLabel={t("common.close")}
      lang={lang}
    >
      {/* Mounted per opening, so each new item starts from a clean form. */}
      {open ? (
        <NewItemForm voiceMode={voiceMode} items={items} initialName={initialName ?? ""} onAdded={onAdded} />
      ) : null}
    </Sheet>
  );
}

function NewItemForm({
  voiceMode,
  items,
  initialName,
  onAdded,
}: Pick<NewItemSheetProps, "voiceMode" | "items" | "onAdded"> & { initialName: string }) {
  const t = useT();
  const lang = useLang();
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initialName);
  const [unit, setUnit] = useState<Unit>("kg");
  const [rate, setRate] = useState("");
  const [rateInvalid, setRateInvalid] = useState(false);
  const [hearing, setHearing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const voice = useVoiceInput({
    lang,
    mode: voiceMode,
    onResult: async (result) => {
      setHearing(true);
      const heard = await heardText(toUpload(result, "item-name"));
      setHearing(false);
      if (heard.ok) {
        setName(cleanSpoken(heard.data));
        setAnnouncement(t("system.heard", { text: heard.data }));
      } else {
        setProblem(failureText(t, heard));
      }
    },
  });

  const trimmed = name.trim();
  const exists =
    trimmed !== "" &&
    items.some((item) =>
      [item.name, item.nameEn, item.nameTe, item.nameHi].some((known) => sameName(trimmed, known)),
    );

  const toggleMic = () => {
    setProblem(null);
    if (voice.state === "listening") voice.stop();
    else voice.start();
  };

  const add = async (event?: FormEvent) => {
    event?.preventDefault();
    if (trimmed === "" || exists || saving || hearing) return;
    const ratePaise = parseRupees(rate);
    if (ratePaise === undefined) {
      setRateInvalid(true);
      return;
    }
    voice.cancel();
    setSaving(true);
    setProblem(null);
    const result = await api.addItem({ name: trimmed, defaultUnit: unit, ratePaise });
    setSaving(false);
    if (!result.ok) {
      setProblem(failureText(t, result));
      return;
    }
    onAdded(result.data);
  };

  const shownName = voice.state === "listening" && voice.interimText ? voice.interimText : name;

  return (
    <form onSubmit={(event) => void add(event)} className="flex flex-col gap-5">
      <MicButton
        size="compact"
        showLabel
        state={micStateOf(voice, hearing)}
        level={voice.level}
        seconds={voice.seconds}
        onPress={toggleMic}
        labels={{
          idle: t("rates.sayItemName"),
          listening: t("voice.tapToStop"),
          working: t("voice.working"),
        }}
      />
      {voice.error ? (
        <VoiceProblem
          mode={voiceMode}
          error={voice.error}
          onRetry={toggleMic}
          onTypeInstead={() => {
            voice.reset();
            inputRef.current?.focus();
          }}
        />
      ) : null}
      <TextField
        ref={inputRef}
        label={t("onboarding.nameLabel")}
        placeholder={t("rates.itemNamePlaceholder")}
        value={shownName}
        onChange={(event) => setName(event.target.value)}
        readOnly={voice.state === "listening"}
        error={exists ? t("rates.itemExists") : undefined}
        autoComplete="off"
        enterKeyHint="next"
        maxLength={80}
      />
      <UnitPicker value={unit} onChange={setUnit} label={t("onboarding.unitLabel")} />
      <NumberField
        label={t("rates.rateLabel")}
        prefix="₹"
        suffix={t("draft.ratePer", { unit: t(`units.${unit}`) })}
        value={rate}
        onChange={(event) => {
          setRate(event.target.value);
          setRateInvalid(false);
        }}
        placeholder="0"
        hint={t("rates.rateHint")}
        error={rateInvalid ? t("rates.rateInvalid") : undefined}
      />
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {problem ? <Banner tone="error">{problem}</Banner> : null}
      <Button
        type="submit"
        size="lg"
        fullWidth
        loading={saving}
        disabled={trimmed === "" || exists || hearing}
      >
        {t("common.add")}
      </Button>
    </form>
  );
}
