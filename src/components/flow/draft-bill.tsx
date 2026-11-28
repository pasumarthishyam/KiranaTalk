"use client";

import { Pencil, Plus, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  AppShell,
  Card,
  Chip,
  EmptyState,
  Header,
  StatusChip,
  ToastProvider,
  cx,
  useToast,
} from "@/components/ui";
import { BackLink } from "@/components/shared/back-link";
import { failureText } from "@/components/shared/voice";
import { useT } from "@/i18n/client";
import { api, type VoiceFixResult } from "@/lib/api-client";
import type { OrderDTO } from "@/lib/api-types";
import type { VoiceMode } from "@/voice/use-voice-input";
import { BillNumber } from "./bill-number";
import { DraftBottomBar } from "./draft-bottom-bar";
import { DraftLineRow, type RowMark } from "./draft-line-row";
import { DraftAside } from "./flow-asides";
import { LineSheet, type LineTarget } from "./line-sheet";
import { countText } from "./text";
import { useCountUp } from "./use-count-up";

interface DraftBillProps {
  initialOrder: OrderDTO;
  captureMode: VoiceMode;
  /** `?new=1`: the lines write themselves in and the total counts up. */
  arrive: boolean;
}

/**
 * Arrival timing (DESIGN.md): one line every 90 ms, each line-in 320 ms. The total counts up while
 * the lines are written (at least 600 ms), so it never sits at ₹0 beside priced lines.
 */
const LINE_GAP_MS = 90;
const LINE_IN_MS = 320;
const COUNT_MS = 600;
const FLASH_MS = 1400;
/** Space the draft's bottom bar takes, so toasts sit above it. */
const TOAST_OFFSET = 208;

/** Lines that are new or differ from before (item, quantity, unit, rate or amount). */
function changedLines(before: OrderDTO, after: OrderDTO): { ids: number[]; count: number } {
  const old = new Map(before.lines.map((line) => [line.id, line]));
  const ids = after.lines
    .filter((line) => {
      const prev = old.get(line.id);
      return (
        !prev ||
        prev.itemId !== line.itemId ||
        prev.qtyMilli !== line.qtyMilli ||
        prev.unit !== line.unit ||
        prev.ratePaise !== line.ratePaise ||
        prev.amountPaise !== line.amountPaise
      );
    })
    .map((line) => line.id);
  const kept = new Set(after.lines.map((line) => line.id));
  const removed = before.lines.filter((line) => !kept.has(line.id)).length;
  return { ids, count: ids.length + removed };
}

/** The draft bill screen. Owns the order as the server last returned it. */
export function DraftBill(props: DraftBillProps) {
  return (
    <ToastProvider bottomOffset={TOAST_OFFSET}>
      <DraftScreen {...props} />
    </ToastProvider>
  );
}

function DraftScreen({ initialOrder, captureMode, arrive }: DraftBillProps) {
  const t = useT();
  const router = useRouter();
  const toast = useToast();
  const [order, setOrder] = useState(initialOrder);
  // Read once: after arrival the URL loses `new=1` and the page re-renders with arrive=false.
  const [arrived] = useState(arrive);
  const [arriving, setArriving] = useState(arrive);
  const [marks, setMarks] = useState<{ ids: Set<number>; mark: RowMark }>({ ids: new Set(), mark: null });
  const [sheet, setSheet] = useState<{ open: boolean; key: number; target: LineTarget }>({
    open: false,
    key: 0,
    target: { mode: "add" },
  });
  const [heardOpen, setHeardOpen] = useState(false);
  const [advancing, setAdvancing] = useState(false);
  const [sharing, startSharing] = useTransition();
  const rows = useRef(new Map<number, HTMLLIElement>());
  const flashTimer = useRef<number | undefined>(undefined);

  const editable = order.status === "draft";
  const arrivalMs = initialOrder.lines.length * LINE_GAP_MS + LINE_IN_MS;
  const shownTotal = useCountUp(
    order.totalPaise,
    arrived,
    Math.max(COUNT_MS, arrivalMs - LINE_GAP_MS),
    LINE_GAP_MS,
    initialOrder.lines[0]?.amountPaise ?? 0,
  );

  useEffect(() => {
    if (!arrived) return;
    const timer = window.setTimeout(() => {
      setArriving(false);
      router.replace(`/orders/${initialOrder.id}`, { scroll: false });
    }, arrivalMs + 120);
    return () => window.clearTimeout(timer);
  }, [arrived, arrivalMs, initialOrder.id, router]);

  useEffect(() => () => window.clearTimeout(flashTimer.current), []);

  const flash = useCallback((ids: number[], mark: RowMark) => {
    window.clearTimeout(flashTimer.current);
    setMarks({ ids: new Set(ids), mark });
    flashTimer.current = window.setTimeout(() => setMarks({ ids: new Set(), mark: null }), FLASH_MS);
  }, []);

  const openSheet = (target: LineTarget) => {
    setSheet((current) => ({ open: true, key: current.key + 1, target }));
  };

  const closeSheet = () => setSheet((current) => ({ ...current, open: false }));

  const onSaved = (next: OrderDTO) => {
    const { ids } = changedLines(order, next);
    setOrder(next);
    closeSheet();
    flash(ids, "changed");
  };

  const onFixed = (result: VoiceFixResult) => {
    const { ids, count } = changedLines(order, result.order);
    setOrder(result.order);
    if (count === 0) {
      toast.show(t("draft.fixNoChange"));
      return;
    }
    flash(ids, "changed");
    toast.show(countText(t, count, "draft.fixChangedOne", "draft.fixChanged"), { tone: "success" });
  };

  const share = () => {
    if (order.canShare) {
      startSharing(() => router.push(`/orders/${order.id}/bill`));
      return;
    }
    const blocking = order.lines.find((line) => line.ratePaise === null);
    if (!blocking) {
      toast.show(t("draft.noLines"), { tone: "error" });
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rows.current.get(blocking.id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    flash([blocking.id], "attention");
    toast.show(t("errors.RATE_MISSING"), { tone: "error" });
  };

  const advance = async (status: "confirmed" | "packed") => {
    setAdvancing(true);
    const result = await api.setStatus(order.id, status);
    setAdvancing(false);
    if (!result.ok) {
      toast.show(failureText(t, result), { tone: "error" });
      return;
    }
    setOrder(result.data.order);
    toast.show(t("billScreen.markedStatus", { status: t(`status.${status}`) }), { tone: "success" });
  };

  const buyerTitle = editable ? (
    <Link
      href={`/orders/${order.id}/buyer`}
      aria-label={order.buyer ? t("draft.changeBuyer", { name: order.buyer.name }) : undefined}
      className={cx(
        "-mx-1 -my-2 inline-flex min-h-12 max-w-full items-center gap-1.5 rounded-md px-1 align-middle underline-offset-4 hover:underline",
        order.buyer ? "text-ink" : "text-pen",
      )}
    >
      <span className="line-clamp-2 min-w-0 py-0.5 text-balance">
        {order.buyer?.name ?? t("draft.chooseBuyer")}
      </span>
      <Pencil size={16} strokeWidth={2.25} aria-hidden className="shrink-0 text-pen" />
    </Link>
  ) : (
    (order.buyer?.name ?? t("home.noBuyerYet"))
  );

  return (
    <AppShell
      header={
        <Header
          leading={<BackLink href="/" label={t("common.back")} />}
          title={buyerTitle}
          subtitle={
            editable ? undefined : (
              <StatusChip status={order.status} label={t(`status.${order.status}`)} className="mt-1" />
            )
          }
          actions={
            <BillNumber billNo={order.billNo} label={t("flowCommon.billNumber", { no: order.billNo })} />
          }
        />
      }
      bottomBar={
        <DraftBottomBar
          order={order}
          shownTotalPaise={shownTotal}
          captureMode={captureMode}
          sharing={sharing}
          onShare={share}
          onFixed={onFixed}
          advancing={advancing}
          onAdvance={(status) => void advance(status)}
        />
      }
      aside={<DraftAside />}
    >
      <div className="flex flex-col gap-4">
        {order.transcript || order.understandingProvider === "rules" ? (
          <div className="-my-2 flex items-center gap-2 px-1">
            {order.transcript ? (
              <button
                type="button"
                aria-expanded={heardOpen}
                onClick={() => setHeardOpen((open) => !open)}
                className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center rounded-md py-2 text-left text-caption leading-relaxed text-ink-mute hover:text-ink-soft"
              >
                <span className={cx("min-w-0", heardOpen ? "whitespace-pre-line break-words" : "truncate")}>
                  <span className="font-semibold text-ink-soft">{t("draft.heard")}</span> {order.transcript}
                </span>
              </button>
            ) : (
              <span className="flex-1" />
            )}
            {order.understandingProvider === "rules" ? (
              <Chip className="shrink-0">{t("demo.basicMatching")}</Chip>
            ) : null}
          </div>
        ) : null}

        {order.lines.length === 0 ? (
          <Card>
            <EmptyState
              icon={ReceiptText}
              headline={t("draft.emptyTitle")}
              body={editable ? t("draft.emptyBody") : undefined}
            />
            {editable ? <AddItemRow onClick={() => openSheet({ mode: "add" })} /> : null}
          </Card>
        ) : (
          <Card>
            <ul aria-label={t("draft.linesLabel")} className="divide-y divide-rule">
              {order.lines.map((line, index) => (
                <DraftLineRow
                  key={line.id}
                  ref={(node) => {
                    if (node) rows.current.set(line.id, node);
                    else rows.current.delete(line.id);
                  }}
                  line={line}
                  listLang={order.language}
                  onOpen={editable ? () => openSheet({ mode: "edit", line }) : undefined}
                  mark={marks.ids.has(line.id) ? marks.mark : null}
                  arrivalDelayMs={arriving ? index * LINE_GAP_MS : null}
                />
              ))}
            </ul>
            {editable ? <AddItemRow onClick={() => openSheet({ mode: "add" })} /> : null}
          </Card>
        )}

        {order.notAvailable.length > 0 ? (
          <p className="break-words px-1 text-caption text-ink-mute">
            {t("draft.notAvailable", { items: order.notAvailable.join(", ") })}
          </p>
        ) : null}
      </div>

      {editable ? (
        <LineSheet
          key={sheet.key}
          open={sheet.open}
          onOpenChange={(open) => (open ? undefined : closeSheet())}
          target={sheet.target}
          order={order}
          voiceMode={captureMode}
          onSaved={onSaved}
        />
      ) : null}
    </AppShell>
  );
}

function AddItemRow({ onClick }: { onClick: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 border-t border-dashed border-rule-strong px-4 py-3 text-body font-semibold text-pen transition-colors duration-150 hover:bg-pen-wash active:bg-pen-ring focus-visible:outline-offset-[-2px]"
    >
      <Plus size={20} strokeWidth={2.25} aria-hidden />
      {t("draft.addItem")}
    </button>
  );
}
