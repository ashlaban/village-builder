# Church gathering mock (5 Dec 2026)

Thread "Analyse the seasonal church gathering". Throwaway, not game code; nothing here is decided.

- `plan.js`, `art.js`: a parish on seed 11 (two villages on foot, one by boat, the rich farmer's farm) and its wooden church,
  bell frame, churchyard, church hill and boathouses, drawn by the town mock's driver:
  `node docs/mocks/town/town.js --plan docs/mocks/church/plan.js --art docs/mocks/church/art.js --out docs/mocks/church/img`
- `event.html`, `shots.js`: the gathering's phone screens (before: plan strip; after: the card; a notice tapped):
  `node docs/mocks/church/shots.js` (needs `img/phone-church.jpg` first).
- `sim.py`: an abstract model of one parish over 40 game years, four set-ups (today's rites, church free, church obliged,
  obliged four times with a market day and tithe): `python3 docs/mocks/church/sim.py --seeds 10 --years 40`.

Research with sources: project files `church-gathering/research.md`.
