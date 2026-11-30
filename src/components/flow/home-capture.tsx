"use client";

import { ClipboardList, Inbox, Sparkles, X, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import {
  Banner,
  Button,
  Card,
  cx,
  DotField,
  EmptyState,
  ListeningStrip,
  MicButton,
  SectionLabel,
  type BannerAction,
  type MicState,
} from "@/components/ui";
import { failureText, tapToSpeakKey, toUpload, voiceErrorKey } from "@/components/shared/voice";
import { useLang, useT } from "@/i18n/client";
import { api, type ApiResult, type OrderWithSuggestions } from "@/lib/api-client";
import type { SampleDTO } from "@/lib/api-types";
import type { ErrorCode } from "@/lib/errors";
import { formatClock } from "@/voice/helpers";
import { useVoiceInput, type VoiceError, type VoiceMode, type VoiceResult } from "@/voice/use-voice-input";
import { HomeDemo } from "./home-demo";
import { PasteSheet } from "./paste-sheet";
import { SamplesSheet } from "./samples-sheet";
import { useHydrated } from "./use-hydrated";
import { VoiceNoteBubble } from "./voice-glyphs";
import { WorkingPanel } from "./working-panel";

interface HomeCaptureProps {
  /** "record" when a speech key is set (audio goes to Sarvam), otherwise the browser's voice typing. */
  captureMode: VoiceMode;
  demoMode: boolean;
  /** With no speech key, the public copy that has both keys on. Null on that copy itself. */
  liveUrl: string | null;
  samples: SampleDTO[];
  hasOrders: boolean;
  /** `/?shared=<CODE>`: why a share from another app did not become an order. */
  sharedError: ErrorCode | null;
  /** Today's orders, rendered on the server. */
  children: ReactNode;
  /** Shown under today's orders while the screen is at rest, e.g. the demo shop's About link. */
  footer?: ReactNode;
}

/** The Working panel stays at least this long, so it never flashes. */
const MIN_WORKING_MS = 900;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const AUDIO_EXTENSIONS = [".opus", ".ogg", ".m4a", ".mp3", ".amr", ".wav", ".aac", ".3gp", ".mp4"];
const AUDIO_ACCEPT = ["audio/*", ...AUDIO_EXTENSIONS].join(",");

interface Notice {
  message: string;
  action?: BannerAction;
}

function looksLikeAudio(file: File): boolean {
  const name = file.name.toLowerCase();
  return file.type.startsWith("audio/") || AUDIO_EXTENSIONS.some((ext) => name.endsWith(ext));
}

/**
 * Everything on Home that takes an order: the hero mic with its Listening state, the three tiles,
 * the paste and sample sheets, the voice-note picker, and the Working panel that replaces the
 * screen until the new draft opens.
 */
export function HomeCapture({
  captureMode,
  demoMode,
  liveUrl,
  samples,
  hasOrders,
  sharedError,
  children,
  footer,
}: HomeCaptureProps) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const hydrated = useHydrated();
  const ids = useId();

  const [sheet, setSheet] = useState<"paste" | "samples" | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [working, setWorking] = useState<{ heard: string | null } | null>(null);
  const [step, setStep] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(() =>
    sharedError ? { message: t(`errors.${sharedError}`) } : null,
  );
  const fileInput = useRef<HTMLInputElement>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    const pending = timers;
    return () => pending.current.forEach((id) => window.clearTimeout(id));
  }, []);

  // The share-in error is shown once: clean the URL so a reload or Back does not show it again.
  useEffect(() => {
    if (sharedError) router.replace("/", { scroll: false });
  }, [sharedError, router]);

  const later = useCallback((ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, Math.max(0, ms)));
  }, []);

  const run = useCallback(
    async (
      heard: string | null,
      slow: boolean,
      request: () => Promise<ApiResult<OrderWithSuggestions>>,
      retry?: BannerAction,
    ) => {
      setNotice(null);
      setSheet(null);
      setWorking({ heard });
      setStep(0);
      const started = Date.now();
      const advance = (to: number) => setStep((current) => Math.max(current, to));
      later(slow ? 1500 : 200, () => advance(1));
      later(slow ? 2600 : 500, () => advance(2));

      const result = await request();
      await new Promise<void>((resolve) => later(MIN_WORKING_MS - (Date.now() - started), resolve));
      timers.current.forEach((id) => window.clearTimeout(id));
      timers.current = [];

      if (!result.ok) {
        setWorking(null);
        setNotice({ message: failureText(t, result), action: retry });
        return;
      }
      setStep(3);
      const { order } = result.data;
      // The list always comes first; the buyer, when not heard in the order, is picked on the draft.
      later(240, () => router.push(`/orders/${order.id}?new=1`));
    },
    [later, router, t],
  );

  const onVoiceResult = useCallback(
    (result: VoiceResult) => {
      const upload = toUpload(result, "order");
      if ("transcript" in upload) {
        void run(upload.transcript, false, () => api.createOrderFromTranscript(upload.transcript));
      } else {
        void run(null, true, () => api.createOrderFromAudio(upload.audio, upload.fileName, "mic"));
      }
    },
    [run],
  );

  const voice = useVoiceInput({ lang, mode: captureMode, onResult: onVoiceResult });
  const capturing = voice.state === "listening" || voice.state === "working";
  const micUnavailable = hydrated && !voice.supported;
  const micState: MicState =
    voice.state === "listening"
      ? "listening"
      : voice.state === "working"
        ? "working"
        : micUnavailable
          ? "disabled"
          : "idle";
  const problem: VoiceError | null = micUnavailable
    ? "not_supported"
    : voice.state === "error"
      ? voice.error
      : null;

  const openPaste = () => {
    setNotice(null);
    setSheet("paste");
  };

  const runSample = (sample: SampleDTO) => {
    void run(sample.transcript, false, () => api.createOrderFromSample(sample.id), {
      label: t("common.retry"),
      onClick: () => runSample(sample),
    });
  };

  const runText = (text: string) => {
    void run(text, false, () => api.createOrderFromText(text), {
      label: t("common.edit"),
      onClick: openPaste,
    });
  };

  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!looksLikeAudio(file)) {
      setNotice({ message: t("errors.AUDIO_UNSUPPORTED") });
      return;
    }
    // Without a speech key (the mic then uses the browser) the server can only say "key not set":
    // say it here and skip the upload.
    if (captureMode !== "record") {
      // Not a dead end: the order can still be typed or pasted.
      setNotice({
        message: t("errors.KEY_NOT_SET"),
        action: { label: t("voice.typeInstead"), onClick: openPaste },
      });
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      setNotice({ message: t("errors.AUDIO_TOO_LARGE") });
      return;
    }
    const source = /call/i.test(file.name) ? "call" : "voice_note";
    void run(t("home.readingFile", { name: file.name }), true, () =>
      api.createOrderFromAudio(file, file.name, source),
    );
  };

  if (working) return <WorkingPanel heard={working.heard} step={step} />;

  return (
    <div className="flex flex-1 flex-col gap-6">
      {/*
       * Raat: the mic sits in a night band that runs edge to edge under the header, with lamp-light
       * dots around it. Its bottom padding is where the card below floats over the band's edge.
       */}
      <div
        data-surface="night"
        className="night-band relative -mx-4 -mt-4 flex flex-col items-center px-4 pt-4 pb-[90px] text-center"
      >
        {/*
         * The dots fan out from the mic's centre: 32 px of margin plus half of its 96 px, plus the
         * 16 px of the band above the mic's box.
         */}
        <DotField
          tone="night"
          mode={voice.state === "listening" ? "listening" : micState === "idle" ? "idle" : "rest"}
          level={voice.level}
          centerY={96}
          className="absolute inset-x-0 top-0 h-56 w-full"
        />
        <MicButton
          size="hero"
          showLabel={false}
          hint={!hasOrders}
          className="relative"
          state={micState}
          level={voice.level}
          seconds={voice.seconds}
          onPress={() => (voice.state === "listening" ? voice.stop() : voice.start())}
          labels={{ idle: t("home.sayOrder"), listening: t("voice.tapToStop"), working: t("voice.working") }}
        />
        <p aria-hidden className="relative -mt-3 text-title font-semibold text-night-ink">
          {voice.state === "listening"
            ? t("voice.tapToStop")
            : voice.state === "working"
              ? t("voice.working")
              : t("home.sayOrder")}
        </p>
        <p aria-hidden className="relative mt-1 min-h-6 text-caption text-night-mute">
          {voice.state === "listening" ? (
            <span className="num inline-flex items-center gap-1.5 text-body font-semibold text-stamp-night">
              <span className="size-2 rounded-full bg-stamp-night motion-safe:animate-pulse" />
              {formatClock(voice.seconds)}
            </span>
          ) : (
            t(tapToSpeakKey(captureMode))
          )}
        </p>
        {problem && !capturing ? (
          <div className="relative mt-4 w-full text-left">
            <Banner
              tone="warning"
              action={
                problem === "nothing_heard"
                  ? undefined
                  : { label: t("voice.typeInstead"), onClick: openPaste }
              }
            >
              {t(voiceErrorKey(problem, captureMode))}
            </Banner>
          </div>
        ) : null}
      </div>

      {/*
       * The card that floats over the band's edge: what is being heard while the mic is open,
       * otherwise the guide, so whoever opens the app (a judge included) sees what to say.
       */}
      <div className="relative z-10 -mt-[94px]">
        {capturing ? (
          <section
            aria-labelledby={`${ids}-heard`}
            className="flex min-h-32 flex-col gap-3 rounded-card border border-gold/30 bg-card px-4 py-3 shadow-over-night"
          >
            <p id={`${ids}-heard`} className="text-caption font-semibold text-ink-mute">
              {t("home.heardSoFar")}
            </p>
            {/* The live wave: proof that the mic is open and hearing, even before any word shows. */}
            {voice.state === "listening" ? (
              <ListeningStrip label={t("home.stepListening")} level={voice.level} />
            ) : null}
            <p
              aria-live="polite"
              className={voice.interimText ? "break-words text-item text-ink" : "text-body text-ink-mute"}
            >
              {voice.interimText ||
                (captureMode === "record" ? t("home.recordingPlaceholder") : t("home.listeningPlaceholder"))}
            </p>
          </section>
        ) : (
          <HomeDemo />
        )}
      </div>

      {capturing ? (
        <Button
          variant="secondary"
          icon={X}
          fullWidth
          onClick={voice.cancel}
          disabled={voice.state === "working"}
        >
          {t("common.cancel")}
        </Button>
      ) : (
        <>
          {demoMode && liveUrl ? (
            <Banner tone="info" action={{ label: t("demo.openLive"), href: liveUrl, external: true }}>
              {t("demo.bannerLive")}
            </Banner>
          ) : demoMode ? (
            <Banner tone="info">{t("demo.banner")}</Banner>
          ) : null}
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-3">
              {/* WhatsApp's green and a chat bubble: forward a voice note (or a call recording) here. */}
              <Tile
                icon={<VoiceNoteBubble />}
                tone="send"
                label={t("home.tileVoiceNote")}
                caption={t("home.tileVoiceNoteFrom")}
                onClick={() => fileInput.current?.click()}
              />
              <Tile
                icon={<TileIcon icon={ClipboardList} />}
                label={t("home.tilePaste")}
                onClick={openPaste}
              />
              <Tile
                icon={<TileIcon icon={Sparkles} />}
                label={t("home.tileSample")}
                onClick={() => setSheet("samples")}
              />
            </div>
            <input
              ref={fileInput}
              type="file"
              accept={AUDIO_ACCEPT}
              onChange={onFile}
              hidden
              tabIndex={-1}
              aria-hidden
            />
            {notice ? (
              <Banner
                tone="error"
                action={notice.action}
                onClose={() => setNotice(null)}
                closeLabel={t("common.close")}
              >
                {notice.message}
              </Banner>
            ) : null}
          </div>

          <section aria-labelledby={`${ids}-today`}>
            <SectionLabel>
              <span id={`${ids}-today`}>{t("home.todaysOrders")}</span>
            </SectionLabel>
            {hasOrders ? (
              children
            ) : (
              <Card>
                <EmptyState
                  icon={Inbox}
                  headline={t("home.emptyTitle")}
                  body={t("home.emptyBody")}
                  action={
                    <Button variant="secondary" icon={Sparkles} onClick={() => setSheet("samples")}>
                      {t("home.trySample")}
                    </Button>
                  }
                />
              </Card>
            )}
          </section>
          {footer}
        </>
      )}

      <PasteSheet
        open={sheet === "paste"}
        onOpenChange={(open) => setSheet(open ? "paste" : null)}
        value={pasteText}
        onChange={setPasteText}
        onSubmit={runText}
      />
      <SamplesSheet
        open={sheet === "samples"}
        onOpenChange={(open) => setSheet(open ? "samples" : null)}
        samples={samples}
        onRun={runSample}
      />
    </div>
  );
}

function TileIcon({ icon: Icon }: { icon: LucideIcon }) {
  return <Icon size={22} strokeWidth={2} aria-hidden />;
}

interface TileProps {
  icon: ReactNode;
  label: string;
  /** A short second line under the label, e.g. where the voice note comes from. */
  caption?: string;
  /** pen: the app's blue. send: WhatsApp green, for the tile that takes WhatsApp voice notes. */
  tone?: "pen" | "send";
  onClick: () => void;
}

function Tile({ icon, label, caption, tone = "pen", onClick }: TileProps) {
  // The caption describes the tile rather than joining its name, so the name stays the label.
  const captionId = useId();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-describedby={caption ? captionId : undefined}
      className="flex min-h-[88px] cursor-pointer flex-col items-center justify-start gap-2 rounded-card border border-rule bg-card px-2 pt-3 pb-3 text-center shadow-card transition-[background-color,scale] duration-150 ease-pen hover:bg-paper active:scale-[0.98] active:bg-paper-deep"
    >
      <span
        className={cx(
          "flex size-10 items-center justify-center rounded-full",
          tone === "send" ? "bg-send-wash text-send" : "bg-pen-wash text-pen",
        )}
      >
        {icon}
      </span>
      <span className="flex flex-col">
        <span className="text-body font-semibold text-ink">{label}</span>
        {caption ? (
          <span id={captionId} aria-hidden className="text-caption font-semibold text-send-ink">
            {caption}
          </span>
        ) : null}
      </span>
    </button>
  );
}
