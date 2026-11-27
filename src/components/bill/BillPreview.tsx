"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { canvasFontFamilies } from "@/app/fonts";
import { toBillModel, type BillModel } from "@/bill/bill-model";
import { billFileName, renderBill } from "@/bill/render-png";
import type { Lang } from "@/engine/types";
import { translator } from "@/i18n";
import type { OrderDTO, ShopDTO } from "@/lib/api-types";

interface BillPreviewProps {
  order: OrderDTO;
  shop: ShopDTO;
  lang: Lang;
  /**
   * Receives the PNG as a File once drawn, ready for `shareBill` on the next tap, and null as soon
   * as a redraw starts, so a stale image is never shared.
   */
  onReady?: (file: File | null) => void;
  className?: string;
}

type Rendered = { key: string; attempt: number } & (
  { status: "ready"; url: string; width: number; height: number } | { status: "failed" }
);

/** Row of small bites along the top edge, like a page torn from a bill book's perforation. */
const PERFORATION: CSSProperties = {
  maskImage: "radial-gradient(circle at 7px 0, transparent 3.5px, #000 4px)",
  WebkitMaskImage: "radial-gradient(circle at 7px 0, transparent 3.5px, #000 4px)",
  maskSize: "14px 100%",
  WebkitMaskSize: "14px 100%",
  maskRepeat: "repeat-x",
  WebkitMaskRepeat: "repeat-x",
};

const RAISED: CSSProperties = {
  filter: "drop-shadow(0 1px 1px rgba(22,35,63,0.10)) drop-shadow(0 10px 18px rgba(22,35,63,0.12))",
};

function altText(model: BillModel): string {
  const { labels } = model;
  const parts = [`${labels.title} ${model.billNo}`, model.shopName];
  if (model.buyerName) parts.push(`${labels.to} ${model.buyerName}`);
  parts.push(`${labels.total} ${model.totalText}`);
  return parts.join(" · ");
}

/** Rough bill height in CSS px at 1080 wide, so the skeleton has about the right shape. */
function estimatedHeight(model: BillModel): number {
  return 660 + model.lines.length * 85 + (model.buyerName ? 76 : 0) + (model.notAvailable.length ? 68 : 0);
}

/**
 * The bill image exactly as the buyer will receive it. Draws the PNG on mount and whenever the
 * order's printed content changes, then hands the File to `onReady` so Share can call
 * `navigator.share` without waiting. `onReady(null)` marks every redraw in progress.
 */
export function BillPreview({ order, shop, lang, onReady, className }: BillPreviewProps) {
  const t = useMemo(() => translator(lang), [lang]);
  // Keyed on the printed content, so a new but identical order object does not redraw.
  const key = useMemo(() => JSON.stringify(toBillModel(order, shop, t)), [order, shop, t]);
  const model = useMemo(() => JSON.parse(key) as BillModel, [key]);
  const [attempt, setAttempt] = useState(0);
  const [rendered, setRendered] = useState<Rendered | null>(null);

  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);

  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    onReadyRef.current?.(null);
    renderBill(model, canvasFontFamilies)
      .then(({ blob, layout }) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        const file = new File([blob], billFileName(model.billNo), { type: "image/png" });
        setRendered({ key, attempt, status: "ready", url, width: layout.width, height: layout.height });
        onReadyRef.current?.(file);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.error("Bill image failed", error);
        setRendered({ key, attempt, status: "failed" });
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [model, key, attempt]);

  const current = rendered && rendered.key === key && rendered.attempt === attempt ? rendered : null;
  const frame = `w-full ${className ?? ""}`;

  if (current?.status === "failed") {
    return (
      <div className={frame}>
        <div
          role="alert"
          className="flex flex-col items-center gap-4 rounded-md border border-dashed border-stamp/50 bg-card px-5 py-10 text-center"
        >
          <p className="text-body text-ink">{t("errors.INTERNAL")}</p>
          <button
            type="button"
            onClick={() => setAttempt((a) => a + 1)}
            className="min-h-12 rounded-md border border-pen px-6 font-semibold text-pen active:bg-pen-wash"
          >
            {t("common.retry")}
          </button>
        </div>
      </div>
    );
  }

  if (current?.status === "ready") {
    return (
      <div className={frame} style={RAISED}>
        <div style={PERFORATION}>
          {/* A blob: URL of the exact PNG being shared; next/image would re-encode it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={current.url}
            alt={altText(model)}
            width={current.width}
            height={current.height}
            className="block h-auto w-full select-none"
            draggable={false}
          />
        </div>
      </div>
    );
  }

  return (
    <div className={frame} aria-busy="true">
      <span className="sr-only">{t("common.loading")}</span>
      <div
        aria-hidden="true"
        className="flex animate-pulse flex-col gap-[4%] rounded-md bg-card px-[8%] py-[7%] ring-1 ring-rule"
        style={{ aspectRatio: `1080 / ${estimatedHeight(model)}` }}
      >
        <div className="mx-auto h-[5%] w-1/2 rounded bg-pen-ring" />
        <div className="mx-auto h-[2.5%] w-1/4 rounded bg-rule" />
        <div className="h-[1%] w-full rounded bg-pen-ring" />
        {model.lines.slice(0, 8).map((_, i) => (
          <div key={i} className="h-[3%] w-full rounded bg-rule" />
        ))}
        <div className="ml-auto h-[6%] w-1/3 rounded bg-pen-ring" />
      </div>
    </div>
  );
}
