"use client";

import { useState } from "react";
import { parseRupees, rateFieldText } from "@/components/shared/rupees";
import { UnitPicker } from "@/components/shared/unit-picker";
import { failureText } from "@/components/shared/voice";
import { Banner, Button, NumberField, QtyStepper, Segmented, Sheet, type QtyStep } from "@/components/ui";
import type { Unit } from "@/engine/types";
import { useT } from "@/i18n/client";
import { api } from "@/lib/api-client";
import type { ItemDTO, LineEdit, OrderDTO, OrderLineDTO } from "@/lib/api-types";
import { ItemPicker } from "./item-picker";

export type LineTarget = { mode: "edit"; line: OrderLineDTO } | { mode: "add" };

interface LineSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: LineTarget;
  order: OrderDTO;
  /** The draft after the edit, as the server priced it. */
  onSaved: (order: OrderDTO) => void;
}

type UpdateEdit = Extract<LineEdit, { op: "update" }>;
type Pending = "done" | "remove" | "not_available";

const STEPS: Record<Unit, QtyStep> = {
  kg: 250,
  l: 250,
  g: 50_000,
  packet: 1000,
  bag: 1000,
  dozen: 1000,
  piece: 1000,
};

/** Grams per kilo: switching between the two keeps the weight, so 8 kg becomes 8000 g. */
const GRAMS_PER_KG = 1000;

/** The same amount in another unit where the two convert (kg and g); otherwise the same number. */
function convertQty(qtyMilli: number, from: Unit, to: Unit): number {
  if (from === "kg" && to === "g") return qtyMilli * GRAMS_PER_KG;
  if (from === "g" && to === "kg") return Math.max(1, Math.round(qtyMilli / GRAMS_PER_KG));
  return qtyMilli;
}

/**
 * Edits one draft line (or adds one): the item, the quantity and unit, the rate and who the rate
 * is for, or takes it off the bill. Done sends one edit; the server prices it and answers with the
 * whole draft. Mount with a fresh `key` per opening so its fields start from the line.
 */
export function LineSheet({ open, onOpenChange, target, order, onSaved }: LineSheetProps) {
  const t = useT();
  const line = target.mode === "edit" ? target.line : null;
  const initialRate = rateFieldText(line?.ratePaise ?? null);

  const [view, setView] = useState<"details" | "picker">(line?.itemId != null ? "details" : "picker");
  const [item, setItem] = useState<{ id: number; name: string } | null>(
    line?.itemId != null ? { id: line.itemId, name: line.name } : null,
  );
  const [qtyMilli, setQtyMilli] = useState(line && line.qtyMilli > 0 ? line.qtyMilli : 1000);
  const [unit, setUnit] = useState<Unit>(line?.unit ?? "kg");
  const [rateText, setRateText] = useState(initialRate);
  const [scope, setScope] = useState<"buyer" | "shop">(order.buyer ? "buyer" : "shop");
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showRateError, setShowRateError] = useState(false);

  const itemChanged = item !== null && item.id !== (line?.itemId ?? null);
  const rateEntered = rateText.trim() !== "" && (itemChanged || rateText.trim() !== initialRate);
  const parsedRate = rateEntered ? parseRupees(rateText) : null;
  const ratePaise = parsedRate ?? null;
  const rateInvalid = rateEntered && ratePaise === null;
  const rateChanged = ratePaise !== null && (itemChanged || ratePaise !== line?.ratePaise);

  const submit = async (edits: LineEdit[], kind: Pending) => {
    setPending(kind);
    setError(null);
    const result = await api.editLines(order.id, edits);
    if (!result.ok) {
      setPending(null);
      setError(failureText(t, result));
      return;
    }
    onSaved(result.data);
  };

  const done = () => {
    if (pending) return;
    if (target.mode === "add") {
      if (item) void submit([{ op: "add", itemId: item.id, qtyMilli, unit }], "done");
      return;
    }
    if (!line) return;
    if (rateInvalid) {
      setShowRateError(true);
      return;
    }
    const edit: UpdateEdit = { op: "update", lineId: line.id };
    if (itemChanged && item) edit.itemId = item.id;
    if (qtyMilli !== line.qtyMilli) edit.qtyMilli = qtyMilli;
    if (unit !== line.unit) edit.unit = unit;
    if (rateChanged && ratePaise !== null) {
      edit.ratePaise = ratePaise;
      edit.rateScope = order.buyer ? scope : "shop";
    }
    if (Object.keys(edit).length === 2) {
      onOpenChange(false);
      return;
    }
    void submit([edit], "done");
  };

  // A rate belongs to its unit: in another unit the field empties, and Done leaves pricing to the
  // rate list for that unit instead of showing "₹150 / g".
  const changeUnit = (next: Unit) => {
    if (next === unit) return;
    setQtyMilli((current) => convertQty(current, unit, next));
    setUnit(next);
    if (!itemChanged) setRateText(next === line?.unit ? initialRate : "");
    setShowRateError(false);
  };

  const pick = (picked: ItemDTO) => {
    setItem({ id: picked.id, name: picked.name });
    setUnit(picked.defaultUnit);
    if (picked.id !== line?.itemId) setRateText("");
    setView("details");
  };

  // The item's name is in the Item card right below, so the title names the task instead.
  const title =
    view === "picker"
      ? t("draft.pickerTitle")
      : target.mode === "add"
        ? t("draft.lineTitleAdd")
        : t("draft.lineTitleEdit");

  const actions =
    view === "picker" ? (
      item ? (
        <Button variant="ghost" fullWidth onClick={() => setView("details")}>
          {t("common.cancel")}
        </Button>
      ) : line ? (
        // An unmatched line he cannot place: let him take it off the bill from here.
        <Button
          variant="secondary"
          fullWidth
          loading={pending === "remove"}
          onClick={() => void submit([{ op: "remove", lineId: line.id }], "remove")}
        >
          {t("common.remove")}
        </Button>
      ) : null
    ) : (
      <Button
        variant="primary"
        size="lg"
        fullWidth
        loading={pending === "done"}
        disabled={(pending !== null && pending !== "done") || item === null}
        onClick={done}
      >
        {t("common.done")}
      </Button>
    );

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next);
      }}
      title={title}
      closeLabel={t("common.close")}
      actions={actions}
      // The picker always takes the full sheet height, so the search field stays put while the
      // list loads, filters or comes back empty.
      className={view === "picker" ? "h-[92dvh]" : undefined}
    >
      {error ? (
        <Banner tone="error" className="mb-4">
          {error}
        </Banner>
      ) : null}
      {view === "picker" ? (
        <ItemPicker
          heard={line && line.itemId === null ? line.heardText || line.name : null}
          selectedId={item?.id ?? null}
          onPick={pick}
        />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between gap-3 rounded-control border border-rule bg-paper px-4 py-2">
            <div className="min-w-0 py-1">
              <p className="text-caption text-ink-mute">{t("draft.item")}</p>
              <p className="break-words text-item font-semibold text-ink">{item?.name ?? line?.name}</p>
            </div>
            <Button variant="ghost" onClick={() => setView("picker")} className="-mr-3 shrink-0">
              {t("draft.changeItem")}
            </Button>
          </div>

          <div className="flex flex-col gap-3">
            <p className="text-body font-medium text-ink">{t("draft.quantity")}</p>
            <QtyStepper
              valueMilli={qtyMilli}
              onChange={setQtyMilli}
              step={STEPS[unit]}
              unit={t(`units.${unit}`)}
              labels={{ decrease: t("draft.less"), increase: t("draft.more"), group: t("draft.quantity") }}
              className="self-start"
            />
            <UnitPicker label={t("draft.unit")} showLabel={false} value={unit} onChange={changeUnit} />
          </div>

          {target.mode === "edit" ? (
            <div className="flex flex-col gap-3">
              <NumberField
                label={t("draft.rate")}
                prefix="₹"
                suffix={t("draft.ratePer", { unit: t(`units.${unit}`) })}
                value={rateText}
                onChange={(event) => {
                  setRateText(event.target.value);
                  setShowRateError(false);
                }}
                error={showRateError && rateInvalid ? t("draft.rateInvalid") : undefined}
                hint={
                  (itemChanged || unit !== line?.unit) && rateText.trim() === ""
                    ? t("draft.rateAuto")
                    : undefined
                }
              />
              {rateChanged && order.buyer ? (
                <div className="flex flex-col gap-2">
                  <p className="text-body font-medium text-ink">{t("draft.rateScope")}</p>
                  <Segmented
                    aria-label={t("draft.rateScope")}
                    value={scope}
                    onChange={setScope}
                    options={[
                      { value: "buyer", label: t("draft.scopeBuyer") },
                      { value: "shop", label: t("draft.scopeShop") },
                    ]}
                  />
                </div>
              ) : null}
            </div>
          ) : null}

          {line ? (
            // Stacked: side by side, Telugu "అందుబాటులో లేదు" broke over two lines.
            <div className="flex flex-col gap-2">
              <Button
                variant="secondary"
                fullWidth
                loading={pending === "not_available"}
                disabled={pending !== null && pending !== "not_available"}
                onClick={() =>
                  void submit([{ op: "remove", lineId: line.id, notAvailable: true }], "not_available")
                }
              >
                {t("draft.notAvailableAction")}
              </Button>
              <Button
                variant="secondary"
                fullWidth
                loading={pending === "remove"}
                disabled={pending !== null && pending !== "remove"}
                onClick={() => void submit([{ op: "remove", lineId: line.id }], "remove")}
              >
                {t("common.remove")}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </Sheet>
  );
}
