# Architecture

Kirana Talk is one Next.js application in one container, with a SQLite file for data. It needs no keys and no outside service to start. This note explains how the pieces fit and why they are split the way they are.

## The pipeline

Every order, whatever its source, takes the same path (`src/server/orders.ts`):

| Step          | Code                                                | With keys                        | Without keys                                                                                  |
| ------------- | --------------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------------------------- |
| 1. Transcribe | `src/speech`                                        | Sarvam Saaras v4, `codemix` mode | Browser speech recognition for the mic; stored transcripts for samples; typed text needs none |
| 2. Understand | `src/understanding`, `src/engine/rules-provider.ts` | Claude with structured output    | Deterministic rules matcher                                                                   |
| 3. Reconcile  | `src/engine/reconcile.ts`                           | Same code either way             |                                                                                               |
| 4. Price      | `src/engine/pricing.ts`, `src/engine/said-price.ts` | Same code either way             |                                                                                               |
| 5. Total      | `src/engine/totals.ts`, `src/lib/money.ts`          | Same code either way             |                                                                                               |
| 6. Save draft | `src/server/drafts.ts`                              | Same code either way             |                                                                                               |

Steps 3 to 5 are plain arithmetic and table lookups. A language model never calculates a price, an amount or a total; when the speaker says a price in the order, it only copies that number and how it was worded, and the engine works out the rate and amount.

Before step 2, a buyer whose full name is heard in the order is put on it (`src/engine/detect-buyer.ts`), so the buyer's usual list and rates apply from the first draft. Otherwise the draft opens with no buyer and offers one.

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
- `pricing.ts`: a price said in the order, else the buyer's last rate, else the shop rate, else blank and marked. A rate is only used for the unit it was set for. A "changing" rate older than `RATE_STALE_DAYS` is flagged.
- `order-prices.ts`, `amount-words.ts`: prices said inside an order ("maida 0.5 kg 80 rupees", "oka packet veyyi rupayalu"), in digits or in amount words up to lakhs, copied as said with how they were worded. Amount words are read only inside a phrase with a currency, per, rate, each or total word, never as quantities.
- `said-price.ts`, `flags.ts`: applies a said price to its line, ahead of any saved rate: per unit it is the rate, for a quantity it is that quantity's amount. The saved rate only raises a `rate_check` mark when the said price looks off. `flags.ts` holds the shared flag order.
- `learn.ts`, `suggest-buyer.ts`: what a sent bill teaches about a buyer, and whose order an incoming one most resembles.
- `detect-buyer.ts`: buyers named in an order, word for word with no edit distance. Only one buyer's full name of two words or more puts them on the order; any name heard puts that buyer first among the suggestions.

### Providers

Both kinds sit behind interfaces in `src/engine/types.ts` (`SpeechProvider`, `UnderstandingProvider`), so the pipeline does not know which one it is talking to.

- **Speech** (`src/speech`): `sarvam` sends audio to Sarvam's REST endpoint. Clips over 28 seconds are cut at a silence with ffmpeg and transcribed up to three at a time, then joined in order. The buyer's usual item names are sent as `keyterms` so the recogniser listens for them; a new order also sends the ten most recent buyers' names, so a name said in the order is spelt as saved. `fixture` serves stored transcripts for the sample orders. `none` answers with a typed "key not set" error.
- **Understanding** (`src/understanding`): the Claude provider uses `messages.parse` with a zod schema, so the answer is validated before it is used. The catalogue sits in a cached system block. An item id the model invents is dropped. On any error, refusal or timeout the request falls back to the rules provider and the draft is labelled "Basic matching".

### Services and API (`src/server`, `src/app/api`)

Routes are thin: parse the input with zod, call one service function, answer with `{ ok: true, data }` or `{ ok: false, error: { code, message } }`. A missing key is a normal answer with `code: "KEY_NOT_SET"`, never a 500, and no stack trace reaches the screen.

Services own the rules that need the database: sequential bill numbers per shop, putting a buyer heard in the order on the draft when it is created, rebuilding a draft from the stored extract when the buyer is picked on the draft, recording every edit as a correction, saving a rate for "only this buyer" or "everyone", and learning the usual list when a bill is sent.

### Screens (`src/app`, `src/components`)

Pages are server components that load their data through the services; small client components handle input. The client never computes a total: it sends an edit and renders the order the server returns. `src/voice/use-voice-input.ts` hides the two capture paths (MediaRecorder for Sarvam, the browser's recogniser otherwise) behind one hook and one mic button.

### Bill image (`src/bill`)

`layout.ts` turns a bill into a flat list of draw commands at a fixed width of 1080 px, using an injected text-measuring function, so it is unit-tested without a canvas. `draw-bill.ts` executes those commands on a 2D context. The split means the same code can later draw bills on a server for the WhatsApp channel. Fonts are bundled and awaited before drawing so Telugu and Devanagari conjuncts shape correctly.

## Data

SQLite, one file under `DATA_DIR`, schema in `src/db/schema.ts` (spec section 6). Money is integer paise and quantity is integer thousandths everywhere; only `src/lib/money.ts` formats or multiplies them. Migrations and the demo seed run once at server start (`src/instrumentation.ts`), so `docker compose up` on an empty volume needs no manual step. The database is never opened while the app is being built.

## Configuration

`src/lib/env.ts` is the only reader of `process.env`. Every variable is optional and placeholder values from `.env.example` count as not set.

## Languages

All copy is in `src/i18n` (Telugu, Hindi, English) with typed keys: a missing translation fails the type check. The shop's language (the switch in the header) decides the UI language, including the shop's and buyers' names: each has a typed name plus optional proofread names per language (`name_te`, `name_hi`, `name_en`), and `localName` in `src/engine/names.ts` falls back to a rule-based transliteration (`src/engine/transliterate.ts`; Latin names stay as typed). An order has its own language (`orders.language`): the one it was spoken or typed in, detected by Sarvam (`language_code=unknown`) for recordings and by `detectLanguage` in `src/engine/language.ts` for text. The draft list and the bill are written in the order's language even when the app is set to another; when the language cannot be told, the shop's is used. A spoken fix on a draft is transcribed with the same language detection, so it can be said in any of the three whatever language the list is in. Digits are Western in all three.

## The About page and readers that are programs

A person uses the app; a crawler, a link preview or an AI agent handed the live link fetches it without running JavaScript. Both must come away knowing what the app is.

- **One source.** `src/content/story.ts` holds the story as typed blocks. `/about` renders it as HTML (`src/components/about`), `/llms-full.txt` as Markdown, `/llms.txt` as a short index in the llmstxt.org shape, and `/api/about` as JSON. The page description, link-preview tags and the schema.org JSON-LD on every page use the same summary. Nothing is shown to one kind of reader and hidden from another.
- **Computed, not typed.** `src/server/showcase.ts` runs each sample order in `seed/samples` through the real engine with the rules provider, once per server process, and the bills on the page are that result. It also runs one short order written six ways (Telugu, Hindi and English, in native script and in English letters), which must all come to the same bill. It reads the seed files, never the database, so visitors editing the demo shop cannot change it. `tests/content/story.test.ts` checks the figures the prose quotes, that every file the page cites exists, and that the README shows the same bills.
- **Honest about this server.** The page states which speech and matching providers the server is running (`liveProviders` in `src/server/shop.ts`), so nobody has to guess whether a voice note shared into this copy will be transcribed.
- **Pages are sent whole.** There is no route-level `loading.tsx`. With one, the server streamed a placeholder first and the screen afterwards inside `<div hidden>`, to be swapped in by a script: a reader with no script engine saw the word "Loading" and nothing else (measured on the production build: 2 readable words on Home, for every user agent). Pages read a local SQLite file synchronously, so there is nothing to wait for. `htmlLimitedBots: /.*/` in `next.config.mjs` keeps `<title>` and the description in `<head>` for every client. The tap feedback the skeleton used to give comes from `LinkPending` (`src/components/ui/link-pending.tsx`): a bar on the tapped tab or row while its screen is on the way.
- **Absolute links.** `src/lib/origin.ts` builds the public address from `PUBLIC_BASE_URL`, else from the request's `Host` header with the scheme the proxy reports. `X-Forwarded-Host` is never read, because a client can set it, and the plain-text files are sent `no-store`, so a forged request cannot plant another address in a shared cache. A fresh deploy gives correct links in metadata, `robots.txt`, the sitemap and `llms.txt` with nothing set; set `PUBLIC_BASE_URL` behind a proxy that rewrites `Host`.
- **Checked.** `src/lib/page-text.ts` reads a page as a no-JavaScript client does. `e2e/readable.spec.ts` runs it over every screen of the production build, a draft and its bill included, and `npm run check:live -- <address>` runs it against a deployed copy under six client names, one of them with no user agent.

## Decisions worth knowing

| Decision                                                                          | Reason                                                                                                                                                                      |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One container, SQLite, no hosted services                                         | The app must start with one command and no keys                                                                                                                             |
| Rules matcher as a full provider, not a stub                                      | The no-key path has to be a real product, and it is the fallback when a model call fails                                                                                    |
| Draft rebuilt from the stored extract when a buyer is picked                      | Shared audio carries no sender, so the buyer is known only after the order is heard. A buyer whose full name is heard is applied when the draft is created                  |
| Canvas drawing instead of DOM-to-image                                            | Deterministic output and correct complex-script fonts                                                                                                                       |
| `next build --webpack`, runtime `node_modules` in the image, no standalone output | Avoids a known issue with native modules in standalone output                                                                                                               |
| Docker build in parallel stages; ffmpeg as one static binary                      | Dependencies download once, then the build, the runtime install and ffmpeg run side by side. A cold `docker compose up` went from 339 s to 195 s on the development machine |
| No route-level loading skeleton; the About text written once in `src/content`     | The live link must read correctly to a client with no JavaScript, and the page, its Markdown and its JSON must not drift apart                                              |
| No install scripts (`.npmrc`)                                                     | The SQLite binary ships prebuilt in its package; `npm ci` downloads and compiles nothing extra                                                                              |
