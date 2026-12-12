"""The seal hunt with the other future systems (Kim, 12 Dec: "Add seal hunting to the mix as well"). model.py's `seal` switch.

    python3 seals.py OUT_DIR ISLAND.json [...] [--reps 6] [--years 100] [--jobs 4]

Scenarios: the seal hunt alone and beside each system it touches (the skipper: cargo; the church: fast-day meat; the fishing hamlet:
nets robbed; the mine: the other cargo), all systems with and without it, and its sensitivities (boats as today, the stock, the catch).
Writes OUT_DIR/seals.json: a summary of the last 20 years of each run, and the yearly means of a few series.
"""
import json, os, sys
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import model  # noqa: E402

S = list(model.SYSTEMS)
NM = [x for x in S if x != "mine"]


def scenarios():
    sc = {
        "base": ([], {}), "+seal": (["seal"], {}),
        "+skipper": (["skipper"], {}), "+skipper+seal": (["skipper", "seal"], {}),
        "+church+fishing": (["church", "fishing"], {}), "+church+fishing+seal": (["church", "fishing", "seal"], {}),
        "+fishing": (["fishing"], {}), "+fishing+seal": (["fishing", "seal"], {}),
        "+church+seal": (["church", "seal"], {}),
        "+skipper+merchant": (["skipper", "merchant"], {}), "+skipper+merchant+seal": (["skipper", "merchant", "seal"], {}),
        "all": (S, {}), "all+seal": (S + ["seal"], {}),
        "all-mine": (NM, {}), "all-mine+seal": (NM + ["seal"], {}),
        "all+seal boats today": (S + ["seal"], {"seal_boats": 0.02}),
        "all-mine+seal boats today": (NM + ["seal"], {"seal_boats": 0.02}),
        "all+seal stock /3": (S + ["seal"], {"seal_K": 40.0}),
        "all+seal stock x3": (S + ["seal"], {"seal_K": 360.0}),
        "all+seal no inflow": (S + ["seal"], {"seal_inflow": 0.0}),
    }
    for k in (2.0, 4.0, 16.0):
        sc[f"all-mine+seal catch {k:g}"] = (NM + ["seal"], {"seal_per": k})
    for g in (2.0, 8.0):
        sc[f"all-mine+seal goods {g:g}"] = (NM + ["seal"], {"seal_goods": g})
    return sc


KEYS = ("people", "fishers", "debt", "tools", "hunger", "seals", "seal_stock", "hunters", "exports", "harbour_hh", "spare_winter")


def one(args):
    path, name, on, over, rep, years = args
    d = model.load_island(path)
    R = model.run(d, on, replace(model.P(), **over), 1000 + rep, years)
    s = model.summarise(R)
    s.update(island=os.path.basename(path), scenario=name, rep=rep, outer_villages=int(R.outer.sum()), villages=int(R.n))
    ser = {k: [x[k] for x in R.log] for k in KEYS}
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
        for s, ser in ex.map(one, tasks, chunksize=4):
            res.append(s)
            series.setdefault(s["scenario"], []).append(ser)
    ms = {k: {kk: np.mean([x[kk] for x in L], axis=0).round(3).tolist() for kk in KEYS} for k, L in series.items()}
    json.dump({"runs": res, "series": ms}, open(os.path.join(out, "seals.json"), "w"))
    print(f"{len(res)} runs -> {out}")


if __name__ == "__main__":
    main()
