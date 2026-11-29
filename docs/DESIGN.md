# Design system and screens: "Bill book"

Kirana Talk looks like the thing it replaces: an Indian bill book, bound like a red cloth ledger (bahi-khata). Paper, blue ballpoint ink, a red stamped serial number, a yellow highlighter, gold rule lines. The retailer already trusts that object; the app borrows its calm and its clarity. The Indian character comes from the shopkeeper's own things (the ledger's gold rules, a rubber stamp, the dots and single line of a muggu or kolam), never from festival decoration or religious symbols.

This file is the reference for anyone building or reviewing a screen. Tokens live in `src/app/globals.css`; components live in `src/components/ui`.

## Principles

1. **Voice first.** The mic is the largest thing on any screen that takes input. Typing is always possible and never required.
2. **The bill is the hero.** Screens are quiet so the list of items and the total carry the weight.
3. **Never guess silently.** A doubtful line is highlighted and shows the words that were heard. He decides.
4. **One thumb, one glance.** The primary action sits at the bottom. A tap target is at least 48 px. A screen answers one question.
5. **No dead ends.** Listening, working, nothing heard, key not set, offline and empty all have a designed state with a next step.
6. **His language.** Telugu, Hindi or English everywhere, including the bill. Digits are always Western (0 to 9), set in tabular figures.
7. **Show, don't tell.** A first-time user should understand what to do without reading: the mic invites a tap, and a looping example shows spoken words becoming a bill line.
8. **Motion is light.** Only movement and fade (transform and opacity), one small canvas, no image or animation files. Everything that loops is still under `prefers-reduced-motion`.

## Tokens

| Role                                   | Token (Tailwind class stem)                  | Value                           |
| -------------------------------------- | -------------------------------------------- | ------------------------------- |
| Page behind the sheet (desktop)        | `paper-deep`                                 | `#F1EBDB`                       |
| App background                         | `paper`                                      | `#FAF6EC`                       |
| Cards, lists, bottom bar               | `card`                                       | `#FFFFFF`                       |
| Hairlines                              | `rule`, `rule-strong`                        | `#E5DFD0`, `#C9C2AE`            |
| Text                                   | `ink`, `ink-soft`, `ink-mute`                | `#16233F`, `#414B60`, `#5E6370` |
| Primary actions, mic, links, "changed" | `pen`, `pen-deep`, `pen-wash`, `pen-ring`    | `#1F3FA6` family                |
| Bill number, rate problems, recording  | `stamp`, `stamp-deep`, `stamp-wash`          | `#C22F2F` family                |
| Unclear lines                          | `marker`, `marker-deep`, `marker-ink`        | `#FFF1BF` family                |
| Share only                             | `send`, `send-deep`, `send-wash`, `send-ink` | `#128C4B` family                |
| Ledger rules, dots, small marks        | `gold`, `gold-soft`, `gold-wash`             | `#C8901A` family                |

Gold is decoration only (rules, dots, the section diamond). It is never text: gold on paper is under 3:1.

Type: `text-caption` 13 px, `text-body` 16 px, `text-item` 17 px, `text-title` 20 px, `text-total` 28 px. Weights 400, 500, 600, 700. Latin and digits are Inter; Telugu is Noto Sans Telugu; Hindi is Noto Sans Devanagari. Amounts, quantities, bill numbers and times use the `num` utility. Telugu and Hindi captions and body text get a line height of at least 1.6 (the `text-*` utilities alone would set 1.4 and 1.5, too tight for vowel signs and conjuncts).

The hero mic shows its running clock only while listening, in place of the caption under it; it reserves no empty row at rest.

Space on an 8 px rhythm: 16 px screen gutters, 12 px between cards, 24 px between sections. Radii: 12 px controls, 14 px cards, 22 px sheets, 6 px for chips and the rate pill (they read as small stamped tags, the same on every screen), full for the mic. Elevation is a hairline plus `shadow-card`; only sheets and toasts float. Headers and bottom bars are opaque (header on `paper`, bottom bar on `card`): content never shows through them.

Colour is never the only signal: every mark also has words or an icon.

## Ledger motifs

- **Double rule.** Every header is closed below by a double gold rule (`border-double`, 3 px) instead of a grey hairline. There is no band or stitching across the top of the screen: it was tried and read as a stray red dashed line.
- **Section diamond.** Each `SectionLabel` starts with a 6 px gold diamond, the unit of an ikat border.
- **Page tab.** The open tab in the tab bar has a short ink bar on its top edge.
- **Kolam.** `Kolam` (`src/components/ui/kolam.tsx`) is four gold dots and one unbroken ink line through four petals. It draws itself as the working mark.
- **Closed total.** The total on a draft sits on a double gold rule, the way a column is closed in a ledger.
- **The bill image.** The PNG keeps its printed bill-book head (blue double rule) and has a short gold rule above the footer.
- **Stamp.** The bill number, tilted 8 degrees in a red outline, thumps down once when a bill is sent (`animate-stamp`).

## Motion

| Where               | What moves                                                                                                                                                                                                                                      | Token or file                                                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Idle mic            | One ring leaves the mic every 5 s                                                                                                                                                                                                               | `animate-mic-invite`                                              |
| Behind the hero mic | A fan of dots, ink near the mic fading to gold; a ripple travels out with each ring; while listening the dots turn red and swell with the voice                                                                                                 | `DotField`, `src/components/ui/dot-field.tsx`                     |
| First-time hint     | A finger comes in and presses the mic once per ring, until the day's first order                                                                                                                                                                | `animate-tap-hint`, `MicButton` `hint`                            |
| Home demo           | Spoken words appear one by one, then the bill line they become; three examples turn over every 5 s                                                                                                                                              | `HomeDemo`, `animate-word-in`, `animate-line-in`                  |
| Listening           | A live wave: a bar enters at the right every 75 ms, as tall as the voice at that moment, and scrolls left; in silence a row of small dots keeps moving. Above it "Listening" with a blinking red light. Ripples leave the mic one after another | `ListeningStrip`, `VoiceWave`, `src/components/ui/voice-wave.tsx` |
| Working             | The kolam line draws itself, holds, lifts                                                                                                                                                                                                       | `animate-kolam`                                                   |
| Going to a screen   | A pen bar fades in on the tapped tab (top edge) or row (left edge) after 100 ms and stays until the screen arrives                                                                                                                              | `LinkPending`, `src/components/ui/link-pending.tsx`               |
| Sent                | The stamp comes down with a little overshoot (`ease-thump`), the only overshoot in the app                                                                                                                                                      | `animate-stamp`                                                   |

The mic itself is lit from above (`mic-face`, `mic-face-live`): a three-stop ink gradient, a top highlight and a soft drop shadow in its own colour. The dot field draws at 30 frames a second on one canvas and stops drawing when nothing moves.

## Line marks on a draft bill

| Flag           | Look                                                      | Words                                       |
| -------------- | --------------------------------------------------------- | ------------------------------------------- |
| `unclear`      | Whole row filled with `marker`                            | "Heard: “…”" in `marker-ink` under the name |
| `changed`      | Blue chip (`pen-wash`, `pen`) after the quantity          | "usually 2"                                 |
| `qty_assumed`  | Neutral chip                                              | "usual quantity"                            |
| `rate_missing` | Rate shown as a red outlined pill, amount shown as a dash | "Rate?"                                     |
| `rate_old`     | Rate in a red outlined pill with a clock icon             | "old rate"                                  |
| `rate_check`   | Whole row filled with `marker`, caption in `marker-ink`   | "Check the price: ₹80 for 0.5 kg"           |

A price said in the order is tagged, not marked. Read per unit, the rate carries a small "said" chip in the `changed` tone after it: "1 kg × ₹80 said". Read for the quantity said, a "₹80 said" chip takes the place of "× rate" (the per-unit rate worked out from it may not multiply back exactly, so it is not shown): "0.5 kg ₹80 said". The `rate_check` caption sits under that line in `marker-ink`, weight 500, and spells out the price as it was read ("Check the price: ₹80 per kg"); the row is filled like an unclear one, and the mark does not block sharing. A said price that could not apply (said per packet on a line in kilos) keeps the red "Rate?" pill, with "Said: ₹1,000 per packet" in the same caption.

## Navigation

Top-level screens share a bottom tab bar with four tabs: Orders (`/`), Buyers (`/buyers`), Rates (`/rates`), More (`/more`). Each tab is an icon over a label, at least 56 px tall, the active one in `pen`. Screens inside the order flow (draft, bill) and onboarding have no tab bar: they have a back arrow and their own bottom action bar. A header title takes at most two lines, balanced so neither is a lone word, and is clipped after that; never a one-line ellipsis, which cuts Telugu names mid-letter. When a bar holds two actions whose labels would wrap side by side, they stack full width with the primary on top.

On wide screens the app is a 480 px column centred on `paper-deep` with a hairline border, like a sheet on a desk. Sheets and toasts centre on that column, not on the window. A short note sits beside the column on the screens a judge opens from a laptop, so a desktop screenshot explains itself: Home (what this is, the three-tap demo, which providers are running), the draft (how to read it, with the five line marks drawn as they appear on the rows) and the Bill (this is the exact image the buyer receives). In a Telugu or Hindi shop the Home note gives the three taps in English, each naming the label to tap as it appears on screen (a small tag in the shop's script), and shows where to switch the app to English: a judge who reads neither script can still follow the demo.

Sheet titles, like header titles, wrap to balanced lines, so a buyer's name is not split with one word left alone.

A banner's action sits under its text, lined up with it, never beside it: beside it, the text was squeezed into a column three or four lines tall. A notice about something that just happened (a spoken fix that was not understood, an order that failed) has a cross at its top right; the one in the draft's bottom bar also leaves by itself after 10 seconds.

## Screens

### Home `/`

Top to bottom:

1. Header: shop name (title weight 600, at most two balanced lines) on the left; a language button on the right: a white bordered pill (40 px inside a 48 px target) with a globe, the current language name and a chevron, so it reads as a picker even to someone who cannot read the name. It opens a sheet with three large options: తెలుగు, हिन्दी, English.
2. Demo banner, only when a key is missing: one quiet `pen-wash` strip with the demo sentence.
3. Hero: the 96 px mic, centred on its dot field, with "Say the order" beneath it in title size and "Tap and speak" as a caption. The dots stop above the label, so the words sit on clean paper.
4. Until the day's first order: the demo card "Say it like this", a spoken phrase in pen blue and, under a dashed gold rule, the bill line it becomes. The tap-hint finger shows on the mic for the same period.
5. Three equal tiles in a row (icon in a pen-wash circle above a short label, at least 88 px tall, white, hairline): "Voice note", "Paste a list", "Sample order".
6. Section label "Today's orders", then a ruled white list. Row: buyer name (or "No buyer yet"), a caption "9 items · ₹2,750", the status chip and the time on the right. Empty: a small empty state, "No orders yet today", with a "Try a sample order" action.
7. Demo shop only: one white row, "New here? See what this app does", with an info tile and an arrow, leading to About. In a Telugu or Hindi shop the same words follow in English in caption size. A retailer's own shop does not show it.
8. Tab bar.

States:

- **Listening.** The mic turns stamp red with a level ring and a timer, and the dots behind it turn red and ripple without a pause. The tiles and list give way to a white "heard so far" card: "Listening" with a blinking light, the live wave, then the interim words in item size (or, when the audio is sent for transcription, the line saying it is recording). The screen is never still while the mic is open. Below it a ghost "Cancel". Tapping the mic stops.
- **Working.** A full-height paper panel replaces the content: the heard words at the top (for a sample, its transcript), then the kolam drawing itself beside "Writing the bill", then three steps (Listening, Finding items, Pricing) ticking off. Minimum display time 900 ms so it never flashes.
- **Voice note.** The tile opens the system file picker (`accept="audio/*"` plus the extensions in spec 7.2). With no speech key the answer is the "Speech key not set" message in an inline banner under the tiles, with a "Type instead" action that opens the paste sheet; nothing else changes.
- **Network failure.** Making a bill or loading a list that fails offline shows "No internet" in an inline error banner with "Try again".
- **Paste a list.** A sheet with a large textarea (placeholder: a three-line example), "Paste" from clipboard when the browser allows, and a primary "Make bill".
- **Sample order.** A sheet listing the four samples: title, a kind chip (Voice note, Call, Typed list), the first line of the transcript in caption size, and a play button when audio exists. One tap runs it.
- **Mic unsupported or blocked.** A banner under the hero with the reason and a "Type instead" action that opens the paste sheet.

### Buyer strip and "Whose order?" sheet (on the draft)

There is no buyer screen: every new order opens on its draft, and the old `/orders/[id]/buyer` link redirects there. The buyer is optional; a bill shares without one.

The buyer strip is the first thing under the header, above the "Heard" line:

- Buyer heard in the order: a caption in `ink-mute` with a user-check icon, "Buyer name found in the order", and a quiet "Change" text button on the right.
- Buyer picked by hand: no strip; the header names them.
- No buyer, one to suggest (a name heard in the order, or a usual list that overlaps it): a caption "Whose order?" in `ink-soft`, weight 600; the suggested buyer's name as a white button with a `pen-ring` border and `pen` text, which puts the buyer on in one tap; and a quiet "Other" text button.
- No buyer and none to suggest: a quiet "Add buyer" text button with a plus.
- A "same as yesterday" order with no buyer cannot fill in its usual list, so the same controls sit in a `pen-wash` card with a `pen-ring` border and the sentence "Choose whose order this is to fill in the usual list" (the "Whose order?" caption is dropped, since the sentence already asks).

Quiet text buttons are `pen`, weight 600, with a 48 px target, a `pen-wash` hover and a `pen-ring` press state.

"Other", "Change" and the header title open the "Whose order?" sheet. "Suggested": one large `pen-wash` row (at least 76 px) with the buyer name, "Name heard in the order" or "matches 8 of 12 usual items", and a chevron. "Recent": ruled rows of other buyers with "12 usual items" as a caption and a tick on the current buyer. A "New buyer" row with a plus closes this sheet and opens the new-buyer sheet: compact mic to say the name, the name shown in a text field, "Add". When a buyer is set, a last "No buyer" row takes them off the bill. While a choice saves, its row shows a spinner and the others are disabled.

Choosing saves in place: the sheet closes, the lines are re-priced for the buyer, changed rows flash `pen-wash` once, and a toast says what happened ("Rates set for …", "Usual list filled in for …", "Buyer: …" or "Buyer removed from this bill").

### Draft bill `/orders/[id]`

Header: back; the buyer name with a `pen` pencil, or "New bill" in `ink` with no pencil when there is no buyer (the strip below carries the buyer controls); tapping the title opens the "Whose order?" sheet. The bill number sits on the right in stamp red, `num`, weight 600.

Under the header, the buyer strip (above), then one collapsible line: "Heard: …" with the transcript in caption size (one line, tap to expand), and a small "Basic matching" neutral chip when the rules provider was used.

The lines are a white ruled list. Row, at least 64 px:

- Left: item name in item size, weight 600. Beneath: "2 kg × ₹140" in caption size with any chips.
- Right: the amount, `num`, weight 600. No rupee sign per row; the total carries it.
- An unmatched line shows the heard words as its name and a "Choose item" link.

After the last line, a dashed "Add item" row.

Tapping a row opens the line sheet, titled "Change this line" (the item's name is in the Item card right under the title, so the title does not repeat it): item name (tap to choose another from a searchable list with a mic; the list sheet keeps its full height while it loads), quantity stepper with a unit picker, rate field with ₹ prefix. Switching between kg and g keeps the weight (8 kg becomes 8000 g); in any other unit than the rate's, the rate field empties and the rate list for that unit prices the line. When the rate was changed, a two-option switch appears: "Only this buyer" or "Everyone". On a line whose price was said in the order, the rate field's hint reads "Said in the order. Type a rate to replace it." When the two readings of that price differ (it was not said for exactly one of the line's unit), a two-option switch titled "Price said in the order" sits above the rate field: "₹80 for 0.5 kg" or "₹80 per kg". Switching empties the rate field until "Done", since the other reading's rate is worked out on the server. Typing a rate, changing the unit, or choosing another item for a matched line drops the said price and the switch with it. Actions: "Not available" (removes the line and lists it on the bill) and "Remove", stacked full width (side by side, Telugu "అందుబాటులో లేదు" broke over two lines), then primary "Done" in the sheet's action bar. In the item picker the compact mic sits on the centre line of the search field.

Bottom bar, white with a top hairline: a row with "Total" and the amount in total size; then the compact mic and a green "Share bill" button filling the rest. If a line still blocks sharing, the button stays tappable: it scrolls to the first problem line and shows a toast ("Add the missing rates first").

Voice fix: tapping the compact mic expands the bottom bar to show the live wave and the words being heard. On stop the fix is applied, changed rows flash `pen-wash` once, and a toast says how many lines changed.

Arrival: the first time a new draft opens, lines write themselves in one at a time (90 ms apart) and the total counts up while they do (at least 600 ms), starting from the first line's amount and keeping its paise from the first frame, so it never sits at ₹0 beside priced lines and never changes width at the end.

A sent order is read-only: the bottom bar shows one status action, "Mark packed", as the primary button (there is no separate "Mark confirmed" step: it was a tap that told the retailer nothing) and "View bill" under it.

### Bill `/orders/[id]/bill`

Header: back, "Bill", the bill number. The bill image sits on `paper-deep` like a slip on a counter, with a soft card shadow, scaled to the column width. Bottom bar: a large green "Share" with a share icon and a secondary "Download". After a successful share the order becomes Sent and the screen shows a small confirmation ("Sent" with a tick, the buyer name, and the bill number stamped at the right) with "Mark packed" and "New order". After a download, a toast offers "Mark as sent".

### Buyers `/buyers` and `/buyers/[id]`

List: name, caption "15 usual items · last order 2 days ago". Header action: "New buyer".

Buyer page: name as the title. Two actions at the top, stacked full width: primary "Repeat last order" and secondary "New order" with a mic icon (starts a voice order already assigned to this buyer). "Usual list": ruled rows of item, usual quantity and unit, with a blue chip when the buyer has a special rate. "Past bills": rows of bill number, date, total and status.

### Rates `/rates`

Header action: "New item", which opens a sheet: the compact mic to say the name, the name in a text field, the seven units ("Sold by"), the rate field, then "Add". A name the shop already has (in any language) is refused under the field as it is typed. The new item appears in the list at once, with any search or filter cleared so it is in view. When a search finds nothing, the empty state's first action is "Add “…” as a new item", which opens the same sheet with the name filled in.

A sticky search field. Filter chips: All, Needs rate, Old. A ruled list: item name, unit in caption size, the rate on the right (`num`); a missing rate is a red outlined "Rate?" pill and an old changing rate has the clock mark. Tapping a row opens a sheet: rate field ("₹ 150 / kg", the same suffix as the line sheet and onboarding review; "per kg" is only the caption under an item name), "Fixed" or "Changing" switch, "Save". A bottom bar holds the compact mic and "Say rate changes" with the example "pappu 150, oil 135". After speaking, a sheet lists what changed ("Toor dal ₹140 → ₹150"); a rate said at its current value is listed apart under "Same as before" and not counted as a change.

### More `/more`

A shop card (name, phone, language switch). Rows: "Numbers" (stats), "Set up my own shop" (starts onboarding), "Restore the demo shop". A status card: speech (Sarvam or browser), matching (Claude or basic), in plain words. A "How to send an order" card with three steps and icons: hold the voice note in WhatsApp, tap Share, choose Kirana Talk. Last, a single row, "About Kirana Talk".

### Numbers `/stats`

Three metric cards: orders processed, median seconds from input to draft, share of lines right first time. Then a per-day list with a thin bar for each day's orders. Before any order is sent, the page says so plainly instead of showing zeros as results.

### Onboarding `/onboarding`

Five steps with step dots at the top and "Skip" always available:

1. Language: three large buttons.
2. Shop name: the hero mic, the heard name in title size, "Say it again" and "Type instead".
3. Items and rates: the question "What do you sell most? Say each item with its rate.", a card with the sample phrase, the hero mic. Parsed items appear as a list as soon as they are heard; he can speak more than once.
4. Review: ruled list of item, unit and rate; missing rates marked; tap to fix; "Done" always enabled.
5. How to send an order: the three-step card, then "Start".

### About `/about`

A document, not a work screen: what the app does, who asked for it, one order worked into a bill, how it is built and what its limits are. It is for someone meeting the app for the first time (a judge, or an AI agent handed the live link) and is in English whatever the shop's language is; a Telugu or Hindi shop is told so in one line under the title.

- **Sheet.** One paper sheet up to 860 px wide, centred on `paper-deep` on wide screens, full width on a phone. The usual header: back arrow to Home, the title, and "Open the app" from 640 px up.
- **Lead.** A caption line, the tagline in total size, three short paragraphs (the last in ink, weight 500), four fact chips, then "Open the app" (primary) and "Read the source" (secondary), stacked on a phone.
- **Sections.** Each title is in title size behind an 8 px gold diamond. Running text keeps to 68 characters a line. Asides sit behind a 2 px gold rule in caption size.
- **The worked order.** Two cards: what the buyer sent (their words in their own script, then in English under a dashed rule) and the bill the engine drafts, a real table that closes on a double gold rule. A line the buyer named carries their words under it in pen blue; every other line came from the usual list. On wide screens the order stays in view beside the bill while the bill scrolls. Under them, three figures: cards side by side from 640 px up, rows of label and value on a phone.
- **One order, three languages.** A card of ruled rows, one per wording, each with a caption (the language and script) over the words in their own script. The card closes on a double gold rule with the bill every wording becomes and its total, shown once.
- **Running on this server now.** A card of three plain lines: speech, matching, and where this page's own bills come from. It changes with the keys the server has.
- **Lists of steps and claims.** White cards with ruled rows. A step has a pen-blue number disc; a file is shown as a small code tag linked to the source.
- **Readable without scripts.** The whole page is server-rendered HTML: headings, lists and one table. The bill is computed on the server, not drawn in the browser.

No screen shows a route-level loading skeleton. Every page is sent whole, so a reader that does not run JavaScript (a crawler, a link preview, an AI agent) gets the screen and not a placeholder. Pages read a local SQLite file and answer at once; waiting states belong to actions (Listening, Working), not to navigation.

A tap still answers at once on a slow connection. A tapped tab takes the page-tab mark (the pen bar on its top edge) while its screen is on the way, and a tapped row takes a pen bar down its left edge (`LinkPending`, `src/components/ui/link-pending.tsx`). The bar fades in after 100 ms, so a fast navigation shows nothing, and nothing changes size.

## Copy

Short, plain, verb first. Sentence case. No exclamation marks, no "please", no "successfully". An error says what happened and what to do next.
