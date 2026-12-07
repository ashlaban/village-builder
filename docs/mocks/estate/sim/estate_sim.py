"""Abstract economic simulation of a "big man" estate beside a peasant village (Skärgård prototype, 5 Dec 2026).

Not game code. A yearly model in two plain units, so the numbers can be read without the game's internals:

  food-year  : the grain a household of five eats in a year (about 1,300 kg of grain; an assumption)
  game day   : the game's unit of work; 1 game day = 1 real week (design: Calendar), a game year has 48 of them

Calibration to the game (docs/design/13, "The limit on extraction"): a full tenant falls below need at a rent of 0.39 of its
grain in a median year and of 0.26 in a one-in-four bad year. So a full farm's median net yield (after seed) is
1 / (1 - 0.39) = 1.64 food-years, and a one-in-four bad year is 1 / (1 - 0.26) / 1.64 = 0.82 of the median.

Four parts, each printed and drawn to ../out/:
  A. One median year: where the grain and the work come from and go, village vs estate.
  B. Risk: who goes hungry in bad years, under three kinds of rent (game's quarter share, a third, a fixed avrad).
  C. Emergence: does a big man arise by itself from a village of equal farms through distress sales, and what stops it?
  D. The mill: what it costs, what it earns, and who it pays, owned by the village or by the big man.

Run: python3 estate_sim.py   (numpy and matplotlib)
"""
import json
import math
import os

import numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'out')
os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------------------------------------------------------------------
# Parameters. Each says where it comes from: [game] the game's design or code, [research] the research note, [guess] mine.
P = dict(
    need=1.0,  # [unit] a household of five eats one food-year
    person=0.2,  # [unit] one person's food in a year
    farm_yield=1.64,  # [game] a full farm's median net yield (calibrated above)
    sigma_common=0.25,  # [guess] the year's weather, shared by the whole district (log sd)
    sigma_own=0.12,  # [guess] a farm's own luck (log sd); together about 0.28, which gives the game's one-in-four year of 0.82
    disaster_p=0.05,  # [guess] a year in twenty the harvest fails across the district ...
    disaster_f=0.5,  # [guess] ... to half
    spoil=0.10,  # [guess] share of a store lost in a year (the game's härbre spoilage is of this order)
    farm_work=36,  # [research, guess] game days of field work a full farm needs a year (7.5 ha sown x 30 real days / 6 a game day)
    harvest_share=0.45,  # [guess] share of that work that falls in the harvest window
    worker_field_days=24,  # [guess] game days of field work one adult gives in a year beside the house, animals, wood
    landbo_days=2,  # [game] tenancy: 2 days' labour a year at the owner's harvest (design 06, Tenancy; Proposed)
    torp_days=4,  # [game] a torp owes 4 game days of work a year (Kim, 5 Dec)
    servant_cost=0.30,  # [guess] a year-round servant (legohjon): food 0.2 + clothes and wage 0.1, food-years
    hire_day=2 * 0.2 / 48,  # [guess] a hired day at harvest: twice a person's daily food, in food-years
    toll=1 / 16,  # [game] MILL.toll; [research] English 1/16-1/24, no Swedish rate found
    rent_share_game=0.25,  # [game] tenancy: a quarter of each harvest (design 06; Proposed)
    avrad=0.55,  # [research] pre-1350 rent of about a third of a median crop, fixed in kind: 0.33 x 1.64
    land_price_years=14.0,  # [research] rent / land price about 7% before 1350, so a field costs 14 years of its rent
)

rng0 = np.random.default_rng(20261205)


def weather(rng, years):
    """The district's year factor: lognormal with mean-free log, and a disaster now and then."""
    w = np.exp(rng.normal(0, P['sigma_common'], years))
    w[rng.random(years) < P['disaster_p']] *= P['disaster_f']
    return w


# ---------------------------------------------------------------------------------------------------------------------------
# A. One median year.
def part_a():
    Y = P['farm_yield']
    # The estate: a seat with a demesne of two farms' land, 8 landbo farms, 3 torp, 4 landless day-labouring households.
    # The village to compare: 8 freehold farms of one farm's land each, and the same 3 torp and 4 cottars living on its outland.
    est = {}
    est['demesne yield'] = 2 * Y
    est['rents in (8 landbo, fixed avrad)'] = 8 * P['avrad']
    seat_people = 5 + 2  # the family of five, two servants (one in the house, one for the fields: see the labour below)
    est['seat eats'] = -seat_people * P['person']
    work = 2 * P['farm_work']
    family = 0.5 * P['worker_field_days']  # elite: the holder works the fields only when no one else will (design 05)
    landbo = 8 * P['landbo_days']
    torp = 3 * P['torp_days']
    n_serv = int((work - family - landbo - torp) // P['worker_field_days'])  # whole servants for the steady work
    servants = n_serv * P['worker_field_days']
    gap = max(0.0, work - family - landbo - torp - servants)
    est['servants paid (2, beyond food)'] = -2 * (P['servant_cost'] - P['person'])
    est['harvest hire'] = -gap * P['hire_day']
    est['hospitality and service (guess)'] = -0.6  # guests, feasts, a horse and gear for service: [research] gästning, rusttjänst
    surplus = sum(est.values())
    labour = dict(need=work, family=family, landbo=landbo, torp=torp, servants=servants, hired=gap)
    landbo_left = Y - P['avrad'] - P['need']
    free_left = Y - P['need']
    torp_yield = 0.6 * Y * 0.5  # a torp: half a farm's land at 0.6 of its soil (outland), [guess]
    torp_left = torp_yield - 0.7 * P['need'] + 0  # a small household of 3-4; its rent is work only
    res = dict(estate=est, estate_surplus=surplus, labour=labour, landbo_left=landbo_left, freeholder_left=free_left,
               torp_left=torp_left)
    # The same land as a village: 10 farms' land (8 + the 2 of the demesne) as 10 freeholds.
    res['village_total_surplus'] = 10 * free_left
    res['estate_total_surplus'] = surplus + 8 * landbo_left
    res['big_man_share_of_surplus'] = surplus / res['estate_total_surplus']
    return res


# ---------------------------------------------------------------------------------------------------------------------------
# B. Risk: hunger years by rent form. A household keeps a store (carried over, spoiling); it is hungry in a year its store
# and harvest cannot cover its need. Who bears the bad year: under a share both sides do, under a fixed avrad the tenant does.
def part_b(runs=2000, years=30):
    out = {}
    forms = {
        'freeholder (no rent)': lambda y: 0.0,
        "tenant, game's quarter share": lambda y: P['rent_share_game'] * y,
        'tenant, a third share': lambda y: y / 3,
        'tenant, fixed avrad (a third of a median crop)': lambda y: P['avrad'],
        'tenant, avrad remitted in a failed year': lambda y: P['avrad'] if y > 0.7 * P['farm_yield'] else 0.0,
    }
    rng = np.random.default_rng(7)
    W = np.stack([weather(rng, years) for _ in range(runs)])
    own = np.exp(rng.normal(0, P['sigma_own'], (runs, years)))
    Yall = P['farm_yield'] * W * own
    for name, rent in forms.items():
        hungry = 0
        deep = 0
        lord_income = []
        for r in range(runs):
            store = 0.5
            inc = []
            for t in range(years):
                y = Yall[r, t]
                pay = rent(y)
                inc.append(pay)
                store = store * (1 - P['spoil']) + y - pay - P['need']
                if store < 0:
                    hungry += 1
                    if store < -0.25:
                        deep += 1
                    store = 0.0
                store = min(store, 1.5)
            lord_income.append(inc)
        li = np.array(lord_income)
        out[name] = dict(hungry_years_per_century=100 * hungry / (runs * years),
                         deep_hunger_per_century=100 * deep / (runs * years),
                         rent_mean=float(li.mean()), rent_cv=float(li.std() / li.mean()) if li.mean() else 0.0)
    return out


# ---------------------------------------------------------------------------------------------------------------------------
# C. Emergence. Twelve households, each owning one farm of 4 fields. Each year each field gives its yield to whoever works it
# (its old family, who stays on as tenant when a field is sold: design 06, Foreclosure), less rent to the owner. A household
# whose store runs out sells its least field to the household with the largest store that can pay (14 years of the field's
# rent). A household with more than 1.5 years in store spends the rest on standing (feasts, gifts, building: not modelled
# further). Every 30 years (staggered) the holder dies: the heir keeps the farm and pays brothers and sisters their shares
# (2 to a son, 1 to a daughter) of the wealth, first from the store, then in fields, which go with the sibling who marries
# into another household of the village. Variants switch the brakes on and off.
FIELDS_PER_FARM = 4


def emergence(rng, years=150, n=12, rent=0.25, kin_first=False, seat_whole=False, homogamy=False, spend_cap=3.0,
              portions=True, plague_at=None, misfortune=0.03, yield_scale=1.0):
    F = n * FIELDS_PER_FARM
    owner = np.repeat(np.arange(n), FIELDS_PER_FARM)
    worker = owner.copy()
    soil = rng.uniform(0.9, 1.1, n).repeat(FIELDS_PER_FARM)
    seat = owner.copy()  # whose seat a field is (its farm of origin): a seat stays with the family that works it
    need = rng.uniform(0.85, 1.15, n)
    store = np.full(n, 0.5)
    kin = [set([i]) for i in range(n)]
    death = rng.integers(0, 30, n)
    W = weather(rng, years)
    top_share, gini, elite = [], [], []
    fy = yield_scale * P['farm_yield'] / FIELDS_PER_FARM
    sales = 0
    phase = rng.uniform(0, 2 * math.pi, n)
    for t in range(years):
        # the household's life cycle: many small children and few hands for some years of each generation (+-25%), and now and
        # then a misfortune (a fire, an illness, a fine at the ting) that costs half a year's food
        need_t = need * (1 + 0.25 * np.sin(phase + 2 * math.pi * t / 30)) + 0.5 * (rng.random(n) < misfortune)
        own_luck = np.exp(rng.normal(0, P['sigma_own'], n))
        yf = fy * soil * W[t] * own_luck[worker]
        if plague_at is not None and plague_at <= t < plague_at + 3:
            yf *= 0.7
        rentpay = np.where(owner != worker, rent * yf, 0.0)
        np.add.at(store, worker, yf - rentpay)
        np.add.at(store, owner, rentpay)
        store -= need_t
        store *= np.where(store > 0, 1 - P['spoil'], 1)
        # distress sales
        for h in np.argsort(store):
            while store[h] < 0:
                mine = np.where(owner == h)[0]
                if len(mine) == 0:
                    break
                f = mine[np.argmin(soil[mine])]
                price = P['land_price_years'] * rent * fy * soil[f]
                buyers = [b for b in range(n) if b != h and store[b] - price > 0.5]
                if kin_first:
                    kb = [b for b in buyers if b in kin[h]]
                    buyers = kb or buyers
                if not buyers:
                    break
                b = max(buyers, key=lambda b: store[b])
                store[b] -= price
                store[h] += price
                owner[f] = b
                sales += 1
            if store[h] < 0:
                store[h] = 0.0  # hunger: counted in B, here only its land matters
        # spending on standing
        store = np.minimum(store, spend_cap)
        # handovers
        for h in range(n):
            if (t - death[h]) % 30 != 0 or t == 0:
                continue
            sons, daughters = rng.poisson(1.2), rng.poisson(1.2)
            if sons + daughters <= 1 or not portions:
                continue
            heir_shares = 2 if sons else 1
            total = 2 * sons + daughters
            out_share = 1 - heir_shares / total
            mine = np.where(owner == h)[0]
            land_val = sum(P['land_price_years'] * rent * fy * soil[f] for f in mine)
            owed = out_share * (land_val + max(store[h], 0))
            paid = min(owed, max(store[h], 0))
            store[h] -= paid
            owed -= paid
            # the rest in fields; the seat last (or never, under seat_whole)
            order = sorted(mine, key=lambda f: (seat[f] == h, soil[f]))
            for f in order:
                if owed <= 0:
                    break
                if seat_whole and seat[f] == h:
                    continue
                if homogamy:
                    wealth = np.array([np.sum(owner == j) for j in range(n)])
                    cands = [j for j in range(n) if j != h]
                    j = min(cands, key=lambda j: abs(wealth[j] - wealth[h]) + rng.random() * 0.5)
                else:
                    j = int(rng.choice([j for j in range(n) if j != h]))
                owner[f] = j
                kin[h].add(j)
                kin[j].add(h)
                owed -= P['land_price_years'] * rent * fy * soil[f]
        counts = np.bincount(owner, minlength=n)
        top_share.append(counts.max() / F)
        s = np.sort(counts)
        gini.append(float((2 * np.arange(1, n + 1) - n - 1).dot(s) / (n * s.sum())))
        income_others = np.zeros(n)
        np.add.at(income_others, owner, np.where(owner != worker, rent * fy * soil, 0.0))
        elite.append(int(np.sum(income_others >= 1.25 * need)))
    return np.array(top_share), np.array(gini), np.array(elite), sales


def part_c(runs=300):
    variants = {
        'no brakes (no portions, no kin right)': dict(portions=False),
        "portions to siblings (proposed brake), random marriages": dict(),
        '+ kin buy first (bördsrätt)': dict(kin_first=True),
        '+ seat kept whole, others in portions': dict(seat_whole=True),
        '+ rich marry rich': dict(homogamy=True),
        'rent a third, rich marry rich, seat whole': dict(rent=1 / 3, homogamy=True, seat_whole=True),
        'surplus kept (no spending on standing)': dict(spend_cap=1e9),
        'harder land: yields 0.8 of the game\'s': dict(yield_scale=0.8),
        'harder land, rich marry rich, kin first': dict(yield_scale=0.8, homogamy=True, kin_first=True),
    }
    res = {}
    for name, kw in variants.items():
        rng = np.random.default_rng(11)
        tops, ginis, elites, sales = [], [], [], []
        for _ in range(runs):
            a, g, e, sl = emergence(rng, **kw)
            sales.append(sl)
            tops.append(a)
            ginis.append(g)
            elites.append(e)
        tops, ginis, elites = np.array(tops), np.array(ginis), np.array(elites)
        res[name] = dict(
            top_share=np.median(tops, 0).tolist(), gini=np.median(ginis, 0).tolist(),
            top_share_q=[np.quantile(tops, 0.25, 0).tolist(), np.quantile(tops, 0.75, 0).tolist()],
            p_big_man_100=float(np.mean(tops[:, 99] >= 2 / 12)),  # one household owns two farms' land or more
            p_big_man_150=float(np.mean(tops[:, 149] >= 2 / 12)),
            elite_150=float(np.mean(elites[:, 149])),
            sales_per_century=float(np.mean(sales)) / 1.5,
        )
    return res


# ---------------------------------------------------------------------------------------------------------------------------
# D. The mill. Cost from the game's MILL (130 hours of raising and hewing at ~10 hours a worker a game day, plus 10 stone,
# 20 timber, 1 iron); gain: the toll, and the quern work it saves (research: about 2 hours a day a family, ~10% of a household's
# work). Owned by the village (game today: toll only from other villages' households) or by the big man (toll from everyone).
def part_d():
    build_days = (100 + 30) / 10  # worker game days
    material_days = (10 + 20) * 0.5  # [guess] half a worker game day to quarry, fell and carry a load
    cost_days = build_days + material_days
    cost_food = cost_days * P['hire_day']  # valued as hired days
    rows = {}
    for name, own_hh, other_hh in [('village mill, 8 farms; 6 households of a neighbour grind there', 8, 6),
                                   ("big man's mill; seat, 8 landbo, 3 torp, 4 cottars, 6 neighbours", 0, 2 + 8 + 3 * 0.7 + 4 * 0.6 + 6)]:
        toll = other_hh * P['need'] * P['toll']
        saved_days = (own_hh + other_hh) * 0.10 * 48 * 1.0  # one worker's tenth, game days a year, across all users
        rows[name] = dict(cost_worker_days=cost_days, cost_food_years=cost_food, toll_food_years=toll,
                          payback_years=cost_food / toll if toll else math.inf, quern_days_saved=saved_days)
    return rows


def main():
    res = dict(params=P, A=part_a(), B=part_b(), D=part_d())
    res['C'] = part_c()
    with open(os.path.join(OUT, 'results.json'), 'w') as f:
        json.dump(res, f, indent=1)
    A = res['A']
    print('A. One median year (food-years)')
    for k, v in A['estate'].items():
        print(f'   {k:45s} {v:6.2f}')
    print(f"   {'big man surplus':45s} {A['estate_surplus']:6.2f}")
    print('   labour (game days):', {k: round(v, 1) for k, v in A['labour'].items()})
    print(f"   left after need: freeholder {A['freeholder_left']:.2f}, landbo {A['landbo_left']:.2f}, torp {A['torp_left']:.2f}")
    print(f"   whole surplus: village {A['village_total_surplus']:.2f}, estate {A['estate_total_surplus']:.2f};"
          f" big man's share {A['big_man_share_of_surplus']:.0%}")
    print('B. Hunger by rent form (per century)')
    for k, v in res['B'].items():
        print(f"   {k:48s} hungry {v['hungry_years_per_century']:5.1f}  deep {v['deep_hunger_per_century']:4.1f}"
              f"  rent {v['rent_mean']:.2f} cv {v['rent_cv']:.2f}")
    print('C. Emergence over 150 years (12 farms)')
    for k, v in res['C'].items():
        print(f"   {k:48s} top share y150 {v['top_share'][149]:.2f}  P(big man) y100 {v['p_big_man_100']:.0%}"
              f" y150 {v['p_big_man_150']:.0%}  elite {v['elite_150']:.1f}  gini {v['gini'][149]:.2f}  sales/c {v['sales_per_century']:.1f}")
    print('D. Mill')
    for k, v in res['D'].items():
        print('  ', k, {a: round(b, 2) for a, b in v.items()})
    charts(res)


def charts(res):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    ink, muted, grid = '#2b2a27', '#77736b', '#e6e2d8'
    pal = ['#2f6f8f', '#c2703d', '#5b8a4a', '#8a5a9e', '#b0484f', '#6b7a8f', '#a08a3c', '#3c9a9a', '#444444']
    plt.rcParams.update({'font.size': 11, 'axes.edgecolor': muted, 'axes.labelcolor': ink, 'xtick.color': muted,
                         'ytick.color': muted, 'axes.spines.top': False, 'axes.spines.right': False})
    # C: top holder's share of land, median of runs
    fig, ax = plt.subplots(figsize=(9, 5), dpi=150)
    show = ['no brakes (no portions, no kin right)', "portions to siblings (proposed brake), random marriages", '+ seat kept whole, others in portions',
            '+ rich marry rich', "harder land: yields 0.8 of the game's", 'harder land, rich marry rich, kin first']
    for (k, v), c in zip([(k, res['C'][k]) for k in show], pal):
        ax.plot(np.arange(1, 151), np.array(v['top_share']) * 12, color=c, lw=2, label=k)
    ax.axhline(2, color=muted, ls='--', lw=1)
    ax.text(2, 2.05, 'two farms: a big man', color=muted, fontsize=9)
    ax.set_xlabel('years')
    ax.set_ylabel("largest holding, in farms (median of 300 runs)")
    ax.grid(axis='y', color=grid)
    ax.legend(frameon=False, fontsize=8.5, loc='upper left')
    ax.set_title('Does a big man arise by himself in a village of 12 equal farms?', loc='left', color=ink)
    fig.tight_layout()
    fig.savefig(os.path.join(OUT, 'C-emergence.png'))
    # B: hunger by rent form
    fig, ax = plt.subplots(figsize=(9, 3.6), dpi=150)
    names = list(res['B'].keys())
    vals = [res['B'][k]['hungry_years_per_century'] for k in names]
    deep = [res['B'][k]['deep_hunger_per_century'] for k in names]
    ys = np.arange(len(names))[::-1]
    ax.barh(ys, vals, color=pal[0], label='short of food')
    ax.barh(ys, deep, color=pal[4], label='badly short (a quarter of a year or more)')
    for y, v in zip(ys, vals):
        ax.text(v + 0.5, y, f'{v:.0f}', va='center', color=ink, fontsize=9)
    ax.set_yticks(ys, names)
    ax.set_xlabel('years in a century a household goes short')
    ax.legend(frameon=False, fontsize=9, loc='lower right')
    ax.set_title('Who carries the bad years: the form of the rent decides', loc='left', color=ink)
    fig.tight_layout()
    fig.savefig(os.path.join(OUT, 'B-risk.png'))
    # A: labour on the demesne
    L = res['A']['labour']
    fig, ax = plt.subplots(figsize=(9, 2.2), dpi=150)
    left = 0
    for (k, lab), c in zip([('family', 'the family'), ('servants', 'a servant'), ('landbo', '8 landbo x 2 days'),
                            ('torp', '3 torp x 4 days'), ('hired', 'hired at harvest')], pal):
        v = L[k]
        if v <= 0:
            continue
        ax.barh(0, v, left=left, color=c)
        ax.text(left + v / 2, 0, f'{lab}\n{v:.0f}', ha='center', va='center', color='white', fontsize=8.5)
        left += v
    ax.set_xlim(0, max(left, L['need']) * 1.02)
    ax.set_yticks([])
    ax.set_xlabel('game days of field work a year on the demesne (two farms\' land)')
    ax.set_title('Who works the big man\'s own fields', loc='left', color=ink)
    fig.tight_layout()
    fig.savefig(os.path.join(OUT, 'A-labour.png'))


if __name__ == '__main__':
    main()
