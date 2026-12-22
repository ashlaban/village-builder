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
