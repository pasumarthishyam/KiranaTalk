"use client";

import { Check, ChevronRight, Plus, UserX } from "lucide-react";
import { useId } from "react";
import { Card, ListRow, SectionLabel, Sheet, Spinner, cx } from "@/components/ui";
import { useLang, useT } from "@/i18n/client";
import type { BuyerSuggestionDTO, OrderDTO } from "@/lib/api-types";
import { fillNum } from "./text";

/** What is being saved: a buyer's id, "none" (clearing), "new" (a new buyer) or null when idle. */
export type BuyerPending = number | "none" | "new" | null;

interface BuyerSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: OrderDTO;
  suggestions: BuyerSuggestionDTO[];
  pending: BuyerPending;
  /** Puts the order on a buyer, or clears it with null. */
  onChoose: (buyerId: number | null) => void;
  /** Opens "New buyer" (this sheet closes first, so two sheets never stack). */
  onNewBuyer: () => void;
}

/**
 * The buyer to offer first, unless already on the order: one named in the order (the server lists
 * those first), else the best match by usual items.
 */
export function suggestedBuyer(
  order: OrderDTO,
  suggestions: BuyerSuggestionDTO[],
): BuyerSuggestionDTO | null {
  return (
    suggestions.find(
      (buyer) => (buyer.mentioned === true || buyer.score > 0) && buyer.id !== order.buyer?.id,
    ) ?? null
  );
}

/** "Whose order?": the suggested buyer, recent buyers, a new buyer, or no buyer at all. */
export function BuyerSheet({
  open,
  onOpenChange,
  order,
  suggestions,
  pending,
  onChoose,
  onNewBuyer,
}: BuyerSheetProps) {
  const t = useT();
  const lang = useLang();
  const ids = useId();
  const suggested = suggestedBuyer(order, suggestions);
  const recent = suggestions.filter((buyer) => buyer.id !== suggested?.id);
  const busy = pending !== null;
  const currentId = order.buyer?.id ?? null;

  const choose = (buyerId: number | null) => {
    if (busy) return;
    // Choosing the buyer already on the bill changes nothing.
    if (buyerId === currentId) onOpenChange(false);
    else onChoose(buyerId);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => (busy && !next ? undefined : onOpenChange(next))}
      title={t("buyerPick.title")}
      closeLabel={t("common.close")}
      lang={lang}
    >
      <div className="flex flex-col gap-6">
        {suggested ? (
          <section aria-labelledby={`${ids}-suggested`}>
            <SectionLabel>
              <span id={`${ids}-suggested`}>{t("buyerPick.suggested")}</span>
            </SectionLabel>
            <button
              type="button"
              disabled={busy}
              onClick={() => choose(suggested.id)}
              className={cx(
                "flex min-h-[76px] w-full items-center gap-3 rounded-card border border-pen-ring bg-pen-wash px-4 py-3 text-left shadow-card transition-[background-color,scale] duration-150 ease-pen",
                busy ? "cursor-progress" : "cursor-pointer hover:bg-pen-ring active:scale-[0.99]",
              )}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="break-words text-title font-semibold text-ink">{suggested.name}</span>
                <span className="text-caption text-pen">
                  {suggested.mentioned
                    ? t("buyerPick.namedInOrder")
                    : fillNum(t, "buyerPick.matches", {
                        matched: suggested.matchedCount ?? 0,
                        usual: suggested.usualCount,
                      })}
                </span>
              </span>
              {pending === suggested.id ? (
                <Spinner size={22} className="text-pen" />
              ) : (
                <ChevronRight size={22} strokeWidth={2.1} aria-hidden className="shrink-0 text-pen" />
              )}
            </button>
          </section>
        ) : null}

        <section aria-labelledby={`${ids}-recent`}>
          <SectionLabel>
            <span id={`${ids}-recent`}>{t("buyerPick.recent")}</span>
          </SectionLabel>
          <Card className="divide-y divide-rule">
            {recent.map((buyer) => (
              <ListRow
                key={buyer.id}
                title={buyer.name}
                subtitle={
                  buyer.usualCount > 0
                    ? fillNum(t, "buyerPick.usualCount", { n: buyer.usualCount })
                    : undefined
                }
                onClick={() => choose(buyer.id)}
                disabled={busy && pending !== buyer.id}
                trailing={
                  pending === buyer.id ? (
                    <Spinner size={20} className="text-pen" />
                  ) : buyer.id === currentId ? (
                    <Check size={20} strokeWidth={2.5} aria-hidden className="text-pen" />
                  ) : undefined
                }
              />
            ))}
            {recent.length === 0 && !suggested ? (
              <p className="px-4 py-4 text-body text-ink-mute">{t("buyerPick.noBuyers")}</p>
            ) : null}
            <ListRow
              icon={Plus}
              iconTone="pen"
              title={<span className="text-pen">{t("buyerPick.newBuyer")}</span>}
              onClick={onNewBuyer}
              disabled={busy}
              hideChevron
            />
            {currentId !== null ? (
              <ListRow
                icon={UserX}
                title={t("buyerPick.noBuyer")}
                onClick={() => choose(null)}
                disabled={busy && pending !== "none"}
                trailing={pending === "none" ? <Spinner size={20} className="text-pen" /> : undefined}
                hideChevron
              />
            ) : null}
          </Card>
        </section>
      </div>
    </Sheet>
  );
}
