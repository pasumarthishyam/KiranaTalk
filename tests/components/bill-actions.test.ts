import { describe, expect, it } from "vitest";
import { billBar } from "@/components/flow/bill-actions";

describe("billBar", () => {
  it("offers Close and Download beside Share before the bill goes out", () => {
    expect(billBar({ justSent: false, status: "draft" })).toEqual({
      tiles: ["close", "download"],
      main: "share",
    });
  });

  it("keeps the same row when an already sent bill is opened again", () => {
    for (const status of ["sent", "confirmed", "packed"] as const) {
      expect(billBar({ justSent: false, status })).toEqual({ tiles: ["close", "download"], main: "share" });
    }
  });

  it("makes Next order the large button once Share has sent the bill, with Mark packed beside it", () => {
    expect(billBar({ justSent: true, status: "sent" })).toEqual({
      tiles: ["share", "markPacked"],
      main: "nextOrder",
    });
  });

  it("swaps Mark packed for Download once the order is packed", () => {
    expect(billBar({ justSent: true, status: "packed" })).toEqual({
      tiles: ["share", "download"],
      main: "nextOrder",
    });
  });
});
