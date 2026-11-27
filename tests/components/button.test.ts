import { describe, expect, it, vi } from "vitest";
import { buttonClasses, guardLoadingClick } from "@/components/ui/button";

const event = () => ({ preventDefault: vi.fn() });

describe("guardLoadingClick", () => {
  it("swallows the click while loading: preventDefault, no onClick", () => {
    const onClick = vi.fn();
    const e = event();
    guardLoadingClick(true, onClick)(e);
    expect(e.preventDefault).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("passes the click through when not loading", () => {
    const onClick = vi.fn();
    const e = event();
    guardLoadingClick(false, onClick)(e);
    guardLoadingClick(undefined, onClick)(e);
    expect(onClick).toHaveBeenCalledTimes(2);
    expect(onClick).toHaveBeenCalledWith(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it("works without an onClick", () => {
    expect(() => guardLoadingClick(false, undefined)(event())).not.toThrow();
  });
});

describe("buttonClasses", () => {
  const has = (classes: string, token: string) => classes.split(/\s+/).includes(token);

  it("gives a resting button hover, press and pointer feedback", () => {
    const classes = buttonClasses({ variant: "primary" });
    expect(has(classes, "bg-pen")).toBe(true);
    expect(has(classes, "hover:bg-pen-deep")).toBe(true);
    expect(has(classes, "cursor-pointer")).toBe(true);
  });

  it("shows a loading button as busy and inert, keeping its colour", () => {
    const classes = buttonClasses({ variant: "primary", loading: true });
    expect(has(classes, "bg-pen")).toBe(true);
    expect(has(classes, "cursor-progress")).toBe(true);
    expect(has(classes, "opacity-80")).toBe(true);
    expect(classes).not.toMatch(/hover:|active:|cursor-pointer/);
  });

  it("keeps the disabled look for a disabled button, loading or not", () => {
    for (const loading of [false, true]) {
      const classes = buttonClasses({ variant: "send", disabled: true, loading });
      expect(has(classes, "bg-paper-deep")).toBe(true);
      expect(has(classes, "text-ink-mute")).toBe(true);
      expect(has(classes, "cursor-not-allowed")).toBe(true);
      expect(classes).not.toMatch(/hover:|cursor-progress/);
    }
  });
});
