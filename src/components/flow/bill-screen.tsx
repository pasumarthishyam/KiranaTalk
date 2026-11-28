"use client";

import { Check, Download, Share2 } from "lucide-react";
import { useState } from "react";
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
  useToast,
} from "@/components/ui";
import { downloadFile, shareBill } from "@/bill/share";
import { useT } from "@/i18n/client";
import { api } from "@/lib/api-client";
import type { OrderDTO, ShopDTO } from "@/lib/api-types";
import { BillNumber } from "./bill-number";
import { BillAside } from "./flow-asides";

interface BillScreenProps {
  initialOrder: OrderDTO;
  shop: ShopDTO;
}

type NextStatus = "sent" | "confirmed" | "packed";

/** Space the bill's bottom bar takes, so toasts sit above it. */
const TOAST_OFFSET = 208;

/** The bill screen: the PNG exactly as the buyer gets it, Share and Download, then Sent. */
export function BillScreen(props: BillScreenProps) {
  return (
    <ToastProvider bottomOffset={TOAST_OFFSET}>
      <BillView {...props} />
    </ToastProvider>
  );
}

function BillView({ initialOrder, shop }: BillScreenProps) {
  const t = useT();
  const toast = useToast();
  const [order, setOrder] = useState(initialOrder);
  const [file, setFile] = useState<File | null>(null);
  const [justSent, setJustSent] = useState(false);
  const [pending, setPending] = useState<NextStatus | null>(null);
  const shareTitle = `${t("bill.title")} ${order.billNo}`;
  const isDraft = order.status === "draft";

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

  // One step after Sent: "Mark packed" closes the order (see `NEXT_STATUS` in the draft's bar).
  const next: "packed" | null = order.status === "sent" || order.status === "confirmed" ? "packed" : null;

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
        <BottomBar>
          {justSent ? (
            <div className="flex flex-col gap-3">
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
              {/* Stacked, primary first: side by side, the labels broke over two lines. */}
              <div className="flex flex-col gap-2">
                {next ? (
                  <Button
                    variant="primary"
                    size="lg"
                    fullWidth
                    loading={pending === next}
                    onClick={() => void moveTo(next)}
                  >
                    {t("flowCommon.markPacked")}
                  </Button>
                ) : null}
                <Button href="/" variant="secondary" fullWidth>
                  {t("billScreen.newOrder")}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {/* While the image is drawn, Share stays tappable and says why it is waiting. */}
              <Button
                variant="send"
                size="lg"
                icon={file === null ? undefined : Share2}
                fullWidth
                loading={pending === "sent"}
                aria-disabled={file === null || undefined}
                onClick={share}
                className={file === null ? "opacity-80" : undefined}
              >
                {file === null ? (
                  <span className="inline-flex items-center gap-2">
                    <Spinner size={20} />
                    {t("billScreen.preparing")}
                  </span>
                ) : (
                  t("billScreen.share")
                )}
              </Button>
              <Button
                variant="secondary"
                icon={Download}
                fullWidth
                aria-disabled={file === null || undefined}
                onClick={download}
                className={file === null ? "text-ink-mute" : undefined}
              >
                {t("billScreen.download")}
              </Button>
            </div>
          )}
        </BottomBar>
      }
    >
      <div className="mx-auto w-full max-w-[420px] py-2">
        <BillPreview order={order} shop={shop} lang={order.language} onReady={setFile} />
      </div>
    </AppShell>
  );
}
