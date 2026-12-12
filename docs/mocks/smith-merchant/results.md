# Results (12 December 2026, main a5f630e; all Proposed)

Units: a game day is a real week; a game year is 48 game days. Populous scenario; small seeds 3, 7, 11, 42 and medium seeds 1 to 4.

## The smith today (year-20 saves, 8 islands)
- Smithing hours worked a game year: 1,300 to 1,550 (small), 3,600 to 3,800 (medium), ~5 an adult (each farm mends its own tools).
- Best smith on an island 0.19 to 0.24 of 1 (novice); nobody at 0.5. Households holding half a bloom: 0 to 4. Sets ever forged: 0 to 3.
- Tools at or below the wooden ceiling: 87 to 93% of households.
- Iron delivered (0.35 bloom a household a game year, 25 game years, 4 small islands): tools 0.48 -> 0.81..0.89, but 270 to 320 blooms pile
  up unused (mending takes ~0.1 bloom a household a year); 13 to 20 sets forged, about half shoddy, forgers at skill 0.06..0.13.
- The same hours worked by one smith a district (170 to 360 h a year): skill 0.70..0.80, shoddy 7..10% (today's novices: 38..46%).

## Prototype: one smith per district (15 game years, year-15 ranges)
| Arm | Median tools | <= wooden | Best smith | Sets forged | Good or better | Shoddy |
|---|---|---|---|---|---|---|
| Today | 0.48..0.49 | 85..92% | 0.20..0.22 | 0..1 | 0 | 0 |
| Iron delivered | 0.80..0.87 | 0..5% | 0.19..0.26 | 3..29 | 0..7 | 0..9 |
| Smith, winter only | 0.36..0.47 | 88..92% | 0.61..0.76 | 0..4 | 0..2 | 0..1 |
| Smith, winter only, iron | 0.44..0.78 | 18..52% | 0.65..0.70 | 53..156 | 27..86 | 7..25 |
| Smith, all year | 0.40..0.49 | 83..94% | 0.66..0.87 | 0..5 | 0..4 | 0 |
| Smith, all year, iron | 0.94..0.95 (one 0.73) | 1..14% (one 30%) | 0.65..0.81 | 65..192 | 41..106 | 8..38 |

Living and hungry days stay within the islands' spread in every arm.

## The fair merchant today
- All yearly gatherings on winter game days 1 to 3; 3 to 9 hosts an island, 2 to 42 winter walking hours apart; 7 to 25% of villages at none.
- Need values (year-20 saves): no household values salt, hides, tar or iron above customary worth; 8 to 94 holders an island would give salt
  below worth, many at no cost. Food is wanted by all, but the gap is as wide within a district as across districts.
- First fair of #pt7 (GUI): 15 dealers; grain, hides, cows, salt meat, salt, sandstone whetstones. No iron, tools or made goods.

## Prototype: fair days spread (7 islands, game years 4 to 15)
| | Today | Spread |
|---|---|---|
| Distinct fair start days an island | 1 | 2..5 |
| Longest walkable chain of fairs | 1.0..2.6 | 1.7..3.4 |
| Dealers / deals / worth (sum of 7 islands, a year) | 638 / 9,659 / 204,401 | 654 / 9,669 / 204,806 |
| Living at year 15 / hungry household-days | 5,232 / 748 | 5,191 / 872 (mixed by island) |

## GUI
- With worn tools and a bloom of iron in winter, Forge is reachable at the house only in working hours, folded in the Upkeep group as
  an act labelled "Now" with the walk icon, the same as the group's other act (fire pots); out of working hours it is not shown at all.
  Mend was taken by a member before the player saw it. (A first reading, at night, wrongly took them as hidden by the ring's limit.)
- The build menu offers no bloomery (the automatic head can begin one; the player cannot), so the player cannot smelt.
- At the fair the left alert column held about 30 marks.

## Recommendations, in order
1. Forge and Mend told apart on the house ring (their own icon and name, also as a plan act, not only "Now"), or a worn-tools alert
   leading to them; bloomery in the build menu.
2. Make-to-order with the smith first: a household asks another's smith to mend or forge, carries its iron there, pays by an offer; a head
   commissions instead of forging with its own novice when a better smith is within reach; work for others not bound to the slack season.
3. Iron within reach (PR #872's ore site per main island); need ~0.15..0.2 bloom a household a game year at today's wear.
4. VB-2184 as specified.
5. The merchant, carrying the district smiths' sets, once worth learns from deals and resale worth exceeds the keeping cap.
