"use client";

import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { cx } from "./cx";

interface FieldOwnProps {
  /** Shown above the input; always visible, never a placeholder-only label. */
  label: ReactNode;
  /** Help text under the input. Replaced by `error` when both are set. */
  hint?: ReactNode;
  /** Error text under the input; also marks the input invalid. */
  error?: ReactNode;
  /** Text inside the box before the value, e.g. "₹". */
  prefix?: ReactNode;
  /** Text inside the box after the value, e.g. "kg" or "/kg". */
  suffix?: ReactNode;
  /** Classes for the outer wrapper. */
  className?: string;
  /** Classes for the input itself. */
  inputClassName?: string;
}

export type TextFieldProps = FieldOwnProps &
  Omit<ComponentPropsWithRef<"input">, keyof FieldOwnProps | "size">;

function Field({
  label,
  hint,
  error,
  prefix,
  suffix,
  className,
  inputClassName,
  id,
  numeric,
  disabled,
  ...inputProps
}: TextFieldProps & { numeric: boolean }) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const noteId = `${inputId}-note`;
  const note = error ?? hint;

  return (
    <div className={cx("flex flex-col gap-2", className)}>
      <label htmlFor={inputId} className="text-body font-medium text-ink">
        {label}
      </label>
      <div
        className={cx(
          "flex min-h-13 items-center gap-2 rounded-control border bg-card px-4 transition-[border-color,box-shadow] duration-150",
          error
            ? "border-stamp focus-within:ring-2 focus-within:ring-stamp-wash"
            : "border-rule-strong focus-within:border-pen focus-within:ring-2 focus-within:ring-pen-ring",
          disabled && "border-rule bg-paper",
        )}
      >
        {prefix ? (
          <span
            aria-hidden
            className={cx("shrink-0 text-ink-mute", numeric ? "num text-title" : "text-item")}
          >
            {prefix}
          </span>
        ) : null}
        <input
          id={inputId}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={note ? noteId : undefined}
          className={cx(
            "min-w-0 flex-1 bg-transparent py-3 text-ink outline-none placeholder:text-ink-mute/70 focus-visible:outline-none disabled:cursor-not-allowed disabled:text-ink-mute",
            numeric ? "num text-title font-semibold" : "text-item",
            inputClassName,
          )}
          {...inputProps}
        />
        {suffix ? <span className="shrink-0 text-body text-ink-mute">{suffix}</span> : null}
      </div>
      {note ? (
        <p id={noteId} className={cx("text-caption", error ? "font-medium text-stamp" : "text-ink-mute")}>
          {note}
        </p>
      ) : null}
    </div>
  );
}

/** A large (52 px) text input with its label above. */
export function TextField(props: TextFieldProps) {
  return <Field {...props} numeric={false} />;
}

export interface NumberFieldProps extends Omit<TextFieldProps, "type" | "inputMode"> {
  /** "decimal" (default) for rates and quantities, "numeric" for whole numbers and phone numbers. */
  inputMode?: "decimal" | "numeric";
}

/**
 * A numeric input that opens the number keypad. The value stays a string the caller parses, so a
 * half-typed "12." is never lost. Digits use tabular Latin figures.
 */
export function NumberField({ inputMode = "decimal", ...props }: NumberFieldProps) {
  return (
    <Field
      type="text"
      inputMode={inputMode}
      autoComplete="off"
      enterKeyHint="done"
      pattern={inputMode === "numeric" ? "[0-9]*" : undefined}
      {...props}
      numeric
    />
  );
}
