"""Island skins: wanted, or sent away? (Future ideas, natural harbour, second follow-up; 5 Dec 2026). Throwaway, not game code.

Kim's doubt (5 Dec): "I think there will be little driving demand" for luxurious skins on an island. The research
(docs/future/island-skins/research.md) says islanders were skin SOURCES: winter squirrel and marten, and seals for skin and train
oil, went out as tax and trade; the fine furs were worn by outsiders (court, clergy, bailiff, town). This sim puts both readings on
the harbour of the credit sim (credit.py: herring keeps only salted, a skuta calls while his estimate of a call covers his voyage).

Cases:
  cash        credit.py's cash case: no skins at all (the baseline)
  import      Kim's first reading: the skuta also brings fine skins. A household buys a fur trim (a collar or a lining's edge, 20
              squirrel at the town price and the skipper's markup: 30 rations' worth) when what it holds over a reserve pays for it
              after salt; a mantle (300 skins: 450) the same way. Nothing else changes: measures the demand.
  export      the research's reading: every household hunts squirrel in winter (mean 40 skins, the skipper pays half a ration each),
              households with a boat also take 2 seals in late winter (skin and oil: 10 rations' worth each at the skuta); the
              pelts are sold at the call before salt is bought
  export+tax  the export case with a yearly due in skins to the bailiff (the bow tax at the scale of the 1500s northern due: 15
              squirrel a household) taken before the call
  account     credit.py's account (no skins), for comparison
  export+acc  the export case with the skipper's open account
  keep        the export case, but a household keeps its pelts back until it has 300 (a mantle, its thing of worth) once its salt
              is paid: how long a mantle takes, and what keeping it back costs in food
Units: rations; worth by sim/norms (salt 2 a measure, keeping food 1.5 a ration). The squirrel's worth is an inference: 1 marten =
40 squirrel = 34 kg dried fish (Kemi tax, 1500s), a squirrel half a day's wage (1930s), a day's labour 3 rations in the game.
"""
import numpy as np

YEARS, SEEDS = 40, 200
NEED = 130.0
SALT_PER = dict(fish=0.25, meat=0.10, butter=0.05)
SALT_W, FOOD_W = 2.0, 1.5
VOYAGE = 120.0
RESERVE = 30.0
STORE_LOSS = 0.3
SQ_PRICE, SEAL_PRICE = 0.5, 10.0   # what the skipper pays at the island, rations' worth
SQ_MEAN, SEALS = 40, 2
TRIM, MANTLE = 30.0, 450.0         # fine fur the skipper offers, rations' worth
TAX = 15                           # squirrel a household a year to the bailiff
SQ_DAY, SEAL_DAYS = 8, 3           # squirrel a hunter takes in a game day; game days a seal costs


def run(case, seed, H=15):
    r = np.random.default_rng(seed)
    boats = (np.arange(H) % 5) < 3
    effort = np.where(boats, 1.0, 0.4)
    K = 800.0 * H; stock = K
    store = np.full(H, 40.0); debt = np.zeros(H); kept_sq = np.zeros(H)
    usual = np.full(H, 100.0)
    est, alive = 2 * VOYAGE, True
    exp = case.startswith('export') or case == 'keep'
    acc = case in ('account', 'export+acc')
    o = dict(hunger=np.zeros(H), calls=0.0, got=0.0, got_skins=0.0, bound=0.0, trim=0.0, mantle=0.0, days=0.0, mantles=0.0, taxed=0.0)
    first_mantle = np.full(H, np.nan)
    for y in range(YEARS):
        w = r.lognormal(0, 0.3)
        fish = effort * 0.125 * (stock / H) * w * r.lognormal(0, 0.3, H)
        stock = max(100.0, stock + 0.4 * stock * (1 - stock / K) - fish.sum())
        meat = 45 * r.lognormal(0, 0.2, H) * w
        butter = 30 * r.lognormal(0, 0.2, H) * (0.7 + 0.3 * w)
        sq = r.poisson(SQ_MEAN * r.lognormal(0, 0.4), H) if exp else np.zeros(H)   # a good or bad squirrel winter for all
        seals = r.poisson(SEALS, H) * boats if exp else np.zeros(H)
        o['days'] += (sq / SQ_DAY + seals * SEAL_DAYS).mean()
        if case == 'export+tax':
            t = np.minimum(sq, TAX); sq = sq - t; o['taxed'] += t.mean()
        need = SALT_PER['fish'] * fish + SALT_PER['meat'] * meat + SALT_PER['butter'] * butter
        salt = np.full(H, 10.0 / H)
        calls = alive or r.random() < 0.2
        got = 0.0
        if calls:
            o['calls'] += 1
            price = SALT_W * 1.10
            for h in range(H):
                cost = max(0.0, need[h] - salt[h]) * price
                skins = sq[h] * SQ_PRICE + seals[h] * SEAL_PRICE
                if case == 'keep':                       # seals and what the salt needs go; the rest of the squirrel kept back
                    sell_sq = min(sq[h], max(0.0, cost - seals[h] * SEAL_PRICE) / SQ_PRICE)
                    kept_sq[h] += sq[h] - sell_sq
                    skins = sell_sq * SQ_PRICE + seals[h] * SEAL_PRICE
                pay_sk = min(cost, skins); got += skins; o['got_skins'] += skins
                store[h] += (skins - pay_sk) / FOOD_W   # pelts beyond the salt buy food/goods worth
                cost -= pay_sk
                cash = min(cost, store[h] * FOOD_W)
                store[h] -= cash / FOOD_W; got += cash
                rest = cost - cash
                if acc and rest > 0:
                    debt[h] += rest; bought = cost
                else:
                    bought = cash
                salt[h] += bought / price + pay_sk / price
                over = (store[h] - RESERVE) * FOOD_W   # the offer of fine fur, after salt
                o['trim'] += over >= TRIM; o['mantle'] += over >= MANTLE
        elif case == 'keep':
            kept_sq += sq
        if case == 'keep':
            done = kept_sq >= 300
            first_mantle = np.where(done & np.isnan(first_mantle), y + 1, first_mantle)
            o['mantles'] += done.sum(); kept_sq = np.where(done, kept_sq - 300, kept_sq)
        s = salt.copy()
        sf = np.minimum(fish, s / SALT_PER['fish']); s -= sf * SALT_PER['fish']
        sm = np.minimum(meat, s / SALT_PER['meat']); s -= sm * SALT_PER['meat']
        sb = np.minimum(butter, s / SALT_PER['butter'])
        fresh = np.minimum(fish - sf, 0.3 * NEED)
        kept = sf + meat + sb + 0.5 * (butter - sb) + fresh
        gap = NEED - kept
        hunger = np.clip(gap, 0, None)
        cover = np.minimum(hunger, store); store -= cover; hunger -= cover
        o['hunger'] += hunger
        store = store * (1 - STORE_LOSS) + np.clip(-gap, 0, None)
        if calls and acc:
            pay = np.minimum(debt, np.clip(store - RESERVE, 0, None) * FOOD_W)
            debt -= pay; store -= pay / FOOD_W; got += pay.sum()
        if calls:
            est = 0.7 * est + 0.3 * got
            alive = est > VOYAGE
        usual = 0.8 * usual + 0.2 * (fish + butter)
        o['bound'] += (debt / (usual * FOOD_W) >= 1).mean()
        o['got'] += got
    res = {k: (v / YEARS if k != 'hunger' else None) for k, v in o.items()}
    res['hunger'] = (o['hunger'] / YEARS).mean()
    res['got'] = o['got'] / YEARS / H; res['got_skins'] = o['got_skins'] / YEARS / H
    n = max(1.0, o['calls'] * H)
    res['trim'] = o['trim'] / n; res['mantle'] = o['mantle'] / n
    res['mantles'] = o['mantles'] / H                # mantles a household made in 40 years
    res['first'] = float(np.nanmean(first_mantle)) if case == 'keep' and not np.isnan(first_mantle).all() else float('nan')
    return res


CASES = ['cash', 'import', 'export', 'export+tax', 'account', 'export+acc', 'keep']
COLS = [('hunger', 'Food short, rations a hh-year', '{:.1f}'), ('calls', 'Calls kept', '{:.0%}'),
        ('got', "Skipper takes home, rations' worth a hh-year", '{:.0f}'), ('got_skins', 'of which skins', '{:.0f}'),
        ('bound', 'Bound to the skipper', '{:.0%}'), ('trim', 'Can buy a fur trim (share of hh at a call)', '{:.0%}'),
        ('mantle', 'Can buy a mantle', '{:.1%}'), ('days', 'Winter hunting, game days a hh', '{:.1f}'),
        ('mantles', 'Own mantles made in 40 yrs', '{:.1f}'), ('first', 'Years to the first', '{:.0f}')]

if __name__ == '__main__':
    for H in (15, 5):
        print(f'\n### {H} households dealing at the harbour (salted keeping, {SEEDS} seeds x {YEARS} game years)\n')
        print('| Case | ' + ' | '.join(c[1] for c in COLS) + ' |'); print('|' + '---|' * (len(COLS) + 1))
        for c in CASES:
            rs = [run(c, s, H) for s in range(SEEDS)]
            m = {k: float(np.nanmean([x[k] for x in rs])) for k in rs[0]}
            print(f'| {c} | ' + ' | '.join(f.format(m[k]) for k, _, f in COLS) + ' |')
