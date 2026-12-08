# The travelling fair merchant: model and mock

Prototype for the thread "Investigate the travelling fair merchant" (7 December 2026); the report is `docs/future/fair-merchant/`.
Not game code.

- `extract.js SEED OUT.json`: reads a populous small island from the game (villages, farms, islands, landings, the game's walking hours
  by land and over a normal winter's ice) and computes boat and ferry hours from design 02's Proposed boat rows. `info3.json`,
  `info7.json` and `info11.json` are its output for seeds 3, 7 and 11 at main e9e3d20.
- `circuit.py DIR`: the circuit model; writes `results.md` (about 15 minutes on 4 cores).
- `gen_spec.py info7.json spec.json`, then `SEED=7 node mock.js shots spec.json OUTDIR`: the two pictures (Playwright, the game's own map).
