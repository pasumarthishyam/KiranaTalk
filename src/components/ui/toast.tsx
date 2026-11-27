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
  /** Milliseconds before it hides. Default 3200; errors 5000. */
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
  const timer = useRef<number | undefined>(undefined);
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
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(
        () => dismiss(id),
        options.durationMs ?? (tone === "error" ? 5000 : 3200),
      );
      return id;
    },
    [dismiss],
  );

  useEffect(() => {
    const timers = timer;
    return () => window.clearTimeout(timers.current);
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
