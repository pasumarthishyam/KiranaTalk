import { ArrowRight, Info } from "lucide-react";
import Link from "next/link";
import { LinkPending } from "@/components/ui";
import type { Lang } from "@/engine/types";
import { translator } from "@/i18n";

/**
 * The demo shop's way to the About page, under today's orders on Home: one row, a full 56 px
 * target. In a Telugu or Hindi shop the same words follow in English, so a visitor who reads
 * neither script can still find the page that explains the app.
 */
export function AboutLink({ lang }: { lang: Lang }) {
  const t = translator(lang);
  const en = translator("en");
  return (
    <Link
      href="/about"
      className="relative flex min-h-14 items-center gap-3 overflow-hidden rounded-card border border-rule bg-card px-4 py-3 shadow-card transition-colors duration-150 hover:bg-paper active:bg-paper-deep"
    >
      <LinkPending edge="left" />
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-control bg-pen-wash text-pen"
      >
        <Info size={20} strokeWidth={2.1} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-semibold text-ink">{t("about.homeLink")}</span>
        {lang === "en" ? null : (
          <span lang="en" className="text-caption text-ink-mute">
            {en("about.homeLink")}
          </span>
        )}
      </span>
      <ArrowRight size={20} strokeWidth={2.1} aria-hidden className="shrink-0 text-ink-mute" />
    </Link>
  );
}
