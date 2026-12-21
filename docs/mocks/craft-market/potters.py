"""Competing potters in one district (thread "Investigate how craftsmen judge the market", 21 Dec 2026).

A throwaway model, not the game. It asks: with the game's own numbers, does the most skilled potter win most orders,
and when does a second one rise? Units: rations, game hours, hex steps. All rules Proposed.

Rules (Kim, 21 Dec): makers work to order for neighbours who lack; buyers know every maker's skill directly
(information teleports); an unserved or badly served buyer is visible to would-be makers.
Run: python3 -I potters.py  (prints the tables of results.md)
"""
import math
import random
import statistics as stats

# ---- the game's numbers (src/sim, main 3d8fdcf, and PR #1037's Proposed rows) ----
SPEED = 8            # steps a game hour on foot (sim/rules)
LAND = 0.96          # rations an hour of land work (sim/crops landRate, barley)
REACH = 27           # steps a buyer walks to a seller (sim/woodsale BUY.reach)
HALF = 400           # hours from 0 to skill 0.5 (sim/skills SKILLS.half)
FADE = 0.1           # skill lost a year unused (SKILLS.fade)
RATE = (0.6, 1.3)    # work rate at skill 0 and 1 (SKILLS.novice, master)
ODDS = ((60, 35, 5, 0, 0), (15, 45, 33, 6, 1), (2, 23, 50, 20, 5))  # sim/workmanship at skill 0, 0.5, 1
LIFE = (0.4, 1, 1.4, 2, 3)        # pot life by grade (PR #1037)
GRADE_WORTH = (0.6, 1, 1.25, 2, 4)  # custom's worth by grade (sim/norms WORKMANSHIP)
POT = 3              # custom's worth of a pot (sim/norms)
WHEEL = 0.25         # the pottery's wheel: grades as from a hand a quarter more skilled (PR #1037)
NEED = 3             # pieces a household wears out a year at sound life: a cooking pot + 2 crocks (POTS.want 8, 1/4 break)
HOME_H = 1.0         # hours a piece fired in a pit at home (POTS: 4 h for 4)
SHOP_H = 0.75        # hours a piece at the pottery (6 h for 12, plus digging clay and wood)
SHOP_COST = 16 * LAND + 6 * 1.5  # the pottery: 16 h, 2 timber, 2 stone, 2 clay (rough rations)
NONE = 40            # rations a year a household without pots loses (cooking 1.5x hours, meals 0.9)

def odds(s):
    s = max(0.0, min(1.0, s))
    a, b, t = (ODDS[0], ODDS[1], s / 0.5) if s < 0.5 else (ODDS[1], ODDS[2], (s - 0.5) / 0.5)
    return [(x + (y - x) * t) / 100 for x, y in zip(a, b)]

def life(s):  # expected life multiplier of a piece made at skill s
    return sum(p * l for p, l in zip(odds(s), LIFE))

def price(s):  # custom's opening ask by the grade expected
    return POT * sum(p * w for p, w in zip(odds(s), GRADE_WORTH))

def rate(s):
    return RATE[0] + (RATE[1] - RATE[0]) * s

def learn(s, hours, apt):
    return 1 - (1 - s) * 0.5 ** (hours * apt / HALF)

def hexd(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


class World:
    def __init__(self, villages, seed, clay_share=0.5, half=HALF, reach=REACH, cap=1800, spare=300, markup=None, walk=1.0, shop=SHOP_COST):
        r = random.Random(seed)
        self.r, self.half, self.reach, self.cap, self.spare, self.markup = r, half, reach, cap, spare, markup
        self.walk, self.shop = walk, shop
        side = 18 * math.sqrt(villages)  # villages about 18 steps apart, as the generator spaces them
        self.hh = []
        for v in range(villages):
            c = (r.uniform(0, side), r.uniform(0, side))
            clay = r.random() < clay_share
            for _ in range(r.randint(6, 10)):
                self.hh.append(dict(at=(c[0] + r.uniform(-3, 3), c[1] + r.uniform(-3, 3)), village=v, clay=clay,
                                    skill=r.uniform(0, 0.1), apt=r.uniform(0.75, 1.25),
                                    horizon=r.uniform(2, 6), maker=False, idle=0))

    def options(self, b):
        """Each way buyer b can get its pots and what it costs a year, cheapest first: (cost, maker index or 'home'/'none')."""
        out = [(NONE, 'none')]
        if b['clay']:
            s = b['skill']
            out.append((NEED / life(s) * HOME_H / rate(s) * LAND, 'home'))
        for i, m in enumerate(self.hh):
            if not m['maker'] or m is b:
                continue
            d = hexd(b['at'], m['at'])
            if d > self.reach:
                continue
            s = m['skill'] + WHEEL
            out.append((NEED / life(s) * self.price(m) + 2 * d / SPEED * LAND * self.walk, i))
        if b['maker']:
            out.append((NEED / life(b['skill'] + WHEEL) * SHOP_H / rate(b['skill']) * LAND, 'own'))
        return sorted(out, key=lambda o: o[0])

    def price(self, m):
        """A maker's price a piece: custom's ask by the grade expected, or (markup set) its own hours at the land's rate times markup."""
        if self.markup is None:
            return price(m['skill'] + WHEEL)
        return SHOP_H / rate(m['skill']) * LAND * self.markup

    def capacity(self, m):  # pieces a year: all its hours once potting pays better than the land
        return self.cap * rate(m['skill']) / SHOP_H

    def allocate(self):
        """Buyers take their cheapest way; a full maker keeps its nearest buyers and the rest go to their next way."""
        choice = {i: self.options(b) for i, b in enumerate(self.hh)}
        pick = {i: 0 for i in choice}
        while True:
            load = {}
            for i, opts in choice.items():
                o = opts[pick[i]][1]
                if isinstance(o, int):
                    load.setdefault(o, []).append(i)
            moved = False
            for m, bs in load.items():
                mk = self.hh[m]
                pieces = lambda i: NEED / life(mk['skill'] + WHEEL)
                bs.sort(key=lambda i: hexd(self.hh[i]['at'], mk['at']))
                used = 0
                for i in bs:
                    used += pieces(i)
                    if used > self.capacity(mk):
                        pick[i] += 1
                        moved = True
            if not moved:
                return {i: choice[i][pick[i]] for i in choice}, choice, pick

    def year(self):
        got, choice, pick = self.allocate()
        hours = [0.0] * len(self.hh)
        revenue = [0.0] * len(self.hh)
        sold = [0.0] * len(self.hh)
        for i, (cost, o) in got.items():
            b = self.hh[i]
            if o == 'home':
                hours[i] += NEED / life(b['skill']) * HOME_H / rate(b['skill'])
            elif o == 'own':
                hours[i] += NEED / life(b['skill'] + WHEEL) * SHOP_H / rate(b['skill'])
            elif isinstance(o, int):
                m = self.hh[o]
                n = NEED / life(m['skill'] + WHEEL)
                hours[o] += n * SHOP_H / rate(m['skill'])
                revenue[o] += n * self.price(m)
                sold[o] += n
        # skill: learnt by the year's hours, faded where unused
        for i, b in enumerate(self.hh):
            b['skill'] = learn(b['skill'], hours[i], b['apt'] * HALF / self.half) if hours[i] >= 20 else b['skill'] * (1 - FADE)
            if b['maker']:
                # the pottery is sunk: a maker keeps on while its orders pay better than the land, and quits after 2 years that do not
                b['idle'] = b['idle'] + 1 if revenue[i] <= sold[i] * SHOP_H / rate(b['skill']) * LAND else 0
                if b['idle'] >= 2:
                    b['maker'] = False  # back to the farm; the pottery stands, its skill fades
        # entry: the head that would gain most takes up the craft (one a year in the district)
        best, gain = None, 0.0
        for i, b in enumerate(self.hh):
            if b['maker'] or not b['clay']:
                continue
            s = b['skill'] + WHEEL
            orders = 0.0
            for j, c in enumerate(self.hh):
                d = hexd(c['at'], b['at'])
                if j == i or d > self.reach:
                    continue
                mine = NEED / life(s) * self.price(b) + 2 * d / SPEED * LAND * self.walk
                if mine < got[j][0]:  # cheaper than what it gets now (including waiting for a full maker)
                    orders += NEED / life(s)
            profit = orders * (self.price(b) - SHOP_H / rate(b['skill']) * LAND)
            if profit * b['horizon'] > self.shop and profit > gain:
                best, gain = i, profit
        if best is not None:
            self.hh[best]['maker'] = True
        return got, hours, revenue


def run(villages, seed, years=40, **kw):
    w = World(villages, seed, **kw)
    rows = []
    for y in range(years):
        got, hours, revenue = w.year()
        makers = [i for i, b in enumerate(w.hh) if b['maker']]
        served = [o for _, o in got.values() if isinstance(o, int)]
        top = max(served.count(m) for m in set(served)) / len(served) if served else 0
        rows.append(dict(year=y, makers=len(makers), top=top,
                         skill=max((w.hh[m]['skill'] for m in makers), default=0),
                         hours=max((hours[m] for m in makers), default=0),
                         bought=len(served) / len(w.hh),
                         home=sum(1 for _, o in got.values() if o == 'home') / len(w.hh),
                         none=sum(1 for _, o in got.values() if o == 'none') / len(w.hh),
                         cost=stats.mean(c for c, _ in got.values())))
    return w, rows


def summary(label, villages, seeds=range(1, 9), need=3, **kw):
    global NEED
    NEED = need
    ends, firsts = [], []
    for s in seeds:
        w, rows = run(villages, s, **kw)
        ends.append(rows[-1])
        firsts.append(rows[0])
    m = lambda k, rs: stats.mean(r[k] for r in rs)
    hh = stats.mean(len(World(villages, s, **kw).hh) for s in seeds)
    print(f"| {label} | {villages} | {hh:.0f} | {m('makers', ends):.1f} | {m('top', ends):.0%} | {m('skill', ends):.2f} | "
          f"{m('hours', ends):.0f} | {m('bought', ends):.0%} | {m('home', ends):.0%} | {m('none', ends):.0%} | {m('cost', firsts):.1f} -> {m('cost', ends):.1f} |")


def trace(villages, seed, **kw):
    w, rows = run(villages, seed, **kw)
    print("| year | makers | top maker's share | best skill | bought | home | none | cost/hh/yr |")
    print("| --- | --- | --- | --- | --- | --- | --- | --- |")
    for r in rows:
        if r['year'] in (0, 1, 2, 3, 5, 8, 12, 20, 30, 39):
            print(f"| {r['year']} | {r['makers']} | {r['top']:.0%} | {r['skill']:.2f} | {r['bought']:.0%} | {r['home']:.0%} | "
                  f"{r['none']:.0%} | {r['cost']:.1f} |")


if __name__ == '__main__':
    head = ("| arm | villages | households | makers (yr 40) | top maker's share of bought | best skill | busiest maker's hours | bought | fired at home | "
            "no pot | pot cost/hh/yr, yr 1 -> 40 |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |")
    print("## Base: district size\n")
    print(head)
    for v in (3, 6, 12, 24, 48):
        summary('base', v)
    print("\n## Levers (12 villages)\n")
    print(head)
    summary('base', 12)
    summary('skill twice as fast (half 200)', 12, half=200)
    summary('skill half as fast (half 800)', 12, half=800)
    summary('part-time maker (600 h)', 12, cap=600)
    summary('part-time maker (300 h)', 12, cap=300)
    summary('walk twice as far (reach 54)', 12, reach=54)
    summary('clay in 1 of 4 villages', 12, clay_share=0.25)
    summary('price = own hours x 1.5', 12, markup=1.5)
    summary('price = own hours x 1.5, 48 villages', 48, markup=1.5)
    summary('6 pots a year (pots break twice as often)', 12, need=6)
    summary('fetched at the gathering (walk free)', 12, walk=0)
    summary('pottery costs 10x (a real kiln, ~250 rations)', 12, shop=10 * SHOP_COST)
    summary('walk free + kiln 10x', 12, walk=0, shop=10 * SHOP_COST)
    summary('walk free + kiln 10x, 48 villages', 48, walk=0, shop=10 * SHOP_COST, reach=10**9)
    summary('walk free + kiln 10x + price own hours x 1.5, 48 villages', 48, walk=0, shop=10 * SHOP_COST, markup=1.5, reach=10**9)
    summary('walk free + kiln 10x + maker farms (150 h), 48 villages', 48, walk=0, shop=10 * SHOP_COST, reach=10**9, cap=150)
    summary('kiln 10x + maker farms (150 h), 48 villages, walk real', 48, shop=10 * SHOP_COST, cap=150)
    NEED = 3
    print("\n## One district over time (12 villages, seed 3)\n")
    trace(12, 3)
    print("\n## A large district where the first potter fills up (48 villages, seed 3, walk free, kiln 10x, maker farms: 150 h)\n")
    trace(48, 3, walk=0, shop=10 * SHOP_COST, reach=10**9, cap=150)
    print("\n## Does the pottery's cost decide it? (48 villages, one shared market)\n")
    print(head)
    for need, cap, x in ((3, 150, 1), (3, 150, 3), (3, 150, 10), (3, 600, 1), (3, 600, 3), (12, 600, 1), (12, 600, 10)):
        summary(f'{need} pieces, {cap} h, pottery x{x}', 48, need=need, walk=0, reach=10**9, cap=cap, shop=x * SHOP_COST)
