# Copper and tin: what they are worth to a household (model, 21 Dec 2026)

Throwaway prototype, not game code; nothing here is Decided. It follows Kim's answers of 21 Dec in the thread "Investigate how the game
values metals": a bar's custom worth follows its labour plus scarcity; a head values the kettle and the bronze pot by what they save, as
the iron estimate (#1031) values tools; copper sells off the map and tin comes in on the big boat (not modelled); vein sizes stay.

Files: `metalsrun.js` measures a run (`node docs/mocks/metals/metalsrun.js SEED 10 small`, populous, about 4 minutes);
`run{3,7,11,42}.json` are its output on main 9121b75; `metals.py` reads them with the Proposed numbers of VB-736, VB-738, VB-739,
VB-740 and PR #1037 (`python3 -I docs/mocks/metals/metals.py`). Hours are game hours, worths rations at the land rate.

## Output

## Run facts (4 small populous maps, 10 game years)
households 97 a map, villages 26; barrels brewed 2.78 a household a year; store crocks broken 1.52 a household a year; land rate 0.96 rations an hour

## Labour and worth of one piece (game hours; rations at the land rate)
| Piece | Hours | Worth by labour | Custom today / Proposed |
| --- | --- | --- | --- |
| Iron bloom (bog ore) | 41 | 39 | 30 |
| Copper or tin bar, surface ore | 42 | 40 | copper 12, tin 20 |
| Copper or tin bar, deep ore | 57 | 55 | copper 12, tin 20 |
| Clay pot | 2.1 | 2.0 | 3 |

## The kettle and the bronze pot, as VB-739 proposes (kettle 2 bars, pot 2 bars); bars from surface ore
| Good | Labour (h) | Worth by labour | Saves a year (h) | Pays back in (years) | Worth by saving over 25 years |
| --- | --- | --- | --- | --- | --- |
| kettle | 100 | 96 | 2.8 | 36 | 67 |
| bronze pot | 99 | 95 | 2.1 | 47 | 51 |

Island demand: copper 17.6 bars a year (kettles 6.5, bronze pots 7.8, bells 5.2), tin 1.86 bars a year

## The kettle and the bronze pot, with half the bars (kettle 1 bar, pot 1; a bar of about 10 kg); bars from surface ore
| Good | Labour (h) | Worth by labour | Saves a year (h) | Pays back in (years) | Worth by saving over 25 years |
| --- | --- | --- | --- | --- | --- |
| kettle | 58 | 56 | 2.8 | 21 | 67 |
| bronze pot | 57 | 55 | 2.1 | 27 | 51 |

Island demand: copper 11.1 bars a year (kettles 3.2, bronze pots 3.9, bells 5.2), tin 1.30 bars a year

## Veins on the four maps
| Metal | Maps with it | Veins | Loads a vein | Villages within 12 / 30 steps | Years one vein lasts the island (half the bars) |
| --- | --- | --- | --- | --- | --- |
| copper | 2 of 4 | 8 | 798 to 1475 | 3 / 10 of 105 | 18 to 33 |
| tin | 3 of 4 | 6 | 210 to 542 | 1 / 4 of 105 | 40 to 104 |
Both metals on the same map: 1 of 4.

## Reading

1. **A bar takes as much work as a bloom** (about 40 hours, 40 rations). VB-738's Proposed worths (copper 12, tin 20) are a third of
   that, so no household would smelt to sell. Labour plus scarcity gives about 40 for copper and 50 to 60 for tin (tin is within a day's
   walk of 1 village in 105).
2. **By what they save, the copper goods barely pay.** The kettle saves about 2.8 hours a year (2.8 barrels brewed, an hour each); the
   bronze cooking pot about 2 hours (a clay cooking pot a year, PR #1037). As proposed (2 bars each) they pay back in 36 and 47 years,
   longer than the kettle lasts. With half the bars they pay back in 21 and 27 years: over a generation the kettle just pays and the pot
   nearly does. A head that counts only the coming year never buys either.
3. **The island needs little.** About 11 to 18 copper bars and 1.3 to 1.9 tin bars a year for about 100 households, half of the copper
   for bells (assumed one a village a century). One part-time smelter (about 460 hours a year) serves an island.
4. **Copper and tin are rarely near.** Copper on 2 of 4 maps (3 of 105 villages within 12 steps), tin on 3 of 4 (1 village), both on 1
   map. Copper and tin goods need the trading party or the boat.
5. Assumptions: 25-year horizon and household formation, one bell a village a century, wood 1.5 hours a load, clay 3 hours a load.
