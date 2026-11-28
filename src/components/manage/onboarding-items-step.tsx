"use client";

import { CircleCheck, Keyboard, Mic } from "lucide-react";
import { useState, type FormEvent, type RefObject } from "react";
import { Banner, Button, Card, MicButton, SectionLabel, TextField } from "@/components/ui";
import { useLang, useT } from "@/i18n/client";
import type { MessageKey } from "@/i18n";
import { api, type VoiceUpload } from "@/lib/api-client";
import type { OnboardingItemDTO } from "@/lib/api-types";
import { useVoiceInput, type VoiceMode } from "@/voice/use-voice-input";
import { Digits } from "./digits";
import { OnboardingItemRows } from "./onboarding-item-rows";
import type { DraftItem } from "./onboarding-items";
import { VoiceProblem } from "@/components/shared/voice-problem";
import { failureKey, micStateOf, toUpload } from "@/components/shared/voice";

interface ItemsStepProps {
  headingRef: RefObject<HTMLHeadingElement | null>;
  items: DraftItem[];
  onAdd: (items: OnboardingItemDTO[]) => void;
  voiceMode: VoiceMode;
}

interface Outcome {
  heard: string;
  added: number;
}

/** Step 3: "What do you sell most?" Each utterance adds to the list; speak as often as needed. */
export function ItemsStep({ headingRef, items, onAdd, voiceMode }: ItemsStepProps) {
  const t = useT();
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");

  const send = async (upload: VoiceUpload): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    // The language picked in step 1, so items are named in it before the shop is saved.
    const result = await api.onboardingItems(upload, lang);
    setBusy(false);
    if (!result.ok) {
      setProblem(failureKey(result));
      return false;
    }
    onAdd(result.data.items);
    setOutcome({ heard: result.data.heard, added: result.data.items.length });
    return true;
  };

  const voice = useVoiceInput({
    lang,
    mode: voiceMode,
    onResult: (captured) => void send(toUpload(captured, "items")),
  });

  const toggleMic = () => {
    setProblem(null);
    if (voice.state === "listening") voice.stop();
    else voice.start();
  };

  const typeInstead = () => {
    voice.reset();
    setProblem(null);
    setTyping(true);
  };

  // Back from typing to the mic, listening at once: typing is never a one-way door.
  const speakInstead = () => {
    setProblem(null);
    setTyping(false);
    voice.start();
  };

  const submitTyped = async (event?: FormEvent) => {
    event?.preventDefault();
    if (typed.trim() === "" || busy) return;
    if (await send({ transcript: typed.trim() })) setTyped("");
  };

  const outcomeText =
    outcome === null
      ? ""
      : outcome.added === 0
        ? t("onboarding.nothingUnderstood", { text: outcome.heard })
        : outcome.added === 1
          ? t("onboarding.addedOne")
          : t("onboarding.addedMany", { count: outcome.added });

  return (
    <section className="flex flex-col gap-4">
      <h2 ref={headingRef} tabIndex={-1} className="text-title font-semibold text-ink outline-none">
        {t("onboarding.itemsQuestion")}
      </h2>

      <div className="rounded-card border border-pen-ring bg-pen-wash p-4">
        <p className="text-caption font-semibold text-ink-mute">{t("onboarding.sampleLabel")}</p>
        <p className="mt-1 text-item text-ink">
          <Digits text={t("onboarding.samplePhrase")} />
        </p>
      </div>

      {typing || !voice.supported ? (
        <form onSubmit={(event) => void submitTyped(event)} className="flex flex-col gap-3">
          {!voice.supported ? <Banner>{t("voice.notSupported")}</Banner> : null}
          <TextField
            label={t("onboarding.typeItemsLabel")}
            // No placeholder: the sample phrase is in the card right above, and repeated here it was
            // cut off mid-letter at the field's edge.
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            enterKeyHint="go"
          />
          <Button type="submit" variant="secondary" loading={busy} disabled={typed.trim() === ""}>
            {t("common.add")}
          </Button>
          {voice.supported ? (
            <Button variant="ghost" icon={Mic} onClick={speakInstead} disabled={busy} className="self-center">
              {items.length === 0 ? t("onboarding.sayItems") : t("onboarding.sayMore")}
            </Button>
          ) : null}
        </form>
      ) : (
        <div className="flex flex-col items-center">
          <MicButton
            state={micStateOf(voice, busy)}
            level={voice.level}
            seconds={voice.seconds}
            onPress={toggleMic}
            labels={{
              idle: items.length === 0 ? t("onboarding.sayItems") : t("onboarding.sayMore"),
              listening: t("voice.tapToStop"),
              working: t("voice.working"),
            }}
          />
          <Button variant="ghost" icon={Keyboard} onClick={typeInstead} disabled={busy} className="mt-2">
            {t("voice.typeInstead")}
          </Button>
        </div>
      )}

      <div aria-live="polite" className="flex flex-col gap-2">
        {voice.state === "listening" && voice.interimText ? (
          <p className="text-center text-item text-ink-soft">{voice.interimText}</p>
        ) : null}
        {outcome && !busy ? (
          outcome.added === 0 ? (
            <Banner tone="warning">
              <span className="break-words">{outcomeText}</span>
            </Banner>
          ) : (
            // A confirmation, not a link: ink with a tick, not centred pen-blue text under a ghost button.
            <p
              role="status"
              className="flex items-center justify-center gap-2 text-body font-medium text-ink"
            >
              <CircleCheck size={20} strokeWidth={2.1} aria-hidden className="shrink-0 text-send" />
              <span>
                <Digits text={outcomeText} />
              </span>
            </p>
          )
        ) : null}
      </div>

      {voice.error ? (
        <VoiceProblem mode={voiceMode} error={voice.error} onRetry={toggleMic} onTypeInstead={typeInstead} />
      ) : null}
      {problem ? (
        <Banner tone="error" action={typing ? undefined : { label: t("common.retry"), onClick: toggleMic }}>
          {t(problem)}
        </Banner>
      ) : null}

      <section className="mt-2">
        <SectionLabel trailing={<span className="num text-caption text-ink-mute">{items.length}</span>}>
          {t("onboarding.itemsHeard")}
        </SectionLabel>
        {items.length === 0 ? (
          <Card padded>
            <p className="text-body text-ink-mute">{t("onboarding.itemsEmpty")}</p>
          </Card>
        ) : (
          <OnboardingItemRows items={items} />
        )}
      </section>
    </section>
  );
}
