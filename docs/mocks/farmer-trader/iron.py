"""Iron from the marshes as a good of place: what it does to trade. Prototype (20 Dec 2026), not game code.

A variant of party.py. Bog ore lies where marsh is: a village with MARSH or more reed and marsh tiles within 12 steps of its green
(marsh.json, from marsh.js) smelts iron; every other household wants WANT rations of iron a game year (a bloom is worth 30 rations
at custom: norms.ts). Three wants: 3 (today's mending, a tenth of a bloom), 9 and 15 (tools that wear three and five times as fast).

Run: python3 iron.py ../fair-merchant  ->  Markdown on stdout
"""
import json
import statistics
import sys

import party as P

MARSH = 4
BLOOM = 30.0          # customary worth of a bloom
BLOOM_HOURS = 26.0    # a bloom's work: 10 h at the pit, about 8 digging 4 loads of ore, about 8 for 6 loads of wood (an assumption)
HOUR = 0.2            # autumn and winter, when iron is smelted


def cheapest(isl, i, makers, q):
    """(cost alone, cost a household pooled, met at the gathering) for village i fetching q rations a household from a maker."""
    alone = min((w[0] for j in makers for w in P.ways(isl, i, j, q)), default=None)
    n = isl.v[i]["farms"]
    pooled = None
    for j in makers:
        for s in P.SEASONS:
            t = (isl.winter if s == "winter" else isl.land)[i][j]
            if t is not None:
                c = P.trip_cost(t / (0.7 if s == "winter" else 0.6), s)
                pooled = c if pooled is None else min(pooled, c)
        if isl.sea[i] and isl.sea[j] and isl.small[i][j] is not None and n * q <= 150:
            for s in P.SEASONS[:3]:
                c = P.trip_cost(isl.v[i]["landingHours"] + isl.small[i][j] + isl.v[j]["landingHours"], s)
                pooled = c if pooled is None else min(pooled, c)
    met = any(j in makers for j in isl.district.get(i, []))
    return alone, (pooled / n if pooled is not None else None), met


def main(d):
    marsh = json.load(open("marsh.json"))
    print("# Iron from the marshes\n")
    print(f"A village smelts iron when it has {MARSH} or more marsh tiles within 12 steps of its green. Amounts are rations a household "
          "a game year; a farmer's year of work is about 103.\n")
    print("| seed | villages that smelt | households that smelt | households that must fetch | of them, a smelter at their yearly gathering | no way to a smelter |")
    print("|---|---|---|---|---|---|")
    data = []
    for seed in (3, 7, 11):
        isl = P.Island(f"{d}/info{seed}.json")
        makers = [i for i in range(isl.n) if marsh[str(seed)][i]["marsh"] >= MARSH]
        rest = [i for i in range(isl.n) if i not in makers]
        rows = {i: cheapest(isl, i, makers, 15) for i in rest}
        hm = sum(isl.v[i]["farms"] for i in makers)
        hr = sum(isl.v[i]["farms"] for i in rest)
        met = sum(isl.v[i]["farms"] for i in rest if rows[i][2])
        none = sum(isl.v[i]["farms"] for i in rest if rows[i][0] is None and rows[i][1] is None)
        names = ", ".join(isl.v[i]["name"] for i in makers)
        print(f"| {seed} | {len(makers)} of {isl.n} ({names}) | {hm} | {hr} | {met} | {none} |")
        data.append((isl, makers, rest, rows, hm, hr))

    print("\n## What a fetching household gains\n")
    print("| iron wanted a year | world | gain | net, trip alone (median) | net, village pooled (median) | trips that pay alone |")
    print("|---|---|---|---|---|---|")
    for want in (3.0, 9.0, 15.0):
        for wname, got in P.WORLDS.items():
            gain = want * (got - P.ASSUME["glut"])
            a, b = [], []
            for isl, makers, rest, rows, hm, hr in data:
                for i in rest:
                    if rows[i][0] is not None:
                        a.append(gain - rows[i][0])
                    if rows[i][1] is not None:
                        b.append(gain - rows[i][1])
            print(f"| {want:.0f} ({want / BLOOM:.1f} bloom) | {wname} | {gain:.1f} | {statistics.median(a):.1f} | {statistics.median(b):.1f} | "
                  f"{sum(1 for x in a if x > 0)} of {len(a)} |")

    print("\n## What a smelting household earns\n")
    print(f"A bloom takes about {BLOOM_HOURS:.0f} hours ({BLOOM_HOURS * HOUR:.1f} rations of autumn and winter time) and is worth {BLOOM:.0f} at custom.\n")
    print("| iron wanted a year | iron moving on the island (rations, all three islands) | blooms a smelting household sells | its gain | hours it works at iron |")
    print("|---|---|---|---|---|")
    for want in (3.0, 9.0, 15.0):
        flow = sum(hr * want for *_, hm, hr in data)
        per = [hr * want / BLOOM / hm for *_, hm, hr in data]
        m = statistics.median(per)
        print(f"| {want:.0f} | {flow:.0f} | {min(per):.1f} to {max(per):.1f} | {m * (BLOOM - BLOOM_HOURS * HOUR):.0f} | {m * BLOOM_HOURS:.0f} |")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "../fair-merchant")
