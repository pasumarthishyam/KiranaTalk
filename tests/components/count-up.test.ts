import { describe, expect, it } from "vitest";
import { countUpValue } from "@/components/flow/use-count-up";

describe("countUpValue (draft arrival total)", () => {
  it("starts from the first line's amount with the target's paise, never ₹0", () => {
    expect(countUpValue(739150, 0, 286000)).toBe(286050);
  });

  it("carries the target's paise on every frame", () => {
    for (const progress of [0, 0.1, 0.5, 0.9]) {
      expect(countUpValue(739150, progress, 286000) % 100).toBe(50);
    }
  });

  it("ends exactly on the target", () => {
    expect(countUpValue(739150, 1, 286000)).toBe(739150);
    expect(countUpValue(739150, null, 286000)).toBe(739150);
  });

  it("counts up without going down", () => {
    let last = 0;
    for (let step = 0; step <= 10; step += 1) {
      const value = countUpValue(739150, step / 10, 286000);
      expect(value).toBeGreaterThanOrEqual(last);
      last = value;
    }
  });

  it("starts from zero rupees when no start is given", () => {
    expect(countUpValue(739150, 0)).toBe(50);
  });

  it("never starts above the target, and handles totals under a rupee", () => {
    expect(countUpValue(50000, 0, 90000)).toBe(50000);
    expect(countUpValue(50000, 0.5, 90000)).toBe(50000);
    expect(countUpValue(75, 0, 75)).toBe(75);
    expect(countUpValue(0, 0.5, 0)).toBe(0);
  });
});
