# Competing potters in one district: results

Thread "Investigate how craftsmen judge the market", 21 Dec 2026. Model: `potters.py` (run `python3 -I potters.py`, about 4 minutes;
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
4. **The winner-takes-all appears when buying costs no walk and the pottery is a real lump.** Fetched at the gathering (walk free)
   with a kiln at 10 times today's cost (about 250 rations): 12 villages settle on 1.5 potters with 88% to the top one; 48 villages
   on exactly one potter at full skill, working 229 hours a year.
5. **A second potter rises when the first fills up.** Same, but the potter keeps farming and can spare 150 hours a year: 48 villages
   settle on 2 potters, 68% to the top one. In seed 3 four potters compete in years 3 to 5 and two remain by year 12 (table below).
   This is the shape asked for: one skilled maker, a second once local demand passes what one can make, a few competing for a while.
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

The three conditions for the dynamic are game rules to choose: where a buyer fetches (at the gathering, or a trip it makes anyway,
so the walk is shared), what the workshop costs (a lump that only volume repays), and how many hours a maker spares (it stays a farmer
until its head's own estimate lets fields go). Pots alone are too little work for more than a side craft per district; the smith
(tool wear about 0.3 bloom a household a year, mending hours) and the timmerman (whole buildings) carry far more hours per buyer and
should show the dynamic at village scale.
