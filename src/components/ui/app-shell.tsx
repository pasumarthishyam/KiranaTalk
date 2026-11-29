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
  /**
   * Desktop only: what the app is, shown to the left of the column from xl, and above the `aside`
   * between lg and xl, where the left side is too narrow to read. Hidden on phones.
   */
  intro?: ReactNode;
  /** `lang` of the screen content. */
  lang?: string;
  className?: string;
  /** Classes for the scrollable content area. Default padding is 16 px sides, 16 px top, 32 px bottom. */
  contentClassName?: string;
}

/**
 * The wall the app column hangs on at desktop width (`desk-wall` in globals.css). One name for every
 * screen and the About page.
 */
export const DESK_WALL = "chandan";

/**
 * The page frame. Phones: a full-width paper column with a sticky header, scrolling content and an
 * optional sticky action bar. Desktop (lg+): the same column, at most 480 px, hangs on a light wall
 * with a fine brass edge and a soft shadow. Paper cards sit beside it: the `intro` to its left and
 * the `aside` to its right (both on the right, stacked, between lg and xl).
 */
export function AppShell({
  header,
  children,
  bottomBar,
  aside,
  intro,
  lang,
  className,
  contentClassName,
}: AppShellProps) {
  return (
    <div
      lang={lang}
      data-desk={DESK_WALL}
      className={cx(
        // Below xl the column moves left so the notes keep a readable width; from xl it is centred.
        "min-h-dvh bg-paper text-ink lg:desk-wall lg:grid lg:grid-cols-[minmax(0,1fr)_480px_minmax(320px,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-10 lg:gap-y-6 lg:px-8 lg:py-8 xl:grid-cols-[minmax(0,1fr)_480px_minmax(0,1fr)] xl:grid-rows-none",
        className,
      )}
    >
      <div className="flex min-h-dvh w-full flex-col bg-paper lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:min-h-[calc(100dvh-4rem)] lg:rounded-card lg:border lg:border-gold/40 lg:shadow-column-desk xl:row-span-1">
        {header}
        <main className={cx("flex-1 px-4 pt-4 pb-8", contentClassName)}>{children}</main>
        {bottomBar}
      </div>
      {intro ? (
        <section className="hidden lg:col-start-3 lg:row-start-1 lg:block lg:max-w-[380px] lg:self-start xl:sticky xl:top-8 xl:col-start-1 xl:justify-self-end">
          {intro}
        </section>
      ) : null}
      {aside ? (
        <aside
          className={cx(
            "hidden lg:col-start-3 lg:block lg:max-w-[380px] lg:self-start xl:sticky xl:top-8 xl:row-start-1",
            intro ? "lg:row-start-2" : "lg:sticky lg:top-8 lg:row-start-1",
          )}
        >
          {aside}
        </aside>
      ) : null}
    </div>
  );
}

/**
 * The desktop note beside the column: a paper card, like a slip tucked beside the bill book. Its
 * copy is English, from `src/content/desk-notes.ts`.
 */
export function DeskNote({ children }: { children: ReactNode }) {
  return (
    <div
      lang="en"
      className="flex flex-col gap-4 rounded-card border border-rule bg-card px-6 py-5 text-body text-ink shadow-desk-note"
    >
      {children}
    </div>
  );
}

/** The head of a desk note, closed by the same double brass rule as a screen's header. */
export function DeskNoteHead({
  kicker,
  title,
  tagline,
}: {
  kicker?: string;
  title: string;
  tagline?: string;
}) {
  return (
    <div className="flex flex-col gap-1 border-b-[3px] border-double border-gold pb-4">
      {kicker ? (
        <p className="text-caption font-semibold tracking-[0.08em] text-stamp uppercase">{kicker}</p>
      ) : null}
      <p className={cx("font-bold text-ink", tagline ? "text-total" : "text-title")}>{title}</p>
      {tagline ? <p className="font-semibold text-pen">{tagline}</p> : null}
    </div>
  );
}
