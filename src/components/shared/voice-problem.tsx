"use client";

import { Banner } from "@/components/ui";
import { useT } from "@/i18n/client";
import type { VoiceError, VoiceMode } from "@/voice/use-voice-input";
import { voiceErrorKey } from "./voice";

interface VoiceProblemProps {
  error: VoiceError;
  /** The capture mode; "browser" makes "nothing heard" name the language the mic listens for. */
  mode?: VoiceMode;
  /** Offered when the mic cannot be used at all (unsupported or blocked). */
  onTypeInstead?: () => void;
  /** Offered when the mic works but nothing usable was heard. */
  onRetry: () => void;
  className?: string;
}

/** Why the mic gave nothing, with the next step: speak again, or type. */
export function VoiceProblem({ error, mode, onTypeInstead, onRetry, className }: VoiceProblemProps) {
  const t = useT();
  const cannotSpeak = error === "not_supported" || error === "mic_blocked" || error === "speech_off";
  const action =
    cannotSpeak && onTypeInstead
      ? { label: t("voice.typeInstead"), onClick: onTypeInstead }
      : cannotSpeak
        ? undefined
        : { label: t("common.retry"), onClick: onRetry };
  return (
    <Banner tone={error === "nothing_heard" ? "warning" : "error"} action={action} className={className}>
      {t(voiceErrorKey(error, mode))}
    </Banner>
  );
}
