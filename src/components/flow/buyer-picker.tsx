"use client";

import { ChevronRight, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import {
  AppShell,
  Banner,
  BottomBar,
  Button,
  Card,
  Header,
  ListRow,
  SectionLabel,
  Spinner,
  cx,
} from "@/components/ui";
import { BackLink } from "@/components/shared/back-link";
import { NewBuyerSheet } from "@/components/shared/new-buyer-sheet";
import { failureText } from "@/components/shared/voice";
import { useT } from "@/i18n/client";
import { api } from "@/lib/api-client";
import type { BuyerSuggestionDTO, OrderDTO } from "@/lib/api-types";
import { formatRupees } from "@/lib/money";
import type { VoiceMode } from "@/voice/use-voice-input";
import { countText, fillNum } from "./text";

interface BuyerPickerProps {
  order: OrderDTO;
  suggestions: BuyerSuggestionDTO[];
  /** Came straight from a new order: the draft then plays its arrival. */
  isNew: boolean;
  voiceMode: VoiceMode;
}

/** "Whose order?": one tap on a buyer saves it and replaces this screen with the draft. */
export function BuyerPicker({ order, suggestions, isNew, voiceMode }: BuyerPickerProps) {
  const t = useT();
  const router = useRouter();
  const ids = useId();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const draftHref = `/orders/${order.id}${isNew ? "?new=1" : ""}`;
  const suggested = suggestions.find((buyer) => buyer.score > 0) ?? null;
  const recent = suggestions.filter((buyer) => buyer.id !== suggested?.id);
  const busy = pending !== null;

  const choose = async (buyerId: number | null, key: string) => {
    if (busy) return;
    setError(null);
    setPending(key);
    // Skipping on an order that has no buyer yet needs no save.
    if (buyerId !== null || order.buyer !== null) {
      const result = await api.setOrderBuyer(order.id, buyerId);
      if (!result.ok) {
        setPending(null);
        setError(failureText(t, result));
        return;
      }
    }
    router.replace(draftHref);
  };

  const addBuyer = async (name: string): Promise<string | null> => {
    setError(null);
    setPending("new");
    const result = await api.addBuyerToOrder(order.id, name);
    if (!result.ok) {
      setPending(null);
      return failureText(t, result);
    }
    router.replace(draftHref);
    return null;
  };

  return (
    <AppShell
      header={
        <Header
          title={t("buyerPick.title")}
          leading={<BackLink href={isNew ? "/" : `/orders/${order.id}`} label={t("common.back")} />}
        />
      }
      bottomBar={
        <BottomBar>
          <Button
            variant="ghost"
            fullWidth
            loading={pending === "skip"}
            disabled={busy && pending !== "skip"}
            onClick={() => void choose(null, "skip")}
          >
            {t("buyerPick.skip")}
          </Button>
        </BottomBar>
      }
    >
      <div className="flex flex-col gap-6">
        <Card padded className="flex items-center justify-between gap-4">
          <p className="text-body text-ink-soft">
            {countText(t, order.lines.length, "buyerPick.itemsHeardOne", "buyerPick.itemsHeard")}
          </p>
          <p className="text-right">
            <span className="block text-caption text-ink-mute">{t("buyerPick.totalSoFar")}</span>
            {/* A dash, not "₹0", when nothing is priced yet (a new shop with no rates). */}
            <span className="num text-title font-semibold text-ink">
              {order.totalPaise > 0 ? formatRupees(order.totalPaise) : "—"}
            </span>
          </p>
        </Card>

        {error ? <Banner tone="error">{error}</Banner> : null}

        {suggested ? (
          <section aria-labelledby={`${ids}-suggested`}>
            <SectionLabel>
              <span id={`${ids}-suggested`}>{t("buyerPick.suggested")}</span>
            </SectionLabel>
            <button
              type="button"
              disabled={busy}
              onClick={() => void choose(suggested.id, `buyer-${suggested.id}`)}
              className={cx(
                "flex min-h-[76px] w-full items-center gap-3 rounded-card border border-pen-ring bg-pen-wash px-4 py-3 text-left shadow-card transition-[background-color,scale] duration-150 ease-pen",
                busy ? "cursor-progress" : "cursor-pointer hover:bg-pen-ring active:scale-[0.99]",
              )}
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="break-words text-title font-semibold text-ink">{suggested.name}</span>
                <span className="text-caption text-pen">
                  {fillNum(t, "buyerPick.matches", {
                    matched: suggested.matchedCount ?? 0,
                    usual: suggested.usualCount,
                  })}
                </span>
              </span>
              {pending === `buyer-${suggested.id}` ? (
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
                onClick={() => void choose(buyer.id, `buyer-${buyer.id}`)}
                disabled={busy && pending !== `buyer-${buyer.id}`}
                trailing={
                  pending === `buyer-${buyer.id}` ? <Spinner size={20} className="text-pen" /> : undefined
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
              onClick={() => setSheetOpen(true)}
              disabled={busy}
              hideChevron
            />
          </Card>
        </section>
      </div>

      <NewBuyerSheet open={sheetOpen} onOpenChange={setSheetOpen} voiceMode={voiceMode} onAdd={addBuyer} />
    </AppShell>
  );
}
