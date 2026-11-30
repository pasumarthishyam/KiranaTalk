import { expect, test, type APIRequestContext } from "@playwright/test";
import shop from "../seed/shop.json";
import { LIVE_URL } from "../src/content/story";
import { readPage } from "../src/lib/page-text";

/**
 * The live link as a program reads it: plain HTTP against the production build, no JavaScript.
 * An AI agent or a crawler handed the link must get the app and the page that explains it, not a
 * "Loading" placeholder with the content waiting for a script.
 */

const AGENTS = {
  browser: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
  claudebot:
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
  script: "python-requests/2.32.3",
  // A client that names itself nothing at all.
  nameless: "",
};

/** Every screen reachable by a plain link from Home. */
const SCREENS = ["/", "/buyers", "/buyers/1", "/rates", "/more", "/stats", "/onboarding", "/about"];

/** A screen must arrive whole: nothing behind a placeholder, its title and description in `<head>`. */
async function expectWhole(request: APIRequestContext, path: string, agent: string) {
  const response = await request.get(path, { headers: { "user-agent": agent } });
  expect(response.status(), path).toBe(200);
  const page = readPage(await response.text());
  expect(page.hiddenSegments, `${path}: content streamed behind a placeholder`).toBe(0);
  expect(page.title, `${path}: title in <head>`).toContain("Kirana Talk");
  expect(page.description, `${path}: description in <head>`).toBeTruthy();
  expect(page.structuredData, `${path}: JSON-LD`).toHaveLength(1);
  expect(page.words, `${path}: readable words`).toBeGreaterThan(10);
  return page;
}

for (const [name, agent] of Object.entries(AGENTS)) {
  test(`every screen arrives whole, read as ${name}`, async ({ request }) => {
    for (const path of SCREENS) await expectWhole(request, path, agent);
  });
}

test("a draft and its bill arrive whole too", async ({ request }) => {
  const created = await request.post("/api/orders", { data: { sampleId: "caterer-call" } });
  expect(created.status()).toBe(200);
  const { data } = (await created.json()) as { data: { order: { id: number } } };
  const id = data.order.id;
  expect(id).toBeGreaterThan(0);
  for (const agent of Object.values(AGENTS)) {
    const draft = await expectWhole(request, `/orders/${id}`, agent);
    // The priced lines are in the first response, not drawn in by a script.
    expect(draft.text.join(" ")).toContain("₹8,345");
    await expectWhole(request, `/orders/${id}/bill`, agent);
  }
});

test("Home tells a reader what the app is and where to learn more", async ({ request }) => {
  const page = readPage(await (await request.get("/")).text());
  const text = page.text.join(" ");
  expect(text).toContain(shop.name);
  // The desktop notes are in the document on every screen size, in English whatever the shop's
  // language: what the app is, how to try it (speak a list or upload a voice note), and the way in.
  expect(text).toContain("Kirana shops take orders as WhatsApp voice notes");
  expect(text).toContain("Try it in three steps");
  expect(text).toContain("upload a WhatsApp voice note");
  expect(text).toContain("About Kirana Talk");
  expect(page.links).toContain("/about");
  expect(page.description).toContain("It goes beyond dictation");
  // This server has no keys, so Home also points at the copy that has both switched on.
  expect(text).toContain("Voice notes and Claude matching are on in the live app");
  expect(page.links).toContain(LIVE_URL);
});

test("the About page, its Markdown twin and the JSON agree on the worked bill", async ({ request }) => {
  const api = (await (await request.get("/api/about")).json()) as {
    ok: boolean;
    data: {
      facts: { correctTotal: number; expectedTotal: number; sampleCount: number };
      running: { speech: string; understanding: string; liveUrl?: string | null };
      sameOrder: { agrees: boolean; variants: { total: string }[] };
      examples: {
        id: string;
        total: string;
        correctCount: number;
        expectedCount: number;
        lines: unknown[];
      }[];
    };
  };
  expect(api.ok).toBe(true);
  expect(api.data.facts.correctTotal).toBe(api.data.facts.expectedTotal);
  const featured = api.data.examples.find((example) => example.id === "tiffin-centre-same-as-yesterday");
  expect(featured).toBeDefined();
  if (!featured) return;

  const about = readPage(await (await request.get("/about")).text());
  const aboutText = about.text.join(" ");
  expect(about.words).toBeGreaterThan(1200);
  expect(aboutText).toContain("Say the order. Send the bill.");
  expect(aboutText).toContain(featured.total);
  expect(aboutText).toContain(`${api.data.facts.correctTotal} of ${api.data.facts.expectedTotal} lines`);
  for (const heading of [
    "One order, three languages",
    "Why every shop needs it",
    "Why a transcript is not enough",
    "Check it yourself",
    "What comes next",
  ]) {
    expect(aboutText).toContain(heading);
  }
  // The page says what this server can do: the test server runs with both keys blank.
  expect(aboutText).toContain("Running on this server now");
  expect(aboutText).toContain("no speech key is set on this server");
  // One order written six ways comes to one bill, in the JSON and on the page.
  expect(api.data.sameOrder.agrees).toBe(true);
  expect(api.data.sameOrder.variants).toHaveLength(6);
  expect(aboutText).toContain(`the same total, ${api.data.sameOrder.variants[0]?.total}.`);
  // With no keys the server names the copy that has both on: in the JSON, on the page and in llms.txt.
  expect(api.data.running).toEqual({ speech: "browser", understanding: "rules", liveUrl: LIVE_URL });
  expect(aboutText).toContain("Claude matching are both switched on at");

  const full = await request.get("/llms-full.txt");
  expect(full.headers()["content-type"]).toContain("text/markdown");
  const markdown = await full.text();
  for (const example of api.data.examples) expect(markdown).toContain(`**${example.total}**`);

  const index = await request.get("/llms.txt");
  expect(index.headers()["content-type"]).toContain("text/plain");
  const origin = new URL(index.url()).origin;
  const indexText = await index.text();
  expect(indexText.startsWith("# Kirana Talk\n")).toBe(true);
  expect(indexText).toContain(`(${origin}/about)`);
  expect(indexText).toContain(`(${LIVE_URL})`);
});

test("robots.txt and the sitemap open the site to crawlers and agents", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  const origin = new URL(robots.url()).origin;
  const rules = await robots.text();
  expect(rules).toMatch(/User-Agent: \*\nAllow: \//i);
  expect(rules).not.toMatch(/^Disallow:\s*\/\s*$/im);
  expect(rules).toContain(`Sitemap: ${origin}/sitemap.xml`);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain(`<loc>${origin}/about</loc>`);
});

test("a visitor reaches the About page from Home and comes back to the app", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: shop.name })).toBeVisible({ timeout: 90_000 });
  await page.getByRole("link", { name: /New here\? See what this app does/ }).click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole("heading", { level: 1, name: "About Kirana Talk" })).toBeVisible();
  await expect(page.getByText("Say the order. Send the bill.")).toBeVisible();
  // The worked bill is a real table that closes on its total.
  const bill = page.getByRole("table", { name: "Venkateswara Tiffin Centre" });
  await expect(bill.getByRole("row")).toHaveCount(18); // header, 16 lines, total
  await expect(bill.getByRole("row", { name: /Total/ })).toContainText("₹7,284");
  // Nothing spills sideways on a phone.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  await page.getByRole("link", { name: "Open the app" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: shop.name })).toBeVisible();
});
