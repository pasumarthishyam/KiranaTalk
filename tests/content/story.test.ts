import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  exampleFigures,
  exampleRemark,
  runningLines,
  sameOrderRemark,
  type Running,
} from "@/content/describe";
import { factsOf, llmsIndex, storyMarkdown } from "@/content/markdown";
import {
  FEATURED_SAMPLE,
  INVEST_INDIA_URL,
  LIVE_URL,
  REPO_URL,
  SAMPLE_NOTES,
  STORY,
  fillFacts,
  parseInline,
  repoLink,
  type Block,
} from "@/content/story";
import { jsonLdText, softwareApplication } from "@/content/structured-data";
import { loadSeedSamples } from "@/db/seed-data";
import { getShowcase } from "@/server/showcase";

/**
 * The About page makes claims about the app. These tests keep it honest: its figures come from the
 * engine, every file it points at exists, and the Markdown twin says what the page says.
 */

const ORIGIN = "https://kirana.example.com";
const NO_KEYS: Running = { speech: "browser", understanding: "rules" };
const WITH_KEYS: Running = { speech: "sarvam", understanding: "claude" };
const root = process.cwd();

/** Every text in the story, with its placeholders still in place. */
function texts(block: Block): string[] {
  switch (block.kind) {
    case "p":
    case "note":
      return [block.text];
    case "list":
      return block.items;
    case "steps":
      return block.items.flatMap((step) => [step.title, step.text]);
    case "claims":
      return block.items.flatMap((item) => [item.claim, item.check]);
    default:
      return [];
  }
}

const allTexts = [
  STORY.summary,
  ...STORY.lead,
  ...STORY.sections.flatMap((section) => section.blocks.flatMap(texts)),
];

/** Every repository path the story cites, as a `code` span or in a step or claim. */
function citedPaths(): string[] {
  const inlineCode = allTexts.flatMap((text) =>
    parseInline(text).flatMap((part) => (part.kind === "code" && repoLink(part.text) ? [part.text] : [])),
  );
  const listed = STORY.sections.flatMap((section) =>
    section.blocks.flatMap((block) =>
      block.kind === "steps"
        ? block.items.flatMap((step) => step.code)
        : block.kind === "claims"
          ? block.items.flatMap((item) => item.where)
          : [],
    ),
  );
  return [...new Set([...inlineCode, ...listed])];
}

describe("worked examples", () => {
  it("reproduce every line of every hand-checked sample bill", async () => {
    const showcase = await getShowcase();
    expect(showcase.examples.map((example) => example.id)).toEqual(
      loadSeedSamples().map((sample) => sample.id),
    );
    for (const example of showcase.examples) {
      expect(example.correctCount, example.id).toBe(example.expectedCount);
      expect(example.lines, example.id).toHaveLength(example.expectedCount);
    }
    expect(showcase.correctTotal).toBe(showcase.expectedTotal);
  });

  it("total each bill as the sum of its lines, with every line priced", async () => {
    const { examples } = await getShowcase();
    for (const example of examples) {
      expect(
        example.lines.reduce((sum, line) => sum + line.amountPaise, 0),
        example.id,
      ).toBe(example.totalPaise);
      for (const line of example.lines) {
        expect(line.ratePaise, `${example.id}: ${line.name}`).not.toBeNull();
        expect(line.amountPaise).toBe(Math.round((line.qtyMilli * (line.ratePaise ?? 0)) / 1000));
      }
    }
  });

  it("the featured order names three changes and the usual list supplies the rest", async () => {
    const { examples } = await getShowcase();
    const featured = examples.find((example) => example.id === FEATURED_SAMPLE);
    expect(featured).toBeDefined();
    if (!featured) return;
    // The story says so in words ("names three changes", "names three items"): keep it true.
    expect(featured.relativeToUsual).toBe(true);
    expect(featured.saidCount + featured.removed.length).toBe(3);
    expect(featured.usualCount).toBe(featured.lines.length - featured.saidCount);
    expect(featured.usualCount).toBeGreaterThan(featured.saidCount);
    expect(featured.removed.map((item) => item.name)).toEqual(["Groundnuts"]);
    expect(exampleFigures(featured)[0]).toEqual({ value: "3", label: "changes spoken" });
    expect(exampleRemark(featured)).toContain(`${featured.usualCount} of them were never spoken`);
  });

  it("show what the sample notes say the engine does", async () => {
    const { examples } = await getShowcase();
    const byId = new Map(examples.map((example) => [example.id, example]));
    const line = (id: string, name: string) =>
      byId.get(id)?.lines.find((candidate) => candidate.name === name);

    // "prices rice and oil at this buyer's own rates, not the shop's"
    expect(line("curry-point-voice-note", "Rice")?.rate).toBe("₹1,430");
    expect(line("curry-point-voice-note", "Sunflower Oil")?.rate).toBe("₹147");
    // "keeps the corrected quantity"
    expect(line("caterer-call", "Onion")?.qty).toBe("30");
    // "takes the units and the missing quantity from the buyer's usual list, and marks the assumed quantity"
    expect(line("curry-point-typed-list", "Rice")?.unit).toBe("bag");
    expect(line("curry-point-typed-list", "Sunflower Oil")).toMatchObject({
      qty: "10",
      flags: ["qty_assumed"],
    });
  });

  it("have notes for every sample and no notes for a sample that is gone", () => {
    expect(Object.keys(SAMPLE_NOTES).sort()).toEqual(
      loadSeedSamples()
        .map((sample) => sample.id)
        .sort(),
    );
  });
});

describe("the story", () => {
  it("cites only files that exist", () => {
    const paths = citedPaths();
    expect(paths.length).toBeGreaterThan(20);
    for (const cited of paths) {
      expect(fs.existsSync(path.join(root, cited)), cited).toBe(true);
    }
  });

  it("quotes test cases that exist", () => {
    const tests = fs.readFileSync(path.join(root, "tests/understanding/claude.test.ts"), "utf8");
    for (const quoted of [
      "extractOrder nulls an invented item id and zeroes its confidence",
      "keeps prices out of the prompt and the catalogue rendering stable",
    ]) {
      expect(allTexts.join("\n")).toContain(quoted);
      expect(tests).toContain(quoted);
    }
  });

  it("fills every placeholder from the engine's results", async () => {
    const facts = factsOf(await getShowcase());
    for (const text of allTexts) {
      expect(fillFacts(text, facts)).not.toMatch(/\{\w+\}/);
    }
    expect(fillFacts("{catalogueCount} items, {unknown}", facts)).toBe(
      `${facts.catalogueCount} items, {unknown}`,
    );
  });

  it("has unique section ids", () => {
    const ids = STORY.sections.map((section) => section.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("says what is not built and what the sample result covers, each in its own place", () => {
    const next = STORY.sections.find((section) => section.id === "next");
    expect(next?.blocks.flatMap(texts).join(" ")).toContain("Nothing in this section is built yet.");
    const samples = STORY.sections.find((section) => section.id === "samples");
    const scope = samples?.blocks.flatMap(texts).join(" ") ?? "";
    expect(scope).toContain("the orders the rules matcher was developed against");
    expect(scope).toContain("stored transcripts");
    // The page has no separate section of limits: each fact is told once, where it belongs.
    expect(STORY.sections.some((section) => /limit/i.test(`${section.id} ${section.title}`))).toBe(false);
  });

  it("says why a shop needs the list, in two short paragraphs", () => {
    const scale = STORY.sections.find((section) => section.id === "scale");
    // Two paragraphs and nothing else: no aside, no caveat block.
    expect(scale?.blocks.map((block) => block.kind)).toEqual(["p", "p"]);
    const text = scale?.blocks.flatMap(texts).join(" ") ?? "";
    expect(text.split(/\s+/).length).toBeLessThanOrEqual(200);
    // The jobs the one list does: bill, calculation, record and the buyer's proof.
    for (const job of ["the bill", "the calculation", "the record of what was packed", "the buyer's proof"]) {
      expect(text).toContain(job);
    }
    // One outside figure, linked to where it comes from.
    expect(text).toContain(`[Invest India](${INVEST_INDIA_URL})`);
    expect(text).toContain("about 13 million");
    // No other count, share or currency figure rides along with it.
    const numbers = text.replace(INVEST_INDIA_URL, "").match(/\d+(?:[.,]\d+)*/g) ?? [];
    expect(numbers).toEqual(["13"]);
    expect(text).not.toMatch(/₹|\$|crore|billion|market size/i);
    expect(text).not.toMatch(/\bTAM\b/);
  });

  it("says the same about the shops in the README", () => {
    const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
    const scale = STORY.sections.find((section) => section.id === "scale");
    expect(readme).toContain(`## ${scale?.title}`);
    for (const paragraph of scale?.blocks.flatMap(texts) ?? []) {
      expect(readme).toContain(paragraph);
    }
  });
});

describe("the README", () => {
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  /** Every table row of the README, as trimmed cells. */
  const rows = readme
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .map((line) =>
      line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );

  it("shows the featured bill exactly as the engine computes it", async () => {
    const { examples } = await getShowcase();
    const featured = examples.find((example) => example.id === FEATURED_SAMPLE);
    if (!featured) throw new Error("the featured sample is missing");
    for (const line of featured.lines) {
      const expected = [line.name, `${line.qty} ${line.unitLabel}`, line.rate, line.amount];
      expect(
        rows.some((cells) => expected.every((value, index) => cells[index] === value)),
        `README has no row ${expected.join(" | ")}`,
      ).toBe(true);
    }
    expect(rows.some((cells) => cells[0] === "**Total**" && cells[3] === `**${featured.total}**`)).toBe(true);
    expect(readme).toContain(
      `The bill has ${featured.lines.length} lines and ${featured.usualCount} of them were never spoken`,
    );
  });

  it("reports the accuracy the engine gets on each sample", async () => {
    const showcase = await getShowcase();
    for (const example of showcase.examples) {
      expect(
        rows.some(
          (cells) =>
            cells.length === 4 &&
            cells[2] === String(example.expectedCount) &&
            cells[3] === String(example.correctCount),
        ),
        `README accuracy row for ${example.id}`,
      ).toBe(true);
    }
    expect(readme).toContain(`${showcase.correctTotal} of ${showcase.expectedTotal}`);
  });

  it("shows the six wordings of one order and the total they all come to", async () => {
    const showcase = await getShowcase();
    for (const variant of showcase.sameOrder) {
      expect(
        rows.some((cells) => cells[0] === variant.label && cells[1] === variant.text),
        `README row for "${variant.label}"`,
      ).toBe(true);
    }
    expect(readme).toContain(`and the same total, ${showcase.sameOrder[0]?.total}.`);
  });

  it("has no unfilled placeholder", () => {
    expect(readme).not.toMatch(/RESULT_[A-Z]+|SAME_ORDER_[A-Z]+/);
  });

  it("links only to files that exist", () => {
    const links = [...readme.matchAll(/\]\((?!https?:|#)([^)\s]+)\)/g)].map((match) => match[1] ?? "");
    expect(links.length).toBeGreaterThan(20);
    for (const link of new Set(links)) {
      expect(fs.existsSync(path.join(root, link)), link).toBe(true);
    }
  });
});

describe("inline marks", () => {
  it("reads bold, code and links, and keeps plain text", () => {
    expect(parseInline("Run `npm test`, see **this** and [the app](/).")).toEqual([
      { kind: "text", text: "Run " },
      { kind: "code", text: "npm test" },
      { kind: "text", text: ", see " },
      { kind: "bold", text: "this" },
      { kind: "text", text: " and " },
      { kind: "link", text: "the app", href: "/" },
      { kind: "text", text: "." },
    ]);
    expect(parseInline("1 1/2 kg * 2")).toEqual([{ kind: "text", text: "1 1/2 kg * 2" }]);
  });

  it("links a repository path and leaves a command alone", () => {
    expect(repoLink("src/engine/totals.ts")).toBe(`${REPO_URL}/blob/main/src/engine/totals.ts`);
    expect(repoLink("src/engine")).toBe(`${REPO_URL}/tree/main/src/engine`);
    expect(repoLink("eslint.config.mjs")).toBe(`${REPO_URL}/blob/main/eslint.config.mjs`);
    expect(repoLink("npm run eval")).toBeNull();
    expect(repoLink("docker compose up")).toBeNull();
    expect(repoLink("http://localhost:3000")).toBeNull();
  });
});

describe("the Markdown twin", () => {
  it("carries every section and every worked bill", async () => {
    const showcase = await getShowcase();
    const markdown = storyMarkdown(STORY, showcase, ORIGIN, NO_KEYS);
    // The six wordings and what this server runs are in the Markdown too.
    for (const variant of showcase.sameOrder) expect(markdown).toContain(variant.text);
    expect(markdown).toContain("**Running on this server now**");
    expect(markdown).toContain("no speech key is set on this server");
    expect(markdown.startsWith(`# ${STORY.name}: ${STORY.tagline}\n`)).toBe(true);
    for (const section of STORY.sections) expect(markdown).toContain(`## ${section.title}`);
    for (const example of showcase.examples) {
      expect(markdown).toContain(`### ${example.title}`);
      expect(markdown).toContain(`| **Total** | | | **${example.total}** | |`);
    }
    expect(markdown).not.toMatch(/\{\w+\}/);
    expect(markdown).not.toContain("undefined");
    // Site paths become full addresses; repository paths become links to the file.
    expect(markdown).toContain(`(${ORIGIN}/api/about)`);
    expect(markdown).toContain(
      `[\`src/engine/reconcile.ts\`](${REPO_URL}/blob/main/src/engine/reconcile.ts)`,
    );
  });

  it("llms.txt has the llmstxt.org shape and full links", async () => {
    const index = llmsIndex(STORY, await getShowcase(), ORIGIN, WITH_KEYS);
    expect(index).toContain("## Running on this server now");
    expect(index).toContain("Sarvam speech-to-text is switched on");
    const lines = index.split("\n");
    expect(lines[0]).toBe("# Kirana Talk");
    expect(lines[2]).toBe(`> ${STORY.summary}`);
    expect(index).toContain("## Start here");
    expect(index).toContain(`- [About Kirana Talk](${ORIGIN}/about):`);
    expect(index).toContain(`(${ORIGIN}/llms-full.txt)`);
    expect(index).toContain(`- [Repository](${REPO_URL}):`);
    expect(index).not.toMatch(/\]\(\/[^)]*\)/); // no relative links: a program reads this file alone
  });
});

describe("one order in three languages", () => {
  it("comes to the same bill however it is written", async () => {
    const showcase = await getShowcase();
    const [first, ...rest] = showcase.sameOrder;
    if (!first) throw new Error("no wordings");
    expect(showcase.sameOrder).toHaveLength(6);
    expect(new Set(showcase.sameOrder.map((variant) => variant.language))).toEqual(
      new Set(["te", "hi", "en"]),
    );
    // Four items, every one matched to the catalogue and priced at the shop's rate.
    expect(first.lines.map((line) => `${line.name} ${line.qty} ${line.unit}`)).toEqual([
      "Rice 2 bag",
      "Sunflower Oil 10 packet",
      "Toor Dal 1½ kg",
      "Sugar 5 kg",
    ]);
    expect(first.lines.every((line) => line.ratePaise !== null && line.flags.length === 0)).toBe(true);
    for (const variant of rest) {
      expect(
        variant.lines.map((line) => [line.name, line.qtyMilli, line.unit, line.amountPaise]),
        variant.label,
      ).toEqual(first.lines.map((line) => [line.name, line.qtyMilli, line.unit, line.amountPaise]));
      expect(variant.totalPaise, variant.label).toBe(first.totalPaise);
    }
    expect(showcase.sameOrderAgrees).toBe(true);
    expect(sameOrderRemark(showcase)).toBe(
      `All 6 come to the same 4 lines and the same total, ${first.total}.`,
    );
  });
});

describe("what this server is running", () => {
  it("says plainly whether a shared voice note will be transcribed here", () => {
    expect(runningLines(NO_KEYS).join(" ")).toContain("no speech key is set on this server");
    expect(runningLines(NO_KEYS).join(" ")).toContain("No Claude key is set on this server");
    expect(runningLines(WITH_KEYS).join(" ")).toContain("Sarvam speech-to-text is switched on");
    expect(runningLines(WITH_KEYS).join(" ")).toContain("Claude reads new orders");
    // Either way the page says its own bills come from the rules matcher and stored transcripts.
    for (const running of [NO_KEYS, WITH_KEYS]) {
      expect(runningLines(running).at(-1)).toContain("always use the rules matcher");
      expect(runningLines(running).at(-1)).toContain("stored transcripts");
    }
  });

  it("points a copy without keys at the live app, and only that copy", () => {
    const lines = runningLines({ ...NO_KEYS, liveUrl: LIVE_URL });
    expect(lines.join(" ")).toContain(`[${new URL(LIVE_URL).host}](${LIVE_URL})`);
    expect(lines.at(-1)).toContain("always use the rules matcher");
    for (const running of [NO_KEYS, WITH_KEYS, { ...WITH_KEYS, liveUrl: null }]) {
      expect(runningLines(running).join(" ")).not.toContain(LIVE_URL);
    }
  });

  it("puts no timing among an example's headline figures", async () => {
    const { examples } = await getShowcase();
    for (const example of examples) {
      expect(exampleFigures(example)).toHaveLength(3);
      expect(exampleFigures(example).some((figure) => /\bms\b/.test(figure.value))).toBe(false);
    }
  });
});

describe("structured data", () => {
  it("describes the app with the page's own summary and cannot close its script tag", () => {
    const data = softwareApplication(ORIGIN);
    expect(data).toMatchObject({
      "@type": "SoftwareApplication",
      name: STORY.name,
      description: STORY.summary,
      url: ORIGIN,
      inLanguage: ["te", "hi", "en"],
      sameAs: [REPO_URL],
    });
    expect(jsonLdText({ note: "</script><script>alert(1)</script>" })).not.toContain("</script>");
    expect(JSON.parse(jsonLdText(data))).toEqual(data);
  });
});
