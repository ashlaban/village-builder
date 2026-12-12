"""Charts of sweep.py's results: python3 sweepfig.py SWEEP.json OUT_DIR (sweep-charcoal.png, sweep-herring.png, sweep.json)."""
import collections, json, os, sys
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

R = json.load(open(sys.argv[1])); OUT = sys.argv[2]
INK2, GRID = "#666666", "#e6e6e6"
FOOT, BOAT, FISH = "#257de0", "#00b894", "#f2a600"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 10, "axes.edgecolor": "#bbbbbb", "axes.labelcolor": INK2,
                     "xtick.color": INK2, "ytick.color": INK2, "axes.spines.top": False, "axes.spines.right": False,
                     "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.6, "axes.axisbelow": True,
                     "savefig.dpi": 160, "savefig.bbox": "tight", "axes.titleweight": "bold", "axes.titlesize": 11})
by = collections.defaultdict(list)
for r in R: by[r["scenario"]].append(r)
def mean(sc, k):
    v = [(x.get(k) if x.get(k) is not None else 0) for x in by[sc]]
    return float(np.mean(v))
def town(sc): return float(np.mean([1.0 if x.get("town_year") is not None else 0.0 for x in by[sc]]))
G = [1, 1.5, 2, 2.5, 3, 4, 5, 7, 10]
panels = [("miners", "Miner households"), ("blooms_sold", "Blooms sold a game year"), ("debt", "Skipper's debt (rations)"),
          ("cold_lost", "Households lost to cold a game year"), ("town", "Runs with a harbour town"), ("tools", "Farm tools kept whole")]
fig, ax = plt.subplots(2, 3, figsize=(12, 6.6))
table = {"charcoal": {}, "herring": {}}
for a, (k, t) in zip(ax.flat, panels):
    for tag, col, lab in (("", FOOT, "firewood on foot"), (" boat", BOAT, "firewood by boat too")):
        ys = [town(f"charcoal {g:g}{tag}") if k == "town" else mean(f"charcoal {g:g}{tag}", k) for g in G]
        a.plot(G, ys, color=col, lw=2, marker="o", ms=4, label=lab)
        table["charcoal"].setdefault(lab, {})[k] = [round(y, 3) for y in ys]
    a.set_xscale("log"); a.set_xticks(G); a.set_xticklabels([f"{g:g}" for g in G]); a.minorticks_off()
    a.axvline(3, color="#999999", lw=1, ls="--"); a.set_title(t, loc="left")
    if k == "town": a.yaxis.set_major_formatter(matplotlib.ticker.PercentFormatter(1.0))
for a in ax[1]: a.set_xlabel("Charcoal yield, times history")
for a, (k, t) in zip(ax.flat, panels):
    if k in ("town", "tools"): a.set_ylim(0, 1.05)
    else: a.set_ylim(bottom=0)
ax[0, 0].legend(frameon=False, loc="upper left")
fig.suptitle("The iron chain needs charcoal at about 2 to 3 times the historical yield; firewood by boat lifts the town at every yield", x=0.01, ha="left", fontsize=12, fontweight="bold")
fig.text(0.01, -0.01, "All systems on, 8 islands x 6 runs, last 20 of 100 game years. 1 = the historical charcoal yield; dashed line: the report's choice of 3.", color=INK2, fontsize=9)
fig.tight_layout(); fig.savefig(os.path.join(OUT, "sweep-charcoal.png")); plt.close(fig)
H = [0.25, 0.5, 1, 1.5, 2, 3]
fig, ax = plt.subplots(1, 3, figsize=(12, 3.4))
for a, (k, t) in zip(ax, [("fishers", "Fisher households"), ("town", "Runs with a harbour town"), ("cold_lost", "Households lost to cold a game year")]):
    ys = [town(f"herring {h:g}") if k == "town" else mean(f"herring {h:g}", k) for h in H]
    a.plot(H, ys, color=FISH, lw=2, marker="o", ms=4); a.set_title(t, loc="left"); a.set_xlabel("Fast-day herring, rations a person a game year"); a.set_ylim(bottom=0)
    a.axvline(2, color="#999999", lw=1, ls="--")
    if k == "town": a.yaxis.set_major_formatter(matplotlib.ticker.PercentFormatter(1.0)); a.set_ylim(0, 1.05)
    table["herring"][k] = [round(y, 3) for y in ys]
fig.suptitle("Fishers, and with them the town, scale with fast-day demand", x=0.01, ha="left", fontsize=12, fontweight="bold")
fig.tight_layout(); fig.savefig(os.path.join(OUT, "sweep-herring.png")); plt.close(fig)
json.dump({"charcoal_gain": G, "fast_herring": H, **table}, open(os.path.join(OUT, "sweep.json"), "w"), indent=1)
print(json.dumps(table)[:1500])
