"use client";

import { Minus, Plus } from "lucide-react";
import { formatQty } from "@/lib/money";
import { cx } from "./cx";

/** Step in thousandths: ¼ (250), ½ (500), 1 (1000), or 50 (50 000) for quantities in grams. */
export type QtyStep = 250 | 500 | 1000 | 50_000;

export interface QtyStepperProps {
  /** Quantity in thousandths (1.5 kg = 1500), as everywhere in the app. */
  valueMilli: number;
  onChange: (valueMilli: number) => void;
  step?: QtyStep;
  /** Lowest value in thousandths. Defaults to one step. */
  minMilli?: number;
  maxMilli?: number;
  /** Unit word shown under the number, e.g. "kg". */
  unit?: string;
  /** Accessible names for the two buttons and the group. */
  labels: { decrease: string; increase: string; group: string };
  disabled?: boolean;
  className?: string;
}

/** Next value up or down that sits on the step grid, so 1.2 with step ½ goes to 1.5 or 1. */
function stepValue(value: number, step: number, direction: 1 | -1): number {
  if (direction === 1) return Math.floor(value / step) * step + step;
  return Math.ceil(value / step) * step - step;
}

/** Minus, the value, plus. 48 px buttons; the value shows fractions as ¼ ½ ¾. */
export function QtyStepper({
  valueMilli,
  onChange,
  step = 1000,
  minMilli,
  maxMilli,
  unit,
  labels,
  disabled = false,
  className,
}: QtyStepperProps) {
  const min = minMilli ?? step;
  const canDecrease = !disabled && valueMilli > min;
  const canIncrease = !disabled && (maxMilli === undefined || valueMilli < maxMilli);

  const change = (direction: 1 | -1) => {
    let next = stepValue(valueMilli, step, direction);
    next = Math.max(min, next);
    if (maxMilli !== undefined) next = Math.min(maxMilli, next);
    if (next !== valueMilli) onChange(next);
  };

  const buttonClasses = (enabled: boolean) =>
    cx(
      "flex size-12 shrink-0 items-center justify-center transition-[background-color,color] duration-150",
      enabled
        ? "cursor-pointer text-pen hover:bg-pen-wash active:bg-pen-ring"
        : "cursor-not-allowed text-ink-mute/50",
    );

  return (
    <div
      role="group"
      aria-label={labels.group}
      className={cx(
        "inline-flex items-stretch overflow-hidden rounded-control border bg-card",
        disabled ? "border-rule" : "border-rule-strong",
        className,
      )}
    >
      <button
        type="button"
        aria-label={labels.decrease}
        disabled={!canDecrease}
        onClick={() => change(-1)}
        className={cx(buttonClasses(canDecrease), "focus-visible:outline-offset-[-2px]")}
      >
        <Minus size={22} strokeWidth={2.25} aria-hidden />
      </button>
      <output
        aria-live="polite"
        className={cx(
          "flex min-w-18 flex-col items-center justify-center border-x border-rule px-2 leading-tight",
          disabled ? "text-ink-mute" : "text-ink",
        )}
      >
        <span className="num text-title font-semibold">{formatQty(valueMilli)}</span>
        {unit ? <span className="text-caption text-ink-mute">{unit}</span> : null}
      </output>
      <button
        type="button"
        aria-label={labels.increase}
        disabled={!canIncrease}
        onClick={() => change(1)}
        className={cx(buttonClasses(canIncrease), "focus-visible:outline-offset-[-2px]")}
      >
        <Plus size={22} strokeWidth={2.25} aria-hidden />
      </button>
    </div>
  );
}
