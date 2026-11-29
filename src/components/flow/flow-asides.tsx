"use client";

import { Clock } from "lucide-react";
import { Chip, DeskNote, DeskNoteHead } from "@/components/ui";
import { BILL_NOTE, DRAFT_NOTE } from "@/content/desk-notes";
import { useLang, useT } from "@/i18n/client";
import { formatRupees } from "@/lib/money";

/**
 * The desktop note beside a draft, in English: how to read it, with each line mark drawn as it
 * appears on the rows (in the shop's language), so a reader on a laptop can read the bill without
 * a guide.
 */
export function DraftAside() {
  const t = useT();
  const lang = useLang();
  const { marks: text } = DRAFT_NOTE;
  const marks = [
    {
      mark: (
        <span aria-hidden className="mt-1 block h-5 w-10 rounded-sm border border-marker-deep bg-marker" />
      ),
      text: text.unclear,
    },
    {
      // The same yellow row, with a caption under the line instead of the heard words.
      mark: (
        <span className="block rounded-sm border border-marker-deep bg-marker px-2 py-0.5 text-caption font-medium text-marker-ink">
          {t("draft.checkPricePerUnit", { price: formatRupees(8000), unit: t("units.kg") })}
        </span>
      ),
      text: text.rateCheck,
    },
    { mark: <Chip tone="changed">{t("draft.saidTag")}</Chip>, text: text.said },
    { mark: <Chip>{t("draft.notInList")}</Chip>, text: text.notInList },
    { mark: <Chip tone="changed">{t("draft.usually", { qty: "5" })}</Chip>, text: text.changed },
    { mark: <Chip>{t("draft.usualQty")}</Chip>, text: text.usualQty },
    { mark: <Chip tone="rate">{t("draft.rateMissing")}</Chip>, text: text.rateMissing },
    {
      mark: (
        <Chip tone="rate" icon={Clock}>
          {t("draft.oldRate")}
        </Chip>
      ),
      text: text.rateOld,
    },
  ];
  return (
    <DeskNote>
      <DeskNoteHead title={DRAFT_NOTE.title} />
      <p className="-mt-1 text-ink-soft">{DRAFT_NOTE.intro}</p>
      <ul className="flex flex-col gap-3">
        {marks.map(({ mark, text: meaning }) => (
          <li key={meaning} className="flex flex-col items-start gap-1">
            <div lang={lang}>{mark}</div>
            <span className="text-caption text-ink-soft">{meaning}</span>
          </li>
        ))}
      </ul>
      <p className="border-t border-rule pt-3 text-caption text-ink-mute">{DRAFT_NOTE.fix}</p>
    </DeskNote>
  );
}

/** The desktop note beside the bill, in English: this is exactly what the buyer receives. */
export function BillAside() {
  return (
    <DeskNote>
      <DeskNoteHead title={BILL_NOTE.title} />
      <p className="-mt-1 text-ink-soft">{BILL_NOTE.body}</p>
    </DeskNote>
  );
}
