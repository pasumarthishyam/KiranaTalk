import { expect, test, type Page } from "@playwright/test";
import samples from "../seed/samples/samples.json";
import shop from "../seed/shop.json";
import flow from "../src/i18n/flow.te.json";
import core from "../src/i18n/te.json";

/**
 * The no-key path a judge takes, in the seeded Telugu demo shop. Elements are found by role and
 * by their Telugu names from the i18n files, the way a person (or a screen reader) finds them.
 */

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

const TOTAL = /^₹[1-9][\d,]*(\.\d{2})?$/;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Opens Home; the first request also waits for the dev server to compile the page. */
async function openHome(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: shop.name })).toBeVisible({ timeout: 90_000 });
}

function draftLines(page: Page) {
  return page.getByRole("list", { name: flow.draft.linesLabel }).getByRole("listitem");
}

test.describe.configure({ timeout: 180_000 });

test("sample order to a shared bill image in three taps", async ({ page }) => {
  await openHome(page);
  await expect(page.getByText(core.demo.banner)).toBeVisible();

  // Tap 1: a sample order.
  await page.getByRole("button", { name: flow.home.tileSample, exact: true }).click();
  const sheet = page.getByRole("dialog", { name: flow.samples.title });
  const first = samples[0];
  if (!first) throw new Error("seed/samples/samples.json has no samples");
  await sheet
    .getByRole("button", { name: new RegExp(`^${escapeRegExp(first.title.te)}`) })
    .filter({ hasText: first.transcript.slice(0, 12) })
    .click();

  // Tap 2: the suggested buyer.
  await expect(page.getByRole("heading", { level: 1, name: flow.buyerPick.title })).toBeVisible({
    timeout: 60_000,
  });
  await page.getByRole("region", { name: flow.buyerPick.suggested }).getByRole("button").click();

  // The draft: priced lines and a total.
  await expect(draftLines(page).first()).toBeVisible({ timeout: 60_000 });
  expect(await draftLines(page).count()).toBeGreaterThanOrEqual(5);
  await expect(page.getByTestId("draft-total")).toHaveText(TOTAL);

  // Tap 3: Share bill opens the bill.
  await page.getByRole("button", { name: flow.draft.shareBill }).click();
  await expect(page.getByRole("heading", { level: 1, name: core.bill.title, exact: true })).toBeVisible({
    timeout: 60_000,
  });
  const image = page.getByRole("img", { name: new RegExp(`${escapeRegExp(core.bill.title)} KT-\\d{4}`) });
  await expect(image).toBeVisible({ timeout: 60_000 });
  expect(await image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(1080);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: flow.billScreen.download }).click();
  expect((await download).suggestedFilename()).toMatch(/^KT-\d{4}\.png$/);
});

test("a pasted typed list becomes a priced draft", async ({ page }) => {
  await openHome(page);
  await page.getByRole("button", { name: flow.home.tilePaste, exact: true }).click();
  const sheet = page.getByRole("dialog", { name: flow.home.pasteTitle });
  await sheet.getByRole("textbox", { name: flow.home.pasteLabel }).fill(TYPED_LIST);
  await sheet.getByRole("button", { name: flow.home.makeBill }).click();

  await expect(page.getByRole("heading", { level: 1, name: flow.buyerPick.title })).toBeVisible({
    timeout: 60_000,
  });
  await page.getByRole("button", { name: flow.buyerPick.skip }).click();

  await expect(draftLines(page)).toHaveCount(9, { timeout: 60_000 });
  await expect(page.getByTestId("draft-total")).toHaveText(TOTAL);
});

test("an audio file with no speech key says so and Home stays usable", async ({ page }) => {
  await openHome(page);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: flow.home.tileVoiceNote, exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: "order.ogg", mimeType: "audio/ogg", buffer: Buffer.from("OggS not really audio") });

  await expect(page.getByRole("alert").filter({ hasText: core.errors.KEY_NOT_SET })).toBeVisible();

  await page.getByRole("button", { name: flow.home.tilePaste, exact: true }).click();
  await expect(page.getByRole("dialog", { name: flow.home.pasteTitle })).toBeVisible();
});

test("a file that is not audio is turned away before upload", async ({ page }) => {
  await openHome(page);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: flow.home.tileVoiceNote, exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("rice 2") });

  await expect(page.getByRole("alert").filter({ hasText: core.errors.AUDIO_UNSUPPORTED })).toBeVisible();
});

test("a failed share lands on Home with its message and a clean URL", async ({ page }) => {
  await page.goto("/?shared=KEY_NOT_SET");
  await expect(page.getByRole("alert").filter({ hasText: core.errors.KEY_NOT_SET })).toBeVisible({
    timeout: 90_000,
  });
  await expect(page).toHaveURL(/\/$/);
});
