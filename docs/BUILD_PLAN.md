# Kirana Talk: build plan for Round 2

## Context

Kirana Talk turns a buyer's order (voice note, call recording, spoken order or typed list) into a priced bill image in the shop's language, which the retailer shares on WhatsApp. It is the Round 2 entry for India Runs on Voice (Scaler × Wispr Flow), theme Small business. The project folder `C:\Users\Hp\Documents\KiranaTalk` is empty, so this is a fresh build.

`KIRANA_TALK_SPEC.md` stays the source of truth for scope, data model, engine rules, screens and acceptance checks. This plan does not repeat it. It adds what the spec leaves open: the exact stack, the design system, the code structure, the build order, and what makes the repo read well to an automated evaluator and a human judge. Where research contradicts the spec, the change is listed in the next section.

The outcome wanted: a mobile-first app that looks and feels finished, runs from `docker compose up` with no keys, and shows real work behind it.

## What research changed

| Topic            | Spec says                              | Finding                                                                                                   | Plan                                                                                                                         |
| ---------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Speech model     | Saaras v3                              | Sarvam's docs now list `saaras:v4` as default and v3 as legacy                                            | Use `saaras:v4`, model string in one constant                                                                                |
| Better hearing   | Listen for the buyer's expected items  | v4 has a `keyterms` field: up to 50 terms that bias recognition                                           | Send the buyer's usual items (or the shop's top items) as `keyterms`                                                         |
| Audio formats    | Convert everything to WAV first        | Sarvam accepts OGG, Opus, M4A, AMR, MP3, WebM directly; the 30-second limit still holds                   | Keep ffmpeg, mainly to measure length and split long audio                                                                   |
| Output mode      | Native script                          | `codemix` writes English words (oil, sugar) in Latin and Telugu words in Telugu                           | Default `codemix`; compare with `transcribe` in the eval script                                                              |
| Bill image       | DOM to PNG with `html-to-image`        | DOM-to-image libraries are fragile with web fonts                                                         | Draw the bill on a canvas with one `drawBill()` function. The same function can run on the server later for the WhatsApp bot |
| Claude output    | "Confirm the structured-output method" | Current method is `client.messages.parse` with `zodOutputFormat`                                          | Use it; one zod schema is both the API contract and the type                                                                 |
| Deadline         | 30 Nov, 11:59 pm                       | The public page says 29 Nov, but the owner confirmed 30 Nov, 11:59 pm from the dashboard                  | Target: submit by 6 pm on 30 Nov. The build is submittable from the end of step 3                                            |
| Qualification    | Not mentioned                          | Public write-ups say submissions must be dictated through Wispr Flow, signed in with the registered email | Owner confirms on the dashboard and keeps dictating prompts with Flow                                                        |
| Judging criteria | Unknown                                | Still unpublished. The organisers' own words: "tools where voice is the main way in"                      | Build to the pass/fail rules plus the inferences in "Evaluator readiness"                                                    |

## Stack

One container, one codebase, no hosted services. Every choice below is the plain, well-trodden option.

| Layer         | Choice                                                                                                                                           | Why                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Framework     | Next.js 16 (App Router), React 19, TypeScript strict                                                                                             | UI and API in one service; Home renders on the server, so the port shows real content even to a script |
| Styling       | Tailwind CSS v4 with design tokens in `@theme`                                                                                                   | One token file drives every colour, size and radius                                                    |
| UI parts      | Own small component set; Radix primitives for dialogs, `vaul` for bottom sheets, `lucide-react` icons, `motion` for the few signature animations | A custom look, with accessibility handled by tested primitives. No template kit                        |
| Data          | SQLite file at `DATA_DIR`, Drizzle ORM, `better-sqlite3`                                                                                         | Starts with no keys; typed queries; migrations and seed run on first start                             |
| Validation    | zod at every API boundary and on model output                                                                                                    | Typed errors, no unchecked input                                                                       |
| Speech        | Provider interface: `sarvam`, `browser`, `fixture`, `none`                                                                                       | Spec 7.2                                                                                               |
| Understanding | Provider interface: `claude` (`@anthropic-ai/sdk`, default `claude-haiku-5-5`), `rules`                                                          | Spec 7.3 and 7.4. Any Claude error or timeout falls back to `rules`                                    |
| Audio         | `ffmpeg` in the image; `ffmpeg-static` as a dev dependency                                                                                       | This PC has no ffmpeg installed; tests still run                                                       |
| Fonts         | Inter, Noto Sans Telugu, Noto Sans Devanagari as local woff2 via `next/font/local`                                                               | The build never calls Google Fonts                                                                     |
| Tests         | Vitest for the engine; one Playwright smoke test for the no-key flow                                                                             | Spec 14                                                                                                |
| Quality gates | ESLint, Prettier, `tsc --noEmit`, GitHub Actions (lint, types, tests, Docker build, smoke check)                                                 | A green check on the repo page                                                                         |

Not used, on purpose: Supabase, hosted databases, Vercel-only features, a service worker, a state library, an i18n library, a UI template.

Mobile and web: this is an installable web app (PWA). On a phone it opens full screen from the home screen; on a laptop the same URL works. A Play Store wrapper can come later without changing the code.

## Design system: "Bill book"

The idea comes from the retailer's own paper: an Indian bill book, written in blue ballpoint, with a red stamped serial number. The owner chose this direction on 28 Nov; the mockup shown in chat is the reference.

- **Colour.** Paper `#FAF6EC` background, white cards, ink `#16233F` text, ballpoint blue `#1F3FA6` for primary actions and the mic, stamp red `#C22F2F` for the bill number and rate problems, highlighter yellow `#FFF1BF` for unclear lines, WhatsApp green `#128C4B` only for Share. One light theme; no dark mode. (Superseded on 29 Nov by the "Raat + Diya" palette: midnight bars, brass and diya light around the same paper. See `docs/DESIGN.md`.)
- **Marks as pen strokes.** Unclear line: highlighter fill plus the heard words. Changed from usual: blue chip "usually 2". Rate missing or old: red outlined rate. A price said in the order that looks off: highlighter fill plus the price spelt out. Every mark has text or an icon, never colour alone.
- **Type.** Inter for Latin and all numbers (tabular figures, so amounts line up), Noto Sans Telugu and Noto Sans Devanagari for native script. Base size 16 px; item names 17 px; totals 28 px or more.
- **Touch.** Targets at least 48 px. Primary action fixed at the bottom within thumb reach. Bottom sheets instead of new pages for edits.
- **Voice is the hero.** One `MicButton` everywhere: tap to start, tap to stop, with a live level ring and timer. (Tap, not hold: browser speech stops on silence, and one behaviour is easier to learn. The mockup's hint text changes to match.)
- **Signature moment.** After an order is heard, the heard words appear, then bill lines write themselves in one by one and the total counts up. This is the 10 seconds a judge remembers.
- **Never a dead end.** Every state has a screen: listening, working (with steps), nothing heard, key not set, offline, empty lists. Errors say what happened and what to do, in the shop's language.
- **Desktop.** The app column (max 480 px) sits centred on the paper background with a short side note explaining the demo, so a wide screenshot still explains itself.

## Code structure

```
src/app/                 screens (route groups) and /api routes
src/app/api/             thin handlers: validate with zod, call a service, return typed JSON
src/components/ui/       Button, Sheet, Chip, ListRow, Toast, MicButton, Banner
src/components/          feature parts: DraftLine, BuyerSheet, BillCanvas, RateList
src/engine/              pure TypeScript, no UI or DB imports (spec 7)
  quantity-words.ts  parse-quantity.ts  normalise.ts  match.ts
  rules-provider.ts  claude-provider.ts  schemas.ts (zod)
  reconcile.ts  pricing.ts  totals.ts  suggest-buyer.ts
src/speech/              sarvam.ts  fixture.ts  none.ts  audio.ts (ffmpeg probe, split)
src/server/              services that join engine + DB: orders, rates, buyers, onboarding, stats
src/db/                  schema.ts  migrations/  seed.ts  client.ts
src/bill/                draw-bill.ts (canvas), bill-model.ts
src/voice/               use-voice-input.ts (MediaRecorder or SpeechRecognition behind one hook)
src/i18n/                te.json  hi.json  en.json  index.ts (typed keys)
src/lib/                 money.ts (paise), api-client.ts, errors.ts, env.ts
seed/                    catalogue.json  buyers.json  samples/
tests/                   engine tests, sample-order fixtures
scripts/eval.ts          accuracy and timing table for the README
docs/                    ARCHITECTURE.md, screenshots
```

Rules that keep the code clean:

- The engine takes plain data in and returns plain data out. Providers are passed in, so every engine test runs with no keys, no network and no database.
- Money is integer paise and quantity is integer thousandths everywhere. Only `src/lib/money.ts` formats them.
- The server is the only place totals are computed. The draft screen sends an edit and shows the order the server returns.
- All copy comes from `src/i18n`. Keys are typed, so a missing translation fails the type check.
- `src/lib/env.ts` reads every variable once, all optional, with defaults. Nothing else touches `process.env`.
- API errors are a typed union (`KEY_NOT_SET`, `NOTHING_HEARD`, `AUDIO_TOO_LARGE`, ...) returned as normal JSON. No raw exception reaches the screen.

## Engine notes beyond the spec

- **Long audio.** Probe length with ffmpeg. Over 28 seconds, cut at the nearest silence before 25 seconds (`silencedetect`), falling back to a hard cut with 1 second of overlap. Transcribe up to three chunks at a time and join in order.
- **Keyterms.** When the buyer is known before transcription (order started from a buyer page, or a voice fix on a draft), send that buyer's usual item names; otherwise the shop's 50 most-ordered names. A new order also sends the ten most recent buyers' names (within the 50), so a buyer named in it is spelt as saved.
- **Claude calls.** Four small functions share one client: `extractOrder`, `interpretFix`, `extractRates`, `extractCatalogueItems`. The catalogue sits in the system prompt with `cache_control` so repeat calls are cheap. Low effort, 20-second timeout, then fall back to `rules` and show the "basic matching" label. Model ids and structured-output support for Haiku 5.5 are re-checked against the live docs before coding.
- **Rules provider.** Implements the same four functions, so no-key mode covers orders, fixes, rate updates and onboarding.
- **Share.** The PNG is drawn as soon as the Bill screen opens, so the Share tap calls `navigator.share({ files })` at once. Download is the fallback.

## Evaluator readiness

No official criteria are published, so this section is my inference from the pass/fail rules and the organisers' wording.

For a script or AI reviewer that clones and runs the repo:

- `docker compose up` works on a clean machine: pinned versions, lockfile, `.dockerignore`, no network at run time, a health check in compose, ready in seconds after build.
- `/` returns server-rendered HTML with the shop, the mic and the sample order, not an empty shell.
- The no-key path is three steps: "Sample order" and pick a sample, check the list (a buyer named in the recording is already on it), "Share bill". There is no buyer screen in between. It cannot fail.
- README first screen: what it is, who it is for, why voice, video link, live link, one run command. Then: what works without keys, a screenshot strip, test and accuracy tables, dependencies and fallbacks, and a short architecture note.
- Evidence of real work: the research behind the product (10 to 15 orders a day, the family writing bills by hand, the typed-list example), measured accuracy from `scripts/eval.ts`, tests, a green CI check, steady commits across the days.
- Clean repo: no secrets, no real buyers' data, `.env.example`, licence, typed code with no `any`.

For a human judge: the voice-to-bill moment in the first 10 seconds, Telugu on screen and on the bill, an unclear word flagged and fixed by voice, "same as yesterday, rice one", and numbers from a real shop.

## Build order

Each step ends with its check passing and a commit pushed. From the end of step 3 the repo is always submittable.

A background check of four technical risks was still running when this plan was written: the SQLite native module in the Next.js standalone build, canvas shaping of Telugu and Hindi, the rules for `navigator.share` with files, and the share-target manifest. Step 1 starts by applying its findings; the fallbacks are in the risks table.

1. **Skeleton and Docker.** Next.js app, tokens and fonts, Drizzle schema, migrations, seed (demo shop, 120-item catalogue, three buyers, four sample orders), server-rendered Home, `/api/health`, `/api/status`, Dockerfile, compose, `.env.example`, CI. _Check: fresh-clone steps 1 and 2 (spec 14)._
2. **Engine.** Quantity words, normalise and match, rules provider, reconcile, pricing, totals, buyer suggestion, audio probe and split, provider interfaces. _Check: `npm test` passes; the four samples give their expected lines._
3. **Core flow.** `POST /api/orders` for sample, text, browser-mic transcript and audio upload; the buyer, chosen on the draft; Draft bill with marks, edits, add and remove, rate edit with "only this buyer / everyone"; `drawBill` and the Bill screen with share and download; the bill-writing animation; demo banner and "key not set" states. _Check: fresh-clone steps 3 to 6. Tag `submittable-1`._
4. **Real models.** Sarvam provider with chunking and keyterms; Claude provider; `MediaRecorder` mic path; voice fix on a draft; rates by voice; Rates screen. _Check: a re-recorded Telugu voice note becomes a correct draft in under 30 seconds._
5. **Setup, languages, learning.** Voice onboarding, all three languages complete, usual-list learning and corrections on send, Buyers pages with "Repeat last order", Stats, `scripts/eval.ts`. _Check: a shop is set up by voice only; `/stats` shows real numbers._
6. **Live link and real use.** Deploy the same container with a persistent volume (Railway or Fly.io, owner's account), web manifest with icons and `share_target`, install on the retailer's phone, fix what breaks. _Check: the retailer shares one real bill._
7. **Polish and submit.** README with screenshots and results tables, `docs/ARCHITECTURE.md`, final fresh-clone test, a pass through every screen at 360 px and at desktop width in all three languages.

Stretch only after step 6: packing tick-list, WhatsApp number channel.

## Owner tasks

- Confirm on the dashboard that submissions must be dictated through Wispr Flow, and keep doing so.
- Create the public GitHub repo and give me the remote URL.
- Put `SARVAM_API_KEY` and `ANTHROPIC_API_KEY` in a local `.env` before step 4.
- Record three sample clips in your own voice (two voice notes, one short call) before step 5. Until then samples run from stored transcripts.
- Proofread `te.json`, `hi.json` and `seed/catalogue.json`; ask the retailer about "Palukul", "Sealar", "Mtr".
- Choose the host for the live link; then video and deck (spec 16).

## Verification

- `npm run lint`, `npm run typecheck`, `npm test` after every step; CI runs the same plus a Docker build and a `curl` of `/` and `/api/health`.
- Fresh-clone test from spec 14 in a clean folder with no `.env`, using Docker 28 on this PC, then once on a second machine.
- Walk the whole flow in the app's browser pane at 390 px wide in Telugu, Hindi and English: sample order, pasted list from spec 7.4, upload with no key, mic, edits, share and download.
- Open the downloaded PNG and check Telugu and Hindi conjuncts ("కంది పప్పు", "चीनी"), column alignment and the total.
- With keys: time a 20-second voice note (target under 30 seconds) and a 2-minute call (under 90 seconds); record both in the README.
- On a real Android phone over the HTTPS link: mic, share sheet to WhatsApp, and sharing a voice note into the installed app.

## Risks and fallbacks

| Risk                                                           | Fallback                                                                                                 |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Native SQLite module missing from the Next.js standalone build | Verified in step 1 inside Docker; if it fails, ship full production `node_modules` instead of standalone |
| Canvas text shaping differs on some phone                      | Fonts are awaited with `document.fonts.load` before drawing; tested on the retailer's phone in step 6    |
| Share target is flaky from WhatsApp                            | The file picker always works; the spec already treats share-in as a stretch                              |
| Browser speech missing (non-Chrome)                            | Clear message; typed list and samples still work                                                         |
| Sarvam or Claude slow or down                                  | Timeouts, chunk retries once, fall back to rules, never lose the uploaded audio                          |
| Time runs short                                                | Steps 1 to 3 alone pass every pass/fail rule; later steps add depth in order of judge value              |
