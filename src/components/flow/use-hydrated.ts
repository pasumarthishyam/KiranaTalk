"use client";

import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => undefined;

/**
 * False on the server and during hydration, true after. Lets a screen hold back browser-only
 * answers (no microphone, no clipboard) until they are known, so nothing flashes on first paint.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
