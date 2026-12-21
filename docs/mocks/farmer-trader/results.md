# One trading party a year: does it pay?

For scale, a farmer's year of work is worth about 103 rations (4 seasons x 12 game days x 8 h at the season's hour).
All amounts are rations a household a game year. Assumptions are listed in party.py (ASSUME).

## Tier 1 on the map: fetching the other good of place (fish or tar)

| seed | world | villages | already met at the yearly gathering | pays (of the rest) | gain | median cost | median net | usual way |
|---|---|---|---|---|---|---|---|---|
| 3 | today | 9 | 6 | 0 of 3 | 3.0 | 6.6 | -3.6 | small boat, autumn |
| 3 | need | 9 | 6 | 3 of 3 | 9.0 | 6.6 | 2.4 | small boat, autumn |
| 7 | today | 9 | 6 | 0 of 3 | 3.0 | 4.3 | -1.3 | back, winter |
| 7 | need | 9 | 6 | 3 of 3 | 9.0 | 4.3 | 4.7 | back, winter |
| 11 | today | 10 | 6 | 1 of 3 | 3.0 | 4.5 | -1.5 | back, winter |
| 11 | need | 10 | 6 | 2 of 3 | 9.0 | 4.5 | 4.5 | back, winter |

## Tier 2 on the map: the village pools that trip

| seed | world | median cost a household, alone | median cost a household, pooled | median net, pooled |
|---|---|---|---|---|
| 3 | today | 2.8 | 1.57 | 1.4 |
| 3 | need | 2.8 | 1.57 | 7.4 |
| 7 | today | 4.3 | 1.00 | 2.0 |
| 7 | need | 4.3 | 1.00 | 8.0 |
| 11 | today | 3.6 | 1.25 | 1.7 |
| 11 | need | 3.6 | 1.25 | 7.7 |

## Tier 2 off the map: the large boat's voyage

Base case: crew 4, 4 game days away in summer, terms 1.0, every household stakes its 18 rations of exports, boat wear 20 a year.

| world | net a household: 3 farms | 5 farms | 10 farms | 15 farms | smallest village that pays |
|---|---|---|---|---|---|
| today | -27.0 | -12.6 | -1.8 | 1.8 | 13 farms |
| need | -12.0 | 2.4 | 13.2 | 16.8 | 5 farms |

The voyage itself costs 108 rations whatever the village's size; a village of 10 stakes 180 rations.

### What moves the result (a village of 10 farms)

| change | net, today | net, need | smallest village that pays, today | need |
|---|---|---|---|---|
| base case | -1.8 | 13.2 | 13 | 5 |
| 2 game days away | 2.6 | 17.6 | 8 | 3 |
| 8 game days away | -10.6 | 4.4 | 22 | 9 |
| terms 0.75 (the port pays poorly) | -6.3 | 7.2 | 25 | 7 |
| terms 1.5 (the port pays well) | 7.2 | 22.2 | 7 | 4 |
| half the households stake | -12.6 | 2.4 | 25 | 10 |

### The islands' villages

| seed | villages with a landing | of them, voyage pays: today | need | whole island on one boat (farms): net today | need |
|---|---|---|---|---|---|
| 3 | 7 of 9 | 1 | 4 | (50) 6.8 | 21.8 |
| 7 | 9 of 9 | 1 | 6 | (52) 6.6 | 21.6 |
| 11 | 6 of 10 | 1 | 2 | (60) 5.7 | 20.7 |

## Tier 1 after a voyage: fetching landed imports at the island's leading landing

| seed | landing | world | pays | gain | median cost | median net | usual way |
|---|---|---|---|---|---|---|---|
| 3 | Tuna | today | 5 of 8 | 5.4 | 2.7 | 2.7 | back, winter |
| 3 | Tuna | need | 8 of 8 | 19.8 | 2.7 | 17.1 | back, winter |
| 7 | Åsby | today | 2 of 8 | 5.4 | 6.6 | -1.2 | small boat, autumn |
| 7 | Åsby | need | 8 of 8 | 19.8 | 6.6 | 13.2 | small boat, autumn |
| 11 | Torsvi | today | 4 of 9 | 5.4 | 5.1 | 0.3 | back, winter |
| 11 | Torsvi | need | 8 of 9 | 19.8 | 5.1 | 14.7 | back, winter |

## How much one trip carries

A household's whole year of trade in this model is 6 rations of the other good of place, 15 of imports and 18 of exports: under one back load of 30 each way. One trip a year carries it all, so a wait of 40 game days never holds a household back from its own trade. It would only bind a household that carries for others.
