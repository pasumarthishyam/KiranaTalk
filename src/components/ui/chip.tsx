import { Check, CheckCheck, Package, PenLine, type LucideIcon } from "lucide-react";
import type { ComponentPropsWithRef, ReactNode } from "react";
import type { OrderStatus } from "@/db/schema";
import { cx } from "./cx";

/**
 * neutral: plain. changed: blue wash ("usually 2"). unclear and draft: highlighter.
 * rate: red outline (missing or old rate). sent: green wash.
 */
export type ChipTone = "neutral" | "changed" | "unclear" | "rate" | "sent" | "draft";

export interface ChipProps extends Omit<ComponentPropsWithRef<"span">, "children"> {
  tone?: ChipTone;
  icon?: LucideIcon;
  children: ReactNode;
}

const TONES: Record<ChipTone, string> = {
  neutral: "border-rule bg-paper-deep text-ink-soft",
  changed: "border-pen-ring bg-pen-wash text-pen",
  unclear: "border-marker-deep bg-marker text-marker-ink",
  rate: "border-stamp bg-card text-stamp",
  sent: "border-send/30 bg-send-wash text-send-ink",
  draft: "border-marker-deep bg-marker text-marker-ink",
};

/** A small label mark. Never colour alone: it always carries text, and optionally an icon. */
export function Chip({ tone = "neutral", icon: Icon, className, children, ...rest }: ChipProps) {
  return (
    <span
      className={cx(
        "inline-flex min-h-7 max-w-full items-center gap-1 rounded-md border px-2 py-0.5 text-caption font-semibold",
        TONES[tone],
        className,
      )}
      {...rest}
    >
      {Icon ? <Icon size={14} strokeWidth={2.5} aria-hidden className="-ml-0.5 shrink-0" /> : null}
      <span className="min-w-0">{children}</span>
    </span>
  );
}

const STATUS_TONES: Record<OrderStatus, { tone: ChipTone; icon: LucideIcon }> = {
  draft: { tone: "draft", icon: PenLine },
  sent: { tone: "sent", icon: Check },
  confirmed: { tone: "changed", icon: CheckCheck },
  packed: { tone: "neutral", icon: Package },
};

export interface StatusChipProps extends Omit<ChipProps, "tone" | "icon" | "children"> {
  status: OrderStatus;
  /** The translated status word, e.g. t("status.sent"). */
  label: string;
}

/** An order's status as a chip: draft (highlighter), sent (green), confirmed (blue), packed (plain). */
export function StatusChip({ status, label, ...rest }: StatusChipProps) {
  const { tone, icon } = STATUS_TONES[status];
  return (
    <Chip tone={tone} icon={icon} {...rest}>
      {label}
    </Chip>
  );
}
