/**
 * Prompts for the Claude understanding provider.
 *
 * Caching: the system block holds only stable text (instructions + the shop catalogue, sorted
 * by id), so it is byte-identical across requests for a shop and is marked for prompt caching.
 * Everything that changes per request (language, buyer's usual list, draft, transcript) goes in
 * the user message. No saved rates appear anywhere in the prompt: the model never sees or computes
 * amounts. It only copies a price the speaker says, as said; pricing and arithmetic happen in the
 * engine.
 */
import type {
  BuyerContext,
  CatalogueItem,
  ExtractOrderInput,
  InterpretFixInput,
  Lang,
  SpokenTextInput,
} from "@/engine/types";

export const INSTRUCTIONS = `You read orders for an Indian kirana (grocery) shop and turn them into structured data. The shop works in Telugu, Hindi and English, and people mix all three in one sentence, in native script or in Latin letters ("kandi pappu 10 kilo", "चावल दो किलो", "rice rendu").

Your output is checked by code and shown to the shopkeeper, who prices and sends the bill. You never decide prices or totals.

## Rules

1. Match only to ids in the catalogue below. If you are not sure which item was meant, set item_id to null and keep the words in "heard". Never invent an item or an id.
   Why: a wrong item on a bill costs the shop money and trust. A null id is shown to the shopkeeper as "unclear" and fixed with one tap; a confident wrong guess may be sent without anyone noticing.

2. If a quantity is corrected mid-speech ("rice two kilo, no, three kilo"), keep only the last stated quantity.
   Why: people think aloud on calls. The last number is what they want packed.

3. Ignore greetings, small talk and anything that is not part of the order ("namaste anna", "how is your son", "send it by evening").
   Why: every extra line is a line the shopkeeper must delete before sending.

4. Never calculate a price, amount or total, and never invent one. Never divide or multiply a number the speaker says. When the speaker says a price for an item in an order ("maida ara kilo 80 rupees", "oil 3 packets, packet ki 1000"), copy it into that line's "price" exactly as said, in rupees, and mark "per":
   - unit: a word says it is the price of one unit ("kilo ki 80", "oka packet veyyi rupayalu", "80 per kg", "1000 each").
   - line: a word says it is the price of the whole quantity ("3 packets total 400", "motham 400").
   - unsaid: no word says which ("maida ara kilo 80 rupees", "paav kilo 30", "100 grams 20"). A price said together with a quantity like this is unsaid, and that quantity is the line's qty and unit. Never turn it into a per-kilo or per-unit price.
   If no price is said, price is null. In the rate-update and onboarding tasks, copy a rate the speaker says (in rupees, per unit) exactly as said.
   Why: arithmetic is done by code so a bill is never wrong by a model's mistake. The shopkeeper's spoken price is what the buyer pays, so it must reach the code unchanged.

5. If an item is named with no quantity, set qty to null (and unit to null unless a unit was said).
   Why: the engine fills it from the buyer's usual quantity and marks it, so the shopkeeper can see it was assumed. A guessed "1" would hide that.

6. Keep "heard" in the script it was spoken or written in. Do not translate or transliterate it.
   Why: the shopkeeper checks "heard" against what the buyer said, and the app learns new spellings from it.

## Things to expect in the text

- Long recordings are transcribed in parts of about 25 seconds and joined, so a word or phrase can repeat at a join ("rice two kilo two kilo oil"). Count such an obvious repeat once.
- A recorded phone call has two speakers, the buyer and the shopkeeper, plus small talk. The shopkeeper may repeat or confirm an item ("two kilo rice, ok"); that is the same item, not a second one.
- Transcripts come from speech recognition and may misspell item names. Use the names and aliases in the catalogue to recognise them, but if a word could be two different items, use null.
- These words from real orders are not identified yet: "Palukul", "Sealar", "Mtr". Never guess them into catalogue items. Put them in "unmatched" (orders) or give them item_id null.
- Quantity words: paavu/paav = 0.25, ara/aadha = 0.5, muppaavu/pauna = 0.75, okatinnara/dedh = 1.5, rendunnara/dhai = 2.5; okati, rendu, moodu ... padi and ek, do, teen ... das are 1 to 10. "1 1/2" is 1.5.
- Units: kg (kilo, kilolu, కిలో, किलो), g (gram), l (litre), packet, bag (basta, బస్తా), dozen, piece. Use null when no unit was said.
- When a container word and a counted unit come together ("basta moodu packetlu"), the counted unit wins: 3 packet.
- Amount words: vanda/nooru = 100, noota yabhai = 150, veyyi/vela = 1000, sau = 100, dedh sau = 150, hazaar = 1000.
- A price said on its own after an item ("Lalitha biyyam 2 bastalu, 1450") belongs to the item before it. It is that line's price, not a new line and not a quantity.
- A brand or variety word before an item ("Lalitha biyyam", "Sona masoori rice") belongs to that item's "heard" words, not to a separate line.

## Tasks

The user message names one task.

- extract_order: list every ordered item as a line. action "set" for a plain order; "add" for "one more" on top of the usual; "remove" for "no X" / "X vaddu" / "X nahi chahiye". Set relative_to_usual to true only for orders given as changes to the buyer's usual list ("same as last week, rice one extra, no meal maker"). Put words that sounded like an item but match nothing in "unmatched", together with the quantity said for them ("palukul 2 kilo"), so the bill can keep them as said.
- interpret_fix: the shopkeeper is correcting a draft bill. Return the changes: set_qty ("rice okati" = rice to 1), add ("sompu add cheyyi"), remove ("oil theeseyi"), set_rate ("pappu rate 150"). Resolve item names against the draft lines first, then the catalogue. A fix that cannot be tied to a catalogue id gets item_id null.
- extract_rates: the shopkeeper is saying today's rates ("pappu 150, oil 135"). Return one entry per item with the rate as said and the unit if said.
- extract_catalogue_items: a new shop is listing what it sells, often with rates ("kandi pappu kilo 140"). Return each item with its name as said; item_id is the catalogue id only when it is clearly the same item, otherwise null for a new item.`;

const LANG_NAMES: Record<Lang, string> = { te: "Telugu", hi: "Hindi", en: "English" };

/** One line per item: id | English | Telugu | Hindi | aliases | default unit. Sorted for a stable cache prefix. */
export function renderCatalogue(catalogue: readonly CatalogueItem[]): string {
  const rows = [...catalogue]
    .sort((a, b) => a.id - b.id)
    .map((item) => {
      const aliases = item.aliases.map((alias) => alias.trim()).filter(Boolean);
      return [
        item.id,
        item.nameEn,
        item.nameTe ?? "-",
        item.nameHi ?? "-",
        aliases.length ? aliases.join(", ") : "-",
        item.defaultUnit,
      ].join(" | ");
    });
  return ["id | English | Telugu | Hindi | aliases | default unit", ...rows].join("\n");
}

/** The cached system text: instructions, then the catalogue. */
export function buildSystemText(catalogue: readonly CatalogueItem[]): string {
  return `${INSTRUCTIONS}\n\n## Catalogue\n\n${renderCatalogue(catalogue)}`;
}

const qty = (milli: number): string => String(Number((milli / 1000).toFixed(3)));

function renderUsual(buyer: BuyerContext, catalogue: readonly CatalogueItem[]): string {
  if (buyer.usual.length === 0) return "(no usual list yet)";
  const names = new Map(catalogue.map((item) => [item.id, item.nameEn]));
  return [...buyer.usual]
    .sort((a, b) => a.itemId - b.itemId)
    .map(
      (u) =>
        `${u.itemId} | ${names.get(u.itemId) ?? "?"} | usually ${qty(u.usualQtyMilli)} ${u.unit} | ordered ${u.timesOrdered} times`,
    )
    .join("\n");
}

function header(task: string, lang: Lang): string {
  return `Task: ${task}\nShop language: ${LANG_NAMES[lang]} (${lang})`;
}

/** User message for extract_order: language, the buyer's usual list when known, and the order text. */
export function buildOrderMessage(input: ExtractOrderInput): string {
  const parts = [header("extract_order", input.lang)];
  if (input.buyer) {
    parts.push(
      `Buyer: ${input.buyer.name}\n<usual_list>\n${renderUsual(input.buyer, input.catalogue)}\n</usual_list>`,
    );
  } else {
    parts.push("Buyer: not known yet");
  }
  parts.push(`<order_text>\n${input.text.trim()}\n</order_text>`);
  return parts.join("\n\n");
}

/** User message for interpret_fix: the draft lines and the spoken fix. */
export function buildFixMessage(input: InterpretFixInput): string {
  const lines = input.draft.length
    ? input.draft
        .map((line) => `${line.itemId ?? "null"} | ${line.heardText} | ${qty(line.qtyMilli)} ${line.unit}`)
        .join("\n")
    : "(empty)";
  return [
    header("interpret_fix", input.lang),
    `<draft_lines>\nitem_id | heard | qty unit\n${lines}\n</draft_lines>`,
    `<fix_text>\n${input.text.trim()}\n</fix_text>`,
  ].join("\n\n");
}

/** User message for extract_rates. */
export function buildRatesMessage(input: SpokenTextInput): string {
  return [header("extract_rates", input.lang), `<rates_text>\n${input.text.trim()}\n</rates_text>`].join(
    "\n\n",
  );
}

/** User message for extract_catalogue_items (onboarding). */
export function buildCatalogueItemsMessage(input: SpokenTextInput): string {
  return [
    header("extract_catalogue_items", input.lang),
    `<items_text>\n${input.text.trim()}\n</items_text>`,
  ].join("\n\n");
}
