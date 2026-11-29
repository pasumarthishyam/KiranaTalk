import { describe, expect, it } from "vitest";
import {
  DOT_CENTER,
  DOT_COLS,
  DOT_FRAME_MS,
  DOT_MID,
  DOT_REST,
  dotWaveHeights,
} from "@/components/flow/dot-wave-heights";

const SPEAK_MS = 1080;
const frames = Array.from({ length: Math.ceil(SPEAK_MS / DOT_FRAME_MS) }, (_, i) =>
  dotWaveHeights(i * DOT_FRAME_MS, SPEAK_MS, 6),
);

describe("dotWaveHeights", () => {
  it("is a flat line before, after and outside the spoken time", () => {
    expect(DOT_REST).toEqual(Array(DOT_COLS).fill(0));
    expect(dotWaveHeights(-1, SPEAK_MS, 6)).toEqual(DOT_REST);
    expect(dotWaveHeights(SPEAK_MS, SPEAK_MS, 6)).toEqual(DOT_REST);
    expect(dotWaveHeights(Number.NaN, SPEAK_MS, 6)).toEqual(DOT_REST);
  });

  it("keeps every column within the three rows above and below the middle", () => {
    for (const heights of frames) {
      expect(heights).toHaveLength(DOT_COLS);
      for (const height of heights) {
        expect(Number.isInteger(height)).toBe(true);
        expect(height).toBeGreaterThanOrEqual(0);
        expect(height).toBeLessThanOrEqual(DOT_MID);
      }
    }
  });

  it("moves while speaking, reaches full height, and is tallest in the middle", () => {
    expect(new Set(frames.map((heights) => heights.join(""))).size).toBeGreaterThan(4);
    expect(Math.max(...frames.flat())).toBe(DOT_MID);
    const total = (column: number) => frames.reduce((sum, heights) => sum + (heights[column] ?? 0), 0);
    expect(total(DOT_CENTER)).toBeGreaterThan(total(0));
    expect(total(DOT_CENTER)).toBeGreaterThan(total(DOT_COLS - 1));
  });

  it("is the same every run for the same moment", () => {
    expect(dotWaveHeights(500, SPEAK_MS, 6)).toEqual(dotWaveHeights(500, SPEAK_MS, 6));
  });
});
