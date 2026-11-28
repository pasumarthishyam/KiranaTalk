import type { ComponentPropsWithRef, ReactNode } from "react";
import { cx } from "./cx";

export interface CardProps extends ComponentPropsWithRef<"div"> {
  /** Adds 16 px padding. Leave off for cards that hold ListRows edge to edge. */
  padded?: boolean;
}

/** A white sheet with a fine rule border, like a page of the bill book. */
export function Card({ padded = false, className, ...rest }: CardProps) {
  return (
    <div
      className={cx(
        "overflow-hidden rounded-card border border-rule bg-card shadow-card",
        padded && "p-4",
        className,
      )}
      {...rest}
    />
  );
}

export interface RuleProps extends Omit<ComponentPropsWithRef<"hr">, "children"> {
  /** default: hairline. strong: a darker hairline. dashed: a tear-off line, for totals. */
  tone?: "default" | "strong" | "dashed";
  /** Indents 16 px on both sides, to sit inside a card. */
  inset?: boolean;
}

/** A 1 px divider. */
export function Rule({ tone = "default", inset = false, className, ...rest }: RuleProps) {
  return (
    <hr
      className={cx(
        "border-0 border-t",
        tone === "default" && "border-rule",
        tone === "strong" && "border-rule-strong",
        tone === "dashed" && "border-dashed border-rule-strong",
        inset && "mx-4",
        className,
      )}
      {...rest}
    />
  );
}

export interface SectionLabelProps {
  children: ReactNode;
  /** Right-aligned slot, e.g. a "See all" link. */
  trailing?: ReactNode;
  /** Heading level. Default h2. */
  as?: "h2" | "h3" | "p";
  className?: string;
}

/** A quiet label above a group of cards or rows. No letter spacing, so native script stays intact. */
export function SectionLabel({ children, trailing, as: Tag = "h2", className }: SectionLabelProps) {
  return (
    <div className={cx("flex items-baseline justify-between gap-3 px-1 pt-1.5 pb-2", className)}>
      <Tag className="flex items-center gap-2 text-caption font-semibold text-ink-mute">
        {/* A small gold diamond, the unit of an ikat border, marks the start of each section. */}
        <span aria-hidden className="size-1.5 shrink-0 rotate-45 bg-gold" />
        {children}
      </Tag>
      {trailing ? <div className="-my-2 shrink-0">{trailing}</div> : null}
    </div>
  );
}
