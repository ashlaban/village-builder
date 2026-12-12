# How the future ideas work together (12 December 2026)

Throwaway research scripts for the report `docs/future/working-together/index.html` (thread "Investigate how future ideas work
together"). Not game code. Nothing here is decided: every value is a choice made for the study, listed in the report.

- `extract.js`: island geography from a run save (or a fresh seed): villages, households, hearths, wood within 27 steps, nearest ore,
  stream, salt and landing, every rock-ore site, land and winter walking hours, small and large boat hours, and the tiles.
  `node docs/mocks/together/extract.js --load SAVE.json.gz OUT.json`
- `model.py`: the combined model (mine, charcoal trade, skipper, fishing, merchants, peddler, church, estate), one step a game year.
  `python3 model.py ISLAND.json [--on mine,skipper,...] [--years 100]`
- `experiments.py`: the 61 scenarios × islands × repeats, in parallel: `python3 experiments.py OUTDIR ISLAND.json... [--reps 6]`; writes `results.json` and `series.json`.
- `table.py`, `today.py`, `figures.py`: the table, today's baseline from the accounts reports, and the report's charts.
- `mock.js`, `plan.js`, `extra.js`: the screenshots. The page loads a real run save in place of seeding, then draws the town, mining,
  church and harbour mocks' art where `plan.js` puts it. `node docs/mocks/together/mock.js --save populous-medium-s1-y20.json.gz`

The saves came from a throwaway workflow (runs 48986383201 and 48986471325, populous, 20 game years) and are not committed.
