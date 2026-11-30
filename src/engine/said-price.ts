/**
 * A price said inside the order ("maida ara kilo 80 rupees", "oil 3, packet ki 1000"). The said
 * price always wins over the saved rate list, since prices differ per buyer and per day; the saved
 * rate is only a reference that raises the yellow `rate_check` mark when the said number looks off.
 * Providers copy the number as spoken; every rupee worked out from it is worked out here.
 *
 * A said price is "₹paise for forQty". Read per unit, it is the rate. Read for the line, it is the
 * amount for `forQtyMilli` (the quantity said with it), scaled to the line's current quantity. The
 * said number is kept as said on the line and never rewritten.
 */
import {
  amountForQty,
  gramAmountAtKiloRate,
  gramRateFromKiloRate,
  kiloRateFromGramRate,
  lineAmountPaise,
  rateForAmount,
  rateMultiple,
} from "@/lib/money";
import { PRICE_FLAGS, sortFlags } from "./flags";
import {
  MAX_SAID_PAISE,
  SAID_RATE_MULTIPLE,
  type AppliedSaidPrice,
  type DraftLine,
  type LineFlag,
  type SaidPrice,
  type SaidRead,
  type Unit,
} from "./types";

const ONE = 1000;
const MISMATCH: readonly LineFlag[] = ["rate_missing", "rate_check"];

/** The quantity and unit of the line a said price is applied to. */
export interface SaidPriceLine {
  qtyMilli: number;
  unit: Unit;
}

/** What a said price makes of its line: rate, amount, the price as applied, and its price flags. */
export interface SaidPricing {
  /** Null when the price was said per a unit the line is not in ("rice 2 kg, packet ki 1000"). */
  ratePaise: number | null;
  amountPaise: number;
  saidPrice: AppliedSaidPrice;
  /** Replaces the list-price flags (`rate_missing`, `rate_old`) for the line. */
  flags: LineFlag[];
}

/** A whole number of paise above zero and at most `MAX_SAID_PAISE`; anything else is ignored. */
export function isUsableSaidPrice(price: SaidPrice): boolean {
  return Number.isInteger(price.paise) && price.paise > 0 && price.paise <= MAX_SAID_PAISE;
}

/** A quantity to scale from: above zero, else none. */
const positive = (qtyMilli: number | null | undefined): number | null =>
  qtyMilli !== null && qtyMilli !== undefined && qtyMilli > 0 ? qtyMilli : null;

/**
 * How a price is read when nobody forced it. A worded price is read as worded. An unworded one is
 * the amount for the quantity said with it ("maida ara kilo 80": ₹80 for the half kilo) unless it
 * carries its own unit, came with no quantity (or 0) or with exactly 1: then it is the rate per unit.
 * A unit that only repeats the quantity's ("0.5 kg ₹80" reported with the price marked kg) is not
 * the price's own: `buildDraft` drops it before the price gets here.
 */
export function defaultSaidRead(price: SaidPrice, forQtyMilli: number | null): SaidRead {
  if (price.basis !== "unsaid") return price.basis;
  const forQty = positive(forQtyMilli);
  return price.unit === null && forQty !== null && forQty !== ONE ? "line" : "unit";
}

/**
 * Rate and amount of an applied price at the line's quantity, or null when it cannot apply. A line
 * read costs `paise` for `forQtyMilli`, scaled to the quantity; its rate is worked out from the said
 * pair, so it does not drift as the quantity changes. A unit read is the rate in the line's unit,
 * kilos and grams converted exactly; any other unit pair does not apply.
 */
function priceAt(
  said: AppliedSaidPrice,
  line: SaidPriceLine,
): { ratePaise: number; amountPaise: number } | null {
  if (said.read === "line") {
    const forQty = positive(said.forQtyMilli) ?? positive(line.qtyMilli);
    const ratePaise = forQty === null ? null : rateForAmount(said.paise, forQty);
    if (forQty === null || ratePaise === null) return null;
    return { ratePaise, amountPaise: amountForQty(said.paise, forQty, line.qtyMilli) };
  }
  const per = said.unit ?? line.unit;
  if (per === line.unit)
    return { ratePaise: said.paise, amountPaise: lineAmountPaise(line.qtyMilli, said.paise) };
  if (per === "kg" && line.unit === "g") {
    return {
      ratePaise: gramRateFromKiloRate(said.paise),
      amountPaise: gramAmountAtKiloRate(line.qtyMilli, said.paise),
    };
  }
  if (per === "g" && line.unit === "kg") {
    const ratePaise = kiloRateFromGramRate(said.paise);
    return { ratePaise, amountPaise: lineAmountPaise(line.qtyMilli, ratePaise) };
  }
  return null;
}

/**
 * Applies a said price to its line.
 * - `forQtyMilli`: the quantity said together with the price, in the line's unit, or null.
 * - `referenceRatePaise`: the saved rate (buyer's, else shop's) for the item in the line's unit, or null.
 * - `read`: only when the retailer forced the reading by hand. A forced reading is never marked
 *   `rate_check` unless it cannot be applied.
 *
 * A "line" reading needs a quantity: with none said it is the price of the line's quantity, which
 * is then stored as `forQtyMilli`; with a quantity of 0 it falls back to the per-unit reading.
 * `rate_check` is raised when the applied rate is more than `SAID_RATE_MULTIPLE` times above or
 * below the reference, or when an unworded price fits the reference better read the other way. A
 * per-unit price in a unit the line is not in gives no rate, `rate_missing` and `rate_check`, and
 * still comes back as `saidPrice` so the retailer sees what was said.
 */
export function applySaidPrice(
  price: SaidPrice,
  forQtyMilli: number | null,
  line: SaidPriceLine,
  referenceRatePaise: number | null,
  read?: SaidRead,
): SaidPricing {
  const said = positive(forQtyMilli);
  const lineFor = said ?? positive(line.qtyMilli);
  const wanted = read ?? defaultSaidRead(price, said);
  const applied: SaidRead = wanted === "line" && lineFor === null ? "unit" : wanted;
  const saidPrice: AppliedSaidPrice = {
    paise: price.paise,
    basis: price.basis,
    unit: price.unit,
    read: applied,
    forQtyMilli: applied === "line" ? lineFor : said,
  };
  const priced = priceAt(saidPrice, line);
  if (!priced) return { ratePaise: null, amountPaise: 0, saidPrice, flags: [...MISMATCH] };

  let check = false;
  if (read === undefined && referenceRatePaise !== null && referenceRatePaise > 0) {
    const off = rateMultiple(priced.ratePaise, referenceRatePaise);
    const ambiguous = price.basis === "unsaid" && price.unit === null && lineFor !== null && lineFor !== ONE;
    const other = ambiguous
      ? priceAt({ ...saidPrice, read: applied === "line" ? "unit" : "line", forQtyMilli: lineFor }, line)
      : null;
    check =
      off > SAID_RATE_MULTIPLE || (other !== null && rateMultiple(other.ratePaise, referenceRatePaise) < off);
  }
  return { ...priced, saidPrice, flags: check ? ["rate_check"] : [] };
}

/** The line without its said price, for when the retailer sets the rate himself. */
export function dropSaidPrice(line: DraftLine): DraftLine {
  const copy = { ...line };
  delete copy.saidPrice;
  return copy;
}

/**
 * A said-price line at a quantity in its own unit (the same quantity included). `saidPrice` stays
 * as said; rate and amount are worked out again from it ("₹50 for 300 g" at 600 g is ₹100), so a
 * restated quantity changes nothing. `rate_missing` and `rate_check` are recomputed: the mismatch
 * pair when the price cannot apply, else a `rate_check` from the saved-rate comparison is kept (it
 * does not depend on the quantity). Other flags are left to the caller (`reviewLine`).
 * A line with no said price only gets the quantity and its amount at the same rate.
 * `priceLines` runs every said-price line through this.
 */
export function withSaidQty(line: DraftLine, qtyMilli: number): DraftLine {
  if (!line.saidPrice) return { ...line, qtyMilli, amountPaise: lineAmountPaise(qtyMilli, line.ratePaise) };
  const priced = priceAt(line.saidPrice, { qtyMilli, unit: line.unit });
  const compared = line.flags.includes("rate_check") && !line.flags.includes("rate_missing");
  const priceFlags: readonly LineFlag[] = priced ? (compared ? ["rate_check"] : []) : MISMATCH;
  return {
    ...line,
    qtyMilli,
    ratePaise: priced?.ratePaise ?? null,
    amountPaise: priced?.amountPaise ?? 0,
    flags: sortFlags([...line.flags.filter((flag) => !PRICE_FLAGS.includes(flag)), ...priceFlags]),
  };
}

/**
 * The retailer's flip between "price per unit" and "price for the quantity said" on a said-price
 * line. The "line" reading is the price of `forQtyMilli`, or of the current quantity when none was
 * said. Rate, amount, `saidPrice.read` and the price flags follow the new reading; a forced reading
 * gets no `rate_check` from the saved rate. Forcing "line" on a per-unit price whose unit does not
 * fit the line clears the mismatch flags too: the retailer has said what the number is for.
 * Run `reviewLine` afterwards, since the amount may change. A line with no said price is returned as is.
 */
export function flipSaidRead(line: DraftLine, read: SaidRead): DraftLine {
  if (!line.saidPrice) return line;
  const { paise, basis, unit, forQtyMilli } = line.saidPrice;
  const said = applySaidPrice({ paise, basis, unit }, forQtyMilli, line, null, read);
  return {
    ...line,
    ratePaise: said.ratePaise,
    amountPaise: said.amountPaise,
    saidPrice: said.saidPrice,
    flags: sortFlags([...line.flags.filter((flag) => !PRICE_FLAGS.includes(flag)), ...said.flags]),
  };
}
