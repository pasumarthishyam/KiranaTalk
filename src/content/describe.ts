import type { Lang } from "@/engine/types";
import type { Showcase, ShowcaseExample } from "@/server/showcase";

/**
 * Words on the About page that depend on what the engine returned or on how this server is set up.
 * The page and its Markdown twin both take them from here, so the two always say the same thing.
 */

const LANGUAGE_NAMES: Record<Lang, string> = { te: "Telugu", hi: "Hindi", en: "English" };

const KIND_NAMES: Record<ShowcaseExample["kind"], string> = {
  voice_note: "Voice note",
  call: "Phone call",
  text: "Typed list",
};

export function kindName(kind: ShowcaseExample["kind"]): string {
  return KIND_NAMES[kind];
}

/** "Voice note in Telugu from Venkateswara Tiffin Centre"; a typed list names no language. */
export function sourceLine(example: ShowcaseExample): string {
  const kind = KIND_NAMES[example.kind];
  const language = example.kind === "text" ? "" : ` in ${LANGUAGE_NAMES[example.language]}`;
  const buyer = example.buyer ? ` from ${example.buyer.name}` : "";
  return `${kind}${language}${buyer}`;
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

export interface Figure {
  value: string;
  label: string;
}

/** The headline numbers of an example: what was said against what the bill needed. */
export function exampleFigures(example: ShowcaseExample): Figure[] {
  const spoken = example.saidCount + example.removed.length;
  return [
    {
      value: String(spoken),
      label: example.relativeToUsual
        ? spoken === 1
          ? "change spoken"
          : "changes spoken"
        : spoken === 1
          ? "item spoken"
          : "items spoken",
    },
    {
      value: String(example.lines.length),
      label: example.lines.length === 1 ? "line on the bill" : "lines on the bill",
    },
    { value: example.total, label: "total, worked out in code" },
  ];
}

/** One or two sentences on where the lines of the bill came from. */
export function exampleRemark(example: ShowcaseExample): string {
  const total = plural(example.lines.length, "line", "lines");
  if (example.usualCount > 0) {
    const never = example.usualCount === 1 ? "1 of them was" : `${example.usualCount} of them were`;
    return `The bill has ${total}. ${never} never spoken: they come from this buyer's usual list, at this buyer's rates.`;
  }
  const assumed = example.lines.filter((line) => line.flags.includes("qty_assumed")).length;
  const tail =
    assumed > 0
      ? ` ${plural(assumed, "quantity was", "quantities were")} not said and ${assumed === 1 ? "comes" : "come"} from this buyer's usual list.`
      : "";
  return `The bill has ${total}, each matched to the shop's catalogue and priced.${tail}`;
}

/** "16 of 16 lines match the expected bill": the one written out by hand in `seed/samples`. */
export function exampleScore(example: ShowcaseExample): string {
  return `${example.correctCount} of ${example.expectedCount} lines match the expected bill`;
}

/** One line of a bill in words: "Toor Dal 1½ kg". */
export function lineInWords(line: { name: string; qty: string; unitLabel: string }): string {
  return `${line.name} ${line.qty} ${line.unitLabel}`;
}

/** What the six wordings of the same order came to, said plainly either way. */
export function sameOrderRemark(showcase: Showcase): string {
  const count = showcase.sameOrder.length;
  const first = showcase.sameOrder[0];
  if (!first) return "";
  return showcase.sameOrderAgrees
    ? `All ${count} come to the same ${plural(first.lines.length, "line", "lines")} and the same total, ${first.total}.`
    : `The ${count} wordings do not all come to the same bill on this server; each result is shown as the engine returned it.`;
}

/** Which providers a server is running: `speech` and `understanding` from `GET /api/status`. */
export interface Running {
  speech: "sarvam" | "browser";
  understanding: "claude" | "rules";
  /** The public copy with both keys on. Set only on a server with no speech key that is not that copy. */
  liveUrl?: string | null;
}

/**
 * What this deployment can and cannot do right now, in plain words (inline marks allowed). A
 * visitor should not have to guess whether a voice note shared into this copy will be transcribed.
 */
export function runningLines(running: Running): string[] {
  return [
    running.speech === "sarvam"
      ? "**Speech:** Sarvam speech-to-text is switched on. A voice note or call recording shared into the app is transcribed."
      : '**Speech:** no speech key is set on this server. The microphone uses the browser\'s speech recognition (Chrome), typed lists and the sample orders work, and an uploaded audio file is answered with "Speech key not set".',
    running.understanding === "claude"
      ? "**Matching:** Claude reads new orders, with the rules matcher as its fallback."
      : "**Matching:** the built-in rules matcher. No Claude key is set on this server.",
    ...(running.liveUrl
      ? [
          `**Live app:** Sarvam speech-to-text and Claude matching are both switched on at [${new URL(running.liveUrl).host}](${running.liveUrl}). A voice note or call recording shared there is transcribed and turned into a bill.`,
        ]
      : []),
    "**On this page:** the worked bills always use the rules matcher, so they are the same on every server. The sample voice notes and the call run from stored transcripts.",
  ];
}
