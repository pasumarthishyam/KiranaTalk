import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./cx";

export interface EmptyStateProps {
  icon: LucideIcon;
  headline: ReactNode;
  /** One line saying what to do next. */
  body?: ReactNode;
  /** Usually one Button. */
  action?: ReactNode;
  className?: string;
}

/** What a list shows when it has nothing yet. Never a dead end: give it an action where one exists. */
export function EmptyState({ icon: Icon, headline, body, action, className }: EmptyStateProps) {
  return (
    <div className={cx("flex flex-col items-center px-6 py-10 text-center", className)}>
      <span
        aria-hidden
        className="mb-4 flex size-14 items-center justify-center rounded-full border border-rule bg-card text-ink-soft"
      >
        <Icon size={26} strokeWidth={1.9} />
      </span>
      <p className="text-title font-semibold text-balance text-ink">{headline}</p>
      {body ? <p className="mt-1.5 max-w-[34ch] text-body text-balance text-ink-mute">{body}</p> : null}
      {action ? <div className="mt-6 flex w-full max-w-80 flex-col items-stretch gap-2">{action}</div> : null}
    </div>
  );
}

export interface SkeletonProps {
  /** Size and shape via classes, e.g. "h-5 w-32" or "size-10 rounded-full". */
  className?: string;
}

/** A quiet placeholder block while content loads. Hidden from screen readers. */
export function Skeleton({ className }: SkeletonProps) {
  return <span aria-hidden className={cx("block animate-pulse rounded-md bg-paper-deep", className)} />;
}

export interface SkeletonRowsProps {
  /** Number of placeholder list rows. Default 3. */
  rows?: number;
  className?: string;
}

/** Placeholder ListRows inside a card: a title line, a shorter subtitle line and an amount. */
export function SkeletonRows({ rows = 3, className }: SkeletonRowsProps) {
  return (
    <div aria-hidden className={cx("divide-y divide-rule", className)}>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex min-h-16 items-center gap-3 px-4 py-3">
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className={cx("h-4", index % 2 === 0 ? "w-2/3" : "w-1/2")} />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-4 w-14" />
        </div>
      ))}
    </div>
  );
}
