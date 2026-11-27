/**
 * Bracketed text in a typed list ("Rice 2 bags (25kg)", "Oil (1 l) 135") is usually the pack size,
 * not a correction of the quantity. Per line: when the text outside the brackets already holds a
 * quantity, bracketed groups that hold a quantity are dropped; every other bracket is unwrapped, so
 * "Rice (25kg)" still reads as 25 kg and "Dal (toor) 2" keeps the word "toor".
 */
import { findQuantityPhrases, quantityTokens } from "./parse-quantity";

const BRACKETED = /\(([^()]*)\)|\[([^[\]]*)\]|\{([^{}]*)\}/g;

const hasQuantity = (text: string): boolean =>
  findQuantityPhrases(quantityTokens(text)).some((phrase) => phrase.qty !== null);

function dropInLine(line: string): string {
  if (!/[([{]/.test(line)) return line;
  const outside = line.replace(BRACKETED, " ");
  const quantityOutside = hasQuantity(outside);
  return line.replace(BRACKETED, (_whole, round?: string, square?: string, curly?: string) => {
    const inner = round ?? square ?? curly ?? "";
    return quantityOutside && hasQuantity(inner) ? " " : ` ${inner} `;
  });
}

/** Removes bracketed pack sizes from each line of `text` (see the module comment). */
export function dropPackSizes(text: string): string {
  return text
    .split(/(\r?\n)/)
    .map((part) => (part === "\n" || part === "\r\n" ? part : dropInLine(part)))
    .join("");
}
