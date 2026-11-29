"use client";

import { Clock } from "lucide-react";
import { Chip } from "@/components/ui";
import { useT } from "@/i18n/client";
import { formatRupees } from "@/lib/money";

/**
 * The desktop note beside a draft: how to read it, with the line marks drawn as they appear
 * on the rows, so a judge on a laptop can read the bill without a guide.
 */
export function DraftAside() {
  const t = useT();
  const marks = [
    {
      mark: (
        <span aria-hidden className="mt-1 block h-5 w-10 rounded-sm border border-marker-deep bg-marker" />
      ),
      text: t("draft.asideUnclear"),
    },
    {
      // The same yellow row, with a caption under the line instead of the heard words.
      mark: (
        <span className="block rounded-sm border border-marker-deep bg-marker px-2 py-0.5 text-caption font-medium text-marker-ink">
          {t("draft.checkPricePerUnit", { price: formatRupees(8000), unit: t("units.kg") })}
        </span>
      ),
      text: t("draft.asideRateCheck"),
    },
    { mark: <Chip tone="changed">{t("draft.saidTag")}</Chip>, text: t("draft.asideSaid") },
    { mark: <Chip>{t("draft.notInList")}</Chip>, text: t("draft.asideNotInList") },
    { mark: <Chip tone="changed">{t("draft.usually", { qty: "5" })}</Chip>, text: t("draft.asideChanged") },
    { mark: <Chip>{t("draft.usualQty")}</Chip>, text: t("draft.asideUsualQty") },
    { mark: <Chip tone="rate">{t("draft.rateMissing")}</Chip>, text: t("draft.asideRateMissing") },
    {
      mark: (
        <Chip tone="rate" icon={Clock}>
          {t("draft.oldRate")}
        </Chip>
      ),
      text: t("draft.asideRateOld"),
    },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <p className="text-title font-semibold text-ink on-night:text-night-ink">{t("draft.asideTitle")}</p>
        <p>{t("draft.asideIntro")}</p>
      </div>
      <ul className="flex flex-col gap-3">
        {marks.map(({ mark, text }) => (
          <li key={text} className="flex flex-col items-start gap-1">
            {mark}
            <span className="text-caption">{text}</span>
          </li>
        ))}
      </ul>
      <p className="text-caption">{t("draft.asideFix")}</p>
    </div>
  );
}

/** The desktop note beside the bill: this is exactly what the buyer receives. */
export function BillAside() {
  const t = useT();
  return (
    <div className="flex flex-col gap-2">
      <p className="text-title font-semibold text-ink on-night:text-night-ink">
        {t("billScreen.asideTitle")}
      </p>
      <p>{t("billScreen.asideBody")}</p>
    </div>
  );
}
