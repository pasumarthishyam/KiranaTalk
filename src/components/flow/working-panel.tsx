"use client";

import { Card, Kolam, ProgressSteps, SectionLabel, type StepState } from "@/components/ui";
import { useT } from "@/i18n/client";

interface WorkingPanelProps {
  /** What was heard or typed; for a recording, a line naming the file. Null when not known yet. */
  heard: string | null;
  /** 0 Listening, 1 Finding items, 2 Pricing, 3 all done. */
  step: number;
}

/** Replaces Home while an order becomes a draft: the words at the top, three steps ticking off. */
export function WorkingPanel({ heard, step }: WorkingPanelProps) {
  const t = useT();
  const labels = [t("home.stepListening"), t("home.stepFinding"), t("home.stepPricing")];
  const stateOf = (index: number): StepState =>
    index < step ? "done" : index === step ? "active" : "pending";
  const current = labels[Math.min(step, labels.length - 1)] ?? "";

  return (
    <section aria-busy="true" aria-label={t("home.workingLabel")} className="flex flex-1 flex-col gap-6 py-2">
      {heard ? (
        <div>
          <SectionLabel as="p">{t("home.workingHeard")}</SectionLabel>
          <Card padded>
            <p className="whitespace-pre-line break-words text-item text-ink">{heard}</p>
          </Card>
        </div>
      ) : null}
      <div className="px-1">
        {/* The kolam line drawing itself is the "being written" mark; the steps say how far it is. */}
        <div className="mb-4 flex items-center gap-4">
          <Kolam size={64} />
          <p className="text-title font-semibold text-ink">{t("home.workingLabel")}</p>
        </div>
        <ProgressSteps steps={labels.map((label, index) => ({ label, state: stateOf(index) }))} />
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {current}
      </p>
    </section>
  );
}
