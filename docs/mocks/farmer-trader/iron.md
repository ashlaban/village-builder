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

## Step 3 measured: the head's estimate of a bloom (21 Dec 2026)

Same four islands and ten game years, run locally with `ironrun.js`, against the marsh ore column above.

| | marsh ore | with the head's estimate |
| --- | --- | --- |
| Blooms smelted | 310 | 304 |
| Blooms worn into tools | 240 | 234 |
| Blooms bought into a village | 155 | 155 |
| Households with tools above half | 159 of 391 | 159 of 386 |
| People living at the end | 1,737 | 1,730 |

The estimate itself: a household does 252 hours of tooled work in a game year on average, and its head
reckons a bloom at 55 rations, against custom's ask of 30. Iron pays for 378 of 386 households.

Reading. Play does not move, which is the expected result: households already wanted iron at custom's
worth, and the estimate says they are right to. What is new is that a head now knows what a bloom is worth
to it, about 25 rations above the ask. That margin is what a trading party can weigh against the walk.

## Step 4 measured: the smithy (21 Dec 2026)

Kim, 21 Dec: the smithy is an investment; farms keep capped home patching; any head with the means may build one; the smith does the
work. Same four islands and ten game years, against step 3.

| | Step 3 | Smithy, smith does the work |
| --- | --- | --- |
| Smithies standing at the end | 0 | 4 (on two of four islands) |
| Households with tools above half | 159 of 386 (41%) | 243 of 384 (63%) |
| Mean tool condition | 0.62 | 0.62 |
| Blooms smelted | 304 | 544 |
| Blooms worn into tools | 234 | 352 |
| Blooms lying in stores at the end | 70 | 189 |
| Grain paid to smiths | 0 | 770 rations |
| People living at the end | 1,730 | 1,713 |

Reading. The share with sound tools passes the slice's target of six in ten. The mean does not move because the hearth's patch stops
at 0.7: many households now sit between half and 0.7 instead of below half, while those near a smith reach whole. Smelting nearly
doubles, but a third of what is smelted lies in stores: the smelters make more than their neighbours fetch. Two islands raise no
smithy in ten years: a head needs a bloom to spare beyond its own mending, and on those islands few hold one.

## Step 6 measured: the trading party for iron (21 Dec 2026)

The Decision "Send a trading party" (Kim, 20 Dec 2026): a head whose household wants iron and finds none within a day's walk sends a
member up to three days' walk to a household that spares some, buys for two years of its wear, and waits ten game weeks from the
return. Same four islands and ten game years, against step 4 (the smithy).

| | Smithy | With trading parties |
| --- | --- | --- |
| Trading parties sent | 0 | 169 (19 to 66 an island) |
| Households with tools above half | 243 of 384 (63%) | 287 of 377 (76%) |
| Mean tool condition | 0.62 | 0.64 |
| Blooms bought into a village | 161 | 244 |
| Blooms lying in stores at the end | 189 | 151 |
| People living at the end | 1,713 | 1,683 |

Reading. Parties carry the smelters' surplus to the households beyond a day's walk: three in four households keep sound tools, and
less iron lies idle. Living falls 1.8%, most on seed 11 (399 to 376); whether the members' days away cost food or this is the run's
noise (living moved 1,713 to 1,737 between earlier arms) is not yet known.

### The dip in living (21 Dec 2026, Kim chose to check it first)

Eight islands (populous, small map, seeds 1 to 8), ten game years, trading parties off against on (`dip.js`). As first built,
parties cost lives: on seed 6, 38 parties spent 884 member-days on the road, 20 members died away and 28 people starved. The cause:
a seller was chosen by steps as the crow flies, so parties were sent to farms across water with no land route, and walked for weeks.
Fixed: a party goes only where the villages are joined over land within three days' walk (sim/villagehours).

| Seeds 1 to 8 | No parties | Parties as first built | Parties, by land only |
| --- | --- | --- | --- |
| Living at the end | 3,327 | 3,292 | 3,336 |
| Deaths | 734 | 759 | 746 |
| Starved | 6 | 41 | 11 |
| Hungry household-days | 625 | 1,029 | 658 |
| Parties sent | 0 | 181 | 135 |
| Member-days away on a party | 0 | 1,244 | 289 |
| Members who died away | 0 | 21 | 1 |
