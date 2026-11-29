import { ArrowRight, Globe } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { LANG_NAMES, translator } from "@/i18n";
import type { StatusDTO } from "@/lib/api-types";

/** A numbered step: the ink disc (brass on night) and its text. */
function Step({ index, children }: { index: number; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span
        aria-hidden
        className="num flex size-7 shrink-0 items-center justify-center rounded-full bg-pen text-caption font-semibold text-white on-night:bg-brass-light on-night:text-night"
      >
        {index}
      </span>
      <span className="pt-0.5">{children}</span>
    </li>
  );
}

/** The exact label a judge will see on screen, in the shop's script, drawn as a small tag. */
function ScreenLabel({ lang, children }: { lang: string; children: ReactNode }) {
  return (
    <span
      lang={lang}
      className="mx-0.5 inline-block rounded-[6px] border border-rule-strong bg-card px-1.5 text-caption leading-6 font-semibold whitespace-nowrap text-ink on-night:border-gold/55 on-night:bg-white/[0.08] on-night:text-night-ink"
    >
      {children}
    </span>
  );
}

/**
 * The desktop note beside Home: what this is, the three-tap demo, and which providers are live.
 * In a Telugu or Hindi shop it also gives the three taps in English, naming the on-screen labels in
 * the shop's script, so a judge who reads neither can follow the demo and find the language switch.
 */
export function HomeAside({ status }: { status: StatusDTO }) {
  const lang = status.shop.language;
  const t = translator(lang);
  const en = translator("en");
  const steps = [t("home.asideStep1"), t("home.asideStep2"), t("home.asideStep3")];
  // The language button is drawn inside the sentence, so split the copy where {lang} goes.
  const [switchBefore = "", switchAfter = ""] = en("home.asideSwitch").split("{lang}");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p className="text-title font-semibold text-ink on-night:text-night-ink">{t("app.name")}</p>
        <p>{t("home.asideIntro")}</p>
        {/* The page that explains the project, in English whatever the shop's language is. */}
        <p lang="en" className="flex flex-col">
          <Link
            href="/about"
            className="inline-flex min-h-11 items-center gap-1.5 self-start font-semibold text-pen hover:underline on-night:text-brass-light"
          >
            {en("about.title")}
            <ArrowRight size={16} strokeWidth={2.2} aria-hidden className="shrink-0" />
          </Link>
          <span className="text-caption">{en("about.hint")}.</span>
        </p>
      </div>
      {lang === "en" ? (
        <div className="flex flex-col gap-3">
          <p className="font-semibold text-ink on-night:text-night-ink">{t("home.asideTry")}</p>
          <ol className="flex flex-col gap-3">
            {steps.map((step, index) => (
              <Step key={index} index={index + 1}>
                {step}
              </Step>
            ))}
          </ol>
        </div>
      ) : (
        // Telugu or Hindi shop: the three taps in English, each naming the label to tap as it appears
        // on screen, then where to switch the app to English.
        <div lang="en" className="flex flex-col gap-3">
          <p className="font-semibold text-ink on-night:text-night-ink">{en("home.asideTry")}</p>
          <ol className="flex flex-col gap-3">
            <Step index={1}>
              {en("home.asideStep1")} <ScreenLabel lang={lang}>{t("home.tileSample")}</ScreenLabel>
            </Step>
            <Step index={2}>{en("home.asideStep2")}</Step>
            <Step index={3}>
              {en("home.asideStep3")} <ScreenLabel lang={lang}>{t("draft.shareBill")}</ScreenLabel>
            </Step>
          </ol>
          <p className="text-caption">
            {switchBefore}
            <ScreenLabel lang={lang}>
              <Globe size={13} strokeWidth={2.2} aria-hidden className="mr-1 inline-block align-[-2px]" />
              {LANG_NAMES[lang]}
            </ScreenLabel>
            {switchAfter}
          </p>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <p className="font-semibold text-ink on-night:text-night-ink">{t("home.asideStatus")}</p>
        <ul className="flex flex-col gap-1.5 text-caption">
          <li>{status.speech === "sarvam" ? t("home.statusSpeechSarvam") : t("home.statusSpeechBrowser")}</li>
          <li>
            {status.understanding === "claude" ? t("home.statusMatchClaude") : t("home.statusMatchRules")}
          </li>
        </ul>
      </div>
    </div>
  );
}
