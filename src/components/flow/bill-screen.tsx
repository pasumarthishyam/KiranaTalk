"use client";

import { Check, Download, Mic, Package, Share2, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BillPreview } from "@/components/bill/BillPreview";
import { BackLink } from "@/components/shared/back-link";
import { failureText } from "@/components/shared/voice";
import {
  AppShell,
  BottomBar,
  Button,
  Header,
  Spinner,
  StatusChip,
  ToastProvider,
  cx,
  toastOffsetAbove,
  useToast,
} from "@/components/ui";
import { downloadFile, shareBill } from "@/bill/share";
import { useT } from "@/i18n/client";
import { api } from "@/lib/api-client";
import type { OrderDTO, ShopDTO } from "@/lib/api-types";
import { billBar, type BillTile } from "./bill-actions";
import { BillNumber } from "./bill-number";
import { BillAside } from "./flow-asides";

interface BillScreenProps {
  initialOrder: OrderDTO;
  shop: ShopDTO;
}

type NextStatus = "sent" | "confirmed" | "packed";

/**
 * The bill screen: the PNG exactly as the buyer gets it, and one row of actions under it: Close
 * and Download beside Share, then, once sent, Share again and Mark packed beside Next order.
 */
export function BillScreen(props: BillScreenProps) {
  // Toasts sit just above the bottom bar, whose height changes with its state and the language.
  const [toastOffset, setToastOffset] = useState<number | undefined>(undefined);
  return (
    <ToastProvider bottomOffset={toastOffset}>
      <BillView {...props} onBarResize={setToastOffset} />
    </ToastProvider>
  );
}

function BillView({
  initialOrder,
  shop,
  onBarResize,
}: BillScreenProps & { onBarResize: (toastOffset: number) => void }) {
  const t = useT();
  const toast = useToast();
  const [order, setOrder] = useState(initialOrder);
  const [file, setFile] = useState<File | null>(null);
  const [justSent, setJustSent] = useState(false);
  const [pending, setPending] = useState<NextStatus | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const shareTitle = `${t("bill.title")} ${order.billNo}`;
  const isDraft = order.status === "draft";
  const ready = file !== null;

  useEffect(() => {
    const bar = barRef.current;
    if (!bar || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const paddingBottom = Number.parseFloat(getComputedStyle(bar).paddingBottom) || 0;
      // On a laptop the app column ends above the window's edge, so at the end of the page the bar
      // sits higher than the bottom; count that gap too, or the toast would cover the bar.
      const gapBelow = Math.max(0, Math.round(window.innerHeight - bar.getBoundingClientRect().bottom));
      // pb-safe's base is 1rem: read the root size, so a larger phone text size is not taken for an inset.
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      onBarResize(toastOffsetAbove(bar.offsetHeight, paddingBottom, 8, rem) + gapBelow);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    // The page grows or shrinks when the image replaces its placeholder, which moves the bar.
    observer.observe(document.documentElement);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [onBarResize]);

  const moveTo = async (status: NextStatus): Promise<boolean> => {
    setPending(status);
    const result = await api.setStatus(order.id, status);
    setPending(null);
    if (!result.ok) {
      toast.show(failureText(t, result), {
        tone: "error",
        action: { label: t("common.retry"), onClick: () => void moveTo(status) },
      });
      return false;
    }
    setOrder(result.data.order);
    return true;
  };

  const markSent = async () => {
    if (await moveTo("sent")) setJustSent(true);
  };

  const afterDownload = () => {
    toast.show(
      t("billScreen.downloaded"),
      isDraft
        ? {
            tone: "success",
            durationMs: 8000,
            action: { label: t("billScreen.markAsSent"), onClick: () => void markSent() },
          }
        : { tone: "success" },
    );
  };

  const notReady = () => toast.show(t("billScreen.preparing"));

  // No await before shareBill: navigator.share needs this tap's user activation.
  const share = () => {
    if (!file) return notReady();
    void shareBill(file, shareTitle).then((result) => {
      if (result === "shared" && isDraft) void markSent();
      if (result === "downloaded") afterDownload();
    });
  };

  const download = () => {
    if (!file) return notReady();
    downloadFile(file);
    afterDownload();
  };

  const bar = billBar({ justSent, status: order.status });

  const tile = (kind: BillTile) => {
    switch (kind) {
      case "close":
        return <ActionTile key={kind} icon={X} label={t("common.close")} href="/" />;
      case "download":
        return (
          <ActionTile
            key={kind}
            icon={Download}
            label={t("billScreen.download")}
            muted={!ready}
            onClick={download}
          />
        );
      case "share":
        return (
          <ActionTile
            key={kind}
            icon={Share2}
            iconClassName="text-send"
            label={t("billScreen.share")}
            muted={!ready}
            onClick={share}
          />
        );
      case "markPacked":
        return (
          <ActionTile
            key={kind}
            icon={Package}
            label={t("flowCommon.markPacked")}
            busy={pending === "packed"}
            onClick={() => void moveTo("packed")}
          />
        );
    }
  };

  return (
    <AppShell
      header={
        <Header
          title={t("bill.title")}
          leading={<BackLink href={`/orders/${order.id}`} label={t("common.back")} />}
          subtitle={
            isDraft ? undefined : (
              <StatusChip status={order.status} label={t(`status.${order.status}`)} className="mt-1" />
            )
          }
          actions={
            <BillNumber billNo={order.billNo} label={t("flowCommon.billNumber", { no: order.billNo })} />
          }
        />
      }
      contentClassName="bg-paper-deep"
      aside={<BillAside />}
      bottomBar={
        // Clipped sideways: the stamp lands from 2.3 times its size by the right edge, and on a phone
        // that overflow widened the page for good, so it slid sideways under the thumb.
        <BottomBar ref={barRef} className="overflow-x-clip">
          <div className="flex flex-col gap-3">
            {justSent ? (
              <div role="status" className="flex items-center gap-3 px-1 pr-2">
                <span
                  aria-hidden
                  className="flex size-10 shrink-0 items-center justify-center rounded-full bg-send-wash text-send"
                >
                  <Check size={22} strokeWidth={2.5} />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-item font-semibold text-ink">{t(`status.${order.status}`)}</span>
                  <span className="break-words text-caption text-ink-mute">
                    {order.buyer
                      ? t("billScreen.sentTo", { name: order.buyer.name })
                      : t("billScreen.sentNoBuyer")}
                  </span>
                </span>
                {/* The rubber stamp comes down once, as it would on the counter copy. */}
                <span
                  aria-hidden
                  className="num ml-auto shrink-0 -rotate-[8deg] rounded-[6px] border-2 border-stamp px-2.5 py-1 text-caption font-bold text-stamp motion-safe:animate-stamp"
                >
                  {order.billNo}
                </span>
              </div>
            ) : null}
            {/*
             * One row: the two tiles on the left, the next step large on the right under the thumb.
             * The main button's padding is cut to 12 px (`px-3!` beats the lg size's 24 px) so
             * "తర్వాతి ఆర్డర్" stays on one line beside two tiles at 360 px.
             */}
            <div className="flex items-stretch gap-2">
              {bar.tiles.map(tile)}
              {bar.main === "share" ? (
                // While the image is drawn, Share keeps its place and label with a spinner for its
                // icon, so nothing moves when it is ready; a tap says why it is waiting.
                <Button
                  variant="send"
                  size="lg"
                  icon={ready ? Share2 : undefined}
                  loading={pending === "sent"}
                  aria-disabled={!ready || undefined}
                  onClick={share}
                  className={cx("min-w-0 flex-1 px-3!", !ready && "opacity-80")}
                >
                  {ready ? (
                    t("billScreen.share")
                  ) : (
                    <span className="inline-flex items-center gap-2">
                      <Spinner size={22} />
                      {t("billScreen.share")}
                      {/* Screen readers still hear why it is waiting. */}
                      <span className="sr-only">{t("billScreen.preparing")}</span>
                    </span>
                  )}
                </Button>
              ) : (
                <Button href="/" variant="primary" size="lg" icon={Mic} className="min-w-0 flex-1 px-3!">
                  {t("billScreen.nextOrder")}
                </Button>
              )}
            </div>
          </div>
        </BottomBar>
      }
    >
      <div className="mx-auto w-full max-w-[420px] py-2">
        <BillPreview order={order} shop={shop} lang={order.language} onReady={setFile} />
      </div>
    </AppShell>
  );
}

interface ActionTileProps {
  icon: LucideIcon;
  label: string;
  /** A link when set (Close); otherwise a button calling `onClick`. */
  href?: string;
  onClick?: () => void;
  /** Spinner for the icon; taps are ignored. */
  busy?: boolean;
  /** Quiet ink while its action is not ready yet; a tap still runs `onClick` to say why. */
  muted?: boolean;
  iconClassName?: string;
}

/** A small secondary action of the bill's bar: icon over a short label, as tall as the main button. */
function ActionTile({
  icon: Icon,
  label,
  href,
  onClick,
  busy = false,
  muted = false,
  iconClassName,
}: ActionTileProps) {
  const classes = cx(
    "inline-flex min-h-14 min-w-16 max-w-[104px] shrink-0 select-none flex-col items-center justify-center gap-0.5 rounded-control border border-rule-strong bg-card px-2 py-1.5 text-center text-caption font-semibold transition-[background-color,scale] duration-150 ease-pen",
    muted ? "text-ink-mute" : "text-ink",
    busy ? "cursor-progress" : "cursor-pointer hover:bg-paper active:scale-[0.98] active:bg-paper-deep",
  );
  const content = (
    <>
      {busy ? (
        <Spinner size={22} />
      ) : (
        <Icon size={22} strokeWidth={2.25} aria-hidden className={cx("shrink-0", !muted && iconClassName)} />
      )}
      <span className="max-w-full text-balance break-words">{label}</span>
    </>
  );
  if (href !== undefined) {
    return (
      <Link href={href} className={classes}>
        {content}
      </Link>
    );
  }
  return (
    <button
      type="button"
      onClick={busy ? undefined : onClick}
      aria-busy={busy || undefined}
      aria-disabled={busy || muted || undefined}
      className={classes}
    >
      {content}
    </button>
  );
}
