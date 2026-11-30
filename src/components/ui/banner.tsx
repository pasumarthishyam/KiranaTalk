import Link from "next/link";
import {
  ArrowUpRight,
  CircleExclamationPoint,
  Info,
  TriangleExclamationPoint,
  X,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./cx";

export type BannerTone = "info" | "warning" | "error";

export interface BannerAction {
  label: string;
  onClick?: () => void;
  href?: string;
  /** With `href`: a link that leaves the app. It opens in a new tab, so the screen stays open. */
  external?: boolean;
}

export interface BannerProps {
  tone?: BannerTone;
  /** One line, two at most. */
  children: ReactNode;
  action?: BannerAction;
  /** Replaces the tone's icon. */
  icon?: LucideIcon;
  /**
   * Shows a cross at the top right that calls this. For a notice about something that just
   * happened ("nothing understood"), which must not stay on screen until the next action.
   */
  onClose?: () => void;
  /** Accessible name of the cross, e.g. "Close". Needed with `onClose`. */
  closeLabel?: string;
  className?: string;
}

const TONES: Record<BannerTone, { box: string; icon: string; action: string; Icon: LucideIcon }> = {
  info: {
    box: "border-pen-ring bg-pen-wash text-ink",
    icon: "text-pen",
    action: "text-pen hover:bg-pen-ring active:bg-pen-ring",
    Icon: Info,
  },
  warning: {
    box: "border-marker-deep bg-marker text-marker-ink",
    icon: "text-marker-ink",
    action: "text-marker-ink hover:bg-marker-deep/40 active:bg-marker-deep/60",
    Icon: TriangleExclamationPoint,
  },
  error: {
    box: "border-stamp/30 bg-stamp-wash text-stamp-deep",
    icon: "text-stamp",
    action: "text-stamp-deep hover:bg-stamp/10 active:bg-stamp/15",
    Icon: CircleExclamationPoint,
  },
};

/**
 * A quiet notice: icon, a line of text and an optional action. The action sits under the text,
 * lined up with it: beside it, the text was squeezed into a narrow column of three or four lines.
 * Errors are announced at once. With `onClose` it has a cross at the top right.
 */
export function Banner({
  tone = "info",
  children,
  action,
  icon,
  onClose,
  closeLabel,
  className,
}: BannerProps) {
  const style = TONES[tone];
  const Icon = icon ?? style.Icon;
  const actionClasses = cx(
    "inline-flex min-h-12 cursor-pointer items-center rounded-control px-3 text-body font-semibold transition-colors duration-150",
    style.action,
  );

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx("flex gap-3 rounded-control border px-4 py-3", action && "pb-1", style.box, className)}
    >
      <Icon size={20} strokeWidth={2.1} aria-hidden className={cx("mt-0.5 shrink-0", style.icon)} />
      <div className="min-w-0 flex-1">
        {/* text-pretty: no lone word on the last line ("…की अनुमति / दें"). */}
        <div className="text-body text-pretty">{children}</div>
        {action ? (
          <div className="-ml-3">
            {action.href !== undefined && action.external ? (
              <a href={action.href} target="_blank" rel="noopener noreferrer" className={actionClasses}>
                {action.label}
                <ArrowUpRight size={18} strokeWidth={2.2} aria-hidden className="ml-1 shrink-0" />
              </a>
            ) : action.href !== undefined ? (
              <Link href={action.href} className={actionClasses}>
                {action.label}
              </Link>
            ) : (
              <button type="button" onClick={action.onClick} className={actionClasses}>
                {action.label}
              </button>
            )}
          </div>
        ) : null}
      </div>
      {onClose ? (
        // A 48 px target pulled into the banner's padding, so the cross sits in the corner.
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className={cx(
            "-mt-2.5 -mr-3 inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-control transition-colors duration-150",
            style.action,
          )}
        >
          <X size={20} strokeWidth={2.25} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
