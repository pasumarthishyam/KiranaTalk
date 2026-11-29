"use client";

import { DotField, Kolam, ProgressSteps, cx, type StepState } from "@/components/ui";
import { useT } from "@/i18n/client";

interface WorkingPanelProps {
  /** What was heard or typed; for a recording, a line naming the file. Null when not known yet. */
  heard: string | null;
  /** 0 Listening, 1 Finding items, 2 Pricing, 3 all done. */
  step: number;
}

/**
 * Replaces Home while an order becomes a draft, in Home's own layout so recording, working and the
 * draft read as one scene: on the night band the kolam draws itself among the resting lamp dots,
 * with the three steps ticking off in brass; what was heard floats in a card over the band's edge.
 */
export function WorkingPanel({ heard, step }: WorkingPanelProps) {
  const t = useT();
  const labels = [t("home.stepListening"), t("home.stepFinding"), t("home.stepPricing")];
  const stateOf = (index: number): StepState =>
    index < step ? "done" : index === step ? "active" : "pending";
  const current = labels[Math.min(step, labels.length - 1)] ?? "";

  return (
    <section aria-busy="true" aria-label={t("home.workingLabel")} className="flex flex-1 flex-col gap-6">
      <div
        data-surface="night"
        className={cx(
          "night-band relative -mx-4 -mt-4 flex flex-col items-center px-4 pt-8 text-center",
          heard ? "pb-[90px]" : "pb-10",
        )}
      >
        {/* The kolam's centre: 32 px of padding plus half of its 88 px. */}
        <DotField
          tone="night"
          mode="rest"
          centerY={76}
          clear={56}
          className="absolute inset-x-0 top-0 h-56 w-full"
        />
        {/* The kolam line drawing itself is the "being written" mark; the steps say how far it is. */}
        <Kolam size={88} className="relative" />
        <p className="relative mt-4 text-title font-semibold text-night-ink">{t("home.workingLabel")}</p>
        <ProgressSteps
          steps={labels.map((label, index) => ({ label, state: stateOf(index) }))}
          className="relative mt-5 w-full max-w-[280px] text-left"
        />
      </div>
      {heard ? (
        <div className="relative z-10 -mt-[94px] rounded-card border border-gold/30 bg-card px-4 py-3 shadow-over-night">
          <p className="text-caption font-semibold text-ink-mute">{t("home.workingHeard")}</p>
          <p className="mt-1 whitespace-pre-line break-words text-item text-ink">{heard}</p>
        </div>
      ) : null}
      <p className="sr-only" role="status" aria-live="polite">
        {current}
      </p>
    </section>
  );
}
