"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Mic, Pointer, Square } from "lucide-react";
import { formatClock } from "@/voice/helpers";
import { cx } from "./cx";
import { Spinner } from "./spinner";

export type MicState = "idle" | "listening" | "working" | "disabled";
export type MicSize = "hero" | "compact";

export interface MicButtonLabels {
  /** e.g. "Say the order". Also used while disabled. */
  idle: string;
  /** e.g. "Tap to stop". */
  listening: string;
  /** e.g. "Writing it down…". */
  working: string;
}

export interface MicButtonProps {
  state: MicState;
  /** Microphone loudness 0..1 while listening; drives the ring. */
  level?: number;
  /** Elapsed seconds while listening, shown as mm:ss. */
  seconds?: number;
  /** Tap to start, tap again to stop. Not called while working or disabled. */
  onPress: () => void;
  labels: MicButtonLabels;
  /** hero: a 96 px circle with the label below. compact: 56 px, for bars and sheets. */
  size?: MicSize;
  /** Show the label and timer as text. Default: true for hero, false for compact. */
  showLabel?: boolean;
  /**
   * While idle, a finger comes in and presses the mic once every few seconds. For a first-time
   * user who has not made an order yet; leave off once he has.
   */
  hint?: boolean;
  className?: string;
}

const SIZES = {
  hero: { button: "size-24", halo: "-inset-3", icon: 40, stop: 28, spinner: 36, grow: 0.32 },
  compact: { button: "size-14", halo: "-inset-1.5", icon: 26, stop: 18, spinner: 24, grow: 0.26 },
} as const;

/**
 * The hero control. Idle: pen blue with a mic, and one ring that leaves it every few seconds as an
 * invitation to tap. Listening: stamp red with a stop square, a ring that swells with the voice, a
 * gentle pulse and a running clock. Working: a spinner. Tap, not hold.
 */
export function MicButton({
  state,
  level = 0,
  seconds = 0,
  onPress,
  labels,
  size = "hero",
  showLabel,
  hint = false,
  className,
}: MicButtonProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const dims = SIZES[size];
  const listening = state === "listening";
  const working = state === "working";
  const disabled = state === "disabled";
  const label = listening ? labels.listening : working ? labels.working : labels.idle;
  const withLabel = showLabel ?? size === "hero";
  const clamped = Math.min(1, Math.max(0, level));

  const haloScale = listening && !reduceMotion ? 1 + clamped * dims.grow : 1;
  const haloOpacity = disabled ? 0 : listening && reduceMotion ? 0.55 + clamped * 0.45 : 1;

  const iconMotion = reduceMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : {
        initial: { opacity: 0, scale: 0.6 },
        animate: { opacity: 1, scale: 1 },
        exit: { opacity: 0, scale: 0.6 },
      };

  const iconKey = working ? "working" : listening ? "listening" : "idle";

  const button = (
    <span
      className={cx("relative inline-grid shrink-0 place-items-center", size === "hero" ? "m-8" : "m-1.5")}
    >
      {/*
       * Soft ring: ink at rest, red and breathing with the voice while listening. On night it is lamp
       * light: a brass glow at rest, a warm vermilion one while listening.
       */}
      <motion.span
        aria-hidden
        className={cx(
          "pointer-events-none absolute rounded-full border transition-colors duration-200",
          dims.halo,
          listening
            ? "border-stamp/25 bg-stamp-wash on-night:border-stamp-night/45 on-night:bg-stamp-night/15"
            : "border-pen-ring bg-pen-wash on-night:border-gold/60 on-night:bg-white/[0.04]",
        )}
        initial={false}
        animate={{ scale: haloScale, opacity: haloOpacity }}
        transition={
          reduceMotion
            ? { duration: 0.15 }
            : {
                scale: { type: "spring", stiffness: 380, damping: 22, mass: 0.6 },
                opacity: { duration: 0.2 },
              }
        }
      />
      {listening ? (
        <span aria-hidden className="pointer-events-none absolute inset-0 animate-pulse-ring rounded-full" />
      ) : null}
      {state === "idle" ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-full border-2 border-pen opacity-0 motion-safe:animate-mic-invite on-night:border-diya-glow"
        />
      ) : null}
      <button
        type="button"
        onClick={() => {
          if (!working && !disabled) onPress();
        }}
        disabled={disabled}
        aria-label={label}
        aria-pressed={listening}
        aria-busy={working || undefined}
        aria-disabled={working || undefined}
        className={cx(
          // No border on the live faces (idle, listening): a border, even transparent, cut a thin
          // ring into the face. Disabled and working draw a real one.
          "relative grid select-none place-items-center rounded-full transition-[background-color,border-color,scale] duration-150 ease-pen focus-visible:outline-offset-4",
          dims.button,
          disabled &&
            "cursor-not-allowed border border-rule-strong bg-paper-deep text-ink-mute on-night:border-white/15 on-night:bg-white/[0.06] on-night:text-night-mute",
          working &&
            "cursor-progress border border-transparent bg-pen-deep text-white on-night:border-gold/40 on-night:bg-night-raised",
          listening &&
            "mic-face-live cursor-pointer bg-stamp text-white hover:brightness-95 active:scale-[0.96]",
          state === "idle" &&
            "mic-face cursor-pointer bg-pen text-white hover:brightness-110 active:scale-[0.96] active:brightness-95 on-night:shadow-mic-night",
        )}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={iconKey}
            className="grid place-items-center"
            transition={{ duration: 0.16, ease: [0.22, 0.8, 0.26, 1] }}
            {...iconMotion}
          >
            {working ? (
              <Spinner size={dims.spinner} />
            ) : listening ? (
              <Square size={dims.stop} fill="currentColor" strokeWidth={0} aria-hidden />
            ) : (
              <Mic size={dims.icon} strokeWidth={2} aria-hidden />
            )}
          </motion.span>
        </AnimatePresence>
      </button>
      {hint && state === "idle" ? (
        <span
          aria-hidden
          className={cx(
            "pointer-events-none absolute text-ink opacity-0 drop-shadow-[0_1px_0_rgb(255_255_255/0.9)] motion-safe:animate-tap-hint",
            size === "hero" ? "-right-7 -bottom-4" : "-right-3 -bottom-4",
          )}
        >
          <Pointer size={size === "hero" ? 30 : 22} strokeWidth={2} className="fill-card" />
        </span>
      ) : null}
    </span>
  );

  if (!withLabel) {
    return <span className={cx("inline-flex", className)}>{button}</span>;
  }

  const clock = (
    <span
      aria-hidden
      className={cx(
        "num inline-flex items-center gap-1.5 text-body font-semibold text-stamp",
        !listening && "invisible",
      )}
    >
      <span className="size-2 rounded-full bg-stamp" />
      {formatClock(seconds)}
    </span>
  );

  if (size === "compact") {
    return (
      <span className={cx("inline-flex items-center gap-3", className)}>
        {button}
        <span aria-hidden className="flex min-w-0 flex-col text-left">
          <span className={cx("text-item font-semibold", disabled ? "text-ink-mute" : "text-ink")}>
            {label}
          </span>
          {listening ? clock : null}
        </span>
      </span>
    );
  }

  return (
    <span className={cx("inline-flex flex-col items-center text-center", className)}>
      {button}
      <span
        aria-hidden
        className={cx(
          "-mt-3 min-h-[1.6em] text-title font-semibold",
          disabled ? "text-ink-mute" : "text-ink",
        )}
      >
        {label}
      </span>
      {/*
       * The clock appears only while listening. Reserving its row at rest left a 60 to 100 px hole
       * under the mic; the caption under it (e.g. "Tap and speak") goes away when listening starts,
       * so the clock takes its place.
       */}
      {listening ? <span className="mt-1">{clock}</span> : null}
    </span>
  );
}
