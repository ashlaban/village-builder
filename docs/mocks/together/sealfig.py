"""Chart of seals.py's results: python3 sealfig.py SEALS.json OUT_DIR (seal-stock.png, seal-table.json)."""
import collections, json, os, sys
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

D = json.load(open(sys.argv[1])); OUT = sys.argv[2]
INK2, GRID = "#666666", "#e6e6e6"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 10, "axes.edgecolor": "#bbbbbb", "axes.labelcolor": INK2,
                     "xtick.color": INK2, "ytick.color": INK2, "axes.spines.top": False, "axes.spines.right": False,
                     "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.6, "axes.axisbelow": True,
                     "savefig.dpi": 160, "savefig.bbox": "tight", "axes.titleweight": "bold", "axes.titlesize": 11})
S = D["series"]
lines = [("all+seal", "#257de0", "proposed (8 seals a hunter, sea refills 3% a year)"), ("all+seal stock x3", "#00b894", "three times the seals"),
         ("all+seal stock /3", "#f2a600", "a third of the seals"), ("all+seal no inflow", "#d0453a", "no seals from the wider sea"),
         ("all+seal boats today", "#8a63d2", "boats as today: hunt only when the sound ice bears")]
fig, ax = plt.subplots(1, 2, figsize=(12, 4.2))
for sc, col, lab in lines:
    y = S[sc]["seal_stock"]; ax[0].plot(range(len(y)), np.array(y) * 100, color=col, lw=2, label=lab)
    y = S[sc]["seals"]; ax[1].plot(range(len(y)), y, color=col, lw=2, label=lab)
ax[0].set_title("Seals left (share of a full stock, %)", loc="left"); ax[0].set_ylim(0, 105); ax[0].set_xlabel("game years")
ax[1].set_title("Seals taken a game year (island, mean of 8)", loc="left"); ax[1].set_ylim(0, None); ax[1].set_xlabel("game years")
h, l = ax[1].get_legend_handles_labels(); fig.legend(h, l, frameon=False, fontsize=9, loc="lower center", ncol=3, bbox_to_anchor=(0.5, -0.12))
fig.text(0.01, -0.17, "Model, all systems on, 8 islands x 6 runs. The hunt starts in year 0. Proposed numbers; no historical catch figures found.", color=INK2, fontsize=8.5)
fig.savefig(os.path.join(OUT, "seal-stock.png")); print("ok")
