# Seed data

Plain JSON, loaded and checked by `src/db/seed-data.ts` when the app starts on an empty database. A bad file stops the start with a clear error; nothing is half-seeded.

| File                   | What it is                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shop.json`            | The demo shop: name, phone, language (`te`). The name and number are made up.                                                                                                                                                                                                                                                                                                                       |
| `catalogue.json`       | 120 starter items: Telugu, Hindi and English names, spellings buyers use (`aliases`), default unit, rate in rupees per that unit, and whether the rate changes often (`changing`) or is printed on the packet (`fixed`). Item ids follow file order, so keep rice first and add new items at the end. A `rateAgeDays` (demo only) back-dates that rate, so groundnut oil shows the "old rate" mark. |
| `buyers.json`          | Three made-up buyers (curry point, tiffin centre, caterer) and their usual lists. A `rateRupees` on a line is that buyer's special rate.                                                                                                                                                                                                                                                            |
| `samples/samples.json` | Four sample orders (two Telugu voice notes, one call, one typed list) with the transcript and the lines a correct bill should have.                                                                                                                                                                                                                                                                 |

## Please proofread

- All Telugu and Hindi names, aliases, buyer names and transcripts are drafts. Check them with the retailer, especially the spice and non-food names.
- Rates are rough late-2026 wholesale guesses. Three are left blank (`null`) on purpose: Marathi moggu, nutmeg, kewra water.
- The three unknown words from the real lists are not in the data. Add them once the retailer explains them.

## Adding sample audio later

1. Record the order in your own voice and put the file in `seed/samples/` (for example `curry-point-voice-note.m4a`).
2. In `samples/samples.json`, set that sample's `audioFile` to the file name.
3. Keep `transcript` and `expected` matching what you actually said.

## Privacy rule (the repo is public)

- No real buyers' names, phone numbers, voice notes or chat screenshots in this folder.
- Sample audio is re-recorded by the owner, modelled on real orders.
- Real recordings stay in the git-ignored `private-samples/` folder, for local testing only.
