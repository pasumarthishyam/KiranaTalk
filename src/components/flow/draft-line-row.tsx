"use client";

import { Clock } from "lucide-react";
import type { CSSProperties, Ref } from "react";
import { Chip, cx } from "@/components/ui";
import type { Lang } from "@/engine/types";
import { translate } from "@/i18n";
import { useT } from "@/i18n/client";
import type { OrderLineDTO } from "@/lib/api-types";
import { formatPaise, formatQty, formatRupees } from "@/lib/money";
import { fillNum, saidReadingText, type SaidReadingKeys } from "./text";

export type RowMark = "changed" | "attention" | null;

/** "₹160 per kg said": a per-unit said price shown in the unit it was said in. */
const SAID_TAG_KEYS: SaidReadingKeys = { forQty: "draft.saidPerUnitTag", perUnit: "draft.saidPerUnitTag" };

interface DraftLineRowProps {
  line: OrderLineDTO;
  /** The language the order was spoken in: the item's name and its unit are written in it. */
  listLang: Lang;
  /** Opens the line sheet; absent on a read-only (sent) order. */
  onOpen?: () => void;
  /** Flash after a change ("changed", pen wash) or to point at a problem ("attention", stamp). */
  mark: RowMark;
  /** Arrival: this row writes itself in after the given delay. */
  arrivalDelayMs: number | null;
  ref?: Ref<HTMLLIElement>;
}

/**
 * One ruled line of a draft bill, with its marks: unclear, not in the list, changed, usual
 * quantity, rate problems.
 */
export function DraftLineRow({ line, listLang, onOpen, mark, arrivalDelayMs, ref }: DraftLineRowProps) {
  const t = useT();
  const unmatched = line.itemId === null;
  const unclear = line.flags.includes("unclear");
  const rateMissing = line.ratePaise === null || line.flags.includes("rate_missing");
  const rateOld = line.flags.includes("rate_old");
  const unit = translate(listLang, `units.${line.unit}`);
  const said = line.saidPrice;
  // A said price that applied: per unit it reads as the rate, for the line it reads as the amount
  // said (the per-unit rate worked out from it may not multiply back exactly, so it is not shown).
  const saidApplied = said !== null && !rateMissing;
  // Said per another unit ("₹160 a kilo" on a gram line): shown as said, not as ₹0.16 a gram.
  const saidOtherUnit = saidApplied && said.read === "unit" && said.unit !== null && said.unit !== line.unit;
  /** The said price stands in for "× rate" on the row. */
  const saidInstead = saidApplied && (said.read === "line" || saidOtherUnit);
  // A sent bill is settled: the price check is for the draft only.
  const priceCheck = onOpen !== undefined && line.flags.includes("rate_check");
  // Highlighted like an unclear line: a said price far off the rate list, or one that did not apply.
  const marked = unclear || priceCheck;
  const priceNote =
    said === null || onOpen === undefined
      ? null
      : !saidApplied
        ? saidReadingText(t, said, line, { forQty: "draft.saidUnapplied", perUnit: "draft.saidUnapplied" })
        : priceCheck
          ? saidReadingText(t, said, line, {
              forQty: "draft.checkPriceForQty",
              perUnit: "draft.checkPricePerUnit",
            })
          : null;

  const style: CSSProperties | undefined =
    arrivalDelayMs === null ? undefined : { animationDelay: `${arrivalDelayMs}ms` };

  // A line with no item is not in the shop's list: its name stays as said ("oil box") and its
  // rate is typed on this bill, like any other line's.
  const body = (
    <>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span
          lang={unmatched ? undefined : listLang}
          className="break-words text-item font-semibold text-ink"
        >
          {line.name}
        </span>
        {unclear && !unmatched ? (
          <span className="break-words text-caption font-medium text-marker-ink">
            {t("draft.heardQuote", { text: line.heardText })}
          </span>
        ) : null}
        {unmatched ? <Chip className="self-start">{t("draft.notInList")}</Chip> : null}
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-caption text-ink-soft">
          <span lang={listLang}>
            <span className="num">{formatQty(line.qtyMilli)}</span> {unit}
          </span>
          {line.flags.includes("changed") && line.usualQtyMilli !== null ? (
            <Chip tone="changed">{fillNum(t, "draft.usually", { qty: formatQty(line.usualQtyMilli) })}</Chip>
          ) : null}
          {line.flags.includes("qty_assumed") ? <Chip>{t("draft.usualQty")}</Chip> : null}
          {saidInstead ? (
            <Chip tone="changed">
              {said.read === "line"
                ? fillNum(t, "draft.saidAmount", { price: formatRupees(said.paise) })
                : saidReadingText(t, said, line, SAID_TAG_KEYS)}
            </Chip>
          ) : (
            <span aria-hidden>×</span>
          )}
          {saidInstead ? null : rateMissing ? (
            <Chip tone="rate">{t("draft.rateMissing")}</Chip>
          ) : rateOld ? (
            <Chip tone="rate" icon={Clock}>
              <span className="num">{formatRupees(line.ratePaise ?? 0)}</span> {t("draft.oldRate")}
            </Chip>
          ) : (
            <span className="num">{formatRupees(line.ratePaise ?? 0)}</span>
          )}
          {saidApplied && !saidInstead ? <Chip tone="changed">{t("draft.saidTag")}</Chip> : null}
        </span>
        {priceNote ? (
          <span className="break-words text-caption font-medium text-marker-ink">{priceNote}</span>
        ) : null}
      </span>
      <span className="num shrink-0 pt-0.5 text-right text-item font-semibold text-ink">
        {rateMissing ? "—" : formatPaise(line.amountPaise)}
      </span>
    </>
  );

  const rowClasses = cx(
    "flex min-h-16 w-full items-start gap-3 px-4 py-3 text-left transition-[background-color,box-shadow] duration-700 ease-pen",
    mark === "attention" && "bg-stamp-wash shadow-[inset_0_0_0_2px_var(--color-stamp)]",
    mark === "changed" && "bg-pen-wash",
    mark === null && marked && "bg-marker",
  );

  return (
    <li
      ref={ref}
      style={style}
      className={cx("scroll-my-28", arrivalDelayMs !== null && "motion-safe:animate-line-in")}
    >
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className={cx(
            rowClasses,
            "cursor-pointer focus-visible:outline-offset-[-2px]",
            mark === null && !marked && "hover:bg-paper active:bg-paper-deep",
          )}
        >
          {body}
        </button>
      ) : (
        <div className={rowClasses}>{body}</div>
      )}
    </li>
  );
}
