import { ArrowRight, Globe } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { DeskNote, DeskNoteHead } from "@/components/ui";
import { HOME_NOTE, type ScreenLabelId } from "@/content/desk-notes";
import type { Lang } from "@/engine/types";
import { LANG_NAMES, translate, translator } from "@/i18n";
import type { StatusDTO } from "@/lib/api-types";

/** The exact label a reader will see on screen, in the shop's script, drawn as a small tag. */
function ScreenLabel({ lang, children }: { lang: Lang; children: ReactNode }) {
  return (
    <span
      lang={lang}
      className="mx-0.5 inline-block rounded-[6px] border border-pen-ring bg-pen-wash px-1.5 text-caption leading-6 font-semibold whitespace-nowrap text-pen"
    >
      {children}
    </span>
  );
}

/** Fills each `{name}` in an English note with the on-screen label it names. */
function WithLabels({ text, lang }: { text: string; lang: Lang }) {
  const t = translator(lang);
  const labels: Record<ScreenLabelId, ReactNode> = {
    sayOrder: t("home.sayOrder"),
    voiceNote: t("home.tileVoiceNote"),
    sample: t("home.tileSample"),
    shareBill: t("draft.shareBill"),
    language: (
      <>
        <Globe size={13} strokeWidth={2.2} aria-hidden className="mr-1 inline-block align-[-2px]" />
        {LANG_NAMES[lang]}
      </>
    ),
  };
  // split() with a capture group keeps the names at the odd indexes.
  return text.split(/\{(\w+)\}/).map((part, index) =>
    index % 2 === 1 && part in labels ? (
      <ScreenLabel key={index} lang={lang}>
        {labels[part as ScreenLabelId]}
      </ScreenLabel>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}

/**
 * The desktop card left of Home, in English whatever the shop's language is: what Kirana Talk is,
 * in a few facts, and the way to the About page.
 */
export function HomeIntro() {
  return (
    <DeskNote>
      <DeskNoteHead kicker={HOME_NOTE.kicker} title={HOME_NOTE.title} tagline={HOME_NOTE.tagline} />
      <p className="text-ink-soft">{HOME_NOTE.intro}</p>
      <ul className="flex flex-wrap gap-1.5" aria-label={HOME_NOTE.factsLabel}>
        {HOME_NOTE.facts.map((fact) => (
          <li
            key={fact}
            className="rounded-full border border-gold-soft bg-gold-wash px-2.5 py-0.5 text-caption font-medium text-ink-soft"
          >
            {fact}
          </li>
        ))}
      </ul>
      <p className="flex flex-col border-t border-rule pt-3">
        <Link
          href="/about"
          className="inline-flex min-h-11 items-center gap-1.5 self-start font-semibold text-pen hover:underline"
        >
          {translate("en", "about.title")}
          <ArrowRight size={16} strokeWidth={2.2} aria-hidden className="shrink-0" />
        </Link>
        <span className="text-caption text-ink-mute">{translate("en", "about.hint")}.</span>
      </p>
    </DeskNote>
  );
}

/**
 * The desktop card right of Home, in English: how to try it (say a list of items, or upload a voice
 * note), and which providers are live. Each button it names is drawn as it appears on screen, in the
 * shop's script, so a reader who knows neither Telugu nor Hindi can follow it.
 */
export function HomeAside({ status }: { status: StatusDTO }) {
  const lang = status.shop.language;
  const { running } = HOME_NOTE;
  return (
    <DeskNote>
      <DeskNoteHead title={HOME_NOTE.tryTitle} />
      <ol className="flex flex-col">
        {HOME_NOTE.steps.map((step, index) => (
          <li key={step.title} className="relative flex gap-3 pb-3 last:pb-0">
            {/* A brass thread joins the numbers, like the stitches down a bill book's spine. */}
            {index < HOME_NOTE.steps.length - 1 ? (
              <span
                aria-hidden
                className="absolute top-8 bottom-1 left-[13px] border-l-2 border-dotted border-gold"
              />
            ) : null}
            <span
              aria-hidden
              className="num flex size-7 shrink-0 items-center justify-center rounded-full bg-pen text-caption font-semibold text-white"
            >
              {index + 1}
            </span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="font-semibold text-ink">{step.title}</p>
              <p className="text-ink-soft">
                <WithLabels text={step.text} lang={lang} />
              </p>
              {"more" in step ? (
                <p className="text-caption text-ink-mute">
                  <WithLabels text={step.more} lang={lang} />
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      <p className="rounded-control bg-gold-wash px-3 py-2 text-caption text-ink-soft">
        <WithLabels text={HOME_NOTE.sample} lang={lang} />
      </p>
      {lang === "en" ? null : (
        <p className="-mt-1 text-caption text-ink-mute">
          <WithLabels text={HOME_NOTE.language} lang={lang} />
        </p>
      )}
      <div className="flex flex-col gap-1.5 border-t border-rule pt-3">
        <p className="text-caption font-semibold tracking-[0.08em] text-stamp uppercase">
          {HOME_NOTE.runningTitle}
        </p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-caption">
          <dt className="text-ink-mute">{running.speechLabel}</dt>
          <dd className="font-medium text-ink">
            {status.speech === "sarvam" ? running.speechSarvam : running.speechBrowser}
          </dd>
          <dt className="text-ink-mute">{running.matchLabel}</dt>
          <dd className="font-medium text-ink">
            {status.understanding === "claude" ? running.matchClaude : running.matchRules}
          </dd>
        </dl>
        {status.liveUrl ? (
          <p className="text-caption text-ink-soft">
            {running.live}{" "}
            <a
              href={status.liveUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold break-all text-pen hover:underline"
            >
              {new URL(status.liveUrl).host}
            </a>
          </p>
        ) : null}
      </div>
    </DeskNote>
  );
}
