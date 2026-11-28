"use client";

import { ArrowRight, Keyboard } from "lucide-react";
import { useState, type FormEvent } from "react";
import { failureKey, micStateOf, toUpload } from "@/components/shared/voice";
import { VoiceProblem } from "@/components/shared/voice-problem";
import { Banner, Button, Card, IconButton, MicButton, SectionLabel, Sheet, TextField } from "@/components/ui";
import type { MessageKey } from "@/i18n";
import { useLang, useT } from "@/i18n/client";
import { api, type RatesVoiceResult, type VoiceUpload } from "@/lib/api-client";
import type { RateChangeDTO } from "@/lib/api-types";
import { formatRupees } from "@/lib/money";
import { formatClock } from "@/voice/helpers";
import { useVoiceInput, type VoiceMode } from "@/voice/use-voice-input";
import { Digits } from "./digits";

interface RatesVoiceBarProps {
  voiceMode: VoiceMode;
  onChanges: (changes: RateChangeDTO[]) => void;
}

/** "Say rate changes": the compact mic above the tab bar, and the sheet that lists what changed. */
export function RatesVoiceBar({ voiceMode, onChanges }: RatesVoiceBarProps) {
  const t = useT();
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [result, setResult] = useState<RatesVoiceResult | null>(null);
  const [resultOpen, setResultOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");

  const send = async (upload: VoiceUpload): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    const answer = await api.ratesByVoice(upload);
    setBusy(false);
    if (!answer.ok) {
      setProblem(failureKey(answer));
      return false;
    }
    onChanges(answer.data.changes);
    setResult(answer.data);
    setResultOpen(true);
    return true;
  };

  const voice = useVoiceInput({
    lang,
    mode: voiceMode,
    onResult: (captured) => void send(toUpload(captured, "rates")),
  });

  const toggleMic = () => {
    setProblem(null);
    if (voice.state === "listening") voice.stop();
    else voice.start();
  };

  const openTyping = () => {
    voice.reset();
    setProblem(null);
    setTyping(true);
  };

  const submitTyped = async (event?: FormEvent) => {
    event?.preventDefault();
    if (typed.trim() === "" || busy) return;
    if (await send({ transcript: typed.trim() })) {
      setTyping(false);
      setTyped("");
    }
  };

  const listening = voice.state === "listening";
  const working = busy || voice.state === "working";
  const label = listening ? t("voice.tapToStop") : working ? t("voice.working") : t("rates.sayChanges");
  const changes = result?.changes ?? [];
  // A rate said for another unit than the shop's comes back with `applied: false`: not saved.
  // A rate said at its current value is saved (its date refreshed) but is not a change.
  const saved = changes.filter((change) => change.applied !== false && !change.unchanged);
  const same = changes.filter((change) => change.applied !== false && change.unchanged);
  const notSaved = changes.filter((change) => change.applied === false);
  const applied = saved.length;

  return (
    <div className="border-t border-rule bg-card px-4 pt-3 pb-3">
      {voice.error ? (
        <VoiceProblem
          mode={voiceMode}
          className="mb-3"
          error={voice.error}
          onRetry={toggleMic}
          onTypeInstead={openTyping}
        />
      ) : problem ? (
        <Banner tone="error" className="mb-3" action={{ label: t("common.retry"), onClick: toggleMic }}>
          {t(problem)}
        </Banner>
      ) : null}
      <div className="flex items-center gap-3">
        <MicButton
          size="compact"
          state={micStateOf(voice, busy)}
          level={voice.level}
          seconds={voice.seconds}
          onPress={toggleMic}
          labels={{
            idle: t("rates.sayChanges"),
            listening: t("voice.tapToStop"),
            working: t("voice.working"),
          }}
        />
        <div className="flex min-w-0 flex-1 flex-col" aria-live="polite">
          <span className="text-item font-semibold text-ink">{label}</span>
          {listening ? (
            <span className="break-words text-caption text-ink-soft">
              {voice.interimText || <span className="num text-stamp">{formatClock(voice.seconds)}</span>}
            </span>
          ) : !voice.supported ? (
            <span className="text-caption text-ink-mute">{t("voice.notSupported")}</span>
          ) : (
            <span className="text-caption text-ink-mute">
              <Digits text={t("rates.example")} />
            </span>
          )}
        </div>
        <IconButton
          icon={Keyboard}
          aria-label={t("rates.typeTitle")}
          onClick={openTyping}
          disabled={working}
        />
      </div>

      <Sheet
        open={resultOpen}
        onOpenChange={setResultOpen}
        title={
          changes.length === 0
            ? t("rates.nothingTitle")
            : applied === 0
              ? t("rates.noneChanged")
              : applied === 1
                ? t("rates.changedOne")
                : t("rates.changedMany", { count: applied })
        }
        closeLabel={t("common.close")}
        lang={lang}
        actions={
          changes.length === 0 ? (
            <Button
              size="lg"
              fullWidth
              onClick={() => {
                setResultOpen(false);
                voice.start();
              }}
            >
              {t("rates.sayAgain")}
            </Button>
          ) : (
            <Button size="lg" fullWidth onClick={() => setResultOpen(false)}>
              {t("common.done")}
            </Button>
          )
        }
      >
        {changes.length === 0 ? (
          <p className="text-body text-ink-soft">{t("rates.nothingBody")}</p>
        ) : (
          <div className="flex flex-col gap-6" aria-live="polite">
            {saved.length > 0 ? (
              <Card className="divide-y divide-rule">
                {saved.map((change) => (
                  <ChangeRow key={change.itemId} change={change} />
                ))}
              </Card>
            ) : null}
            {same.length > 0 ? (
              <section>
                <SectionLabel as="h3">{t("rates.sameLabel")}</SectionLabel>
                <Card className="divide-y divide-rule">
                  {same.map((change) => (
                    <SameRow key={change.itemId} change={change} />
                  ))}
                </Card>
              </section>
            ) : null}
            {notSaved.length > 0 ? (
              <section>
                <SectionLabel as="h3">{t("rates.notChangedLabel")}</SectionLabel>
                <Card className="divide-y divide-rule">
                  {notSaved.map((change) => (
                    <NotAppliedRow key={change.itemId} change={change} />
                  ))}
                </Card>
              </section>
            ) : null}
          </div>
        )}
        {result ? (
          <p className="mt-4 break-words text-caption text-ink-mute">
            {t("system.heard", { text: result.heard })}
          </p>
        ) : null}
      </Sheet>

      <Sheet
        open={typing}
        onOpenChange={(next) => {
          if (!busy) setTyping(next);
        }}
        title={t("rates.typeTitle")}
        closeLabel={t("common.close")}
        lang={lang}
        actions={
          <Button
            size="lg"
            fullWidth
            loading={busy}
            disabled={typed.trim() === ""}
            onClick={() => void submitTyped()}
          >
            {t("rates.update")}
          </Button>
        }
      >
        <form onSubmit={(event) => void submitTyped(event)} className="flex flex-col gap-4">
          <TextField
            label={t("rates.changesLabel")}
            placeholder={t("rates.typePlaceholder")}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            autoComplete="off"
            enterKeyHint="go"
          />
          {problem ? <Banner tone="error">{t(problem)}</Banner> : null}
        </form>
      </Sheet>
    </div>
  );
}

/** A rate said at the value the shop already had: confirmed, not changed. */
function SameRow({ change }: { change: RateChangeDTO }) {
  const t = useT();
  return (
    <div className="flex min-h-16 items-center gap-3 px-4 py-3">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="break-words text-item font-medium text-ink">{change.name}</span>
        <span className="text-caption text-ink-mute">
          {t("rates.perUnit", { unit: t(`units.${change.unit}`) })}
        </span>
      </span>
      <span className="num shrink-0 text-item font-semibold text-ink">
        {formatRupees(change.newRatePaise)}
      </span>
    </div>
  );
}

/** A rate said for a unit the shop does not keep this item's rate in: shown, not saved. */
function NotAppliedRow({ change }: { change: RateChangeDTO }) {
  const t = useT();
  return (
    <div className="flex min-h-16 items-center gap-3 px-4 py-3">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="break-words text-item font-medium text-ink">{change.name}</span>
        <span className="text-caption text-ink-mute">
          {t("rates.notApplied", {
            unit: t(`units.${change.unit}`),
            shopUnit: t(`units.${change.shopUnit ?? change.unit}`),
          })}
        </span>
      </span>
      {change.shopRatePaise != null ? (
        <span className="num shrink-0 text-item font-semibold text-ink">
          {formatRupees(change.shopRatePaise)}
        </span>
      ) : null}
    </div>
  );
}

function ChangeRow({ change }: { change: RateChangeDTO }) {
  const t = useT();
  const unit = t("rates.perUnit", { unit: t(`units.${change.unit}`) });
  return (
    <div className="flex min-h-16 items-center gap-3 px-4 py-3">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="break-words text-item font-medium text-ink">{change.name}</span>
        <span className="text-caption text-ink-mute">{unit}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5 text-item">
        {change.oldRatePaise !== null ? (
          <>
            <span className="num text-ink-mute line-through decoration-1">
              {formatRupees(change.oldRatePaise)}
            </span>
            <ArrowRight size={16} strokeWidth={2.25} aria-hidden className="text-ink-mute" />
            <span className="sr-only">{t("rates.newRate")}</span>
          </>
        ) : null}
        <span className="num font-semibold text-pen">{formatRupees(change.newRatePaise)}</span>
      </span>
    </div>
  );
}
