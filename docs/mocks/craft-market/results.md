# Competing potters in one district: results

Thread "Investigate how craftsmen judge the market", 21 Dec 2026. Model: `potters.py` (run `python3 -I potters.py`, about 10 minutes;
raw tables in `results.txt`). A throwaway model with the game's numbers, not the game. All rules Proposed.

## The model

Households sit in villages of 6 to 10 farms, villages about 18 steps apart; half the villages have clay. Each year every household
gets its pots the cheapest way it can: fire them at home (only with clay), buy from a potter, or go without (40 rations a year lost
to improvised cooking). It wears out 3 pieces a year at sound life (a cooking pot and 2 crocks), fewer from a skilled maker.
A buyer weighs each potter by the pieces it needs at that potter's expected grade, times its price, plus the walk there and back
priced at the land's rate. Buyers know every potter's skill (Kim: information teleports). A full potter keeps its nearest buyers.
Once a year the head who would gain most takes up the craft if the orders it would win pay back the pottery within its horizon
(2 to 6 years, a trait). A potter quits after 2 years in which its orders pay less than the land. Skill grows and fades as in
sim/skills; grades and pot life as in sim/workmanship and PR #1037; price is custom's ask by the expected grade.

## Findings

1. **Pots are small work.** A household's pots take a potter 2 to 3 hours a year. The busiest potter in a 12-village district works
   25 hours a year; in 48 villages, 31. Nothing in a village asks for a full-time potter; the craft stays a side craft, as history
   has it until towns.
2. **With the walk counted and a cheap pottery, every few villages grow their own potter.** 12 villages end with 3.4 potters, 48 with
   20; the top potter holds 50% of orders in 12 villages and 13% in 48. The walk outweighs the better grade, and the pottery (about 25
   rations, VB-2217) is too cheap to keep anyone out. No winner takes all.
3. **Skill speed and the potter's hours change little** while demand is this small: half 200 or 800 hours, or a cap of 300 hours,
   move the count of potters by less than one.
4. **What makes one potter win is buyers sharing one market, not a costly workshop.** (Corrected 21 Dec: this file first said the costly
   kiln was needed.) With no walk cost and all 48 villages buying in one market, one potter remains whether the pottery costs 25, 75 or
   250 rations. In a 12-village district, where a buyer still only reaches 27 steps, a pottery at 10 times the cost trims the potters
   from 2.1 to 1.5 (top share 77% to 88%); with the walk counted, from 3.4 to 2.8 (50% to 62%).
5. **A second potter rises when the first fills up.** Same large market, but a potter can spare only 150 hours a year: on average over 8
   seeds 2 potters, 68% to the top one, again at any of the three workshop costs. With 12 pieces a household a year and 600 hours to
   spare the result is the same, at 25 and at 250 rations. In seed 3 four potters compete in years 3 to 5 and two remain by year 12,
   the top one with 56% (table below).
6. **Price decides home firing.** At custom's ask by grade (masterwork 4 times) the buyer keeps little of the better life, so half of
   all households, those with clay, still fire their own. At a price of the potter's own hours times 1.5, nobody fires at home.

## One district where the first potter fills up

48 villages (381 households), seed 3, walk free, kiln 10x, potter spares 150 hours a year.

| year | potters | top potter's share | best skill | bought | fired at home | no pot | pot cost per household a year |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 1 | 0% | 0.09 | 0% | 39% | 61% | 26.8 |
| 1 | 2 | 100% | 0.31 | 11% | 39% | 50% | 23.4 |
| 2 | 3 | 60% | 0.48 | 28% | 39% | 33% | 18.3 |
| 3 | 4 | 45% | 0.60 | 47% | 39% | 13% | 12.2 |
| 5 | 4 | 46% | 0.77 | 61% | 38% | 0% | 8.0 |
| 8 | 3 | 52% | 0.90 | 61% | 39% | 0% | 8.1 |
| 12 | 2 | 54% | 0.97 | 61% | 39% | 0% | 8.1 |
| 39 | 2 | 56% | 1.00 | 61% | 39% | 0% | 8.2 |

## What it means for the game (Proposed)

Two game rules decide the dynamic: how large a market buyers share (at a gathering, on a trip they make anyway), and how many hours a
maker spares (it stays a farmer until its head's own estimate lets fields go). What the workshop costs matters little. The large-market
runs pool all 381 households at one place, which is more than one gathering draws; that is the most favourable case. Pots alone are too little work for more than a side craft per district; the smith
(tool wear about 0.3 bloom a household a year, mending hours) and the timmerman (whole buildings) carry far more hours per buyer and
should show the dynamic at village scale.

# Competing smiths

Model: `smiths.py`, raw tables in `smiths-results.txt` (8 seeds, 40 years). Smithy and tool numbers from main (SMITHY, TOOLS); a job is
paid halfway between the smith's hours and the buyer's own. Assumed, not from the game: 252 tool hours a household a year and 55 rations
a bloom (the iron slice's measures), a new tool set every 10 years, 2 trips to the forge a year, half of a grade's effect on tool work.
A maker's spare hours are a fixed cap. Any head may build a smithy, also where one stands in reach.

| market | households | smith can spare | smiths, year 40 | top smith's share | busiest smith's hours |
| --- | --- | --- | --- | --- | --- |
| walk counted, 12 villages | 95 | 1800 h | 3.4 | 48% | 355 |
| walk counted, 48 villages | 382 | 1800 h | 10.6 | 19% | 547 |
| one shared market, 12 villages | 95 | 1800 h | 1.0 | 100% | 749 |
| one shared market, 12 villages | 95 | 600 h | 2.0 | 80% | 597 |
| one shared market, 48 villages | 382 | 600 h | 5.5 | 20% | 597 |

1. **The smith has real work**: about 8 hours a household a year, so some 75 to 80 households fill 600 hours.
2. **With the walk counted, each smith wins its own neighbourhood**: about one per 28 to 36 households, and no district-wide winner.
3. **In one shared market the count follows capacity**: one smith if it can work full time, two (80/20) if it can spare 600 hours.
4. **A dearer smithy changes little**: three times the cost gives 4.9 smiths instead of 5.5.

Limits: tools are mended at a forge, so a shared market for mending means carrying tools to the smith at a gathering, which the game does
not do. Skill reaches the top within about 5 years, faster than a learner in play may manage beside other work.

# Wooden against clay crockery

Reckoning: `crockery.py`, table in `crockery-results.txt`. Not a simulation, and the game has no crockery numbers yet: 9 pieces a household
a year, lathe and carving hours, clay's price and the wood's life are guesses. It asks how large clay's bonuses (variety, standing,
health) must be, in rations a year, for a household 18 steps from the potter to choose clay.

| wood lasts, against clay | wood from | new potter | able potter (0.25) | skilled potter (0.5) |
| --- | --- | --- | --- | --- |
| half as long | own carving | 0 | 0 | 0 |
| half as long | a master turner | 7.4 | 0.4 | 0 |
| 0.7 as long | own carving | 0 | 0 | 0 |
| 0.7 as long | a master turner | 11.7 | 4.7 | 1.4 |

1. **Households that carve their own switch as soon as a potter is in reach**, with no bonus needed.
2. **A good woodworker shuts out a new potter**, though not an able one if wood lasts half as long as clay.
3. **Bonuses worth about 5 rations a year with wood lasting half as long** win every case with an able potter, and leave a new one a gap
   of at most 2 to 3 rations against a master turner.
4. **Where a potter is in reach, the woodworker loses this trade**; it keeps the villages without one.
