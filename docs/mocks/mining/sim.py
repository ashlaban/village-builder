"""Abstract economy of a mining village (bergsmansby) against a farming village, Sweden c. 1300-1500.

A throwaway model for the mining-village prototype (thread "Prototype a mining village", 5 Dec 2026), not game code.
Numbers come from research.md (project files mining-village/), marked there solid / plausible / guess.

Units: REAL time (real person-days, real seasons, real years), kg, ha, m3. The game's scale is converted only in the report
(1 game day = 1 real week ~ 6 real work days; 1 game season = 1 real season = 12 game days).

One year is four seasons. Each household has a labour budget per season; each activity needs person-days in fixed seasons.
A household plans its year (how much land, how much iron) from expected prices, then the year's luck falls: harvest, spring flood,
prices. Food is grain-equivalent (kg); shortfall below need is "hunger". Iron is sold in the town, after the crown's tithe, for grain
and salt. The forest is a stock that the charcoal draws on and that regrows.

    python3 sim.py [--runs 400] [--years 40] [--out DIR]
"""

import argparse
import json
import math
import os
from dataclasses import dataclass, field, replace

import numpy as np

SEASONS = ["winter", "spring", "summer", "autumn"]
W, SP, SU, AU = range(4)


@dataclass
class Params:
    # --- people and needs (guess unless marked) ---
    people: float = 6.0  # per household
    workers: float = 2.6  # adult-equivalents of work
    workdays_season: float = 62.0  # real work days per adult per real season (Sundays, feasts off)
    grain_need: float = 230.0  # kg grain-equivalent per person per year from the store (milk, fish etc. on top)
    salt_need: float = 35.0  # kg salt per household per year (people, butter, meat)
    # --- farming (per ha sown; two-field rotation so arable = 2 x sown) ---
    yield_mean: float = 520.0  # kg net of seed per ha sown, the plain
    yield_cv: float = 0.28
    labour_sow: float = 9.0  # person-days per ha sown, spring (plough, harrow, sow)
    labour_reap: float = 16.0  # autumn (reap, bind, cart, thresh)
    hay_per_cow: float = 1300.0  # kg hay per winter
    hay_per_horse: float = 1800.0
    hay_yield: float = 900.0  # kg per ha of meadow
    labour_mow: float = 4.0  # person-days per ha of meadow, summer
    cow_food: float = 160.0  # kg grain-equivalent per cow per year (milk, butter) to the household
    # --- iron (per tonne of osmund) ---
    ore_per_t: float = 2.6  # t rock ore per t pig iron (plausible)
    pd_mine_per_t_ore: float = 11.0  # person-days per t ore at the face, fire-setting (guess), summer
    pd_charcoal_per_t: float = 34.0  # felling, stacking, burning, watching (guess), autumn
    wood_per_t: float = 130.0  # m3 solid wood per t osmund incl. refining and fire-setting (plausible/guess)
    pd_haul_per_t: float = 9.0  # winter sledges, ore + charcoal, at base distance (guess)
    horse_per_t: float = 0.45  # haul horses per t a year (guess)
    pd_fine_per_t: float = 8.0  # osmund hearth, spring (guess)
    furnace_kg_day: float = 280.0  # pig iron per blowing day, medieval (plausible)
    blow_crew: float = 5.0  # people round the clock while blowing
    flood_days_mean: float = 26.0  # blowing days the spring (and autumn) high water allows (guess, cf. 10-30)
    flood_days_sd: float = 7.0
    tithe: float = 0.10  # tiondejärn (solid)
    trade_loss: float = 0.12  # the way to town and the merchant's margin (guess)
    iron_grain: float = 3.0  # kg grain per kg osmund at the town c. 1450-1500 (plausible)
    iron_drift: float = -0.006  # real price of iron per year (falling from the mid-1300s; guess for the rate)
    iron_sd: float = 0.12
    salt_grain: float = 7.0  # kg grain per kg salt at the town (1 fat ~ 2 barrels salt ~ 170 kg iron -> 200 kg salt; 1 kg salt ~ 0.85 kg iron ~ 2.5 kg grain; dearer inland: 7 guess)
    plains_bad: float = 0.15  # chance of a bad year on the grain plains (grain dear)
    bad_price: float = 1.6
    # --- forest ---
    forest_ha: float = 900.0  # charcoal forest in reach of the village's furnace (about 4 hexes, guess)
    forest_m3_ha: float = 110.0  # standing stock per ha at the start
    forest_growth: float = 3.2  # m3 per ha per year
    # --- the mine deepens ---
    deepen: float = 0.004  # extra effort per t ore per tonne of iron mined (guess: harder as the pit deepens)
    # --- the village ---
    households: int = 6
    store_years: float = 0.35  # grain kept over (share of a year's need) at the start
    # --- policies ---
    mining_fields_ha: float = 0.8  # sown ha a bergsman keeps (thin soil)
    mining_yield_factor: float = 0.72  # Bergslagen soil and season against the plain (guess)
    mining_cows: float = 3.0
    farm_cows: float = 4.0
    farm_horses: float = 1.0
    farm_sown_max: float = 4.5  # ha sown a year (9 ha arable in two fields; guess for a full farm)
    furnaces: int = 1
    firewood: float = 15.0  # m3 a household burns a year from the same forest (guess)


@dataclass
class Year:
    food: float
    need: float
    hunger: float
    iron_t: float = 0.0
    bought: float = 0.0
    sold: float = 0.0
    labour: list = field(default_factory=lambda: [0.0] * 4)
    forest: float = 0.0
    tithe_kg: float = 0.0
    store: float = 0.0
    bottleneck: str = ""


def lognorm(rng, mean, cv):
    s = math.sqrt(math.log(1 + cv * cv))
    return mean * rng.lognormal(-s * s / 2, s)


def budget(p):
    return p.workers * p.workdays_season


def farm_year(p, rng, store, sown=None):
    """A farming household: as much land as its busiest season allows, cows on meadow, surplus grain to town for salt and iron."""
    B = budget(p)
    hay = p.farm_cows * p.hay_per_cow + p.farm_horses * p.hay_per_horse
    meadow = hay / p.hay_yield
    mow = meadow * p.labour_mow
    other = 0.25 * B  # house, herding, firewood, fences, repairs: a quarter of every season
    if sown is None:
        sown = min((B - other) / p.labour_sow, (B - other) / p.labour_reap, p.farm_sown_max)  # the plough team and the land cap it
    labour = [other + 6, other + sown * p.labour_sow, other + mow, other + sown * p.labour_reap]
    need = p.people * p.grain_need
    crop = sown * lognorm(rng, p.yield_mean, p.yield_cv)
    food = crop + p.farm_cows * p.cow_food
    salt_cost = p.salt_need * p.salt_grain + 15 * p.iron_grain * 1.2  # salt, and ~15 kg iron for tools and nails
    have = store + food - salt_cost
    hunger = max(0.0, need - have)
    left = max(0.0, have - need)
    keep = min(left, need * 0.5)  # keep half a year's need; the rest sold
    sold = left - keep
    return Year(food=food, need=need, hunger=hunger, sold=sold, labour=labour, store=keep)


def mine_year(p, rng, store, forest, mined, price_mult, grain_dear):
    """A bergsman household: a share of the furnace, a little land, iron for grain and salt."""
    B = budget(p)
    other = 0.25 * B
    hay_need = p.mining_cows * p.hay_per_cow
    sown = p.mining_fields_ha
    # plan: how many tonnes of osmund can the household make? Each season's labour caps it.
    deep = 1 + p.deepen * mined
    stock_ratio = max(0.05, forest / (p.forest_ha * p.forest_m3_ha))
    haul_mult = 1 + 1.5 * (1 - stock_ratio)  # the nearer woods go first: hauling gets longer
    # season caps (t osmund per household), after farming's share
    summer_free = B - other - (hay_need / p.hay_yield) * p.labour_mow
    autumn_free = B - other - sown * p.labour_reap
    winter_free = B - other - 6
    spring_free = B - other - sown * p.labour_sow
    caps = {
        "summer (ore)": summer_free / (p.ore_per_t * p.pd_mine_per_t_ore * deep),
        "autumn (charcoal)": autumn_free / p.pd_charcoal_per_t,
        "winter (haul)": winter_free / (p.pd_haul_per_t * haul_mult),
        "spring (blow, fine)": spring_free / (p.pd_fine_per_t + p.blow_crew * 1000 / p.furnace_kg_day),
    }
    flood = max(4.0, rng.normal(p.flood_days_mean, p.flood_days_sd))
    caps["furnace (flood)"] = p.furnaces * flood * p.furnace_kg_day / 1000 / p.households
    caps["forest"] = max(0.0, (forest / p.households) / p.wood_per_t) * 0.25  # take no more than a quarter of what stands a year
    # the plan is made before the flood is known: aim at the labour caps, the furnace's water decides the rest
    plan = min(v for k, v in caps.items() if k not in ("furnace (flood)",))
    t = min(plan, caps["furnace (flood)"])
    bottleneck = min(caps, key=caps.get)
    # horses for the haul need hay as well
    horses = math.ceil(t * p.horse_per_t * 2) / 2
    hay_need += horses * p.hay_per_horse
    mow = (hay_need / p.hay_yield) * p.labour_mow
    ore_pd = t * p.ore_per_t * p.pd_mine_per_t_ore * deep
    labour = [
        other + 6 + t * p.pd_haul_per_t * haul_mult,
        other + sown * p.labour_sow + t * p.pd_fine_per_t + p.blow_crew * (t * 1000 / p.furnace_kg_day),
        other + mow + ore_pd,
        other + sown * p.labour_reap + t * p.pd_charcoal_per_t,
    ]
    need = p.people * p.grain_need
    crop = sown * lognorm(rng, p.yield_mean * p.mining_yield_factor, p.yield_cv * 1.2)
    food = crop + p.mining_cows * p.cow_food
    kg = t * 1000
    tithe = kg * p.tithe
    price = p.iron_grain * price_mult / (p.bad_price if grain_dear else 1.0)
    grain_from_iron = (kg - tithe) * (1 - p.trade_loss) * price
    salt_cost = p.salt_need * p.salt_grain * (p.bad_price if grain_dear else 1.0) ** 0  # salt priced in grain: dearer grain = salt cheaper in grain; kept flat
    have = store + food + grain_from_iron - salt_cost
    hunger = max(0.0, need - have)
    left = max(0.0, have - need)
    keep = min(left, need * 0.5)
    return (
        Year(food=food, need=need, hunger=hunger, iron_t=t, bought=grain_from_iron, labour=labour, store=keep,
             tithe_kg=tithe, bottleneck=bottleneck),
        t * p.households * p.wood_per_t,
        flood,
    )


def run(p, years, seed, kind):
    rng = np.random.default_rng(seed)
    forest = p.forest_ha * p.forest_m3_ha
    mined = 0.0
    store = p.store_years * p.people * p.grain_need
    price_mult = 1.0
    out = []
    for y in range(years):
        price_mult = max(0.3, price_mult * math.exp(p.iron_drift + rng.normal(0, p.iron_sd) * 0.4))
        grain_dear = rng.random() < p.plains_bad
        if kind == "farm":
            yr = farm_year(p, rng, store)
        else:
            yr, wood, _ = mine_year(p, rng, store, forest, mined, price_mult, grain_dear)
            mined += yr.iron_t * p.households
            forest = max(0.0, min(p.forest_ha * p.forest_m3_ha, forest - wood - p.firewood * p.households + p.forest_ha * p.forest_growth))
        yr.forest = forest
        store = yr.store
        out.append(yr)
    return out


def summarise(runs, p, kind):
    yrs = [y for r in runs for y in r]
    B = budget(p)
    hunger_years = np.mean([y.hunger > 0.02 * y.need for y in yrs])
    deep_hunger = np.mean([y.hunger > 0.2 * y.need for y in yrs])
    lab = np.mean([[l / B for l in y.labour] for y in yrs], axis=0)
    s = {
        "kind": kind,
        "hunger_years_share": round(float(hunger_years), 3),
        "deep_hunger_years_share": round(float(deep_hunger), 3),
        "labour_use_by_season": {SEASONS[i]: round(float(lab[i]), 2) for i in range(4)},
        "own_food_share": round(float(np.mean([y.food / max(1, y.food + y.bought) for y in yrs])), 2),
    }
    if kind == "farm":
        s["grain_sold_kg_per_hh"] = round(float(np.mean([y.sold for y in yrs])))
    else:
        s["osmund_t_per_hh"] = round(float(np.mean([y.iron_t for y in yrs])), 2)
        s["tithe_kg_per_hh"] = round(float(np.mean([y.tithe_kg for y in yrs])))
        s["grain_bought_kg_per_hh"] = round(float(np.mean([y.bought for y in yrs])))
        bn = {}
        for y in yrs:
            bn[y.bottleneck] = bn.get(y.bottleneck, 0) + 1
        s["bottleneck"] = {k: round(v / len(yrs), 2) for k, v in sorted(bn.items(), key=lambda kv: -kv[1])}
        n = len(runs[0])
        s["forest_left_share_by_decade"] = [round(float(np.mean([r[i].forest for r in runs]) / (p.forest_ha * p.forest_m3_ha)), 2)
                                            for i in range(9, n, 10)]
        s["hunger_by_decade"] = [round(float(np.mean([[r[i].hunger > 0.02 * r[i].need for i in range(d, min(n, d + 10))] for r in runs])), 3)
                                 for d in range(0, n, 10)]
    return s


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=400)
    ap.add_argument("--years", type=int, default=40)
    ap.add_argument("--out", default=".")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    base = Params()
    cases = {
        "farm": (base, "farm"),
        "mine": (base, "mine"),
        "mine, iron price flat": (replace(base, iron_drift=0.0), "mine"),
        "mine, iron falls 1.5%/yr": (replace(base, iron_drift=-0.015), "mine"),
        "mine, small forest (450 ha)": (replace(base, forest_ha=450), "mine"),
        "mine, forest at map scale (60 hexes = 117 ha)": (replace(base, forest_ha=117), "mine"),
        "mine, no tithe (crown waives)": (replace(base, tithe=0.0), "mine"),
        "mine, dry springs (flood 14±6 days)": (replace(base, flood_days_mean=14), "mine"),
        "mine, no fields at all": (replace(base, mining_fields_ha=0.0), "mine"),
        "mine, a dam (water 40±4 days)": (replace(base, flood_days_mean=40, flood_days_sd=4), "mine"),
        "parish: 12 households, 2 furnaces, same forest": (replace(base, households=12, furnaces=2), "mine"),
        "parish + dams, same forest": (replace(base, households=12, furnaces=2, flood_days_mean=40, flood_days_sd=4), "mine"),
    }
    res, raw = {}, {}
    for name, (p, kind) in cases.items():
        runs = [run(p, a.years, 1000 + i, kind) for i in range(a.runs)]
        res[name] = summarise(runs, p, kind)
        raw[name] = runs
    with open(os.path.join(a.out, "results.json"), "w") as f:
        json.dump(res, f, indent=1, ensure_ascii=False)
    # how many farm households does one mining household need behind it?
    farm_sell = res["farm"]["grain_sold_kg_per_hh"]
    mine_buy = res["mine"]["grain_bought_kg_per_hh"]
    res["_ratio"] = {"farm_hh_per_mine_hh": round(mine_buy / max(1, farm_sell), 2)}
    with open(os.path.join(a.out, "results.json"), "w") as f:
        json.dump(res, f, indent=1, ensure_ascii=False)
    plots(raw, base, a.out)
    for k, v in res.items():
        print(k, json.dumps(v, ensure_ascii=False))


def plots(raw, p, out):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    B = budget(p)
    fig, axs = plt.subplots(2, 2, figsize=(11, 7.5), dpi=130)
    # 1: labour by season
    ax = axs[0][0]
    for name, col in (("farm", "#6a8f3a"), ("mine", "#a0463a")):
        lab = np.mean([[l / B for l in y.labour] for r in raw[name] for y in r], axis=0)
        x = np.arange(4) + (0.2 if name == "mine" else -0.2)
        ax.bar(x, lab * 100, width=0.4, color=col, label=name)
    ax.axhline(100, color="#333", lw=0.8, ls="--")
    ax.set_xticks(range(4), SEASONS)
    ax.set_ylabel("% of the season's labour used")
    ax.set_title("Labour by real season, per household")
    ax.legend(frameon=False)
    # 2: forest stock
    ax = axs[0][1]
    for name, col, ha in (("mine", "#a0463a", p.forest_ha), ("mine, small forest (450 ha)", "#d08a3a", 450),
                          ("mine, forest at map scale (60 hexes = 117 ha)", "#3a7aa0", 117),
                          ("parish: 12 households, 2 furnaces, same forest", "#6a5a9a", p.forest_ha), ("parish + dams, same forest", "#333333", p.forest_ha)):
        f = np.mean([[y.forest for y in r] for r in raw[name]], axis=0)
        ax.plot(f / (ha * p.forest_m3_ha), color=col, label=name)
    ax.set_ylim(0, 1.05)
    ax.set_xlabel("real year")
    ax.set_ylabel("standing wood (share of start)")
    ax.set_title("Charcoal forest")
    ax.legend(frameon=False, fontsize=8)
    # 3: hunger by decade
    ax = axs[1][0]
    names = ["farm", "mine", "mine, iron falls 1.5%/yr", "mine, forest at map scale (60 hexes = 117 ha)", "mine, dry springs (flood 14±6 days)"]
    cols = ["#6a8f3a", "#a0463a", "#6a5a9a", "#d08a3a", "#3a7aa0"]
    for name, col in zip(names, cols):
        r = raw[name]
        n = len(r[0])
        h = [np.mean([[y.hunger > 0.02 * y.need for y in run[d:d + 10]] for run in r]) for d in range(0, n, 10)]
        ax.plot([d + 5 for d in range(0, n, 10)], np.array(h) * 100, marker="o", color=col, label=name)
    ax.set_xlabel("real year")
    ax.set_ylabel("% of household-years short of food")
    ax.set_title("Hunger years")
    ax.legend(frameon=False, fontsize=7)
    # 4: iron per household over time
    ax = axs[1][1]
    for name, col in (("mine", "#a0463a"), ("mine, a dam (water 40±4 days)", "#6a8f3a"), ("mine, forest at map scale (60 hexes = 117 ha)", "#d08a3a"), ("mine, dry springs (flood 14±6 days)", "#3a7aa0"),
                      ("parish + dams, same forest", "#333333")):
        t = np.mean([[y.iron_t for y in r] for r in raw[name]], axis=0)
        ax.plot(t * 1000, color=col, label=name)
    ax.set_xlabel("real year")
    ax.set_ylabel("kg osmund per household")
    ax.set_title("Iron made")
    ax.set_ylim(0, 2100)
    ax.legend(frameon=False, fontsize=7, loc="lower left")
    fig.tight_layout()
    fig.savefig(os.path.join(out, "sim.png"))


if __name__ == "__main__":
    main()
