import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./cx";
import { LinkPending } from "./link-pending";

export interface ListRowProps {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Right side: an amount (use `num`), a chip, a button. Interactive rows show a chevron when empty. */
  trailing?: ReactNode;
  /** Leading icon, shown in a quiet 40 px tile. */
  icon?: LucideIcon;
  /** Tints the icon tile: "pen" for voice actions, "plain" otherwise. */
  iconTone?: "plain" | "pen";
  onClick?: () => void;
  href?: string;
  /** Hide the chevron on interactive rows. */
  hideChevron?: boolean;
  disabled?: boolean;
  /** `lang` for the title and subtitle, so native script gets its taller line height. */
  lang?: string;
  className?: string;
}

/**
 * One row of a list, at least 64 px tall. Becomes a link with `href` or a button with `onClick`.
 * Put rows in a `Card` with `divide-y divide-rule` for ruled lines between them.
 */
export function ListRow({
  title,
  subtitle,
  trailing,
  icon: Icon,
  iconTone = "plain",
  onClick,
  href,
  hideChevron = false,
  disabled = false,
  lang,
  className,
}: ListRowProps) {
  const interactive = !disabled && (href !== undefined || onClick !== undefined);
  const classes = cx(
    "flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left",
    interactive &&
      "cursor-pointer transition-colors duration-150 hover:bg-paper active:bg-paper-deep focus-visible:outline-offset-[-2px]",
    disabled && "opacity-60",
    className,
  );

  const body = (
    <>
      {Icon ? (
        <span
          aria-hidden
          className={cx(
            "flex size-10 shrink-0 items-center justify-center rounded-control",
            iconTone === "pen" ? "bg-pen-wash text-pen" : "bg-paper-deep text-ink-soft",
          )}
        >
          <Icon size={20} strokeWidth={2} />
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5" lang={lang}>
        <span className="break-words text-item font-medium text-ink">{title}</span>
        {subtitle ? (
          <span className="break-words text-caption text-pretty text-ink-mute">{subtitle}</span>
        ) : null}
      </span>
      {trailing ? <span className="flex shrink-0 items-center gap-2 text-right">{trailing}</span> : null}
      {interactive && !trailing && !hideChevron ? (
        <ChevronRight size={20} strokeWidth={2} aria-hidden className="-mr-1 shrink-0 text-ink-mute" />
      ) : null}
    </>
  );

  if (interactive && href !== undefined) {
    return (
      <Link href={href} className={cx(classes, "relative")}>
        {/* While the next screen is on its way, a pen bar runs down the row's left edge. */}
        <LinkPending edge="left" />
        {body}
      </Link>
    );
  }
  if (interactive) {
    return (
      <button type="button" onClick={onClick} className={classes}>
        {body}
      </button>
    );
  }
  return (
    <div className={classes} aria-disabled={disabled || undefined}>
      {body}
    </div>
  );
}
