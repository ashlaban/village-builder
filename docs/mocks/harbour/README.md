# Mock: a natural trading harbour (5 December 2026)

A throwaway prototype, not game code: Kim's item 3 of the 5 Dec prototypes. A natural harbour by an existing village, where a
small trading vessel (skuta) from the neighbouring island anchors to trade salt, osmund iron and skins.

    node docs/mocks/harbour/harbour.js     # the shots in img/, desk and phone (about a minute)
    python3 docs/mocks/harbour/sim.py      # the abstract economic sim's tables (a few seconds)

- `harbour.js`: the town mock's driver (`../town/town.js`) with the town art plus `art.js`, and a summer date (`plan.summer`).
- `art.js`: the skuta, a stone labyrinth, skin bales, the poor-box post (hamnstock), drying nets.
- `plan.js`: Saltviken, the cove on the east shore of seed 11's largest island, below the village Högvik (seeded at 31,23).
- `sim.py`: one village, 40 years, 200 seeds; who brings salt (none, a town trip, the skuta, the skuta with credit) under today's
  keeping rules and under salt that binds as it did historically.
- `research.md`: the historical brief (vessels, harbours, goods, law, patterns), with sources.

The report with the analysis and Kim's questions is in the project files (harbour/report.md).
