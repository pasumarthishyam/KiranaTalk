"use client";

import { Share2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { failureText, toUpload, voiceErrorKey } from "@/components/shared/voice";
import { Banner, BottomBar, Button, ListeningStrip, MicButton, type MicState } from "@/components/ui";
import type { OrderStatus } from "@/db/schema";
import { useT } from "@/i18n/client";
import { api, type VoiceFixResult } from "@/lib/api-client";
import type { OrderDTO } from "@/lib/api-types";
import { formatRupees } from "@/lib/money";
import { useVoiceInput, type VoiceMode, type VoiceResult } from "@/voice/use-voice-input";
import { useHydrated } from "./use-hydrated";

/**
 * One step after Sent, not two: "Mark packed" closes the order. A separate "Mark confirmed" tap
 * told the retailer nothing he would act on. An order confirmed before this change still gets its
 * last step.
 */
const NEXT_STATUS: Partial<Record<OrderStatus, "packed">> = {
  sent: "packed",
  confirmed: "packed",
};

/** A notice about the last spoken fix goes away by itself after this long. */
const NOTICE_MS = 10_000;

interface DraftBottomBarProps {
  order: OrderDTO;
  /** The total to show; counts up on arrival. */
  shownTotalPaise: number;
  captureMode: VoiceMode;
  sharing: boolean;
  onShare: () => void;
  /** A voice fix the server understood (at least one change). */
  onFixed: (result: VoiceFixResult) => void;
  advancing: boolean;
  onAdvance: (status: "confirmed" | "packed") => void;
}

/**
 * The draft's bottom bar: the total, then the compact mic for spoken fixes and the green Share
 * bill. While a fix is spoken the bar opens to show the words. A sent order gets View bill and its
 * next status instead.
 */
export function DraftBottomBar({
  order,
  shownTotalPaise,
  captureMode,
  sharing,
  onShare,
  onFixed,
  advancing,
  onAdvance,
}: DraftBottomBarProps) {
  const t = useT();
  const hydrated = useHydrated();
  const [fixing, setFixing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const editable = order.status === "draft";

  const applyFix = async (result: VoiceResult) => {
    setFixing(true);
    setNotice(null);
    const answer = await api.voiceFix(order.id, toUpload(result, "fix"));
    setFixing(false);
    if (!answer.ok) {
      setNotice(failureText(t, answer));
      return;
    }
    if (answer.data.applied === 0) {
      setNotice(t("draft.fixNothing", { heard: answer.data.heard }));
      return;
    }
    onFixed(answer.data);
  };

  // A fix is spoken against the list above, so the mic listens in the list's language.
  const voice = useVoiceInput({
    lang: order.language,
    mode: captureMode,
    onResult: (result) => void applyFix(result),
  });
  const capturing = voice.state === "listening" || voice.state === "working" || fixing;
  const micState: MicState =
    voice.state === "listening" ? "listening" : voice.state === "working" || fixing ? "working" : "idle";
  const showMic = editable && (!hydrated || voice.supported);
  const voiceProblem = voice.state === "error" ? t(voiceErrorKey(voice.error, captureMode)) : null;
  const next = NEXT_STATUS[order.status];
  const shownNotice = capturing ? null : (notice ?? voiceProblem);
  const resetVoice = voice.reset;
  const dismissNotice = useCallback(() => {
    setNotice(null);
    resetVoice();
  }, [resetVoice]);

  // The notice is about the fix just spoken: it leaves after 10 s, or at once with its cross.
  useEffect(() => {
    if (shownNotice === null) return;
    const timer = window.setTimeout(dismissNotice, NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [shownNotice, dismissNotice]);

  return (
    <BottomBar>
      <div className="flex flex-col gap-3">
        {capturing ? (
          <div className="rounded-control border border-rule bg-card px-4 py-3">
            {voice.state === "listening" ? (
              <ListeningStrip
                label={t("home.stepListening")}
                level={voice.level}
                height={40}
                className="mb-2"
              />
            ) : null}
            <p className="text-caption font-semibold text-ink-mute">{t("home.heardSoFar")}</p>
            <p
              aria-live="polite"
              className={voice.interimText ? "break-words text-item text-ink" : "text-body text-ink-mute"}
            >
              {voice.interimText ||
                (captureMode === "record" ? t("home.recordingPlaceholder") : t("draft.fixHint"))}
            </p>
            {voice.state === "listening" ? (
              <Button variant="ghost" fullWidth onClick={voice.cancel} className="mt-1">
                {t("common.cancel")}
              </Button>
            ) : null}
          </div>
        ) : null}
        {shownNotice ? (
          <Banner
            tone="warning"
            action={{ label: t("common.retry"), onClick: voice.start }}
            onClose={dismissNotice}
            closeLabel={t("common.close")}
          >
            {shownNotice}
          </Banner>
        ) : null}

        <div className="flex items-baseline justify-between gap-3 px-1">
          <span className="text-body font-medium text-ink-soft">{t("draft.total")}</span>
          {/* The double rule under a total, as an accountant closes a column in the ledger. */}
          <span
            data-testid="draft-total"
            className="num border-b-[3px] border-double border-gold pb-0.5 text-total font-semibold text-ink"
          >
            {formatRupees(shownTotalPaise)}
          </span>
        </div>

        {editable ? (
          <div className="flex items-center gap-3">
            {showMic ? (
              <MicButton
                size="compact"
                state={micState}
                level={voice.level}
                seconds={voice.seconds}
                onPress={() => {
                  setNotice(null);
                  if (voice.state === "listening") voice.stop();
                  else voice.start();
                }}
                labels={{
                  idle: t("draft.sayFix"),
                  listening: t("voice.tapToStop"),
                  working: t("voice.working"),
                }}
              />
            ) : null}
            <Button
              variant="send"
              size="lg"
              icon={Share2}
              loading={sharing}
              disabled={capturing}
              onClick={onShare}
              className="min-w-0 flex-1"
            >
              {t("draft.shareBill")}
            </Button>
          </div>
        ) : (
          // Stacked, primary first: side by side, the labels broke over two lines.
          <div className="flex flex-col gap-2">
            {next ? (
              <Button
                variant="primary"
                size="lg"
                fullWidth
                loading={advancing}
                onClick={() => onAdvance(next)}
              >
                {t("flowCommon.markPacked")}
              </Button>
            ) : null}
            <Button href={`/orders/${order.id}/bill`} variant="secondary" fullWidth>
              {t("draft.viewBill")}
            </Button>
          </div>
        )}
      </div>
    </BottomBar>
  );
}
