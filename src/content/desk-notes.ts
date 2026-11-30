import { STORY } from "./story";

/**
 * The notes beside the app column on a wide screen: what Kirana Talk is and how to try it (Home),
 * how to read a draft, and what the bill is.
 *
 * They are English only, whatever the shop's language is, for the same reason as `story.ts`: the
 * person reading them is someone looking at the project on a laptop, not the retailer at work. The
 * app's own copy lives in `src/i18n`.
 *
 * `{name}` in a text marks where the matching on-screen label is drawn, in the shop's own script,
 * so a reader who knows neither Telugu nor Hindi can still find the button it names.
 */

/** The on-screen labels a note can point at. */
export type ScreenLabelId = "sayOrder" | "voiceNote" | "sample" | "shareBill" | "language";

export const HOME_NOTE = {
  kicker: STORY.kicker,
  title: STORY.name,
  tagline: STORY.tagline,
  intro:
    "Kirana shops take orders as WhatsApp voice notes, calls and spoken lists, in Telugu, Hindi and English mixed together. Kirana Talk turns each one into a priced bill, ready to send on WhatsApp.",
  factsLabel: "At a glance",
  facts: STORY.facts,
  tryTitle: "Try it in three steps",
  steps: [
    {
      title: "Say an order",
      text: "Tap {sayOrder} and say a list of items the way a buyer would: “Toor dal 5 kilos, sugar 2 kilos, oil 10 packets.” In Telugu, Hindi, English or a mix.",
      /** A second, quieter line under the step. */
      more: "Or tap {voiceNote} to upload a WhatsApp voice note.",
    },
    {
      title: "Check the bill",
      text: "Each item is matched to the shop’s rates and priced. Anything unclear is highlighted; tap a line to fix it.",
    },
    {
      title: "Send it",
      text: "Tap {shareBill} to send the bill image on WhatsApp.",
      more: "On a laptop, the image downloads.",
    },
  ],
  sample: "No mic? Tap {sample} for a ready order.",
  /** Shown only when the shop's language is Telugu or Hindi. */
  language: "Screens are in the shop’s language. For English, tap {language} at the top.",
  runningTitle: "Running now",
  running: {
    speechLabel: "Speech",
    speechSarvam: "Sarvam speech-to-text",
    speechBrowser: "The browser’s voice typing",
    matchLabel: "Items",
    matchClaude: "Matched by Claude",
    matchRules: "Matched by built-in rules",
    /** Followed by a link to the live app, on a copy that runs without keys. */
    live: "Samples, typed lists and the mic work on this copy. Voice notes and Claude matching are on in the live app:",
  },
} as const;

export const DRAFT_NOTE = {
  title: "Reading a draft",
  intro:
    "Lines are priced from the shop’s rate list, or from a price said in the order. Marks show what to check before sending.",
  marks: {
    unclear: "Unclear: the words heard are shown under the name.",
    rateCheck: "Check the price: the said price is far from the rate list.",
    said: "Price said in the order: it is used for this bill only.",
    notInList: "Not in the rate list: kept as said. Tap it to add the rate.",
    changed: "Differs from this buyer’s usual quantity.",
    usualQty: "No quantity said, so the buyer’s usual one is used.",
    rateMissing: "No rate yet: tap the line to add one.",
    rateOld: "Rate set days ago: worth a check.",
  },
  fix: "Tap a line to change it, or tap the mic and say the change.",
} as const;

export const BILL_NOTE = {
  title: "The bill the buyer gets",
  body: "This is the exact image sent on WhatsApp: 1080 px wide, in the shop’s language. On a phone, Share opens the share sheet; on a laptop it downloads.",
} as const;
