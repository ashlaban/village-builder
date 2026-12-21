"""Competing smiths in one district (thread "Investigate how craftsmen judge the market", 21 Dec 2026).

A throwaway model with main's numbers (sim/ironwork TOOLS and SMITHY, sim/workmanship, sim/skills), not the game.
Question: when households choose a forge by value (the smith's skill, the walk, the price) instead of the nearest one, does
one smith win, and when does a second rise? Prices follow what an hour is worth to each side (Kim, 21 Dec): a job is paid
halfway between the smith's hours and the hours the buyer would spend patching it at its own hearth. All rules Proposed.
Run: python3 smiths.py (beside potters.py)
"""
import math
import random
import statistics as stats
from multiprocessing import Pool
from potters import odds, rate, learn, hexd, SPEED, LAND, REACH, HALF, FADE

LIFE = (0.7, 1, 1.1, 1.25, 1.5)      # sim/workmanship common row: a set's life (wear divided by it)
WORK = (0.85, 1, 1.05, 1.12, 1.25)   # what a grade multiplies a tool's effect by
TOOL_H = 252        # tool hours a household works a year (iron slice step 3 measure)
WEAR = 0.001        # TOOLS.wear a tool hour
SHARE = 0.15        # TOOLS.share: worn to wooden slows tool work by this share
WOODEN = 0.5        # TOOLS.wooden
MEND, MEND_H, MEND_IRON = 0.1, 4, 0.1   # TOOLS: a mending restores 0.1 in 4 h for 0.1 bloom
FORGE_H, FORGE_IRON, SET_YEARS = 12, 0.5, 10  # a new set: 12 h, half a bloom; a set renewed about every 10 years (Proposed)
PATCH, WASTE = 0.7, 1.5             # SMITHY: home patching caps at 0.7, takes 1.5 times the iron
BLOOM = 55                          # a bloom's worth to a head (iron slice step 3 estimate)
SHOP = 40 * LAND + 4 * 1.5 + 2 * 1.5 + 1 * BLOOM   # SMITHY: 40 h, 4 stone, 2 clay, 1 bloom (rough rations)
TRIPS = 2                           # trips to the forge a year (tools carried there, as SMITHY's client does)


def grade_mean(s, row):
    return sum(p * x for p, x in zip(odds(s), row))


def slow(cond):  # share of tool hours lost at a mean condition
    return SHARE * (1 - cond) / (1 - WOODEN) * (1 - WOODEN)


class World:
    def __init__(self, villages, seed, reach=REACH, cap=1800, walk=1.0, shop=SHOP):
        r = random.Random(seed)
        self.reach, self.cap, self.walk, self.shop = reach, cap, walk, shop
        side = 18 * math.sqrt(villages)
        self.hh = []
        for v in range(villages):
            c = (r.uniform(0, side), r.uniform(0, side))
            for _ in range(r.randint(6, 10)):
                self.hh.append(dict(at=(c[0] + r.uniform(-3, 3), c[1] + r.uniform(-3, 3)),
                                    skill=r.uniform(0, 0.1), apt=r.uniform(0.75, 1.25), horizon=r.uniform(2, 6),
                                    smith=False, idle=0))

    # ---- what a household's tools cost it a year, by who keeps them ----
    def home(self, b):
        """Patching at its own hearth: condition near PATCH, the set forged at home at its own skill (hours, rations)."""
        s = b['skill']
        life = grade_mean(s, LIFE)
        mends = TOOL_H * WEAR / MEND / life
        hours = mends * MEND_H / rate(s) + FORGE_H / SET_YEARS / rate(s)
        iron = mends * MEND_IRON * WASTE + FORGE_IRON / SET_YEARS
        lost = TOOL_H * (slow(PATCH - 0.05) + (1 - grade_mean(s, WORK)) * 0.5)
        return hours, hours * LAND + iron * BLOOM + lost * LAND

    def smith_cost(self, b, m, d):
        """Kept by smith m, d steps away: sound tools (about 0.9), the set of m's grade; paid halfway between hour worths."""
        s = m['skill']
        life = grade_mean(s, LIFE)
        mends = TOOL_H * WEAR / MEND / life
        sh = mends * MEND_H / rate(s) + FORGE_H / SET_YEARS / rate(s)           # the smith's hours on this buyer
        own, _ = self.home(b)
        price = (sh + own) / 2 * LAND                                          # halfway between the two hour worths
        iron = mends * MEND_IRON + FORGE_IRON / SET_YEARS
        lost = TOOL_H * (slow(0.9) + (1 - grade_mean(s, WORK)) * 0.5)
        walk = TRIPS * 2 * d / SPEED * LAND * self.walk
        return sh, price, price + iron * BLOOM + lost * LAND + walk

    def options(self, i):
        b = self.hh[i]
        h, c = self.home(b)
        out = [(c, 'home')]
        for j, m in enumerate(self.hh):
            if not m['smith']:
                continue
            d = 0 if j == i else hexd(b['at'], m['at'])
            if d > self.reach:
                continue
            sh, price, cost = self.smith_cost(b, m, d)
            if j == i:
                cost += sh * LAND - price  # its own smithy: its own hours, no price
            out.append((cost, j))
        return sorted(out, key=lambda o: o[0])

    def allocate(self):
        choice = {i: self.options(i) for i in range(len(self.hh))}
        pick = {i: 0 for i in choice}
        while True:
            load, moved = {}, False
            for i, opts in choice.items():
                o = opts[pick[i]][1]
                if isinstance(o, int):
                    load.setdefault(o, []).append(i)
            for j, bs in load.items():
                m = self.hh[j]
                bs.sort(key=lambda i: (i != j, hexd(self.hh[i]['at'], m['at'])))  # its own first, then the nearest
                used = 0.0
                for i in bs:
                    used += self.smith_cost(self.hh[i], m, 0)[0]
                    if used > self.cap:
                        pick[i] += 1
                        moved = True
            if not moved:
                return {i: choice[i][pick[i]] for i in choice}

    def year(self):
        got = self.allocate()
        n = len(self.hh)
        hours, earn = [0.0] * n, [0.0] * n
        for i, (cost, o) in got.items():
            b = self.hh[i]
            if o == 'home':
                hours[i] += self.home(b)[0]
            else:
                m = self.hh[o]
                sh, price, _ = self.smith_cost(b, m, hexd(b['at'], m['at']))
                hours[o] += sh
                if o != i:
                    earn[o] += price - sh * LAND  # what its hours bring beyond the land
        for i, b in enumerate(self.hh):
            b['skill'] = learn(b['skill'], hours[i], b['apt']) if hours[i] >= 20 else b['skill'] * (1 - FADE)
            if b['smith']:
                b['idle'] = b['idle'] + 1 if earn[i] <= 0 else 0
                if b['idle'] >= 2:
                    b['smith'] = False
        # entry: the head that would gain most builds a smithy, if it pays back within its horizon (no block on a second smithy)
        best, gain = None, 0.0
        for i, b in enumerate(self.hh):
            if b['smith']:
                continue
            b['smith'] = True
            sh, price, cost = self.smith_cost(b, b, 0)
            profit = max(0.0, got[i][0] - (cost + sh * LAND - price))  # its own tools at its own forge, against how they are kept now
            for j, c in enumerate(self.hh):
                if j == i:
                    continue
                d = hexd(c['at'], b['at'])
                if d > self.reach:
                    continue
                sh, price, cost = self.smith_cost(c, b, d)
                if cost < got[j][0]:
                    profit += price - sh * LAND
            b['smith'] = False
            if profit * b['horizon'] > self.shop and profit > gain:
                best, gain = i, profit
        if best is not None:
            self.hh[best]['smith'] = True
        return got, hours


def run(villages, seed, years=40, **kw):
    w = World(villages, seed, **kw)
    rows = []
    for y in range(years):
        got, hours = w.year()
        smiths = [i for i, b in enumerate(w.hh) if b['smith']]
        served = [o for _, o in got.values() if isinstance(o, int)]
        top = max(served.count(m) for m in set(served)) / len(served) if served else 0
        rows.append(dict(year=y, smiths=len(smiths), top=top,
                         skill=max((w.hh[m]['skill'] for m in smiths), default=0),
                         hours=max((hours[m] for m in smiths), default=0),
                         served=len(served) / len(w.hh),
                         cost=stats.mean(c for c, _ in got.values())))
    return w, rows


def summary(label, villages, seeds=range(1, 9), **kw):
    with Pool() as pool:
        runs = pool.starmap(_run, [(villages, s, kw) for s in seeds])
    ends, firsts = [r[-1] for _, r in runs], [r[0] for _, r in runs]
    m = lambda k, rs: stats.mean(r[k] for r in rs)
    hh = stats.mean(n for n, _ in runs)
    print(f"| {label} | {villages} | {hh:.0f} | {m('smiths', ends):.1f} | {m('top', ends):.0%} | {m('skill', ends):.2f} | "
          f"{m('hours', ends):.0f} | {m('served', ends):.0%} | {m('cost', firsts):.1f} -> {m('cost', ends):.1f} |", flush=True)


def _run(villages, seed, kw):
    w, rows = run(villages, seed, **kw)
    return len(w.hh), rows


def trace(villages, seed, **kw):
    _, rows = run(villages, seed, **kw)
    print("| year | smiths | top smith's share | best skill | busiest smith's hours | kept by a smith | tool cost/hh/yr |")
    print("| --- | --- | --- | --- | --- | --- | --- |")
    for r in rows:
        if r['year'] in (0, 1, 2, 3, 5, 8, 12, 20, 30, 39):
            print(f"| {r['year']} | {r['smiths']} | {r['top']:.0%} | {r['skill']:.2f} | {r['hours']:.0f} | {r['served']:.0%} | "
                  f"{r['cost']:.1f} |")


if __name__ == '__main__':
    print("| arm | villages | households | smiths (yr 40) | top smith's share | best skill | busiest smith's hours | "
          "tools kept by a smith | tool cost/hh/yr, yr 1 -> 40 |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- |")
    for v in (6, 12, 24, 48):
        summary('walk counted, 1800 h', v)
    summary('walk counted, 600 h', 48, cap=600)
    for v in (12, 48):
        for cap in (600, 1800):
            summary(f'walk free, whole district, {cap} h', v, walk=0, reach=10**9, cap=cap)
    summary('walk free, whole district, 600 h, smithy x3', 48, walk=0, reach=10**9, cap=600, shop=3 * SHOP)
    print("\n## One district over time (12 villages, seed 3, walk free, 600 h)\n")
    trace(12, 3, walk=0, reach=10**9, cap=600)
