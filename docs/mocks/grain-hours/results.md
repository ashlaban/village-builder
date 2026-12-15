# Grain buys hours: hands hired for projects (13 Dec 2026)

Kim, 13 Dec: give grain something to buy; hired hands for projects first, open to any household with surplus, rot kept. Measured with
`hire.js` (populous small, seeds 1,2,3,5,7,9,11,42, 10 game years), GitHub run 49092700104 (throwaway workflow removed). Arms: base (main
68e413c), hire (this change with a grain gate on the project menu: grain to hire with also let a head take a project without idle hands),
nogate (hiring only: what is merged).

| arm | living y10 | households | hungry days | fields | project hire days | field hire days | wages (rations) | landless |
|---|---|---|---|---|---|---|---|---|
| base | 3,387 | 704 | 398 | 2,664 | 0 | 671 | 1,735 | 103 |
| hire + gate | 3,354 | 709 | 485 | 2,728 | 1,538 | 581 | 4,683 | 72 |
| hire, no gate | 3,385 | 710 | 482 | 2,726 | 1,630 | 567 | 4,872 | 92 |

Reading: heads with surplus hire about 20 hand-days a year per island for their projects at ~5 rations a day; fields +2%, people and
households unchanged, hungry days +0.01 a household-year (within the runs' spread: islands differ by up to 5% either way). The gate added
nothing, so it is left out. The bound is the pool: only the landless and households short of a year's grain work for grain, about 10
adults an island, since grain is worth little to the rest (96% hold more than two years). Grain held stays ~4.5 years a head.

## Ambition: hands and servants for a child's farm (13 Dec 2026, PR 907)

Populous small, seeds 1 2 3 5 7 9 11 42, 10 game years, totals over 8 islands at year 10 (GitHub runs 49100638089, 49102157663).

| | main | steps 1-3 | + step 4 |
|---|---|---|---|
| living | 3,379 | 3,401 | 3,412 | 3,380 |
| households | 705 | 719 | 721 | 770 |
| hungry days | 506 | 508 | 506 | 1,012 |
| fields | 2,685 | 2,679 | 2,681 | 2,711 |
| project hand-days (10 yrs) | 1,580 | 3,290 | 3,312 |
| field hand-days | 651 | 580 | 573 |
| wages paid (rations) | 5,047 | 8,230 | 8,345 |
| young adults' own stores | 76,026 | 83,990 | 78,684 |
| married couples | 685 | 682 | 691 | 668 |

Steps 1-3 double the hand-days hired for projects; nothing else moves beyond noise. Step 4 (a servant for the year, paid more, when a
child's farm is late) barely fires: a probe on seed 7 found 0-5 households building a farm for a child at any year end, 0-2 of them late.

## A farm for each child: begun from 14, and some way off (13 Dec 2026)

Same 8 islands, 10 game years, on main 9593b74 (grain spoils beyond a year). GitHub runs 49153357868, 49153821240, 49214255765. Totals at year 10.

| | main | from 14 | + some way off | + granted when wed |
|---|---|---|---|---|
| torps moved into (10 yrs) | 51 | 146 | 350 | 323 |
| torps under way | 6 | 5 | 60 | 73 |
| households | 707 | 734 | 780 | 770 |
| living | 3,332 | 3,342 | 3,351 | 3,380 |
| fields | 2,606 | 2,637 | 2,731 | 2,711 |
| hungry days | 662 | 808 | 939 | 1,012 |
| married couples | 670 | 661 | 674 | 668 |
| villages lived in | 136 | 137 | 113 | 118 |

### When the torp is begun and granted (14 Dec 2026)

Same 8 islands, 10 game years, on main 9593b74. GitHub runs 49219961927, 49221127526, 49225498893.

| | main | from 14, waits for the wedding | + new land | begun at betrothal |
|---|---|---|---|---|
| torps moved into (10 yrs) | 51 | 89 | 109 | 50 |
| people per torp household | ~2.3 | 2.2 | 2.2 | 2.6 |
| torps under way at year 10 | 6 | 198 | 208 | 24 |
| households | 707 | 712 | 717 | 721 |
| living | 3,332 | 3,351 | 3,332 | 3,387 |
| fields | 2,606 | 2,538 | 2,545 | 2,645 |
| hungry days | 662 | 670 | 664 | 685 |
| villages lived in | 136 | 129 | 132 | 137 |

## A settlers' site as a plot plan (14 Dec 2026)

Step 4, PR 2 of "One way to a new farm". GitHub run 49355324582: populous small, seeds 1 2 3 5 7 9 11 42, 10 years, summed;
main d6153fc against the branch.

| | main | branch |
|---|---|---|
| living | 3,429 | 3,412 |
| households | 707 | 693 |
| hungry days | 534 | 485 |
| villages lived in | 144 | 149 |
| sites staked | 137 | 125 |
| parties moved (left) | 68 | 74 |
| sites given up | 46 | 30 |
| plots begun | 301 | 285 |
| fields | 2,639 | 2,626 |

Fewer sites staked (a site now counts among its village's plots under way), more of them finished and moved into, fewer given
up; the rest within noise.

## One move-in for every new farm (14 Dec 2026)

Step 4, PR 3 of "One way to a new farm". GitHub run 49373542151: populous small, seeds 1 2 3 5 7 9 11 42, 10 years, summed;
main 25006bb against the branch.

| | main | branch |
|---|---|---|
| living | 3,412 | 3,354 |
| households | 693 | 716 |
| hungry days | 485 | 435 |
| villages lived in | 149 | 149 |
| sites staked | 125 | 125 |
| parties moved (left) | 74 | 78 |
| sites given up | 30 | 28 |
| new cottages moved into (cottage) | 1,091 | 1,111 |
| village.plots records (settled farms now kept too) | 231 | 325 |

Plots now ask food to the harvest (42 days) rather than a winter's (12 days), which they meet from stakes and gifts; settlers
now take a cow and two ewes when the old home can spare them. Households +3%, living -1.7%, hunger -10%.

## A farm's own cottage as a plan (step 4 of "One way to a new farm", PR 4)

Run 49437414502 (populous, 8 islands, 10 years, main 9d7d6d1 vs branch): identical on every seed and every count
(living 3368, households 704, hungry days 488, sites staked 119, fields 2675). Populous islands start with cottages, so no farm
builds its own; a solo start does: seeds 1, 2, 3, 7 for 3 years locally (tools: a short solo script), main and branch give the same
roof day (55, 93, 70, 55), hunger and fields. The change moves where the cottage's steps are kept, not how they are worked.

## What a new farm owes (step 5 of "One way to a new farm")

Run 49487983648 (populous, 8 islands, 10 years; sums over the 8). Arms: main; the branch with each torp form (village plots owe
the village store 12 rations a year in every branch arm).

| | main | days | rent | grain |
|---|---|---|---|---|
| living | 3395 | 3389 | 3389 | 3388 |
| households | 707 | 713 | 709 | 713 |
| hungry days | 489 | 478 | 450 | 481 |
| rents laid | 0 | 1455 | 1715 | 1455 |
| torp levies laid | 235 | 244 | 0 | 245 |
| levy days commuted (all sources) | 14 | 23 | 15 | 25 |
| village store grain | 64,082 | 66,020 | 66,499 | 66,126 |
| household grain | 387,472 | 387,241 | 384,435 | 387,890 |
| fields | 2637 | 2639 | 2691 | 2640 |

All within noise. A village plot's rent is ~18 rents an island a year (~220 rations into its store, store grain +3%); households
hold ~550 rations each, so 12 a year is easily paid. Days bought off in grain are rare (a day is commuted only on the ladder,
when a named day cannot be kept).
