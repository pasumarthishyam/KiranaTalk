# Architecture

Kirana Talk is one Next.js application in one container, with a SQLite file for data. It needs no keys and no outside service to start. This note explains how the pieces fit and why they are split the way they are.

## The pipeline

Every order, whatever its source, takes the same path (`src/server/orders.ts`):

| Step          | Code                                                | With keys                        | Without keys                                                                                  |
| ------------- | --------------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------- |
| 1. Transcribe | `src/speech`                                        | Sarvam Saaras v4, `codemix` mode | Browser speech recognition for the mic; stored transcripts for samples; typed text needs none |
| 2. Understand | `src/understanding`, `src/engine/rules-provider.ts` | Claude with structured output    | Deterministic rules matcher                                                                   |
| 3. Reconcile  | `src/engine/reconcile.ts`                           | Same code either way             |                                                                                               |
| 4. Price      | `src/engine/pricing.ts`                             | Same code either way             |                                                                                               |
| 5. Total      | `src/engine/totals.ts`, `src/lib/money.ts`          | Same code either way             |                                                                                               |
| 6. Save draft | `src/server/drafts.ts`                              | Same code either way             |                                                                                               |

Steps 3 to 5 are plain arithmetic and table lookups. A language model is never asked for a price, an amount or a total.

## Layers

```
screens (src/app, src/components)      render DTOs, send edits, never compute money
        │  typed fetch (src/lib/api-client.ts)
API routes (src/app/api)               validate with zod, call one service, one JSON envelope
        │
services (src/server)                  transactions, bill numbers, learning, providers
        │                    │
engine (src/engine)        providers (src/speech, src/understanding)
pure functions             network and ffmpeg behind small interfaces
        │
database (src/db)                      SQLite through Drizzle
```

### Engine (`src/engine`)

Pure TypeScript: plain data in, plain data out. It imports no UI, database, filesystem or network code, and an ESLint rule enforces that. Because of this the whole engine is tested with no keys, no network and no database.

- `quantity-words.ts`, `parse-quantity.ts`: digits, decimals, fractions (`1 1/2`, `½`) and number words in Telugu and Hindi, in Latin and native script ("ara", "పావు", "डेढ़").
- `normalise.ts`, `match.ts`: spelling-tolerant matching of a spoken or typed name to a catalogue item. A tie between two items, or a low score, is never a match: the line comes back unclear with the words that were heard.
- `rules-provider.ts`: the no-key implementation of the four understanding tasks (an order, a voice fix, a rate update, onboarding speech).
- `reconcile.ts`: applies the buyer's usual list. A line with no quantity takes the usual one; "same as yesterday" starts from the usual list and applies the spoken changes; a quantity far from usual is flagged.
- `pricing.ts`: the buyer's last rate, else the shop rate, else blank and marked. A rate is only used for the unit it was set for. A "changing" rate older than `RATE_STALE_DAYS` is flagged.
- `learn.ts`, `suggest-buyer.ts`: what a sent bill teaches about a buyer, and whose order an incoming one most resembles.

### Providers

Both kinds sit behind interfaces in `src/engine/types.ts` (`SpeechProvider`, `UnderstandingProvider`), so the pipeline does not know which one it is talking to.

- **Speech** (`src/speech`): `sarvam` sends audio to Sarvam's REST endpoint. Clips over 28 seconds are cut at a silence with ffmpeg and transcribed up to three at a time, then joined in order. The buyer's usual item names are sent as `keyterms` so the recogniser listens for them. `fixture` serves stored transcripts for the sample orders. `none` answers with a typed "key not set" error.
- **Understanding** (`src/understanding`): the Claude provider uses `messages.parse` with a zod schema, so the answer is validated before it is used. The catalogue sits in a cached system block. An item id the model invents is dropped. On any error, refusal or timeout the request falls back to the rules provider and the draft is labelled "Basic matching".

### Services and API (`src/server`, `src/app/api`)

Routes are thin: parse the input with zod, call one service function, answer with `{ ok: true, data }` or `{ ok: false, error: { code, message } }`. A missing key is a normal answer with `code: "KEY_NOT_SET"`, never a 500, and no stack trace reaches the screen.

Services own the rules that need the database: sequential bill numbers per shop, rebuilding a draft from the stored extract when the buyer is picked, recording every edit as a correction, saving a rate for "only this buyer" or "everyone", and learning the usual list when a bill is sent.

### Screens (`src/app`, `src/components`)

Pages are server components that load their data through the services; small client components handle input. The client never computes a total: it sends an edit and renders the order the server returns. `src/voice/use-voice-input.ts` hides the two capture paths (MediaRecorder for Sarvam, the browser's recogniser otherwise) behind one hook and one mic button.

### Bill image (`src/bill`)

`layout.ts` turns a bill into a flat list of draw commands at a fixed width of 1080 px, using an injected text-measuring function, so it is unit-tested without a canvas. `draw-bill.ts` executes those commands on a 2D context. The split means the same code can later draw bills on a server for the WhatsApp channel. Fonts are bundled and awaited before drawing so Telugu and Devanagari conjuncts shape correctly.

## Data

SQLite, one file under `DATA_DIR`, schema in `src/db/schema.ts` (spec section 6). Money is integer paise and quantity is integer thousandths everywhere; only `src/lib/money.ts` formats or multiplies them. Migrations and the demo seed run once at server start (`src/instrumentation.ts`), so `docker compose up` on an empty volume needs no manual step. The database is never opened while the app is being built.

## Configuration

`src/lib/env.ts` is the only reader of `process.env`. Every variable is optional and placeholder values from `.env.example` count as not set.

## Languages

All copy is in `src/i18n` (Telugu, Hindi, English) with typed keys: a missing translation fails the type check. The shop's language (the switch in the header) decides the UI language, including the shop's and buyers' names: each has a typed name plus optional proofread names per language (`name_te`, `name_hi`, `name_en`), and `localName` in `src/engine/names.ts` falls back to a rule-based transliteration (`src/engine/transliterate.ts`; Latin names stay as typed). An order has its own language (`orders.language`): the one it was spoken or typed in, detected by Sarvam (`language_code=unknown`) for recordings and by `detectLanguage` in `src/engine/language.ts` for text. The draft list and the bill are written in the order's language even when the app is set to another; when the language cannot be told, the shop's is used. Digits are Western in all three.

## Decisions worth knowing

| Decision                                                                          | Reason                                                                                                                                                                      |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One container, SQLite, no hosted services                                         | The app must start with one command and no keys                                                                                                                             |
| Rules matcher as a full provider, not a stub                                      | The no-key path has to be a real product, and it is the fallback when a model call fails                                                                                    |
| Draft rebuilt from the stored extract when a buyer is picked                      | Shared audio carries no sender, so the buyer is known only after the order is heard                                                                                         |
| Canvas drawing instead of DOM-to-image                                            | Deterministic output and correct complex-script fonts                                                                                                                       |
| `next build --webpack`, runtime `node_modules` in the image, no standalone output | Avoids a known issue with native modules in standalone output                                                                                                               |
| Docker build in parallel stages; ffmpeg as one static binary                      | Dependencies download once, then the build, the runtime install and ffmpeg run side by side. A cold `docker compose up` went from 339 s to 195 s on the development machine |
| No install scripts (`.npmrc`)                                                     | The SQLite binary ships prebuilt in its package; `npm ci` downloads and compiles nothing extra                                                                              |
