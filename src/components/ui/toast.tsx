"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { CircleCheck, CircleExclamationPoint, Info, type LucideIcon } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cx } from "./cx";

export type ToastTone = "neutral" | "success" | "error";

export interface ToastOptions {
  tone?: ToastTone;
  /**
   * Milliseconds before it hides. Default 3200; errors 5000. A toast with an action stays at
   * least 6000, and its timer pauses while the action is focused or hovered.
   */
  durationMs?: number;
  /** One short action, e.g. "Undo". */
  action?: { label: string; onClick: () => void };
}

interface ToastItem extends Required<Pick<ToastOptions, "tone">> {
  id: number;
  message: ReactNode;
  action?: ToastOptions["action"];
}

export interface ToastApi {
  /** Shows a toast and returns its id. A new toast replaces the one on screen. */
  show: (message: ReactNode, options?: ToastOptions) => number;
  dismiss: (id?: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

/** Shortest life of a toast that carries an action: long enough to read it and reach the button. */
export const TOAST_ACTION_MIN_MS = 6000;

/** How long a toast stays on screen before hiding by itself. */
export function toastDurationMs(options: Pick<ToastOptions, "tone" | "durationMs" | "action"> = {}): number {
  const base = options.durationMs ?? (options.tone === "error" ? 5000 : 3200);
  return options.action ? Math.max(base, TOAST_ACTION_MIN_MS) : base;
}

/**
 * The `bottomOffset` that sets a toast `gap` px above a bottom bar of the measured height. The
 * toast adds the safe-area inset itself, so when the bar's bottom padding is that inset (larger
 * than the bar's base padding, `pb-safe`'s 1rem, which is `basePadding` px at the page's root
 * font size) it is left out rather than counted twice.
 */
export function toastOffsetAbove(
  barHeight: number,
  barPaddingBottom: number,
  gap = 8,
  basePadding = 16,
): number {
  const inset = barPaddingBottom > basePadding + 0.5 ? barPaddingBottom : 0;
  return Math.round(barHeight - inset + gap);
}

/** The clock a pausable timer runs on; the browser's in the app, a fake one in tests. */
export interface TimerHost {
  setTimeout: (callback: () => void, ms: number) => number;
  clearTimeout: (id: number) => void;
  now: () => number;
}

export interface PausableTimer {
  /** Pauses while any hold is active ("focus", "hover", ...). Holding twice under one key is one hold. */
  hold: (key: string) => void;
  /** Ends one hold; when none are left the timer resumes with the time that was left. */
  release: (key: string) => void;
  /** Stops for good; `onDone` will not run. */
  cancel: () => void;
  /** Milliseconds left before `onDone` runs. */
  remainingMs: () => number;
}

/** A one-shot timer that starts at once and can be paused and resumed with its remaining time. */
export function createPausableTimer(onDone: () => void, durationMs: number, host: TimerHost): PausableTimer {
  const holds = new Set<string>();
  let remaining = Math.max(0, durationMs);
  let startedAt = host.now();
  let id: number | null = null;
  let finished = false;

  const run = () => {
    startedAt = host.now();
    id = host.setTimeout(() => {
      id = null;
      finished = true;
      remaining = 0;
      onDone();
    }, remaining);
  };
  const stop = () => {
    if (id === null) return;
    host.clearTimeout(id);
    id = null;
    remaining = Math.max(0, remaining - (host.now() - startedAt));
  };

  run();
  return {
    hold(key) {
      if (finished) return;
      holds.add(key);
      stop();
    },
    release(key) {
      if (finished || !holds.delete(key) || holds.size > 0 || id !== null) return;
      run();
    },
    cancel() {
      finished = true;
      holds.clear();
      if (id !== null) host.clearTimeout(id);
      id = null;
    },
    remainingMs() {
      if (finished) return 0;
      return id === null ? remaining : Math.max(0, remaining - (host.now() - startedAt));
    },
  };
}

const BROWSER_TIMERS: TimerHost = {
  setTimeout: (callback, ms) => window.setTimeout(callback, ms),
  clearTimeout: (id) => window.clearTimeout(id),
  now: () => Date.now(),
};

const ICONS: Record<ToastTone, { Icon: LucideIcon; className: string }> = {
  neutral: { Icon: Info, className: "text-pen-ring" },
  success: { Icon: CircleCheck, className: "text-send-wash" },
  error: { Icon: CircleExclamationPoint, className: "text-stamp-wash" },
};

export interface ToastProviderProps {
  children: ReactNode;
  /** Distance from the bottom edge in px, to clear the bottom action bar. Default 104. */
  bottomOffset?: number;
}

/**
 * Hosts toasts for everything inside it. Toasts sit at the bottom of the app column, above the
 * action bar, hide by themselves and are announced politely to screen readers.
 */
export function ToastProvider({ children, bottomOffset = 104 }: ToastProviderProps) {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const timer = useRef<PausableTimer | null>(null);
  const nextId = useRef(1);
  const reduceMotion = useReducedMotion();

  const dismiss = useCallback((id?: number) => {
    setToast((current) => (current && (id === undefined || current.id === id) ? null : current));
  }, []);

  const show = useCallback(
    (message: ReactNode, options: ToastOptions = {}) => {
      const id = nextId.current;
      nextId.current += 1;
      const tone = options.tone ?? "neutral";
      setToast({ id, message, tone, action: options.action });
      timer.current?.cancel();
      timer.current = createPausableTimer(
        () => dismiss(id),
        toastDurationMs({ ...options, tone }),
        BROWSER_TIMERS,
      );
      return id;
    },
    [dismiss],
  );

  useEffect(() => {
    const timers = timer;
    return () => timers.current?.cancel();
  }, []);

  const api = useMemo<ToastApi>(() => ({ show, dismiss }), [show, dismiss]);
  const icon = toast ? ICONS[toast.tone] : null;

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 z-60 mx-auto w-full max-w-[480px] px-4"
        style={{ bottom: `calc(${bottomOffset}px + env(safe-area-inset-bottom))` }}
      >
        <div role="status" aria-live="polite" aria-atomic="true">
          <AnimatePresence initial={false} mode="popLayout">
            {toast && icon ? (
              <motion.div
                key={toast.id}
                initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
                transition={{ duration: 0.22, ease: [0.22, 0.8, 0.26, 1] }}
                className={cx(
                  "pointer-events-auto flex min-h-12 items-center gap-3 rounded-control bg-ink py-2 pl-4 text-white shadow-float",
                  toast.action ? "pr-2" : "pr-4",
                )}
              >
                <icon.Icon
                  size={20}
                  strokeWidth={2.1}
                  aria-hidden
                  className={cx("shrink-0", icon.className)}
                />
                <div className="min-w-0 flex-1 py-1 text-body">{toast.message}</div>
                {toast.action ? (
                  <button
                    type="button"
                    onClick={() => {
                      toast.action?.onClick();
                      dismiss(toast.id);
                    }}
                    // Reading or reaching for the action pauses the countdown; leaving resumes it.
                    onFocus={() => timer.current?.hold("focus")}
                    onBlur={() => timer.current?.release("focus")}
                    onMouseEnter={() => timer.current?.hold("hover")}
                    onMouseLeave={() => timer.current?.release("hover")}
                    className="inline-flex min-h-12 shrink-0 cursor-pointer items-center rounded-control px-3 text-body font-semibold text-pen-ring transition-colors hover:bg-white/10 active:bg-white/15 focus-visible:outline-white"
                  >
                    {toast.action.label}
                  </button>
                ) : null}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>
    </ToastContext.Provider>
  );
}

/** `const toast = useToast(); toast.show(t("rates.saved"), { tone: "success" })`. Needs a ToastProvider. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside <ToastProvider>.");
  return api;
}
