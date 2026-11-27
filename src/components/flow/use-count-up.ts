"use client";

import { useEffect, useState } from "react";

/**
 * Counts an amount in paise up from `fromPaise` (default zero) when `run` is true on mount (the
 * draft's arrival), after `delayMs`, over `durationMs`. Steps are whole rupees carrying the target's
 * paise from the very first frame (so "₹7,391.50" counts as "₹4,974.50", never changing width at
 * the end) and the last frame is exactly `target`; afterwards the hook simply returns `target`.
 * The draft starts from its first line's amount, so the total never reads ₹0 beside a priced line.
 * With reduced motion it skips to the end.
 */
export function useCountUp(
  target: number,
  run: boolean,
  durationMs: number,
  delayMs: number,
  fromPaise = 0,
): number {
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

  return countUpValue(target, progress, fromPaise);
}

/** The amount shown at `progress` (0..1, or null when done) of a count from `fromPaise` to `target`. */
export function countUpValue(target: number, progress: number | null, fromPaise = 0): number {
  if (progress === null) return target;
  const eased = 1 - (1 - progress) ** 2;
  const paise = target % 100;
  const start = Math.max(0, Math.min(fromPaise, target - paise));
  const startRupees = start - (start % 100);
  return startRupees + Math.round(((target - paise - startRupees) * eased) / 100) * 100 + paise;
}
