"use client";

import { useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { cx } from "./cx";

export interface VoiceWaveProps {
  /** Microphone loudness 0..1. */
  level: number;
  /** Height in px. The wave fills the width it is given. */
  height?: number;
  className?: string;
}

/** A new bar every this many ms; with `STEP` px per bar the wave scrolls about 80 px a second. */
const SAMPLE_MS = 75;
const BAR = 3;
const STEP = 6;
const FRAME_MS = 1000 / 30;
const STAMP = "194 47 47";

/**
 * The sound of the order as it is spoken: bars enter at the right and scroll left, each as tall
 * as the voice was at that moment, like the wave of a WhatsApp voice note. It never stands still
 * while it is on screen: in silence the bars shrink to a row of small dots that keeps moving, so
 * "listening, nothing heard yet" and "not listening" can never be confused. One small canvas.
 * With reduced motion the bars step instead of sliding.
 */
export function VoiceWave({ level, height = 56, className }: VoiceWaveProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduceMotion = useReducedMotion() ?? false;
  const levelRef = useRef(level);

  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    let width = 0;
    let frame = 0;
    let lastDraw = 0;
    let lastSample = performance.now();
    /** Loudest level seen since the last bar, so a short word between two frames is not lost. */
    let peak = 0;
    /** Newest last. */
    const samples: number[] = [];

    const resize = () => {
      const box = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = box.width;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };

    const draw = (now: number) => {
      peak = Math.max(peak, Math.min(1, Math.max(0, levelRef.current)));
      while (now - lastSample >= SAMPLE_MS) {
        // Speech sits low on the meter; lift it so ordinary talking fills most of the height.
        samples.push(Math.min(1, peak * 1.4) ** 0.8);
        peak = 0;
        lastSample += SAMPLE_MS;
      }
      const capacity = Math.ceil(width / STEP) + 2;
      if (samples.length > capacity) samples.splice(0, samples.length - capacity);

      // The newest bar slides in from the right edge as its 75 ms pass.
      const slide = reduceMotion ? 0 : ((now - lastSample) / SAMPLE_MS) * STEP;
      context.clearRect(0, 0, width, height);
      const middle = height / 2;
      const tallest = height - 6;
      for (let index = 0; index < capacity; index += 1) {
        const sample = samples[samples.length - 1 - index];
        const x = width - BAR - index * STEP - slide + STEP;
        if (x < -BAR) break;
        const value = sample ?? 0;
        const bar = Math.max(BAR, value * tallest);
        // Older sound fades towards the left; a quiet bar is paler than a loud one.
        const age = Math.max(0, Math.min(1, x / width));
        context.fillStyle = `rgb(${STAMP} / ${(0.28 + 0.72 * value) * (0.25 + 0.75 * age)})`;
        context.beginPath();
        // `roundRect` is missing on older phones; a square-ended bar is fine there.
        if (typeof context.roundRect === "function") {
          context.roundRect(x, middle - bar / 2, BAR, bar, BAR / 2);
        } else {
          context.rect(x, middle - bar / 2, BAR, bar);
        }
        context.fill();
      }
    };

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - lastDraw < (reduceMotion ? SAMPLE_MS * 2 : FRAME_MS)) return;
      lastDraw = now;
      draw(now);
    };

    resize();
    draw(performance.now());
    frame = requestAnimationFrame(tick);
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [height, reduceMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      style={{ height }}
      className={cx("pointer-events-none block w-full", className)}
    />
  );
}

export interface ListeningStripProps extends VoiceWaveProps {
  /** e.g. "Listening". */
  label: string;
}

/** "Listening" with a blinking red light, over the live wave. Shown for as long as the mic is open. */
export function ListeningStrip({ label, className, ...wave }: ListeningStripProps) {
  return (
    <div className={cx("flex flex-col gap-1", className)}>
      <p className="flex items-center gap-2 text-caption font-semibold text-stamp">
        <span aria-hidden className="size-2 rounded-full bg-stamp motion-safe:animate-pulse" />
        {label}
      </p>
      <VoiceWave {...wave} />
    </div>
  );
}
