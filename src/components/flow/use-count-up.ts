"use client";

import { useEffect, useState } from "react";

/**
 * Counts an amount in paise up from zero when `run` is true on mount (the draft's arrival), after
 * `delayMs`, over `durationMs`. Steps are whole rupees and the last frame is exactly `target`;
 * afterwards the hook simply returns `target`. With reduced motion it skips to the end.
 */
export function useCountUp(target: number, run: boolean, durationMs: number, delayMs: number): number {
  const [progress, setProgress] = useState<number | null>(run ? 0 : null);

  useEffect(() => {
    if (!run) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let start: number | null = null;
    const tick = (now: number) => {
      start ??= now;
      const elapsed = now - start - delayMs;
      const next = reduce ? 1 : Math.min(1, Math.max(0, elapsed / durationMs));
      if (next >= 1) {
        setProgress(null);
        return;
      }
      setProgress(next);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [run, durationMs, delayMs]);

  if (progress === null) return target;
  const eased = 1 - (1 - progress) ** 3;
  return Math.round((target * eased) / 100) * 100;
}
