"""Abstract model of a travelling fair merchant's circuits on real generated islands.

Prototype for the thread "Investigate the travelling fair merchant" (7 Dec 2026). Not game code.

Reads info{seed}.json written by extract.js (populous scenario, small map): the villages, their farms, islands and landings, the
game's own walking hours between greens by land and over a normal winter's ice, and boat and ferry hours this prototype computes.

The merchant is a pawn whose household sends it to the gatherings of other villages to deal (VB-769 repeated). Two kinds (Kim, 7 Dec):
  land merchant: a hand cart (90) or an ox cart (300), on the land table, over the ice in winter, across water only by a ferry;
  sea merchant:  a small boat (150, alone) or a large boat (900, a crew of 4), by water while it is open, carrying from its landing to
                 the green on the crew's backs, so it reaches fairs close to water.
Nobody tells it where to go. Its valuation (Kim, 7 Dec: the best-value trade should arise, not be a rule) is the holder's estimate of
what a load fetches further along its circuit: a household gives a merchant a share `alpha` of what it would have spent carrying the
load itself (to the harbour, or to the nearest village that makes the good). The model searches every circuit of a season and keeps
the best; whether that circuit passes the harbour is read afterwards.

Units follow the game: weight in rations of weight (a back load is 30), worth in rations, hours are game hours, a game day has 12 hours
on the road (TRAVEL.dayWalk), a game season is 12 game days. Every other number is an assumption named in ASSUME, good to a factor of
two at best.

Run: python3 circuit.py DIR  ->  Markdown tables on stdout (DIR holds info3.json, info7.json, info11.json).
"""
from __future__ import annotations

import json
import random
import sys
from dataclasses import dataclass

LOAD = 30.0  # a back load, in rations of weight; quantities below are in loads
SEASONS = ["spring", "summer", "autumn", "winter"]

ASSUME = dict(
    alpha=0.5,               # the merchant's share of a household's saving (haggling splits it; peddler model)
    hour={"spring": 0.3, "summer": 3 / 8, "autumn": 0.25, "winter": 0.15},  # rations an hour of a farmer's time is worth
    night=1.0,               # a night lodged away, a ration's worth in kind
    day_road=12.0,           # TRAVEL.dayWalk: hours on the road a game day
    # a household's year, in back loads (30 rations of weight, about 30 rations of worth)
    export=0.6,              # surplus the world beyond wants (butter, hides, skins, fish); only the harbour turns it into worth
    imports=0.5,             # what it lacks from beyond (salt, iron, cloth); only the harbour has it
    local_make=0.3,          # surplus of its own good of place (coast: fish; inland: tar)
    local_want=0.2,          # want of the other good of place
    coast_h=1.0,             # a village whose landing is within this many hours of its green makes fish; the rest make tar
    fairs_a_year=5,          # gatherings a household attends a year (3 rites, its meeting, the yearly gathering), its year spread over them
    strangers=4,             # FAIR.others: proposals to strangers a fair day; a partner is proposed to besides
    boatman=6.0,             # a household with no way by land hires a boatman: a fifth of a 30-ration load (VB-1924, Proposed)
    ferry_wait=2.0,          # hours waiting at a ferry
    ferry_fee=0.5,           # rations a load, a crossing
    rite_reach=2.0,          # RITE.reach: adults of villages within 2 h come to a rite
    rite_come=0.3,           # share of a neighbouring village's households that come
    harbour_hours=4.0,       # a visit to the harbour (dealing at its landing and doors, any day; VB-1924)
    land_near=2.0,           # design 02: a landing is used within 2 h of the green
    sea_morning=6.0,         # hours before noon a boat's crew has to carry goods up to the green
    district_walk=12.0,      # GATHERING: a village goes to a host within a day's walk
)

KINDS = {
    # name: (mode, capacity in loads, pace (multiplies walking hours by 1/pace), crew, winter vehicle capacity)
    "hand cart": ("land", 90 / LOAD, 0.8, 1, 90 / LOAD),       # hand sledge in winter: 90 at 0.85
    "ox cart": ("land", 300 / LOAD, 0.6, 1, 450 / LOAD),       # ox sledge in winter: 450 at 0.7
    "small boat": ("sea", 150 / LOAD, None, 1, 0),
    "large boat": ("sea", 900 / LOAD, None, 4, 0),
}
WINTER_PACE = {"hand cart": 0.85, "ox cart": 0.7}


@dataclass
class Fair:
    village: int
    day: int      # game day of the season, 0..11
    days: int     # fair days (a rite 1, a yearly gathering 3)
    kind: str     # rite, meeting, gathering, harbour
    present: dict  # village -> households present


class Island:
    def __init__(self, path: str):
        d = json.load(open(path))
        self.seed = d["seed"]
        self.v = d["villages"]
        self.n = len(self.v)
        self.land, self.winter = d["land"], d["winter"]
        self.small, self.large, self.ferry = d["boatSmall"], d["boatLarge"], d["ferry"]
        self.coast = [v["landingHours"] is not None and v["landingHours"] <= ASSUME["coast_h"] for v in self.v]
        self.harbour = self.pick_harbour()
        self.districts = self.pick_districts()

    def name(self, i):
        return self.v[i]["name"]

    def walk(self, a, b, season):
        """A household's own walking hours, green to green, or None without a way by land (or ice)."""
        t = self.winter if season == "winter" else self.land
        return t[a][b]

    def pick_harbour(self):
        """The landing most villages reach by small boat within 6 hours (VB-1924: the landing most boats reach within a day there and
        back), the larger village on a tie. Read from geography; no label."""
        best = None
        for i in range(self.n):
            if self.v[i]["landingHours"] is None or self.v[i]["landingHours"] > ASSUME["land_near"]:
                continue
            k = sum(1 for j in range(self.n) if j != i and self.small[i][j] is not None and self.small[i][j] <= 6)
            key = (k, self.v[i]["farms"])
            if best is None or key > best[0]:
                best = (key, i)
        return best[1]

    def pick_districts(self):
        """Yearly gatherings (as sim/gathering, roughly): hosts by size; a village goes to the nearest host within a day's walk; a
        gathering stands with 3 villages or more. Returns host -> villages."""
        order = sorted(range(self.n), key=lambda i: -self.v[i]["farms"])
        left, out = set(range(self.n)), {}
        for h in order:
            if h not in left:
                continue
            near = [j for j in left if j == h or (self.land[h][j] is not None and self.land[h][j] < ASSUME["district_walk"])]
            if len(near) >= 3:
                out[h] = near
                left -= set(near)
        return out


# ---------------------------------------------------------------- the calendar of fairs
def calendar(isl: Island, spread: bool, rng: random.Random):
    """Fairs by season. Today (as built): a village's rite falls within 5 game days after the season's day (RITE.days: spring 0, summer
    5, winter 6; VB-775), its meeting on autumn day 10, every yearly gathering on winter days 0 to 2. Spread (Kim, 7 Dec: all kinds of
    gatherings spread out a bit): rites anywhere in their season, meetings over autumn days 6 to 11, each yearly gathering on 3 days of
    its own in winter."""
    fairs = {s: [] for s in SEASONS}
    rite_base = {"spring": 0, "summer": 5, "winter": 6}
    for i in range(isl.n):
        for s, b in rite_base.items():
            day = rng.randint(0, 11) if spread else b + rng.randint(0, 5)
            pres = {i: isl.v[i]["farms"]}
            for j in range(isl.n):
                h = isl.walk(i, j, s)
                if j != i and h is not None and h <= ASSUME["rite_reach"]:
                    pres[j] = ASSUME["rite_come"] * isl.v[j]["farms"]
            fairs[s].append(Fair(i, day, 1, "rite", pres))
        day = rng.randint(6, 11) if spread else 10
        fairs["autumn"].append(Fair(i, day, 1, "meeting", {i: isl.v[i]["farms"]}))
    starts = list(range(0, 10))
    rng.shuffle(starts)
    for k, (h, vs) in enumerate(isl.districts.items()):
        day = starts[k] if spread else 0
        fairs["winter"].append(Fair(h, day, 3, "gathering", {j: isl.v[j]["farms"] for j in vs}))
    return fairs


# ---------------------------------------------------------------- what goods are worth to whom
class Worth:
    """The holder's estimate: what a household would spend carrying one back load itself, by season."""

    def __init__(self, isl: Island):
        self.isl = isl

    def trip(self, a, b, season):
        if a == b:
            return 0.0
        h = self.isl.walk(a, b, season)
        hv = ASSUME["hour"][season]
        if h is None:  # no way by land: walk to the landing and hire a boatman
            lh = (self.isl.v[a]["landingHours"] or 2.0) * 2
            return ASSUME["boatman"] + lh * hv
        h2 = 2 * h
        nights = int(h2 // ASSUME["day_road"])
        return h2 * hv + nights * ASSUME["night"]

    def nearest_maker(self, v, coast_good: bool, season):
        makers = [j for j in range(self.isl.n) if self.isl.coast[j] == coast_good]
        if not makers or v in makers:
            return 0.0
        return min(self.trip(v, j, season) for j in makers)


# ---------------------------------------------------------------- moving the merchant
class Mover:
    def __init__(self, isl: Island, kind: str, season: str):
        self.isl, self.kind, self.season = isl, kind, season
        self.mode, cap, self.pace, self.crew, wcap = KINDS[kind]
        self.cap = wcap if (season == "winter" and self.mode == "land") else cap
        if season == "winter" and self.mode == "land":
            self.pace = WINTER_PACE[kind]

    def can_deal(self, v):
        if self.mode == "land":
            return True
        lh = self.isl.v[v]["landingHours"]
        return lh is not None and lh <= ASSUME["land_near"]

    def leg(self, a, b):
        """(hours on the road, rations paid) from a's green to b's green, or None."""
        if a == b:
            return (0.0, 0.0)
        isl = self.isl
        if self.mode == "land":
            h = isl.walk(a, b, self.season)
            if h is not None:
                return (h / self.pace, 0.0)
            f = isl.ferry[a][b]
            if f is None or self.season == "winter":
                return None
            return (f["walk"] / self.pace + f["water"] + ASSUME["ferry_wait"], ASSUME["ferry_fee"] * self.cap)
        if self.season == "winter":
            return None
        t = isl.small if self.kind == "small boat" else isl.large
        w = t[a][b]
        if w is None:
            return None
        return (w + isl.v[a]["landingHours"] + isl.v[b]["landingHours"], 0.0)

    def carry_cap(self, v):
        """Loads a sea merchant can bring up to the green before noon and back: its crew's back loads, trips on the landing path."""
        if self.mode == "land":
            return 1e9
        lh = max(self.isl.v[v]["landingHours"], 0.1)
        trips = max(0, int(ASSUME["sea_morning"] // (2 * lh)))
        return trips * self.crew


def arrive(t, hours):
    """Game hour of arrival after `hours` on the road from hour t, at most day_road on the road a game day from 06:00."""
    day, hod = divmod(t, 24)
    left = hours
    while True:
        start = max(hod, 6.0)
        room = max(0.0, 6.0 + ASSUME["day_road"] - start)
        if left <= room:
            return day * 24 + start + left
        left -= room
        day += 1
        hod = 0.0


# ---------------------------------------------------------------- one season's best circuit
def best_circuit(isl, fairs, kind, season, home, worth: Worth, established: bool, share=1.0):
    mv = Mover(isl, kind, season)
    hv = ASSUME["hour"][season]
    H = isl.harbour
    nodes = [f for f in fairs if mv.can_deal(f.village)]
    # the harbour can be visited on any day (dealing at its landing), as its own node per day
    for d in range(12):
        nodes.append(Fair(H, d, 0, "harbour", {}))
    nodes.sort(key=lambda f: (f.day, f.kind != "harbour"))
    a = ASSUME
    per_fair = 1.0 / a["fairs_a_year"]

    def stop_value(f, cargo, later_harbour, later_wants):
        """Deal at fair f with cargo {good: loads}; returns (rations gained, new cargo)."""
        cargo = dict(cargo)
        gain = 0.0
        if f.kind == "harbour":  # noqa: the harbour deals any day
            cargo.pop("export", None)  # realised: its worth was booked when bought, on the estimate of this harbour ahead
            # take on imports for the villages ahead
            room = mv.cap - sum(cargo.values())
            want = sum(later_wants.get("import", {}).values())
            take = max(0.0, min(room, want))
            if take:
                cargo["import"] = cargo.get("import", 0.0) + take
            return gain, cargo
        days = f.days
        hh = sum(f.present.values())
        contacts = hh if established else min(hh, a["strangers"] * days)
        contacts *= share
        cap_here = mv.carry_cap(f.village)
        sold = bought = 0.0
        # sell imports and goods of place wanted here
        for v, n in f.present.items():
            frac = n * share * min(1.0, contacts / max(hh * share, 1e-9))
            # imports
            q = min(cargo.get("import", 0.0), frac * a["imports"] * per_fair * days, cap_here - sold)
            if q > 0:
                cargo["import"] -= q
                sold += q
                gain += a["alpha"] * q * worth.trip(v, H, season)
            good = "fish" if not isl.coast[v] else "tar"
            q = min(cargo.get(good, 0.0), frac * a["local_want"] * per_fair * days, cap_here - sold)
            if q > 0:
                cargo[good] -= q
                sold += q
                gain += a["alpha"] * q * worth.nearest_maker(v, good == "fish", season)
        # buy exports (only if the harbour lies ahead) and goods of place wanted ahead
        for v, n in f.present.items():
            frac = n * share * min(1.0, contacts / max(hh * share, 1e-9))
            room = min(mv.cap - sum(cargo.values()), cap_here - bought)
            if room <= 0:
                break
            if later_harbour:
                q = min(room, frac * a["export"] * per_fair * days)
                cargo["export"] = cargo.get("export", 0.0) + q
                bought += q
                gain += a["alpha"] * q * worth.trip(v, H, season)
                room -= q
            good = "fish" if isl.coast[v] else "tar"
            ahead = later_wants.get(good, 0.0)
            q = min(room, frac * a["local_make"] * per_fair * days, ahead)
            if q > 0:
                cargo[good] = cargo.get(good, 0.0) + q
                bought += q
        return gain, cargo

    def wants_after(seq_rest):
        w = {"import": {}, "fish": 0.0, "tar": 0.0}
        for f in seq_rest:
            for v, n in f.present.items():
                w["import"][v] = w["import"].get(v, 0) + n * share * a["imports"] * per_fair * f.days
                good = "fish" if not isl.coast[v] else "tar"
                w[good] += n * share * a["local_want"] * per_fair * f.days
        return w

    def evaluate(seq):
        """Rations gained, hours on the road and nights, for circuit seq from home and back, or None if it does not fit the season."""
        t, at, road, paid, nights = 6.0, home, 0.0, 0.0, 0
        cargo = {}
        gain = 0.0
        if home == H:  # the merchant lives at the harbour: it sets out with imports
            cargo["import"] = min(mv.cap, sum(wants_after(seq)["import"].values()))
        depart = 6.0
        for k, f in enumerate(seq):
            lg = mv.leg(at, f.village)
            if lg is None:
                return None
            h, fee = lg
            if k == 0:  # it leaves home as late as it can and still be there in time (waiting at home is not time away)
                start0 = f.day * 24 + (8.0 if f.kind == "harbour" else 12.0)
                d0 = f.day
                while d0 >= 0 and arrive(d0 * 24 + 6.0, h) > start0:
                    d0 -= 1
                if d0 < 0:
                    return None
                t = depart = d0 * 24 + 6.0
            t2 = arrive(t, h)
            start = f.day * 24 + (8.0 if f.kind == "harbour" else 12.0)
            if t2 > start:
                return None
            nights += int(start // 24 - t // 24)
            road += h
            paid += fee
            rest = seq[k + 1:]
            later_h = any(x.kind == "harbour" for x in rest) or home == H
            g, cargo = stop_value(f, cargo, later_h, wants_after(rest))
            gain += g
            t = start + (ASSUME["harbour_hours"] if f.kind == "harbour" else 2.0 + 24 * (f.days - 1))
            at = f.village
        lg = mv.leg(at, home)
        if lg is None:
            return None
        t2 = arrive(t, lg[0])
        if t2 > 12 * 24:
            return None
        road += lg[0]
        paid += lg[1]
        nights += int(t2 // 24 - t // 24)
        days_away = (t2 - depart) / 24
        cost = (road + 0) * hv * mv.crew + paid + nights * ASSUME["night"] + (mv.crew - 1) * days_away * 8 * hv
        return gain, cost, days_away, road

    best = (0.0, [], 0.0, 0.0, 0.0)  # net, seq, gain, cost, days
    # depth-first over fairs in time order; at most 7 stops, at most 2 harbour visits
    def dfs(seq, last_day, harbours):
        nonlocal best
        r = evaluate(seq) if seq else None
        if r:
            net = r[0] - r[1]
            if net > best[0]:
                best = (net, list(seq), r[0], r[1], r[2])
        if len(seq) >= 7:
            return
        for f in nodes:
            if f.day < last_day or (seq and f.day == last_day):
                continue
            if f.kind == "harbour" and (harbours >= 2 or (seq and seq[-1].kind == "harbour")):
                continue
            if any(x is f for x in seq):
                continue
            seq.append(f)
            if partial_fits(seq):  # prune: the partial circuit must still fit (ignoring the way home)
                dfs(seq, f.day + (f.days - 1), harbours + (f.kind == "harbour"))
            seq.pop()

    def partial_fits(seq):
        t, at = 6.0, home
        for f in seq:
            lg = mv.leg(at, f.village)
            if lg is None:
                return False
            t2 = arrive(t, lg[0])
            start = f.day * 24 + (8.0 if f.kind == "harbour" else 12.0)
            if t2 > start:
                return False
            t = start + (ASSUME["harbour_hours"] if f.kind == "harbour" else 2.0 + 24 * (f.days - 1))
            at = f.village
        return True

    dfs([], 0, 0)
    return best


def year(isl, kind, home, spread, established, draw=0, share=1.0):
    rng = random.Random(1000 * isl.seed + draw)
    cal = calendar(isl, spread, rng)
    w = Worth(isl)
    return {s: best_circuit(isl, cal[s], kind, s, home, w, established, share) for s in SEASONS}


def fmt_seq(isl, seq):
    return " → ".join(("⚓" if f.kind == "harbour" else "") + isl.name(f.village) + f"·{f.day}" for f in seq)


DRAWS = 6  # calendar draws (rite days, gathering days) averaged over


def job(args):
    """Every home for one case, over DRAWS calendars: {home: [(net, fairs, seasons out, seasons through the harbour), ...]}."""
    path, kind, spread, established, share, overrides = args
    saved = dict(ASSUME)
    ASSUME.update(overrides)
    isl = Island(path)
    out = {}
    for home in range(isl.n):
        rows = []
        for d in range(DRAWS):
            y = year(isl, kind, home, spread, established, d, share)
            out_s = [s for s in SEASONS if y[s][1]]
            rows.append((sum(y[s][0] for s in SEASONS), sum(sum(1 for f in y[s][1] if f.kind != "harbour") for s in SEASONS),
                         len(out_s), sum(1 for s in out_s if home == isl.harbour or any(f.kind == "harbour" for f in y[s][1])),
                         {s: (round(y[s][0], 1), fmt_seq(isl, y[s][1]), round(y[s][4], 1)) for s in out_s} if d == 0 else None))
        out[home] = rows
    ASSUME.clear()
    ASSUME.update(saved)
    return isl.seed, kind, spread, established, share, tuple(sorted(overrides)), out


def mean(xs):
    return sum(xs) / len(xs) if xs else 0.0


def main(d):
    from multiprocessing import Pool
    seeds = (3, 7, 11)
    islands = {s: Island(f"{d}/info{s}.json") for s in seeds}
    print("# Fair merchant circuits\n")
    print(f"Each number is the mean over {DRAWS} draws of the calendar (which days the rites and gatherings fall on).\n")
    for isl in islands.values():
        print(f"## Seed {isl.seed}: harbour {isl.name(isl.harbour)}; yearly gatherings at "
              + ", ".join(f"{isl.name(h)} ({len(vs)} villages)" for h, vs in isl.districts.items()) + "\n")
        print("| village | farms | island | landing h | makes |")
        print("|---|---|---|---|---|")
        for i, v in enumerate(isl.v):
            print(f"| {v['name']} | {v['farms']} | {v['island']} | {v['landingHours']} | {'fish' if isl.coast[i] else 'tar'} |")
        print()
    jobs = [(f"{d}/info{s}.json", k, sp, est, 1.0, {}) for s in seeds for k in KINDS for sp in (False, True) for est in (False, True)]
    jobs += [(f"{d}/info{s}.json", k, True, True, 1.0, {"export": 0.0, "imports": 0.0}) for s in seeds for k in KINDS]
    jobs += [(f"{d}/info{s}.json", k, True, True, 1.0 / m, {}) for s in seeds for k in KINDS for m in (2, 3)]
    with Pool(4) as pool:
        res = pool.map(job, jobs)
    R = {(r[0], r[1], r[2], r[3], r[4], r[5]): r[6] for r in res}

    def best(out):
        means = {h: mean([x[0] for x in rows]) for h, rows in out.items()}
        h = max(means, key=means.get)
        return h, means

    print("## Best home and year, by kind, calendar and standing\n")
    print("Net (rations a game year) = the merchant's share of what the households saved on carrying, less its own and its crew's "
          "hours at the season's worth, nights away and ferry fees, over the seasons it goes out (it stays home when no circuit "
          "pays). For scale, a farmer's year of work is about 4 seasons × 12 game days × 8 h × the season's hour ≈ 103 rations.\n")
    print("| seed | kind | calendar | standing | best home | net | living at the harbour | fairs a year | seasons out, through the harbour |")
    print("|---|---|---|---|---|---|---|---|---|")
    for s in seeds:
        isl = islands[s]
        for k in KINDS:
            for sp in (False, True):
                for est in (False, True):
                    out = R[(s, k, sp, est, 1.0, ())]
                    h, means = best(out)
                    rows = out[h]
                    print(f"| {s} | {k} | {'spread' if sp else 'today'} | {'partners' if est else 'stranger'} | "
                          f"{isl.name(h)}{' ⚓' if h == isl.harbour else ''} | {means[h]:.0f} | {means[isl.harbour]:.0f} | "
                          f"{mean([x[1] for x in rows]):.1f} | {mean([x[2] for x in rows]):.1f}, {mean([x[3] for x in rows]):.1f} |")
    print()
    print("## Without the world beyond (goods of place only: fish for tar), spread calendar, partners\n")
    print("| seed | kind | with the harbour's trade | goods of place only |")
    print("|---|---|---|---|")
    for s in seeds:
        for k in KINDS:
            a = best(R[(s, k, True, True, 1.0, ())])
            b = best(R[(s, k, True, True, 1.0, ("export", "imports"))])
            print(f"| {s} | {k} | {a[1][a[0]]:.0f} | {b[1][b[0]]:.0f} |")
    print()
    print("## How many merchants an island carries (spread calendar, partners; each takes 1/m of the households' trade)\n")
    print("| seed | kind | 1 | 2 | 3 |")
    print("|---|---|---|---|---|")
    for s in seeds:
        for k in KINDS:
            cells = []
            for m in (1, 2, 3):
                h, means = best(R[(s, k, True, True, 1.0 / m, ())])
                cells.append(f"{means[h]:.0f}")
            print(f"| {s} | {k} | " + " | ".join(cells) + " |")
    print()
    print("## Example circuits (first calendar draw, spread, partners, best home)\n")
    for s in seeds:
        isl = islands[s]
        for k in KINDS:
            out = R[(s, k, True, True, 1.0, ())]
            h, means = best(out)
            ex = out[h][0][4]
            if not ex:
                continue
            print(f"**Seed {s}, {k}, home {isl.name(h)}{' ⚓' if h == isl.harbour else ''}**")
            for se, (n, seq, days) in ex.items():
                print(f"- {se}: {seq} → home; net {n} over {days} game days")
            print()


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".")
