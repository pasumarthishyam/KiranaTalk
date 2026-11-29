import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./cx";
import { Spinner } from "./spinner";

export type StepState = "done" | "active" | "pending";

export interface ProgressStep {
  label: ReactNode;
  state: StepState;
  /** A short note beside a step, e.g. "12 items". */
  detail?: ReactNode;
}

export interface ProgressStepsProps {
  /** Two to four steps, top to bottom. */
  steps: readonly ProgressStep[];
  /** Names the list for screen readers, e.g. "Writing the bill". */
  "aria-label"?: string;
  className?: string;
}

function Marker({ state }: { state: StepState }) {
  if (state === "done") {
    return (
      <span className="flex size-7 items-center justify-center rounded-full bg-pen text-white on-night:bg-brass-light on-night:text-night">
        <Check size={16} strokeWidth={3} aria-hidden />
      </span>
    );
  }
  if (state === "active") {
    return (
      <span className="flex size-7 items-center justify-center rounded-full bg-pen-wash text-pen ring-1 ring-pen-ring on-night:bg-white/[0.08] on-night:text-diya-glow on-night:ring-diya-glow/45">
        <Spinner size={18} />
      </span>
    );
  }
  return (
    <span className="flex size-7 items-center justify-center">
      <span className="size-3 rounded-full border-2 border-rule-strong bg-card on-night:border-white/25 on-night:bg-transparent" />
    </span>
  );
}

/** Steps shown while an order is processed (Listening, Finding items, Pricing). */
export function ProgressSteps({ steps, "aria-label": ariaLabel, className }: ProgressStepsProps) {
  return (
    <ol aria-label={ariaLabel} className={cx("flex flex-col", className)}>
      {steps.map((step, index) => {
        const last = index === steps.length - 1;
        return (
          <li
            key={index}
            aria-current={step.state === "active" ? "step" : undefined}
            className="relative flex min-h-12 items-start gap-3 pb-3 last:pb-0"
          >
            {!last ? (
              <span
                aria-hidden
                className={cx(
                  "absolute top-8 bottom-1 left-3.5 w-px -translate-x-1/2",
                  step.state === "done"
                    ? "bg-pen on-night:bg-brass-light/70"
                    : "bg-rule-strong on-night:bg-white/20",
                )}
              />
            ) : null}
            <span className="relative shrink-0">
              <Marker state={step.state} />
            </span>
            <span className="flex min-w-0 flex-1 items-baseline justify-between gap-3 pt-0.5">
              <span
                className={cx(
                  "text-item transition-colors duration-200",
                  step.state === "active" && "font-semibold text-ink on-night:text-night-ink",
                  step.state === "done" && "text-ink-soft on-night:text-night-ink/80",
                  step.state === "pending" && "text-ink-mute on-night:text-night-mute",
                )}
              >
                {step.label}
              </span>
              {step.detail ? (
                <span className="num shrink-0 text-caption text-ink-mute on-night:text-night-mute">
                  {step.detail}
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
