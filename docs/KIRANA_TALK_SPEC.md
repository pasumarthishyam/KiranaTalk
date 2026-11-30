# Kirana Talk: build spec for Round 2

Owner: Shyam (solo). Written 28 Nov 2026. Submission closes 30 Nov 2026, 11:59 pm IST. Target: submit by 6 pm that day.

This file is the single source of truth for the coding agent. Build in milestone order (section 15). Do not add scope that is not in this file. If something here is impossible or unclear, stop and ask before inventing an alternative.

---

## 1. Product in one paragraph

A kirana retailer in Vizag gets 10 to 15 orders a day from curry points, tiffin shops, small restaurants and caterers. They arrive as WhatsApp voice notes, phone calls (which his phone records), and sometimes typed lists. Today he, his wife or his mother listens, writes item, quantity, rate and total on paper in Telugu, and sends a photo to the buyer on WhatsApp. Kirana Talk takes the same voice note, call recording, spoken order or typed list and returns a priced bill image in his language that he shares to the buyer on WhatsApp. He reviews every bill before it goes out.

Hackathon theme: small business. The tool is voice-first: the primary input everywhere is voice.

---

## 2. Hackathon rules that must pass (pass or fail)

These come from the official Round 2 build requirements. Every item is a hard requirement.

| #   | Rule                                                                                                        | How this build meets it                                                        |
| --- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| R1  | Public GitHub repo                                                                                          | Fresh public repo, created during the hackathon                                |
| R2  | `docker-compose.yml` starts the app with one command                                                        | `docker compose up` builds and starts one service                              |
| R3  | App is opened on a port in `docker-compose.yml`, and that port shows the app, not a default server page     | `ports: - "3000:3000"`; `/` renders the Home screen                            |
| R4  | App starts and shows its main screen with no secret keys; a feature that needs a key may show "key not set" | Section 5: full no-key mode with sample orders, typed lists and browser speech |
| R5  | `.env.example` with placeholder values; app must start with no `.env` file                                  | Every env var is optional and has a safe default                               |
| R6  | Own code written during the hackathon, about 300 lines or more; a lightly edited template fails             | No starter template beyond framework scaffolding; commit often across all days |
| R7  | End users give input by voice                                                                               | Mic and shared audio are the primary actions on Home and in onboarding         |
| R8  | Demo video on YouTube, public or unlisted, 3 minutes or less                                                | Owner task, section 16                                                         |
| R9  | Pitch deck PDF, read as text only, at most 30 pages and 10 MB                                               | Owner task, section 16                                                         |
| R10 | Live link is optional, a small bonus, must show the same prototype                                          | Deploy the same container to a public HTTPS host                               |
| R11 | One submission only; Round 3 continues the same idea                                                        | Run the fresh-clone test (section 14) before submitting                        |

Never commit real keys. Never commit real customers' voices, names or phone numbers (section 12).

---

## 3. Scope

**In (Round 2):**

1. Voice onboarding: shop name, items and rates, by speaking.
2. Order intake from four inputs: in-app mic, shared or uploaded audio file (voice note or call recording), pasted text list, and bundled sample orders.
3. An optional buyer: set from a name heard in the order, else offered as a one-tap suggestion on the draft.
4. Draft bill with marks, voice fixes, per-buyer rates, and prices said in the order.
5. Bill image in the language the order was spoken in (the shop's language when that cannot be told), shared through the phone's share sheet.
6. Buyer usual list and rate memory that improve with each order.
7. Three languages only: Telugu (`te`), Hindi (`hi`), English (`en`).
8. A small stats page for accuracy and speed numbers.

**Stretch, only after section 14 passes:**

- WhatsApp number channel (forward in, bill image out).
- Installed-app share target on the deployed HTTPS link.
- Packing tick-list.

**Out. Do not build:**

- Live call listening or any call recording by the app.
- Credit ledger, dues reminders, payments, UPI QR.
- Stock or inventory, GST invoices.
- Distributor features, desktop order board.
- Reading handwritten bill photos.
- Any language beyond the three above.

---

## 4. Architecture

One container. Keep it boring so `docker compose up` cannot fail.

| Layer         | Choice                                                     | Notes                                                                                         |
| ------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| App           | Next.js (App Router) + TypeScript + Tailwind               | Mobile-first UI and API routes in one service                                                 |
| Data          | SQLite file in a Docker volume, via Drizzle or Prisma      | No external database, so the app starts with no keys. Migrate and seed automatically on start |
| Files         | Local disk under `DATA_DIR` (`/data` in the container)     | Uploaded audio, converted audio                                                               |
| Audio         | `ffmpeg` installed in the image                            | Convert any input to 16 kHz mono WAV                                                          |
| Speech        | Provider interface: `sarvam`, `browser`, `fixture`, `none` | Section 7.2                                                                                   |
| Understanding | Provider interface: `claude`, `rules`                      | Section 7.3 and 7.4                                                                           |
| Bill image    | One React bill component, rendered to PNG in the browser   | Section 10. No headless browser in the default image                                          |
| Tests         | Vitest for the engine                                      | Section 14                                                                                    |

Mobile-first means: design for a 360 to 412 px wide Android screen first. Tap targets at least 48 px. Primary action anchored at the bottom, reachable with one thumb. On desktop, show the same layout centred with a max width of 480 px.

Do not use Supabase, Vercel-only features, or any hosted database. The owner's usual stack uses them, but they break rule R4.

---

## 5. No-key behaviour (rule R4)

With no `.env` and no keys, all of this must work:

| Feature                              | With no keys                                                                                                                                                                  |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home screen                          | Loads with seeded demo shop, buyers and sample orders                                                                                                                         |
| "Try a sample order"                 | Works. Sample audio plays and uses a stored transcript (`fixture` speech provider) and the `rules` understanding provider                                                     |
| Pasted text list                     | Works through the `rules` provider                                                                                                                                            |
| In-app mic                           | Works through the browser's speech recognition (`browser` provider) in Chrome. If the browser has no speech recognition, show "Voice typing is not available in this browser" |
| Uploaded audio file                  | Shows "Speech key not set. Add SARVAM_API_KEY to transcribe audio files." The rest of the screen stays usable                                                                 |
| Draft bill, rates, bill image, share | Work                                                                                                                                                                          |
| Claude understanding                 | Falls back to `rules` silently and shows a small "basic matching" label on the draft                                                                                          |

Show one quiet banner on Home when keys are missing: "Demo mode: sample orders, typed lists and mic work. Add keys for audio files and smarter matching." Never crash, never show a stack trace, never block the main screen.

---

## 6. Data model

Money is stored as integer paise. Quantity is stored as integer thousandths (1.5 kg = 1500). Never use floats for money or quantity.

```
shops        id, name, name_te, name_hi, name_en (nullable), phone,
             language (te|hi|en), created_at
items        id, shop_id, name_en, name_te, name_hi, aliases (JSON string[]),
             default_unit, rate_paise (nullable), rate_updated_at,
             rate_type (fixed|changing), is_starter (bool)
buyers       id, shop_id, name, name_te, name_hi, name_en (nullable), created_at
buyer_items  buyer_id, item_id, usual_qty_milli, unit, last_rate_paise (nullable),
             last_rate_at, times_ordered
orders       id, shop_id, buyer_id (nullable: a bill needs no buyer),
             buyer_source (heard|picked, nullable), bill_no,
             source (mic|voice_note|call|text|sample), audio_path, transcript,
             language (te|hi|en, nullable: the language the order was spoken in),
             status (draft|sent|confirmed|packed), total_paise,
             speech_provider, understanding_provider, processing_ms,
             created_at, sent_at
order_lines  id, order_id, item_id (nullable), heard_text, qty_milli, unit,
             rate_paise (nullable), amount_paise, confidence (0..1),
             flags (JSON: changed|unclear|rate_missing|rate_old|rate_check|qty_assumed),
             said_price (JSON, nullable: a price said in the order, section 7.6),
             position
corrections  id, order_line_id, field (item|qty|unit|rate|added|removed),
             old_value, new_value, created_at
```

`bill_no` is sequential per shop, shown as `KT-0001`.

---

## 7. Engine

The engine is a pure TypeScript module under `src/engine/` with no UI imports. Build and test it first.

### 7.1 Pipeline

```
input (audio file | transcript from browser mic | text)
  -> normalise audio with ffmpeg (audio only)
  -> transcribe (speech provider)            -> transcript text
  -> find the buyer (when none is set)       -> one saved buyer's full name heard, else none
  -> extract lines (understanding provider)  -> [{item_id|null, heard, qty, unit, confidence, price|null}]
  -> reconcile with buyer usual list         -> fill missing qty/unit, mark changes
  -> price each line                         -> said price, else buyer rate, else shop rate, else blank
  -> compute amounts and total in code
  -> save as draft order
```

Arithmetic is never done by a language model.

### 7.2 Speech providers

```ts
interface SpeechProvider {
  name: "sarvam" | "browser" | "fixture" | "none";
  transcribe(wavPath: string, lang: "te" | "hi" | "en"): Promise<{ text: string }>;
}
```

- `sarvam`: used when `SARVAM_API_KEY` is set. Sarvam speech-to-text, Saaras v4, mixed-language transcription in native script. Read the current API docs before coding: https://docs.sarvam.ai/api/getting-started/models/saaras.md and https://docs.sarvam.ai/api/speech-to-text/transcribe. Confirm the exact model string and `mode` values there.
- The quick REST endpoint accepts clips up to 30 seconds. For longer audio, split with ffmpeg into chunks of at most 25 seconds with 1 second of overlap, transcribe each chunk, and join the text in order. Do not use the batch API in Round 2.
- `browser`: the client uses the browser's `SpeechRecognition` with `te-IN`, `hi-IN` or `en-IN` and posts the transcript. No server key. Used for the in-app mic when Sarvam is not configured.
- `fixture`: sample orders carry a stored transcript in the seed data.
- `none`: returns a typed "key not set" error that the UI shows as a message.

When Sarvam is configured, the in-app mic records audio with `MediaRecorder` and sends the file to Sarvam, since that is the path real voice notes take.

Accept these uploads: `.opus`, `.ogg`, `.m4a`, `.mp3`, `.amr`, `.wav`, `.aac`, `.3gp`, `.mp4` audio. Limit 25 MB. Convert everything to 16 kHz mono WAV.

### 7.3 Understanding provider: Claude

Used when `ANTHROPIC_API_KEY` is set. Model from `ANTHROPIC_MODEL`, default `claude-haiku-5-5`; the owner may switch to `claude-sonnet-5-5` if accuracy on the test set is not good enough. Confirm current model IDs and the structured-output method at https://docs.claude.com before coding. The Claude API takes text and images, not audio, so it always receives a transcript.

Input to the model:

- shop language
- the shop catalogue: `id`, three names, aliases, default unit
- the buyer's usual list and last order, if a buyer is known
- the transcript or typed text

Required JSON output:

```json
{
  "relative_to_usual": false,
  "lines": [
    {
      "item_id": 12,
      "heard": "కంది పప్పు పది కిలోలు",
      "qty": 10,
      "unit": "kg",
      "confidence": 0.93,
      "action": "set",
      "price": null
    }
  ],
  "unmatched": ["text that looked like an item but matched nothing"]
}
```

`action` is `set`, `add` or `remove`. `relative_to_usual` is true for orders such as "same as yesterday, rice one, no meal maker"; the engine then starts from the buyer's usual list and applies the lines as changes. `price` is null unless the speaker says a price for that item in the order; then it is `{ "rupees": 80, "per": "unit" | "line" | "unsaid", "unit": "kg" | null }`, the number copied as said, with `per` saying how it was worded (section 7.6).

Rules to put in the system prompt:

1. Match only to catalogue ids. If unsure, set `item_id` to null and keep the words in `heard`. Never invent an item.
2. If a quantity is corrected mid-speech, keep the last stated quantity.
3. Ignore greetings, small talk and anything that is not an order.
4. Never calculate or invent a price, amount or total. When the speaker says a price for an item, copy it into that line's `price` exactly as said, never divided or multiplied. The catalogue sent to the model has no rates.
5. If an item is named with no quantity, set `qty` to null. The engine fills it from the usual list.
6. Keep `heard` in the script it was spoken or written in.

The same provider also handles voice fixes on a draft ("rice okati", "sompu add cheyyi", "oil theeseyi", "pappu rate 150") and rate updates ("pappu 150, oil 135"). A fix reaches any line on the draft, including one kept as said because it is not in the shop's list ("MTR Sambar rate 80"): its quantity, its rate for this bill, or its removal. A new item that is in no list is added under the name said. For rates it returns `[{item_id, rate, unit}]`.

### 7.4 Understanding provider: rules (no key)

Deterministic fallback. It must handle typed lists like this real example well:

```
Rice 2
Oil
Batani 6
Chinthapandu 1 1/2
Chana pow 1/2
Tasting 1kg
Yendi mirchi 1/4
Menthi 1
Milmaker 2
```

Steps: split on new lines and commas; pull out prices said in the order (7.6), so their numbers are never read as quantities; pull out quantity and unit tokens (7.5); normalise the rest (lowercase, strip punctuation, collapse repeated letters); match against every item's three names and aliases using token overlap plus edit distance; confidence below 0.6 means `item_id` null and flag `unclear`. Detect "same as yesterday" phrases in the three languages and set `relative_to_usual`.

### 7.5 Quantity and unit words

Parse digits, decimals, and fractions (`1/2`, `1 1/2`, `½`, `¼`, `¾`). Word tables, in Latin and native script:

| Value   | Telugu                                                                | Hindi                                                    |
| ------- | --------------------------------------------------------------------- | -------------------------------------------------------- |
| 0.25    | paavu, పావు                                                            | paav, पाव                                                |
| 0.5     | ara, అర                                                               | aadha, आधा                                               |
| 0.75    | muppaavu, ముప్పావు                                                      | pauna, पौना                                              |
| 1.5     | okatinnara, ఒకటిన్నర                                                    | dedh, डेढ़                                                 |
| 2.5     | rendunnara, రెండున్నర                                                   | dhai, ढाई                                                |
| 1 to 10 | okati, rendu, moodu, naalugu, aidu, aaru, edu, enimidi, tommidi, padi | ek, do, teen, chaar, paanch, chhah, saat, aath, nau, das |

Units: `kg` (kilo, kilolu, కిలో, किलो), `g` (gram), `l` (litre), `packet`, `bag` (basta, బస్తా), `dozen`, `piece`. The owner will check these word lists with the retailer; keep them in one file, `src/engine/quantity-words.ts`.

Rupee amounts said as words ("veyyi", "noota yabhai", "dedh sau", "rendu lakshalu") are a separate table, `src/engine/amount-words.ts`, read only inside a price phrase (7.6) and never as quantities: "veyyi" (1000) is also the verb "put".

### 7.6 Pricing rules

For each line, in this order:

1. A price said for this line in the order, if any (below).
2. `buyer_items.last_rate_paise` for this buyer and item, if present.
3. `items.rate_paise` for the shop, if present.
4. Otherwise leave the rate blank and flag `rate_missing`.

If the item's `rate_type` is `changing` and the rate used is older than `RATE_STALE_DAYS` (default 3), flag `rate_old`. `amount_paise = round(qty_milli * rate_paise / 1000)`. Total is the sum of amounts. Lines with a blank rate count as zero and block the Share button until filled or removed.

**A price said in the order** ("maida pindi 0.5 kg 80 rupees", "Lalitha biyyam basta moodu packetlu, oka packet veyyi rupayalu") always wins over the saved rates, because prices differ per buyer and per day. It applies to that bill only: it never changes the shop's rate list. As for any line, when the bill is sent the rate charged becomes that buyer's last rate. It is stored on the line as `said_price`, as said, and read like this:

- Per-unit wording ("kilo ki 80", "80 per kg", "1000 each", "150/kg", "rate 80", "oka packet veyyi rupayalu") makes it the rate. A per-kilo price on a line in grams, or the reverse, converts exactly.
- A price said with a total word ("motham 400"), or with a quantity other than one and no per-word ("maida 0.5 kg 80 rupees"), is the price of that quantity: the amount is exactly the number said and the rate shown is worked out from it. If the quantity is changed later, the amount scales from the said pair.
- A price with no per-word, said with no quantity or with exactly one unit, is the rate.
- A per-unit price for a unit the line cannot convert to ("rice 2 kg, packet ki 1000") leaves the rate blank, flags `rate_missing` and `rate_check`, and blocks sharing like any missing rate.
- A total said after two or more items ("sugar 2 kg, oil 1 packet, total 500 rupees") is the bill's, and is not put on any line; the total is always computed.
- An amount of zero or above ₹10 lakh is taken as a mishearing and dropped.

The saved rate (the buyer's, else the shop's) is only a reference for a said price. When the applied rate is more than 3 times above or below it, or when a price with no per-word or total word fits it better read the other way, the line is flagged `rate_check`: a yellow mark with the price spelt out ("Check the price: ₹80 for 0.5 kg"). It does not block sharing. The line sheet has a two-way switch between the readings ("₹80 for 0.5 kg" or "₹80 per kg"); a reading chosen there is not checked against the saved rate again, and is still a price for this bill only. Typing a rate, changing the unit, or giving a known line another item replaces the said price, and the line is priced from the rate typed or the saved rates. A quantity change keeps it.

On the no-key path, prices are read from digits ("80", "₹80", "Rs.80", "1,450/-") and from amount words up to lakhs in Telugu, Hindi and English, in Latin and native script (7.5), but only inside a phrase that also has a currency, per, rate, each or total word, so "uppu oka packet veyyi" (put one packet of salt) stays an order with no price. The one exception is digits of 10 or more closing a phrase after "one" and a unit ("oka packet 135"), read as the price per unit.

A shop sells more than its list. A line that matched no item stays on the bill under the words heard, without their quantity ("polukulu 1 kg" is 1 kg of "polukulu"), in whatever language or script they were said ("oil box" stays English on a Telugu bill). The retailer can rename it, pick a list item for it, or type its rate. That rate is for this bill only and is never saved to the rate list. Once it has a rate the line is no longer `unclear` and it counts for Share like any other line. "Add item" can add such a line from the search words ("Add “oil box” as it is").

When the retailer edits a rate on a draft, ask once with two buttons: "Only this buyer" or "Everyone". Save accordingly. This is how different rates for different buyers stay easy.

### 7.7 Reconcile and learn

- A line with no quantity takes the buyer's usual quantity and unit and is flagged `qty_assumed`.
- A line whose quantity differs from the usual is flagged `changed`, and the UI shows "usually 2".
- A line total or quantity more than 5 times the usual is flagged `unclear`.
- When the retailer changes a line's item, add the `heard` text to that item's `aliases`.
- When an order is marked sent, update `buyer_items` (usual quantity, unit, last rate, count) and write `corrections` rows for every edit made on the draft.
- Buyer heard in the order: before the lines are extracted, the buyer is set only when exactly one saved buyer's full name of two words or more is heard in the transcript ("లక్ష్మి కర్రీ పాయింట్ నుంచి"). Names are compared word for word with light spelling folds only (no edit distance, since a wrong buyer silently changes the rates); a Telugu case ending on the last word is allowed. A one-word name, or the names of two buyers, never sets the buyer. `orders.buyer_source` records `heard`, or `picked` for a buyer chosen by hand. For audio, the ten most recent buyers' names are sent to Sarvam as keyterms after the item names.
- Buyer suggestion: buyers whose name (one word or more) is heard in the order come first, then the extracted item set scored against each buyer's usual list (Jaccard overlap), best first, then recent buyers. The draft offers the first one in one tap only when its name was heard or its usual list overlaps the order.
- Choosing, changing or clearing the buyer re-prices the draft in place. Before any correction the lines are rebuilt from the stored extract against the new buyer's usual list; after a correction the edits are kept and only re-priced, and a "same as yesterday" order getting its first buyer gains the usual items it lacks (an item removed on the draft is not brought back).

---

## 8. Screens and flows (mobile-first)

Every screen works in all three languages. The primary action is always voice.

1. **Onboarding** (first run on an empty shop; the seeded demo shop skips it, with "Set up my own shop" in settings)
   1. Pick language: తెలుగు, हिन्दी, English.
   2. Say the shop name. Show it, allow retry or typing.
   3. "What do you sell most? Say each item with its rate." Hold-to-talk mic, sample phrase shown, repeatable. Parsed items appear as a list with unit and rate.
   4. Review: tap a line to fix by voice or keyboard. Items with no rate are marked. "Done" is always enabled.
   5. One "how to send an order" card.
      A starter catalogue of about 120 common kirana items is preloaded (section 12), so spoken items match known names and he mostly adds rates.
2. **Home**: big mic button "Say the order"; below it "Add voice note or recording" (file picker, accepts audio) and "Paste a list"; a "Try a sample order" card; then today's orders with status. Header: shop name, language switch, Rates.
3. **Buyer, on the draft**: there is no separate buyer screen. After a recording, paste, sample or shared voice note the draft opens directly, and a buyer is never required to share a bill. A buyer heard in the order (7.7) is already set, with a quiet caption and "Change". Otherwise a strip under the header offers the suggested buyer in one tap and "Other", or a quiet "Add buyer" when there is none to suggest; a "same as yesterday" order with no buyer shows the strip as a highlighted card, since its usual list fills in only once the buyer is chosen. "Other", "Change" and the header title open a "Whose order?" sheet: the suggested buyer, recent buyers, "New buyer" by voice or typing, and "No buyer" when one is set. The old `/orders/[id]/buyer` link redirects to the draft.
4. **Draft bill**: header with the buyer name, or "New bill" when there is none; lines with item, quantity, unit, rate, amount; total pinned at the bottom. Marks: changed (blue), unclear (amber, shows the heard words), rate missing or old (red outline on rate), price check (amber, spells out the said price; does not block sharing). A rate from a price said in the order carries a "said" tag; a price said for the whole quantity shows as "₹80 said" in place of the rate. Tap a line to edit; hold the mic to say a fix; "Add item" by voice. Primary button: "Share bill".
5. **Bill**: the rendered image, "Share" (system share sheet with the PNG), "Download" as fallback, and "Close" back to Home for the next order (the bill stays in today's orders). After sharing, the order becomes `sent` and "Next order" takes the large button.
6. **Buyers**: list; a buyer page shows the usual list, past bills and "Repeat last order".
7. **Rates**: searchable list; mic button "Say rate changes"; old changing rates highlighted.
8. **Stats** (`/stats`): orders processed, median seconds from input to draft, share of lines sent without edits, by day.

Sharing in: on the deployed HTTPS link, add a web app manifest with a `share_target` that accepts `audio/*` and text, handled by a server route that saves the file and redirects to the new draft. This lets him share a voice note or call recording from WhatsApp or his recorder straight into the app. It is a stretch item; the file picker must work regardless.

---

## 9. Languages

- UI strings in `src/i18n/{te,hi,en}.json`. No hardcoded copy in components.
- The shop's language decides the UI language. The shop's and buyers' names are shown in it too (a proofread name per language where stored, otherwise the typed name written in that script).
- An order is in the language it was spoken or typed in, detected per order. Its draft list and its bill (item names, units, labels, shop and buyer names) use that language even when the app is set to another. When the language cannot be told ("rice 2, sugar 5"), the shop's language is used. A spoken fix to a draft is heard in whatever language is spoken (detected, as for a new order), so a Telugu list can be changed in Hindi or English and the other way round.
- Item names on the Rates and Buyers screens use the shop's language; on a draft and its bill they use the order's language. Fall back to English name if a translation is missing.
- Numbers use Western digits (0 to 9) in all languages. Currency shown as ₹.
- All generated Telugu and Hindi copy and catalogue names are drafts. Put them in files the owner can proofread quickly; he is a native Telugu speaker.

---

## 10. Bill image

One React component, `BillCard`, fixed at 1080 px wide, rendered to PNG in the browser (for example with `html-to-image`) and passed to `navigator.share({ files })`, with a download fallback.

Content, top to bottom: shop name and phone; "Bill" with number and date; buyer name; table of item, quantity, rate, amount; total in large type; optional line "Not available: ..."; small footer "Made with Kirana Talk".

Column headings:

|     | Item   | Quantity | Rate | Amount | Total     |
| --- | ------ | -------- | ---- | ------ | --------- |
| te  | వస్తువు | పరిమాణం    | ధర   | మొత్తం   | మొత్తం బిల్లు |
| hi  | सामान  | मात्रा    | दर   | रकम    | कुल        |
| en  | Item   | Quantity | Rate | Amount | Total     |

Bundle Noto Sans Telugu and Noto Sans Devanagari as web fonts in the repo and load them with `@font-face`, so Telugu and Hindi render correctly on every device. Wait for fonts to load before rendering the PNG. Check conjunct rendering with "కంది పప్పు" and "चीनी".

---

## 11. API routes

```
POST /api/orders            multipart audio | {transcript, lang} | {text} | {sampleId}
                            -> runs the engine, returns the draft order
GET  /api/orders/:id        draft or sent order with lines
PATCH /api/orders/:id       set buyer, status
PATCH /api/orders/:id/lines edit, add or remove lines (manual)
POST /api/orders/:id/fix    {transcript | audio} voice fix applied to the draft
POST /api/rates/voice       {transcript | audio} -> rate updates
GET/POST /api/items, /api/buyers
POST /api/onboarding/items  {transcript | audio} -> parsed items with rates
GET  /api/status            which providers are active (for the demo-mode banner)
GET  /api/stats
POST /share-target          stretch: receives shared audio or text
```

All routes return typed errors as JSON. A missing key is a normal response with `code: "KEY_NOT_SET"`, never a 500.

---

## 12. Seed data and privacy

On first start with an empty database, migrate and seed:

- One demo shop, fictional name, language `te`.
- Starter catalogue of about 120 common kirana items with `name_en`, `name_te`, `name_hi`, common spelling aliases (for example chinthapandu, chintapandu, tamarind, imli), default unit and a plausible rate. Include at least: rice, oil, toor dal, chana dal, besan, batani, tamarind, dried red chilli, fenugreek, mustard seeds, fennel, hing, tasting salt, meal maker, biryani essence, sugar, salt, wheat flour, idli rava, urad dal.
- Three fictional buyers (a curry point, a tiffin centre, a caterer) with usual lists of 12 to 18 items.
- Four sample orders: two Telugu voice notes, one short call recording, one typed list. Each has an audio file (where applicable), a stored transcript and the expected lines.

Privacy rules, because the repo is public:

- Do not commit the real buyers' voice notes, chat screenshots, names or numbers.
- Sample audio is re-recorded by the owner in his own voice, speaking orders modelled on the real ones.
- Real recordings may be used locally for testing only, from a git-ignored folder `private-samples/`.

Three words from the real lists are unknown and must not be guessed: "Palukul", "Sealar", "Mtr". The owner will ask the retailer.

---

## 13. Docker, repo layout, environment

```yaml
# docker-compose.yml
services:
  app:
    build: .
    ports:
      - "3000:3000"
    environment:
      - SARVAM_API_KEY=${SARVAM_API_KEY:-}
      - ANTHROPIC_API_KEY=${ANTHROPIC_API_KEY:-}
      - ANTHROPIC_MODEL=${ANTHROPIC_MODEL:-claude-haiku-5-5}
      - RATE_STALE_DAYS=${RATE_STALE_DAYS:-3}
      - DATA_DIR=/data
    volumes:
      - kirana_data:/data
volumes:
  kirana_data:
```

Do not use `env_file: .env` as a required file; compose must not fail when `.env` is absent. Dockerfile: Node LTS slim image, install `ffmpeg`, multi-stage build, run migrations and seed on start, listen on `0.0.0.0:3000`.

```
# .env.example
SARVAM_API_KEY=your-sarvam-key-here
ANTHROPIC_API_KEY=your-anthropic-key-here
ANTHROPIC_MODEL=claude-haiku-5-5
RATE_STALE_DAYS=3
# Stretch: WhatsApp channel
WHATSAPP_TOKEN=your-meta-token-here
WHATSAPP_PHONE_NUMBER_ID=your-number-id-here
WHATSAPP_VERIFY_TOKEN=any-string-you-choose
PUBLIC_BASE_URL=https://your-live-link
```

```
/src/app            screens and API routes
/src/engine         pipeline, providers, quantity words, pricing, reconcile (no UI imports)
/src/i18n           te.json, hi.json, en.json
/src/db             schema, migrations, seed
/seed               catalogue.json, buyers.json, samples/ (audio + transcripts)
/public/fonts       Noto Sans Telugu, Noto Sans Devanagari
/tests              engine tests
docker-compose.yml  Dockerfile  .env.example  README.md
```

README first screen: what it is, who it is for, why voice, demo video link, live link, and "Run it: `docker compose up`, then open http://localhost:3000". Then: what works without keys, how to add keys, test results table, dependencies and their risks.

---

## 14. Tests and acceptance checks

Engine tests (`npm test`), all passing without keys:

- Quantity parser: every row of the table in 7.5, plus `1 1/2`, `1kg`, `250 g`.
- Rules matcher: the real typed list in 7.4 maps to the right catalogue items.
- Relative order: "same as yesterday, rice one, no meal maker" rebuilds the full list.
- Pricing: buyer rate beats shop rate; missing rate blocks sharing; stale flag after 3 days; a price said in the order beats both and leaves the rate list unchanged.
- Totals: paise arithmetic, no float drift.
- Each of the four sample orders produces its expected lines.

Fresh-clone test, on a machine with no `.env` and no cached images:

1. `git clone`, then `docker compose up`.
2. http://localhost:3000 shows Home with the demo shop. No errors in the page.
3. "Try a sample order" produces a draft bill, then a Telugu bill image.
4. Pasting the typed list from 7.4 produces a priced draft.
5. Uploading an audio file shows the "Speech key not set" message and nothing breaks.
6. In Chrome, the mic produces a transcript and a draft.

With keys set: a re-recorded Telugu voice note becomes a correct draft in under 30 seconds, and a 2-minute call recording in under 90 seconds.

Do not call a milestone done until its checks pass.

---

## 15. Milestones

| #   | When (IST)          | Build                                                              | Done when                                               |
| --- | ------------------- | ------------------------------------------------------------------ | ------------------------------------------------------- |
| M0  | Sat 28 Nov, morning | Repo, Dockerfile, compose, schema, seed, Home screen               | Fresh-clone steps 1 and 2 pass                          |
| M1  | Sat 28 Nov, day     | Engine: audio convert, providers, rules fallback, pricing, tests   | `npm test` passes; sample orders produce expected lines |
| M2  | Sat 28 Nov, night   | Core flow: input, buyer pick, draft bill, edits, bill image, share | Fresh-clone steps 3 to 6 pass                           |
| M3  | Sun 29 Nov, morning | Sarvam and Claude wired; voice fixes; rates by voice               | Real Telugu voice note to correct draft with keys       |
| M4  | Sun 29 Nov, day     | Voice onboarding, three languages, usual-list learning, stats      | Owner sets up a shop by voice only                      |
| M5  | Sun 29 Nov, evening | Deploy live link; retailer tries real orders; fix what breaks      | Retailer shares one real bill made by the app           |
| M6  | Mon 30 Nov, by 2 pm | README, cleanup, final fresh-clone test on a second machine        | Section 14 passes end to end                            |
| M7  | Mon 30 Nov, by 6 pm | Owner: video, deck, submit                                         | Submission verified                                     |

Stretch items start only after M5.

---

## 16. Submission checklist (owner)

- **Repo:** public, `docker compose up` verified from a fresh clone, no keys committed, `.env.example` present.
- **Video (3 minutes or less, YouTube public or unlisted):** start with a real-sounding Telugu voice note becoming a bill; show the before (paper slip); show voice onboarding, a voice fix, "same as yesterday, rice one", and the share to WhatsApp. Add English captions over Telugu speech.
- **Deck (PDF, text carries every point, at most 30 pages and 10 MB):**
  1. Problem and solution: the retailer, 10 to 15 voice orders a day, family members transcribing by hand; what the app does.
  2. Who it is for and how many: kirana retailers who supply small food businesses; then distributors' clerks.
  3. Dependencies and risks: Sarvam speech (cost per hour, fallback to browser speech and typed lists), Claude (fallback to rules matching), WhatsApp share (system share sheet, no API dependency).
  4. Launch plan: first shop is live; next five shops in the same market; distributors after.
- **Live link:** same container on a public HTTPS host with a persistent volume.
- Submit early. If a check bounces, the submission returns to draft and can be fixed before the deadline.

---

## 17. Later, not now

WhatsApp number channel with server-side bill rendering; speaker separation for long calls; morning rate prompt; packing tick-list and shop screen; distributor clerk view; credit ledger and dues reminders.
