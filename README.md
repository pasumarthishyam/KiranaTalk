# Kirana Talk

**Say the order. Send the bill.** Kirana Talk turns a buyer's order, in whatever form it arrives (a WhatsApp voice note, a call recording, a spoken order or a typed list), into a priced bill image in the shop's own language that the retailer forwards on WhatsApp.

It goes beyond dictation. Turning speech into text is the first of eight steps; the product is the bill.

- **Who it is for:** a kirana retailer who supplies curry points, tiffin centres, small restaurants and caterers. The retailer this was built with, in Visakhapatnam, gets 10 to 15 such orders a day by voice note and phone call.
- **What it replaces:** today he, his wife or his mother listens to each recording, writes item, quantity, rate and total on paper in Telugu, and sends the buyer a photo of the slip.
- **Why voice:** the orders already arrive as speech, in Telugu mixed with English, from people who will not type. The retailer should not have to type either. Every input in the app can be spoken: the order, a correction, a new buyer's name, a rate change, even setting up the shop.
- **Theme:** Small business. Built for Round 2 of India Runs on Voice (Scaler × Wispr Flow).

|            |                                                                                                                                                                                           |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Demo video | https://youtu.be/-lyphtazFWg                                                                                                                                                              |
| Live link  | https://kiranatalk-production.up.railway.app (opens as a demo shop, no sign-in)                                                                                                           |
| About page | https://kiranatalk-production.up.railway.app/about: this story with the bill computed live. Plain text for programs at [/llms.txt](https://kiranatalk-production.up.railway.app/llms.txt) |

## One order, start to finish

This is one of the four sample orders in [`seed/samples`](seed/samples/samples.json): a tiffin centre's voice note, kept as a transcript. The repository holds no recordings.

> హలో అన్నా, వెంకటేశ్వర టిఫిన్ సెంటర్ నుంచి. నిన్నటి ఆర్డర్ లాగే పంపించండి. ఇడ్లీ రవ్వ మాత్రం 30 కిలోలు వేయండి. పల్లీలు వద్దు, ఇంకా ఉన్నాయి. అటుకులు 5 కిలోలు extra కలపండి. అంతే, థాంక్యూ అన్నా.
>
> _Hello anna, from Venkateswara Tiffin Centre. Send the same as yesterday's order. Only make the idli rava 30 kilos. No groundnuts, we still have some. Add 5 kilos of poha extra. That is all, thank you anna._

A transcript of that names three items and no prices. This is the bill Kirana Talk drafts from it:

| Item          | Quantity | Rate |     Amount | Where the line came from           |
| ------------- | -------: | ---: | ---------: | ---------------------------------- |
| Idli Rava     |    30 kg |  ₹48 |     ₹1,440 | said: "ఇడ్లీ రవ్వ మాత్రం 30 కిలోలు"       |
| Urad Dal      |    10 kg | ₹126 |     ₹1,260 | the buyer's usual list             |
| Bombay Rava   |     5 kg |  ₹48 |       ₹240 | the buyer's usual list             |
| Roasted Gram  |     3 kg | ₹105 |       ₹315 | the buyer's usual list             |
| Coconut       | 20 piece |  ₹32 |       ₹640 | the buyer's usual list             |
| Sunflower Oil | 8 packet | ₹150 |     ₹1,200 | the buyer's usual list             |
| Chana Dal     |     2 kg |  ₹92 |       ₹184 | the buyer's usual list             |
| Toor Dal      |     3 kg | ₹150 |       ₹450 | the buyer's usual list             |
| Mustard Seeds |     ½ kg |  ₹90 |        ₹45 | the buyer's usual list             |
| Sambar Powder |     1 kg | ₹340 |       ₹340 | the buyer's usual list             |
| Tamarind      |     1 kg | ₹160 |       ₹160 | the buyer's usual list             |
| Green Chilli  |     2 kg |  ₹60 |       ₹120 | the buyer's usual list             |
| Curry Leaves  |     ½ kg |  ₹60 |        ₹30 | the buyer's usual list             |
| Sugar         |     5 kg |  ₹46 |       ₹230 | the buyer's usual list             |
| Tea Powder    |     1 kg | ₹340 |       ₹340 | the buyer's usual list             |
| Poha          |     5 kg |  ₹58 |       ₹290 | said: "అటుకులు 5 కిలోలు extra కలపండి" |
| **Total**     |          |      | **₹7,284** |                                    |

Groundnuts are left out, as asked. The bill has 16 lines and 14 of them were never spoken: they come from this buyer's usual list, at this buyer's rates. The distance between the transcript and the bill is what Kirana Talk covers.

This table is the engine's output, not typed in. `npm run eval` prints the same line counts, the running app serves the same bill at `/about` and as JSON at `/api/about`, and [`tests/content/story.test.ts`](tests/content/story.test.ts) fails if this README and the engine disagree.

## One order, three languages

The four samples are Telugu, or Telugu typed in English letters. To show Hindi and English as well, the About page gives the engine one short order written six ways, with no buyer chosen:

| Written as                  | Order                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------- |
| Telugu                      | బియ్యం రెండు బస్తాలు, నూనె 10 ప్యాకెట్లు, కంది పప్పు ఒకటిన్నర కిలో, పంచదార ఐదు కిలోలు                          |
| Telugu in English letters   | biyyam rendu bastalu, nune 10 packetlu, kandi pappu okatinnara kilo, panchadara aidu kilolu |
| Hindi                       | चावल दो बोरी, तेल 10 पैकेट, तूर दाल डेढ़ किलो, चीनी पाँच किलो                                      |
| Hindi in English letters    | chawal do bori, tel 10 packet, arhar dal dedh kilo, cheeni paanch kilo                      |
| English                     | rice 2 bags, oil 10 packets, toor dal one and a half kilo, sugar 5 kg                       |
| Mixed, the way people speak | rice రెండు బస్తాలు, oil 10 packets, కంది పప్పు one and a half kilo, sugar ఐదు కిలోలు               |

All six come to the same four lines (Rice 2 bag, Sunflower Oil 10 packet, Toor Dal 1½ kg, Sugar 5 kg) and the same total, ₹4,855. The test file above requires it. These six lines are text written for the page, not recordings, and there is no Hindi sample order yet.

## Why a transcript is not enough

Speech-to-text alone would hand the shopkeeper a paragraph. He would still have to pick out the items, recall what this buyer usually takes, look up each rate, multiply every line and add the column. Each step below takes one of those jobs away.

| Step          | What Kirana Talk does                                                                                                                                                                                                             | Code                                                                                                     |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 1. Hear       | Transcribes Telugu, Hindi and English mixed in one sentence. The buyer's usual item names go along as key terms. A recording over 28 seconds is cut at a silence and the pieces are transcribed side by side                      | [`src/speech`](src/speech)                                                                               |
| 2. Understand | Finds the order inside the talk: greetings, the shopkeeper's half of a call and a quantity corrected mid-sentence. Matches each item to the shop's catalogue across spellings and scripts. Reads quantity words (ara, paavu, 1 ½) | [`src/understanding`](src/understanding), [`src/engine/rules-provider.ts`](src/engine/rules-provider.ts) |
| 3. Reconcile  | Fills in what was not said from the buyer's usual list. "Rice 2" becomes 2 bags; "Oil" alone becomes the usual 10 packets, marked as assumed; "same as yesterday" becomes the whole list with the spoken changes applied          | [`src/engine/reconcile.ts`](src/engine/reconcile.ts)                                                     |
| 4. Price      | A price said in the order, else this buyer's last rate, else the shop rate, else blank and marked. A changing rate older than three days is flagged, not reused silently                                                          | [`src/engine/pricing.ts`](src/engine/pricing.ts), [`src/engine/said-price.ts`](src/engine/said-price.ts) |
| 5. Total      | Multiplies each line and adds the bill in integer paise, in code. A language model never computes a rate, an amount or a total                                                                                                    | [`src/engine/totals.ts`](src/engine/totals.ts), [`src/lib/money.ts`](src/lib/money.ts)                   |
| 6. Review     | Shows the draft before anything is sent. A line the engine is unsure of is highlighted with the words that were heard. A fix can be spoken ("rice okati", "pappu rate 150")                                                       | [`src/engine/line.ts`](src/engine/line.ts), [`src/engine/fix.ts`](src/engine/fix.ts)                     |
| 7. Bill       | Draws the bill as a 1080 px image in the language the order was spoken in, with bundled Telugu and Devanagari fonts, and hands it to the phone's share sheet                                                                      | [`src/bill`](src/bill)                                                                                   |
| 8. Learn      | A sent bill updates the buyer's usual list and last rates, so the next order needs fewer words                                                                                                                                    | [`src/engine/learn.ts`](src/engine/learn.ts)                                                             |

More on how the pieces fit:

- **The retailer always approves the bill.** A line the engine is unsure of is highlighted with the words that were heard. Nothing is guessed silently.
- **Every buyer has a usual list**, learned from sent bills. That is how "Rice 2" gets its unit, how "same as yesterday, rice one, no meal maker" becomes a full bill, and how the app guesses whose order it is.
- **Rates are said once and remembered.** A rate can differ per buyer; a "changing" rate older than three days is flagged rather than reused silently.
- **A price said in the order wins** ("maida 0.5 kg 80 rupees", "oka packet veyyi rupayalu") for that bill only, and never changes the rate list. The saved rate only raises a check mark when the said price looks far off.
- **A buyer is optional.** The list opens first. The buyer is filled in only when one saved buyer's full name is heard in the order; otherwise the draft offers a suggestion in one tap.
- **The bill is drawn on a canvas** with bundled Telugu and Devanagari fonts, so it looks the same on every phone.

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). The design system and screen specifications: [docs/DESIGN.md](docs/DESIGN.md).

## Who asked for this

Before building, the author went to kirana shops and asked the people who run them how they bill today and whether they would use this. He spoke with three to four shopkeepers. All of them said they would.

- They write bills by hand, and only for regular buyers, whose lists are long. That is where the time goes.
- One shopkeeper said he would use it just to add up an order quickly, on the days he gives no bill as well as the days he does.
- The same shopkeeper gets orders as WhatsApp voice notes. He said he would share each voice note into the app and send the list it makes straight back on WhatsApp.

These conversations shaped the design: the app is built around the voice note and the phone's share sheet, and typing is never required.

## Why every shop needs it

A buyer sends an order to the shop. The shopkeeper packs it and, right after packing, sends the list back: each item, its quantity, its rate and the total. That one list does several jobs at once. It is the bill. It is the calculation: every line multiplied and the column added. It is the record of what was packed. And it is the buyer's proof: they check it against the goods, line by line, and both sides settle on the same total.

Every kirana shop adds up lists like this many times a day, and India has about 13 million kirana and neighbourhood stores, by the count of [Invest India](https://www.investindia.gov.in/team-india-blogs/modernization-kirana-stores-india). The work is done with a pen, a calculator and a photo of the slip, between customers. Kirana Talk does it from the order itself: the shopkeeper says the order or shares the buyer's voice note, checks the draft and sends the list. The shop counts faster, the buyer sees exactly what they are paying for, and there is less back and forth over the bill.

## Run it

```bash
docker compose up
```

Then open http://localhost:3000. No `.env` file and no API keys are needed. The first build takes a few minutes; after that the app starts in seconds with a demo shop, three buyers and four sample orders.

Try it: **Sample order** (నమూనా ఆర్డర్) and pick a sample → check the list (a buyer named in the recording is already on it) → **Share bill**. The language button in the header switches between తెలుగు, हिन्दी and English. No microphone is needed for any of this.

Samples, typed lists and the mic work on this copy. Voice notes and Claude matching are switched on in the live app, https://kiranatalk-production.up.railway.app, and Home on a copy with no speech key links to it.

The same flow from a terminal, for a program with no browser:

```bash
curl -s http://localhost:3000/api/status        # which providers are on, and the live link
curl -s -X POST http://localhost:3000/api/orders -H 'content-type: application/json' \
  -d '{"text":"rice 2 bags, oil 10 packets, toor dal one and a half kilo, sugar 5 kg"}'
curl -s -X POST http://localhost:3000/api/orders -H 'content-type: application/json' \
  -d '{"sampleId":"caterer-call"}'
```

The typed list comes back as four priced lines with `totalPaise` 485500 (₹4,855). The answer carries the order's `id`: the draft is at `/orders/<id>` and the bill at `/orders/<id>/bill`, both readable with JavaScript off.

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
| About page, `/llms.txt`, `/api/about`                                        | Work: the worked bills are computed by the rules matcher                                      |

## Add keys

Copy `.env.example` to `.env`, fill in the two keys, and start again with `docker compose up`.

| Variable            | Switches on                                                                                                                                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SARVAM_API_KEY`    | Transcription of voice notes and call recordings (Sarvam Saaras v4, code-mixed Telugu, Hindi and English). The in-app mic then records audio and takes the same path a real voice note takes                     |
| `ANTHROPIC_API_KEY` | Smarter matching of spoken items to the catalogue and to the buyer's usual list (Claude, default `claude-haiku-5-5`, set `ANTHROPIC_MODEL` to change it)                                                         |
| `PUBLIC_BASE_URL`   | The public address of a deployed copy (`https://your-live-link`), for absolute links in page metadata, `robots.txt`, the sitemap and `llms.txt`. Left out, they are built from the `Host` header of each request |

Every variable is optional. If a provider is slow or fails, the app falls back to the rules matcher and says so on the draft.

## Check the claims

Each statement points at the code that makes it true and a way to check it.

| Claim                                                                                                                       | In the code                                                                                                      | How to check                                                                                                                                                                                                       |
| --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The bills in this README and on `/about` are computed, not typed                                                            | [`src/server/showcase.ts`](src/server/showcase.ts)                                                               | `npm run eval`; [`tests/content/story.test.ts`](tests/content/story.test.ts)                                                                                                                                       |
| A language model never works out a rate, an amount or a total                                                               | [`src/understanding/prompts.ts`](src/understanding/prompts.ts), [`src/engine/pricing.ts`](src/engine/pricing.ts) | The prompt carries no saved rates: [`tests/understanding/claude.test.ts`](tests/understanding/claude.test.ts), "keeps prices out of the prompt". A price the speaker says is copied as said, never computed        |
| A model cannot put a catalogue item on the bill that it made up                                                             | [`src/understanding/schemas.ts`](src/understanding/schemas.ts)                                                   | [`tests/understanding/claude.test.ts`](tests/understanding/claude.test.ts): "extractOrder nulls an invented item id". The line becomes unclear, showing the words heard, for the shopkeeper to fix or keep as said |
| It never picks between two equally likely items                                                                             | [`src/engine/match.ts`](src/engine/match.ts)                                                                     | Two items scoring within 0.02 of each other match nothing and the line is shown as unclear; [`tests/engine/match.test.ts`](tests/engine/match.test.ts) checks it with a word several items share ("dal")           |
| The app works with no API keys                                                                                              | [`src/lib/env.ts`](src/lib/env.ts), [`src/engine/rules-provider.ts`](src/engine/rules-provider.ts)               | `docker compose up` with no `.env`; CI does it on every push; [`e2e/smoke.spec.ts`](e2e/smoke.spec.ts) runs the flow with keys blank                                                                               |
| A failed model call does not fail the order                                                                                 | [`src/understanding/index.ts`](src/understanding/index.ts)                                                       | [`tests/understanding/claude.test.ts`](tests/understanding/claude.test.ts) covers a timeout, a refusal and API errors                                                                                              |
| The engine has no UI, database or network code in it                                                                        | [`eslint.config.mjs`](eslint.config.mjs)                                                                         | `npm run lint` fails when a file in `src/engine` imports such code, by alias or by relative path, or calls `fetch`                                                                                                 |
| A missing translation cannot ship                                                                                           | [`src/i18n/index.ts`](src/i18n/index.ts)                                                                         | `npm run typecheck` fails when a Telugu or Hindi key is absent                                                                                                                                                     |
| Every screen arrives whole with JavaScript off: its title and description in `<head>` and its content in the first response | [`src/lib/page-text.ts`](src/lib/page-text.ts)                                                                   | [`e2e/readable.spec.ts`](e2e/readable.spec.ts) fetches each screen, including a draft and its bill, with no browser; `npm run check:live -- <address>` does the same against a deployed copy                       |

## Tests and measured results

```bash
npm install
npm test            # engine, providers, server, bill layout, voice helpers, the About page's claims
npm run lint
npm run typecheck
npm run test:e2e    # Playwright: the no-key flow on a phone-sized screen, and every screen read with no JavaScript
npm run eval        # accuracy table below
```

<!-- results:start -->

| Check                                                          | Result on 29 Nov 2026                                                                                  |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Unit and integration tests (`npm test`)                        | 985 passed, 44 files                                                                                   |
| Lint, type check, formatting                                   | Clean                                                                                                  |
| End-to-end tests, no keys (`npm run test:e2e`)                 | 15 of 15 passed against a production build                                                             |
| A deployment read with no JavaScript (`npm run check:live`)    | Home and About arrive whole under six client names, in the production build and in the Docker image    |
| Fresh clone, no `.env`, `docker compose up`                    | Image built from the Dockerfile starts healthy; `/` and `/api/health` answer; a pasted order is priced |
| Design review ([docs/DESIGN_REVIEW.md](docs/DESIGN_REVIEW.md)) | Five passes from screenshots in three languages; 58 defects found, 57 fixed, one Low open              |

<!-- results:end -->

Understanding accuracy on the four sample orders, from `npm run eval`. A line counts as correct only when item, quantity and unit all match the expected bill.

| Sample                                      | Kind       | Lines expected | Lines correct (rules, no keys) |
| ------------------------------------------- | ---------- | -------------: | -----------------------------: |
| Curry point voice note (Telugu)             | voice note |             14 |                             14 |
| Tiffin centre, "same as yesterday" (Telugu) | voice note |             16 |                             16 |
| Caterer call, with a correction mid-call    | call       |              8 |                              8 |
| Curry point typed list                      | text       |              9 |                              9 |

These four samples are the ones the rules matcher was developed against, and each is run with its buyer already chosen, so 47 of 47 shows that every step works on these orders, not how the app does on unseen speech. The samples are stored transcripts: the repository holds no recordings. The Sarvam and Claude providers are covered by offline tests with mocked responses; timings and accuracy with real keys are to be measured on re-recorded voice notes.

### How the no-key matcher reads an order

- It matches catalogue names and their aliases, and tolerates about one spelling slip per four letters.
- A word shared by several items ("dal", "mirchi") is marked unclear rather than guessed.
- It reads quantity words up to ten, plus halves and quarters.
- A price in an order is read from digits or from amount words up to lakhs, but only next to a rupees, per, rate, each or total word: "kilo enabhai" alone is not read as a price. Rate changes on the Rates screen and onboarding rates must be said as digits. A rate said as a voice fix on a draft is read from digits, or from amount words next to a rate or rupees word ("sugar rate fifty", "pappu noota yabhai rupayalu").
- A Latin spelling is matched against Latin aliases and a Telugu spelling against Telugu ones, so the catalogue carries both.

## Dependencies and what happens when they fail

| Dependency                 | Used for                                                                           | If it is missing or down                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Sarvam speech-to-text      | Audio files and the in-app mic                                                     | Browser speech recognition for the mic; typed lists and samples still work; a saved recording is never lost |
| Claude                     | Matching items                                                                     | Rules matcher, labelled on the draft                                                                        |
| Browser speech recognition | The mic with no Sarvam key                                                         | A clear message and "Type instead"                                                                          |
| WhatsApp                   | Receiving the bill                                                                 | No API dependency: the app hands the image to the phone's share sheet, with a download fallback             |
| ffmpeg (in the image)      | Measuring recordings and splitting those over 28 seconds (the speech API takes 30) | Short clips still go through unsplit                                                                        |

Data lives in one SQLite file in a Docker volume. There is no hosted database and no account to create.

## The live link, for people and for programs

The live link is the same container on a public HTTPS host with a persistent volume for `/data`. A person opens it and uses the app. A program (a search crawler, a link preview, an AI agent handed the link) fetches it with no JavaScript, so every screen is sent whole, with nothing waiting for a script:

| Address                       | What a reader gets                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------------- |
| `/`                           | The app's home screen, with a note on what it is, the three-tap demo in English and a link to About |
| `/about`                      | What the app does, who asked for it, one order worked into a bill by the engine, how it is built    |
| `/llms.txt`                   | A short plain-text summary with links ([llmstxt.org](https://llmstxt.org/))                         |
| `/llms-full.txt`              | The About page as Markdown, with all four sample orders worked in full                              |
| `/api/about`                  | The same worked examples as JSON                                                                    |
| every page                    | A title and description in `<head>`, link-preview tags and schema.org JSON-LD                       |
| `/robots.txt`, `/sitemap.xml` | Open to all crawlers; lists the pages above                                                         |

The same words reach every reader: nothing is hidden from people and shown to programs.

After deploying, read the link the way a program does:

```bash
npm run check:live -- https://your-live-link
```

Set `PUBLIC_BASE_URL` to the link on the host. Without it the links in those files follow the `Host` header of each request, which is right on most hosts and wrong behind a proxy that rewrites it.

The check fetches the pages under the names a browser, a search crawler and two AI agents use, and fails if a page arrives as a placeholder, a title is missing from `<head>`, a host's warning or sign-in page sits in front of the app, links point at another address, or the first answer is slow. Three things on the host can break this and are worth checking there:

- **Sleeping instances.** A host that stops an idle app answers the first request after a long wait, and an agent's fetch may give up. Use an always-on instance.
- **A page in front of the app.** A tunnel or host that shows its own warning or sign-in page to browser-like clients hides the app from them.
- **Bot blocking.** A CDN or firewall rule that blocks bots or AI crawlers blocks these readers too.

## Privacy

Recordings contain buyers' voices. This repository contains no real buyer's voice, name or number: the demo shop, the buyers and the sample orders are fictional, modelled on real ones. Three words from real lists whose meaning is still unknown are deliberately not in the catalogue. Uploaded audio stays on the server's disk under `DATA_DIR`.

## Project layout

```
src/app            screens and API routes (Next.js App Router); /about, llms.txt, robots, sitemap
src/engine         pure order engine: quantity words, matching, reconcile, pricing, totals
src/speech         Sarvam, fixture and "none" speech providers; audio chunking
src/understanding  Claude provider with fallback to the rules matcher
src/server         services that join the engine and the database; worked examples for /about
src/bill           bill layout and canvas drawing
src/voice          one hook over MediaRecorder and browser speech recognition
src/components     UI kit (ui), order flow (flow), buyers/rates/setup (manage), About page (about)
src/content        the About page's words, written once for the page, llms.txt and the JSON
src/i18n           Telugu, Hindi and English copy
src/db             schema, migrations bootstrap, seed loader
seed               starter catalogue (120 items), demo buyers, sample orders
tests, e2e         Vitest suites and the Playwright tests
```

Stack: Next.js 16, React 19, TypeScript (strict), Tailwind CSS 4, SQLite with Drizzle ORM, zod, Vitest, Playwright. One container.

## What comes next

**A WhatsApp number.** The shopkeeper forwards the buyer's voice note to it and gets the bill back in the same chat: nothing to install and nothing to open, inside the workflow he already has. The code is shaped for it. The engine has no screen or database in it, and the bill layout takes its text measurements from outside ([`src/bill/layout.ts`](src/bill/layout.ts)), so the same bill can be drawn on a server.

After that: telling the two speakers apart in a long call, a morning prompt for the day's changed rates, a packing tick-list, a view for a distributor's clerk, and a credit ledger with reminders for dues.

None of that is built yet. Also not in this round: live call listening, payments, stock and GST invoices.

## Licence

MIT. Bundled fonts (Inter, Noto Sans Telugu, Noto Sans Devanagari) are under the SIL Open Font License.
