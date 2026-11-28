import type { ReactNode } from "react";
import type { AppliedSaidPrice, SaidRead, Unit } from "@/engine/types";
import type { MessageKey, Translator } from "@/i18n";
import { formatQty, formatRupees } from "@/lib/money";

const MARK = "\u0000";

/**
 * Translates `key` and sets every value in `vars` in the `num` face (tabular Latin figures),
 * leaving the surrounding words in the script's own font. For counts, amounts and quantities.
 * `words` fills placeholders that stay in the script's own font (a unit name, say).
 */
export function fillNum(
  t: Translator,
  key: MessageKey,
  vars: Record<string, string | number>,
  words: Record<string, string> = {},
): ReactNode {
  const names = Object.keys(vars);
  const marks = Object.fromEntries(names.map((name, index) => [name, `${MARK}${index}${MARK}`]));
  return t(key, { ...words, ...marks })
    .split(MARK)
    .map((part, index) => {
      if (index % 2 === 0) return part;
      const name = names[Number(part)];
      return (
        <span key={index} className="num">
          {name === undefined ? "" : vars[name]}
        </span>
      );
    });
}

/** The two ways to read a said price, as the copy keys that spell them out. */
export type SaidReadingKeys = { forQty: MessageKey; perUnit: MessageKey };

/**
 * A said price spelt out in one reading: "₹80 for 0.5 kg" (read for the quantity said) or "₹80 per
 * kg" (read per unit). `line` is the draft line it sits on; `read` defaults to the line's reading.
 */
export function saidReadingText(
  t: Translator,
  said: AppliedSaidPrice,
  line: { qtyMilli: number; unit: Unit },
  keys: SaidReadingKeys,
  read: SaidRead = said.read,
): ReactNode {
  const price = formatRupees(said.paise);
  if (read === "line") {
    const qty = formatQty(said.forQtyMilli ?? line.qtyMilli);
    return fillNum(t, keys.forQty, { price, qty }, { unit: t(`units.${line.unit}`) });
  }
  return fillNum(t, keys.perUnit, { price }, { unit: t(`units.${said.unit ?? line.unit}`) });
}

/** "9 items" / "1 item", with the number in the `num` face. */
export function countText(t: Translator, n: number, one: MessageKey, many: MessageKey): ReactNode {
  return fillNum(t, n === 1 ? one : many, { n });
}

const timeFormat = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
  timeZone: "Asia/Kolkata",
});

/** 1764312300000 -> "4:05 pm", in shop time (IST), Western digits. */
export function formatTime(ms: number): string {
  return timeFormat.format(new Date(ms));
}
