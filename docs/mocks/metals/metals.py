"""Metals prototype (21 Dec 2026): what copper and tin are worth to a household, and how much the island needs.

Throwaway model, not game code. Reads the four run files beside it (metalsrun.js, populous small, 10 game years) and the
game's Proposed numbers (VB-736, VB-738, VB-739, VB-740, PR #1037), and prints the tables in results.md.

    python3 -I docs/mocks/metals/metals.py

Kim's answers of 21 Dec it follows: a bar's custom worth follows its labour plus a bonus for scarcity (Q1); a head values the kettle
and the bronze pot by what they save, as the iron estimate values tools (Q2); copper sells off the map on the big boat and tin comes
in that way (Q3, not modelled here); vein sizes stay (Q4).

All hours are game hours; all worths are rations. One game hour of land work brings LAND_RATE rations (sim/crops landRate).
"""
import json
import pathlib

HERE = pathlib.Path(__file__).parent
RUNS = [json.loads((HERE / f"run{s}.json").read_text()) for s in (3, 7, 11, 42)]
LAND_RATE = RUNS[0]["landRate"]  # 0.96 rations an hour

# ---- the game's Proposed numbers ----
WOOD_H = 1.5  # hours to fell and cut a load of firewood (Kim, 9 Dec: 1.5 a load)
MINE = {"surface": (3, 1.0), "deep": (6, 1.5)}  # VB-736: hours and wood loads a load of rock ore
BAR = {"ore": 4, "wood": 8, "hours": 12}  # VB-738: a bar of copper or tin (or lead) at the furnace
BLOOM = {"ore": 4, "dig": 3, "wood": 6, "hours": 10, "hands": 2}  # sim/ironwork IRON, sim/dig DIG.hours
BRONZE_TIN = 1 / 7  # a seventh tin by weight
KETTLE = {"bars": 2, "hours": 16, "life": 30}  # VB-739
BREW = {"hours": 4, "kettle_hours": 6, "kettle_barrels": 2}  # 1 barrel in 4 h without, 2 in 6 h with
POT = {"bars": 2, "clay": 1, "hours": 12}  # VB-739 cast pot; PR #1037 makes it the cooking pot that never breaks
CLAY_POT = {"hours": 4, "clay": 1, "wood": 1, "pots": 4, "life": 1}  # sim/pottery firing; PR #1037: a clay cooking pot ~1 game year
BELL = {"bars": 20}  # VB-740
WORTH_NOW = {"bloom": 30, "copper": 12, "tin": 20, "kettle": 40, "pot": 60}  # norms.ts and VB-738/739 (Proposed)
HORIZON = 25  # years a holder counts on using a durable (about a generation): an assumption


def run_facts():
    hh_years = sum(r["hhYears"] for r in RUNS)
    return {
        "households": sum(r["households"] for r in RUNS) / len(RUNS),
        "villages": sum(r["villages"] for r in RUNS) / len(RUNS),
        "barrels": sum(r["barrels"] for r in RUNS) / hh_years,
        "crocks_broken": sum(r["potsBroken"] for r in RUNS) / hh_years,
    }


def labour():
    """Hours of work in one bloom and one bar, by the game's Proposed recipes."""
    bloom = BLOOM["ore"] * BLOOM["dig"] + BLOOM["wood"] * WOOD_H + BLOOM["hours"] * BLOOM["hands"]
    bars = {}
    for depth, (h, wood) in MINE.items():
        bars[depth] = BAR["ore"] * (h + wood * WOOD_H) + BAR["wood"] * WOOD_H + BAR["hours"]
    clay_pot = (CLAY_POT["hours"] + 3 + CLAY_POT["wood"] * WOOD_H) / CLAY_POT["pots"]  # clay dug at DIG.hours 3 a load
    return bloom, bars, clay_pot


def goods(bar_h, scale, f):
    """The kettle and the bronze pot: labour, what each saves a year, payback, worth by saving over HORIZON.
    scale: the share of VB-739's bars each takes (1 = as Proposed; 0.5 = a bar of 10 kg, below)."""
    _, _, clay_pot = labour()
    k_cost = KETTLE["bars"] * scale * bar_h + KETTLE["hours"]
    per_barrel_saved = BREW["hours"] - BREW["kettle_hours"] / BREW["kettle_barrels"]
    k_save = per_barrel_saved * f["barrels"]
    p_cost = POT["bars"] * scale * bar_h + POT["clay"] * 3 + POT["hours"]
    p_save = clay_pot / CLAY_POT["life"]
    out = {}
    for name, cost, save, life in (("kettle", k_cost, k_save, KETTLE["life"]), ("bronze pot", p_cost, p_save, None)):
        years = min(HORIZON, life) if life else HORIZON
        out[name] = {
            "cost_h": cost,
            "cost_r": cost * LAND_RATE,
            "save_h": save,
            "payback": cost / save,
            "worth_by_saving": save * years * LAND_RATE,
        }
    return out


def demand(f, scale):
    """Bars a year the island's planned uses take (a small populous map), and the years a vein lasts."""
    hh = f["households"]
    new_hh = hh / HORIZON  # households formed a year, roughly one per holder's generation: an assumption
    kettle = hh / KETTLE["life"] * KETTLE["bars"] * scale
    pot_bronze = new_hh * POT["bars"] * scale
    bell = f["villages"] * BELL["bars"] / 100  # each village casts one bell in a century: an assumption
    bronze = pot_bronze + bell
    copper = kettle + bronze * (1 - BRONZE_TIN)
    tin = bronze * BRONZE_TIN
    return {"copper": copper, "tin": tin, "kettle": kettle, "pot": pot_bronze, "bell": bell}


def veins():
    out = {}
    for k in ("copper", "tin"):
        loads = [v["loads"] for r in RUNS for v in r["veins"] if v["kind"] == k and v["loads"] < 65535]
        maps = sum(1 for r in RUNS if any(v["kind"] == k for v in r["veins"]))
        near12 = sum(1 for r in RUNS for z in r["near"] if z.get(k, 99) <= 12)
        near30 = sum(1 for r in RUNS for z in r["near"] if k in z)
        out[k] = {"veins": len(loads), "maps": maps, "loads": loads, "near12": near12, "near30": near30}
    both = sum(1 for r in RUNS if all(any(v["kind"] == k for v in r["veins"]) for k in ("copper", "tin")))
    villages = sum(r["villages"] for r in RUNS)
    return out, both, villages


def main():
    f = run_facts()
    bloom, bars, clay_pot = labour()
    print("## Run facts (4 small populous maps, 10 game years)")
    print(f"households {f['households']:.0f} a map, villages {f['villages']:.0f}; barrels brewed {f['barrels']:.2f} a household a year; "
          f"store crocks broken {f['crocks_broken']:.2f} a household a year; land rate {LAND_RATE:.2f} rations an hour")
    print()
    print("## Labour and worth of one piece (game hours; rations at the land rate)")
    print("| Piece | Hours | Worth by labour | Custom today / Proposed |")
    print("| --- | --- | --- | --- |")
    print(f"| Iron bloom (bog ore) | {bloom:.0f} | {bloom * LAND_RATE:.0f} | {WORTH_NOW['bloom']} |")
    for d, h in bars.items():
        print(f"| Copper or tin bar, {d} ore | {h:.0f} | {h * LAND_RATE:.0f} | copper {WORTH_NOW['copper']}, tin {WORTH_NOW['tin']} |")
    print(f"| Clay pot | {clay_pot:.1f} | {clay_pot * LAND_RATE:.1f} | 3 |")
    print()
    for label, scale in (("as VB-739 proposes (kettle 2 bars, pot 2 bars)", 1), ("with half the bars (kettle 1 bar, pot 1; a bar of about 10 kg)", 0.5)):
        g = goods(bars["surface"], scale, f)
        print(f"## The kettle and the bronze pot, {label}; bars from surface ore")
        print("| Good | Labour (h) | Worth by labour | Saves a year (h) | Pays back in (years) | Worth by saving over 25 years |")
        print("| --- | --- | --- | --- | --- | --- |")
        for name, x in g.items():
            print(f"| {name} | {x['cost_h']:.0f} | {x['cost_r']:.0f} | {x['save_h']:.1f} | {x['payback']:.0f} | {x['worth_by_saving']:.0f} |")
        d = demand(f, scale)
        print()
        print(f"Island demand: copper {d['copper']:.1f} bars a year (kettles {d['kettle']:.1f}, bronze pots {d['pot']:.1f}, bells {d['bell']:.1f}), "
              f"tin {d['tin']:.2f} bars a year")
        print()
    v, both, villages = veins()
    d = demand(f, 0.5)
    print("## Veins on the four maps")
    print("| Metal | Maps with it | Veins | Loads a vein | Villages within 12 / 30 steps | Years one vein lasts the island (half the bars) |")
    print("| --- | --- | --- | --- | --- | --- |")
    for k, x in v.items():
        lo, hi = min(x["loads"]), max(x["loads"])
        rate = d[k]  # bars a year at VB-738's 4 loads a bar, goods taking half the bars
        print(f"| {k} | {x['maps']} of 4 | {x['veins']} | {lo} to {hi} | {x['near12']} / {x['near30']} of {villages} | "
              f"{lo / BAR['ore'] / rate:.0f} to {hi / BAR['ore'] / rate:.0f} |")
    print(f"Both metals on the same map: {both} of 4.")


if __name__ == "__main__":
    main()
