# Kirana Talk

**Say the order. Send the bill.** Kirana Talk turns a buyer's order, in whatever form it arrives (a WhatsApp voice note, a call recording, a spoken order or a typed list), into a priced bill image in the shop's own language that the retailer forwards on WhatsApp.

- **Who it is for:** a kirana retailer who supplies curry points, tiffin centres, small restaurants and caterers. The retailer this was built with, in Visakhapatnam, gets 10 to 15 such orders a day by voice note and phone call.
- **What it replaces:** today he, his wife or his mother listens to each recording, writes item, quantity, rate and total on paper in Telugu, and sends the buyer a photo of the slip.
- **Why voice:** the orders already arrive as speech, in Telugu mixed with English, from people who will not type. The retailer should not have to type either. Every input in the app can be spoken: the order, a correction, a new buyer's name, a rate change, even setting up the shop.
- **Theme:** Small business. Built for Round 2 of India Runs on Voice (Scaler × Wispr Flow).

|            |                                 |
| ---------- | ------------------------------- |
| Demo video | _link to be added by the owner_ |
| Live link  | _link to be added by the owner_ |

## Run it

```bash
docker compose up
```

Then open http://localhost:3000. No `.env` file and no API keys are needed. The first build takes a few minutes; after that the app starts in seconds with a demo shop, three buyers and four sample orders.

Try it: **Sample order** (నమూనా ఆర్డర్) and pick a sample → check the list (a buyer named in the recording is already on it) → **Share bill**. The language button in the header switches between తెలుగు, हिन्दी and English.

![Home, draft bill and the bill image](docs/screenshots/strip.png)

More: [Home](docs/screenshots/home.png) · [Draft bill](docs/screenshots/draft.png) · [Bill screen](docs/screenshots/bill-screen.png) · [Bill image](docs/screenshots/bill.png) · [Desktop](docs/screenshots/desktop.png)

## What works without keys

| Feature                                                                      | With no keys                                                                                  |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Home screen, demo shop, buyers, rates                                        | Works                                                                                         |
| Sample orders (two Telugu voice notes, a call, a typed list)                 | Work, from stored transcripts                                                                 |
| Pasted or typed list                                                         | Works                                                                                         |
| In-app mic                                                                   | Works in Chrome through the browser's speech recognition (te-IN, hi-IN, en-IN)                |
| Draft bill, edits, voice fixes, per-buyer rates, bill image, share, download | Work                                                                                          |
| Uploaded audio file                                                          | Shows "Speech key not set. Add SARVAM_API_KEY to transcribe audio files." Nothing else breaks |
| Item matching                                                                | A deterministic rules matcher, labelled "Basic matching" on the draft                         |

## Add keys

Copy `.env.example` to `.env`, fill in the two keys, and start again with `docker compose up`.

| Variable            | Switches on                                                                                                                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SARVAM_API_KEY`    | Transcription of voice notes and call recordings (Sarvam Saaras v4, code-mixed Telugu, Hindi and English). The in-app mic then records audio and takes the same path a real voice note takes |
| `ANTHROPIC_API_KEY` | Smarter matching of spoken items to the catalogue and to the buyer's usual list (Claude, default `claude-haiku-5-5`, set `ANTHROPIC_MODEL` to change it)                                     |

Every variable is optional. If a provider is slow or fails, the app falls back to the rules matcher and says so on the draft.

## How it works

```
voice note | call recording | spoken order | typed list
        │
        ▼
  transcribe            Sarvam, or the browser's speech recognition, or a stored transcript
        │
        ▼
  understand            Claude, or the rules matcher: text → items, quantities, units
        │
        ▼
  reconcile             against the buyer's usual list: fill "Rice 2", apply "same as yesterday"
        │
        ▼
  price                 a price said in the order, else this buyer's last rate, else the shop rate, else blank
        │
        ▼
  draft bill            he reviews it, fixes by voice or touch, then shares the image
```

- **The retailer always approves the bill.** A line the engine is unsure of is highlighted with the words that were heard. Nothing is guessed silently.
- **Totals are computed in code**, in integer paise, never by a language model.
- **Every buyer has a usual list**, learned from sent bills. That is how "Rice 2" gets its unit, how "same as yesterday, rice one, no meal maker" becomes a full bill, and how the app guesses whose order it is.
- **Rates are said once and remembered.** A rate can differ per buyer; a "changing" rate older than three days is flagged rather than reused silently.
- **A price said in the order wins** ("maida 0.5 kg 80 rupees", "oka packet veyyi rupayalu") for that bill only, and never changes the rate list. The saved rate only raises a check mark when the said price looks far off.
- **A buyer is optional.** The list opens first. The buyer is filled in only when one saved buyer's full name is heard in the order; otherwise the draft offers a suggestion in one tap.
- **The bill is drawn on a canvas** with bundled Telugu and Devanagari fonts, so it looks the same on every phone.

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The design system and screen specifications: [docs/DESIGN.md](docs/DESIGN.md).

## Tests and measured results

```bash
npm install
npm test            # engine, providers, server, bill layout, voice helpers
npm run lint
npm run typecheck
npm run test:e2e    # Playwright: the no-key flow on a phone-sized screen
npm run eval        # accuracy table below
```

<!-- results:start -->

| Check                                                          | Result on 29 Nov 2026                                                                                  |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Unit and integration tests (`npm test`)                        | 874 passed, 34 files                                                                                   |
| Lint, type check, formatting                                   | Clean                                                                                                  |
| End-to-end smoke test, no keys (`npm run test:e2e`)            | 6 of 6 passed against a production build                                                               |
| Fresh clone, no `.env`, `docker compose up`                    | Image built from the Dockerfile starts healthy; `/` and `/api/health` answer; a pasted order is priced |
| Design review ([docs/DESIGN_REVIEW.md](docs/DESIGN_REVIEW.md)) | Four passes from screenshots in three languages; 48 defects found, 47 fixed, one Low open              |

<!-- results:end -->

Understanding accuracy on the four sample orders, from `npm run eval`. A line counts as correct only when item, quantity and unit all match the expected bill.

| Sample                                      | Kind       | Lines expected | Lines correct (rules, no keys) |
| ------------------------------------------- | ---------- | -------------: | -----------------------------: |
| Curry point voice note (Telugu)             | voice note |             14 |                             14 |
| Tiffin centre, "same as yesterday" (Telugu) | voice note |             16 |                             16 |
| Caterer call, with a correction mid-call    | call       |              8 |                              8 |
| Curry point typed list                      | text       |              9 |                              9 |

Read this table honestly: these four samples are the ones the rules matcher was developed against, so 47 of 47 shows the pipeline is sound, not how it does on unseen speech. The Sarvam and Claude providers are covered by offline tests with mocked responses; timings and accuracy with real keys are to be measured on re-recorded voice notes.

### Known limits of the no-key matcher

- It knows only catalogue names and aliases, and tolerates about one spelling slip per four letters.
- A word shared by several items ("dal", "mirchi") is marked unclear rather than guessed.
- Quantity words go up to ten, plus halves and quarters.
- A price in an order is read from digits or from amount words up to lakhs, but only next to a rupees, per, rate, each or total word: "kilo enabhai" alone is not read as a price. Rate changes (on the Rates screen or as a voice fix) and onboarding rates must be said as digits.
- A Latin spelling is matched against Latin aliases and a Telugu spelling against Telugu ones, so the catalogue carries both.

## Dependencies and what happens when they fail

| Dependency                 | Used for                                           | If it is missing or down                                                                                    |
| -------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Sarvam speech-to-text      | Audio files and the in-app mic                     | Browser speech recognition for the mic; typed lists and samples still work; a saved recording is never lost |
| Claude                     | Matching items                                     | Rules matcher, labelled on the draft                                                                        |
| Browser speech recognition | The mic with no Sarvam key                         | A clear message and "Type instead"                                                                          |
| WhatsApp                   | Receiving the bill                                 | No API dependency: the app hands the image to the phone's share sheet, with a download fallback             |
| ffmpeg (in the image)      | Measuring and splitting recordings over 30 seconds | Short clips still go through unsplit                                                                        |

Data lives in one SQLite file in a Docker volume. There is no hosted database and no account to create.

## Privacy

Recordings contain buyers' voices. This repository contains no real buyer's voice, name or number: the demo shop, the buyers and the sample orders are fictional, modelled on real ones. Three words from real lists whose meaning is still unknown are deliberately not in the catalogue. Uploaded audio stays on the server's disk under `DATA_DIR`.

## Project layout

```
src/app            screens and API routes (Next.js App Router)
src/engine         pure order engine: quantity words, matching, reconcile, pricing, totals
src/speech         Sarvam, fixture and "none" speech providers; audio chunking
src/understanding  Claude provider with fallback to the rules matcher
src/server         services that join the engine and the database
src/bill           bill layout and canvas drawing
src/voice          one hook over MediaRecorder and browser speech recognition
src/components     UI kit (ui), order flow (flow), buyers/rates/setup (manage)
src/i18n           Telugu, Hindi and English copy
src/db             schema, migrations bootstrap, seed loader
seed               starter catalogue (120 items), demo buyers, sample orders
tests, e2e         Vitest suites and the Playwright smoke test
```

Stack: Next.js 16, React 19, TypeScript (strict), Tailwind CSS 4, SQLite with Drizzle ORM, zod, Vitest, Playwright. One container.

## Not in this round

Live call listening, a credit ledger, payments, stock, GST invoices, and the WhatsApp number that would do the same job by forwarding (it will reuse the same engine and the same bill drawing code).

## Licence

MIT. Bundled fonts (Inter, Noto Sans Telugu, Noto Sans Devanagari) are under the SIL Open Font License.
