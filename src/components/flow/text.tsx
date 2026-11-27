import type { ReactNode } from "react";
import type { MessageKey, Translator } from "@/i18n";

const MARK = "\u0000";

/**
 * Translates `key` and sets every value in `vars` in the `num` face (tabular Latin figures),
 * leaving the surrounding words in the script's own font. For counts, amounts and quantities.
 */
export function fillNum(t: Translator, key: MessageKey, vars: Record<string, string | number>): ReactNode {
  const names = Object.keys(vars);
  const marks = Object.fromEntries(names.map((name, index) => [name, `${MARK}${index}${MARK}`]));
  return t(key, marks)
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
