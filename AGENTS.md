# Kirana Talk: a map for agents

Kirana Talk turns the orders a kirana shop receives (WhatsApp voice notes, recorded calls, spoken or typed lists in Telugu, Hindi and English) into priced, totalled bills ready to send on WhatsApp. It goes beyond dictation: it matches each item to the shop's catalogue, fills in every buyer's usual quantities and rates, and does the arithmetic in code.

This section is a map of the repository for an agent reading or changing it.

## Read first

- [`README.md`](README.md): what it does, one order worked into a bill, what works without keys and measured results.
- [`src/content/story.ts`](src/content/story.ts): the same story as data. The running app serves it at `/about`, `/llms.txt`, `/llms-full.txt` and `/api/about`.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): the pipeline, the layers and the decisions behind them.
- [`docs/KIRANA_TALK_SPEC.md`](docs/KIRANA_TALK_SPEC.md): scope, data model, engine rules, acceptance checks. [`docs/DESIGN.md`](docs/DESIGN.md): the design system and every screen.

## Where the work is

| Path                | What is there                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `src/engine`        | The order engine, pure TypeScript: matching, quantity words, the buyer's usual list, pricing, totals, spoken fixes |
| `src/understanding` | The Claude provider (structured output checked by zod) and its fallback to the rules matcher                       |
| `src/speech`        | Sarvam speech-to-text, splitting long recordings, stored transcripts for the samples                               |
| `src/server`        | Services that join the engine and the database; `showcase.ts` computes the worked bills shown on `/about`          |
| `src/bill`          | Bill layout as draw commands, and the canvas that executes them                                                    |
| `src/app`           | Screens and API routes (Next.js App Router)                                                                        |
| `seed`              | The demo shop: 120 catalogue items, three buyers with usual lists, four sample orders with their expected bills    |
| `tests`, `e2e`      | Vitest suites for every layer; Playwright runs of the no-key flow and of every screen read with no JavaScript      |

One order's path through the code: `src/server/orders.ts` calls a speech provider, then an understanding provider (`extractOrder`), then `buildDraft` in `src/engine/reconcile.ts`, which reconciles with the usual list and prices each line; `computeTotals` in `src/engine/totals.ts` adds the bill.

## Run and verify

```bash
docker compose up                                   # the app on http://localhost:3000, no keys, no .env
npm run lint && npm run typecheck && npm test       # needs no keys and no network
npm run eval                                        # line-by-line accuracy on the sample orders
npm run test:e2e                                    # builds, then runs the no-key flow in a browser
npm run check:live -- https://a-deployed-copy       # reads a deployment as a no-JavaScript client
```

To try an order without a browser, post one to the running copy and read the priced lines in the answer:

```bash
curl -s -X POST http://localhost:3000/api/orders -H 'content-type: application/json' \
  -d '{"text":"rice 2 bags, oil 10 packets, toor dal one and a half kilo, sugar 5 kg"}'   # four lines, totalPaise 485500
```

Samples, typed lists and the mic work on a copy started without keys. Voice notes and Claude matching are switched on in the live app: https://kiranatalk-production.up.railway.app. `GET /api/status` on any copy says which providers are on, and gives the live link on a copy with no speech key.

## Conventions

- Money is integer paise and quantity is integer thousandths. Only `src/lib/money.ts` formats or multiplies them. Totals are computed on the server.
- `src/engine` imports no UI, database, filesystem or network code (a lint rule enforces it). Providers are passed in.
- A language model returns items, quantities and units. It never computes a rate, an amount or a total.
- UI copy lives in `src/i18n/{te,hi,en}.json` with typed keys; the About page's English text lives in `src/content`. Components hold no copy.
- `src/lib/env.ts` is the only reader of `process.env`, and every variable is optional.
- API errors are typed JSON (`code: "KEY_NOT_SET"` and so on), never a 500 with a stack trace.
- No route-level `loading.tsx`: every page is sent whole, so it reads correctly with JavaScript off.
- TypeScript strict, no `any`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
