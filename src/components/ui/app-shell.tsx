import type { ReactNode, Ref } from "react";
import { cx } from "./cx";

export interface HeaderProps {
  /** Screen title or shop name. */
  title: ReactNode;
  /** A small line under the title, e.g. the date or "Demo shop". */
  subtitle?: ReactNode;
  /** Left of the title, usually a back IconButton. */
  leading?: ReactNode;
  /** Right side: IconButtons, a language switch. */
  actions?: ReactNode;
  className?: string;
}

/**
 * The sticky top bar of a screen: opaque midnight, so content never shows through it, closed below
 * by a double brass rule like the head of a ledger page. It is a night surface: what sits in it
 * (back arrow, buttons, the language pill, the bill number) uses its `on-night` look.
 */
export function Header({ title, subtitle, leading, actions, className }: HeaderProps) {
  return (
    <header
      data-surface="night"
      className={cx(
        "sticky top-0 z-30 flex min-h-16 items-center gap-1 border-b-[3px] border-double border-gold bg-night py-2 pr-2 text-night-ink lg:rounded-t-[13px]",
        leading ? "pl-1" : "pl-4",
        className,
      )}
    >
      {leading ? <div className="flex shrink-0 items-center">{leading}</div> : null}
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        {/*
         * At most two balanced lines, then clipped. Not a one-line ellipsis: Chrome cut Telugu names
         * mid-letter with no ellipsis. The padding keeps vowel signs and conjuncts inside the clip.
         */}
        <h1 className="line-clamp-2 py-0.5 text-title font-semibold text-balance text-night-ink">{title}</h1>
        {subtitle ? <p className="break-words text-caption text-night-mute">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
    </header>
  );
}

export interface BottomBarProps {
  children: ReactNode;
  className?: string;
  /** The bar's element, e.g. to measure it so toasts sit just above it. */
  ref?: Ref<HTMLDivElement>;
}

/**
 * The sticky action bar at the bottom of a screen, within thumb reach: white with a top hairline
 * (DESIGN.md), opaque so rows never show through. Clears the phone's gesture bar. Stack several actions with a flex column in `children`.
 */
export function BottomBar({ children, className, ref }: BottomBarProps) {
  return (
    <div
      ref={ref}
      className={cx(
        "sticky bottom-0 z-30 border-t border-rule bg-card px-4 pt-3 pb-safe lg:rounded-b-[13px]",
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface AppShellProps {
  /** Usually a `<Header />`. */
  header?: ReactNode;
  children: ReactNode;
  /** Usually a `<BottomBar />`. */
  bottomBar?: ReactNode;
  /** Desktop only: a short note shown to the right of the app column. Hidden on phones. */
  aside?: ReactNode;
  /** `lang` of the screen content. */
  lang?: string;
  className?: string;
  /** Classes for the scrollable content area. Default padding is 16 px sides, 16 px top, 32 px bottom. */
  contentClassName?: string;
}

/**
 * The page frame. Phones: a full-width paper column with a sticky header, scrolling content and an
 * optional sticky action bar. Desktop (lg+): the same column, at most 480 px, floats on a night sky
 * with a fine brass edge and a lamp-warm shadow, and the `aside` note to its right reads ivory on
 * the night.
 */
export function AppShell({
  header,
  children,
  bottomBar,
  aside,
  lang,
  className,
  contentClassName,
}: AppShellProps) {
  return (
    <div
      lang={lang}
      className={cx(
        "min-h-dvh bg-paper text-ink lg:grid lg:grid-cols-[minmax(0,1fr)_480px_minmax(0,1fr)] lg:gap-10 lg:night-sky lg:px-8 lg:py-8",
        className,
      )}
    >
      <div className="flex min-h-dvh w-full flex-col bg-paper lg:col-start-2 lg:min-h-[calc(100dvh-4rem)] lg:rounded-card lg:border lg:border-gold/40 lg:shadow-column-night">
        {header}
        <main className={cx("flex-1 px-4 pt-4 pb-8", contentClassName)}>{children}</main>
        {bottomBar}
      </div>
      {aside ? (
        <aside
          data-surface="night"
          className="hidden lg:col-start-3 lg:block lg:max-w-[300px] lg:self-start lg:pt-4 lg:sticky lg:top-8"
        >
          <div className="border-l-2 border-gold/55 pl-4 text-body text-night-mute">{aside}</div>
        </aside>
      ) : null}
    </div>
  );
}
