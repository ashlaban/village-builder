"""Abstract economic sim of a natural trading harbour (thread "Prototype a natural trading harbour", 5 Dec 2026).

Throwaway, not game code. One village of 5 households beside a natural harbour, run 40 years x 200 seeds per scenario.
Units are the game's: rations, and the customary worth of src/sim/norms.ts (salt 20 a sack of 10 measures, butter and dried
fish 15 a lot of 10 rations, iron 30 a bloom, hide 6). A year has two keeping seasons that matter here: autumn's surplus
(herring, meat, butter) must last the winter and spring.

Scenarios (who brings salt, iron and skins):
  none   : no outside salt. The one spring is a day's sail away: one trip a year by one boat-household, ~10 measures.
  town   : the village's boats sail to a town once a year (a game day each way); town prices are custom +25% for imports,
           -15% for exports (the town's margin); the trip costs the boat household 2 game days of work.
  skuta  : a small trading vessel from the neighbouring island calls at the natural harbour, spring and autumn, while the
           skipper's estimate of the harbour (blended 0.7 old, 0.3 new, as the master's estimate of design.md) covers his
           voyage; prices: imports custom +10%, exports at custom; he carries 6 t (about 60 sacks salt-equivalent).
  skuta+credit : as skuta, and in spring the skipper advances salt against the autumn's goods (the historical norm).
Two keeping rules:
  game   : today's game: fish dries without salt (keeps a year), meat without salt is smoked (keeps 2 seasons, so it lasts
           into spring), butter keeps.
  salted : the history: herring needs salt (1 measure a 4 rations, about 1 barrel of salt to 3-4 of herring), meat 0.1
           a ration (as HERD.saltPerRation), butter 0.05; unsalted herring is eaten fresh in autumn (30%) and the rest rots,
           unsalted meat is smoked as today.
"""
import numpy as np, sys, json

YEARS, SEEDS = 40, 200
WORTH = dict(salt=2.0, food=1.5, iron=30, skins=40)  # a measure of salt (20 a sack of 10); a ration of keeping food; a bloom/osmund lot; a timmer of 40
NEED_KEEP = 130          # rations a household must keep from autumn to next summer's milk and fish (winter and spring)
SALT_PER = dict(fish=0.25, meat=0.10, butter=0.05)  # measures a ration
SPRING_MEASURES = 10     # one boat-household's boiling trip to the archipelago's one spring, shared at custom
FISH_K, FISH_R = 800.0, 0.4    # the waters' herring a household dealing here (the stock grows with the shore), and its regrowth
VOYAGE_COST = 120        # the skipper's cost of one call, in rations' worth (a crew of 5 for about 6 days, wear, the chance of none)
STORE_LOSS = 0.3         # food kept past a year spoils (design: stored food spoils after a year), so a surplus wants turning into wares


def run(scn, keep, seed, catch=5, credit=150.0):
    """catch: households that come to the harbour to deal (the village, plus any within about an hour's walk)."""
    r = np.random.default_rng(seed)
    H = catch
    K = FISH_K * catch
    stock = K
    store = np.full(H, 40.0)               # keeping food beyond this winter's need, rations
    tools = np.full(H, 1.0)                # tool condition, mended by a lot of osmund iron or a bloom of bog iron
    skins = np.zeros(H); debt = np.zeros(H)
    boats = (np.arange(H) % 5) < 3         # three in five households keep a boat
    effort = np.where(boats, 1.0, 0.4)
    last_fish = np.full(H, 80.0)
    est, alive = 2 * VOYAGE_COST, True     # the skipper's estimate of a call, blended 0.7 old, 0.3 new
    o = dict(hunger=0.0, salted=0.0, rot=0.0, imports=0.0, exports=0.0, calls=0.0, bog=0.0, trip=0.0)
    is_sk = scn.startswith('skuta')
    pin = {'none': 0, 'town': 1.25, 'skuta': 1.10, 'skuta+credit': 1.10}[scn]
    pout = {'none': 0, 'town': 0.85, 'skuta': 1.0, 'skuta+credit': 1.0}[scn]
    for y in range(YEARS):
        weather = r.lognormal(0, 0.25)
        fish = effort * 0.125 * (stock / H) * weather * r.lognormal(0, 0.25, H) * (0.6 + 0.4 * tools)
        stock = max(100.0, stock + FISH_R * stock * (1 - stock / K) - fish.sum())
        meat = 45 * r.lognormal(0, 0.2, H) * weather
        butter = 30 * r.lognormal(0, 0.2, H) * (0.7 + 0.3 * weather)
        need = SALT_PER['meat'] * meat if keep == 'game' else SALT_PER['fish'] * fish + SALT_PER['meat'] * meat + SALT_PER['butter'] * butter
        salt = np.zeros(H)
        salt += SPRING_MEASURES / H        # the spring's salt, shared out at custom (the fair)
        calls = 0
        imp = exp = 0.0
        def buy(h, measures, price, allow_credit):
            nonlocal imp, exp
            cost = measures * WORTH['salt'] * price
            can = store[h] * WORTH['food'] * pout + (credit - debt[h] if allow_credit else 0)
            pay = max(0.0, min(cost, can))
            from_store = min(pay, store[h] * WORTH['food'] * pout)
            store[h] -= from_store / (WORTH['food'] * pout)
            debt[h] += pay - from_store
            imp += pay; exp += from_store
            return pay / (WORTH['salt'] * price)
        if scn == 'town':
            # late summer: the boat households sail to the town for everyone, buying salt by last year's catch (the catch not yet in)
            calls = 1
            o['trip'] += 2 * boats.sum()
            exp_need = (SALT_PER['meat'] * meat if keep == 'game' else SALT_PER['fish'] * last_fish + SALT_PER['meat'] * meat + SALT_PER['butter'] * butter)
            for h in range(H):
                salt[h] += buy(h, max(0, exp_need[h] - salt[h]), pin, False)
        elif is_sk:
            calls = 2 if alive else (1 if r.random() < 0.2 else 0)
            if calls:
                # spring: salt advanced on credit against the autumn, by last year's catch; autumn: the rest, as the catch comes in
                if scn == 'skuta+credit' and calls == 2:
                    exp_need = (SALT_PER['meat'] * meat if keep == 'game' else SALT_PER['fish'] * last_fish + SALT_PER['meat'] * meat + SALT_PER['butter'] * butter)
                    for h in range(H):
                        salt[h] += buy(h, 0.7 * max(0, exp_need[h] - salt[h]), pin, True)
                for h in range(H):
                    salt[h] += buy(h, max(0, need[h] - salt[h]), pin, scn == 'skuta+credit')
        last_fish = fish
        # keeping the autumn's food
        if keep == 'game':
            kept = fish + meat + butter
            frac = np.minimum(1, salt / np.maximum(need, 1e-9)) * meat / (fish + meat + butter)
            rot = np.zeros(H)
        else:
            s = salt.copy()
            sf = np.minimum(fish, s / SALT_PER['fish']); s -= sf * SALT_PER['fish']
            sm = np.minimum(meat, s / SALT_PER['meat']); s -= sm * SALT_PER['meat']
            sb = np.minimum(butter, s / SALT_PER['butter'])
            fresh = np.minimum(fish - sf, 0.3 * NEED_KEEP)
            rot = fish - sf - fresh
            kept = sf + meat + butter + fresh - 0.5 * (butter - sb)
            frac = (sf + sm + sb) / (fish + meat + butter)
        gap = NEED_KEEP - kept
        hunger = np.clip(gap, 0, None)
        cover = np.minimum(hunger, store); store -= cover; hunger -= cover
        store = store * (1 - STORE_LOSS) + np.clip(-gap, 0, None)
        if calls and (is_sk or scn == 'town'):
            p2 = pout
            # debts paid from the store at the autumn call; then iron for worn tools; then skins with what lies well over a reserve
            pay = np.minimum(debt, store * WORTH['food'] * p2); debt -= pay; store -= pay / (WORTH['food'] * p2); exp += pay.sum(); imp += 0
            for h in range(H):
                iron = WORTH['iron'] * pin
                if tools[h] < 0.7 and store[h] * WORTH['food'] * p2 > iron + 30:
                    store[h] -= iron / (WORTH['food'] * p2); tools[h] = 1.0; imp += iron; exp += iron
                over = store[h] - 120
                if over > 0:
                    spend = over * WORTH['food'] * p2 / 2
                    skins[h] += spend / (WORTH['skins'] * pin); store[h] -= spend / (WORTH['food'] * p2); imp += spend; exp += spend
        for h in range(H):
            if tools[h] < 0.5:
                tools[h] = 0.9; o['bog'] += 6
        tools = np.clip(tools - 0.12 - 0.05 * r.random(H), 0.2, 1)
        if is_sk and calls:
            est = 0.7 * est + 0.3 * (imp / calls)
            alive = est > VOYAGE_COST
        o['hunger'] += hunger.mean(); o['salted'] += frac.mean(); o['rot'] += rot.mean()
        o['imports'] += imp / H; o['exports'] += exp / H; o['calls'] += calls
    for k in o: o[k] /= YEARS
    o['bog'] /= H; o['trip'] /= H
    o['debt_end'] = float(debt.mean()); o['skins'] = float(skins.mean())
    w = np.sort(store * WORTH['food'] + skins * WORTH['skins'] + 1e-9); n = len(w)
    o['gini'] = float((2 * np.arange(1, n + 1) - n - 1).dot(w) / (n * w.sum()))
    o['stock_end'] = stock / K
    return o


def mean_of(scn, keep, **kw):
    rs = [run(scn, keep, s, **kw) for s in range(SEEDS)]
    m = {k: float(np.mean([x[k] for x in rs])) for k in rs[0]}
    m['hunger_p90'] = float(np.percentile([x['hunger'] for x in rs], 90))
    m['call_years'] = float(np.mean([x['calls'] > 0 for x in rs]))
    return m


COLS = [('hunger', 'short a hh-year (rations)', '{:.1f}'), ('hunger_p90', 'worst tenth', '{:.1f}'), ('salted', 'autumn food salted', '{:.0%}'),
        ('rot', 'herring rotted (rations)', '{:.0f}'), ('imports', 'bought in (rations\' worth)', '{:.0f}'), ('calls', 'calls a year', '{:.2f}'),
        ('debt_end', 'debt at year 40', '{:.0f}'), ('skins', 'timmer of skins a hh', '{:.2f}'), ('bog', 'bog-iron days a hh-year', '{:.1f}'),
        ('trip', 'town-trip days a hh-year', '{:.1f}'), ('gini', 'Gini of goods', '{:.2f}'), ('stock_end', 'herring stock at year 40', '{:.0%}')]


def show(title, rows):
    print(f'\n### {title}\n')
    print('| keeping | who brings salt | ' + ' | '.join(c[1] for c in COLS) + ' |')
    print('|' + '---|' * (len(COLS) + 2))
    for keep, scn, m in rows:
        print(f'| {keep} | {scn} | ' + ' | '.join(f.format(m[k]) for k, _, f in COLS) + ' |')


if __name__ == '__main__':
    out = {}
    for catch, title in ((5, 'A. The village alone deals at the harbour (5 households)'), (15, 'B. The village and its neighbours within an hour (15 households)')):
        rows = [(keep, scn, mean_of(scn, keep, catch=catch)) for keep in ('game', 'salted') for scn in ('none', 'town', 'skuta', 'skuta+credit')]
        show(title, rows)
        out[catch] = rows
    # how the skipper's call depends on the voyage cost and the catchment (salted keeping, with credit)
    print('\n### C. Share of years the skuta calls, by catchment and voyage cost (salted keeping, credit)\n')
    print('| households dealing | cost 60 | cost 120 | cost 240 |')
    print('|---|---|---|---|')
    for catch in (5, 10, 15, 30):
        cells = []
        for cost in (60, 120, 240):
            VOYAGE_COST = cost
            cells.append('{:.2f}'.format(mean_of('skuta+credit', 'salted', catch=catch)['calls'] / 2))
        print(f'| {catch} | ' + ' | '.join(cells) + ' |')
    VOYAGE_COST = 120
    json.dump({str(k): [[a, b, m] for a, b, m in v] for k, v in out.items()}, open(sys.argv[1] if len(sys.argv) > 1 else '/tmp/hb/sim.json', 'w'), indent=1)
