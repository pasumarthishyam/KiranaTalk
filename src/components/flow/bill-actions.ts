import type { OrderStatus } from "@/db/schema";

/** A small action beside the main button: an icon over a short label. */
export type BillTile = "close" | "download" | "share" | "markPacked";

/** The large button on the right of the bill's bottom bar. */
export type BillMain = "share" | "nextOrder";

export interface BillBar {
  /** Left to right, always two, so the row keeps its shape between states. */
  tiles: readonly [BillTile, BillTile];
  main: BillMain;
}

/**
 * What the bill screen's bottom bar offers. The large button on the right, under the thumb, is
 * always the next step; the two tiles to its left are the other ways on.
 *
 * Before the bill goes out: Close (back to Home and its mic, the bill stays in today's orders) and
 * Download beside Share. Once Share has sent it from this screen: Share again and Mark packed
 * (Download once packed) beside Next order, which opens Home for the next recording.
 */
export function billBar({ justSent, status }: { justSent: boolean; status: OrderStatus }): BillBar {
  if (!justSent) return { tiles: ["close", "download"], main: "share" };
  const canPack = status === "sent" || status === "confirmed";
  return { tiles: ["share", canPack ? "markPacked" : "download"], main: "nextOrder" };
}
