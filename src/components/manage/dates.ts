import type { Lang } from "@/engine/types";
import { LANG_TAGS, type Translator } from "@/i18n";

/** Dates in the shop's time zone (IST) and language, always with Western digits (spec 9). */

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

function istDayNumber(epochMs: number): number {
  return Math.floor((epochMs + IST_OFFSET_MS) / DAY_MS);
}

/** Whole calendar days between `epochMs` and `now` in IST: 0 today, 1 yesterday. */
export function daysAgo(epochMs: number, now: number): number {
  return istDayNumber(now) - istDayNumber(epochMs);
}

/** "28 Nov" in the shop's language. */
export function formatShortDate(epochMs: number, lang: Lang): string {
  return new Intl.DateTimeFormat(LANG_TAGS[lang], {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    numberingSystem: "latn",
  }).format(epochMs);
}

/** "Sat, 21 Nov" for a stats day key such as "2026-11-21". */
export function formatDayKey(dayKey: string, lang: Lang): string {
  return new Intl.DateTimeFormat(LANG_TAGS[lang], {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
    numberingSystem: "latn",
  }).format(new Date(`${dayKey}T00:00:00Z`));
}

/** "Today", "Yesterday", or the short date. */
export function dayLabel(epochMs: number, now: number, lang: Lang, t: Translator): string {
  const ago = daysAgo(epochMs, now);
  if (ago === 0) return t("common.today");
  if (ago === 1) return t("common.yesterday");
  return formatShortDate(epochMs, lang);
}
