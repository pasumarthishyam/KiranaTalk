import type { Metadata } from "next";
import { ChartColumn } from "lucide-react";
import type { ReactNode } from "react";
import { AppShell, Banner, Button, Card, EmptyState, Header, SectionLabel } from "@/components/ui";
import { BackLink } from "@/components/shared/back-link";
import { StatsDays } from "@/components/manage/stats-days";
import { translator } from "@/i18n";
import { getShopLanguage } from "@/server/shop";
import { getStats } from "@/server/stats";
import { DAY_MS, istDayKey } from "@/server/time";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return { title: translator(getShopLanguage())("stats.title") };
}

/** The keys of today and yesterday in IST, so the newest rows read as words. */
function recentDayKeys(): { todayKey: string; yesterdayKey: string } {
  const now = Date.now();
  return { todayKey: istDayKey(now), yesterdayKey: istDayKey(now - DAY_MS) };
}

function Metric({ label, hint, value }: { label: string; hint: string; value: ReactNode }) {
  return (
    <Card padded className="flex items-center gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-item font-semibold text-ink">{label}</span>
        <span className="text-caption text-ink-mute">{hint}</span>
      </div>
      <div className="shrink-0 text-right">{value}</div>
    </Card>
  );
}

function Figure({ value, unit }: { value: string; unit?: string }) {
  return (
    <span className="num text-total font-bold text-ink">
      {value}
      {/* The unit is a word in Telugu and Hindi: the sans stack (not the digit face) and a real gap. */}
      {unit ? <span className="ml-1 font-sans text-title font-semibold text-ink-soft">{unit}</span> : null}
    </span>
  );
}

export default function StatsPage() {
  const lang = getShopLanguage();
  const t = translator(lang);
  const stats = getStats();
  const header = (
    <Header leading={<BackLink href="/more" label={t("common.back")} />} title={t("stats.title")} />
  );

  if (stats.ordersTotal === 0) {
    return (
      <AppShell lang={lang} header={header}>
        <EmptyState
          icon={ChartColumn}
          headline={t("stats.emptyTitle")}
          body={t("stats.emptyBody")}
          action={
            <Button href="/" size="lg" fullWidth>
              {t("stats.emptyAction")}
            </Button>
          }
        />
      </AppShell>
    );
  }

  const share = stats.linesUneditedShare;

  return (
    <AppShell lang={lang} header={header}>
      {stats.ordersSent === 0 ? <Banner className="mb-3">{t("stats.notSentYet")}</Banner> : null}
      <div className="flex flex-col gap-3">
        <Metric
          label={t("stats.ordersProcessed")}
          hint={t("stats.ordersProcessedHint")}
          value={<Figure value={String(stats.ordersTotal)} />}
        />
        <Metric
          label={t("stats.median")}
          hint={t("stats.medianHint")}
          value={
            stats.medianProcessingMs === null ? (
              <span className="text-caption text-ink-mute">{t("stats.noValue")}</span>
            ) : (
              <Figure value={(stats.medianProcessingMs / 1000).toFixed(1)} unit={t("stats.secondsUnit")} />
            )
          }
        />
        <Metric
          label={t("stats.rightFirst")}
          hint={t("stats.rightFirstHint")}
          value={
            share === null ? (
              <span className="block max-w-[9rem] text-caption text-ink-mute">
                {t("stats.afterFirstSent")}
              </span>
            ) : (
              <Figure value={String(Math.round(share * 100))} unit="%" />
            )
          }
        />
      </div>

      <section className="mt-6">
        <SectionLabel>{t("stats.daysTitle")}</SectionLabel>
        <StatsDays days={stats.days} {...recentDayKeys()} lang={lang} t={t} />
      </section>
    </AppShell>
  );
}
