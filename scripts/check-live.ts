/**
 * Reads a deployed Kirana Talk the way a program does: plain HTTP, no JavaScript, under the names
 * a browser, a search crawler and two AI agents use. Run it after every deploy, before handing the
 * link to anyone.
 *
 *   npm run check:live -- https://your-live-link
 *   npm run check:live                               (checks http://localhost:3000)
 *
 * It fails (exit code 1) when a reader would not get the app: a page that arrives as a "Loading"
 * placeholder, a title missing from <head>, a host's warning or sign-in page in front of the app,
 * links in llms.txt or robots.txt that point at another address, or a cold start slow enough for
 * an agent's fetch to give up.
 */
import { readPage } from "@/lib/page-text";

const AGENTS: Record<string, string> = {
  browser:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  googlebot: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  claudebot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
  gptbot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
  script: "python-requests/2.32.3",
  // A client that sends an empty User-Agent.
  nameless: "",
};

/** A fetch that takes longer than this is reported: many agents give up around 10 to 30 seconds. */
const SLOW_MS = 5000;
const TIMEOUT_MS = 45_000;

interface Fetched {
  status: number;
  ms: number;
  type: string;
  body: string;
  finalUrl: string;
}

async function get(url: string, agent: string): Promise<Fetched> {
  const started = performance.now();
  const response = await fetch(url, {
    headers: { "user-agent": agent, accept: "text/html,application/json,text/plain,*/*" },
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = await response.text();
  return {
    status: response.status,
    ms: Math.round(performance.now() - started),
    type: response.headers.get("content-type") ?? "",
    body,
    finalUrl: response.url,
  };
}

const problems: string[] = [];
const notes: string[] = [];

function check(ok: boolean, message: string): void {
  if (!ok) problems.push(message);
}

function row(...cells: (string | number)[]): void {
  console.log(`| ${cells.join(" | ")} |`);
}

async function main(): Promise<void> {
  const origin = (process.argv[2] ?? "http://localhost:3000").replace(/\/+$/, "");
  console.log(`Checking ${origin} as a reader with no JavaScript\n`);

  // 1. The first request after a deploy or a sleep is the one a visiting agent may be making.
  const first = await get(`${origin}/api/health`, AGENTS.script!);
  check(first.status === 200, `/api/health answered ${first.status}, not 200.`);
  if (first.ms > SLOW_MS) {
    notes.push(
      `The first request took ${first.ms} ms. If the host puts the app to sleep, an agent's fetch may time out: use an always-on instance.`,
    );
  }

  // 2. The worked examples, to compare against the page a person reads.
  const about = await get(`${origin}/api/about`, AGENTS.script!);
  let featuredTotal: string | null = null;
  try {
    const parsed = JSON.parse(about.body) as {
      ok: boolean;
      data?: { examples?: { total: string; usualCount: number }[] };
    };
    featuredTotal = parsed.data?.examples?.find((example) => example.usualCount > 0)?.total ?? null;
  } catch {
    // Reported below.
  }
  check(
    about.status === 200 && featuredTotal !== null,
    "/api/about did not return the worked examples as JSON.",
  );

  // 3. The two pages, under each name.
  console.log("| Page | Read as | Status | Time | Title in head | Hidden segments | Words readable |");
  console.log("| --- | --- | ---: | ---: | --- | ---: | ---: |");
  for (const path of ["/", "/about"]) {
    for (const [name, agent] of Object.entries(AGENTS)) {
      const page = await get(`${origin}${path}`, agent);
      const read = readPage(page.body);
      row(
        path,
        name,
        page.status,
        `${page.ms} ms`,
        read.title ? "yes" : "NO",
        read.hiddenSegments,
        read.words,
      );
      const who = `${path} read as ${name}`;
      check(page.status === 200, `${who}: status ${page.status}.`);
      check(
        new URL(page.finalUrl).origin === new URL(origin).origin,
        `${who}: redirected away to ${page.finalUrl}.`,
      );
      check(
        read.title !== null && read.title.includes("Kirana Talk"),
        `${who}: the title in <head> is ${read.title === null ? "missing" : `"${read.title}"`}. If it names your host, a warning or sign-in page is in front of the app.`,
      );
      check(read.description !== null, `${who}: no meta description in <head>.`);
      check(
        read.hiddenSegments === 0,
        `${who}: ${read.hiddenSegments} part(s) of the page arrive hidden, waiting for a script. A reader with no JavaScript sees a placeholder.`,
      );
      check(read.structuredData.length > 0, `${who}: no JSON-LD structured data.`);
      if (page.ms > SLOW_MS) notes.push(`${who} took ${page.ms} ms.`);
      const text = read.text.join(" ");
      if (path === "/") {
        check(
          read.words >= 60,
          `${who}: only ${read.words} words are readable; the home screen should give far more.`,
        );
        check(
          read.links.includes("/about"),
          `${who}: no link to /about, so a reader cannot find the page that explains the app.`,
        );
      } else {
        check(
          read.words >= 1200,
          `${who}: only ${read.words} words are readable; the About page is much longer.`,
        );
        check(text.includes("Say the order. Send the bill."), `${who}: the tagline is missing.`);
        check(
          featuredTotal !== null && text.includes(featuredTotal),
          `${who}: the worked bill's total (${featuredTotal ?? "unknown"}) is not on the page.`,
        );
      }
    }
  }

  // 4. The plain-text files.
  console.log("\n| File | Status | Type | Size |");
  console.log("| --- | ---: | --- | ---: |");
  const files = ["/llms.txt", "/llms-full.txt", "/robots.txt", "/sitemap.xml"];
  for (const path of files) {
    const file = await get(`${origin}${path}`, AGENTS.claudebot!);
    row(path, file.status, file.type.split(";")[0] ?? "", `${file.body.length} chars`);
    check(file.status === 200, `${path}: status ${file.status}.`);
    check(!/<html/i.test(file.body), `${path}: got an HTML page, not the file.`);
    if (path === "/llms.txt") {
      check(file.body.startsWith("# Kirana Talk"), "/llms.txt does not start with the project's name.");
      check(
        file.body.includes(`${origin}/about`),
        `/llms.txt links do not use ${origin}. Set PUBLIC_BASE_URL, or check the proxy's forwarded headers.`,
      );
    }
    if (path === "/llms-full.txt") {
      check(
        featuredTotal !== null && file.body.includes(featuredTotal),
        "/llms-full.txt does not contain the worked bill.",
      );
    }
    if (path === "/robots.txt") {
      check(!/^Disallow:\s*\/\s*$/im.test(file.body), "/robots.txt disallows the whole site.");
      check(
        file.body.includes(`${origin}/sitemap.xml`),
        `/robots.txt does not point at ${origin}/sitemap.xml.`,
      );
    }
    if (path === "/sitemap.xml") {
      check(file.body.includes(`${origin}/about`), `/sitemap.xml does not list ${origin}/about.`);
    }
  }

  console.log("");
  for (const note of notes) console.log(`Note: ${note}`);
  if (problems.length === 0) {
    console.log("All checks passed: the app and its About page read correctly with no JavaScript.");
    return;
  }
  console.log(`${problems.length} problem(s):`);
  for (const problem of [...new Set(problems)]) console.log(`- ${problem}`);
  process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(`Could not reach the site: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
