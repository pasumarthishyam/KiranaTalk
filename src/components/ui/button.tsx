import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import type { ComponentPropsWithRef, MouseEvent, MouseEventHandler, ReactNode } from "react";
import { cx } from "./cx";
import { Spinner } from "./spinner";

export type ButtonVariant = "primary" | "send" | "secondary" | "ghost" | "danger";
export type ButtonSize = "md" | "lg";

interface ButtonOwnProps {
  /** primary: pen blue. send: green, only for sharing a bill. secondary: white with a rule border. */
  variant?: ButtonVariant;
  /** md is 48 px tall, lg 56 px. Both grow for two-line native script. */
  size?: ButtonSize;
  /** Leading lucide icon. */
  icon?: LucideIcon;
  /**
   * Shows a spinner in place of the label without changing the button's size; blocks clicks.
   * The button stays focusable (aria-disabled, not `disabled`), so keyboard focus is not lost.
   */
  loading?: boolean;
  fullWidth?: boolean;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

type NativeButtonProps = Omit<ComponentPropsWithRef<"button">, keyof ButtonOwnProps>;
type NextLinkProps = Omit<ComponentPropsWithRef<typeof Link>, keyof ButtonOwnProps | "href">;

export type ButtonProps =
  | (ButtonOwnProps & NativeButtonProps & { href?: undefined })
  | (ButtonOwnProps & NextLinkProps & { href: string });

const BASE =
  "relative inline-flex select-none items-center justify-center gap-2 rounded-control border text-center font-semibold leading-snug transition-[background-color,border-color,color,scale] duration-150 ease-pen";

const SIZES: Record<ButtonSize, string> = {
  md: "min-h-12 px-5 py-2 text-body",
  lg: "min-h-14 px-6 py-2.5 text-item",
};

const ICON_SIZES: Record<ButtonSize, number> = { md: 20, lg: 22 };

/** Resting colours of each variant. */
const VARIANTS: Record<ButtonVariant, string> = {
  primary: "border-transparent bg-pen text-white",
  send: "border-transparent bg-send text-white",
  secondary: "border-rule-strong bg-card text-ink",
  ghost: "border-transparent bg-transparent text-pen on-night:text-brass-light",
  danger: "border-transparent bg-stamp text-white",
};

/** Hover and press feedback; left off while loading so a busy button does not react. */
const VARIANT_FEEDBACK: Record<ButtonVariant, string> = {
  primary: "hover:bg-pen-deep active:bg-pen-deep",
  send: "hover:bg-send-deep active:bg-send-deep",
  secondary: "hover:bg-paper active:bg-paper-deep",
  ghost:
    "hover:bg-pen-wash active:bg-pen-ring on-night:hover:bg-white/[0.08] on-night:active:bg-white/[0.12]",
  danger: "hover:bg-stamp-deep active:bg-stamp-deep",
};

/** Disabled still reads: muted ink on a quiet fill, never a faded ghost of the colour. */
const DISABLED: Record<ButtonVariant, string> = {
  primary: "border-rule bg-paper-deep text-ink-mute",
  send: "border-rule bg-paper-deep text-ink-mute",
  danger: "border-rule bg-paper-deep text-ink-mute",
  secondary: "border-rule bg-paper text-ink-mute",
  ghost: "border-transparent bg-transparent text-ink-mute on-night:text-night-mute",
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  fullWidth = false,
  disabled = false,
  loading = false,
  className,
}: Pick<ButtonOwnProps, "variant" | "size" | "fullWidth" | "disabled" | "loading" | "className">): string {
  return cx(
    BASE,
    SIZES[size],
    disabled ? cx(DISABLED[variant], "cursor-not-allowed") : VARIANTS[variant],
    !disabled && !loading && cx(VARIANT_FEEDBACK[variant], "cursor-pointer active:scale-[0.98]"),
    // Busy: the variant's colour stays (the spinner sits on it), slightly quietened, inert to hover.
    !disabled && loading && "cursor-progress opacity-80",
    fullWidth && "w-full",
    className,
  );
}

function ButtonContent({
  icon: Icon,
  size = "md",
  loading,
  children,
}: Pick<ButtonOwnProps, "icon" | "size" | "loading" | "children">) {
  const iconSize = ICON_SIZES[size];
  return (
    <>
      <span className={cx("inline-flex min-w-0 items-center justify-center gap-2", loading && "invisible")}>
        {Icon ? <Icon size={iconSize} strokeWidth={2.25} aria-hidden className="-ml-0.5 shrink-0" /> : null}
        <span className="min-w-0">{children}</span>
      </span>
      {loading ? (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner size={iconSize} />
        </span>
      ) : null}
    </>
  );
}

/**
 * Click handler for a button that may be loading. While loading, the click is swallowed
 * (`preventDefault`, so a submit button does not submit its form either) and `onClick` is not
 * called; otherwise `onClick` runs as usual.
 */
export function guardLoadingClick<E extends Pick<MouseEvent, "preventDefault">>(
  loading: boolean | undefined,
  onClick: ((event: E) => void) | undefined,
): (event: E) => void {
  return (event) => {
    if (loading) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };
}

/**
 * The app's button. Renders a `next/link` when given `href`. A disabled link renders as an
 * inert span so it cannot be followed.
 */
export function Button(props: ButtonProps) {
  if (props.href !== undefined) {
    const { variant, size, icon, loading, fullWidth, disabled, className, children, href, ...rest } = props;
    const classes = buttonClasses({ variant, size, fullWidth, disabled, loading, className });
    const content = (
      <ButtonContent icon={icon} size={size} loading={loading}>
        {children}
      </ButtonContent>
    );
    if (disabled || loading) {
      return (
        <span role="link" aria-disabled="true" aria-busy={loading || undefined} className={classes}>
          {content}
        </span>
      );
    }
    return (
      <Link href={href} className={classes} {...rest}>
        {content}
      </Link>
    );
  }

  const { variant, size, icon, loading, fullWidth, disabled, className, children, type, onClick, ...rest } =
    props;
  // Loading keeps the button focusable: no `disabled` attribute, only aria-disabled plus a guard.
  const busy = Boolean(loading) && !disabled;
  const handleClick: MouseEventHandler<HTMLButtonElement> = guardLoadingClick(busy, onClick);
  return (
    <button
      type={type ?? "button"}
      {...rest}
      disabled={disabled}
      aria-disabled={busy ? true : rest["aria-disabled"]}
      aria-busy={loading || undefined}
      onClick={handleClick}
      className={buttonClasses({ variant, size, fullWidth, disabled, loading, className })}
    >
      <ButtonContent icon={icon} size={size} loading={loading}>
        {children}
      </ButtonContent>
    </button>
  );
}

export type IconButtonVariant = "ghost" | "secondary" | "primary";

export interface IconButtonProps extends Omit<ComponentPropsWithRef<"button">, "children" | "aria-label"> {
  icon: LucideIcon;
  /** Required: an icon alone has no visible name. */
  "aria-label": string;
  variant?: IconButtonVariant;
  /** Icon size in px. Default 22. */
  iconSize?: number;
}

const ICON_VARIANTS: Record<IconButtonVariant, string> = {
  ghost:
    "border-transparent bg-transparent text-ink-soft hover:bg-paper-deep active:bg-rule on-night:text-night-ink on-night:hover:bg-white/[0.08] on-night:active:bg-white/[0.12]",
  secondary: "border-rule-strong bg-card text-ink hover:bg-paper active:bg-paper-deep",
  primary: "border-transparent bg-pen text-white hover:bg-pen-deep active:bg-pen-deep",
};

/** A 48 px square tap target holding one icon. */
export function IconButton({
  icon: Icon,
  variant = "ghost",
  iconSize = 22,
  className,
  disabled,
  type,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type ?? "button"}
      disabled={disabled}
      className={cx(
        "inline-flex size-12 shrink-0 select-none items-center justify-center rounded-control border transition-[background-color,color,scale] duration-150 ease-pen",
        disabled
          ? "cursor-not-allowed border-transparent bg-transparent text-ink-mute/60 on-night:text-night-mute/60"
          : cx(ICON_VARIANTS[variant], "cursor-pointer active:scale-[0.96]"),
        className,
      )}
      {...rest}
    >
      <Icon size={iconSize} strokeWidth={2.1} aria-hidden />
    </button>
  );
}
