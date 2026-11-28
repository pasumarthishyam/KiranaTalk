"use client";

import { useRef, useState, type FormEvent } from "react";
import { Banner, Button, MicButton, Sheet, TextField } from "@/components/ui";
import { useLang, useT } from "@/i18n/client";
import { useVoiceInput, type VoiceMode } from "@/voice/use-voice-input";
import { VoiceProblem } from "./voice-problem";
import { cleanSpoken, failureText, heardText, micStateOf, toUpload } from "./voice";

interface NewBuyerSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  voiceMode: VoiceMode;
  /** Saves the buyer and moves on; resolves to an error message, or null once saved. */
  onAdd: (name: string) => Promise<string | null>;
}

/** "New buyer": say or type the name; the heard name stays editable before Add. */
export function NewBuyerSheet({ open, onOpenChange, voiceMode, onAdd }: NewBuyerSheetProps) {
  const t = useT();
  const lang = useLang();
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [hearing, setHearing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  // Every opening starts fresh. The sheet can stay mounted after a successful Add (the draft keeps
  // it for the next time), and after success `saving` is left on so a page that navigates away
  // cannot be added to twice; so the fields are reset when it opens rather than when it closes.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName("");
      setHearing(false);
      setSaving(false);
      setProblem(null);
      setAnnouncement("");
    }
  }

  const voice = useVoiceInput({
    lang,
    mode: voiceMode,
    onResult: async (result) => {
      setHearing(true);
      const heard = await heardText(toUpload(result, "buyer-name"));
      setHearing(false);
      if (heard.ok) {
        setName(cleanSpoken(heard.data));
        setAnnouncement(t("system.heard", { text: heard.data }));
      } else {
        setProblem(failureText(t, heard));
      }
    },
  });

  const change = (next: boolean) => {
    if (saving) return;
    onOpenChange(next);
    if (!next) {
      voice.reset();
      setName("");
      setProblem(null);
      setAnnouncement("");
    }
  };

  const toggleMic = () => {
    setProblem(null);
    if (voice.state === "listening") voice.stop();
    else voice.start();
  };

  const add = async (event?: FormEvent) => {
    event?.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "" || saving || hearing) return;
    voice.cancel();
    setSaving(true);
    setProblem(null);
    const failure = await onAdd(trimmed);
    if (failure) {
      setSaving(false);
      setProblem(failure);
    }
  };

  const shownName = voice.state === "listening" && voice.interimText ? voice.interimText : name;

  return (
    <Sheet
      open={open}
      onOpenChange={change}
      title={t("buyers.newBuyer")}
      description={t("buyers.newBuyerHint")}
      closeLabel={t("common.close")}
      lang={lang}
      actions={
        <Button
          size="lg"
          fullWidth
          loading={saving}
          disabled={name.trim() === "" || hearing}
          onClick={() => void add()}
        >
          {t("common.add")}
        </Button>
      }
    >
      <form onSubmit={(event) => void add(event)} className="flex flex-col gap-4">
        <MicButton
          size="compact"
          showLabel
          state={micStateOf(voice, hearing)}
          level={voice.level}
          seconds={voice.seconds}
          onPress={toggleMic}
          labels={{
            idle: t("buyers.sayName"),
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
        ) : !voice.supported ? (
          <Banner tone="info">{t("voice.notSupported")}</Banner>
        ) : null}
        <TextField
          ref={inputRef}
          label={t("buyers.nameLabel")}
          placeholder={t("buyers.namePlaceholder")}
          value={shownName}
          onChange={(event) => setName(event.target.value)}
          readOnly={voice.state === "listening"}
          autoComplete="off"
          enterKeyHint="done"
          maxLength={80}
        />
        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>
        {problem ? <Banner tone="error">{problem}</Banner> : null}
      </form>
    </Sheet>
  );
}
