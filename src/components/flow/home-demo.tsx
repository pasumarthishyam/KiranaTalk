"use client";

import { useReducedMotion } from "motion/react";
import { Fragment, useEffect, useId, useState } from "react";
import { translator } from "@/i18n";
import { useLang, useT } from "@/i18n/client";
import { formatQty, formatRupees, lineAmountPaise } from "@/lib/money";
import { DEMO_EXAMPLES, DEMO_LANGS, demoTurn } from "./demo-examples";
import { DotWave } from "./dot-wave";

/** How long one example stays: the words come in, the bill line writes itself, then a pause. */
const EXAMPLE_MS = 4500;
const WORD_GAP_MS = 240;
/** How long one word takes to come in (`animate-word-in`). */
const WORD_IN_MS = 360;
/** The bill line follows the last word after this long. */
const LINE_AFTER_MS = 420;
/**
 * After this many turns (three rounds of every item in every language, about two minutes) the guide
 * settles on its first example, so it does not move for ever; opening Home again starts it afresh.
 */
const MAX_TURNS = 3 * DEMO_LANGS.length * DEMO_EXAMPLES.length;

/**
 * Shows, without asking anyone to read instructions, what to say after tapping the mic: a
 * dot-matrix voice wave speaks, the words (item, quantity and price) appear one by one, and under a gold rule the priced
 * bill line they become. The examples take turns in Telugu, Hindi and English, starting with the
 * shop's language, so any of the three reads as fine to speak without a word saying so. Each bill
 * line is in the language it was said in, as the bill would be. Always on Home. It holds still
 * while touched, hovered or focused, settles after `MAX_TURNS`, and with reduced motion the first
 * example stays, still.
 */
export function HomeDemo() {
  const t = useT();
  const shopLang = useLang();
  const reduceMotion = useReducedMotion() ?? false;
  const labelId = useId();
  const [turn, setTurn] = useState(0);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (reduceMotion || held || turn >= MAX_TURNS) return;
    const timer = window.setInterval(() => {
      // A hidden tab keeps the example it is on, so the loop does not run unseen.
      if (!document.hidden) setTurn((current) => current + 1);
    }, EXAMPLE_MS);
    return () => window.clearInterval(timer);
  }, [reduceMotion, held, turn]);

  const { lang, example } = demoTurn(turn, shopLang);
  const say = translator(lang);
  const words = say(example.say).split(" ");
  const lineDelay = words.length * WORD_GAP_MS + LINE_AFTER_MS;
  // The wave speaks exactly while the words come in, with about one and a half beats a word.
  const speakMs = (words.length - 1) * WORD_GAP_MS + WORD_IN_MS;

  return (
    <figure
      aria-labelledby={labelId}
      // Held still while someone is reading it: touched, hovered or focused.
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className="flex items-start gap-3 rounded-card border border-gold/30 bg-card px-4 py-3 shadow-over-night"
    >
      {/* Keyed on the turn, so the wave speaks again with each example. */}
      <DotWave
        key={turn}
        active={!reduceMotion}
        speakMs={speakMs}
        syllables={words.length * 1.5}
        className="mt-1"
      />
      <div className="min-w-0 flex-1">
        <p id={labelId} className="text-caption font-semibold text-ink-mute">
          {t("home.demoLabel")}
        </p>
        {/*
         * Keyed on the turn, so each example plays its entrance from the start. Line heights are
         * fixed, not taken from the language, so the card keeps its height as the languages turn
         * and nothing under it jumps.
         */}
        <div key={turn} lang={lang}>
          <p className="mt-0.5 min-h-[1.6em] break-words text-item leading-[1.6] font-semibold text-pen">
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
              <span className="break-words text-body leading-[1.6] font-semibold text-ink">
                {say(example.item)}
              </span>
              <span className="text-caption leading-[1.6] text-ink-soft">
                <span className="num">{formatQty(example.qtyMilli)}</span> {say(`units.${example.unit}`)}{" "}
                <span aria-hidden>×</span> <span className="num">{formatRupees(example.ratePaise)}</span>
              </span>
            </span>
            <span className="num shrink-0 text-body font-semibold text-ink">
              {formatRupees(lineAmountPaise(example.qtyMilli, example.ratePaise))}
            </span>
          </div>
        </div>
      </div>
    </figure>
  );
}
