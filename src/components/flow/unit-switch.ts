import type { Unit } from "@/engine/types";

/** Grams per kilo: switching between the two keeps the weight, so 8 kg becomes 8000 g. */
const GRAMS_PER_KG = 1000;

/**
 * The line sheet's quantity (integer thousandths) after its unit switches from `from` to `to`: the
 * same weight where the two convert (kg and g), otherwise the same number. Never below one
 * thousandth, since the server takes positive quantities only.
 */
export function convertQty(qtyMilli: number, from: Unit, to: Unit): number {
  if (from === "kg" && to === "g") return qtyMilli * GRAMS_PER_KG;
  if (from === "g" && to === "kg") return Math.max(1, Math.round(qtyMilli / GRAMS_PER_KG));
  return qtyMilli;
}
