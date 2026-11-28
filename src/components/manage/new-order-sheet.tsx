"use client";

import { Keyboard } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Banner, Button, MicButton, Sheet, TextField } from "@/components/ui";
import { useLang, useT } from "@/i18n/client";
import type { MessageKey } from "@/i18n";
import { api, type ApiResult, type OrderWithSuggestions } from "@/lib/api-client";
import { useVoiceInput, type VoiceMode } from "@/voice/use-voice-input";
import { VoiceProblem } from "@/components/shared/voice-problem";
import { failureKey, micStateOf, tapToSpeakKey, toUpload } from "@/components/shared/voice";

interface NewOrderSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  buyerId: number;
  buyerName: string;
  voiceMode: VoiceMode;
}

/** A voice order already assigned to one buyer: speak (or type), then open the draft. */
export function NewOrderSheet({ open, onOpenChange, buyerId, buyerName, voiceMode }: NewOrderSheetProps) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<MessageKey | null>(null);
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");

  const finish = async (pending: Promise<ApiResult<OrderWithSuggestions>>) => {
    setBusy(true);
    setProblem(null);
    const result = await pending;
    if (!result.ok) {
      setBusy(false);
      setProblem(failureKey(result));
      return;
    }
    router.push(`/orders/${result.data.order.id}?new=1`);
  };

  const voice = useVoiceInput({
    lang,
    mode: voiceMode,
    onResult: (result) => {
      const upload = toUpload(result, "order");
      void finish(
        "transcript" in upload
          ? api.createOrderFromTranscript(upload.transcript, buyerId)
          : api.createOrderFromAudio(upload.audio, upload.fileName, "mic", buyerId),
      );
    },
  });

  const change = (next: boolean) => {
    if (busy && !next) return;
    onOpenChange(next);
    if (!next) {
      voice.reset();
      setProblem(null);
      setTyping(false);
      setText("");
    }
  };

  const toggleMic = () => {
    setProblem(null);
    if (voice.state === "listening") voice.stop();
    else voice.start();
  };

  const startTyping = () => {
    voice.reset();
    setProblem(null);
    setTyping(true);
  };

  const submitText = (event?: FormEvent) => {
    event?.preventDefault();
    if (text.trim() === "" || busy) return;
    void finish(api.createOrderFromText(text.trim(), buyerId));
  };

  const heard = voice.interimText;

  return (
    <Sheet
      open={open}
      onOpenChange={change}
      title={t("buyers.newOrderTitle", { name: buyerName })}
      description={t("buyers.newOrderHint")}
      closeLabel={t("common.close")}
      lang={lang}
      actions={
        typing ? (
          <Button
            size="lg"
            fullWidth
            loading={busy}
            disabled={text.trim() === ""}
            onClick={() => submitText()}
          >
            {t("buyers.makeBill")}
          </Button>
        ) : undefined
      }
    >
      {typing ? (
        <form onSubmit={submitText} className="flex flex-col gap-4">
          <TextField
            label={t("buyers.typeOrderLabel")}
            placeholder={t("buyers.typeOrderPlaceholder")}
            value={text}
            onChange={(event) => setText(event.target.value)}
            autoFocus
            autoComplete="off"
            enterKeyHint="go"
          />
          {problem ? <Banner tone="error">{t(problem)}</Banner> : null}
        </form>
      ) : (
        <div className="flex flex-col items-center gap-4">
          {/* Mic, label and caption as one group, spaced as the hero mic on Home. */}
          <div className="flex w-full flex-col items-center">
            <MicButton
              state={micStateOf(voice, busy)}
              level={voice.level}
              seconds={voice.seconds}
              onPress={toggleMic}
              labels={{
                idle: t("buyers.sayOrder"),
                listening: t("voice.tapToStop"),
                working: t("voice.working"),
              }}
            />
            <p aria-live="polite" className="min-h-6 w-full text-center text-item text-ink">
              {heard ? (
                heard
              ) : voice.state === "idle" && !problem ? (
                <span className="text-caption text-ink-mute">{t(tapToSpeakKey(voiceMode))}</span>
              ) : null}
            </p>
          </div>
          {voice.error ? (
            <VoiceProblem
              mode={voiceMode}
              className="w-full"
              error={voice.error}
              onRetry={toggleMic}
              onTypeInstead={startTyping}
            />
          ) : null}
          {problem ? (
            <Banner tone="error" className="w-full" action={{ label: t("common.retry"), onClick: toggleMic }}>
              {t(problem)}
            </Banner>
          ) : null}
          {!voice.supported && !voice.error ? (
            <Banner
              tone="info"
              className="w-full"
              action={{ label: t("voice.typeInstead"), onClick: startTyping }}
            >
              {t("voice.notSupported")}
            </Banner>
          ) : (
            <Button variant="ghost" icon={Keyboard} onClick={startTyping} disabled={busy}>
              {t("voice.typeInstead")}
            </Button>
          )}
        </div>
      )}
    </Sheet>
  );
}
