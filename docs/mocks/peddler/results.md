## Island

Town: Lillåker; peddler's home: Tranlunda; households (farms): 52

| village | farms | h to town, winter | h to town, summer | own trip, winter (rations) | own trip, summer | trip / basket, winter | summer |
|---|---|---|---|---|---|---|---|
| Åsby | 8 | 22.2 | 21.5 | 9.7 | 19.1 | 36% | 71% |
| Lindsta | 5 | 17.1 | 18.9 | 7.1 | 17.2 | 26% | 64% |
| Ullunda | 6 | 6.4 | 21.6 | 2.9 | 19.2 | 11% | 71% |
| Ullvi | 13 | 8.3 | 6.6 | 3.5 | 5.9 | 13% | 22% |
| Tranlunda | 4 | 10.1 | 8.9 | 4.0 | 7.7 | 15% | 28% |
| Gråvik | 2 | 9.3 | 17.7 | 3.8 | 15.3 | 14% | 57% |
| Stensta | 4 | 30.5 | 30.5 | 14.2 | 27.9 | 52% | 103% |
| Hallvik | 5 | 33.3 | 33.3 | 15.0 | 30.0 | 56% | 111% |


Basket a household-year: 27 rations of worth, 5.0 of weight (with salt 37 / 10.0).

Loops (winter, best order): Lillåker → Ullvi → Tranlunda → Åsby → Stensta → Hallvik → Lillåker (68 h); Lillåker → Ullunda → Gråvik → Lillåker (24 h); Lillåker → Lindsta → Lillåker (34 h)

## One winter round, back pack vs sled, by village

| village | farms | h to town | households served | markup | peddler's take |
|---|---|---|---|---|---|
| Ullvi | 13 | 8.3 | 6.5 | 6% | 5.7 |
| Tranlunda | 4 | 10.1 | 2.0 | 7% | 2.0 |
| Åsby | 8 | 22.2 | 4.0 | 18% | 9.7 |
| Stensta | 4 | 30.5 | 2.0 | 26% | 7.1 |
| Hallvik | 5 | 33.3 | 2.5 | 28% | 9.4 |
| Ullunda | 6 | 6.4 | 3.0 | 5% | 2.2 |
| Gråvik | 2 | 9.3 | 1.0 | 7% | 0.9 |
| Lindsta | 5 | 17.1 | 2.5 | 13% | 4.5 |


| case | households | weight sold | hours walked | game days | take | own cost | net | net a game day |
|---|---|---|---|---|---|---|---|---|
| back 30 | 18.5 | 46 | 126 | 10.5 | 23.7 | 28.0 | -4.2 | -0.40 |
| sled 90 | 23.5 | 59 | 126 | 10.5 | 41.4 | 28.0 | 13.4 | 1.27 |
| back 30, salt too | 12.5 | 62 | 126 | 10.5 | 12.8 | 28.0 | -15.1 | -1.44 |
| sled 90, salt too | 23.5 | 118 | 126 | 10.5 | 41.4 | 28.0 | 13.4 | 1.27 |


For comparison: a game day's farm work in winter is worth 1.8 rations (12 h at 0.15), in summer 3.0 (8 h at 3/8).

## Season: the same round in autumn and summer (no ice, time dearer)

| case | households | hours walked | take | own cost | net | net a game day |
|---|---|---|---|---|---|---|
| winter (sled) | 23.5 | 126 | 41.4 | 28.0 | 13.4 | 1.27 |
| autumn (back) | 18.5 | 160 | 49.2 | 51.9 | -2.7 | -0.20 |
| summer (back) | 18.5 | 160 | 68.2 | 71.8 | -3.6 | -0.27 |


## How many peddlers the island carries (winter, sled, sharing customers)

| peddlers | households each | net each | net a game day each |
|---|---|---|---|
| 1 | 23.5 | 13.4 | 1.27 |
| 2 | 11.8 | -7.3 | -0.69 |
| 3 | 7.8 | -14.2 | -1.34 |
| 4 | 5.9 | -17.6 | -1.67 |
| 6 | 3.9 | -21.1 | -2.00 |


## Haggling share (alpha) and standing over 10 years, with landsköp

Villages within 10 h of the town in winter hold the custom that trade outside the town is improper; there the alderman seizes the pack with chance q0 x (1 - standing) a visit. Standing rises a visit at a fair premium (alpha <= 0.5) and falls at a greedy one. 200 seeded runs each.

A year is a winter round on a sled over the ice and an autumn round with a back pack after the harvest.

| policy | landsköp q0 | net a year | standing after 10 y |
|---|---|---|---|
| fair | 0.00 | 24.1 | 0.95 |
| fair | 0.15 | 4.5 | 0.95 |
| fair | 0.40 | -36.3 | 0.95 |
| haggle | 0.00 | 50.1 | 0.95 |
| haggle | 0.15 | 30.1 | 0.95 |
| haggle | 0.40 | -11.6 | 0.95 |
| greedy | 0.00 | 3.5 | 0.04 |
| greedy | 0.15 | -24.3 | 0.04 |
| greedy | 0.40 | -107.9 | 0.04 |
| fair, avoids banning villages | 0.00 | 41.1 | 0.95 |
| fair, avoids banning villages | 0.15 | 41.1 | 0.95 |
| fair, avoids banning villages | 0.40 | 41.1 | 0.95 |

