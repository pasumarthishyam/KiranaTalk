/**
 * Screenshots of every screen and state, in Telugu, Hindi and English, for design review and the
 * README.
 *
 *   npm run screenshots -- --out docs/design-review/pass-1/before [--base http://localhost:3000]
 *     [--only te-360,en-1280]
 *
 * Needs a running app (`npm run dev` or `npm start`) with no API keys, so the demo shop and the
 * no-key path are what is captured, and Playwright's Chromium (`npx playwright install chromium`).
 * It changes the app's data: do not point it at a shop in real use. `docs/design-review/` is
 * git-ignored. `--only` takes `<lang>-<width>` labels: te, hi, en at 360, 390 or 1280.
 *
 * The demo shop is restored before each language and width so
 * bill numbers and data are the same on every run; at the end the demo is restored and the
 * language set back to Telugu. Phones are 360x800 and 390x844 at 2x with touch; desktop is
 * 1280x800 at 1x. Files are named `<lang>-<width>-<nn>-<screen>.png`; bill images are saved at full
 * size as `<lang>-<width>-bill-<long|short>.png`. Exits 1 on the first failed step, naming it.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import type { Lang } from "@/engine/types";
import { LANG_NAMES, translate, type MessageKey, type MessageVars } from "@/i18n";
import samples from "../seed/samples/samples.json";

interface Viewport {
  width: number;
  height: number;
  phone: boolean;
}

const PHONES: Viewport[] = [
  { width: 360, height: 800, phone: true },
  { width: 390, height: 844, phone: true },
];
const DESKTOP: Viewport = { width: 1280, height: 800, phone: false };
const VIEWPORTS: Viewport[] = [...PHONES, DESKTOP];
const LANGS: Lang[] = ["te", "hi", "en"];
/** Every run's label, in the order they are captured. */
const RUN_LABELS = LANGS.flatMap((lang) => VIEWPORTS.map((viewport) => runLabel(lang, viewport)));

function runLabel(lang: Lang, viewport: Viewport): string {
  return `${lang}-${viewport.width}`;
}

const MOBILE_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36";

/** The real typed list from spec 7.4. */
const TYPED_LIST = [
  "Rice 2",
  "Oil",
  "Batani 6",
  "Chinthapandu 1 1/2",
  "Chana pow 1/2",
  "Tasting 1kg",
  "Yendi mirchi 1/4",
  "Menthi 1",
  "Milmaker 2",
].join("\n");

/**
 * An order for the usual buyer (Lakshmi Curry Point) that shows all five line marks: a quantity
 * that differs from the usual (changed), no quantity (usual quantity), an item with no rate
 * (Rate?), a rate set days ago (old rate: the demo seed back-dates groundnut oil), a word no item
 * matches and a quantity far above the usual (both unclear).
 */
const MARKS_ORDER = [
  "toor dal 8 kg",
  "chana dal",
  "nutmeg 100 g",
  "groundnut oil 2 l",
  "zorblax 2",
  "pasupu 5 kg",
  "rice 2 bag",
  "oil 10 packet",
].join("\n");
const SHORT_ORDER = ["rice 2 bag", "oil 10 packet", "sugar 5 kg"].join("\n");
const LONG_SAMPLE = "curry-point-voice-note";
const DEMO_BUYER_ID = 1;

/** The long sample's entry in the seed, for its title in each language. */
function longSample(): (typeof samples)[number] {
  const sample = samples.find((candidate) => candidate.id === LONG_SAMPLE);
  if (!sample) throw new Error(`seed/samples/samples.json has no sample "${LONG_SAMPLE}"`);
  return sample;
}

/** Item searches that find dals in each language. */
const SEARCH: Record<Lang, string> = { te: "పప్పు", hi: "दाल", en: "dal" };
/** Rate changes typed into "Say rate changes": one new rate and one said at its current value. */
const RATE_CHANGES = "toor dal 150, sugar 45";
/** Items typed in onboarding step 3. */
const ONBOARDING_ITEMS = "kandi pappu kilo 140, sugar kilo 45, oil packet 135";

interface Options {
  out: string;
  base: string;
  /** Runs to capture, like ["te-360", "en-1280"]; empty means all. */
  only: string[];
}

const USAGE = "Usage: --out <dir> [--base <url>] [--only te-360,en-1280]";

function parseArgs(argv: string[]): Options {
  let out: string | null = null;
  let base = "http://localhost:3000";
  let only: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = argv[i + 1];
    if (arg === "--out" && value) {
      out = value;
      i += 1;
    } else if (arg === "--base" && value) {
      base = value.replace(/\/$/, "");
      i += 1;
    } else if (arg === "--only" && value) {
      only = value.split(",").map((part) => part.trim());
      i += 1;
    } else {
      throw new Error(`Unknown argument "${arg}". ${USAGE}`);
    }
  }
  if (!out) throw new Error(`Missing --out <dir>. ${USAGE}`);
  const unknown = only.filter((label) => !RUN_LABELS.includes(label));
  if (unknown.length > 0) {
    throw new Error(`Unknown --only label "${unknown.join(", ")}". Labels: ${RUN_LABELS.join(", ")}`);
  }
  return { out: resolve(out), base, only };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A failure that names the step it happened in; nested steps keep the innermost name. */
class StepError extends Error {
  constructor(step: string, cause: unknown) {
    super(`Step failed: ${step}\n${cause instanceof Error ? (cause.stack ?? cause.message) : String(cause)}`);
  }
}

async function step<T>(name: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof StepError) throw error;
    throw new StepError(name, error);
  }
}

interface ApiEnvelope<T> {
  ok: boolean;
  data: T;
}

interface OrderBody {
  id: number;
}

/** The app's JSON API, for setting up data faster and more reliably than clicking through it. */
class Api {
  constructor(private readonly base: string) {}

  async call<T>(method: "GET" | "POST" | "PATCH", path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.base}${path}`, {
        method,
        headers: body === undefined ? undefined : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      throw new Error(`Could not reach ${this.base} (is the app running?): ${String(error)}`);
    }
    const text = await response.text();
    let json: ApiEnvelope<T> | null = null;
    try {
      json = JSON.parse(text) as ApiEnvelope<T>;
    } catch {
      // Not JSON (a proxy or a crash page): reported below with the raw text.
    }
    if (!response.ok || !json?.ok) {
      throw new Error(`${method} ${path} answered ${response.status}: ${text.slice(0, 500)}`);
    }
    return json.data;
  }

  restoreDemo(): Promise<unknown> {
    return this.call("POST", "/api/shop/demo", {});
  }

  setLanguage(language: Lang): Promise<unknown> {
    return this.call("PATCH", "/api/shop", { language });
  }

  async createOrder(body: { text: string } | { sampleId: string }): Promise<number> {
    const data = await this.call<{ order: OrderBody }>("POST", "/api/orders", body);
    return data.order.id;
  }

  setBuyer(orderId: number, buyerId: number): Promise<unknown> {
    return this.call("PATCH", `/api/orders/${orderId}`, { buyerId });
  }

  setStatus(orderId: number, status: "sent" | "confirmed" | "packed"): Promise<unknown> {
    return this.call("PATCH", `/api/orders/${orderId}`, { status });
  }

  /** A draft for the demo buyer, made from typed text or a sample. */
  async draftForBuyer(body: { text: string } | { sampleId: string }): Promise<number> {
    const id = await this.createOrder(body);
    await this.setBuyer(id, DEMO_BUYER_ID);
    return id;
  }
}

/** One language at one width: names files and finds elements by their translated names. */
class Run {
  private counter = 0;

  constructor(
    readonly page: Page,
    readonly lang: Lang,
    readonly viewport: Viewport,
    readonly opts: Options,
  ) {}

  /** Continues another run's file numbering (a second page in the same language and width). */
  adoptCounter(other: Run): void {
    this.counter = other.counter;
  }

  t(key: MessageKey, vars?: MessageVars): string {
    return translate(this.lang, key, vars);
  }

  url(path: string): string {
    return `${this.opts.base}${path}`;
  }

  fileName(slug: string): string {
    return join(this.opts.out, `${this.lang}-${this.viewport.width}-${slug}.png`);
  }

  /** The next numbered file slug, so files sort in the order they were taken. */
  private nextName(slug: string): string {
    this.counter += 1;
    return `${String(this.counter).padStart(2, "0")}-${slug}`;
  }

  /** Waits for fonts and a quiet moment, then saves the viewport. */
  async shot(slug: string, settleMs = 350): Promise<void> {
    const name = this.nextName(slug);
    await step(`${runLabel(this.lang, this.viewport)} screenshot ${name}`, async () => {
      await this.page.evaluate(() => document.fonts.ready.then(() => undefined));
      if (settleMs > 0) await this.page.waitForTimeout(settleMs);
      await this.hideDevBadge();
      await this.page.screenshot({ path: this.fileName(name), animations: "allow" });
    });
  }

  /** Saves the viewport right now, with no waiting (animation frames). */
  async shotNow(slug: string): Promise<void> {
    const name = this.nextName(slug);
    await this.hideDevBadge();
    await this.page.screenshot({ path: this.fileName(name), animations: "allow" });
  }

  /** `next dev` floats its "N" badge over the bottom-left corner; it is not part of the app. */
  private async hideDevBadge(): Promise<void> {
    await this.page.evaluate(() =>
      document.querySelectorAll<HTMLElement>("nextjs-portal").forEach((badge) => {
        badge.style.display = "none";
      }),
    );
  }

  /** Takes focus off the field just typed in, so no caret or focus ring is captured. */
  async blur(): Promise<void> {
    await this.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  }

  async goto(path: string): Promise<void> {
    await this.page.goto(this.url(path), { waitUntil: "networkidle", timeout: 120_000 });
  }

  heading(name: string): Locator {
    return this.page.getByRole("heading", { level: 1, name, exact: true });
  }

  dialog(): Locator {
    return this.page.getByRole("dialog");
  }

  button(key: MessageKey, vars?: MessageVars): Locator {
    return this.page.getByRole("button", { name: this.t(key, vars), exact: true });
  }

  async closeSheet(): Promise<void> {
    await this.page.keyboard.press("Escape");
    await this.dialog().waitFor({ state: "detached", timeout: 10_000 });
  }

  /** Opens the samples sheet and picks the long sample, by its title in this language. */
  async pickLongSample(): Promise<void> {
    await this.button("home.tileSample").click();
    const sheet = this.dialog();
    await sheet.waitFor();
    await this.page.waitForTimeout(500);
    await sheet
      .getByRole("button", { name: new RegExp(`^${escapeRegExp(longSample().title[this.lang])}`) })
      .first()
      .click();
  }

  /** The bill image once it is drawn. */
  async billImage(): Promise<Locator> {
    const image = this.page.getByRole("img", {
      name: new RegExp(`^${escapeRegExp(this.t("bill.title"))} KT-`),
    });
    await image.waitFor({ state: "visible", timeout: 60_000 });
    return image;
  }

  /** The bill `<img>` (a blob: URL) written to disk at its natural size. */
  async saveBillImage(slug: string): Promise<void> {
    const image = await this.billImage();
    const base64 = await image.evaluate(async (element) => {
      const blob = await fetch((element as HTMLImageElement).src).then((response) => response.blob());
      return new Promise<string>((done, fail) => {
        const reader = new FileReader();
        reader.onload = () => done(String(reader.result).replace(/^data:[^,]+,/, ""));
        reader.onerror = () => fail(reader.error);
        reader.readAsDataURL(blob);
      });
    });
    writeFileSync(this.fileName(slug), Buffer.from(base64, "base64"));
  }
}

async function newContext(browser: Browser, viewport: Viewport): Promise<BrowserContext> {
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    deviceScaleFactor: viewport.phone ? 2 : 1,
    isMobile: viewport.phone,
    hasTouch: viewport.phone,
    userAgent: viewport.phone ? MOBILE_UA : undefined,
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    acceptDownloads: true,
  });
  await context.grantPermissions(["microphone"]);
  return context;
}

/** Home: empty, its sheets, the mic, the Working panel, Whose order?, and Home with orders. */
async function homeAndOrderFlow(run: Run, api: Api): Promise<void> {
  const { page } = run;

  await step("home empty", async () => {
    await run.goto("/");
    await page.getByRole("heading", { level: 1 }).first().waitFor();
    await run.shot("home-empty");
  });

  await step("language sheet", async () => {
    await page
      .getByRole("button", { name: run.t("home.languageButton", { lang: LANG_NAMES[run.lang] }) })
      .click();
    await run.dialog().waitFor();
    await run.shot("language-sheet", 600);
    await run.closeSheet();
  });

  await step("samples sheet", async () => {
    await run.button("home.tileSample").click();
    await run.dialog().waitFor();
    await run.shot("samples-sheet", 600);
    await run.closeSheet();
  });

  await step("paste sheet", async () => {
    await run.button("home.tilePaste").click();
    await run
      .dialog()
      .getByRole("textbox", { name: run.t("home.pasteLabel") })
      .fill(TYPED_LIST);
    await run.blur();
    await run.shot("paste-sheet", 600);
    await run.closeSheet();
  });

  await step("mic listening", async () => {
    await page
      .getByRole("button", { name: run.t("home.sayOrder"), exact: true })
      .first()
      .click();
    await page.waitForTimeout(1500);
    await run.shot("mic-after-1500ms", 0);
    await run.goto("/");
  });

  await step("working panel", async () => {
    await run.pickLongSample();
    await page.waitForTimeout(250);
    await run.shotNow("working");
  });

  // The spoken sample names its buyer, so the draft opens with the buyer already on it.
  await step("draft from sample", async () => {
    await page.getByRole("list", { name: run.t("draft.linesLabel") }).waitFor({ timeout: 60_000 });
    await page.waitForURL((url) => !url.search.includes("new=1"), { timeout: 20_000 });
    await run.shot("draft-sample");
  });

  await step("buyer sheet", async () => {
    // The strip's "Change" (its accessible name also names the buyer).
    await page
      .getByRole("button")
      .filter({ hasText: run.t("buyerPick.change") })
      .click();
    await run.dialog().waitFor();
    await run.shot("buyer-sheet", 600);
  });

  await step("new buyer sheet", async () => {
    await run
      .dialog()
      .getByRole("button", { name: run.t("buyerPick.newBuyer"), exact: true })
      .click();
    // The buyer sheet closes before "New buyer" opens, so only one dialog is left to capture.
    await page.getByRole("dialog", { name: run.t("buyerPick.title") }).waitFor({ state: "detached" });
    await page.getByRole("dialog", { name: run.t("buyers.newBuyer") }).waitFor();
    await run.shot("new-buyer-sheet", 600);
    await run.closeSheet();
  });

  // A typed list names no buyer: the draft offers the best match as one tap.
  await step("draft with buyer suggestion", async () => {
    const id = await api.createOrder({ text: TYPED_LIST });
    await run.goto(`/orders/${id}`);
    const whose = page.getByRole("group", { name: run.t("buyerPick.title") });
    await whose.waitFor();
    await run.shot("draft-suggest-buyer");
    await whose.getByRole("button").first().click();
    await page.getByRole("group", { name: run.t("buyerPick.title") }).waitFor({ state: "detached" });
    await run.shot("draft-buyer-picked", 300);
  });

  await step("home with orders", async () => {
    await api.createOrder({ text: TYPED_LIST });
    await run.goto("/");
    await run.shot("home-orders");
  });
}

/** The five-mark draft, its sheets, the arrival frames, a sent order and the Bill screen. */
async function draftAndBill(run: Run, api: Api): Promise<void> {
  const { page } = run;
  const lines = page.getByRole("list", { name: run.t("draft.linesLabel") });

  const marksId = await step("create marks order", () => api.draftForBuyer({ text: MARKS_ORDER }));

  await step("draft with marks", async () => {
    await run.goto(`/orders/${marksId}`);
    await lines.waitFor();
    await run.shot("draft-marks");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await run.shot("draft-bottom");
  });

  await step("line sheet", async () => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await lines.getByRole("button").first().click();
    await run.dialog().waitFor();
    await run.shot("line-sheet", 600);
    await run
      .dialog()
      .getByRole("group", { name: run.t("draft.unit") })
      .scrollIntoViewIfNeeded();
    await run
      .dialog()
      .getByRole("button", { name: run.t("units.g"), exact: true })
      .click();
    await run.shot("unit-picker", 300);
    await run.closeSheet();
  });

  await step("item picker loading", async () => {
    // Hold the item list back, as a slow network would, to see the sheet before the list arrives.
    await page.route("**/api/items**", async (route) => {
      await new Promise((done) => setTimeout(done, 1500));
      await route.continue().catch(() => undefined);
    });
    await page.getByRole("button", { name: run.t("draft.addItem"), exact: true }).click();
    await run.dialog().waitFor();
    await page.waitForTimeout(500);
    await run.shotNow("item-picker-loading");
    await page.unroute("**/api/items**");
    await run.closeSheet();
  });

  await step("item picker", async () => {
    await page.getByRole("button", { name: run.t("draft.addItem"), exact: true }).click();
    const search = run.dialog().getByRole("searchbox", { name: run.t("draft.searchLabel") });
    await search.waitFor();
    await run.shot("item-picker", 600);
    await search.fill(SEARCH[run.lang]);
    await page.waitForTimeout(700);
    await run.blur();
    await run.shot("item-picker-search", 300);
    await run.closeSheet();
  });

  await step("draft arrival", async () => {
    const id = await api.draftForBuyer({ sampleId: LONG_SAMPLE });
    // Compile the route first so the frames time the animation, not the dev server.
    await run.goto(`/orders/${id}`);
    const fresh = await api.draftForBuyer({ sampleId: LONG_SAMPLE });
    await page.goto(run.url(`/orders/${fresh}?new=1`), { waitUntil: "commit" });
    await lines.waitFor({ state: "attached" });
    const start = Date.now();
    for (const at of [0, 200, 500, 1200]) {
      const wait = start + at - Date.now();
      if (wait > 0) await page.waitForTimeout(wait);
      await run.shotNow(`arrival-${String(at).padStart(4, "0")}ms`);
    }
    await page.waitForTimeout(2500);
    await run.shot("arrival-final");
    await run.goto(`/orders/${fresh}`);
    await run.shot("arrival-normal-load");
  });

  const longId = await step("create long order", () => api.draftForBuyer({ sampleId: LONG_SAMPLE }));

  await step("bill screen", async () => {
    await run.goto(`/orders/${longId}/bill`);
    await run.saveBillImage("bill-long");
    await run.shot("bill-screen");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await run.shot("bill-screen-bottom");
  });

  await step("bill sent", async () => {
    // Headless Chromium has no share sheet, so Share falls back to a download and offers "Mark as sent".
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: run.t("billScreen.share"), exact: true }).click();
    await download;
    await page.getByRole("button", { name: run.t("billScreen.markAsSent"), exact: true }).click();
    await page
      .getByRole("status")
      .filter({ hasText: run.t("status.sent") })
      .first()
      .waitFor();
    await run.shot("bill-sent", 500);
  });

  await step("sent order", async () => {
    await run.goto(`/orders/${longId}`);
    await lines.waitFor();
    await run.shot("sent-order");
  });

  await step("short bill", async () => {
    const shortId = await api.draftForBuyer({ text: SHORT_ORDER });
    await run.goto(`/orders/${shortId}/bill`);
    await run.saveBillImage("bill-short");
    await api.setStatus(shortId, "sent");
  });
}

async function buyersScreens(run: Run): Promise<void> {
  const { page } = run;
  await step("buyers", async () => {
    await run.goto("/buyers");
    await run.shot("buyers");
  });
  await step("buyer page", async () => {
    await run.goto(`/buyers/${DEMO_BUYER_ID}`);
    await run.shot("buyer-page");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await run.shot("buyer-page-bottom");
  });
  await step("buyer new order sheet", async () => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await run.button("buyers.newOrder").click();
    await run.dialog().waitFor();
    await run.shot("buyer-new-order-sheet", 600);
    await run.closeSheet();
  });
}

async function ratesScreens(run: Run): Promise<void> {
  const { page } = run;
  const filter = (key: MessageKey) =>
    page
      .getByRole("radiogroup", { name: run.t("rates.filterLabel") })
      .getByRole("radio", { name: new RegExp(`^${run.t(key)}`) });

  await step("rates", async () => {
    await run.goto("/rates");
    await run.shot("rates");
  });
  await step("rates needs rate", async () => {
    await filter("rates.needsRate").click();
    await run.shot("rates-needs-rate");
    await filter("rates.old").click();
    await run.shot("rates-old");
    await filter("rates.all").click();
  });
  await step("rates search", async () => {
    await page.getByRole("searchbox").fill(SEARCH[run.lang]);
    await run.blur();
    await run.shot("rates-search");
  });
  await step("rate sheet", async () => {
    await page.getByRole("main").getByRole("button").first().click();
    await run.dialog().waitFor();
    await run.shot("rate-sheet", 600);
    await run.closeSheet();
    await page.getByRole("searchbox").fill("");
  });
  await step("rates voice result", async () => {
    await page.getByRole("button", { name: run.t("rates.typeTitle"), exact: true }).click();
    const sheet = run.dialog();
    await sheet.getByRole("textbox", { name: run.t("rates.changesLabel") }).fill(RATE_CHANGES);
    await run.shot("rates-type-sheet", 600);
    await sheet.getByRole("button", { name: run.t("rates.update"), exact: true }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: run.t("common.done"), exact: true })
      .waitFor({ timeout: 30_000 });
    await run.shot("rates-voice-result", 600);
    await run.closeSheet();
  });
}

async function moreScreens(run: Run): Promise<void> {
  const { page } = run;
  await step("more", async () => {
    await run.goto("/more");
    await run.shot("more");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await run.shot("more-bottom");
  });
  await step("restore confirm", async () => {
    await page.getByRole("button", { name: new RegExp(`^${run.t("more.restore")}`) }).click();
    await run.dialog().waitFor();
    await run.shot("restore-confirm", 600);
    await run.closeSheet();
  });
}

async function onboardingScreens(run: Run): Promise<void> {
  const { page } = run;
  const primary = (key: MessageKey) =>
    page
      .getByRole("contentinfo")
      .getByRole("button", { name: run.t(key), exact: true })
      .or(page.getByRole("button", { name: run.t(key), exact: true }).last());

  await step("onboarding intro", async () => {
    await run.goto("/onboarding");
    await run.shot("onboarding-intro");
  });
  await step("onboarding language", async () => {
    await run.button("onboarding.continue").click();
    await page.getByRole("heading", { level: 2 }).first().waitFor();
    await run.shot("onboarding-1-language");
  });
  await step("onboarding name", async () => {
    await primary("onboarding.next").first().click();
    await run.shot("onboarding-2-name");
    await run.button("voice.typeInstead").click();
    await page.getByRole("textbox", { name: run.t("onboarding.shopNameLabel") }).fill("Sri Lakshmi Kirana");
    await run.blur();
    await run.shot("onboarding-2-name-typed");
  });
  await step("onboarding items", async () => {
    await primary("onboarding.next").first().click();
    await run.shot("onboarding-3-items");
    await run.button("voice.typeInstead").click();
    await page.getByRole("textbox", { name: run.t("onboarding.typeItemsLabel") }).fill(ONBOARDING_ITEMS);
    await run.button("common.add").click();
    await page.getByText(run.t("onboarding.addedMany", { count: 3 })).waitFor({ timeout: 30_000 });
    await run.shot("onboarding-3-items-added");
  });
  await step("onboarding review", async () => {
    await primary("onboarding.next").first().click();
    await run.shot("onboarding-4-review");
  });
  await step("onboarding how to send", async () => {
    await primary("common.done").first().click();
    await run.shot("onboarding-5-how-to-send");
  });
}

async function statsScreen(run: Run, slug: string): Promise<void> {
  await step(`stats ${slug}`, async () => {
    await run.goto("/stats");
    await run.shot(slug);
  });
}

async function notFound(run: Run): Promise<void> {
  await step("not found", async () => {
    await run.page.goto(run.url("/no-such-page"), { waitUntil: "networkidle" });
    await run.shot("not-found");
  });
}

/** Browser speech that refuses the microphone, as when the user blocked it for this site. */
const BLOCKED_MIC_SCRIPT = `(() => {
  class BlockedRecognition {
    constructor() { this.onresult = null; this.onerror = null; this.onend = null; }
    start() {
      setTimeout(() => {
        if (this.onerror) this.onerror({ error: "not-allowed" });
        if (this.onend) this.onend();
      }, 50);
    }
    stop() {}
    abort() {}
  }
  window.SpeechRecognition = BlockedRecognition;
  window.webkitSpeechRecognition = BlockedRecognition;
})();`;

/**
 * The unhappy paths: a blocked microphone on Home, a voice note picked with no speech key, a
 * network failure while making a bill and while loading the item list, and an order that is gone.
 */
async function unhappyPaths(run: Run, api: Api, browser: Browser): Promise<void> {
  const { page } = run;

  await step("mic blocked", async () => {
    const context = await newContext(browser, run.viewport);
    try {
      await context.addInitScript(BLOCKED_MIC_SCRIPT);
      const blocked = new Run(await context.newPage(), run.lang, run.viewport, run.opts);
      blocked.adoptCounter(run);
      await blocked.goto("/");
      await blocked.page
        .getByRole("button", { name: blocked.t("home.sayOrder"), exact: true })
        .first()
        .click();
      await blocked.page.getByRole("button", { name: blocked.t("voice.typeInstead"), exact: true }).waitFor();
      await blocked.shot("home-mic-blocked");
      run.adoptCounter(blocked);
    } finally {
      await context.close();
    }
  });

  await step("voice note without key", async () => {
    await run.goto("/");
    await page.locator('input[type="file"]').setInputFiles({
      name: "order.ogg",
      mimeType: "audio/ogg",
      buffer: Buffer.from("OggS"),
    });
    await page.getByText(run.t("errors.KEY_NOT_SET")).waitFor();
    await run.shot("home-voice-note-no-key");
  });

  await step("network failure on home", async () => {
    await run.goto("/");
    await page.route("**/api/orders", (route) => route.abort("internetdisconnected"));
    await run.pickLongSample();
    await page.getByRole("button", { name: run.t("common.retry"), exact: true }).waitFor({ timeout: 20_000 });
    await run.shot("home-network-error");
    await page.unroute("**/api/orders");
  });

  await step("network failure in item picker", async () => {
    const id = await api.draftForBuyer({ text: SHORT_ORDER });
    await run.goto(`/orders/${id}`);
    await page.route("**/api/items**", (route) => route.abort("internetdisconnected"));
    await page.getByRole("button", { name: run.t("draft.addItem"), exact: true }).click();
    await run
      .dialog()
      .getByRole("button", { name: run.t("common.retry"), exact: true })
      .waitFor({ timeout: 20_000 });
    await run.shot("item-picker-network-error", 400);
    await page.unroute("**/api/items**");
    await run.closeSheet();
  });

  await step("order not found", async () => {
    await run.goto("/orders/999999");
    await run.shot("order-not-found");
  });
}

/** A brand-new shop right after onboarding: no buyers, no orders, every rate missing. */
async function firstRun(run: Run, api: Api): Promise<void> {
  const { page } = run;
  await step("first run setup", () =>
    api.call("POST", "/api/onboarding/complete", {
      shopName: "Sri Lakshmi Kirana",
      language: run.lang,
      items: [],
    }),
  );
  await step("first run home", async () => {
    await run.goto("/");
    await run.shot("first-run-home");
  });
  await step("first run buyers", async () => {
    await run.goto("/buyers");
    await run.shot("first-run-buyers");
  });
  await step("first run rates", async () => {
    await run.goto("/rates");
    await run.shot("first-run-rates");
    await page
      .getByRole("radiogroup", { name: run.t("rates.filterLabel") })
      .getByRole("radio", { name: new RegExp(`^${run.t("rates.old")}`) })
      .click();
    await run.shot("first-run-rates-old");
  });
  await step("first run stats", async () => {
    await run.goto("/stats");
    await run.shot("first-run-stats");
  });
  await step("first run draft with no buyers", async () => {
    const id = await api.createOrder({ text: SHORT_ORDER });
    await run.goto(`/orders/${id}`);
    await run.shot("first-run-draft-no-buyer");
    await run.button("buyerPick.addBuyer").click();
    await run.dialog().waitFor();
    await run.shot("first-run-buyer-sheet", 600);
    await run.closeSheet();
  });
  await step("first run restore demo", async () => {
    await api.restoreDemo();
    await api.setLanguage(run.lang);
  });
}

async function phoneRun(run: Run, api: Api, browser: Browser): Promise<void> {
  await statsScreen(run, "stats-empty");
  await homeAndOrderFlow(run, api);
  await draftAndBill(run, api);
  await statsScreen(run, "stats-data");
  await buyersScreens(run);
  await ratesScreens(run);
  await moreScreens(run);
  await notFound(run);
  await onboardingScreens(run);
  await unhappyPaths(run, api, browser);
  await firstRun(run, api);
}

async function desktopRun(run: Run, api: Api): Promise<void> {
  const { page } = run;
  await step("desktop home", async () => {
    await api.createOrder({ text: TYPED_LIST });
    await run.goto("/");
    await run.shot("home");
  });
  await step("desktop draft", async () => {
    const orderId = await api.draftForBuyer({ text: MARKS_ORDER });
    await run.goto(`/orders/${orderId}`);
    await run.shot("draft");
  });
  await step("desktop bill", async () => {
    const longId = await api.draftForBuyer({ sampleId: LONG_SAMPLE });
    await run.goto(`/orders/${longId}/bill`);
    await run.billImage();
    await run.shot("bill");
  });
  await step("desktop rates", async () => {
    await run.goto("/rates");
    await run.shot("rates");
  });
  await step("desktop more", async () => {
    await run.goto("/more");
    await run.shot("more");
  });
  await step("desktop onboarding", async () => {
    await run.goto("/onboarding");
    await run.button("onboarding.continue").click();
    await page.getByRole("heading", { level: 2 }).first().waitFor();
    await run.shot("onboarding-1-language");
  });
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  mkdirSync(opts.out, { recursive: true });
  const api = new Api(opts.base);
  const browser = await chromium.launch({
    args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  });
  let failed = false;
  try {
    for (const lang of LANGS) {
      for (const viewport of VIEWPORTS) {
        const label = runLabel(lang, viewport);
        if (opts.only.length > 0 && !opts.only.includes(label)) continue;
        await step(`${label} restore demo`, async () => {
          await api.restoreDemo();
          await api.setLanguage(lang);
        });
        const context = await newContext(browser, viewport);
        try {
          const run = new Run(await context.newPage(), lang, viewport, opts);
          await step(label, () => (viewport.phone ? phoneRun(run, api, browser) : desktopRun(run, api)));
          console.log(`${label}: done`);
        } finally {
          await context.close();
        }
      }
    }
  } catch (error) {
    failed = true;
    console.error(error instanceof Error ? error.message : error);
  } finally {
    await browser.close();
    try {
      await api.restoreDemo();
      await api.setLanguage("te");
    } catch (error) {
      failed = true;
      console.error("Step failed: final restore of the demo shop and Telugu\n", error);
    }
  }
  process.exit(failed ? 1 : 0);
}

// Errors before the browser starts (bad arguments, no Chromium installed) end up here.
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
