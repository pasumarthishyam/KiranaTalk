"use client";

import { Keyboard, Mic } from "lucide-react";
import { useState, type RefObject } from "react";
import { Banner, Button, Card, MicButton, TextField } from "@/components/ui";
import { useLang, useT } from "@/i18n/client";
import type { MessageKey } from "@/i18n";
import { useVoiceInput, type VoiceMode } from "@/voice/use-voice-input";
import { VoiceProblem } from "@/components/shared/voice-problem";
import { failureKey, heardText, micStateOf, toUpload } from "@/components/shared/voice";

interface NameStepProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  name: string;
  onName: (name: string) => void;
  voiceMode: VoiceMode;
}

/** Step 2: say the shop name; show it large; say it again or type it. */
export function NameStep({ headingRef, name, onName, voiceMode }: NameStepProps) {
  const t = useT();
  const lang = useLang();
  const [hearing, setHearing] = useState(false);
  const [typing, setTyping] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);

  const voice = useVoiceInput({
    lang,
    mode: voiceMode,
    onResult: async (result) => {
      setHearing(true);
      const heard = await heardText(toUpload(result, "shop-name"), lang);
      setHearing(false);
      if (heard.ok) onName(heard.data);
      else setProblem(failureKey(heard));
    },
  });

  const toggleMic = () => {
    setProblem(null);
    setTyping(false);
    if (voice.state === "listening") voice.stop();
    else voice.start();
  };

  const typeInstead = () => {
    voice.reset();
    setProblem(null);
    setTyping(true);
  };

  const showField = typing || !voice.supported;
  const live = voice.state === "listening" ? voice.interimText : "";

  return (
    <section className="flex flex-col items-center gap-4">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="self-stretch text-center text-title font-semibold text-ink outline-none"
      >
        {t("onboarding.nameQuestion")}
      </h2>

      {showField ? null : (
        <MicButton
          state={micStateOf(voice, hearing)}
          level={voice.level}
          seconds={voice.seconds}
          onPress={toggleMic}
          labels={{
            idle: t("onboarding.sayShopName"),
            listening: t("voice.tapToStop"),
            working: t("voice.working"),
          }}
        />
      )}

      <div aria-live="polite" className="self-stretch">
        {live ? (
          <p className="text-center text-item text-ink-soft">{live}</p>
        ) : name && !showField ? (
          <Card padded className="text-center">
            <p className="break-words text-title font-semibold text-ink">{name}</p>
          </Card>
        ) : null}
      </div>

      {voice.error ? (
        <VoiceProblem
          mode={voiceMode}
          className="self-stretch"
          error={voice.error}
          onRetry={toggleMic}
          onTypeInstead={typeInstead}
        />
      ) : null}
      {problem ? (
        <Banner
          tone="error"
          className="self-stretch"
          action={{ label: t("common.retry"), onClick: toggleMic }}
        >
          {t(problem)}
        </Banner>
      ) : null}
      {!voice.supported ? <Banner className="self-stretch">{t("voice.notSupported")}</Banner> : null}

      {showField ? (
        <TextField
          className="self-stretch"
          label={t("onboarding.shopNameLabel")}
          placeholder={t("onboarding.shopNamePlaceholder")}
          value={name}
          onChange={(event) => onName(event.target.value)}
          autoComplete="organization"
          enterKeyHint="done"
          maxLength={80}
        />
      ) : null}

      <div className="flex flex-wrap justify-center gap-2">
        {name && !showField ? (
          <Button
            variant="secondary"
            icon={Mic}
            onClick={toggleMic}
            disabled={hearing || voice.state !== "idle"}
          >
            {t("onboarding.sayAgain")}
          </Button>
        ) : null}
        {typing && voice.supported ? (
          <Button variant="ghost" icon={Mic} onClick={toggleMic}>
            {t("onboarding.sayAgain")}
          </Button>
        ) : null}
        {!showField ? (
          <Button variant="ghost" icon={Keyboard} onClick={typeInstead} disabled={hearing}>
            {t("voice.typeInstead")}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
