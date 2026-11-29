"use client";

import { useLinkStatus } from "next/link";
import { cx } from "./cx";

export interface LinkPendingProps {
  /** Where the bar sits in the link's box: along the top edge (a tab) or down the left edge (a row). */
  edge: "top" | "left";
}

/**
 * Feedback for a tapped link while its screen is on the way: a bar on the edge of the link. On a
 * tab it is the brass page-tab mark of the open screen (the tab bar is a night surface); on a row
 * of a white list it is a bar in pen ink. Put it inside a `<Link>` whose box is `relative`.
 *
 * Screens are sent whole, with no loading skeleton (see "About" in docs/DESIGN.md), so on a slow
 * connection this is what tells the retailer his tap was taken. The bar is always in the document
 * and only its opacity changes, after 100 ms, so a fast navigation shows nothing and nothing moves.
 */
export function LinkPending({ edge }: LinkPendingProps) {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={cx(
        "pointer-events-none absolute transition-opacity duration-150",
        edge === "top"
          ? "top-0 left-1/2 h-[3px] w-10 -translate-x-1/2 rounded-b-full bg-brass-light"
          : "inset-y-0 left-0 w-[3px] bg-pen",
        pending ? "opacity-100 delay-100" : "opacity-0",
      )}
    />
  );
}
