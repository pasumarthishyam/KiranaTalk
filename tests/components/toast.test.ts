import { describe, expect, it, vi } from "vitest";
import {
  TOAST_ACTION_MIN_MS,
  createPausableTimer,
  toastDurationMs,
  toastOffsetAbove,
  type TimerHost,
} from "@/components/ui/toast";

describe("toastOffsetAbove", () => {
  it("sits 8 px above a bar on a phone with no gesture bar", () => {
    expect(toastOffsetAbove(84, 16)).toBe(92);
  });

  it("leaves the safe-area inset out, since the toast adds it itself", () => {
    // 84 px of bar plus an 18 px larger bottom padding: the inset is 34 px.
    expect(toastOffsetAbove(102, 34)).toBe(76);
  });

  it("takes a custom gap and rounds sub-pixel heights", () => {
    expect(toastOffsetAbove(140.4, 16, 12)).toBe(152);
  });

  it("does not mistake a larger text size's base padding for an inset", () => {
    // Root font 20 px: pb-safe is 20 px with no gesture bar, and nothing is subtracted.
    expect(toastOffsetAbove(88, 20, 8, 20)).toBe(96);
    expect(toastOffsetAbove(88, 20, 8)).toBe(76);
  });
});

/** A manual clock: `advance` runs whatever timers fall due. */
function fakeHost() {
  let now = 0;
  let nextId = 1;
  const pending = new Map<number, { at: number; callback: () => void }>();
  const host: TimerHost = {
    setTimeout: (callback, ms) => {
      const id = nextId++;
      pending.set(id, { at: now + ms, callback });
      return id;
    },
    clearTimeout: (id) => {
      pending.delete(id);
    },
    now: () => now,
  };
  const advance = (ms: number) => {
    now += ms;
    for (const [id, t] of [...pending]) {
      if (t.at <= now) {
        pending.delete(id);
        t.callback();
      }
    }
  };
  return { host, advance, pendingCount: () => pending.size };
}

const action = { label: "Undo", onClick: () => {} };

describe("toastDurationMs", () => {
  it("keeps the plain durations for toasts without an action", () => {
    expect(toastDurationMs()).toBe(3200);
    expect(toastDurationMs({ tone: "success" })).toBe(3200);
    expect(toastDurationMs({ tone: "error" })).toBe(5000);
    expect(toastDurationMs({ durationMs: 1500 })).toBe(1500);
  });

  it("gives a toast with an action at least 6 seconds", () => {
    expect(TOAST_ACTION_MIN_MS).toBe(6000);
    expect(toastDurationMs({ action })).toBe(6000);
    expect(toastDurationMs({ action, tone: "error" })).toBe(6000);
    expect(toastDurationMs({ action, durationMs: 2000 })).toBe(6000);
    expect(toastDurationMs({ action, durationMs: 9000 })).toBe(9000);
  });
});

describe("createPausableTimer", () => {
  it("fires once after the duration", () => {
    const { host, advance } = fakeHost();
    const done = vi.fn();
    createPausableTimer(done, 6000, host);
    advance(5999);
    expect(done).not.toHaveBeenCalled();
    advance(1);
    expect(done).toHaveBeenCalledTimes(1);
    advance(10_000);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("pauses while held and resumes with the remaining time", () => {
    const { host, advance } = fakeHost();
    const done = vi.fn();
    const timer = createPausableTimer(done, 6000, host);
    advance(4000);
    timer.hold("focus");
    expect(timer.remainingMs()).toBe(2000);
    advance(60_000);
    expect(done).not.toHaveBeenCalled();
    timer.release("focus");
    advance(1999);
    expect(done).not.toHaveBeenCalled();
    advance(1);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("stays paused until focus and hover are both released", () => {
    const { host, advance } = fakeHost();
    const done = vi.fn();
    const timer = createPausableTimer(done, 6000, host);
    advance(1000);
    timer.hold("hover");
    timer.hold("focus");
    timer.hold("focus");
    timer.release("hover");
    advance(30_000);
    expect(done).not.toHaveBeenCalled();
    expect(timer.remainingMs()).toBe(5000);
    timer.release("focus");
    advance(5000);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("ignores a release without a hold, and holds after it finished", () => {
    const { host, advance } = fakeHost();
    const done = vi.fn();
    const timer = createPausableTimer(done, 3000, host);
    timer.release("focus");
    advance(3000);
    expect(done).toHaveBeenCalledTimes(1);
    timer.hold("focus");
    timer.release("focus");
    advance(10_000);
    expect(done).toHaveBeenCalledTimes(1);
    expect(timer.remainingMs()).toBe(0);
  });

  it("never fires after cancel, even if released later", () => {
    const { host, advance, pendingCount } = fakeHost();
    const done = vi.fn();
    const timer = createPausableTimer(done, 3000, host);
    timer.hold("hover");
    timer.cancel();
    timer.release("hover");
    advance(10_000);
    expect(done).not.toHaveBeenCalled();
    expect(pendingCount()).toBe(0);
  });
});
