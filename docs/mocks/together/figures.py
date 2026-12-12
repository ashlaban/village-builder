"""The report's charts, from the experiment's results and the islands (python3 figures.py EXP_DIR ISLANDS_DIR TODAY.json OUT_DIR).
Colours: the dataviz reference palette, one fixed slot per system, never cycled."""
import json
import os
import sys
import glob
import collections

import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Patch, RegularPolygon
from matplotlib.lines import Line2D

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import model  # noqa: E402

EXP, ISL, TODAY, OUT = sys.argv[1:5]
os.makedirs(OUT, exist_ok=True)
R = json.load(open(os.path.join(EXP, "results.json")))
SER = json.load(open(os.path.join(EXP, "series.json")))
TOD = json.load(open(TODAY))
FEAT = "y20-medium-s1.json"

INK, INK2, GRID, SURF = "#191919", "#666666", "#e6e6e6", "#ffffff"
C = dict(mine="#257de0", charcoal="#f47230", skipper="#00b894", fishing="#f2a600", merchant="#ee7fac", peddler="#008a17",
         church="#6a4ce2", estate="#ec4647")
KIND = dict(farm="#c9c3b6", miners=C["mine"], fishers=C["fishing"], servers=C["skipper"], merchants=C["merchant"])
NAMES = dict(mine="Mine", charcoal="Charcoal sold to the mine", skipper="Skipper (skuta)", fishing="Fishing hamlet", merchant="Merchants",
             peddler="Peddler", church="Church", estate="Estate")
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 10, "axes.edgecolor": "#bbbbbb", "axes.labelcolor": INK2,
                     "xtick.color": INK2, "ytick.color": INK2, "axes.spines.top": False, "axes.spines.right": False,
                     "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.6, "axes.axisbelow": True, "figure.dpi": 100,
                     "savefig.dpi": 160, "savefig.bbox": "tight", "axes.titleweight": "bold", "axes.titlesize": 11})

by = collections.defaultdict(list)
for r in R:
    by[(r["island"], r["scenario"])].append(r)
islands = sorted(set(r["island"] for r in R))
label = lambda f: f.replace("y20-", "").replace(".json", "").replace("-s", " seed ")


def mean(isl, sc, k):
    L = by[(isl, sc)]
    return float(np.mean([x[k] if x[k] is not None else 0 for x in L]))


def town(isl, sc, k="town_year"):
    return float(np.mean([x[k] is not None for x in by[(isl, sc)]]))


def allmean(sc, k):
    return float(np.mean([mean(i, sc, k) for i in islands]))


def save(fig, name):
    fig.savefig(os.path.join(OUT, name), facecolor=SURF)
    plt.close(fig)
    print(name)


# ---- 1. the islands and where each system went ------------------------------------------------------------------------------------
def draw_island(ax, path, sc="all", detail=True):
    d = json.load(open(path))
    T = d["tiles"]
    water = np.array(T["water"]); hx = np.array(T["hx"], float); hy = np.array(T["hy"], float)
    trees = np.array(T["trees"], float); tmax = np.array(T["treesMax"], float); biome = np.array(T["biome"])
    land = water == 0
    sz = (d.get("COLS", 280))
    s = (22 if sz <= 180 else 9.5) * (1.0 if detail else 0.3)
    ax.scatter(hx[~land], -hy[~land], s=s, c="#dbe9f2", marker="h", linewidths=0)
    col = np.where(tmax > 0, 0, 1)
    dens = np.clip(trees / 80.0, 0, 1)
    g = np.array([[0.93, 0.90, 0.82]]) * (1 - dens[:, None]) + np.array([[0.36, 0.55, 0.33]]) * dens[:, None]
    g[biome == 10] = [0.80, 0.77, 0.70]; g[biome == 11] = [0.72, 0.70, 0.68]; g[biome == 12] = [0.95, 0.95, 0.95]
    ax.scatter(hx[land], -hy[land], s=s, c=g[land], marker="h", linewidths=0)
    riv = np.array(T["river"]) >= 40
    ax.scatter(hx[riv & land], -hy[riv & land], s=s * 0.5, c="#5d9cc9", marker="h", linewidths=0)
    run = by[(os.path.basename(path), sc)][0]
    dd = model.load_island(path)
    V = dd["V"]
    x = np.array([v["x"] for v in V], float); y = -np.array([v["y"] for v in V], float)
    hh = np.array([v["households"] for v in V], float)
    names = [v["name"] for v in V]
    ch = [c[0] for c in run["church_list"]] if run.get("church_list") else []
    # parishes: a faint ring of 2 travel hours is not drawable; mark the churches
    ax.scatter(x, y, s=8 + hh * 6, facecolor="#ffffff", edgecolor=INK, linewidths=0.8, zorder=3)
    if d["saltSprings"]:
        t = d["saltSprings"][0]
        ax.scatter([hx[t]], [-hy[t]], marker="D", s=46, facecolor="#ffffff", edgecolor=INK, linewidths=1.2, zorder=4)
        if detail:
            ax.annotate("salt spring", (hx[t], -hy[t]), xytext=(6, -10), textcoords="offset points", fontsize=8, color=INK)
    def mark(name, color, mk, sz=150, txt=None, off=(8, 6)):
        if name is None:
            return
        if name.startswith("Gruvbyn"):
            ms = model.mine_site(dd)["site"]
            px, py = hx[ms["tile"]], -hy[ms["tile"]]
        else:
            k = names.index(name)
            px, py = x[k], y[k]
        ax.scatter([px], [py], s=sz, marker=mk, facecolor=color, edgecolor="#ffffff", linewidths=1.2, zorder=5)
        if detail and txt:
            ax.annotate(txt, (px, py), xytext=off, textcoords="offset points", fontsize=8.5, color=INK, weight="bold",
                        bbox=dict(boxstyle="round,pad=0.2", fc="#ffffff", ec="none", alpha=0.8))
    for nm in ch:
        mark(nm, C["church"], "^", 70)
    mark(run["harbour"], C["skipper"], "s", 170, f"harbour: {run['harbour']}", (9, 8))
    if run["mine"]:
        mark(run["mine"], C["mine"], "o", 170, f"mine: {run['mine']}", (9, -14))
    if run["fish"] and run["fish"] != run["harbour"]:
        mark(run["fish"], C["fishing"], "P", 140, f"fishers: {run['fish']}")
    for m in d.get("mineSites", []):
        ax.scatter([hx[m["tile"]]], [-hy[m["tile"]]], marker="x", s=18, c=C["mine"], linewidths=1, zorder=4)
    ax.set_aspect("equal"); ax.axis("off")
    return run


fig, ax = plt.subplots(figsize=(11, 8.2))
run = draw_island(ax, os.path.join(ISL, FEAT))
ax.set_title(f"Where the systems settle on the real island (populous, medium, seed 1, game year 20): all systems on", loc="left")
leg = [Line2D([], [], marker="s", ls="", mfc=C["skipper"], mec="w", ms=10, label="the harbour (skuta calls, fishers)"),
       Line2D([], [], marker="o", ls="", mfc=C["mine"], mec="w", ms=10, label="the mine (rock ore + stream)"),
       Line2D([], [], marker="x", ls="", c=C["mine"], ms=7, label="rock iron ore (hidden vein)"),
       Line2D([], [], marker="^", ls="", mfc=C["church"], mec="w", ms=8, label="parish churches, in the order raised"),
       Line2D([], [], marker="o", ls="", mfc="w", mec=INK, ms=8, label="village (size: households)"),
       Line2D([], [], marker="D", ls="", mfc="w", mec=INK, ms=7, label="the one salt spring"),
       Patch(fc="#5c8c54", label="forest (darker: more trees)"), Patch(fc="#5d9cc9", label="streams (catchment 40+)")]
ax.legend(handles=leg, loc="upper left", bbox_to_anchor=(1.0, 1.0), fontsize=8.5, frameon=False)
save(fig, "map-featured.png")

fig, axs = plt.subplots(2, 4, figsize=(16, 8.6))
for ax, isl in zip(axs.flat, islands):
    draw_island(ax, os.path.join(ISL, isl), detail=False)
    ax.set_title(label(isl), loc="left", fontsize=10)
fig.legend(handles=leg[:6], loc="lower center", ncol=6, fontsize=9, frameon=False)
save(fig, "map-all.png")

# ---- 2. what each system adds when the others are there (all minus X) ---------------------------------------------------------------
IND = [("specialists", "non-farming households, share", 1, "{:+.1%}"),
       ("tools", "tool condition (0.5 wooden .. 1 whole)", 1, "{:+.2f}"),
       ("salt_short", "salt short, measures/yr", -1, "{:+.0f}"),
       ("debt", "owed to the skipper, rations", -1, "{:+.0f}"),
       ("cold_lost", "households lost to cold/yr", -1, "{:+.2f}"),
       ("herring", "salt herring sold/yr, rations", 1, "{:+.0f}"),
       ("town", "harbour becomes a town, share of runs", 1, "{:+.0%}")]


def val(isl, sc, k):
    return town(isl, sc) if k == "town" else mean(isl, sc, k)


sysl = list(model.SYSTEMS)
M = np.zeros((len(sysl), len(IND))); Ma = np.zeros_like(M)
for i, s in enumerate(sysl):
    for j, (k, _, sign, _) in enumerate(IND):
        M[i, j] = np.mean([val(isl, "all", k) - val(isl, "all-" + s, k) for isl in islands])
        Ma[i, j] = np.mean([val(isl, "+" + s, k) - val(isl, "base", k) for isl in islands])
json.dump(dict(systems=sysl, indicators=[x[0] for x in IND], leave_one_out=M.tolist(), alone=Ma.tolist()), open(os.path.join(OUT, "contrib.json"), "w"))


def heat(Mx, title, name):
    fig, ax = plt.subplots(figsize=(12.5, 5.2))
    sign = np.array([x[2] for x in IND])
    good = Mx * sign
    scale = np.max(np.abs(good), axis=0) + 1e-9
    Z = good / scale
    cmap = matplotlib.colors.LinearSegmentedColormap.from_list("div", ["#d1495b", "#f2f2f2", "#2a7fbf"])
    ax.imshow(Z, cmap=cmap, vmin=-1, vmax=1, aspect="auto")
    for i in range(Mx.shape[0]):
        for j in range(Mx.shape[1]):
            ax.text(j, i, IND[j][3].format(Mx[i, j]), ha="center", va="center", fontsize=8.5, color=INK)
    import textwrap
    ax.set_xticks(range(len(IND))); ax.set_xticklabels([textwrap.fill(x[1], 18) for x in IND], fontsize=8.5)
    ax.xaxis.tick_top()
    ax.set_yticks(range(len(sysl))); ax.set_yticklabels([NAMES[s] for s in sysl])
    ax.grid(False)
    ax.set_title(title, loc="left")
    ax.set_title(title, loc="left", pad=46)
    fig.text(0.01, 0.0, "Blue: better for the island, red: worse (scaled per column). Mean over 8 islands × 6 runs, game years 101-120.",
             fontsize=8.5, color=INK2)
    save(fig, name)


heat(M, "What each system adds when all the others are on (all minus that one)", "leave-one-out.png")
heat(Ma, "What each system does alone, on today's game (base plus that one)", "alone.png")

# ---- 3. pairs: does B make A worth more? synergy on non-farming households ------------------------------------------------------------
def pair_matrix(k):
    n = len(sysl)
    S = np.full((n, n), np.nan)
    for a in range(n):
        for b in range(a + 1, n):
            nm = f"+{sysl[a]}+{sysl[b]}"
            v = np.mean([val(isl, nm, k) - val(isl, "+" + sysl[a], k) - val(isl, "+" + sysl[b], k) + val(isl, "base", k) for isl in islands])
            S[a, b] = S[b, a] = v
    return S


for k, ttl, fmt, nm in (("specialists", "Pairs: extra non-farming households from having both (share of all households)", "{:+.1%}", "pairs-specialists.png"),
                        ("tools", "Pairs: extra tool condition from having both", "{:+.2f}", "pairs-tools.png"),
                        ("salt_short", "Pairs: change in salt short from having both (measures a year; negative is better)", "{:+.0f}", "pairs-salt.png")):
    S = pair_matrix(k)
    fig, ax = plt.subplots(figsize=(8.6, 7))
    lim = np.nanmax(np.abs(S)) + 1e-9
    sign = -1 if k == "salt_short" else 1
    cmap = matplotlib.colors.LinearSegmentedColormap.from_list("div", ["#d1495b", "#f2f2f2", "#2a7fbf"])
    ax.imshow(np.nan_to_num(S * sign), cmap=cmap, vmin=-lim, vmax=lim)
    for a in range(len(sysl)):
        for b in range(len(sysl)):
            if a != b:
                ax.text(b, a, fmt.format(S[a, b]), ha="center", va="center", fontsize=8, color=INK)
    ax.set_xticks(range(len(sysl))); ax.set_xticklabels([NAMES[s] for s in sysl], rotation=35, ha="right", fontsize=8.5)
    ax.set_yticks(range(len(sysl))); ax.set_yticklabels([NAMES[s] for s in sysl], fontsize=8.5)
    ax.grid(False); ax.set_title(ttl, loc="left", fontsize=10)
    fig.text(0.01, -0.02, "Value(A+B) - Value(A) - Value(B) + Value(today). Blue: the pair does more together than apart.", fontsize=8.5, color=INK2)
    save(fig, nm)
    json.dump(dict(systems=sysl, k=k, S=np.nan_to_num(S).tolist()), open(os.path.join(OUT, f"pairs-{k}.json"), "w"))

# ---- 4. the featured island over 100 years: base against all -------------------------------------------------------------------------
def series(isl, sc):
    return SER[isl + "|" + sc]


fig, axs = plt.subplots(2, 3, figsize=(18, 8.4))
years = np.arange(len(series(FEAT, "all")["people"])) + 20
for ax, sc, ttl in ((axs[0, 0], "base", "Today's systems only"), (axs[0, 1], "all", "All future systems on")):
    s = series(FEAT, sc)
    stack = [np.array(s["households"]) - np.array(s["miners"]) - np.array(s["fishers"]) - np.array(s["servers"]) - np.array(s["merchants"]),
             s["miners"], s["fishers"], s["servers"], s["merchants"]]
    labs = ["farm households", "miners", "fishers", "serving at the harbour", "merchants"]
    ax.stackplot(years, *stack, colors=[KIND[k] for k in ("farm", "miners", "fishers", "servers", "merchants")], labels=labs, edgecolor=SURF, linewidth=0.4)
    ax.set_title(f"{ttl}: households by work", loc="left"); ax.set_xlabel("game year"); ax.set_ylabel("households")
    ax.set_ylim(0, 470)
axs[0, 1].legend(loc="lower right", fontsize=8.5, frameon=True)
s = series(FEAT, "all"); s0 = series(FEAT, "all-mine")
ax = axs[1, 0]
ax.plot(years, s["exports"], color=C["skipper"], lw=2, label="skuta exports, all on")
ax.plot(years, s0["exports"], color=C["skipper"], lw=2, ls="--", label="skuta exports, all but the mine")
ax.plot(years, s0["debt"], color=C["estate"], lw=2, ls="--", label="owed to the skipper, all but the mine")
ax.plot(years, s["debt"], color=C["estate"], lw=2, label="owed to the skipper, all on")
ax.set_title("The skipper: what pays for the salt", loc="left"); ax.set_xlabel("game year"); ax.set_ylabel("rations' worth")
ax.legend(fontsize=8.5)
ax = axs[1, 1]
ax.plot(years, np.array(series(FEAT, "base")["wood"]) * 100, color="#8a8a8a", lw=2, label="forest standing, today")
ax.plot(years, np.array(s["wood"]) * 100, color=C["peddler"], lw=2, label="forest standing, all on")
ax.set_ylabel("% of full cover"); ax.set_xlabel("game year"); ax.set_ylim(70, 100)
ax.set_title("The forest as a whole holds", loc="left"); ax.legend(fontsize=8.5, loc="lower left")
ax = axs[1, 2]
ax.bar(years, series(FEAT, "all")["cold_lost"], color=C["charcoal"], width=0.8, label="all on")
ax.plot(years, series(FEAT, "base")["cold_lost"], color="#8a8a8a", lw=2, label="today")
ax.set_ylabel("households lost to cold a year"); ax.set_xlabel("game year")
ax.set_title("...but the harbour's own wood runs out", loc="left"); ax.legend(fontsize=8.5)
ax = axs[0, 2]
for k, c_, l_ in (("churches", C["church"], "parish churches"), ("tenants", C["estate"], "tenant farms (estate)"), ("miners", C["mine"], "miner households")):
    ax.plot(years, series(FEAT, "all")[k], color=c_, lw=2, label=l_)
ax.set_xlabel("game year"); ax.set_ylabel("count"); ax.set_title("Churches rise, estates do not", loc="left"); ax.legend(fontsize=8.5)
save(fig, "featured-series.png")

# ---- 5. who moves the goods: flows by channel ---------------------------------------------------------------------------------------
CH = ["gathering", "church", "sea merchant", "land merchant", "peddler", "skipper"]
CHC = {"gathering": "#a8a8a8", "church": C["church"], "sea merchant": C["merchant"], "land merchant": "#b5527d", "peddler": C["peddler"], "skipper": C["skipper"]}
scs = ["base", "all", "all-mine", "all-skipper", "all-merchant", "all-church", "all-fishing"]
lab = {"base": "today", "all": "all on", "all-mine": "no mine", "all-skipper": "no skipper", "all-merchant": "no merchants", "all-church": "no church", "all-fishing": "no fishers"}
fig, ax = plt.subplots(figsize=(12, 4.8))
left = np.zeros(len(scs))
for ch in CH:
    v = np.array([np.mean([np.mean([x["flows"].get(ch, 0) for x in by[(isl, sc)]]) for isl in islands]) for sc in scs])
    ax.barh(range(len(scs)), v, left=left, color=CHC[ch], label=ch, edgecolor=SURF, linewidth=1.5, height=0.6)
    left += v
ax.set_yticks(range(len(scs))); ax.set_yticklabels([lab[s] for s in scs]); ax.invert_yaxis()
ax.set_xlabel("goods moved between villages and off the map, rations' worth a game year (mean of 8 islands)")
ax.legend(ncol=6, fontsize=8.5, loc="lower right", frameon=False, bbox_to_anchor=(1, 1))
ax.set_title("Who moves the goods", loc="left", pad=24)
save(fig, "channels.png")

# ---- 6. the calendar: one game year, every system's work and its days -----------------------------------------------------------------
rows = [
    ("Farm (today)", [(0, 12, "sow, plough", 0.55), (12, 24, "hay, fallow", 0.45), (24, 36, "harvest, threshing", 0.8), (36, 48, "firewood, crafts", 0.35)], "#8a8a8a"),
    ("Mine", [(0, 12, "blast at spring flood; refine osmund", 0.8), (12, 24, "fire-setting at the face", 0.9), (24, 36, "charcoal stacks; autumn blast", 0.8), (36, 48, "sledge ore + charcoal", 0.7)], C["mine"]),
    ("Charcoal sellers", [(24, 36, "fell + burn to order", 0.6), (36, 44, "sledge to the furnace", 0.5)], C["charcoal"]),
    ("Fishing hamlet", [(2, 10, "spring herring", 0.8), (12, 24, "nets, seals, fields", 0.4), (26, 34, "autumn herring, salting", 0.9)], C["fishing"]),
    ("Skipper calls", [(14, 16, "1st call", 1.0), (32, 34, "2nd call", 1.0)], C["skipper"]),
    ("Sea merchant", [(4, 34, "fairs near water while it is open", 0.5)], C["merchant"]),
    ("Peddler", [(37, 47, "winter sled round over the ice (~10.5 days)", 0.7)], C["peddler"]),
    ("Church", [(0, 1, "spring", 1.0), (18, 19, "summer", 1.0), (43, 44, "winter", 1.0)], C["church"]),
    ("Yearly gathering", [(36, 39, "winter days 1-3", 0.7)], "#a8a8a8"),
    ("Salt trip", [(14, 22, "summer trip to the spring", 0.5)], "#7a7a7a"),
    ("Brook mill turns", [(4, 12, "spring 5-12", 0.5), (31, 35, "autumn 7-10", 0.5)], "#5d9cc9"),
    ("Estate (avrad days)", [(26, 30, "harvest days owed", 0.6)], C["estate"]),
]
fig, ax = plt.subplots(figsize=(14, 6.2))
for i, (nm, spans, colr) in enumerate(rows):
    for a, b, txt, w in spans:
        ax.add_patch(plt.Rectangle((a, i - 0.34), b - a, 0.68, color=colr, alpha=0.35 + 0.55 * w, lw=0))
        if b - a >= 6:
            ax.text((a + b) / 2, i, txt, ha="center", va="center", fontsize=7.6, color=INK)
        else:
            ax.text(b + 0.3, i, txt, ha="left", va="center", fontsize=7.6, color=INK)
for x in (12, 24, 36):
    ax.axvline(x, color="#bbbbbb", lw=1)
ax.set_xlim(0, 48); ax.set_ylim(len(rows) - 0.5, -0.5)
ax.set_yticks(range(len(rows))); ax.set_yticklabels([r[0] for r in rows])
ax.set_xticks([6, 18, 30, 42]); ax.set_xticklabels(["spring (game days 0-11)", "summer (12-23)", "autumn (24-35)", "winter (36-47)"])
ax.grid(False)
ax.set_title("One game year (48 game days = 1 real year; a game day = 1 real week): when each system works", loc="left")
save(fig, "calendar.png")

# ---- 7. sensitivity: all on, one assumption changed ------------------------------------------------------------------------------------
SENS = [("all charcoal x1", "charcoal yields x1 (honest)"), ("all charcoal x10", "charcoal yields x10"), ("all iron need 0.1", "farms need 0.1 bloom/yr (not 0.35)"),
        ("all voyage 240", "a call costs the skipper 240 (not 120)"), ("all reach 4h", "parish reach 4 travel hours (not 2)"), ("all no credit", "no credit at the skuta"),
        ("all grow 1%", "households grow 1%/yr (not 2.2%)"), ("all fast herring 1", "fast days want 1 ration of herring/person (not 2)"),
        ("all fast herring 0.5", "fast days want 0.5"), ("all wood by boat", "firewood by boat from 24 h away, from standing wood too"), ("all service 3000", "a serving household per 3,000 of trade (not 1,500)"), ("all sell share x3", "3x more farms sold in distress")]
K2 = [("specialists", "non-farm share", "{:.1%}"), ("blooms_sold", "blooms sold/yr", "{:.0f}"), ("cold_lost", "cold losses/yr", "{:.2f}"),
      ("debt", "skipper debt", "{:.0f}"), ("town", "town share", "{:.0%}"), ("tenants", "tenant farms", "{:.1f}")]
tab = []
for sc, nm in [("all", "all on, as chosen")] + SENS:
    tab.append([nm] + [K2f.format(np.mean([val(isl, sc, k) for isl in islands])) for k, _, K2f in K2])
json.dump(dict(cols=["assumption"] + [x[1] for x in K2], rows=tab), open(os.path.join(OUT, "sensitivity.json"), "w"), indent=1)
fig, ax = plt.subplots(figsize=(13, 0.42 * len(tab) + 1))
ax.axis("off")
t = ax.table(cellText=tab, colLabels=["assumption"] + [x[1] for x in K2], loc="center", cellLoc="right", colLoc="right")
t.auto_set_font_size(False); t.set_fontsize(8.5); t.scale(1, 1.35)
for (r_, c_), cell in t.get_celld().items():
    cell.set_edgecolor(GRID)
    if c_ == 0:
        cell._loc = "left"; cell.set_text_props(ha="left")
    if r_ == 0:
        cell.set_text_props(weight="bold", color=INK)
    if r_ == 1:
        cell.set_facecolor("#f4f1fb")
ax.set_title("Sensitivity: all systems on, one assumption changed (mean of 8 islands × 6 runs)", loc="left")
save(fig, "sensitivity.png")

# ---- 8. today's game, measured -----------------------------------------------------------------------------------------------------
ks = sorted(TOD.keys(), key=lambda k: (k.startswith("medium"), k))
fig, axs = plt.subplots(1, 3, figsize=(15, 4.2))
ax = axs[0]
x = np.arange(len(ks))
ax.bar(x - 0.2, [TOD[k]["salt_boiled"] for k in ks], 0.38, color="#7a7a7a", label="boiled at the spring /yr")
ax.bar(x + 0.2, [TOD[k]["salt_held"] for k in ks], 0.38, color="#c9c3b6", label="held at year 20")
ax.set_xticks(x); ax.set_xticklabels([k.replace("small-s", "S").replace("medium-s", "M") for k in ks]); ax.set_title("Salt (measures)", loc="left"); ax.legend(fontsize=8)
ax = axs[1]
ax.bar(x, [TOD[k]["iron_smelted_run"] for k in ks], 0.6, color=C["mine"])
ax.set_xticks(x); ax.set_xticklabels([k.replace("small-s", "S").replace("medium-s", "M") for k in ks]); ax.set_title("Iron smelted in 20 game years, whole island (blooms)", loc="left")
ax = axs[2]
seas = ["spring", "summer", "autumn", "winter"]
idle = [np.mean([TOD[k]["idle"][s] for k in ks]) for s in seas]
ax.bar(range(4), np.array(idle) * 100, 0.6, color="#8a8a8a")
for i, v in enumerate(idle):
    ax.text(i, v * 100 + 1, f"{v:.0%}", ha="center", fontsize=9, color=INK)
ax.set_xticks(range(4)); ax.set_xticklabels(seas); ax.set_title("Idle share of hours (mean of 8 islands, years 16-20)", loc="left"); ax.set_ylim(0, 60)
fig.text(0.01, -0.05, "S = small map, M = medium map; populous scenario, 20 game years on main f58bb7c (GitHub run 48986383201, 48986471325).", fontsize=8.5, color=INK2)
save(fig, "today.png")
