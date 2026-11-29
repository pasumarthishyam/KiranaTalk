import type { Lang, Unit } from "@/engine/types";
import type { MessageKey } from "@/i18n";

export interface DemoExample {
  say: MessageKey;
  item: MessageKey;
  qtyMilli: number;
  unit: Unit;
  ratePaise: number;
}

/** Three everyday orders. The words come from the copy files; the amounts are worked out on screen. */
export const DEMO_EXAMPLES: readonly DemoExample[] = [
  { say: "home.demoSay1", item: "home.demoItem1", qtyMilli: 5000, unit: "kg", ratePaise: 15000 },
  { say: "home.demoSay2", item: "home.demoItem2", qtyMilli: 2000, unit: "kg", ratePaise: 4600 },
  { say: "home.demoSay3", item: "home.demoItem3", qtyMilli: 10_000, unit: "packet", ratePaise: 14700 },
];

/** The order the languages take turns in. */
export const DEMO_LANGS: readonly Lang[] = ["te", "hi", "en"];

/**
 * The example shown on the `turn`-th step of Home's guide. Languages take turns in `DEMO_LANGS`
 * order, starting with the shop's own, so the guide says "speak any of these" without a sentence. The
 * items shift by one each round, so nine turns say every item in every language.
 */
export function demoTurn(turn: number, shopLang: Lang): { lang: Lang; example: DemoExample } {
  const count = DEMO_LANGS.length * DEMO_EXAMPLES.length;
  const step = ((turn % count) + count) % count;
  const start = Math.max(0, DEMO_LANGS.indexOf(shopLang));
  const lang = DEMO_LANGS[(start + step) % DEMO_LANGS.length] ?? shopLang;
  const round = Math.floor(step / DEMO_LANGS.length);
  const example = DEMO_EXAMPLES[(step + round) % DEMO_EXAMPLES.length] ?? DEMO_EXAMPLES[0];
  if (!example) throw new Error("DEMO_EXAMPLES is empty.");
  return { lang, example };
}
