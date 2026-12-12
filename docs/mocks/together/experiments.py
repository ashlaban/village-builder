"""The experiments of the working-together prototype: every island, every scenario, several replicates (model.py).

    python3 experiments.py OUT_DIR ISLAND.json [ISLAND.json ...] [--reps 6] [--years 100] [--jobs 4]

Scenarios: base (today's systems), all (every future system), each system alone (base + X), all but each (all - X), every pair
(base + X + Y), and sensitivities on all (charcoal gain, farm iron need, the skipper's voyage cost, the parish reach).
Writes OUT_DIR/results.json (a summary of the last 20 years of each run) and OUT_DIR/series.json (yearly means for base and all).
"""

import itertools
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import model  # noqa: E402

S = list(model.SYSTEMS)


def scenarios():
    sc = {"base": ([], {}), "all": (S, {})}
    for x in S:
        sc["+" + x] = ([x], {})
        sc["all-" + x] = ([y for y in S if y != x], {})
    for x, y in itertools.combinations(S, 2):
        sc[f"+{x}+{y}"] = ([x, y], {})
    for g in (1.0, 10.0):
        sc[f"all charcoal x{g:g}"] = (S, {"charcoal_gain": g})
    sc["all iron need 0.1"] = (S, {"tool_need": 0.1})
    sc["all voyage 240"] = (S, {"voyage_cost": 240.0})
    sc["all reach 4h"] = (S, {"rite_reach": 4.0})
    sc["all no credit"] = (S, {"credit_limit": 0.0})
    sc["all grow 1%"] = (S, {"grow": 0.01})
    sc["all fast herring 1"] = (S, {"fast_herring": 1.0})
    sc["all fast herring 0.5"] = (S, {"fast_herring": 0.5})
    sc["all wood by boat"] = (S, {"wood_reach": 24.0, "wood_deep": True})
    sc["all service 3000"] = (S, {"service_per": 3000.0})
    sc["all sell share x3"] = (S, {"sell_share": 0.09})
    nm = [y for y in S if y != "mine"]
    sc["all-mine voyage 240"] = (nm, {"voyage_cost": 240.0})
    sc["all-mine no credit"] = (nm, {"credit_limit": 0.0})
    sc["all-mine skins x2"] = (nm, {"skins_hh": 0.5})
    return sc


def one(args):
    path, name, on, over, rep, years = args
    d = model.load_island(path)
    p = replace(model.P(), **over)
    R = model.run(d, on, p, 1000 + rep, years)
    s = model.summarise(R)
    d = R.d
    s.update(island=os.path.basename(path), scenario=name, rep=rep,
             harbour=d["V"][R.harbour]["name"], mine=(d["V"][R.mine]["name"] if R.mine is not None else None),
             fish=d["V"][R.fish_at]["name"], church_at=(d["V"][R.church]["name"] if R.church is not None else None),
             church_list=[(d["V"][c]["name"], y, b) for c, y, b in R.churches])
    ser = None
    if name in ("base", "all") or name.startswith("all-") or name.startswith("+") and name.count("+") == 1:
        keys = ("people", "households", "miners", "fishers", "servers", "merchants", "blooms", "blooms_sold", "tools", "herring", "calls",
                "exports", "imports", "debt", "wood", "carried", "cold", "cold_lost", "churches", "parish", "tenants", "lord_rent", "harbour_hh",
                "harbour_nonfarm", "hunger", "salt_short", "iron_short", "wealth_gini", "charcoal_trees", "wood_bought", "spare_winter")
        ser = {k: [x[k] for x in R.log] for k in keys}
        ser["flows"] = {k: [x["flows"][k] for x in R.log] for k in R.log[0]["flows"]}
        ser["town"] = [1.0 if x["town"] else 0.0 for x in R.log]
    return s, ser


def main():
    out = sys.argv[1]
    islands = [a for a in sys.argv[2:] if a.endswith(".json")]
    opt = lambda k, dflt: int(sys.argv[sys.argv.index("--" + k) + 1]) if "--" + k in sys.argv else dflt
    reps, years, jobs = opt("reps", 6), opt("years", 100), opt("jobs", 4)
    os.makedirs(out, exist_ok=True)
    tasks = [(p, n, on, ov, r, years) for p in islands for n, (on, ov) in scenarios().items() for r in range(reps)]
    res, series = [], {}
    with ProcessPoolExecutor(jobs) as ex:
        for s, ser in ex.map(one, tasks, chunksize=8):
            res.append(s)
            if ser is not None:
                k = s["island"] + "|" + s["scenario"]
                series.setdefault(k, []).append(ser)
    json.dump(res, open(os.path.join(out, "results.json"), "w"))
    # mean series over replicates
    ms = {}
    for k, L in series.items():
        m = {kk: np.mean([x[kk] for x in L], axis=0).round(3).tolist() for kk in L[0] if kk != "flows"}
        m["flows"] = {f: np.mean([x["flows"][f] for x in L], axis=0).round(1).tolist() for f in L[0]["flows"]}
        ms[k] = m
    json.dump(ms, open(os.path.join(out, "series.json"), "w"))
    print(f"{len(res)} runs, {len(islands)} islands, {len(scenarios())} scenarios x {reps} reps -> {out}")


if __name__ == "__main__":
    main()
