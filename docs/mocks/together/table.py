"""Print a scenario table from results.json: mean over replicates (and islands) of key indicators. python3 table.py results.json [island]"""
import json, sys, collections
import numpy as np
R = json.load(open(sys.argv[1]))
isl = sys.argv[2] if len(sys.argv) > 2 else None
K = ["people", "hunger", "tools", "miners", "fishers", "servers", "merchants", "blooms_sold", "herring", "calls", "exports", "debt", "bound", "wood", "cold_lost", "churches", "parish", "tenants", "harbour_hh", "wealth_gini", "salt_short"]
g = collections.defaultdict(list)
for r in R:
    if isl and isl not in r["island"]:
        continue
    g[r["scenario"]].append(r)
print("%-28s" % "scenario" + "".join("%9s" % k[:9] for k in K) + "  town%")
for sc, L in g.items():
    if len(sys.argv) > 3 and not any(x in sc for x in sys.argv[3].split(",")):
        continue
    print("%-28s" % sc[:28] + "".join("%9.2f" % np.mean([x[k] for x in L]) for k in K) + "  %4.0f" % (100 * np.mean([x["town_year"] is not None for x in L])))
