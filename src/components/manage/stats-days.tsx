import { Card } from "@/components/ui";
import type { Lang } from "@/engine/types";
import type { Translator } from "@/i18n";
import type { StatsDayDTO } from "@/lib/api-types";
import { formatDayKey } from "./dates";
import { Digits } from "./digits";

interface StatsDaysProps {
  days: StatsDayDTO[];
  /** The shop's "today" key, so the newest row reads "Today". */
  todayKey: string;
  yesterdayKey: string;
  lang: Lang;
  t: Translator;
}

function seconds(ms: number): string {
  return (ms / 1000).toFixed(1);
}

/** One row per day, newest first: orders with a thin bar scaled to the busiest day, then speed and accuracy. */
export function StatsDays({ days, todayKey, yesterdayKey, lang, t }: StatsDaysProps) {
  const busiest = Math.max(1, ...days.map((day) => day.orders));
  return (
    <Card className="divide-y divide-rule" lang={lang}>
      {[...days].reverse().map((day) => {
        const label =
          day.day === todayKey
            ? t("common.today")
            : day.day === yesterdayKey
              ? t("common.yesterday")
              : formatDayKey(day.day, lang);
        const detail =
          day.orders === 0
            ? null
            : day.lines > 0 && day.medianProcessingMs !== null
              ? t("stats.dayDetail", {
                  seconds: seconds(day.medianProcessingMs),
                  right: day.linesUnedited,
                  lines: day.lines,
                })
              : day.medianProcessingMs !== null
                ? t("stats.dayDetailSpeed", { seconds: seconds(day.medianProcessingMs) })
                : null;
        return (
          // A day with no orders is one quiet line: no empty bar, less height, so the busy days stand out.
          <div key={day.day} className={day.orders === 0 ? "px-4 py-2.5" : "flex flex-col gap-1.5 px-4 py-3"}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-body font-medium text-ink">
                <Digits text={label} />
              </span>
              <span
                className={
                  day.orders === 0 ? "text-caption text-ink-mute" : "text-body font-semibold text-ink"
                }
              >
                <Digits
                  text={
                    day.orders === 0
                      ? t("stats.noOrdersDay")
                      : day.orders === 1
                        ? t("stats.ordersOne")
                        : t("stats.ordersMany", { count: day.orders })
                  }
                />
              </span>
            </div>
            {day.orders > 0 ? (
              <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-paper-deep">
                <div
                  className="h-full rounded-full bg-pen"
                  style={{ width: `${(day.orders / busiest) * 100}%` }}
                />
              </div>
            ) : null}
            {detail ? (
              <p className="text-caption text-ink-mute">
                <Digits text={detail} />
              </p>
            ) : null}
          </div>
        );
      })}
    </Card>
  );
}
