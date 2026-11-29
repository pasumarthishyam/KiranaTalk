/**
 * What Kirana Talk is, who it is for and how it is built, written once.
 *
 * This is the single source for the About page (`/about`), its Markdown twin (`/llms-full.txt`),
 * the index for programs (`/llms.txt`), the JSON at `/api/about` and the page metadata. A person,
 * a search engine and an AI agent all read the same words: nothing here is hidden from one reader
 * and shown to another.
 *
 * Text may use three inline marks, which every renderer understands: `code`, **bold** and
 * [label](url). A `code` span that is a path in the repository becomes a link to that file.
 * `{catalogueCount}`, `{buyerCount}`, `{sampleCount}`, `{correctTotal}` and `{expectedTotal}` are
 * filled from the seed data and the engine's own results, so the figures cannot drift from the app.
 *
 * It is English only, on purpose: it is a document for someone judging or studying the project,
 * not a screen of the retailer's app. The app's own copy lives in `src/i18n`.
 */

export const REPO_URL = "https://github.com/pasumarthishyam/KiranaTalk";

/**
 * The one outside figure the story quotes. Checked on 29 Nov 2026: the article (Invest India, 1 April
 * 2021) reads "consists of ~13 million Kirana and neighborhood stores".
 */
export const INVEST_INDIA_URL =
  "https://www.investindia.gov.in/team-india-blogs/modernization-kirana-stores-india";

export type Block =
  | { kind: "p"; text: string }
  | { kind: "list"; items: string[]; ordered?: boolean }
  /** A quiet aside: a caveat, or where a figure comes from. */
  | { kind: "note"; text: string }
  /** The stages of the pipeline, each with the files that implement it. */
  | { kind: "steps"; items: { title: string; text: string; code: string[] }[] }
  /** Statements a reader can verify: where each lives in the code and how to check it. */
  | { kind: "claims"; items: { claim: string; where: string[]; check: string }[] }
  /** One sample order in full: what was said and the bill the engine computes for it. */
  | { kind: "example"; sampleId: string }
  /** Every sample order in brief. */
  | { kind: "samples" }
  /** One short order written in each language and script, and the bill each becomes. */
  | { kind: "languages" }
  /** Which speech and matching providers this server is running right now. */
  | { kind: "running" };

export interface Section {
  id: string;
  title: string;
  blocks: Block[];
}

export interface Story {
  name: string;
  tagline: string;
  /** One line above the tagline. */
  kicker: string;
  /** Two sentences: the page description for search engines, link previews and `llms.txt`. */
  summary: string;
  lead: string[];
  /** Short facts shown as tags under the lead. */
  facts: string[];
  sections: Section[];
}

/**
 * The fixed words of the About page and its Markdown twin, kept with the rest of the copy so the
 * components hold none.
 */
export const LABELS = {
  openApp: "Open the app",
  readSource: "Read the source",
  contents: "On this page",
  sent: "What the buyer sent",
  said: "What was said",
  english: "In English",
  bill: "The bill Kirana Talk drafts",
  lines: "lines",
  item: "Item",
  quantity: "Quantity",
  rate: "Rate",
  amount: "Amount",
  total: "Total",
  origin: "Where the line came from",
  rateNotSet: "not set",
  saidTag: "Said",
  fromUsual: "the buyer's usual list",
  leftOut: "Left out as asked",
  hard: "What is hard in it",
  does: "What the engine does",
  inCode: "In the code",
  check: "How to check",
  figureAlt:
    "Three screens of Kirana Talk in Telugu. Home: a large microphone button labelled Say the order, with tiles for a voice note, a pasted list and a sample order. Draft bill: priced lines for one buyer, with marks on a missing rate, an old rate and an unclear line, a total, and a green Share bill button. Bill image: the shop's name, a bill number, 14 priced lines and a total of ₹7,391.50.",
  figureCaption: "Home, a draft bill and the bill image the buyer receives, with the app set to Telugu.",
  builtFor: "Built for Round 2 of India Runs on Voice (Scaler × Wispr Flow), theme: Small business.",
  source: "Source code",
  readme: "README",
  architecture: "Architecture",
  llms: "llms.txt",
  running: "Running on this server now",
  writtenAs: "Written as",
  order: "Order",
  becomes: "The bill each one becomes",
} as const;

/**
 * One short order written six ways, for the About page. The engine reads each when the server
 * starts; `tests/content/story.test.ts` requires all six to come to the same bill.
 */
export const SAME_ORDER: { label: string; lang: "te" | "hi" | "en"; text: string }[] = [
  { label: "Telugu", lang: "te", text: "బియ్యం రెండు బస్తాలు, నూనె 10 ప్యాకెట్లు, కంది పప్పు ఒకటిన్నర కిలో, పంచదార ఐదు కిలోలు" },
  {
    label: "Telugu in English letters",
    lang: "te",
    text: "biyyam rendu bastalu, nune 10 packetlu, kandi pappu okatinnara kilo, panchadara aidu kilolu",
  },
  { label: "Hindi", lang: "hi", text: "चावल दो बोरी, तेल 10 पैकेट, तूर दाल डेढ़ किलो, चीनी पाँच किलो" },
  {
    label: "Hindi in English letters",
    lang: "hi",
    text: "chawal do bori, tel 10 packet, arhar dal dedh kilo, cheeni paanch kilo",
  },
  {
    label: "English",
    lang: "en",
    text: "rice 2 bags, oil 10 packets, toor dal one and a half kilo, sugar 5 kg",
  },
  {
    label: "Mixed, the way people speak",
    lang: "te",
    text: "rice రెండు బస్తాలు, oil 10 packets, కంది పప్పు one and a half kilo, sugar ఐదు కిలోలు",
  },
];

/** The sample shown in full on the About page. */
export const FEATURED_SAMPLE = "tiffin-centre-same-as-yesterday";

/**
 * Notes on each sample order in `seed/samples/samples.json`: an English reading of what was said,
 * what makes the order hard, and what the engine does about it.
 */
export const SAMPLE_NOTES: Record<string, { english: string | null; hard: string; does: string }> = {
  "curry-point-voice-note": {
    english:
      "Namaste anna, how are you? I am speaking from Lakshmi Curry Point. Please note today's order. Rice 2 bags. Oil 10 packets. Toor dal 5 kilos. Chana dal 2 kilos. Dried peas 5 kilos. Tamarind one kilo. Dried red chilli half a kilo. Chilli powder two kilos. Turmeric half a kilo. Mustard seeds a quarter kilo. Fenugreek a quarter kilo. Meal maker one and a half kilos. Ginger garlic paste 2 kilos. Sugar 5 kilo. That is all, anna, please send it a little quickly.",
    hard: "Telugu and English in one sentence. Quantities said as words: ara (half), paavu (quarter), okatinnara (one and a half). Greetings before and after the order.",
    does: "Matches every item to the catalogue and prices rice and oil at this buyer's own rates, not the shop's.",
  },
  "tiffin-centre-same-as-yesterday": {
    english:
      "Hello anna, from Venkateswara Tiffin Centre. Send the same as yesterday's order. Only make the idli rava 30 kilos. No groundnuts, we still have some. Add 5 kilos of poha extra. That is all, thank you anna.",
    hard: 'The buyer names three changes to "yesterday\'s order". The rest of the order is never spoken.',
    does: "Starts from the buyer's usual list, which the app learns from the bills sent to that buyer (the demo shop's lists are seeded), sets idli rava to 30 kg, takes groundnuts off and adds 5 kg of poha.",
  },
  "caterer-call": {
    english:
      "Hello, tell me sir. Namaskaram, this is Shubham Caterers. There is a wedding tomorrow, meals for three hundred people. Very good sir, tell me what you need. Basmati rice 25 kilos. Yes, noted. Oil 15 packets. Ghee 2 kilos. Cashew one kilo, raisins half a kilo. Bay leaf a quarter kilo. Onions 20 kilos. Sir, will twenty be enough for that many people? True, make the onions 30 kilos. All right, 30. Biryani essence two. Anything else? That is all, send it before evening. All right sir, I will send it.",
    hard: "A recorded phone call with both people talking. Small talk about a wedding. Onions are said as 20 kilos, then corrected to 30.",
    does: "Leaves the talk out and keeps the corrected quantity.",
  },
  "curry-point-typed-list": {
    english: null,
    hard: 'Telugu typed in English letters with loose spelling ("Chinthapandu", "Milmaker"). Fractions written as 1 1/2. "Oil" with no quantity. Almost no units.',
    does: "Takes the units and the missing quantity from the buyer's usual list, and marks the assumed quantity for the shopkeeper to check.",
  },
};

export const STORY: Story = {
  name: "Kirana Talk",
  tagline: "Say the order. Send the bill.",
  kicker: "Voice billing for kirana shops",
  summary:
    "Kirana Talk turns the orders a kirana shop receives (WhatsApp voice notes, recorded calls, spoken or typed lists in Telugu, Hindi and English) into priced, totalled bills ready to send on WhatsApp. It is not dictation: it matches each item to the shop's catalogue, fills in every buyer's usual quantities and rates, and does the arithmetic in code.",
  lead: [
    "A kirana shop that supplies curry points, tiffin centres and caterers takes its orders by voice: WhatsApp voice notes and phone calls, in Telugu mixed with English. For each regular buyer someone then writes the list on paper, looks up every rate, multiplies every line, adds the column and sends a photo of the slip.",
    "Kirana Talk does that part. The shopkeeper shares the voice note or says the order, checks the list the app drafts, and sends the bill image on WhatsApp.",
    "It is not a dictation tool. Turning speech into text is the first of eight steps. The product is the bill.",
  ],
  facts: ["Telugu, Hindi and English", "Runs with no API keys", "One Docker container", "Open source, MIT"],
  sections: [
    {
      id: "problem",
      title: "The work it removes",
      blocks: [
        {
          kind: "p",
          text: "Small food businesses do not type their orders. A curry point sends a WhatsApp voice note; a caterer phones the evening before a function. The order arrives as speech, in Telugu with English words mixed in, wrapped in greetings and small talk. Then, for every order, by hand:",
        },
        {
          kind: "list",
          ordered: true,
          items: [
            "Listen to the recording and write down each item and quantity.",
            'Recall what this buyer usually takes when they say "the usual" or leave a quantity out.',
            "Write the price beside each item: the MRP on packed goods, the shop's own rate on loose ones. Some buyers have their own rate.",
            "Work out every line on a calculator and add the column.",
            "Go over it a second time, because a slip in one line makes the total wrong.",
            "Photograph the slip and send it on WhatsApp.",
          ],
        },
        {
          kind: "p",
          text: "Shops do this for their regular buyers, not for walk-in customers, and regular buyers are the ones with long lists. The shops the author visited are run by two or three people at most, who do this between customers, for every such buyer, every time one orders. The retailer this was built with, in Visakhapatnam, gets 10 to 15 such orders a day. The writing is done by him, his wife or his mother.",
        },
      ],
    },
    {
      id: "example",
      title: "One order, start to finish",
      blocks: [
        {
          kind: "p",
          text: "This is one of the {sampleCount} sample orders that ship with the app: a tiffin centre's voice note, kept as a transcript. The buyer names three changes and never lists the order.",
        },
        { kind: "example", sampleId: FEATURED_SAMPLE },
        {
          kind: "p",
          text: "A transcript of this voice note names three items and no prices. A bill needs every line, every rate and a total. The distance between the two is what Kirana Talk covers.",
        },
        {
          kind: "note",
          text: "The bill above is not typed into this page. The server computes it with the same engine the app uses, the built-in rules matcher and no API keys. The same result is available as JSON at [/api/about](/api/about).",
        },
      ],
    },
    {
      id: "samples",
      title: "The other sample orders",
      blocks: [
        {
          kind: "p",
          text: "Each sample is modelled on a real order and stresses a different part of the engine. The line counts and totals below are computed the same way.",
        },
        { kind: "samples" },
        {
          kind: "note",
          text: "Read these honestly: the {sampleCount} samples are the ones the rules matcher was developed against, and each is run here with its buyer already chosen. Getting {correctTotal} of {expectedTotal} lines right shows that every step works on these orders. It does not measure accuracy on speech the app has not seen. The sample voice notes and the call are stored transcripts: the repository holds no recordings.",
        },
      ],
    },
    {
      id: "languages",
      title: "One order, three languages",
      blocks: [
        {
          kind: "p",
          text: "The {sampleCount} samples are Telugu, or Telugu typed in English letters. To show Hindi and English as well, here is one short order written six ways. The engine reads each one when the server starts, with no buyer chosen, so the shop's own rates apply.",
        },
        { kind: "languages" },
        {
          kind: "note",
          text: "These six lines were written for this page. They are text, not recordings, and there is no Hindi sample order yet.",
        },
      ],
    },
    {
      id: "pipeline",
      title: "Why a transcript is not enough",
      blocks: [
        {
          kind: "p",
          text: "Speech-to-text alone would hand the shopkeeper a paragraph, and every job in the list above would still be his. Each step below takes one of those jobs away.",
        },
        {
          kind: "steps",
          items: [
            {
              title: "Hear",
              text: "Transcribes Telugu, Hindi and English mixed in one sentence. The buyer's usual item names are sent along as key terms, so the recogniser listens for them. A recording longer than 28 seconds is cut at a silence and the pieces are transcribed side by side.",
              code: ["src/speech/sarvam.ts", "src/speech/audio.ts"],
            },
            {
              title: "Understand",
              text: 'Finds the order inside the talk: greetings, the shopkeeper\'s half of a call and a quantity corrected mid-sentence are handled. Each item is matched to the shop\'s own catalogue across spellings and scripts ("milmaker", "మీల్ మేకర్"). Quantity words are read: ara (half), paavu (quarter), okatinnara (one and a half), 1 1/2.',
              code: [
                "src/understanding/claude.ts",
                "src/engine/rules-provider.ts",
                "src/engine/match.ts",
                "src/engine/parse-quantity.ts",
              ],
            },
            {
              title: "Reconcile",
              text: 'Fills in what was not said from this buyer\'s usual list. "Rice 2" becomes 2 bags. "Oil" alone becomes the usual 10 packets, marked as assumed. "Same as yesterday" becomes the whole list with the spoken changes applied.',
              code: ["src/engine/reconcile.ts"],
            },
            {
              title: "Price",
              text: "Uses a price said in the order if there is one, else this buyer's last rate, else the shop rate, else leaves the rate blank and marked. A rate that changes often and is more than three days old is flagged, not reused silently.",
              code: ["src/engine/pricing.ts", "src/engine/said-price.ts"],
            },
            {
              title: "Total",
              text: "Multiplies each line and adds the bill in integer paise, in code.",
              code: ["src/engine/totals.ts", "src/lib/money.ts"],
            },
            {
              title: "Review",
              text: 'Shows the draft before anything is sent. A line the engine is unsure of is highlighted with the words that were heard. A fix can be spoken: "rice okati" (rice, one), "pappu rate 150".',
              code: ["src/engine/line.ts", "src/engine/fix.ts"],
            },
            {
              title: "Bill",
              text: "Draws the bill as an image in the language the order was spoken in and hands it to the phone's share sheet, so it goes out on WhatsApp like any photo.",
              code: ["src/bill/layout.ts", "src/bill/draw-bill.ts", "src/bill/share.ts"],
            },
            {
              title: "Learn",
              text: "A sent bill updates the buyer's usual list and last rates. The next order from that buyer needs fewer words.",
              code: ["src/engine/learn.ts"],
            },
          ],
        },
      ],
    },
    {
      id: "people",
      title: "Who asked for this",
      blocks: [
        {
          kind: "p",
          text: "Before building, the author went to kirana shops and asked the people who run them how they bill today and whether they would use this. He spoke with three to four shopkeepers. All of them said they would.",
        },
        {
          kind: "list",
          items: [
            "They write bills by hand, and only for regular buyers, whose lists are long. That is where the time goes.",
            "One shopkeeper said he would use it just to add up an order quickly, on the days he gives no bill as well as the days he does.",
            "The same shopkeeper gets orders as WhatsApp voice notes. He said he would share each voice note into the app and send the list it makes straight back on WhatsApp.",
          ],
        },
        {
          kind: "note",
          text: "This is a handful of conversations, not a survey. They shaped the design: the app is built around the voice note and the phone's share sheet, and typing is never required.",
        },
      ],
    },
    {
      id: "scale",
      title: "How many shops, said carefully",
      blocks: [
        {
          kind: "p",
          text: `India has about 13 million kirana and neighbourhood stores, by the count of [Invest India](${INVEST_INDIA_URL}), the government's investment agency. That is how many shops there are. It is not how many need this, and it is not a forecast.`,
        },
        {
          kind: "p",
          text: "Kirana Talk is for one kind of shop among them: the shop that bills regular business buyers. A tiffin centre, a curry point, a small restaurant or a caterer orders again and again and wants the list written down with its prices. Every shopkeeper the author spoke with has such buyers. How common that is across the country has not been counted. We found no published figure and have not made one up.",
        },
        {
          kind: "p",
          text: "The same job exists one level up. A distributor who supplies shops takes their orders and writes their bills in much the same way, at a larger volume. Nothing in the app is specific to a retailer, so a distributor could use it as it stands. It has not been tried with one.",
        },
        {
          kind: "p",
          text: "The hard part is not the size of the country. It is reaching shops one at a time and earning a place in a routine that already works with pen and paper. The plan is small on purpose: one shop in Visakhapatnam, then the shops around it in the same market, then a distributor.",
        },
        {
          kind: "note",
          text: "The 13 million figure is from an Invest India article of April 2021, which gives it without a year or a named study behind it. Read it as a round number.",
        },
      ],
    },
    {
      id: "build",
      title: "How it is built",
      blocks: [
        {
          kind: "list",
          items: [
            "**One container, no keys.** A Next.js app with a SQLite file. `docker compose up` on a fresh clone with no `.env` file serves a working demo shop: {buyerCount} buyers, {catalogueCount} catalogue items and {sampleCount} sample orders.",
            '**Two providers, each with a fallback.** Speech: Sarvam Saaras v4 in code-mix mode, else the browser\'s speech recognition, else stored transcripts for the samples. Understanding: Claude with a schema-validated structured output, else a deterministic rules matcher. If a model call fails, times out or is refused, the request falls back to the rules and the draft is labelled "Basic matching".',
            "**A model never does the arithmetic.** The understanding step returns items, quantities and units. Saved rates are not in the prompt. Rates, amounts and totals are worked out in code, in integer paise.",
            "**A model cannot invent a catalogue item.** An item id that is not in the catalogue is dropped, and the line is shown as unclear with the words that were heard, for the shopkeeper to fix or keep as said.",
            "**A pure engine.** `src/engine` imports no UI, database, filesystem or network code, and a lint rule keeps it that way. The whole engine is tested with no keys and no network.",
            "**Three languages, checked by the compiler.** Every piece of copy has a typed key, so a missing Telugu or Hindi translation fails the type check. The bill is written in the language the order was spoken in.",
            "**The bill is drawn, not screenshotted.** A layout function turns a bill into draw commands 1080 px wide; a canvas executes them with bundled Telugu and Devanagari fonts, so the image is the same on every phone.",
            "**Tested.** More than 900 unit and integration tests, a Playwright run of the no-key flow on a phone-sized screen, and a CI job that starts the container with no keys.",
          ],
        },
      ],
    },
    {
      id: "verify",
      title: "Check it yourself",
      blocks: [
        {
          kind: "p",
          text: `Each statement below points at the code that makes it true and a way to check it. The repository is public: [github.com/pasumarthishyam/KiranaTalk](${REPO_URL}).`,
        },
        {
          kind: "claims",
          items: [
            {
              claim: "The bills on this page are computed by the engine, not typed in.",
              where: ["src/server/showcase.ts", "seed/samples/samples.json"],
              check:
                "`npm run eval` prints the same line counts, and `tests/content/story.test.ts` fails if this page and the engine disagree.",
            },
            {
              claim: "A language model never works out a rate, an amount or a total.",
              where: [
                "src/understanding/prompts.ts",
                "src/engine/pricing.ts",
                "src/engine/totals.ts",
                "src/lib/money.ts",
              ],
              check:
                'The prompt carries no saved rates: `tests/understanding/claude.test.ts`, the case "keeps prices out of the prompt and the catalogue rendering stable". A price the speaker says is copied as said, never computed. Pricing is covered by `tests/engine/pricing.test.ts`.',
            },
            {
              claim: "A model cannot put a catalogue item on the bill that it made up.",
              where: ["src/understanding/schemas.ts"],
              check:
                '`tests/understanding/claude.test.ts`, the case "extractOrder nulls an invented item id and zeroes its confidence". The line becomes unclear, showing the words heard, for the shopkeeper to fix or keep as said.',
            },
            {
              claim: "It never picks between two equally likely items.",
              where: ["src/engine/match.ts"],
              check:
                'Two items scoring within 0.02 of each other match nothing, and the line is shown as unclear. `tests/engine/match.test.ts` checks it with a word several items share ("dal").',
            },
            {
              claim: "The app works with no API keys.",
              where: ["src/lib/env.ts", "src/engine/rules-provider.ts", "src/speech/fixture.ts"],
              check:
                "Run `docker compose up` with no `.env` file. CI does this on every push (`.github/workflows/ci.yml`), and `e2e/smoke.spec.ts` runs the whole flow with both keys blank.",
            },
            {
              claim: "A failed model call does not fail the order.",
              where: ["src/understanding/index.ts"],
              check:
                "`tests/understanding/claude.test.ts` covers a timeout, a refusal and API errors, each falling back to the rules matcher.",
            },
            {
              claim: '"Same as yesterday" produces a full bill.',
              where: ["src/engine/reconcile.ts"],
              check: "`tests/engine/reconcile.test.ts` and `tests/engine/samples.test.ts`.",
            },
            {
              claim: "The engine has no UI, database or network code in it.",
              where: ["eslint.config.mjs"],
              check:
                "`npm run lint` fails when a file in `src/engine` imports UI, database, filesystem or network code, by alias or by relative path, or calls `fetch`.",
            },
            {
              claim: "A missing translation cannot ship.",
              where: ["src/i18n/index.ts"],
              check: "`npm run typecheck` fails when a Telugu or Hindi key is absent.",
            },
            {
              claim: "The bill image is laid out by tested code.",
              where: ["src/bill/layout.ts"],
              check: "`tests/bill/layout.test.ts` checks the layout with no canvas.",
            },
          ],
        },
      ],
    },
    {
      id: "try",
      title: "Try it",
      blocks: [
        { kind: "p", text: "No microphone is needed to see it work." },
        { kind: "running" },
        {
          kind: "list",
          ordered: true,
          items: [
            "Open [the app](/). It starts as a demo shop, with no sign-in.",
            "Tap **Sample order** (నమూనా ఆర్డర్) and pick one.",
            "Check the draft. A buyer named in the recording is already filled in, and lines that differ from that buyer's usual order are marked.",
            "Tap **Share bill** to get the bill image.",
          ],
        },
        {
          kind: "p",
          text: "Or tap **Paste a list** and type `rice 2, oil 1, toor dal 5`. The language button at the top switches every screen between తెలుగు, हिन्दी and English.",
        },
        {
          kind: "p",
          text: "To run it yourself, clone the repository, run `docker compose up` and open `http://localhost:3000`. No keys are needed.",
        },
        {
          kind: "note",
          text: "For programs, the same content is plain text: a summary at [/llms.txt](/llms.txt), this page as Markdown at [/llms-full.txt](/llms-full.txt), and the worked examples as JSON at [/api/about](/api/about).",
        },
      ],
    },
    {
      id: "next",
      title: "What comes next",
      blocks: [
        {
          kind: "p",
          text: "**A WhatsApp number.** The shopkeeper forwards the buyer's voice note to it and gets the bill back in the same chat. Nothing to install and nothing to open: the tool sits inside the workflow he already has.",
        },
        {
          kind: "p",
          text: "The code is shaped for it. The engine has no screen or database in it, and the bill layout takes its text measurements from outside (`src/bill/layout.ts`), so the same bill can be drawn on a server.",
        },
        { kind: "p", text: "After that:" },
        {
          kind: "list",
          items: [
            "Telling the two speakers apart in a long call recording.",
            "A morning prompt to say the day's changed rates.",
            "A packing tick-list for the shop floor.",
            "A view for a distributor's clerk, who does the same job at a larger volume.",
            "A credit ledger with reminders for dues.",
          ],
        },
        { kind: "note", text: "Nothing in this section is built yet." },
      ],
    },
    {
      id: "limits",
      title: "Limits, stated plainly",
      blocks: [
        {
          kind: "list",
          items: [
            "Accuracy on unseen speech has not been measured. The {sampleCount} samples are the development set, all of them Telugu or Telugu typed in English letters, and they are transcripts, not recordings.",
            "Accuracy and timing with live Sarvam and Claude keys have not been measured on fresh recordings. Both providers are covered by tests against mocked responses.",
            'The no-key rules matcher knows only catalogue names and their aliases. A word shared by several items ("dal", "mirchi") is marked unclear, not guessed.',
            "Not in this round: live call listening, a credit ledger, payments, stock and GST invoices.",
            "The demo shop, its buyers and the sample orders are fictional, modelled on real ones. No real buyer's voice, name or number is in the repository.",
            "The shopkeeper conversations are few and informal.",
          ],
        },
      ],
    },
  ],
};

/** The figures a `{name}` placeholder in the story can take. */
export interface StoryFacts {
  catalogueCount: number;
  buyerCount: number;
  sampleCount: number;
  correctTotal: number;
  expectedTotal: number;
}

/** Fills `{name}` placeholders from `facts`. An unknown name is left as written. */
export function fillFacts(text: string, facts: StoryFacts): string {
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in facts ? String(facts[name as keyof StoryFacts]) : match,
  );
}

/** One piece of a text after its inline marks are read. */
export type Inline =
  | { kind: "text"; text: string }
  | { kind: "bold"; text: string }
  | { kind: "code"; text: string }
  | { kind: "link"; text: string; href: string };

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;

/** Splits a text into plain runs, **bold**, `code` and [label](url). */
export function parseInline(text: string): Inline[] {
  const parts: Inline[] = [];
  for (const piece of text.split(INLINE)) {
    if (!piece) continue;
    if (piece.startsWith("**") && piece.endsWith("**") && piece.length > 4) {
      parts.push({ kind: "bold", text: piece.slice(2, -2) });
    } else if (piece.startsWith("`") && piece.endsWith("`") && piece.length > 2) {
      parts.push({ kind: "code", text: piece.slice(1, -1) });
    } else {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(piece);
      if (link?.[1] && link[2]) parts.push({ kind: "link", text: link[1], href: link[2] });
      else parts.push({ kind: "text", text: piece });
    }
  }
  return parts;
}

const REPO_PATH =
  /^(src|tests|e2e|docs|seed|scripts|drizzle|public|\.github)\/[\w./[\]-]+$|^(eslint\.config\.mjs|Dockerfile|docker-compose\.yml|README\.md|package\.json|next\.config\.mjs)$/;

/**
 * The GitHub address of a `code` span when it names a file or folder in the repository, else null
 * (a command such as `npm run eval` is not a path).
 */
export function repoLink(code: string): string | null {
  if (!REPO_PATH.test(code)) return null;
  const last = code.split("/").pop() ?? "";
  const isFile = last.includes(".") || last === "Dockerfile";
  return `${REPO_URL}/${isFile ? "blob" : "tree"}/main/${code}`;
}
