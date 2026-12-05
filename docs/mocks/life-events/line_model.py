"""Abstract model of the life events a played line produces (Skärgård, item 7, 5 Dec 2026).

Real years, one step a year. The line is the played pawn; when it dies the eldest surviving child (any sex, grown
or not) succeeds; with no child, the line ends (variant: a sibling's child may succeed, `kin_heir`).
Parameters are the middle of the ranges in research-life-events-1100-1500.md, section 4. Everything is an assumption.

Run: python3 -I line_model.py [runs] [years]
"""
import random, sys, statistics as stats
from collections import Counter

P = dict(
    wed_f=(19, 24), wed_m=(24, 30),        # age at first marriage, uniform in range
    birth_gap=2.25,                        # mean years between births while married, wife under 42
    infant=0.25,                           # dies in the first year
    child=0.035,                           # yearly death risk age 1-9  (with infant -> ~half dead by 10)
    youth=0.006,                           # 10-19
    adult=0.018, adult_rise=0.0025,        # 20+: risk rises with age: adult + rise*(age-20)
    childbed=0.015,                        # mother's death risk per birth
    remarry=0.6,                           # a widowed head under 50 remarries within ~1-2 years
    famine=1 / 25, famine_mult=2.0,        # a real famine about once a generation: doubles risks that year
    move_share=0.7,                        # share of grown non-heir children who leave home when they marry or at 20-28
    kin_heir=False,
)

class Pawn:
    __slots__ = ('age', 'sex', 'alive', 'married', 'left', 'wed_at')
    def __init__(s, age, sex):
        s.age, s.sex, s.alive, s.married, s.left = age, sex, True, False, False
        s.wed_at = random.uniform(*(P['wed_f'] if sex == 'f' else P['wed_m']))

def risk(p, famine):
    a = p.age
    r = P['infant'] if a < 1 else P['child'] if a < 10 else P['youth'] if a < 20 else P['adult'] + P['adult_rise'] * (a - 20)
    return min(1, r * (P['famine_mult'] if famine else 1))

def run_line(years, rng_seed=None):
    if rng_seed is not None: random.seed(rng_seed)
    head = Pawn(25, random.choice('mf')); head.married = True
    spouse = Pawn(22 if head.sex == 'm' else 27, 'f' if head.sex == 'm' else 'm')
    kids, ev, heads, played_years = [], Counter(), 1, 0
    sibs = []                              # the head's living brothers and sisters (kin_heir variant)
    busy = 0                               # years with at least one event the line's screen would show
    log = []
    widowed_for = 0
    for y in range(years):
        before = sum(ev.values()) - ev['famine'] - ev['heir_minor']
        famine = random.random() < P['famine']
        if famine: ev['famine'] += 1
        mother = head if head.sex == 'f' else spouse
        # births
        if spouse and spouse.alive and mother.age < 42 and random.random() < 1 / P['birth_gap']:
            kids.append(Pawn(0, random.choice('mf'))); ev['birth'] += 1; log.append((y, 'birth'))
            if random.random() < P['childbed']:
                mother.alive = False
        # deaths of children at home
        for k in kids:
            if k.alive and not k.left and random.random() < risk(k, famine):
                k.alive = False; ev['child_death' if k.age < 15 else 'grown_child_death'] += 1
        # children marry / move out (heir = eldest surviving child stays)
        home = [k for k in kids if k.alive and not k.left]
        heir = max(home, key=lambda k: k.age) if home else None
        for k in home:
            if not k.married and k.age >= k.wed_at:
                k.married = True; ev['child_marriage'] += 1
                if k is not heir and random.random() < P['move_share']:
                    k.left = True; ev['child_moves_out'] += 1
            elif k is not heir and not k.left and 20 <= k.age and random.random() < 0.08:
                k.left = True; ev['child_leaves_service'] += 1   # service, torp, town: leaves unmarried
        # spouse death and remarriage
        if spouse and spouse.alive and random.random() < risk(spouse, famine):
            spouse.alive = False
        if spouse and not spouse.alive:
            ev['spouse_death'] += 1; spouse = None; widowed_for = 1
        if spouse is None and widowed_for:
            widowed_for += 1
            if head.age < 50 and random.random() < P['remarry'] / 1.5:
                spouse = Pawn(max(18, head.age - random.randint(0, 10)), 'f' if head.sex == 'm' else 'm')
                ev['remarriage'] += 1; widowed_for = 0
        # the played pawn
        if random.random() < risk(head, famine):
            ev['succession'] += 1
            home = [k for k in kids if k.alive]
            heir = max(home, key=lambda k: k.age) if home else None
            if heir is None and P['kin_heir']:
                alive = [k for k in sibs if k.alive]
                heir = max(alive, key=lambda k: k.age) if alive else None
                if heir is not None: ev['kin_succession'] += 1
            if heir is None:
                ev['line_ended'] += 1; played_years = y + 1; break
            ev['heir_minor'] += heir.age < 15
            head, heads = heir, heads + 1
            head.left = False
            spouse = None; widowed_for = 0
            if head.married:
                spouse = Pawn(head.age - 3 if head.sex == 'm' else head.age + 3, 'f' if head.sex == 'm' else 'm')
            sibs = [k for k in kids if k.alive and k is not heir]
            kids = []                          # the new head's own children come next; siblings leave the line's home
        for p in [head, spouse] + kids:
            if p: p.age += 1
        if not head.married and head.age >= head.wed_at:
            head.married = True; spouse = Pawn(head.age - 3, 'f' if head.sex == 'm' else 'm'); ev['own_marriage'] += 1
        played_years = y + 1
        if sum(ev.values()) - ev['famine'] - ev['heir_minor'] > before: busy += 1
    ev['busy_years'] = busy
    return ev, heads, played_years

def main(runs=2000, years=150, kin=False):
    P['kin_heir'] = kin
    print('--- kin may succeed' if kin else '--- only the head\'s children succeed')
    tot, ended, heads, yrs = Counter(), 0, [], []
    for i in range(runs):
        ev, h, py = run_line(years, i)
        tot.update(ev); ended += ev['line_ended'] > 0; heads.append(h); yrs.append(py)
    T = sum(yrs)
    print(f'{runs} lines, up to {years} real years each; mean years played {stats.mean(yrs):.0f}')
    print(f'line ended (no child alive at the head\'s death): {ended / runs:.0%}')
    print(f'heads per line: mean {stats.mean(heads):.1f}; years per head {T / sum(heads):.1f}')
    print('events per 10 real years played (= per 10 game years):')
    for k, n in sorted(tot.items(), key=lambda kv: -kv[1]):
        if k != 'busy_years': print(f'  {k:22s} {10 * n / T:5.2f}')
    print(f'years with at least one line event: {tot["busy_years"] / T:.0%}')
    line = sum(tot[k] for k in ('birth', 'child_marriage', 'child_moves_out', 'spouse_death', 'remarriage', 'succession', 'own_marriage', 'child_death', 'grown_child_death', 'child_leaves_service'))
    print(f'line events of every kind: {10 * line / T:.1f} per 10 years')

if __name__ == '__main__':
    a = [int(x) for x in sys.argv[1:3]]
    main(*a); main(*a, kin=True)
