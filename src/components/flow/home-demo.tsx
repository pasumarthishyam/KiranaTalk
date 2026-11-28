"use client";

import { useReducedMotion } from "motion/react";
import { AudioLines } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import type { Unit } from "@/engine/types";
import type { MessageKey } from "@/i18n";
import { useT } from "@/i18n/client";
import { formatPaise, formatQty, formatRupees, lineAmountPaise } from "@/lib/money";

interface Example {
  say: MessageKey;
  item: MessageKey;
  qtyMilli: number;
  unit: Unit;
  ratePaise: number;
}

/** Three everyday orders. The words come from the copy files; the amounts are worked out here. */
const EXAMPLES: readonly Example[] = [
  { say: "home.demoSay1", item: "home.demoItem1", qtyMilli: 5000, unit: "kg", ratePaise: 15000 },
  { say: "home.demoSay2", item: "home.demoItem2", qtyMilli: 2000, unit: "kg", ratePaise: 4600 },
  { say: "home.demoSay3", item: "home.demoItem3", qtyMilli: 10_000, unit: "packet", ratePaise: 14700 },
];

/** How long one example stays: the words come in, the bill line writes itself, then a pause. */
const EXAMPLE_MS = 5000;
const WORD_GAP_MS = 240;
/** The bill line follows the last word after this long. */
const LINE_AFTER_MS = 420;

/**
 * Shows, without asking anyone to read instructions, what the mic is for: spoken words appear one
 * by one, and under them the priced bill line they become. Three examples turn over for as long as
 * the shop has made no order today. With reduced motion the first example is shown, still.
 */
export function HomeDemo() {
  const t = useT();
  const reduceMotion = useReducedMotion() ?? false;
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reduceMotion) return;
    const timer = window.setInterval(() => {
      // A hidden tab keeps the example it is on, so the loop does not run unseen.
      if (!document.hidden) setIndex((current) => (current + 1) % EXAMPLES.length);
    }, EXAMPLE_MS);
    return () => window.clearInterval(timer);
  }, [reduceMotion]);

  const example = EXAMPLES[index] ?? EXAMPLES[0];
  if (!example) return null;
  const words = t(example.say).split(" ");
  const lineDelay = words.length * WORD_GAP_MS + LINE_AFTER_MS;

  return (
    <figure className="overflow-hidden rounded-card border border-rule bg-card shadow-card">
      <figcaption className="flex items-center gap-2 px-4 pt-3 text-caption font-semibold text-ink-mute">
        <AudioLines size={16} strokeWidth={2.25} aria-hidden className="text-pen" />
        {t("home.demoLabel")}
      </figcaption>
      {/* Keyed on the example, so each one plays its entrance from the start. */}
      <div key={index} className="px-4 pt-1.5 pb-3">
        <p className="min-h-[1.6em] text-item font-semibold text-pen">
          <span aria-hidden>“</span>
          {words.map((word, position) => (
            // The space sits outside the word's box: inside an inline-block it would be collapsed.
            <Fragment key={position}>
              {position > 0 ? " " : null}
              <span
                className="inline-block motion-safe:animate-word-in"
                style={{ animationDelay: `${position * WORD_GAP_MS}ms` }}
              >
                {word}
              </span>
            </Fragment>
          ))}
          <span aria-hidden>”</span>
        </p>
        <div
          className="mt-2 flex items-start justify-between gap-3 border-t border-dashed border-gold pt-2 motion-safe:animate-line-in"
          style={{ animationDelay: `${lineDelay}ms` }}
        >
          <span className="flex min-w-0 flex-col">
            <span className="break-words text-body font-semibold text-ink">{t(example.item)}</span>
            <span className="text-caption text-ink-soft">
              <span className="num">{formatQty(example.qtyMilli)}</span> {t(`units.${example.unit}`)}{" "}
              <span aria-hidden>×</span> <span className="num">{formatRupees(example.ratePaise)}</span>
            </span>
          </span>
          <span className="num shrink-0 text-body font-semibold text-ink">
            {formatPaise(lineAmountPaise(example.qtyMilli, example.ratePaise))}
          </span>
        </div>
      </div>
    </figure>
  );
}
