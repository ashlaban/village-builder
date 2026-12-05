"""Abstract economy of a fishing village (thread "Prototype a fishing village economy", 5 Dec 2026). Throwaway, not game code.

One household's year in game units, drawn many times: a ration is one adult's food for one game day (= one real week), a game year is
48 game days (4 seasons of 12), a hand works 12 game hours a game day, of which `CHORE` go to the household's own work. Every number
that comes from history is converted from the research (project files fishing-village/research-fishing-1100-1500.md) at
1 ration = 7 adult-days of ~2,750 kcal = ~19,000 kcal; 1 tunna of herring (150 kg) = ~38 adult-days = ~5.5 rations.

Run:  python3 docs/mocks/fishing/econ.py [--years 2000] [--out DIR]
Prints a table of the cases and writes econ.png (a chart) and econ.json (the table) to DIR (default: the current directory).
"""
import argparse, json, math, random

YEAR, SEASON = 48, 12
SPRING, SUMMER, AUTUMN, WINTER = 0, 1, 2, 3
CHORE = 4  # game hours a hand gives each game day to cooking, water, wood (the game's household work, roughly)
FIELD_NET = 75  # rations a field gives in an ordinary year, net of seed (the game's ECON.fieldYield 100 less a quarter)
FIELD_HOURS = 60  # game hours a field takes in a year (plough, sow, reap, thresh: the hours report, 4-field farms)
HARVEST = (AUTUMN, 0, 5)  # the reaping window: autumn game days 0 to 5 (late Aug to mid Sep, real)

# ---- the fishing calendar, from the research: (name, season, first game day, game days, rations a hand a game day, storable how) ----
#   spawning run: pike and perch at ice-out, fyke nets and spears from the shore, a few real weeks: ~1 ration a hand a game day, dries well
#   herring camps (läge): seine teams on the outer skerries, May-June and Aug-Sep; a seine station takes 50-60 tunnor a season with a crew of
#     ~7 (19th c.; medieval lower), ~8 tunnor a man = ~44 rations in ~8 game days: ~5 rations a hand a game day in an ordinary year. Herring
#     does not air-dry well: it keeps only salted (30-45 kg salt a tunna = ~0.12 measures a ration, the game's measure ~8.5 kg)
#   home water: gill nets and hooks near home, open water season, a household's evening work: ~0.4 rations a hand a game day
FISHING = [
    ('spawning run', SPRING, 3, 3, 1.0, 'dry'),
    ('herring camp, early', SPRING, 9, 6, 5.0, 'salt'),
    ('herring camp, late', SUMMER, 8, 6, 5.0, 'salt'),
    ('home water', SUMMER, 0, 8, 0.4, 'fresh'),
]
# the winter fisheries a specialised village adds (Kim's fishing village; research sections 1 and 7): the ice seine (vinternot) under the
# ice for herring and whitefish, a team's work, the catch frozen and eaten through the winter (~1.5 rations a hand a game day, assumed),
# and the seal hunt on the spring ice (~1 ration a hand a game day of meat and blubber; the skins and train oil a good to trade, assumed)
WINTER_FISHING = [
    ('ice seine', WINTER, 2, 6, 1.5, 'frozen'),
    ('seal hunt', WINTER, 9, 3, 1.0, 'dry'),
]
SALT_PER_RATION = 0.12  # measures of salt a ration of herring takes
TITHE = 0.10  # the Crown's and church's share of an open-sea catch (1/15 to 1/10, 1/6 in Kvarken)
FISH_FOR_GRAIN = 0.7  # rations of grain a ration of salt herring buys (1 tunna herring ~ 2 tunnor grain at times: 5.5 vs ~2 x 2 x 3.8 kcal...)
SALT_PRICE = 2.0  # rations (of fish) a measure of salt costs, bought at the town (no source: an assumption to vary)
WINTER_FISH = 0.4  # the most of a winter pot that is fish (the game's WINTER_FISH is 1 - ECON.potShare)


def herring_year(rng):
    """The year's herring, against an ordinary year: lognormal spread, and a rare collapse (the Scanian herring left in the 1410s-20s)."""
    if rng.random() < 0.03:
        return 0.15
    return math.exp(rng.gauss(-0.1, 0.45))


def fisher_year(rng, salt_cap=math.inf, market=math.inf, fields=1, hands=2.5, members=5, adults=3.5, cows=1, winter=False):
    """One fisher household's year: fields, a cow, the fishing calendar; fresh fish eaten in season, herring salted for its own winter and
    for sale (salt permitting), the sale buying grain (as far as the market takes). Returns the year's accounts in rations."""
    need = adults * YEAR
    crop = fields * FIELD_NET * math.exp(rng.gauss(-0.05, 0.3))
    milk = cows * 18
    hy = herring_year(rng)
    catch = {'dry': 0.0, 'salt': 0.0, 'fresh': 0.0, 'frozen': 0.0}
    hours = {s: 0.0 for s in range(4)}
    # the late camp loses the game days it shares with the harvest while the field needs hands: one hand stays home for the reaping
    for name, season, first, days, rate, keep in FISHING + (WINTER_FISHING if winter else []):
        h = hands
        if name.endswith('late') and fields:
            h = max(0.0, hands - 1)
        got = rate * h * days * (hy if keep in ('salt', 'frozen') else 1.0)
        if keep == 'salt':
            got *= 1 - TITHE
        catch[keep] += got
        hours[season] += h * days * (12 - CHORE) * (0.5 if keep == 'fresh' else 1)
    # fresh fish and the camps' herring eaten in season: half the pot over the camp's game days (the household is mostly at the camp)
    eaten_fresh = min(catch['fresh'], need * 0.3 * 8 / YEAR)
    camp_days = 12
    eaten_camp = min(catch['salt'], need * 0.5 * camp_days / YEAR)
    herring = catch['salt'] - eaten_camp
    # the winter's fish: dried pike first, then salt herring, up to WINTER_FISH of the pot over winter and the spring before the run
    winter_need = need * WINTER_FISH * (SEASON + 3) / YEAR
    own_frozen = min(catch['frozen'], winter_need)
    winter_need -= own_frozen
    own_dry = min(catch['dry'], winter_need)
    own_salt = min(herring, winter_need - own_dry)
    # the rest of the herring is salted for sale, as far as salt goes; the household's own winter herring takes its salt first
    salt_for = min(herring, salt_cap / SALT_PER_RATION)
    own_salt = min(own_salt, salt_for)
    for_sale = max(0.0, salt_for - own_salt)
    salt_used = (own_salt + for_sale) * SALT_PER_RATION
    spoiled = herring - own_salt - for_sale + max(0.0, catch['dry'] - own_dry) * 0  # spare dried pike kept (counted as food below)
    sold = min(for_sale, market)
    salt_cost = salt_used * SALT_PRICE
    grain_bought = max(0.0, sold * FISH_FOR_GRAIN - salt_cost)
    food = crop + milk + eaten_fresh + eaten_camp + catch['dry'] + own_frozen + own_salt + grain_bought
    fish_food = eaten_fresh + eaten_camp + catch['dry'] + own_frozen + own_salt
    return dict(need=need, food=food, crop=crop, fish_eaten=fish_food, sold=sold, grain_bought=grain_bought, salt=salt_used,
                spoiled=spoiled, unsold=for_sale - sold, hy=hy, hours=hours)


def farm_year(rng, fish, fields=3, adults=3.5, cows=1):
    """A farming household's year: its fields, a cow, and `fish` rations of its own fishing (no trade)."""
    need = adults * YEAR
    crop = fields * FIELD_NET * math.exp(rng.gauss(-0.05, 0.3))
    food = crop + cows * 18 + fish
    return dict(need=need, food=food, crop=crop, fish_eaten=fish, sold=0, grain_bought=0, salt=0, spoiled=0, unsold=0, hy=1, hours={})


def summarise(rows):
    n = len(rows)
    ratio = sorted(r['food'] / r['need'] for r in rows)
    mean = lambda k: sum(r[k] for r in rows) / n
    return dict(
        food_over_need_p10=round(ratio[n // 10], 2), food_over_need_p50=round(ratio[n // 2], 2),
        short_years=round(sum(1 for x in ratio if x < 1) / n, 3),
        fish_share=round(mean('fish_eaten') / mean('food'), 3),
        sold=round(mean('sold'), 1), grain_bought=round(mean('grain_bought'), 1), salt=round(mean('salt'), 1),
        spoiled_or_unsold=round(mean('spoiled') + mean('unsold'), 1),
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--years', type=int, default=2000)
    ap.add_argument('--out', default='.')
    a = ap.parse_args()
    rng = random.Random(5)
    cases = {
        'A farm, today\'s fishing (51/yr measured)': lambda: farm_year(rng, 51),
        'B farm, grounded fishing (12/yr)': lambda: farm_year(rng, 12),
        'C farm, grounded, 4 fields': lambda: farm_year(rng, 12, fields=4),
        'D fisher, salt and a market': lambda: fisher_year(rng),
        'E fisher, salt scarce (8 measures/yr)': lambda: fisher_year(rng, salt_cap=8),
        'F fisher, no salt at all': lambda: fisher_year(rng, salt_cap=0),
        'G fisher, market takes 60/yr': lambda: fisher_year(rng, market=60),
        'H fisher, no field (all bought)': lambda: fisher_year(rng, fields=0),
        'I fisher + ice seine and seals': lambda: fisher_year(rng, winter=True),
        'J fisher + winter, 2 fields': lambda: fisher_year(rng, winter=True, fields=2),
        'K fisher + winter, salt scarce': lambda: fisher_year(rng, winter=True, salt_cap=8),
    }
    table = {}
    for name, f in cases.items():
        table[name] = summarise([f() for _ in range(a.years)])
    keys = list(next(iter(table.values())).keys())
    print('case'.ljust(44) + ''.join(k[:14].rjust(15) for k in keys))
    for name, s in table.items():
        print(name.ljust(44) + ''.join(str(s[k]).rjust(15) for k in keys))
    # the village: five fisher households' sale against what a farm household buys (its winter fish share less its own fishing)
    d = table['I fisher + ice seine and seals']
    per_farm = 3.5 * YEAR * WINTER_FISH * (SEASON + 3) / YEAR - 6  # a farm's winter fish wanted, less the fish it dries itself
    village = dict(fisher_households=5, sold_a_year=round(5 * d['sold']), farm_buys_a_year=round(per_farm, 1),
                   farm_households_needed=round(5 * d['sold'] / per_farm), salt_measures_a_year=round(5 * d['salt']))
    print('\nthe village of five:', village)
    # the labour calendar of a fisher household, game hours by season
    h = fisher_year(random.Random(1), winter=True)['hours']
    print('fisher household fishing hours by season (game hours):', {['spring', 'summer', 'autumn', 'winter'][k]: round(v) for k, v in h.items()})
    json.dump(dict(cases=table, village=village), open(f'{a.out}/econ.json', 'w'), indent=1)
    try:
        import matplotlib
        matplotlib.use('Agg')
        import matplotlib.pyplot as plt
        names = list(table.keys())
        fig, ax = plt.subplots(1, 2, figsize=(11, 4.6), dpi=150)
        p10 = [table[k]['food_over_need_p10'] for k in names]
        p50 = [table[k]['food_over_need_p50'] for k in names]
        y = range(len(names))
        ax[0].barh(y, p50, color='#4a7fb0', label='median year')
        ax[0].scatter(p10, y, color='#c2452d', zorder=3, label='poor year (10th pct)')
        ax[0].axvline(1, color='#333', lw=0.8)
        ax[0].set_yticks(list(y), [n.split(' ', 1)[1] for n in names], fontsize=8)
        ax[0].invert_yaxis()
        ax[0].set_xlabel('food over need (1 = just fed)')
        ax[0].legend(fontsize=8, frameon=False)
        ax[1].barh(y, [table[k]['fish_share'] * 100 for k in names], color='#5d9b6a')
        ax[1].set_yticks(list(y), ['' for _ in names])
        ax[1].invert_yaxis()
        ax[1].set_xlabel('fish, % of food eaten')
        for s in ax:
            s.spines[['top', 'right']].set_visible(False)
        fig.suptitle('A household\'s year, 2,000 draws (game units: rations = adult-weeks)', fontsize=10)
        fig.tight_layout()
        fig.savefig(f'{a.out}/econ.png')
    except ImportError:
        print('(no matplotlib: no chart)')


if __name__ == '__main__':
    main()
