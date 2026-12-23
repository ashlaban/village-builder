# The copper kettle in play (22 Dec 2026, VB-738/739)

`node docs/mocks/metals/kettlerun.js ROOT SEED 15` on populous, small map, 15 game years; `k*` the branch (copper furnace and kettle),
`m*` main (cb26c1b). Throwaway measurement.

| seed | living main / branch | ale brewed main / branch | heads wanting a kettle | kettle asks (asked, met, lapsed) | smithies | households with copper ore in reach | kettles made |
|---|---|---|---|---|---|---|---|
| 3 | 512 / 525 | 3456 / 3317 | 94 of 113 | 1174, 113, 972 | 1 | 0 | 0 |
| 7 | 443 / 451 | 2773 / 2891 | 82 of 103 | 1050, 104, 870 | 1 | 19 | 0 |
| 11 | 430 / 437 | 3021 / 3044 | 88 of 100 | 1070, 85, 895 | 0 | 0 | 0 |
| 42 | 509 / 470 | 3249 / 3158 | 91 of 119 | 1138, 129, 919 | 0 | 0 | 0 |

Reading. Most heads reckon a kettle pays (median worth 58 to 87 rations over its life against a price of 50), so they ask for one.
No kettle is made on any island: a kettle is beaten only at a smithy (Kim, 22 Dec), and smithies are 0 or 1 an island. At seed 7,
year 8 (saved run, /tmp probe): no smithy stands, no household has a forge in reach, the 69 open kettle asks have no maker, and the
19 households with copper in their digging ground have no reason to want copper. The "met" asks closed because the head's reckoning
fell below the price for a while, not because a kettle arrived. Living and ale move within the runs' spread, except seed 42 (-39
living), not traced.

## With kettle orders raising a smithy (stage 43, 22 Dec)

The same runs after the head may raise a smithy where 3 or more households within reach want a kettle and have none (run with the open asks with no maker as the count; the PR counts the wanting households, which are more): identical numbers on all four islands
(no smithy raised). At seed 7, year 8: 67 open kettle asks, none with a maker; 4 of 81 households hold a bloom, and only 1 has the
smithy's stone, clay and iron free (sim/ironwork smithyWhy). The smithy's means, not the reason to want one, bind.

## The precious kettle (22 December 2026)

Kim, 22 Dec: the kettle is precious, dearer to make and a source of standing, and a head counts that standing in rations. Populous small,
15 game years, `node docs/mocks/metals/kettlerun.js <tree> <seed> 15`. Seeds 7 and 10 are the islands with copper in reach.

| run | heads wanting a kettle | copper furnaces | bars smelted | kettles beaten | households with one at the end | living |
| --- | --- | --- | --- | --- | --- | --- |
| main 5b4d11b, seed 7 | 89% | 0 | 0 | 0 | 0 | 437 |
| 3 bars, 150 rations, standing uncounted, seed 7 | 4% | 0 | 0 | 0 | 0 | 448 |
| + standing at up to 120 rations, seed 7 | 38% | 0 | 0 | 0 | 0 | 435 |
| + stone gathered for the furnace, seed 7 | 35% | 2 | 25 | 6 | 6 | 430 |
| main 5b4d11b, seed 10 | 82% | 4 | 4 | 4 | 4 | 425 |
| 3 bars, 150 rations, standing uncounted, seed 10 | 3% | 0 | 0 | 0 | 0 | 441 |
| + standing at up to 120 rations, seed 10 | 39% | 1 | 1 | 0 | 0 | 432 |
| + stone gathered for the furnace, seed 10 | 39% | 6 | 18 | 6 | 6 | 441 |

On seed 7, 9 of the 10 households whose digging ground has copper ore have no clay in reach, so they can never raise the furnace; the
tenth held the ore but had used its stone. Most copper orders still lapse: the makers are outside the askers' gathering circles (how
copper reaches far islands is Kim's choice, not built).

## Clay from a day's walk for the copper furnace (22 December 2026)

VB-2233 (#1100) lets a household with no clay in its digging ground fetch a bloomery's clay from up to a day's walk; the same now for the
copper furnace. 15 game years, main fae2eb1 against the change:

| seed | copper furnaces | bars smelted | kettles beaten | living |
| --- | --- | --- | --- | --- |
| 7, main | 2 | 37 | 10 | 431 |
| 7, clay fetched | 7 | 77 | 18 | 431 |
| 10, main | 8 | 21 | 7 | 441 |
| 10, clay fetched | 9 | 23 | 7 | 427 |

## Copper fetched by trading parties (23 December 2026)

Kim, 22 Dec: copper reaches villages without it by trading parties. 15 game years, main d7af13d (smelting on any day) against the change:

| seed | copper furnaces | bars smelted | kettles beaten | copper asks met / asked | living |
| --- | --- | --- | --- | --- | --- |
| 7, main | 9 | 56 | 12 | 44 / 117 | 440 |
| 7, parties | 9 | 67 | 16 | 46 / 107 | 434 |
| 10, main | 6 | 21 | 5 | 15 / 71 | 439 |
| 10, parties | 6 | 21 | 5 | 15 / 71 | 439 |

On seed 10 no copper party went (identical run).
