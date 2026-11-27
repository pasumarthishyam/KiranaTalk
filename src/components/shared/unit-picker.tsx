"use client";

import { cx } from "@/components/ui";
import { UNITS, type Unit } from "@/engine/types";
import { useT } from "@/i18n/client";

interface UnitPickerProps {
  value: Unit;
  onChange: (unit: Unit) => void;
  /** Names the group; shown above it unless `showLabel` is false. */
  label: string;
  showLabel?: boolean;
}

/** All seven units as a wrapping row of toggle buttons (the Segmented control holds four at most). */
export function UnitPicker({ value, onChange, label, showLabel = true }: UnitPickerProps) {
  const t = useT();
  return (
    <div className="flex flex-col gap-2">
      {showLabel ? <span className="text-body font-medium text-ink">{label}</span> : null}
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {UNITS.map((unit) => {
          const selected = unit === value;
          return (
            <button
              key={unit}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(unit)}
              className={cx(
                "min-h-12 min-w-16 cursor-pointer rounded-control border px-4 text-body transition-[background-color,border-color,color] duration-150",
                selected
                  ? "border-pen bg-pen-wash font-semibold text-pen"
                  : "border-rule-strong bg-card font-medium text-ink-soft hover:bg-paper active:bg-paper-deep",
              )}
            >
              {t(`units.${unit}`)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
