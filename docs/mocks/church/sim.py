"""An abstract model of a parish's seasonal church gathering (thread "Analyse the seasonal church gathering", 5 Dec 2026).

Throwaway research code, not game code: it reads nothing of the game and nothing in it is decided. It asks one question: what does a
gathering of the whole parish, a few times a year, do that the village meeting (byastämma) and the game's existing occasions (the
season's rite on each green, the yearly gathering of villages) do not? It compares four set-ups over 40 game years and several seeds:

  today       the game as designed: a rite on each village's green three times a year, voluntary (chance 0.3 + 0.6 x piety), reach
              2 walking hours; and the yearly gathering of villages (winter days 1-3, its goers), which an island village cannot reach.
  church      one church for the parish, the rite held there three times a year, still voluntary, falling with the walk.
  obliged     the same church, attendance obliged (each adult 0.85: someone keeps the house, the sick, the newly delivered).
  obliged+    obliged four times a year, the church day once a year also a market (kyrkmässa), and a tithe of a tenth of the grain,
              a third of it given to households short of food, two thirds to the church's owner (the rich farmer who built it).

The parish is the mock's (docs/mocks/church/plan.js): Kyrkby (the rich farmer's farm and 3 crofts beside the church), Ullunda and
Almnäs on foot, Strand across the bay by boat. Walking hours are guesses read off the map. Units: a game day is a real week, a season
is 12 game days, a year 48. Run: python3 docs/mocks/church/sim.py [--seeds 10] [--years 40] [--json out.json]
"""

import argparse
import json
import math
import random
import statistics as stats

# name, households, walking hours to the church, a green of its own (for today's rites), on the main island (reaches the yearly gathering)
VILLAGES = [
    ("Kyrkby", 4, 0.2, False, True),
    ("Ullunda", 8, 2.0, True, True),
    ("Almnäs", 8, 2.5, True, True),
    ("Strand", 4, 3.0, True, False),
]
WALK = [  # walking (or rowing) hours between the villages
    [0.0, 2.0, 2.5, 3.0],
    [2.0, 0.0, 4.5, 4.0],
    [2.5, 4.5, 0.0, 5.5],
    [3.0, 4.0, 5.5, 0.0],
]
SURPLUS = ["grain", "grain", "butter", "fish"]  # what each village has over (Kyrkby: the big farm's grain)
GOODS = ["grain", "butter", "fish", "hides", "tar"]
YEAR = 48
RITE_DAYS = [1, 12 + 6, 36 + 7]  # spring 1, summer 6, winter 7 (the game's rite days; autumn has the meeting)
RITE_DAYS4 = RITE_DAYS + [24 + 12 - 1]  # a fourth, at the end of autumn, after the meeting (day 10) and the moving round (day 11)
GATHERING_DAYS = [36, 37, 38]  # winter days 1-3: the yearly gathering of villages, with its fair
SCENARIOS = ["today", "church", "obliged", "obliged+"]
PARTNERS = 8  # encounters a pawn present has at an occasion (the game's cap)
MIX = 0.2  # the floor for strangers among them (the rite's mix)


class Person:
    __slots__ = ("id", "v", "hh", "line", "male", "age", "wed", "piety", "att", "tie")

    def __init__(s, i, v, hh, line, male, age, piety, att):
        s.id, s.v, s.hh, s.line, s.male, s.age = i, v, hh, line, male, age
        s.wed, s.piety, s.att, s.tie = False, piety, att, 0.0  # tie: to the church's builder (the rite's leader there)


class Parish:
    def __init__(s, scen, seed):
        s.scen, s.r = scen, random.Random(seed)
        s.weather = random.Random(seed * 7 + 1)  # the harvests: the same years in every set-up
        s.people, s.fam, s.next = [], {}, 0
        s.hh_village, s.hh_line = [], []
        s.related = [0.4] * len(VILLAGES)  # chance that a partner of one's own village is too near kin (rises with in-marriage)
        s.in_marr = [[] for _ in VILLAGES]  # per village: 1 for an in-village marriage, 0 for one across, last 20 years
        att0 = [0.3, 0.5, 0.6, 0.8]  # each village's lean on some contested key (the culture's attitudes), to see them drift
        for v, (_, nh, *_rest) in enumerate(VILLAGES):
            for _ in range(nh):
                h = len(s.hh_village)
                s.hh_village.append(v)
                s.hh_line.append(h)
                for _ in range(s.r.randint(3, 4)):
                    s.add(v, h, h, s.r.randint(16, 55), att0[v])
        s.builder = s.people[0]  # the rich farmer: the first adult of Kyrkby's first household
        s.builder.piety, s.builder.att = 0.9, 0.5
        s.grain = [30.0] * len(s.hh_village)
        s.log = {"wed": 0, "wed_across": 0, "unwed30": 0, "reach30": 0, "hungry": 0, "deals": 0, "needs": 0, "hours": 0.0, "adultyrs": 0}

    def add(s, v, h, line, age, att):
        p = Person(s.next, v, h, line, s.r.random() < 0.5, age, s.r.random(), min(1, max(0, att + s.r.gauss(0, 0.08))))
        s.next += 1
        s.people.append(p)
        return p

    def adults(s):
        return [p for p in s.people if p.age >= 16]

    def f(s, a, b):
        return s.fam.get((a, b) if a < b else (b, a), 0.0)

    def meet(s, a, b, k=0.15):
        key = (a.id, b.id) if a.id < b.id else (b.id, a.id)
        s.fam[key] = min(1.0, s.fam.get(key, 0.0) + k)
        # talk pulls two attitudes a little together
        d = (b.att - a.att) * 0.02
        a.att += d
        b.att -= d

    # ---- who comes ----
    def comes_rite(s, p, host):  # today: a rite on village `host`'s green
        base = 0.3 + 0.6 * p.piety
        if p.v == host:
            return s.r.random() < base
        w = WALK[p.v][host]
        return w < 2 and s.r.random() < base * (1 - w / 2)

    def comes_church(s, p):
        if s.scen == "church":
            return s.r.random() < (0.3 + 0.6 * p.piety) * max(0.0, 1 - VILLAGES[p.v][2] / 8)
        return s.r.random() < 0.85

    def goers_gathering(s):  # the yearly gathering: its holder, the unmarried of marrying age, others by wish; islands stay home
        out = []
        for p in s.adults():
            if not VILLAGES[p.v][4]:
                continue
            holder = p is s.head(p.hh)
            if holder or (not p.wed and 16 <= p.age <= 35) or s.r.random() < 0.25:
                out.append(p)
        return out

    def head(s, h):
        best = None
        for p in s.people:
            if p.hh == h and p.age >= 16 and (best is None or p.age > best.age):
                best = p
        return best

    # ---- an occasion: who came meet, hear the leader, deal ----
    def occasion(s, present, leader, days=1, market=False, hours=0.0):
        if len(present) < 2:
            return
        for _ in range(days):
            for p in present:
                for _ in range(PARTNERS):
                    q = present[s.r.randrange(len(present))]
                    if q is p:
                        continue
                    # the mix: familiar faces first, a floor for strangers
                    if q.v != p.v and s.r.random() > MIX + s.f(p.id, q.id):
                        continue
                    s.meet(p, q)
        if leader is not None:
            for p in present:
                if p is not leader:
                    p.att += (leader.att - p.att) * 0.03
                    if leader is s.builder:
                        p.tie = min(1.0, p.tie + 0.25)
        for p in present:
            s.log["hours"] += hours + 2 * (VILLAGES[p.v][2] if s.scen != "today" else 0)
        # dealing: each household present meets its needs from a household of another village present that has the good over
        hhs = {p.hh for p in present}
        have = {}
        for h in hhs:
            have.setdefault(SURPLUS[s.hh_village[h]], set()).add(s.hh_village[h])
        for h in hhs:
            for g in s.needs[h]:
                if g in s.met[h]:
                    continue
                if any(v != s.hh_village[h] for v in have.get(g, ())) and (market or s.r.random() < 0.5):
                    s.met[h].add(g)
                    s.log["deals"] += 1

    def year(s, y):
        r = s.r
        # the church stays with the rich farmer's farm: its head now leads there (the builder's heir after him)
        h0 = s.head(0)
        if h0 is not None and h0 is not s.builder:
            h0.piety = max(h0.piety, 0.7)
            s.builder = h0
        # each household needs one or two goods it does not make; met only by dealing at a gathering (the game's markets ride on them)
        s.needs = {h: set(r.sample([g for g in GOODS if g != SURPLUS[s.hh_village[h]]], r.randint(1, 2))) for h in range(len(s.hh_village))}
        s.met = {h: set() for h in s.needs}
        for h in s.needs:
            s.log["needs"] += len(s.needs[h])
        days = RITE_DAYS4 if s.scen == "obliged+" else RITE_DAYS
        for d in range(YEAR):
            if d in days:
                if s.scen == "today":
                    for v, vill in enumerate(VILLAGES):
                        if not vill[3]:
                            continue
                        present = [p for p in s.adults() if s.comes_rite(p, v)]
                        leader = max((p for p in present if p.v == v), key=lambda p: p.piety, default=None)
                        s.occasion(present, leader, hours=2)
                else:
                    present = [p for p in s.adults() if s.comes_church(p)]
                    market = s.scen == "obliged+" and d == days[1]  # the church's own day (kyrkmässa): a market on the hill
                    s.occasion(present, s.builder, market=market, hours=3)
            if d == GATHERING_DAYS[0]:
                s.occasion(s.goers_gathering(), None, days=3, market=True)
            # within a village everyone knows everyone; across villages a chance meeting now and then (kin visiting, work)
            for p in s.adults():
                if r.random() < 0.004:
                    q = s.people[r.randrange(len(s.people))]
                    if q.v != p.v and q.age >= 16 and WALK[p.v][q.v] <= 3:
                        s.meet(p, q, 0.1)
                # a village pulls its own together
                p.att += (s.vmean(p.v) - p.att) * 0.01
        s.harvest()
        s.marry(y)
        s.age_on()
        for k in list(s.fam):
            s.fam[k] *= 0.85
            if s.fam[k] < 0.02:
                del s.fam[k]
        s.log["adultyrs"] += len(s.adults())

    def vmean(s, v):
        xs = [p.att for p in s.people if p.v == v and p.age >= 16]
        return sum(xs) / len(xs) if xs else 0.5

    def harvest(s):
        bad = s.weather.random() < 0.15
        tithe_pool = 0.0
        for h in range(len(s.hh_village)):
            crop = 30 * (0.5 if bad else 1.0) * s.weather.uniform(0.85, 1.15)
            if s.scen == "obliged+":
                t = crop * 0.1
                crop -= t
                tithe_pool += t
            s.grain[h] = crop
        if s.scen == "obliged+":
            poor = tithe_pool / 3
            short = [h for h in range(len(s.grain)) if s.grain[h] < 24]
            for h in short:
                s.grain[h] += poor / len(short)
            s.grain[0] += tithe_pool * 2 / 3  # the church's owner
        for h in range(len(s.grain)):
            if s.grain[h] < 24:
                s.log["hungry"] += 1

    def marry(s, y):
        free = [p for p in s.people if not p.wed and 18 <= p.age <= 35]
        s.r.shuffle(free)
        taken = set()
        for p in free:
            if p.id in taken or not p.male:
                continue
            cands = []
            for q in free:
                if q.male or q.id in taken or q.line == p.line:
                    continue
                if q.v == p.v:
                    if s.r.random() >= s.related[p.v]:
                        cands.append(q)
                elif s.f(p.id, q.id) >= 0.25:  # across villages only someone met and remembered
                    cands.append(q)
            if cands and s.r.random() < 0.5:
                q = s.r.choice(cands)
                taken |= {p.id, q.id}
                p.wed = q.wed = True
                across = q.v != p.v
                s.in_marr[p.v].append(0 if across else 1)
                if across:
                    q.v, q.hh, q.line = p.v, p.hh, p.line  # she moves to his farm
                    q.att = (q.att + s.vmean(p.v)) / 2
                if y >= 10:
                    s.log["wed"] += 1
                    s.log["wed_across"] += across
        for v in range(len(VILLAGES)):
            s.in_marr[v] = s.in_marr[v][-20:]
            if s.in_marr[v]:
                s.related[v] = min(0.9, 0.15 + 0.7 * sum(s.in_marr[v]) / len(s.in_marr[v]))

    def age_on(s):
        out = []
        for p in s.people:
            p.age += 1
            if p.age > 60:
                continue
            if p.age == 30 and not p.wed:
                s.log["unwed30"] += 1
            if p.age == 30:
                s.log["reach30"] += 1
            out.append(p)
        s.people = out
        # children come of age: each household about one a ten years per couple, so that numbers hold
        for h in range(len(s.hh_village)):
            if s.r.random() < 0.22:
                s.add(s.hh_village[h], h, s.hh_line[h], 16, s.vmean(s.hh_village[h]))

    # ---- after the years: how fast a notice spreads, and what holds the parish together ----
    def spread_days(s):
        """Game days until 90% of the parish's adults know a notice that reaches the rich farmer on a random day (a royal letter,
        a decree, banns): today it is told at his village's next rite and goes by talk; with a church it is read out there."""
        days_out = []
        A = s.adults()
        for start in range(0, YEAR, 4):
            know = {s.builder.id}
            for t in range(1, 3 * YEAR):
                d = (start + t) % YEAR
                days = RITE_DAYS4 if s.scen == "obliged+" else RITE_DAYS
                if d in days:
                    if s.scen == "today":
                        for v, vill in enumerate(VILLAGES):
                            if vill[3]:
                                present = [p for p in A if s.comes_rite(p, v)]
                                if any(p.id in know for p in present):
                                    know |= {p.id for p in present if s.r.random() < 0.5}
                    else:
                        present = [p for p in A if s.comes_church(p)]
                        if s.builder in present:
                            know |= {p.id for p in present}
                if d in GATHERING_DAYS:
                    goers = s.goers_gathering()
                    share = sum(p.id in know for p in goers) / max(1, len(goers))
                    know |= {p.id for p in goers if s.r.random() < share * 0.8}
                # by talk: within a village fast, across slowly along those who know each other
                for p in A:
                    if p.id in know:
                        continue
                    kv = sum(1 for q in A if q.v == p.v and q.id in know)
                    if kv and s.r.random() < 0.3:
                        know.add(p.id)
                        continue
                for (a, b), fv in list(s.fam.items()):
                    if (a in know) != (b in know) and s.r.random() < 0.01 * fv:
                        know |= {a, b}
                if len(know & {p.id for p in A}) >= 0.9 * len(A):
                    days_out.append(t)
                    break
            else:
                days_out.append(3 * YEAR)
        return sum(days_out) / len(days_out)

    def summary(s, years):
        A = s.adults()
        vil = {p.id: p.v for p in s.people}
        across_ties = sum(1 for (a, b), fv in s.fam.items() if fv >= 0.25 and a in vil and b in vil and vil[a] != vil[b])
        means = [s.vmean(v) for v in range(len(VILLAGES))]
        L = s.log
        return {
            "acquainted pairs across villages": across_ties,
            "marriages across villages, share": L["wed_across"] / max(1, L["wed"]),
            "unmarried at 30, share": L["unwed30"] / max(1, L["reach30"]),
            "kin-barred chance in own village (end)": sum(s.related) / len(s.related),
            "needs met by dealing, share": L["deals"] / max(1, L["needs"]),
            "hours at the season's rite or church, per adult-year": L["hours"] / max(1, L["adultyrs"]),
            "hungry household-years per 100": 100 * L["hungry"] / (years * len(s.hh_village)),
            "spread between villages' attitudes (sd)": stats.pstdev(means),
            "adults tied to the builder (tie >= 0.5), share": sum(1 for p in A if p.tie >= 0.5) / len(A),
            "days for a notice to reach 90%": s.spread_days(),
            "builder's grain over a year's need, x": s.grain[0] / 24,
        }


def run(seeds, years):
    out = {}
    for sc in SCENARIOS:
        rows = []
        for seed in range(seeds):
            P = Parish(sc, 1000 + seed)
            for y in range(years):
                P.year(y)
            rows.append(P.summary(years))
        out[sc] = {k: (stats.mean(r[k] for r in rows), stats.pstdev(r[k] for r in rows)) for k in rows[0]}
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--seeds", type=int, default=10)
    ap.add_argument("--years", type=int, default=40)
    ap.add_argument("--json")
    a = ap.parse_args()
    res = run(a.seeds, a.years)
    keys = list(res[SCENARIOS[0]])
    w = max(len(k) for k in keys)
    print(" " * w + "".join(f"{sc:>16}" for sc in SCENARIOS))
    for k in keys:
        print(k.ljust(w) + "".join(f"{res[sc][k][0]:>10.2f} ±{res[sc][k][1]:<4.2f}" for sc in SCENARIOS))
    if a.json:
        with open(a.json, "w") as fh:
            json.dump(res, fh, indent=1)
