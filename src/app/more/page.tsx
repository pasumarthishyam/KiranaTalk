import type { Metadata } from "next";
import { AudioLines, ChartColumn, Info, Sparkles, Store } from "lucide-react";
import { TabBar } from "@/components/nav/tab-bar";
import { AppShell, Card, Header, ListRow, SectionLabel } from "@/components/ui";
import { HowToSendCard } from "@/components/manage/how-to-send-card";
import { LanguageSwitch } from "@/components/manage/language-switch";
import { RestoreDemoRow } from "@/components/manage/restore-demo-row";
import { translator } from "@/i18n";
import { getShopLanguage, getStatus } from "@/server/shop";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return { title: translator(getShopLanguage())("nav.more") };
}

export default function MorePage() {
  const status = getStatus();
  const { shop } = status;
  const lang = shop.language;
  const t = translator(lang);
  const sarvam = status.speech === "sarvam";
  const claude = status.understanding === "claude";

  return (
    <AppShell lang={lang} header={<Header title={t("nav.more")} />} bottomBar={<TabBar active="more" />}>
      <Card padded className="flex flex-col gap-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="break-words text-title font-semibold text-ink">{shop.name}</p>
          {shop.phone ? (
            <p className="num text-body text-ink-soft">{shop.phone}</p>
          ) : (
            <p className="text-body text-ink-mute">{t("more.noPhone")}</p>
          )}
          {shop.isDemo ? <p className="text-caption text-ink-mute">{t("more.demoShop")}</p> : null}
        </div>
        <LanguageSwitch />
      </Card>

      <Card className="mt-3 divide-y divide-rule">
        <ListRow
          icon={ChartColumn}
          title={t("more.numbers")}
          subtitle={t("more.numbersHint")}
          href="/stats"
          lang={lang}
        />
        <ListRow
          icon={Store}
          iconTone="pen"
          title={t("more.setup")}
          subtitle={t("more.setupHint")}
          href="/onboarding"
          lang={lang}
        />
        <RestoreDemoRow />
      </Card>

      <section className="mt-6">
        <SectionLabel>{t("more.providers")}</SectionLabel>
        <Card className="divide-y divide-rule">
          <ListRow
            icon={AudioLines}
            iconTone={sarvam ? "pen" : "plain"}
            lang={lang}
            title={sarvam ? t("more.speechSarvam") : t("more.speechBrowser")}
            subtitle={sarvam ? t("more.speechSarvamHint") : t("more.speechBrowserHint")}
          />
          <ListRow
            icon={Sparkles}
            iconTone={claude ? "pen" : "plain"}
            lang={lang}
            title={claude ? t("more.matchingClaude") : t("demo.basicMatching")}
            subtitle={claude ? t("more.matchingClaudeHint") : t("more.matchingRulesHint")}
          />
        </Card>
      </section>

      <section className="mt-6">
        <HowToSendCard />
      </section>

      <Card className="mt-6">
        <ListRow icon={Info} title={t("about.title")} subtitle={t("about.hint")} href="/about" lang={lang} />
      </Card>
    </AppShell>
  );
}
