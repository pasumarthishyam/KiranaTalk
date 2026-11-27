"use client";

import { useEffect, useState } from "react";

/**
 * Counts an amount in paise up from zero when `run` is true on mount (the draft's arrival), after
 * `delayMs`, over `durationMs`. Steps are whole rupees carrying the target's paise (so "₹7,391.50"
 * counts as "₹4,974.50", never changing width at the end) and the last frame is exactly `target`;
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
  const eased = 1 - (1 - progress) ** 2;
  if (eased === 0) return 0;
  const paise = target % 100;
  return Math.round(((target - paise) * eased) / 100) * 100 + paise;
}
