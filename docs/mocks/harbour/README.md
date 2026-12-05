# Mock: a natural trading harbour (5 December 2026)

A throwaway prototype, not game code: Kim's item 3 of the 5 Dec prototypes. A natural harbour by an existing village, where a
small trading vessel (skuta) from the neighbouring island anchors to trade salt, osmund iron and skins.

    node docs/mocks/harbour/harbour.js     # the shots in img/, desk and phone (about a minute; the report's are in docs/future/natural-harbour/)
    python3 docs/mocks/harbour/sim.py      # the abstract economic sim's tables (a few seconds)

- `harbour.js`: the town mock's driver (`../town/town.js`) with the town art plus `art.js`, and a summer date (`plan.summer`).
- `art.js`: the skuta, a stone labyrinth, skin bales, the poor-box post (hamnstock), drying nets.
- `plan.js`: Saltviken, the cove on the east shore of seed 11's largest island, below the village Högvik (seeded at 31,23).
- `sim.py`: one village, 40 years, 200 seeds; who brings salt (none, a town trip, the skuta, the skuta with credit) under today's
  keeping rules and under salt that binds as it did historically.

The report, the research and the shots: `docs/future/natural-harbour/` (Future ideas, linked from the main menu).

Island skins (second follow-up, 5 Dec 2026; report docs/future/island-skins/): `skins.py` (where island skins go, and a fur piece as
a thing of worth), `hides-today.js SEED YEARS` (hides in today's game), `cargo.html` (the spring call card; render with
`node docs/mocks/harbour/reckoning.js OUT.png cargo.html`).
