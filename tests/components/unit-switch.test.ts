import { describe, expect, it } from "vitest";
import { convertQty } from "@/components/flow/unit-switch";

describe("convertQty (line sheet unit switch)", () => {
  it("keeps the weight from kg to g, exactly", () => {
    expect(convertQty(8000, "kg", "g")).toBe(8_000_000);
    expect(convertQty(250, "kg", "g")).toBe(250_000);
  });

  it("keeps the weight from g to kg, and comes back to the same number", () => {
    expect(convertQty(500_000, "g", "kg")).toBe(500);
    expect(convertQty(convertQty(1250, "kg", "g"), "g", "kg")).toBe(1250);
  });

  it("never goes below one thousandth", () => {
    expect(convertQty(1, "g", "kg")).toBe(1);
  });

  it("keeps the number between units that do not convert", () => {
    expect(convertQty(2000, "kg", "bag")).toBe(2000);
    expect(convertQty(3000, "packet", "piece")).toBe(3000);
    expect(convertQty(1000, "l", "kg")).toBe(1000);
  });
});
