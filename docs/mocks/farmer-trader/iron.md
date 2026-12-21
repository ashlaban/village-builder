# Iron from the marshes

A village smelts iron when it has 4 or more marsh tiles within 12 steps of its green. Amounts are rations a household a game year; a farmer's year of work is about 103.

| seed | villages that smelt | households that smelt | households that must fetch | of them, a smelter at their yearly gathering | no way to a smelter |
|---|---|---|---|---|---|
| 3 | 2 of 9 (Steninge, Björkeberga) | 9 | 41 | 0 | 0 |
| 7 | 4 of 9 (Lillåker, Lindsta, Ullunda, Gråvik) | 18 | 34 | 17 | 0 |
| 11 | 2 of 10 (Hallberga, Lindsta) | 7 | 53 | 0 | 0 |

## What a fetching household gains

| iron wanted a year | world | gain | net, trip alone (median) | net, village pooled (median) | trips that pay alone |
|---|---|---|---|---|---|
| 3 (0.1 bloom) | today | 1.5 | -5.0 | -0.1 | 0 of 20 |
| 3 (0.1 bloom) | need | 4.5 | -2.0 | 2.9 | 5 of 20 |
| 9 (0.3 bloom) | today | 4.5 | -2.0 | 2.9 | 5 of 20 |
| 9 (0.3 bloom) | need | 13.5 | 7.0 | 11.9 | 20 of 20 |
| 15 (0.5 bloom) | today | 7.5 | 1.0 | 5.9 | 13 of 20 |
| 15 (0.5 bloom) | need | 22.5 | 16.0 | 20.9 | 20 of 20 |

## What a smelting household earns

A bloom takes about 26 hours (5.2 rations of autumn and winter time) and is worth 30 at custom.

| iron wanted a year | iron moving on the island (rations, all three islands) | blooms a smelting household sells | its gain | hours it works at iron |
|---|---|---|---|---|
| 3 | 384 | 0.2 to 0.8 | 11 | 12 |
| 9 | 1152 | 0.6 to 2.3 | 34 | 36 |
| 15 | 1920 | 0.9 to 3.8 | 56 | 59 |

## Measured in the game: bog ore in every marsh (21 Dec 2026)

Run with `ironrun.js` on GitHub (run 50698199401): populous, small map, seeds 3, 7, 11 and 42, ten game
years (480 game days, about ten real years), main against this branch. Sums over the four islands.

| | main | bog ore in marshes |
| --- | --- | --- |
| Lived villages with ore in reach | 3 | 14 |
| Villages that smelt | 4 (all on seed 7) | 11 |
| Blooms smelted in ten game years | 106 | 310 |
| Blooms worn into tools (mending and forging) | 69 | 240 |
| Blooms that came into a village by sale at the door or at the gathering | 44 | 155 |
| Households with tools above half | 77 of 383 (20%) | 159 of 391 (41%) |
| The same, in villages that smelt | 19 of 28 | 68 of 89 (76%) |
| The same, in villages that do not | 58 of 355 (16%) | 91 of 302 (30%) |
| People living at the end | 1,632 | 1,737 |

Per island, households with tools above half: seed 3 9 to 17 of 96, seed 7 44 to 63 of 95, seed 11 8 to 29
of 103, seed 42 16 to 50 of 97.

Reading. The chain works wherever ore is at hand: three in four households of a smelting village keep sound
tools, and half of all iron smelted crosses a village border, bought at the smelter's door or at the
gathering. What still binds is reach. On three of the four islands one village smelts for the whole island,
and buying at the door reaches only a day's walk, so seven in ten households away from the ore stay at
wooden tools. The target was six in ten households above half; the run reaches four in ten.
