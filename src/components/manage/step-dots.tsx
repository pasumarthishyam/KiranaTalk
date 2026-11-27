"use client";

import { cx } from "@/components/ui";
import { useT } from "@/i18n/client";

/** Progress through the setup steps: done dots in ink blue, the current one drawn longer. */
export function StepDots({ step, total }: { step: number; total: number }) {
  const t = useT();
  return (
    <div className="flex flex-col items-center gap-2">
      <div aria-hidden className="flex items-center gap-2">
        {Array.from({ length: total }, (_, index) => (
          <span
            key={index}
            className={cx(
              "h-2 rounded-full transition-[width,background-color] duration-200 ease-pen",
              index === step ? "w-6 bg-pen" : "w-2",
              index < step && "bg-pen",
              index > step && "bg-rule-strong",
            )}
          />
        ))}
      </div>
      <p className="num text-caption text-ink-mute" aria-live="polite">
        {t("onboarding.stepOf", { step: step + 1, total })}
      </p>
    </div>
  );
}
