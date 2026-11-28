"use client";

import { Plus, UserCheck } from "lucide-react";
import { Spinner, cx } from "@/components/ui";
import { useT } from "@/i18n/client";
import type { BuyerSuggestionDTO, OrderDTO } from "@/lib/api-types";
import type { BuyerPending } from "./buyer-sheet";

interface BuyerStripProps {
  order: OrderDTO;
  /** The buyer to offer in one tap, or null when no buyer's usual list overlaps this order. */
  suggested: BuyerSuggestionDTO | null;
  pending: BuyerPending;
  onChoose: (buyerId: number) => void;
  /** Opens the "Whose order?" sheet. */
  onOpenSheet: () => void;
}

/** A quiet text button with a 48 px target, for "Change", "Other" and "Add buyer". */
const TEXT_BUTTON =
  "inline-flex min-h-12 shrink-0 cursor-pointer items-center gap-1.5 rounded-control px-2 text-body font-semibold text-pen transition-colors duration-150 hover:bg-pen-wash active:bg-pen-ring disabled:cursor-progress disabled:text-ink-mute disabled:hover:bg-transparent";

/**
 * The buyer line at the top of a draft. The list always comes first; the buyer is optional:
 * - named in the order (spoken or typed): a quiet caption with "Change";
 * - picked: nothing, the header already names them;
 * - not set: "Whose order?" with the best-matching buyer as one tap, and "Other";
 * - not set and none to suggest: "Add buyer".
 * A "same as usual" order with no buyer cannot fill in its list, so the same controls sit in a
 * highlighted card that says why a buyer is needed.
 */
export function BuyerStrip({ order, suggested, pending, onChoose, onOpenSheet }: BuyerStripProps) {
  const t = useT();
  const busy = pending !== null;

  if (order.buyer) {
    if (order.buyerSource !== "heard") return null;
    return (
      <div className="-my-2 flex items-center gap-2 px-1">
        <p className="flex min-w-0 flex-1 items-start gap-1.5 py-2 text-caption leading-relaxed text-ink-mute">
          <UserCheck size={14} strokeWidth={2.25} aria-hidden className="mt-[0.3em] shrink-0" />
          <span className="min-w-0 text-pretty">{t("buyerPick.fromOrder")}</span>
        </p>
        <button
          type="button"
          onClick={onOpenSheet}
          aria-label={t("draft.changeBuyer", { name: order.buyer.name })}
          className={cx(TEXT_BUTTON, "-mr-2")}
        >
          {t("buyerPick.change")}
        </button>
      </div>
    );
  }

  const controls = suggested ? (
    <div
      role="group"
      aria-label={t("buyerPick.title")}
      className="flex flex-wrap items-center gap-x-2 gap-y-1"
    >
      {/* In the highlighted card the sentence above already asks, so the label would only repeat it. */}
      {order.needsBuyer ? null : (
        <span className="text-caption font-semibold text-ink-soft">{t("buyerPick.title")}</span>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => onChoose(suggested.id)}
        className={cx(
          "inline-flex min-h-12 max-w-full items-center gap-2 rounded-control border border-pen-ring bg-card px-3 py-1.5 text-left text-body font-semibold text-pen transition-[background-color,scale] duration-150 ease-pen",
          busy ? "cursor-progress" : "cursor-pointer hover:bg-pen-wash active:scale-[0.98]",
        )}
      >
        <span className="min-w-0 break-words">{suggested.name}</span>
        {pending === suggested.id ? <Spinner size={18} className="shrink-0" /> : null}
      </button>
      <button type="button" disabled={busy} onClick={onOpenSheet} className={TEXT_BUTTON}>
        {t("buyerPick.other")}
      </button>
    </div>
  ) : (
    <button type="button" disabled={busy} onClick={onOpenSheet} className={cx(TEXT_BUTTON, "-ml-2")}>
      <Plus size={20} strokeWidth={2.25} aria-hidden />
      {t("buyerPick.addBuyer")}
    </button>
  );

  if (order.needsBuyer) {
    return (
      <div className="flex flex-col gap-2 rounded-card border border-pen-ring bg-pen-wash px-4 py-3 shadow-card">
        <p className="text-body text-pretty text-ink">{t("buyerPick.needsBuyer")}</p>
        {controls}
      </div>
    );
  }

  return <div className="-my-1 px-1">{controls}</div>;
}
