"""Does one trading party a year pay? An abstract model on real generated islands.

Prototype for the thread "Review a two-tier farmer-trader system" (20 Dec 2026). Not game code.

Reads the info{seed}.json files of docs/mocks/fair-merchant (written by its extract.js: populous scenario, small map): villages, farms,
landings, the game's walking hours between greens by land and over a normal winter's ice, and that prototype's boat hours.

Two tiers (Kim, 20 Dec):
  tier 1  a household sends one party a year, with its own goods, on the back, with a hand sledge or in its small boat;
  tier 2  the alderman calls a voyage; every household may stake goods (an invitation); the gain is shared by stake. On the map it
          pools the village's trip; off the map it sails the large boat (Kim, 20 Dec: off the map only for the big boat).

A trip swaps goods at customary worth, one for one (custom's opening ask). The household gains because it gives what it has too much
of and gets what it lacks: gain a ration swapped = worth of the good got - worth of the good given, in the household's own eyes.
Two worlds of worth:
  today  nobody values a lacked good above customary worth (playtest of 12 Dec): got 1.0, given 0.5 (a glut)
  need   a household with none of a good values it at the mean of the food need curve, 3 at empty to 1 at reach: got 2.0, given 0.5

Units: worth and weight in rations, hours are game hours, a game day has 12 hours on the road, a game year has 48 game days
(1 game day = 1 real week). Every number in ASSUME is an assumption, taken from the 7 Dec circuit model where it had one; the
results are good to a factor of two at best.

Run: python3 party.py DIR  ->  Markdown on stdout (DIR holds info3.json, info7.json, info11.json).
"""
from __future__ import annotations

import json
import statistics
import sys

SEASONS = ["spring", "summer", "autumn", "winter"]
ASSUME = dict(
    hour={"spring": 0.3, "summer": 3 / 8, "autumn": 0.25, "winter": 0.15},  # rations an hour of a farmer's time is worth
    night=1.0,          # a night away, a ration's worth in kind
    day_road=12.0,      # hours on the road a game day
    deal=4.0,           # hours dealing at the far end
    # a household's year, in rations of customary worth (the circuit model's loads times 30)
    local_make=9.0,     # surplus of its own good of place (coast: fish; inland: tar)
    local_want=6.0,     # want of the other good of place
    export=18.0,        # surplus the world beyond wants (butter, fish, tar, furs)
    imports=15.0,       # what it lacks from beyond (salt, iron, cloth)
    coast_h=1.0,        # a village whose landing is within this many hours makes fish; the rest make tar
    land_near=2.0,      # a landing is used within 2 h of the green
    district_walk=12.0, # a village goes to a yearly gathering within a day's walk
    glut=0.5,           # worth of a ration of one's own surplus
    resale=1.0,         # worth of an import beyond the village's own want (a keeping good, passed on)
    # the voyage off the map
    crew=4, cap=900.0,  # the large boat
    voyage_days=4,      # game days away (4 = one real month)
    season="summer",    # between sowing and harvest
    terms=1.0,          # rations of imports got for a ration of exports given, at customary worth
    boat_year=20.0,     # the large boat's wear a year, in rations (an assumption: nothing in the game prices it yet)
    stake=1.0,          # share of the households that stake
    landed_markup=0.25, # what a landing that holds landed imports asks over customary worth
)
WORLDS = {"today": 1.0, "need": 2.0}  # worth of a ration of a good the household lacks
CARRIERS = {  # name: (capacity, pace on land, winter pace)
    "back": (30.0, 0.9, 0.9),
    "sledge": (90.0, 0.8, 0.85),
}


class Island:
    def __init__(self, path):
        d = json.load(open(path))
        self.seed, self.v, self.n = d["seed"], d["villages"], len(d["villages"])
        self.land, self.winter, self.small, self.large = d["land"], d["winter"], d["boatSmall"], d["boatLarge"]
        self.coast = [v["landingHours"] is not None and v["landingHours"] <= ASSUME["coast_h"] for v in self.v]
        self.sea = [v["landingHours"] is not None and v["landingHours"] <= ASSUME["land_near"] for v in self.v]
        self.district = self.districts()
        self.harbour = max(
            (i for i in range(self.n) if self.sea[i]),
            key=lambda i: (sum(1 for j in range(self.n) if j != i and self.small[i][j] is not None and self.small[i][j] <= 6),
                           self.v[i]["farms"]),
        )

    def districts(self):
        """Village -> the villages it meets at its yearly gathering (as the circuit model: hosts by size, a day's walk, 3 or more)."""
        order = sorted(range(self.n), key=lambda i: -self.v[i]["farms"])
        left, out = set(range(self.n)), {}
        for h in order:
            if h not in left:
                continue
            near = [j for j in left if j == h or (self.land[h][j] is not None and self.land[h][j] < ASSUME["district_walk"])]
            if len(near) >= 3:
                for j in near:
                    out[j] = near
                left -= set(near)
        return out

    def met_at_gathering(self, i):
        """Whether the other good of place already reaches village i at its yearly gathering."""
        return any(self.coast[j] != self.coast[i] for j in self.district.get(i, []))


def trip_cost(hours_one_way, season, crew=1):
    """Rations a round trip costs: the hours on the road and dealing at the season's worth of an hour, and the nights away."""
    h = 2 * hours_one_way + ASSUME["deal"]
    return crew * (h * ASSUME["hour"][season] + int(h // ASSUME["day_road"]) * ASSUME["night"])


def ways(isl, a, b, need):
    """Every way a load of `need` rations gets from a's green to b's: (cost in rations for one pawn, carrier, season)."""
    out = []
    for name, (cap, pace, wpace) in CARRIERS.items():
        if cap < need:
            continue
        for s in SEASONS:
            t = (isl.winter if s == "winter" else isl.land)[a][b]
            if t is not None:
                out.append((trip_cost(t / (wpace if s == "winter" else pace), s), name, s))
    if isl.sea[a] and isl.sea[b] and isl.small[a][b] is not None and need <= 150:
        for s in SEASONS[:3]:  # open water
            out.append((trip_cost(isl.v[a]["landingHours"] + isl.small[a][b] + isl.v[b]["landingHours"], s), "small boat", s))
    return out


def tier1_local(isl, i, got):
    """A household of village i fetches its year's want of the other good of place from the nearest village that makes it."""
    q = min(ASSUME["local_want"], ASSUME["local_make"])
    best = min((w for j in range(isl.n) if isl.coast[j] != isl.coast[i] for w in ways(isl, i, j, q)), default=None)
    if best is None:
        return None
    return dict(gain=q * (got - ASSUME["glut"]), cost=best[0], carrier=best[1], season=best[2])


def tier2_local(isl, i, got):
    """The village pools that trip: one party of two carries every staking household's want; cost shared by stake."""
    n = isl.v[i]["farms"] * ASSUME["stake"]
    q = n * min(ASSUME["local_want"], ASSUME["local_make"])
    best = None
    for j in range(isl.n):
        if isl.coast[j] == isl.coast[i]:
            continue
        for s in SEASONS:
            t = (isl.winter if s == "winter" else isl.land)[i][j]
            if t is not None:  # ox cart 300, ox sledge 450 in winter; several carts when the load asks
                cap, pace = (450.0, 0.7) if s == "winter" else (300.0, 0.6)
                carts = max(1, -(-q // cap))
                c = trip_cost(t / pace, s, crew=carts)
                best = min(best, c) if best is not None else c
        if isl.sea[i] and isl.sea[j] and isl.large[i][j] is not None and q <= ASSUME["cap"]:
            for s in SEASONS[:3]:
                c = trip_cost(isl.v[i]["landingHours"] + isl.large[i][j] + isl.v[j]["landingHours"], s, crew=ASSUME["crew"])
                best = min(best, c)  if best is not None else c
    if best is None or n == 0:
        return None
    return dict(gain=q * (got - ASSUME["glut"]) / n, cost=best / n)


def voyage(farms, got, days=None, terms=None, stake=None):
    """A village's voyage off the map in the large boat: net rations a staking household a year, and the parts."""
    days = ASSUME["voyage_days"] if days is None else days
    terms = ASSUME["terms"] if terms is None else terms
    n = farms * (ASSUME["stake"] if stake is None else stake)
    out = min(n * ASSUME["export"], ASSUME["cap"])      # exports staked
    back = min(out * terms, ASSUME["cap"])              # imports brought home
    own = min(back, n * ASSUME["imports"])              # the stakers' own want of them
    worth = own * got + (back - own) * ASSUME["resale"] - out * ASSUME["glut"]
    s = ASSUME["season"]
    cost = ASSUME["crew"] * days * (ASSUME["day_road"] * ASSUME["hour"][s] + ASSUME["night"]) + ASSUME["boat_year"]
    return dict(net=(worth - cost) / n if n else 0.0, worth=worth, cost=cost, out=out, back=back)


def least_farms(got, **kw):
    """The smallest village whose voyage pays, or None under 60 farms."""
    return next((f for f in range(1, 61) if voyage(f, got, **kw)["net"] > 0), None)


def tier1_landed(isl, i, got):
    """Once a voyage has landed imports at the island's leading landing: a household fetches its year's want of them there."""
    h = isl.harbour
    if i == h:
        return None
    m = 1 + ASSUME["landed_markup"]
    q = min(ASSUME["imports"], ASSUME["export"] / m)
    best = min(ways(isl, i, h, q * m), default=None)
    if best is None:
        return None
    return dict(gain=q * got - q * m * ASSUME["glut"], cost=best[0], carrier=best[1], season=best[2])


def med(xs):
    return statistics.median(xs) if xs else float("nan")


def main(d):
    isles = [Island(f"{d}/info{s}.json") for s in (3, 7, 11)]
    farmer = sum(12 * 8 * h for h in ASSUME["hour"].values())
    print("# One trading party a year: does it pay?\n")
    print(f"For scale, a farmer's year of work is worth about {farmer:.0f} rations (4 seasons x 12 game days x 8 h at the season's hour).")
    print("All amounts are rations a household a game year. Assumptions are listed in party.py (ASSUME).\n")

    print("## Tier 1 on the map: fetching the other good of place (fish or tar)\n")
    print("| seed | world | villages | already met at the yearly gathering | pays (of the rest) | gain | median cost | median net | usual way |")
    print("|---|---|---|---|---|---|---|---|---|")
    for isl in isles:
        for wname, got in WORLDS.items():
            rows = [(i, tier1_local(isl, i, got)) for i in range(isl.n)]
            rows = [(i, r) for i, r in rows if r]
            met = [i for i, _ in rows if isl.met_at_gathering(i)]
            rest = [r for i, r in rows if i not in met]
            pays = [r for r in rest if r["gain"] > r["cost"]]
            ways_ = [f'{r["carrier"]}, {r["season"]}' for r in rest]
            usual = max(set(ways_), key=ways_.count) if ways_ else "-"
            gain = rows[0][1]["gain"] if rows else 0
            print(f"| {isl.seed} | {wname} | {isl.n} | {len(met)} | {len(pays)} of {len(rest)} | {gain:.1f} | "
                  f"{med([r['cost'] for r in rest]):.1f} | {med([r['gain'] - r['cost'] for r in rest]):.1f} | {usual} |")

    print("\n## Tier 2 on the map: the village pools that trip\n")
    print("| seed | world | median cost a household, alone | median cost a household, pooled | median net, pooled |")
    print("|---|---|---|---|---|")
    for isl in isles:
        for wname, got in WORLDS.items():
            a = [r for r in (tier1_local(isl, i, got) for i in range(isl.n)) if r]
            b = [r for r in (tier2_local(isl, i, got) for i in range(isl.n)) if r]
            print(f"| {isl.seed} | {wname} | {med([r['cost'] for r in a]):.1f} | {med([r['cost'] for r in b]):.2f} | "
                  f"{med([r['gain'] - r['cost'] for r in b]):.1f} |")

    print("\n## Tier 2 off the map: the large boat's voyage\n")
    print(f"Base case: crew {ASSUME['crew']}, {ASSUME['voyage_days']} game days away in {ASSUME['season']}, terms {ASSUME['terms']}, "
          f"every household stakes its {ASSUME['export']:.0f} rations of exports, boat wear {ASSUME['boat_year']:.0f} a year.\n")
    print("| world | net a household: 3 farms | 5 farms | 10 farms | 15 farms | smallest village that pays |")
    print("|---|---|---|---|---|---|")
    for wname, got in WORLDS.items():
        print(f"| {wname} | " + " | ".join(f"{voyage(f, got)['net']:.1f}" for f in (3, 5, 10, 15)) + f" | {least_farms(got)} farms |")
    c = voyage(10, 1.0)
    print(f"\nThe voyage itself costs {c['cost']:.0f} rations whatever the village's size; a village of 10 stakes {c['out']:.0f} rations.\n")

    print("### What moves the result (a village of 10 farms)\n")
    print("| change | net, today | net, need | smallest village that pays, today | need |")
    print("|---|---|---|---|---|")
    cases = [("base case", {}), ("2 game days away", dict(days=2)), ("8 game days away", dict(days=8)),
             ("terms 0.75 (the port pays poorly)", dict(terms=0.75)), ("terms 1.5 (the port pays well)", dict(terms=1.5)),
             ("half the households stake", dict(stake=0.5))]
    for label, kw in cases:
        print(f"| {label} | {voyage(10, 1.0, **kw)['net']:.1f} | {voyage(10, 2.0, **kw)['net']:.1f} | "
              f"{least_farms(1.0, **kw)} | {least_farms(2.0, **kw)} |")

    print("\n### The islands' villages\n")
    print("| seed | villages with a landing | of them, voyage pays: today | need | whole island on one boat (farms): net today | need |")
    print("|---|---|---|---|---|---|")
    for isl in isles:
        sea = [i for i in range(isl.n) if isl.sea[i]]
        p = {w: sum(1 for i in sea if voyage(isl.v[i]["farms"], g)["net"] > 0) for w, g in WORLDS.items()}
        farms = sum(v["farms"] for v in isl.v)
        print(f"| {isl.seed} | {len(sea)} of {isl.n} | {p['today']} | {p['need']} | ({farms}) {voyage(farms, 1.0)['net']:.1f} | "
              f"{voyage(farms, 2.0)['net']:.1f} |")

    print("\n## Tier 1 after a voyage: fetching landed imports at the island's leading landing\n")
    print("| seed | landing | world | pays | gain | median cost | median net | usual way |")
    print("|---|---|---|---|---|---|---|---|")
    for isl in isles:
        for wname, got in WORLDS.items():
            rows = [r for r in (tier1_landed(isl, i, got) for i in range(isl.n)) if r]
            pays = [r for r in rows if r["gain"] > r["cost"]]
            ways_ = [f'{r["carrier"]}, {r["season"]}' for r in rows]
            print(f"| {isl.seed} | {isl.v[isl.harbour]['name']} | {wname} | {len(pays)} of {isl.n - 1} | {rows[0]['gain']:.1f} | "
                  f"{med([r['cost'] for r in rows]):.1f} | {med([r['gain'] - r['cost'] for r in rows]):.1f} | "
                  f"{max(set(ways_), key=ways_.count)} |")

    print("\n## How much one trip carries\n")
    print(f"A household's whole year of trade in this model is {ASSUME['local_want']:.0f} rations of the other good of place, "
          f"{ASSUME['imports']:.0f} of imports and {ASSUME['export']:.0f} of exports: under one back load of 30 each way. "
          "One trip a year carries it all, so a wait of 40 game days never holds a household back from its own trade. "
          "It would only bind a household that carries for others.")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".")
