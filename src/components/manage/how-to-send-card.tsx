"use client";

import { MessageCircle, Share2, Store, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui";
import { useLang, useT } from "@/i18n/client";
import type { MessageKey } from "@/i18n";

const STEPS: { icon: LucideIcon; text: MessageKey }[] = [
  { icon: MessageCircle, text: "more.howToStep1" },
  { icon: Share2, text: "more.howToStep2" },
  { icon: Store, text: "more.howToStep3" },
];

/** "How to send an order": the three taps from a WhatsApp voice note into the app. */
export function HowToSendCard({ showTitle = true }: { showTitle?: boolean }) {
  const t = useT();
  const lang = useLang();
  return (
    <Card padded lang={lang}>
      {showTitle ? <h2 className="text-item font-semibold text-ink">{t("more.howTo")}</h2> : null}
      <ol className={showTitle ? "mt-4 flex flex-col gap-4" : "flex flex-col gap-4"}>
        {STEPS.map((step, index) => {
          const Icon = step.icon;
          return (
            <li key={step.text} className="flex items-start gap-3">
              <span
                aria-hidden
                className="relative flex size-10 shrink-0 items-center justify-center rounded-full bg-pen-wash text-pen"
              >
                <Icon size={20} strokeWidth={2} />
                <span className="num absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full border-2 border-card bg-pen text-[11px] font-bold leading-none text-white">
                  {index + 1}
                </span>
              </span>
              <span className="min-w-0 flex-1 pt-2 text-body text-ink">{t(step.text)}</span>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 border-t border-rule pt-3 text-caption text-ink-mute">{t("more.howToNote")}</p>
    </Card>
  );
}
