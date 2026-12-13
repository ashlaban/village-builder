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
