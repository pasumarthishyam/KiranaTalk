"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "./cx";

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  /** `lang` of the label, e.g. "te" for తెలుగు, so it gets its own font metrics and line height. */
  lang?: string;
}

export interface SegmentedProps<T extends string> {
  /** Two to four options. */
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Names the group for screen readers. */
  "aria-label": string;
  /** Stretch to the container width (default) or size to content. */
  fullWidth?: boolean;
  disabled?: boolean;
  className?: string;
}

/**
 * A choice of 2 to 4 options, e.g. the language switch or "Only this buyer / Everyone".
 * A radio group: arrow keys move the choice, Tab leaves the group.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  "aria-label": ariaLabel,
  fullWidth = true,
  disabled = false,
  className,
}: SegmentedProps<T>) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    let next: number;
    if (event.key in keys) next = (selectedIndex + (keys[event.key] ?? 0) + options.length) % options.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = options.length - 1;
    else return;
    event.preventDefault();
    const option = options[next];
    if (!option) return;
    onChange(option.value);
    buttons.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      onKeyDown={disabled ? undefined : onKeyDown}
      className={cx(
        "grid-flow-col auto-cols-auto gap-0.5 rounded-control border border-rule bg-paper-deep p-0.5",
        fullWidth ? "grid w-full" : "inline-grid",
        className,
      )}
    >
      {options.map((option, index) => {
        const selected = index === selectedIndex;
        return (
          <button
            key={option.value}
            ref={(node) => {
              buttons.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            disabled={disabled}
            lang={option.lang}
            onClick={() => onChange(option.value)}
            className={cx(
              "min-h-12 rounded-[10px] border px-3 py-1.5 text-center text-body whitespace-nowrap transition-[background-color,border-color,color,box-shadow] duration-150",
              selected
                ? "border-rule bg-card font-semibold text-ink shadow-card"
                : "border-transparent font-medium text-ink-soft hover:text-ink active:bg-rule/60",
              disabled ? "cursor-not-allowed text-ink-mute" : "cursor-pointer",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
