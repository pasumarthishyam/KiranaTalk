"use client";

import { List } from "lucide-react";
import { useRef, useState } from "react";
import { parseRupees, rateFieldText } from "@/components/shared/rupees";
import { UnitPicker } from "@/components/shared/unit-picker";
import { failureText } from "@/components/shared/voice";
import {
  Banner,
  Button,
  NumberField,
  QtyStepper,
  Segmented,
  Sheet,
  TextField,
  type QtyStep,
} from "@/components/ui";
import { MAX_LINE_NAME } from "@/engine/line";
import { flipSaidRead } from "@/engine/said-price";
import type { DraftLine, SaidRead, Unit } from "@/engine/types";
import { useT } from "@/i18n/client";
import { api } from "@/lib/api-client";
import type { ItemDTO, LineEdit, OrderDTO, OrderLineDTO } from "@/lib/api-types";
import type { VoiceMode } from "@/voice/use-voice-input";
import { ItemPicker } from "./item-picker";
import { saidReadingText, type SaidReadingKeys } from "./text";
import { convertQty } from "./unit-switch";

const SAID_KEYS: SaidReadingKeys = { forQty: "draft.saidForQty", perUnit: "draft.saidPerUnit" };

/** A draft line as the engine takes it, for working out a said price's other reading here. */
function toDraftLine(line: OrderLineDTO): DraftLine {
  return {
    itemId: line.itemId,
    heardText: line.heardText,
    qtyMilli: line.qtyMilli,
    unit: line.unit,
    ratePaise: line.ratePaise,
    amountPaise: line.amountPaise,
    confidence: line.confidence,
    flags: line.flags,
    usualQtyMilli: line.usualQtyMilli,
    position: line.position,
    ...(line.saidPrice ? { saidPrice: line.saidPrice } : {}),
  };
}

export type LineTarget = { mode: "edit"; line: OrderLineDTO } | { mode: "add" };

interface LineSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: LineTarget;
  order: OrderDTO;
  /** The app's capture mode, for the item search mic. */
  voiceMode: VoiceMode;
  /** The draft after the edit, as the server priced it. */
  onSaved: (order: OrderDTO) => void;
}

type UpdateEdit = Extract<LineEdit, { op: "update" }>;
type Pending = "done" | "remove" | "not_available";
/** An item from the shop's list, or one kept as said ("oil box"), named in `name`. */
type Chosen = { kind: "listed"; id: number; name: string } | { kind: "unlisted" };

const STEPS: Record<Unit, QtyStep> = {
  kg: 250,
  l: 250,
  g: 50_000,
  packet: 1000,
  bag: 1000,
  dozen: 1000,
  piece: 1000,
};

/**
 * Edits one draft line (or adds one): the item, the quantity and unit, the rate and who the rate
 * is for, or takes it off the bill. An item not in the shop's list keeps its name as said (editable)
 * and takes a rate for this bill only. Done sends one edit; the server prices it and answers with
 * the whole draft. Mount with a fresh `key` per opening so its fields start from the line.
 */
export function LineSheet({ open, onOpenChange, target, order, voiceMode, onSaved }: LineSheetProps) {
  const t = useT();
  const line = target.mode === "edit" ? target.line : null;
  const lineUnlisted = line !== null && line.itemId === null;
  const initialRate = rateFieldText(line?.ratePaise ?? null);
  const rateRef = useRef<HTMLInputElement>(null);

  const [view, setView] = useState<"details" | "picker">(line ? "details" : "picker");
  const [item, setItem] = useState<Chosen | null>(
    line === null
      ? null
      : line.itemId === null
        ? { kind: "unlisted" }
        : { kind: "listed", id: line.itemId, name: line.name },
  );
  const [name, setName] = useState(line !== null && line.itemId === null ? line.name : "");
  const [qtyMilli, setQtyMilli] = useState(line && line.qtyMilli > 0 ? line.qtyMilli : 1000);
  const [unit, setUnit] = useState<Unit>(line?.unit ?? "kg");
  const [rateText, setRateText] = useState(initialRate);
  const [scope, setScope] = useState<"buyer" | "shop">(order.buyer ? "buyer" : "shop");
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showRateError, setShowRateError] = useState(false);

  // A price said in the order: how it is read can be switched here. A line not in the list that
  // carries one keeps it, in its own unit, when its item is chosen (the price was said for what he
  // meant).
  const said = line?.saidPrice ?? null;
  const saidOnUnlisted = said !== null && lineUnlisted;
  const [saidRead, setSaidRead] = useState(said?.read ?? null);
  /** The rate the line has under a reading of its said price, worked out as the server does. */
  const readingRate = (read: SaidRead | null): number | null => {
    if (!line || !said || read === null || read === said.read) return line?.ratePaise ?? null;
    return flipSaidRead(toDraftLine(line), read).ratePaise;
  };
  const shownRatePaise = readingRate(saidRead);
  const shownRate = rateFieldText(shownRatePaise);

  const unlisted = item?.kind === "unlisted";
  // Spoken or searched words can run long; the line keeps the first MAX_LINE_NAME characters.
  const trimmedName = name.trim().slice(0, MAX_LINE_NAME).trim();
  const itemChanged = item?.kind === "listed" && item.id !== (line?.itemId ?? null);
  /** A listed line now kept as said: its old rate was the listed item's. */
  const madeUnlisted = unlisted && line !== null && !lineUnlisted;
  /** Kept as said under a new name, or a listed line turned into one kept as said. */
  const nameChanged = unlisted && line !== null && (madeUnlisted || trimmedName !== line.name);
  /** Another item for a listed line, or a listed line now kept as said: its old rate (and said price) no longer apply. */
  const itemReprices = (itemChanged && !saidOnUnlisted) || madeUnlisted;
  // In another item or unit the line's old rate no longer applies, so any rate typed is a new one
  // (even the same number: ₹150 per g after ₹150 per kg).
  const repriced = itemReprices || unit !== line?.unit;
  const rateEntered = rateText.trim() !== "" && (repriced || rateText.trim() !== shownRate);
  const parsedRate = rateEntered ? parseRupees(rateText) : null;
  const ratePaise = parsedRate ?? null;
  const rateInvalid = rateEntered && ratePaise === null;
  const rateChanged = ratePaise !== null && (repriced || ratePaise !== shownRatePaise);

  // The said price stays while the unit (and a known line's item) stays and no rate is typed; the
  // server drops it otherwise.
  const saidKept = said !== null && unit === line?.unit && !itemReprices && !rateChanged;
  // Both readings mean the same when the price was said for exactly one of the line's own unit.
  const readingsDiffer =
    said !== null &&
    line !== null &&
    ((said.forQtyMilli ?? line.qtyMilli) !== 1000 || (said.unit ?? line.unit) !== line.unit);

  const chooseRead = (read: SaidRead) => {
    setSaidRead(read);
    // The rate box shows what this reading makes the rate, so the two always agree.
    setRateText(rateFieldText(readingRate(read)));
    setShowRateError(false);
  };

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
    if (pending || item === null || (unlisted && trimmedName === "")) return;
    if (rateInvalid) {
      setShowRateError(true);
      return;
    }
    if (target.mode === "add") {
      void submit(
        [
          item.kind === "listed"
            ? { op: "add", itemId: item.id, qtyMilli, unit }
            : { op: "addUnlisted", name: trimmedName, qtyMilli, unit, ratePaise },
        ],
        "done",
      );
      return;
    }
    if (!line) return;
    const edit: UpdateEdit = { op: "update", lineId: line.id };
    if (itemChanged && item.kind === "listed") edit.itemId = item.id;
    if (nameChanged) edit.name = trimmedName;
    if (qtyMilli !== line.qtyMilli) edit.qtyMilli = qtyMilli;
    if (unit !== line.unit) edit.unit = unit;
    if (rateChanged && ratePaise !== null) {
      edit.ratePaise = ratePaise;
      // A rate for an item kept as said is for this bill only; there is no list entry to save.
      if (!unlisted) edit.rateScope = order.buyer ? scope : "shop";
    }
    if (saidKept && saidRead !== null && saidRead !== said.read) edit.saidRead = saidRead;
    if (Object.keys(edit).length === 2) {
      onOpenChange(false);
      return;
    }
    void submit([edit], "done");
  };

  // A rate belongs to its unit: in another unit the field empties (back on the line's own item and
  // unit it shows the line's rate again), and Done leaves pricing to the rate list for that unit
  // instead of showing "₹150 / g".
  const changeUnit = (next: Unit) => {
    if (next === unit) return;
    setQtyMilli((current) => convertQty(current, unit, next));
    setUnit(next);
    // Back in the line's own unit, the rate of the reading chosen above.
    setRateText(!itemReprices && next === line?.unit ? shownRate : "");
    setShowRateError(false);
  };

  const pick = (picked: ItemDTO) => {
    setItem({ kind: "listed", id: picked.id, name: picked.name });
    // The line's own item again changes nothing (its unit and rate stay together); another item
    // starts in its own unit with no rate typed. An unknown line with a said price keeps its unit
    // and price: the server keeps the price as long as no unit is sent.
    if (picked.id !== line?.itemId && !saidOnUnlisted) {
      setUnit(picked.defaultUnit);
      setRateText("");
    }
    setView("details");
  };

  /** Keeps the words searched for as the item, for something not in the shop's list. */
  const keep = (words: string) => {
    setItem({ kind: "unlisted" });
    setName(words);
    // A listed item's rate is not this one's; a line already kept as said keeps its own rate.
    setRateText(lineUnlisted && unit === line?.unit ? shownRate : "");
    setShowRateError(false);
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
        disabled={
          (pending !== null && pending !== "done") || item === null || (unlisted && trimmedName === "")
        }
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
      // Opened on a line with no rate, the rate is the one thing to type: open the keypad on it.
      initialFocus={line !== null && line.ratePaise === null ? rateRef : undefined}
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
          heard={line !== null && line.itemId === null ? line.heardText || line.name : null}
          selectedId={item?.kind === "listed" ? item.id : null}
          voiceMode={voiceMode}
          onPick={pick}
          onKeep={keep}
        />
      ) : (
        <div className="flex flex-col gap-6">
          {unlisted ? (
            <div className="flex flex-col gap-1">
              <TextField
                label={t("draft.itemName")}
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={MAX_LINE_NAME}
                autoComplete="off"
                enterKeyHint="done"
                hint={t("draft.notInList")}
              />
              <Button
                variant="ghost"
                icon={List}
                onClick={() => setView("picker")}
                className="-ml-3 self-start"
              >
                {t("draft.chooseFromList")}
              </Button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-control border border-rule bg-paper px-4 py-2">
              <div className="min-w-0 py-1">
                <p className="text-caption text-ink-mute">{t("draft.item")}</p>
                <p className="break-words text-item font-semibold text-ink">
                  {item?.kind === "listed" ? item.name : line?.name}
                </p>
              </div>
              <Button variant="ghost" onClick={() => setView("picker")} className="-mr-3 shrink-0">
                {t("draft.changeItem")}
              </Button>
            </div>
          )}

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

          {line && said && saidKept && readingsDiffer && saidRead !== null ? (
            <div className="flex flex-col gap-2">
              <p className="text-body font-medium text-ink">{t("draft.saidReading")}</p>
              <Segmented
                aria-label={t("draft.saidReading")}
                value={saidRead}
                onChange={chooseRead}
                options={(["line", "unit"] as const).map((read) => ({
                  value: read,
                  label: saidReadingText(t, said, line, SAID_KEYS, read),
                }))}
              />
            </div>
          ) : null}

          {target.mode === "edit" || unlisted ? (
            <div className="flex flex-col gap-3">
              <NumberField
                ref={rateRef}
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
                  saidKept && !rateEntered
                    ? t("draft.rateSaid")
                    : unlisted
                      ? t("draft.rateThisBill")
                      : repriced && rateText.trim() === ""
                        ? t("draft.rateAuto")
                        : undefined
                }
              />
              {rateChanged && order.buyer && !unlisted ? (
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
