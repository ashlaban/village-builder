"""Sweeps of the two tuning values the chains hang on (model.py), on every island, all systems on:

    python3 sweep.py OUT.json ISLAND.json [ISLAND.json ...] [--reps 6] [--jobs 4]

charcoal_gain (the charcoal yield against history: 1 is honest) with firewood bought by foot only and by boat too, and fast_herring
(the rations of herring a person buys on fast days). Writes one row per run with the last-20-year summary.
"""

import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import experiments  # noqa: E402
import model  # noqa: E402

S = list(model.SYSTEMS)


def cases():
    out = []
    for g in (1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 5.0, 7.0, 10.0):
        out.append((f"charcoal {g:g}", S, {"charcoal_gain": g}))
        out.append((f"charcoal {g:g} boat", S, {"charcoal_gain": g, "wood_reach": 24.0, "wood_deep": True}))
    for h in (0.25, 0.5, 1.0, 1.5, 2.0, 3.0):
        out.append((f"herring {h:g}", S, {"fast_herring": h}))
    return out


def main():
    out = sys.argv[1]
    islands = [a for a in sys.argv[2:] if a.endswith(".json")]
    opt = lambda k, d: int(sys.argv[sys.argv.index("--" + k) + 1]) if "--" + k in sys.argv else d
    reps, jobs = opt("reps", 6), opt("jobs", 4)
    tasks = [(p, n, on, ov, r, 100) for p in islands for n, on, ov in cases() for r in range(reps)]
    with ProcessPoolExecutor(jobs) as ex:
        res = [s for s, _ in ex.map(experiments.one, tasks, chunksize=8)]
    json.dump(res, open(out, "w"))
    print(len(res), "runs ->", out)


if __name__ == "__main__":
    main()
