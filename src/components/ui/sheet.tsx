"use client";

import { X } from "lucide-react";
import { useRef, type ReactNode, type RefObject } from "react";
import { Drawer } from "vaul";
import { IconButton } from "./button";
import { cx } from "./cx";

export interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** A line under the title. Also used as the dialog's accessible description. */
  description?: ReactNode;
  children: ReactNode;
  /** Sticky footer, e.g. the sheet's primary Button. Sits above the gesture bar. */
  actions?: ReactNode;
  /** Shows a close button in the title row with this accessible name. */
  closeLabel?: string;
  /** When false, dragging, the backdrop and Esc do not close it. */
  dismissible?: boolean;
  /** `lang` for the sheet's content. */
  lang?: string;
  /**
   * A field to focus on opening, for a sheet opened to type one thing (a missing rate). Without
   * it the sheet itself takes focus, so the phone keyboard stays closed.
   */
  initialFocus?: RefObject<HTMLElement | null>;
  className?: string;
}

/**
 * A bottom sheet for edits (built on vaul). Drag handle, title, a body that scrolls on its own and
 * a sticky action area. On wide screens it is centred and at most 480 px wide, matching the app column.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  actions,
  closeLabel,
  dismissible = true,
  lang,
  initialFocus,
  className,
}: SheetProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} dismissible={dismissible}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-50 bg-ink/40" />
        <Drawer.Content
          lang={lang}
          // Without a description, opt out explicitly so Radix does not point at a missing element.
          {...(description ? {} : { "aria-describedby": undefined })}
          // vaul leaves focus on the opener, outside the dialog, so Tab escapes the trap. Move it to the
          // sheet itself (not the first input, which would pop the phone keyboard open).
          ref={contentRef}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            const opener = document.activeElement;
            returnFocusRef.current =
              opener instanceof HTMLElement && opener !== document.body ? opener : null;
            const field = initialFocus?.current;
            if (field) field.focus();
            else contentRef.current?.focus({ preventScroll: true });
          }}
          // Radix returns focus to a Dialog.Trigger, and our sheets are opened without one: hand focus
          // back to whatever opened the sheet, if it is still on the page.
          onCloseAutoFocus={(event) => {
            const opener = returnFocusRef.current;
            returnFocusRef.current = null;
            if (opener?.isConnected) {
              event.preventDefault();
              opener.focus({ preventScroll: true });
            }
          }}
          className={cx(
            "fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full max-w-[480px] flex-col rounded-t-sheet border border-b-0 border-rule bg-card shadow-float outline-none",
            className,
          )}
        >
          <div aria-hidden className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-rule-strong" />
          <div className="flex shrink-0 items-start gap-2 px-5 pb-3 pt-3">
            <div className="min-w-0 flex-1 pt-1">
              <Drawer.Title className="text-title font-semibold text-balance text-ink">{title}</Drawer.Title>
              {description ? (
                <Drawer.Description className="mt-1 text-body text-ink-mute">
                  {description}
                </Drawer.Description>
              ) : null}
            </div>
            {closeLabel ? (
              <Drawer.Close asChild>
                <IconButton icon={X} aria-label={closeLabel} className="-mr-2 -mt-1" />
              </Drawer.Close>
            ) : null}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
          {actions ? (
            <div className="shrink-0 border-t border-rule bg-card px-5 pt-3 pb-safe">
              <div className="flex flex-col gap-2">{actions}</div>
            </div>
          ) : (
            <div aria-hidden className="shrink-0 pb-safe" />
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
