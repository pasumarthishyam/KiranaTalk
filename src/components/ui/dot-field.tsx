"use client";

import { useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { cx } from "./cx";

export type DotFieldMode = "idle" | "listening" | "rest";

export type DotFieldTone = "paper" | "night";

export interface DotFieldProps {
  /** idle: a ripple leaves the centre every few seconds. listening: the dots swell with the voice. */
  mode: DotFieldMode;
  /** paper: ink fading to brass. night: lamp light, warm amber fading to dim brass. Default paper. */
  tone?: DotFieldTone;
  /** Microphone loudness 0..1 while listening. */
  level?: number;
  /** Distance from the top of the field to the centre the dots fan out from, in px. */
  centerY: number;
  /** Radius around the centre kept clear, for the mic and its ring. */
  clear?: number;
  className?: string;
}

/** Dots sit on a square grid this far apart, like the dots a kolam is drawn around. */
const GAP = 13;
/** How far the dots reach beyond the clear circle. */
const REACH = 170;
/** No dots this far below the centre: the label under the mic stays on clean paper. */
const FLOOR = 58;
/** One idle ripple every this many ms, matching `--animate-mic-invite`. */
const IDLE_PERIOD = 5000;
const RIPPLE_MS = 1900;
/** While listening, ripples leave the mic one after another, this far apart, voice or no voice. */
const LISTEN_PERIOD = 1300;
const FRAME_MS = 1000 / 30;

type Rgb = readonly [number, number, number];
/** Colour steps from the centre outwards; few enough to precompute as strings. */
const STEPS = 8;

/** `STEPS` colours from the centre to the edge, through any number of evenly spaced stops. */
function ramp(...stops: Rgb[]): string[] {
  return Array.from({ length: STEPS }, (_, index) => {
    const position = (index / (STEPS - 1)) * (stops.length - 1);
    const segment = Math.min(stops.length - 2, Math.floor(position));
    const t = position - segment;
    const from = stops[segment] ?? stops[0] ?? [0, 0, 0];
    const to = stops[segment + 1] ?? from;
    const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
    return `rgb(${mix(from[0], to[0])} ${mix(from[1], to[1])} ${mix(from[2], to[2])})`;
  });
}

interface ToneStyle {
  idle: string[];
  live: string[];
  /** How strongly the dots show at rest; lamp light on night reads a little brighter. */
  restAlpha: number;
  liveAlpha: number;
}

const TONES: Record<DotFieldTone, ToneStyle> = {
  // Midnight-indigo ink (pen) to brass (gold); stamp red to brass while listening.
  paper: {
    idle: ramp([38, 53, 122], [201, 160, 82]),
    live: ramp([194, 47, 47], [201, 160, 82]),
    restAlpha: 0.5,
    liveAlpha: 0.7,
  },
  // Diya light: warm amber by the mic, deep orange, then dim brass at the edge. Listening burns
  // hotter: vermilion, diya orange, ember.
  night: {
    idle: ramp([255, 192, 98], [227, 154, 59], [138, 106, 58]),
    live: ramp([255, 106, 61], [255, 138, 31], [184, 116, 46]),
    restAlpha: 0.6,
    liveAlpha: 0.8,
  },
};

/**
 * The field of dots behind the hero mic: ink at the centre fading to brass at the edge on paper, or
 * lamp light on the night band (`tone="night"`): amber by the mic fading to dim brass.
 * At rest it is still, and every few seconds one ripple travels outwards from the mic, which is
 * the invitation to tap. While listening the dots turn red, ripples leave the mic one after another
 * and the dots near it swell with the voice, so the speaker can see he is heard. Drawn on one small canvas at 30 frames a second, only while
 * something moves; with reduced motion it is a still pattern.
 */
export function DotField({ mode, tone = "paper", level = 0, centerY, clear = 64, className }: DotFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduceMotion = useReducedMotion() ?? false;
  const live = useRef({ mode, level });
  /** Draws one still frame; used when motion is reduced and the mode changes. */
  const redraw = useRef<(() => void) | null>(null);

  useEffect(() => {
    live.current = { mode, level };
    if (reduceMotion) redraw.current?.();
  }, [mode, level, reduceMotion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    let width = 0;
    let height = 0;
    let frame = 0;
    let lastDraw = 0;
    let energy = 0;
    let settled = false;
    const started = performance.now();

    const resize = () => {
      const box = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = box.width;
      height = box.height;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      settled = false;
    };

    const draw = (now: number) => {
      const { mode: currentMode, level: currentLevel } = live.current;
      const listening = currentMode === "listening";
      const target = listening ? Math.min(1, Math.max(0, currentLevel)) : 0;
      energy += (target - energy) * 0.25;

      // Where the ripple's front is, and how strong (it fades as it travels). At rest one ripple
      // leaves every few seconds. While listening they follow each other without a pause, stronger
      // when the voice is loud, so the screen is never still while the mic is open.
      const sinceStart = now - started;
      const period = listening ? LISTEN_PERIOD : IDLE_PERIOD;
      const travel = listening ? LISTEN_PERIOD : RIPPLE_MS;
      const inCycle = sinceStart % period;
      const rippling = currentMode !== "rest" && !reduceMotion && inCycle < travel;
      const progress = inCycle / travel;
      const front = clear + progress * REACH * (listening ? 0.85 : 1);
      const strength = rippling ? (1 - progress) * (listening ? 0.55 + 0.45 * energy : 0.9) : 0;

      const moving = rippling || listening || energy > 0.01;
      if (!moving && settled) return;
      settled = !moving;

      context.clearRect(0, 0, width, height);
      const style = TONES[tone];
      const colours = listening || energy > 0.05 ? style.live : style.idle;
      const centreX = width / 2;
      const columns = Math.ceil(width / 2 / GAP);
      const time = sinceStart / 1000;
      const voiceReach = 26 + energy * 120;

      for (let row = -Math.ceil(centerY / GAP); row * GAP <= FLOOR; row += 1) {
        const dy = (row + 0.5) * GAP;
        // Dots thin out towards the floor, so the fan ends softly above the label.
        const floorFade = dy <= 0 ? 1 : Math.max(0, 1 - dy / FLOOR);
        for (let column = -columns; column < columns; column += 1) {
          const dx = (column + 0.5) * GAP;
          const distance = Math.hypot(dx, dy);
          if (distance < clear) continue;
          const out = (distance - clear) / REACH;
          if (out >= 1) continue;

          const rest = (1 - out) ** 1.6 * floorFade;
          let lift = 0;
          if (strength > 0) {
            const gap = (distance - front) / 20;
            lift = Math.exp(-gap * gap) * strength;
          }
          if (energy > 0.01) {
            const near = Math.max(0, 1 - (distance - clear) / voiceReach);
            const shimmer = 0.5 + 0.5 * Math.sin(distance / 11 - time * 7);
            lift = Math.max(lift, energy * near * (0.65 + 0.35 * shimmer));
          }
          lift *= floorFade;

          const alpha = rest * (listening ? style.liveAlpha : style.restAlpha) + lift * 0.6;
          if (alpha < 0.012) continue;
          context.globalAlpha = Math.min(1, alpha);
          context.fillStyle = colours[Math.min(STEPS - 1, Math.floor(out * STEPS))] ?? colours[0] ?? "";
          context.beginPath();
          context.arc(centreX + dx, centerY + dy, 1.5 + lift * 2.3, 0, Math.PI * 2);
          context.fill();
        }
      }
      context.globalAlpha = 1;
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - lastDraw < FRAME_MS) return;
      lastDraw = now;
      draw(now);
    };

    const start = () => {
      cancelAnimationFrame(frame);
      if (document.hidden || reduceMotion) {
        // Not animating: leave one still frame, so the field is never blank.
        settled = false;
        draw(performance.now());
        return;
      }
      frame = requestAnimationFrame(tick);
    };

    resize();
    start();
    redraw.current = () => {
      settled = false;
      // With reduced motion the level is not eased in: show the voice as it is now.
      energy = live.current.mode === "listening" ? Math.min(1, Math.max(0, live.current.level)) : 0;
      draw(performance.now());
    };
    const observer = new ResizeObserver(() => {
      resize();
      if (reduceMotion) draw(performance.now());
    });
    observer.observe(canvas);
    document.addEventListener("visibilitychange", start);
    return () => {
      redraw.current = null;
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", start);
    };
  }, [centerY, clear, reduceMotion, tone]);

  return <canvas ref={canvasRef} aria-hidden className={cx("pointer-events-none", className)} />;
}
