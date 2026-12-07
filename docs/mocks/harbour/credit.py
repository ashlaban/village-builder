"""The skipper's credit: help or debt trap? (Future ideas, natural harbour, follow-up; 5 Dec 2026). Throwaway, not game code.

The harbour sim (sim.py) under the rules Kim decided on 5 Dec: herring keeps only salted, butter keeps a year only salted (unsalted
butter keeps half as well). A skuta calls each autumn as the herring comes in while the skipper's estimate of a call covers his
voyage. Households pay for salt with what they have stored; the cases differ in what happens when they cannot.

Cases (after the research, docs/future/skipper-credit/research.md):
  cash        no credit: salt only for what the store can pay
  account     an open account carried from season to season, no interest, the skipper rolls it over (the Nordland/Bergen form)
  drift       the account, and the skipper's edge as a price drift: salt dearer by 5% for each season of catch owed, up to +30%
  tally       the drift case with a split tally stick: both sides hold the record, so no drift (the reckoning is honest)
  misfortune  the account, with the 1274 law's rule: a household whose catch failed (under 60% of its usual) owes nothing more
              this year (the season's salt is advanced free of the account's growth: the debt is frozen, not forgiven)
  limit       the account, but the skipper advances nothing more to a household that owes a season of catch or more (bound)
  loan        the game's own loan today (sim/loans): a quarter more, due at the next harvest, defaulted after two harvests unpaid,
              then paid with labour, a day for each 3 rations (Debts are paid with: labour)
Units: rations; worth by sim/norms (salt 2 a measure, keeping food 1.5 a ration). A "season of catch" is a household's usual
autumn herring and butter worth, the research's yardstick (Shetland 1866-71: a third of fishers in debt, the typical debt half to
two-thirds of a year's catch, a year's the chronic, three years' hopeless).
"""
import numpy as np, sys

YEARS, SEEDS = 40, 200
NEED = 130.0
SALT_PER = dict(fish=0.25, meat=0.10, butter=0.05)
SALT_W, FOOD_W = 2.0, 1.5
VOYAGE = 120.0
RESERVE = 30.0       # rations a household keeps back before it repays
STORE_LOSS = 0.3


def run(case, seed, H=15):
    r = np.random.default_rng(seed)
    boats = (np.arange(H) % 5) < 3
    effort = np.where(boats, 1.0, 0.4)
    K = 800.0 * H; stock = K
    store = np.full(H, 40.0); debt = np.zeros(H); owed_days = np.zeros(H); age = np.zeros(H)
    usual = np.full(H, 100.0)                  # running mean of a household's autumn herring+butter, rations
    est, alive = 2 * VOYAGE, True
    o = dict(hunger=np.zeros(H), rot=0.0, bound=0.0, hopeless=0.0, indebted=0.0, debt_seasons=0.0, labour=0.0, calls=0.0, edge=0.0, repaid=0.0)
    for y in range(YEARS):
        w = r.lognormal(0, 0.3)
        fish = effort * 0.125 * (stock / H) * w * r.lognormal(0, 0.3, H)
        stock = max(100.0, stock + 0.4 * stock * (1 - stock / K) - fish.sum())
        meat = 45 * r.lognormal(0, 0.2, H) * w
        butter = 30 * r.lognormal(0, 0.2, H) * (0.7 + 0.3 * w)
        if case == 'loan':                     # days owed are worked off for the creditor: a day's work (3 rations) less at home
            fish *= 1 - np.minimum(0.5, owed_days * 3 / 150)
            o['labour'] += owed_days.sum() / H; owed_days[:] = 0
        need = SALT_PER['fish'] * fish + SALT_PER['meat'] * meat + SALT_PER['butter'] * butter
        salt = np.full(H, 10.0 / H)
        calls = alive or r.random() < 0.2
        got = 0.0                              # goods the skipper takes home this call, rations' worth
        if calls:
            o['calls'] += 1
            for h in range(H):
                bound = debt[h] / (usual[h] * FOOD_W)
                price = SALT_W * 1.10 * (1 + (min(0.30, 0.05 * bound) if case == 'drift' else 0))
                failed = fish[h] + butter[h] < 0.6 * usual[h]
                cost = max(0.0, need[h] - salt[h]) * price
                cash = min(cost, store[h] * FOOD_W)
                store[h] -= cash / FOOD_W; got += cash
                rest = cost - cash
                if case == 'limit' and debt[h] >= usual[h] * FOOD_W:
                    rest = 0.0
                if case != 'cash' and rest > 0:
                    if case == 'misfortune' and failed:
                        pass                   # advanced, and the account is frozen this year: it does not grow
                    else:
                        debt[h] += rest * (1.25 if case == 'loan' else 1.0)
                    o['edge'] += rest * (price / (SALT_W * 1.10) - 1)
                    bought = cost
                else:
                    bought = cash
                salt[h] += bought / price
                o['edge'] += cash * (price / (SALT_W * 1.10) - 1)
        # keeping
        s = salt.copy()
        sf = np.minimum(fish, s / SALT_PER['fish']); s -= sf * SALT_PER['fish']
        sm = np.minimum(meat, s / SALT_PER['meat']); s -= sm * SALT_PER['meat']
        sb = np.minimum(butter, s / SALT_PER['butter'])
        fresh = np.minimum(fish - sf, 0.3 * NEED)
        o['rot'] += (fish - sf - fresh).sum() / H
        kept = sf + meat + sb + 0.5 * (butter - sb) + fresh
        gap = NEED - kept
        hunger = np.clip(gap, 0, None)
        cover = np.minimum(hunger, store); store -= cover; hunger -= cover
        o['hunger'] += hunger
        store = store * (1 - STORE_LOSS) + np.clip(-gap, 0, None)
        # repayment at the call, from what lies over a reserve
        if calls and case != 'cash':
            pay = np.minimum(debt, np.clip(store - RESERVE, 0, None) * FOOD_W)
            debt -= pay; store -= pay / FOOD_W; got += pay.sum()
            if case == 'loan':
                age = np.where(debt > 1, age + 1, 0)
                dflt = age >= 2
                owed_days += np.where(dflt, debt / 3, 0); debt = np.where(dflt, 0, debt); age = np.where(dflt, 0, age)
        if calls:
            est = 0.7 * est + 0.3 * got
            alive = est > VOYAGE
        usual = 0.8 * usual + 0.2 * (fish + butter)
        seasons = debt / (usual * FOOD_W)
        o['indebted'] += (seasons > 0.05).mean(); o['bound'] += (seasons >= 1).mean(); o['hopeless'] += (seasons >= 3).mean()
        o['repaid'] += got
        o['debt_seasons'] += seasons[seasons > 0.05].mean() if (seasons > 0.05).any() else 0
    res = {k: (v / YEARS if k != 'hunger' else None) for k, v in o.items()}
    hy = o['hunger'] / YEARS
    res['hunger'] = hy.mean(); res['hunger_boatless'] = hy[~boats].mean(); res['hunger_boats'] = hy[boats].mean()
    res['labour'] = o['labour'] / YEARS
    res['repaid'] = o['repaid'] / YEARS / H
    return res


CASES = ['cash', 'account', 'limit', 'drift', 'tally', 'misfortune', 'loan']
COLS = [('hunger', 'Food short, rations a hh-year', '{:.1f}'), ('hunger_boatless', 'of which: households without a boat', '{:.1f}'),
        ('rot', 'Herring rotted', '{:.0f}'), ('indebted', 'Households in debt', '{:.0%}'), ('debt_seasons', 'Debt of those, seasons of catch', '{:.2f}'),
        ('bound', 'Bound (a season or more)', '{:.0%}'), ('hopeless', 'Hopeless (3 seasons or more)', '{:.0%}'),
        ('calls', 'Calls kept (share of years)', '{:.0%}'), ('repaid', "Goods the skipper takes home, rations' worth a hh-year", '{:.0f}'), ('edge', "Of which his price drift (on the books)", '{:.1f}'), ('labour', 'Labour days owed a hh-year', '{:.1f}')]

if __name__ == '__main__':
    for H in (15, 5):
        print(f'\n### {H} households dealing at the harbour (salted keeping, 200 seeds x 40 game years)\n')
        print('| Case | ' + ' | '.join(c[1] for c in COLS) + ' |'); print('|' + '---|' * (len(COLS) + 1))
        for c in CASES:
            rs = [run(c, s, H) for s in range(SEEDS)]
            m = {k: float(np.mean([x[k] for x in rs])) for k in rs[0]}
            print(f'| {c} | ' + ' | '.join(f.format(m[k]) for k, _, f in COLS) + ' |')
