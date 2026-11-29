"use client";

import { useEffect, useState } from "react";
import { cx } from "@/components/ui";
import {
  DOT_CENTER,
  DOT_COLS,
  DOT_FRAME_MS,
  DOT_MID,
  DOT_REST,
  DOT_ROWS,
  dotWaveHeights,
} from "./dot-wave-heights";

interface DotWaveProps {
  /** Plays one spoken burst on mount, then rests. Remount (change the `key`) to play again. */
  active: boolean;
  /** How long the burst lasts: the time the example's words take to come in. */
  speakMs: number;
  /** About how many beats the words have, for the rise and fall. */
  syllables: number;
  className?: string;
}

/**
 * A dot-matrix voice wave, a square of 7 by 7 round dots in midnight indigo on a quiet grid. At rest it is
 * a flat line through a diya-orange core; while an example is spoken the columns rise and fall around it, stepped at
 * about 12 frames a second like an LED display. Decorative. Static when `active` is false (the
 * caller passes false for reduced motion).
 */
export function DotWave({ active, speakMs, syllables, className }: DotWaveProps) {
  const [elapsed, setElapsed] = useState<number | null>(null);

  useEffect(() => {
    if (!active) return;
    const started = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now() - started;
      if (now >= speakMs) {
        window.clearInterval(timer);
        setElapsed(null);
        return;
      }
      setElapsed(now);
    }, DOT_FRAME_MS);
    return () => window.clearInterval(timer);
  }, [active, speakMs]);

  const heights = elapsed === null ? DOT_REST : dotWaveHeights(elapsed, speakMs, syllables);

  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${DOT_COLS} ${DOT_ROWS}`}
      width={38}
      height={38}
      className={cx("shrink-0", className)}
    >
      {heights.map((height, column) =>
        Array.from({ length: DOT_ROWS }, (_, row) => {
          const core = column === DOT_CENTER && row === DOT_MID;
          const lit = Math.abs(row - DOT_MID) <= height;
          return (
            <circle
              key={`${column}-${row}`}
              cx={column + 0.5}
              cy={row + 0.5}
              r={0.34}
              className={core ? "fill-diya" : lit ? "fill-pen" : "fill-dot-off"}
            />
          );
        }),
      )}
    </svg>
  );
}
