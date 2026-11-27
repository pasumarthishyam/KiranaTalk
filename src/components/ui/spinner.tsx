import { cx } from "./cx";

export interface SpinnerProps {
  /** Diameter in px. Default 20. */
  size?: number;
  /** Announced to screen readers. Without it the spinner is decorative. */
  label?: string;
  className?: string;
}

/** A thin ring with a moving arc, drawn in `currentColor`. */
export function Spinner({ size = 20, label, className }: SpinnerProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={cx("shrink-0 animate-spin", className)}
      role={label ? "status" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeOpacity="0.22" strokeWidth="2.5" />
      <path
        d="M21.5 12a9.5 9.5 0 0 0-9.5-9.5"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
