# Playtest toward a smith and a fair merchant (12 December 2026)

Throwaway playtest scripts and prototype patches of the thread "Playtest toward a smith and fair merchant". Not game code; nothing
here is loaded by the game. Findings and recommendations: `results.md` (all Proposed).

| File | What it does |
|---|---|
| `run.js` | A populous run with a row a game year: tools, iron, smithing skill, every fair counted by host and year (read each quarter), the fair calendar and the longest chain of fairs one walker can deal at; a log of every forging (smith's skill, grade, client). `node run.js --seed S --map small --years Y [--irongift B] [--spread N] [--out F] [--save F.gz]`, run from a checkout (VBROOT). |
| `smith.js` | From a save: smithing skill and hours by village, district and island, iron held, grades of the farm sets. |
| `concentrate.py` | Feeds a district's (village's, island's) present smithing hours to one smith by the game's skill rule and grade odds. |
| `smithsave.js` | From a smith-prototype save: each district's smith, its hours, its clients' tools. |
| `fairmap.js` | From a save: each household's need value to take and to give up one quantum of each fair good, by district. |
| `gui.js`, `gui2.js` | The phone playtest (Playwright, #pt7): the house ring in winter with worn tools and iron; the first fair's dealers. |
| `proto/smith.patch` | One smith per gathering district works the mending and forging of the district's households (VB_SMITH=1; VB_SMITH_YEAR=1: in any season). Shortcuts: the client's iron is used where it lies, nothing is paid. |
| `proto/spread.patch` | Each host's fair days moved by 0 to VB_SPREAD-1 game days within winter, drawn from its id (the smallest form of VB-2184). |
| `summ.py`, `table.py`, `spread.py`, `fetch.sh` | Read the GitHub runs' artifacts into the tables of `results.md`. |

The throwaway workflows that ran the prototypes on GitHub were removed before this was proposed for merging.
