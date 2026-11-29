import type { Showcase, ShowcaseExample } from "@/server/showcase";
import {
  exampleFigures,
  exampleRemark,
  exampleScore,
  kindName,
  lineInWords,
  runningLines,
  sameOrderRemark,
  sourceLine,
  type Running,
} from "./describe";
import {
  FEATURED_SAMPLE,
  INVEST_INDIA_URL,
  LABELS,
  REPO_URL,
  SAMPLE_NOTES,
  fillFacts,
  parseInline,
  repoLink,
  type Block,
  type Story,
  type StoryFacts,
} from "./story";

/**
 * The story as plain Markdown, for readers that are programs: `/llms.txt` is a short index in the
 * llmstxt.org shape, `/llms-full.txt` is the whole About page with every worked example. Both are
 * built from the same content and the same engine results as the page a person sees.
 */

export function factsOf(showcase: Showcase): StoryFacts {
  return {
    catalogueCount: showcase.catalogueCount,
    buyerCount: showcase.buyerCount,
    sampleCount: showcase.examples.length,
    correctTotal: showcase.correctTotal,
    expectedTotal: showcase.expectedTotal,
  };
}

/** A site path ("/about") as a full address; anything already absolute is kept. */
function absolute(href: string, origin: string): string {
  return href.startsWith("/") ? `${origin}${href === "/" ? "" : href}` : href;
}

/** Inline marks as Markdown, with repository paths and site paths turned into full links. */
function inline(text: string, origin: string): string {
  return parseInline(text)
    .map((part) => {
      if (part.kind === "bold") return `**${part.text}**`;
      if (part.kind === "link") return `[${part.text}](${absolute(part.href, origin)})`;
      if (part.kind === "code") {
        const link = repoLink(part.text);
        return link ? `[\`${part.text}\`](${link})` : `\`${part.text}\``;
      }
      return part.text;
    })
    .join("");
}

/** A table cell: no pipes or line breaks. */
function cell(text: string): string {
  return text.replace(/\|/g, "/").replace(/\s*\n\s*/g, " ");
}

function exampleMarkdown(example: ShowcaseExample, level: string): string {
  const notes = SAMPLE_NOTES[example.id];
  const out: string[] = [`${level} ${example.title}`, "", `${sourceLine(example)}.`, ""];
  out.push(`${LABELS.said}:`, "", ...example.transcript.split("\n").map((line) => `> ${line}`), "");
  if (notes?.english) out.push(`${LABELS.english}: ${notes.english}`, "");
  if (notes) out.push(`${LABELS.hard}: ${notes.hard}`, "", `${LABELS.does}: ${notes.does}`, "");
  out.push(`${LABELS.bill}:`, "");
  out.push(
    `| ${LABELS.item} | ${LABELS.quantity} | ${LABELS.rate} | ${LABELS.amount} | ${LABELS.origin} |`,
    "| --- | ---: | ---: | ---: | --- |",
  );
  for (const line of example.lines) {
    const name = line.nameTe ? `${line.name} (${line.nameTe})` : line.name;
    const source = line.source === "said" ? `said: "${line.heard}"` : LABELS.fromUsual;
    out.push(
      `| ${cell(name)} | ${line.qty} ${line.unitLabel} | ${line.rate ?? LABELS.rateNotSet} | ${line.amount} | ${cell(source)} |`,
    );
  }
  out.push(`| **${LABELS.total}** | | | **${example.total}** | |`, "");
  if (example.removed.length > 0) {
    out.push(`${LABELS.leftOut}: ${example.removed.map((item) => item.name).join(", ")}.`, "");
  }
  out.push(exampleRemark(example), "");
  out.push(
    `${exampleFigures(example)
      .map((figure) => `${figure.value} ${figure.label}`)
      .join("; ")}. ${exampleScore(example)}.`,
    "",
  );
  return out.join("\n");
}

function blockMarkdown(
  block: Block,
  showcase: Showcase,
  facts: StoryFacts,
  origin: string,
  running: Running,
): string {
  const text = (value: string) => inline(fillFacts(value, facts), origin);
  switch (block.kind) {
    case "p":
      return text(block.text);
    case "note":
      return `_Note:_ ${text(block.text)}`;
    case "list":
      return block.items
        .map((item, index) => `${block.ordered ? `${index + 1}.` : "-"} ${text(item)}`)
        .join("\n");
    case "steps":
      return block.items
        .map(
          (step, index) =>
            `${index + 1}. **${step.title}.** ${text(step.text)}\n   Code: ${step.code.map((path) => inline(`\`${path}\``, origin)).join(", ")}`,
        )
        .join("\n");
    case "claims":
      return block.items
        .map(
          (item) =>
            `- **${text(item.claim)}**\n  - ${LABELS.inCode}: ${item.where.map((path) => inline(`\`${path}\``, origin)).join(", ")}\n  - ${LABELS.check}: ${text(item.check)}`,
        )
        .join("\n");
    case "example": {
      const example = showcase.examples.find((candidate) => candidate.id === block.sampleId);
      return example ? exampleMarkdown(example, "###") : "";
    }
    case "samples":
      return showcase.examples
        .map((example) => {
          const notes = SAMPLE_NOTES[example.id];
          return [
            `- **${example.title}** (${kindName(example.kind).toLowerCase()}): ${example.lines.length} lines, ${example.total}. ${exampleScore(example)}.`,
            notes ? `  - ${LABELS.hard}: ${notes.hard}` : null,
            notes ? `  - ${LABELS.does}: ${notes.does}` : null,
          ]
            .filter(Boolean)
            .join("\n");
        })
        .join("\n");
    case "languages":
      return [
        `| ${LABELS.writtenAs} | ${LABELS.order} | ${LABELS.becomes} | ${LABELS.total} |`,
        "| --- | --- | --- | ---: |",
        ...showcase.sameOrder.map(
          (variant) =>
            `| ${variant.label} | ${cell(variant.text)} | ${variant.lines.map(lineInWords).join("; ")} | ${variant.total} |`,
        ),
        "",
        sameOrderRemark(showcase),
      ].join("\n");
    case "running":
      return [
        `**${LABELS.running}**`,
        "",
        ...runningLines(running).map((line) => `- ${inline(line, origin)}`),
      ].join("\n");
  }
}

/** The whole About page as one Markdown document, followed by every worked example in full. */
export function storyMarkdown(story: Story, showcase: Showcase, origin: string, running: Running): string {
  const facts = factsOf(showcase);
  const out: string[] = [`# ${story.name}: ${story.tagline}`, "", `> ${story.summary}`, ""];
  out.push(...story.lead.flatMap((paragraph) => [inline(fillFacts(paragraph, facts), origin), ""]));
  out.push(
    `The working app: ${origin}`,
    `This page for people: ${origin}/about`,
    `Source code: ${REPO_URL}`,
    "",
  );
  for (const section of story.sections) {
    out.push(`## ${section.title}`, "");
    for (const block of section.blocks) {
      out.push(blockMarkdown(block, showcase, facts, origin, running), "");
    }
  }
  out.push("## Every sample order in full", "");
  out.push(
    "Each bill below is computed by the engine when the server starts, with the rules matcher and no API keys.",
    "",
  );
  for (const example of showcase.examples) out.push(exampleMarkdown(example, "###"));
  return `${out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trimEnd()}\n`;
}

/** `/llms.txt`: the llmstxt.org shape. A title, a summary, then lists of links with a line each. */
export function llmsIndex(story: Story, showcase: Showcase, origin: string, running: Running): string {
  const facts = factsOf(showcase);
  const featured = showcase.examples.find((example) => example.id === FEATURED_SAMPLE);
  const out: string[] = [`# ${story.name}`, "", `> ${story.summary}`, ""];
  out.push(...story.lead.flatMap((paragraph) => [inline(fillFacts(paragraph, facts), origin), ""]));
  if (featured) {
    const spoken = featured.saidCount + featured.removed.length;
    out.push(
      `One example, computed by the app's own engine: a ${kindName(featured.kind).toLowerCase()}${featured.buyer ? ` from ${featured.buyer.name}` : ""} names ${spoken} changes to "yesterday's order". The bill the engine drafts has ${featured.lines.length} lines and comes to ${featured.total}; ${featured.usualCount} of those lines were never spoken.`,
      "",
    );
  }
  out.push("## Start here", "");
  out.push(
    `- [About Kirana Talk](${origin}/about): the problem, one order worked from voice note to bill, why a transcript is not enough, who asked for it, how it is built, what comes next, and its limits.`,
    `- [The same page as Markdown](${origin}/llms-full.txt): everything on the About page in one file, with all ${showcase.examples.length} sample orders worked in full.`,
    `- [Worked examples as JSON](${origin}/api/about): each sample order with the bill the engine computes for it.`,
    `- [The app](${origin}): the working prototype. It opens as a demo shop with no sign-in. Tap "Sample order", check the list, tap "Share bill".`,
    "",
  );
  out.push("## Source", "");
  out.push(
    `- [Repository](${REPO_URL}): public source under the MIT licence. \`docker compose up\` runs it with no keys.`,
    `- [README](${REPO_URL}/blob/main/README.md): what works without keys, measured results, dependencies and their fallbacks.`,
    `- [Architecture](${REPO_URL}/blob/main/docs/ARCHITECTURE.md): the pipeline, the layers and the decisions behind them.`,
    `- [Build spec](${REPO_URL}/blob/main/docs/KIRANA_TALK_SPEC.md): scope, data model, engine rules and acceptance checks.`,
    `- [Order engine](${REPO_URL}/tree/main/src/engine): pure TypeScript for matching, quantities, the usual list, pricing and totals.`,
    "",
  );
  out.push("## Facts", "");
  out.push(
    `- Languages: Telugu, Hindi and English, in the app and on the bill.`,
    `- Input: a WhatsApp voice note, a call recording, a spoken order or a typed list.`,
    `- Output: a priced, totalled bill as an image, shared through the phone's share sheet.`,
    `- Runs with no API keys: ${facts.buyerCount} demo buyers, ${facts.catalogueCount} catalogue items, ${facts.sampleCount} sample orders.`,
    `- With keys: Sarvam Saaras v4 for speech, Claude for understanding; each falls back to a no-key path.`,
    `- Arithmetic is done in code in integer paise. A language model never computes a rate, an amount or a total.`,
    `- Why shops need it: the priced list a shop sends back after packing is the bill, the calculation, the record of what was packed and the buyer's proof, all in one. Every kirana shop adds up such lists daily, and India has about 13 million kirana and neighbourhood stores ([Invest India](${INVEST_INDIA_URL}), 2021).`,
    `- Not built yet: the WhatsApp number that returns a bill for a forwarded voice note.`,
    `- Not measured yet: accuracy on speech outside the ${facts.sampleCount} sample orders, which are stored transcripts, not recordings.`,
    "",
  );
  out.push(`## ${LABELS.running}`, "");
  out.push(...runningLines(running).map((line) => `- ${inline(line, origin)}`), "");
  return `${out.join("\n").trimEnd()}\n`;
}
