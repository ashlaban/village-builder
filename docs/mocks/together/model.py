"""The future systems together, on real generated islands: an abstract model.

Prototype for the thread "Investigate how future ideas work together" (12 Dec 2026). Not game code. Every mechanic here is Proposed;
the numbers marked [game] were read from the game (its rules or a 20-year run), [proto] come from an earlier prototype's report
(docs/future/*), [chosen] are this prototype's own choices, recorded with their reasons in the report.

Reads an island written by extract.js from a real run's year-20 save (populous scenario): its villages with their households, people,
wood and the hearths it carries, the forest they reach, ore, streams, shores and the salt spring, and the game's own walking hours.
It runs the island on for YEARS game years, one game year a step, with the season's spare hours counted where they bind, and with each
future system switched on or off:

  mine      a bergsman village at a rock iron ore with a stream for the bellows: osmund iron, charcoal from the wood
  charcoal  charcoal (and timber) sold to the mine from other villages' wood margins, felled to order (Kim, 6 Dec: B)
  skipper   an off-map skuta calling at THE harbour twice a year: salt, cloth and iron in; iron, skins and seal products out
  fishing   a fishing hamlet salting herring for the market (Kim, 5 Dec: only once boats and a market exist)
  merchant  a sea merchant (small boat, landings) and a land merchant (cart, one island) dealing between gatherings
  peddler   a winter sled round from the harbour to the far villages, stock on credit
  church    a parish church: three gatherings a year for every village within 2 travel hours; fast days want herring
  estate    land bought from households in distress by the rich, held for a fixed avrad; big men; the big mill
  seal      (added at Kim's ask, 12 Dec; not in SYSTEMS, so the 61 scenarios stay as reported; seals.py runs it) the outer shore's
            seal hunt in late winter and early spring: meat (fish on fast days), train oil and skins out; a stock that can be hunted down
  town      not a switch: whether the harbour becomes a town (15+ households, half the work not farming, 3 years running)

Units: game units throughout. A ration is one adult's food for a game day (a real week); a game year is 48 game days, 4 seasons of 12;
a game day has 12 working hours. Worth is in rations (sim/norms: a bloom 30, a measure of salt 2, keeping food 1.5).

    python3 model.py ISLAND.json [--years 100] [--reps 6] [--scenarios all] [--out DIR]
"""

import argparse
import json
import math
import os
from dataclasses import dataclass, field, asdict, replace

import numpy as np

SEASONS = ("spring", "summer", "autumn", "winter")
SYSTEMS = ("mine", "charcoal", "skipper", "fishing", "merchant", "peddler", "church", "estate")


@dataclass
class P:
    # ---- the farming household, as the game runs it at year 20 (4 small islands, accounts) ----
    need_person: float = 37.5        # [game] rations a person a game year (161 a household of 4.3)
    pon_p50: float = 2.8             # [game] food produced over need, a household's median (p10 ~1.0, p90 ~5.3)
    pon_sigma: float = 0.75          # [game] fitted to p10/p90 of produced over need
    weather_sd: float = 0.18         # [chosen] the year's luck, island-wide
    idle: tuple = (0.28, 0.32, 0.25, 0.48)  # [game] share of hours idle by season (spring..winter), year 20
    worker_share: float = 0.55       # [chosen] members who work (7 and older, not small children)
    season_hours: float = 144.0      # [game] 12 game days x 12 hours
    grow: float = 0.022              # [game] households' growth a year where wood and room allow (1.5-3.5% in the runs)
    keep_years: float = 1.0          # [game] grain kept past a year spoils: a surplus is worth nothing unless it moves
    # ---- wood (sim/territory, WOOD) ----
    hearth_trees: float = 22.0       # [game] trees a hearth burns a game year (since #784)
    regrow_years: float = 30.0       # [game] WOOD.regrow
    carry: float = 0.67              # [game] WOOD.carry: share of regrowth counted for hearths; the rest is the margin
    margin_used: float = 0.5         # [chosen] of the margin, the share clearing, building timber and fences already take
    # ---- iron ----
    bloom_kg: float = 25.0           # [chosen] a bloom's weight, so that a farm's tools need ~9 kg a year (history: 5-10 kg)
    tool_need: float = 0.35          # [game, derived] blooms a household needs a year to keep its tools whole (TOOLS.wear 0.001 an
                                     #   hour of edge work x ~350 hours; mendIron 0.1 a mend of 0.1); today ~0.01 is used
    tool_gain: float = 0.075         # [game] TOOLS.share 0.15 at condition 0.5 (wooden) against whole: field work 7.5% slower
    bog_reach: int = 12              # [game] steps: a household smelts bog ore it can dig near its farm (IRON, DIG)
    bog_hours: float = 22.0          # [game] hours a bloom: dig 4 loads, smelt 10 h with 2 hands, 6 loads of firewood
    bog_trees: float = 2.0           # [game] trees a bloom's firewood (6 loads)
    bog_take: float = 0.25           # [game, chosen] households near a bog that actually smelt (today almost none do: urgency 0.5)
    # ---- the mine (docs/future/mining-village) ----
    miner_blooms: float = 48.0       # [proto] 1.2 t osmund a bergsman household a year = 48 blooms of 25 kg
    furnace_blooms: float = 290.0    # [proto] a furnace's year: ~26 blowing days of spring and autumn high water, 280 kg a day
    miner_food_own: float = 0.26     # [proto] share of its food a bergsman household grows
    charcoal_trees_t: float = 48.0   # [proto] honest: 130 m3 wood a tonne of osmund, a game tree ~2.7 m3 (regrowth equivalence)
    charcoal_gain: float = 3.0       # [chosen] Kim 6 Dec: the charcoal burning yields extra (compression in the conversion): x3
    mine_year: int = 5               # [chosen] the vein is found and the furnace raised in year 5 of the run (prospecting)
    deepen: float = 0.003            # [proto] the pit deepens: effort a bloom grows by 0.3% for each 100 blooms mined
    # ---- worth (sim/norms) and prices ----
    w_bloom: float = 30.0            # [game]
    w_salt: float = 2.0              # [game] a measure
    w_keep: float = 1.5              # [game] a ration of keeping food (salt herring, dried fish)
    w_grain: float = 1.0             # [game] a ration of grain
    w_skins: float = 40.0            # [proto] a timmer of 40 small pelts
    w_cloth: float = 6.0             # [chosen] a length of bought cloth
    export_bloom: float = 0.8        # [chosen] the skipper pays 0.8 of the island's worth for iron (osmund to the Hansa)
    import_markup: float = 1.25      # [proto] what comes in on the skuta costs 1.25 of worth (harbour sim)
    # ---- the skipper (docs/future/natural-harbour, skipper-credit, island-skins) ----
    calls: int = 2                   # [Kim] twice a year
    voyage_cost: float = 120.0       # [proto] rations' worth a call
    skipper_margin: float = 0.2      # [chosen] his margin on what he buys and sells
    skins_hh: float = 0.25           # [proto] timmer of skins a household can take in a winter (squirrel, marten) if it can sell them
    skins_hours: float = 20.0        # [chosen] winter hours a timmer
    seal_hh: float = 6.0             # [proto] seal products (rations' worth) a household of the outer skerries a year, spring
    credit_limit: float = 40.0       # [Kim yes to a limit] a season's catch
    # ---- salt (sim/saltpan, SALT) ----
    salt_base: float = 0.6           # [game] measures a household salts meat and butter with a year (0.1-0.7 today)
    salt_herring: float = 0.12       # [game] FISH.saltPerHerring: measures a ration of herring
    spring_trip: float = 6.0         # [game] measures a household's summer trip to the spring brings home (SALT.yield, trips)
    spring_far: float = 48.0         # [game] SALT.far walking hours: beyond it nobody goes
    # ---- the fishing hamlet (docs/future/fishing-village) ----
    fisher_sale: float = 140.0       # [proto] rations of salt herring a fisher household sells a year (2 fields + all-year fishing)
    fisher_food_own: float = 0.55    # [proto] share of its food a fisher household fishes and grows itself
    herring_specialist: float = 0.15 # [chosen] share of a non-farming household's food bought as herring
    fast_herring: float = 2.0        # [chosen] rations of herring a person a year once a church keeps the fast days
    # ---- the seal hunt (docs/future/fishing-village research, island-skins research; added 12 Dec) ----
    seal_per: float = 8.0            # [chosen] seals a hunting household takes in a season at full stock (no figure found; Kvarken: most men went)
    seal_meat: float = 2.0           # [chosen] rations of meat a seal (a young grey or a ringed seal, ~30 kg of meat)
    seal_goods: float = 4.0          # [chosen] rations' worth of train oil and skin a seal (blubber ~20-80 kg; oil, lamps, tanning, tar)
    seal_hours: float = 90.0         # [chosen] game hours a hunting household gives a season: 2/3 late winter, 1/3 early spring
    seal_share: float = 0.5          # [chosen] outer-shore households that hunt (Kvarken: the village's crews went out together)
    seal_boats: float = 1.0          # [chosen] share of hunters with a boat; without one they hunt only when the sound ice bears
    seal_ice: float = 0.2            # [game] winters the sound ice bears in the middle world (sim/climate: only hard winters, warmth <= -0.5)
    seal_K: float = 120.0            # [chosen] seals at full stock a hunting village's skerries hold (the wider sea refills: see inflow)
    seal_r: float = 0.08             # [chosen] the stock's own growth a year (grey seal ~7-10%)
    seal_inflow: float = 0.03        # [chosen] of K a year swimming in from the wider sea
    seal_rob: float = 0.15           # [research] seals rob nets: the fishers' catch lost at full stock (relative to today's game)
    seal_local: float = 0.3          # [chosen] share of the oil and skins' worth the island itself pays when no skipper takes them out
    # ---- trade channels ----
    back_load: float = 30.0          # [game] a back load; at a gathering a household deals about a load's worth
    gathering_reach: float = 12.0    # [game] GATHERING: a village goes to a host within a day's walk
    rite_reach: float = 2.0          # [game, Kim 7 Dec] 2 travel hours
    gather_cost: float = 0.10        # [chosen] share of worth lost carrying it home from a gathering
    church_cost: float = 0.06        # [chosen]
    merchant_margin: float = 0.20    # [proto] the merchant's share (alpha 0.5 of the saving)
    sea_cap: float = 1350.0          # [proto] rations a year a small boat moves (150 a trip, ~9 legs while the water is open)
    land_cap: float = 1800.0         # [proto] an ox cart (300 a trip, ~6 legs a year on one island's ways)
    merchant_keep: float = 60.0      # [proto, Kim] a merchant stays full-time from 60 rations a year net (part-time below)
    peddler_stock: float = 317.0     # [proto] a round's stock
    peddler_margin: float = 0.25     # [proto] +13 net on a round; greed ruins the route
    peddler_farms: int = 50          # [proto] one peddler to ~50 farms
    # ---- the church (docs/future/church-gathering) ----
    church_cost_r: float = 1500.0    # [chosen] a wooden parish church: ~1,000 game hours of work and the timber, in worth
    church_hours: float = 6.0        # [proto] game hours an adult a gathering
    church_vote_year: int = 30       # [chosen] with no patron, the parish's villages build one together from year 30
    # ---- the estate (docs/future/big-man-estate) ----
    distress: float = 0.25           # [chosen] a household short more than a quarter of its need sells its farm, if a buyer is near
    farm_price: float = 600.0        # [chosen] a farm's price: ~4 years of its usable surplus
    avrad: float = 0.25              # [Kim: fixed avrad only] of a normal year's food, fixed, whatever the harvest
    elite: float = 1.25              # [game] income from others 1.25 of need: elite
    bigmill_cost: float = 2500.0     # [chosen] the big mill and dam; and 4 blooms of iron
    bigmill_save: float = 40.0       # [proto] game hours of quern a household saves where only the brook mill turns (spring, autumn)
    multure: float = 1 / 16          # [chosen] the miller's share
    sell_share: float = 0.03         # [chosen] of the households under need in a year, the share that sells its farm (a buyer near)
    rent_worth: float = 0.15         # [chosen] grain rent turned into worth (sold): the rest is eaten, brewed, given or spoils
    tree_worth: float = 2.25         # [game] a tree's firewood: wood worth 2.25 a quantum of 3 units, ~3 units a tree
    wood_reach: float = 9.0          # [chosen] travel hours a firewood order is carried (sim/woodsale: buyer walks; 9 h is WOOD.beyond's path)
    wood_deep: bool = False          # [chosen] bulk firewood by boat from other villages' standing wood (sensitivity only)
    fell_hours: float = 3.0          # [chosen] game hours to fell a tree and carry or burn it to order
    # ---- town ----
    service_per: float = 1500.0      # [chosen] one serving household (porter, inn, craft) at the harbour for 1,500 rations of trade a year (its ~8% cut feeds it)
    town_hh: int = 15                # [game, Kim 28 Nov] the town label: 15+ households, half the work not farming, 3 years running


def load_island(path):
    d = json.load(open(path))
    V = [v for v in d["villages"] if v["households"] > 0]
    keep = [d["villages"].index(v) for v in V]
    sub = lambda M: np.array([[np.nan if M[i][j] is None else M[i][j] for j in keep] for i in keep], float)
    d["V"] = V
    d["L"], d["Wi"], d["B"], d["BL"] = sub(d["land"]), sub(d["winter"]), sub(d["boatSmall"]), sub(d["boatLarge"])
    return d


# ---------------------------------------------------------------------------------------------------------------------------------
# Sites. The game decides nothing about where these systems go; each rule here is [chosen] and says what it rewards.
# ---------------------------------------------------------------------------------------------------------------------------------
def harbour_site(d):
    """THE harbour: a village whose green is within 2 steps of an ocean shore, the one that reaches most households by small boat
    (households over 1 + boat hours), so that the skuta's goods spread. Ties go to the larger village."""
    V, B = d["V"], d["B"]
    best, bs = None, -1
    for i, v in enumerate(V):
        lg = v["landing"]
        if not lg or lg["steps"] > 2 or not lg["ocean"]:
            continue
        s = sum(V[j]["households"] / (1 + B[i, j]) for j in range(len(V)) if not np.isnan(B[i, j])) + 0.01 * v["households"]
        if s > bs:
            best, bs = i, s
    if best is None:  # no green near an ocean shore: the nearest-to-shore village of the largest island
        best = min(range(len(V)), key=lambda i: (V[i]["landing"]["steps"] if V[i]["landing"] else 99) - V[i]["islandSize"] / 1e4)
    return best


def mine_site(d):
    """The mine: a rock iron ore with a stream of catchment 40+ within 10 steps (ore is sledged in winter to the furnace on the stream;
    the furnace's bellows need the water) and forest near. The best site has most forest within 10 steps, less 500 trees a step to the
    stream. A village within 15 steps works it; with none, a mining hamlet is founded at the site by settlers (Kim, 6 Dec: a mine is a
    path to becoming a lord), its travel hours those of the nearest village by boat plus the walk."""
    sites = [m for m in d.get("mineSites", []) if m["stream"] and m["stream"]["steps"] <= 10]
    if not sites:
        return None
    m = max(sites, key=lambda m: m["trees10"] - 500 * m["stream"]["steps"])
    ids = [v["id"] for v in d["V"]]
    if m["village"] and m["village"]["steps"] <= 15 and m["village"]["id"] in ids:
        return {"site": m, "village": ids.index(m["village"]["id"]), "hamlet": False}
    return {"site": m, "village": None, "hamlet": True}


def add_hamlet(d, m):
    """Append a mining hamlet at site m to the island: no farm households yet; its forest the site's; its hours by its nearest village."""
    V = d["V"]
    near = m["village"]["id"] if m["village"] and m["village"]["id"] in [v["id"] for v in V] else None
    if near is not None:
        k = [v["id"] for v in V].index(near)
        walk = m["village"]["steps"] * 0.19
    else:  # another island: the village with the shortest small-boat way to any landing; its row stands in, plus the crossing
        k = int(np.nanargmin([np.nanmin(np.where(np.isnan(d["B"][i]), np.inf, d["B"][i])) for i in range(len(V))]))
        walk = 2.0 + (m["shore"]["steps"] * 0.19 if m["shore"] else 1.0)
    h = {"id": -1, "name": "Gruvbyn (new)", "tile": m["tile"], "col": m["col"], "row": m["row"], "island": m["island"], "islandSize": m["islandSize"],
         "farms": 0, "households": 0, "pop": 0, "fields": 0, "hearths": None, "woodTiles": 0, "woodTrees": 0, "farTiles": m["tiles27"],
         "farTrees": m["trees27"], "freeTiles": m["tiles27"], "freeTrees": m["trees27"], "iron": {"tile": m["tile"], "steps": 0}, "bog": None,
         "copper": None, "stream": m["stream"], "brook": m["stream"], "salt": None,
         "landing": ({"tile": m["shore"]["tile"], "water": -1, "steps": m["shore"]["steps"], "ocean": m["shore"]["ocean"]} if m["shore"] else None), "houses": []}
    V.append(h)
    for M in ("L", "Wi", "B", "BL"):
        A = d[M]
        n = A.shape[0]
        B_ = np.full((n + 1, n + 1), np.nan)
        B_[:n, :n] = A
        if near is not None or M in ("B", "BL"):
            B_[n, :n] = A[k] + walk
            B_[:n, n] = A[:, k] + walk
        B_[n, k] = B_[k, n] = walk
        B_[n, n] = 0
        d[M] = B_
    return len(V) - 1


def fishing_site(d, harbour):
    """The fishing hamlet: at the harbour when its green is within 2 steps of an ocean shore (Kim: a specialised fishing village only
    once boats and a town give a market, so beside the market); else the ocean-shore village nearest the harbour by boat."""
    V, B = d["V"], d["B"]
    hv = V[harbour]["landing"]
    if hv and hv["steps"] <= 2 and hv["ocean"]:
        return harbour
    c = [i for i, v in enumerate(V) if v["landing"] and v["landing"]["steps"] <= 1 and v["landing"]["ocean"]]
    if not c:
        c = [i for i, v in enumerate(V) if v["landing"] and v["landing"]["steps"] <= 3 and v["landing"]["ocean"]]
    if not c:
        return harbour
    return min(c, key=lambda i: 0 if i == harbour else (B[harbour, i] if not np.isnan(B[harbour, i]) else 99))


def travel(d, i, j):
    """Travel hours between two greens by any means a household has: walking, or a small boat between landings (Kim: island villages
    row to church in their own small boats), each landing's walk added at 1.5 steps to the hour... as the fair merchant's extract."""
    L, B, V = d["L"], d["B"], d["V"]
    best = L[i, j]
    if not np.isnan(B[i, j]) and V[i]["landing"] and V[j]["landing"]:
        h = B[i, j] + 0.19 * (V[i]["landing"]["steps"] + V[j]["landing"]["steps"])
        best = h if np.isnan(best) else min(best, h)
    return best


# ---------------------------------------------------------------------------------------------------------------------------------
# The run
# ---------------------------------------------------------------------------------------------------------------------------------
class Run:
    def __init__(self, d, on, p: P, seed):
        self.d, self.on, self.p = d, set(on), p
        self.r = np.random.default_rng(seed)
        ms = mine_site(d)
        if ms and ms["hamlet"] and "mine" in self.on:
            d = self.d = {**d, "V": list(d["V"])}
            ms["village"] = add_hamlet(d, ms["site"])
        V = d["V"]
        self.n = n = len(V)
        self.hh = np.array([v["households"] for v in V], float)        # farm households
        self.size = np.array([max(2.0, v["pop"] / max(1, v["households"])) if v["households"] else 4.5 for v in V])
        # specialists by village: miners, fishers, merchants, servers (at the harbour); peddler is a member sent out, not a household
        self.miners = np.zeros(n); self.fishers = np.zeros(n); self.servers = np.zeros(n)
        self.sea_m = 0; self.land_m = 0
        # wood: each village's reachable forest within its far reach, shared by nearness (the extract's farTiles split by overlap)
        far = np.array([v["farTrees"] for v in V], float)
        free = np.array([v["freeTrees"] for v in V], float)
        own = np.array([v["woodTrees"] for v in V], float)
        self.K = (own + free / np.maximum(1, self._overlap())) * 1.15   # trees at full cover (standing ~ 85% of full at year 20)
        self.S = self.K / 1.15                                         # standing trees now
        self.carried0 = np.array([v["hearths"] or 0 for v in V], float)
        # iron: a farm's tools, condition 0.5 (wooden) .. 1
        self.tools = np.full(n, 0.55)
        self.bog = np.array([1.0 if (v["bog"] and v["bog"]["steps"] <= p.bog_reach) else 0.0 for v in V])
        self.salt_reach = np.array([1.0 if (v["salt"] and v["salt"]["steps"] / 2.0 <= p.spring_far) else 0.0 for v in V])
        # wealth (rations' worth held in goods of worth), debts to the skipper, land held by others (tenant farms) by village
        self.wealth = np.zeros(n); self.debt = np.zeros(n); self.tenants = np.zeros(n)
        self.lord = None; self.lord_wealth = 0.0; self.lord_rent = 0.0
        self.harbour = harbour_site(d)
        self.mine = ms["village"] if (ms and ms["village"] is not None) else None
        self.mine_info = ms
        self.fish_at = fishing_site(d, self.harbour)
        self.church = None; self.churches = []; self.parish_id = np.full(n, -1); self.parish = np.zeros(n, bool); self.church_year = None; self.church_by = None
        self.bigmill = None; self.bigmill_year = None
        self.skipper_est = 2 * p.voyage_cost; self.skipper_alive = True
        self.blooms_mined = 0.0
        self.town_run = 0; self.town_year = None; self.strict_run = 0; self.strict_year = None
        self.T = np.array([[travel(d, i, j) for j in range(n)] for i in range(n)])
        # the seal hunt: villages of the outer shore (green within 2 steps of an ocean shore) and the stock their skerries hold
        self.outer = np.array([1.0 if (v["landing"] and v["landing"]["ocean"] and v["landing"]["steps"] <= 2) else 0.0 for v in V])
        self.sealK = p.seal_K * self.outer.sum(); self.sealS = self.sealK
        self.log = []

    def _overlap(self):
        """How many villages reach each village's free forest, roughly: villages within 54 steps (two far reaches) by land."""
        L = self.d["L"]
        return np.array([1 + np.sum((~np.isnan(L[i])) & (L[i] < 10.0)) - 1 for i in range(len(self.d["V"]))], float)

    # -- channels: who can deal with whom this year, at what loss, and how much -------------------------------------------------------
    def channels(self):
        p, n, L = self.p, self.n, self.d["L"]
        cap = {}
        tot = self.hh + self.miners + self.fishers + self.servers
        for i in range(n):
            for j in range(n):
                if i == j:
                    continue
                c = []
                if not np.isnan(L[i, j]) and L[i, j] <= p.gathering_reach:      # the yearly district gathering (today)
                    c.append(("gathering", p.gather_cost, p.back_load * min(tot[i], tot[j]) * 0.5))
                if "church" in self.on and self.church is not None and self.parish[i] and self.parish[j]:
                    c.append(("church", p.church_cost, 3 * p.back_load * min(tot[i], tot[j]) * 0.5))
                cap[(i, j)] = c
        return cap

    def step(self, year):
        p, r, n, d = self.p, self.r, self.n, self.d
        on = self.on
        out = dict(year=year)
        wx = math.exp(r.normal(0, p.weather_sd) - p.weather_sd ** 2 / 2)
        size = self.size
        farm_need = self.hh * size * p.need_person
        # ---- farm production: produced over need, the tools' edge, the island's luck --------------------------------------------
        mu = math.log(p.pon_p50)
        pon = np.exp(r.normal(mu, p.pon_sigma, n) * 0.6 + mu * 0.4) * wx            # village means: households' spread averaged a bit
        toolf = 1 - p.tool_gain * (1 - self.tools) / 0.5
        produced = farm_need * pon * toolf
        # a household's own shortfall: the share of households under need (lognormal spread inside the village)
        under = np.array([float(np.mean(np.exp(r.normal(math.log(max(0.05, x)), p.pon_sigma, 32)) < 1.0)) for x in pon * toolf])
        surplus = np.maximum(0, produced - farm_need)            # grain over need: worth nothing unless it moves before it spoils
        # ---- spare hours by season (farm households' members), before the new systems take theirs ----------------------------------
        workers = (self.hh * size + self.servers * size) * p.worker_share
        spare = {s: workers * p.season_hours * p.idle[k] for k, s in enumerate(SEASONS)}
        used = {s: np.zeros(n) for s in SEASONS}
        # ---- the church -----------------------------------------------------------------------------------------------------------
        if "church" in on:
            self._maybe_church(year)
        if "church" in on and self.church is not None:
            adults = (self.hh + self.miners + self.fishers + self.servers) * size * p.worker_share * self.parish
            for s in ("spring", "summer", "winter"):
                used[s] += adults * p.church_hours
        # ---- demands and supplies (rations' worth; goods kept apart) -------------------------------------------------------------
        food_short = np.zeros(n)   # rations the specialists must buy
        herring_want = np.zeros(n)
        iron_want = np.zeros(n)
        salt_want = np.zeros(n)
        spec_need = (self.miners * (1 - p.miner_food_own) + self.fishers * (1 - p.fisher_food_own) + self.servers) * size * p.need_person
        food_short += spec_need
        herring_want += (self.miners + self.servers) * size * p.need_person * p.herring_specialist
        if "church" in on and self.church is not None:
            herring_want += (self.hh + self.miners + self.servers) * size * p.fast_herring * self.parish
        salt_want += (self.hh + self.miners + self.fishers + self.servers) * p.salt_base
        # iron: tools whole want tool_need a household; bog smelters cover their own; the rest want bought iron
        iron_need = (self.hh + self.fishers) * p.tool_need
        bog_self = iron_need * self.bog * p.bog_take
        used["autumn"] += bog_self * p.bog_hours * 0.5; used["winter"] += bog_self * p.bog_hours * 0.5
        iron_want += iron_need - bog_self
        # ---- production of the specialists ---------------------------------------------------------------------------------------
        blooms = np.zeros(n); charcoal_need = 0.0; herring_made = np.zeros(n)
        if "mine" in on and self.mine is not None and year >= p.mine_year:
            if self.miners[self.mine] == 0:
                self.miners[self.mine] = 2.0; self.hh[self.mine] = max(0, self.hh[self.mine] - 2)
            eff = 1 + p.deepen * self.blooms_mined / 100
            b = min(self.miners[self.mine] * p.miner_blooms / eff, p.furnace_blooms)
            charcoal_need = b * p.bloom_kg / 1000 * p.charcoal_trees_t / p.charcoal_gain
            blooms[self.mine] = b
        if "fishing" in on and self.fish_at is not None:
            herring_made[self.fish_at] = self.fishers[self.fish_at] * p.fisher_sale
            herring_made[self.fish_at] *= (1 - p.seal_rob * self.sealS / max(1e-9, self.sealK)) / (1 - p.seal_rob)
            salt_want[self.fish_at] += herring_made[self.fish_at] * p.salt_herring
        seals = np.zeros(n); seal_meat = np.zeros(n); seal_goods = np.zeros(n); hunters = np.zeros(n); ice = False
        if "seal" in on and self.sealK > 0:
            ice = r.random() < p.seal_ice
            hunters = self.hh * self.outer * p.seal_share
            hunters = np.minimum(hunters, (spare["winter"] - used["winter"]) / (p.seal_hours * 2 / 3))
            able = p.seal_boats + (1 - p.seal_boats) * (1.0 if ice else 0.0)
            seals = hunters * p.seal_per * able * (self.sealS / self.sealK)
            tot = seals.sum()
            if tot > self.sealS * 0.5:
                seals *= self.sealS * 0.5 / tot
            used["winter"] += hunters * p.seal_hours * 2 / 3; used["spring"] += hunters * p.seal_hours / 3
            seal_meat = seals * p.seal_meat; seal_goods = seals * p.seal_goods
        if self.sealK > 0:
            self.sealS = float(np.clip(self.sealS + p.seal_r * self.sealS * (1 - self.sealS / self.sealK) + p.seal_inflow * self.sealK - seals.sum(), 0, self.sealK))
        # ---- wood: hearths, the bog smelters, charcoal --------------------------------------------------------------------------
        burn = (self.hh + self.miners + self.fishers + self.servers) * p.hearth_trees + bog_self * p.bog_trees
        regrow = np.minimum(self.K - self.S, self.K / p.regrow_years * np.minimum(1, (self.K - self.S) / (0.1 * self.K + 1e-9)))
        margin = regrow * (1 - p.carry) * (1 - p.margin_used)          # what is left over the hearths' share for other uses
        coal_got = 0.0; coal_from = np.zeros(n)
        if charcoal_need > 0:
            m = self.mine
            take = min(charcoal_need, margin[m]); coal_from[m] += take; coal_got += take
            if "charcoal" in on and coal_got < charcoal_need:                    # felled to order by villages within 9 hours
                order = sorted([j for j in range(n) if j != m and not np.isnan(d["L"][m, j]) and d["L"][m, j] <= 9], key=lambda j: d["L"][m, j])
                for j in order:
                    t = min(charcoal_need - coal_got, margin[j])
                    if t <= 0:
                        continue
                    coal_from[j] += t; coal_got += t
                    self.wealth[j] += t * p.tree_worth; self.wealth[m] -= t * p.tree_worth
                    used["autumn"][j] += t * p.fell_hours
                    if coal_got >= charcoal_need:
                        break
            if coal_got < charcoal_need:                                       # the rest comes out of the mine's own hearth wood
                coal_from[m] += charcoal_need - coal_got
            frac = 1.0 if charcoal_need <= 0 else min(1.0, (coal_got + 0.6 * (charcoal_need - coal_got)) / charcoal_need)
            blooms *= frac
        cut = burn + coal_from
        # firewood bought to order where a village burns beyond its regrowth (today's game: sim/woodsale, fell to order, buyer carries)
        left = np.maximum(0, margin - coal_from)
        if p.wood_deep:  # bulk firewood by boat (a later thread): any village may also sell from standing wood above 60% of full cover
            left = left + np.maximum(0, self.S - 0.6 * self.K) * 0.05
        deficit = np.maximum(0, cut - regrow - np.maximum(0, self.S - 0.5 * self.K) * 0.05)
        wood_bought = 0.0
        for i in np.argsort(-deficit):
            if deficit[i] <= 0:
                break
            for j in np.argsort(self.T[i]):
                if j == i or np.isnan(self.T[i, j]) or self.T[i, j] > p.wood_reach or left[j] <= 0:
                    continue
                t = min(deficit[i], left[j])
                left[j] -= t; deficit[i] -= t; cut[i] -= t; cut[j] += t; wood_bought += t
                self.wealth[j] += t * p.tree_worth; self.wealth[i] -= t * p.tree_worth; used["winter"][j] += t * p.fell_hours
                if deficit[i] <= 0:
                    break
        out["wood_bought"] = float(wood_bought)
        self.S = np.clip(self.S + regrow - cut, 0, self.K)
        carried = (self.K / p.regrow_years) * p.carry / p.hearth_trees            # hearths the wood carries (sim/territory)
        cold = np.maximum(0, cut - regrow - np.maximum(0, self.S - 0.1 * self.K)) / p.hearth_trees  # hearths without wood this winter
        out["charcoal_trees"] = float(charcoal_need); out["charcoal_bought"] = float(coal_got - min(coal_got, coal_from[self.mine] if self.mine is not None else 0))
        # ---- markets: move goods through the channels this year ----------------------------------------------------------------
        cap = self.channels()
        flows = {"gathering": 0.0, "church": 0.0, "sea merchant": 0.0, "land merchant": 0.0, "peddler": 0.0, "skipper": 0.0}
        sea_left = p.sea_cap * self.sea_m; land_left = p.land_cap * self.land_m
        sea_earn = 0.0; land_earn = 0.0
        H = self.harbour
        V = d["V"]

        def move(supply, want, worth, tag):
            """Fill wants from supplies, nearest channel first: own village, gathering, church, merchants. Returns delivered by village."""
            nonlocal sea_left, land_left, sea_earn, land_earn
            got = np.zeros(n)
            own = np.minimum(supply, want); supply -= own; want -= own; got += own
            for j in np.argsort(-want):
                if want[j] <= 1e-9:
                    continue
                for i in np.argsort(self.T[j]):
                    if i == j or supply[i] <= 1e-9:
                        continue
                    for ch in sorted(cap.get((i, j), []), key=lambda c: c[1]):
                        name, loss, c = ch
                        q = min(want[j], supply[i], c / worth)
                        if q <= 0:
                            continue
                        supply[i] -= q; want[j] -= q; got[j] += q * (1 - loss)
                        flows[name] += q * worth
                        cap[(i, j)] = [(a, b, (cc - q * worth) if a == name else cc) for a, b, cc in cap[(i, j)]]
                        self.wealth[i] += q * worth * (1 - loss)
                        if want[j] <= 1e-9:
                            break
                    if want[j] <= 1e-9:
                        break
                    if supply[i] <= 1e-9:
                        continue
                    # merchants: the sea merchant between landings, the land merchant on one island
                    if "merchant" in on:
                        if sea_left > 0 and not np.isnan(d["B"][i, j]):
                            q = min(want[j], supply[i], sea_left / worth)
                            supply[i] -= q; want[j] -= q; got[j] += q; sea_left -= q * worth
                            flows["sea merchant"] += q * worth; sea_earn += q * worth * p.merchant_margin
                            self.wealth[i] += q * worth * (1 - p.merchant_margin)
                        if want[j] > 1e-9 and supply[i] > 1e-9 and land_left > 0 and not np.isnan(d["L"][i, j]):
                            q = min(want[j], supply[i], land_left / worth)
                            supply[i] -= q; want[j] -= q; got[j] += q; land_left -= q * worth
                            flows["land merchant"] += q * worth; land_earn += q * worth * p.merchant_margin
                            self.wealth[i] += q * worth * (1 - p.merchant_margin)
                    if want[j] <= 1e-9:
                        break
            return got

        # food: the farm villages' surplus to the specialists
        food_sup = surplus.copy()
        food_got = move(food_sup, food_short.copy(), p.w_grain, "food")
        hunger_spec = np.maximum(0, food_short - food_got)
        surplus_left = food_sup
        # herring: the fishing hamlet's salted herring
        meat_sup = seal_meat.copy(); meat_sold = np.zeros(n); meat_got_sum = 0.0
        hw = herring_want.copy()
        if "seal" in on and "church" in on and self.church is not None:  # seal meat is fish on fast days (Sweden; the hunt falls in Lent)
            meat_got = move(meat_sup, hw, p.w_keep, "seal"); meat_got_sum = float(meat_got.sum())
            meat_sold = seal_meat - meat_sup
        meat_eaten = meat_sup                                             # the rest is eaten at home (dried on the rack)
        herr_sup = herring_made.copy()
        herr_got = move(herr_sup, hw, p.w_keep, "herring")
        herring_unsold = herr_sup.sum()
        # iron: the mine's blooms to the farms
        iron_sup = blooms.copy()
        iron_got = move(iron_sup, iron_want.copy(), p.w_bloom, "iron")
        # salt: the spring (households within the trip's reach boil their own; any surplus the spring's boilers sell)
        salt_own = np.minimum(salt_want, self.salt_reach * (self.hh * 0.5) * p.spring_trip)
        salt_sup = np.maximum(0, self.salt_reach * (self.hh * 0.5) * p.spring_trip - salt_own) * 0.5
        salt_left = salt_want - salt_own
        salt_got = move(salt_sup, salt_left.copy(), p.w_salt, "salt")
        salt_left = np.maximum(0, salt_left - salt_got)
        iron_left = np.maximum(0, iron_want - iron_got)
        # ---- the skipper at the harbour --------------------------------------------------------------------------------------------
        calls = 0; sk_margin = 0.0; exports = 0.0; imports = 0.0
        if "skipper" in on:
            ok = self.skipper_alive or r.random() < 0.2
            if ok:
                calls = p.calls
                # what reaches the harbour: by land from the harbour's own island or by the merchants; the peddler carries it out in winter
                reach = np.array([(i == H) or (not np.isnan(self.T[H, i]) and self.T[H, i] <= 4) for i in range(n)], float)
                if "merchant" in on:
                    reach = np.maximum(reach, (~np.isnan(d["B"][H])).astype(float) * 0.8)
                ped = 0.0
                if "peddler" in on:
                    ped = p.peddler_stock * max(1, int((self.hh.sum()) / p.peddler_farms))
                # exports: iron left unsold on the island, the winter's skins, seal products of the outer shore
                iron_out = iron_sup.sum() * (reach[self.mine] if self.mine is not None else 0)
                skins = self.hh * p.skins_hh * reach * p.w_skins
                used["winter"] += self.hh * p.skins_hh * reach * p.skins_hours
                if "seal" in on:   # the organised hunt's oil and skins (replacing the old flat figure)
                    seal = seal_goods * reach
                    seal_goods = seal_goods * (1 - reach)
                else:
                    seal = np.array([p.seal_hh * self.hh[i] if (V[i]["landing"] and V[i]["landing"]["ocean"] and V[i]["landing"]["steps"] <= 2) else 0 for i in range(n)]) * reach
                exports = iron_out * p.w_bloom * p.export_bloom + skins.sum() + seal.sum()
                # imports: salt and iron the island lacks, cloth the well-off want
                sreach = reach.copy()
                salt_in = (salt_left * sreach).sum(); iron_in = (iron_left * sreach).sum()
                if ped > 0:  # the peddler takes the skuta's goods to the far villages over the winter ice
                    far = (1 - sreach) * (~np.isnan(d["Wi"][H])).astype(float)
                    w_ = (salt_left * far * p.w_salt + iron_left * far * p.w_bloom)
                    q = min(ped, w_.sum())
                    if w_.sum() > 0:
                        salt_in += (salt_left * far).sum() * q / w_.sum(); iron_in += (iron_left * far).sum() * q / w_.sum()
                        flows["peddler"] += q
                        self.wealth[H] += q * p.peddler_margin
                cloth_w = 0.05 * (np.maximum(0, self.wealth) * reach).sum() + 0.05 * self.lord_wealth   # the well-off buy cloth from what they hold
                self.wealth -= 0.05 * np.maximum(0, self.wealth) * reach; self.lord_wealth *= 0.95
                imports = (salt_in * p.w_salt + iron_in * p.w_bloom) * p.import_markup
                # who pays: exports first, then the harbour's credit (open account, limited)
                pay_cap = exports + max(0.0, p.credit_limit * (self.hh * sreach).sum() - self.debt.sum())
                scale = min(1.0, pay_cap / imports) if imports > 0 else 1.0
                salt_got_sk = salt_left * sreach * scale; iron_got_sk = iron_left * sreach * scale
                if ped > 0:
                    far = (1 - sreach) * (~np.isnan(d["Wi"][H])).astype(float)
                    tot_far = (salt_left * far * p.w_salt + iron_left * far * p.w_bloom).sum()
                    share = min(1.0, ped / tot_far) if tot_far > 0 else 0
                    salt_got_sk += salt_left * far * share * scale; iron_got_sk += iron_left * far * share * scale
                salt_left -= salt_got_sk; iron_left -= iron_got_sk; iron_got += iron_got_sk
                imports *= scale
                imports_need = imports; imports += cloth_w
                owe = max(0.0, imports_need - exports)
                if owe > 0:
                    self.debt += owe * (self.hh * sreach) / max(1e-9, (self.hh * sreach).sum())
                else:
                    self.debt = np.maximum(0, self.debt - (exports - imports_need) * (self.hh * sreach) / max(1e-9, (self.hh * sreach).sum()))
                # the iron that left: the miners are paid for it
                if self.mine is not None and iron_out > 0:
                    self.wealth[self.mine] += iron_out * p.w_bloom * p.export_bloom
                    iron_sup[:] = 0
                self.wealth += (skins + seal) * (1 - p.skipper_margin)
                sk_margin = p.skipper_margin * (exports + imports) - p.voyage_cost * calls
                self.skipper_est = 0.7 * self.skipper_est + 0.3 * (p.skipper_margin * (exports + imports) / calls)
                self.skipper_alive = self.skipper_est >= p.voyage_cost
                flows["skipper"] += exports + imports
                self.wealth[H] += 0.05 * (exports + imports)          # [chosen] the harbour's porters and lodging
            else:
                self.skipper_alive = False
        if "seal" in on:   # oil and skins the skipper did not take: the island's own lamps, tanning and shoes pay a part
            self.wealth += seal_goods * p.seal_local
        iron_unsold = iron_sup.sum()
        # ---- the iron's effect on tools: whole with tool_need a year, worn back towards wooden without it ------------------------
        have = (iron_got + bog_self) / np.maximum(1e-9, iron_need)
        self.tools = np.clip(self.tools + 0.1 * (np.minimum(1, have) - 0.5) - 0.02, 0.5, 1.0)
        # ---- the specialists adjust: hungry or unsold, they go back to the land; paid well, more join -------------------------
        if "mine" in on and self.mine is not None and year >= p.mine_year:
            m = self.mine
            sold = blooms[m] - iron_unsold
            income = sold * p.w_bloom * (p.export_bloom if "skipper" in on else 1.0) / max(1e-9, self.miners[m])
            self.blooms_mined += sold
            hungry = hunger_spec[m] / max(1e-9, spec_need[m])
            if income > 100 + p.need_person * size[m] * (1 - p.miner_food_own) and hungry < 0.1 and charcoal_need <= coal_got + 1e-6 and blooms[m] < p.furnace_blooms * 0.95:
                self._join(m, "miners")
            elif (income < 60 or hungry > 0.25) and self.miners[m] > 1:
                self.miners[m] -= 1; self.hh[m] += 1
        if "fishing" in on and self.fish_at is not None:
            f = self.fish_at
            sold = herring_made[f] - herring_unsold
            income = sold * p.w_keep / max(1, self.fishers[f]) if self.fishers[f] else 0
            salt_ok = salt_left[f] <= 0.2 * max(1e-9, salt_want[f])
            want_more = herring_want.sum() - herr_got.sum() - meat_got_sum   # fast-day wants left after seal meat and herring
            if (self.fishers[f] == 0 and want_more > p.fisher_sale * 0.6 and salt_ok) or (self.fishers[f] > 0 and income > 0.8 * p.fisher_sale * p.w_keep and salt_ok and want_more > p.fisher_sale * 0.5):
                self._join(f, "fishers")
            elif self.fishers[f] > 0 and (income < 0.5 * p.fisher_sale * p.w_keep or not salt_ok):
                self.fishers[f] -= 1; self.hh[f] += 1
        if "merchant" in on:
            if self.sea_m and sea_earn / self.sea_m < p.merchant_keep:
                self.sea_m -= 1
            elif sea_left <= 0.1 * p.sea_cap * max(1, self.sea_m) and self.sea_m < 3:
                self.sea_m += 1
            if self.land_m and land_earn / self.land_m < p.merchant_keep:
                self.land_m -= 1
            elif land_left <= 0.1 * p.land_cap * max(1, self.land_m) and self.land_m < 3:
                self.land_m += 1
            if year == 0:
                self.sea_m = 1; self.land_m = 1
            self.wealth[H] += sea_earn + land_earn
        # ---- the harbour's serving households: one for each service_per of trade passing ----------------------------------------
        trade_h = flows["skipper"] + flows["peddler"] + 0.3 * (flows["sea merchant"] + flows["land merchant"])
        target = trade_h / p.service_per
        if self.servers[H] < target - 1:
            self._join(H, "servers")
        elif self.servers[H] > target + 1:
            self.servers[H] -= 1; self.hh[H] += 1
        # ---- the estate: farms bought from households in distress, avrad, the big mill -----------------------------------------
        if "estate" in on:
            self._estate(year, under, pon, farm_need, out)
        # ---- people: new hearths where the wood carries them and the room is; otherwise they move where work is ------------------
        total = self.hh + self.miners + self.fishers + self.servers
        short = (hunger_spec.sum() + np.sum(np.maximum(0, under * farm_need * 0.35 - meat_eaten))) / max(1, total.sum())
        births = total * p.grow * (1 - min(0.9, 2 * short / p.need_person / 4))
        room = carried - total
        newh = 0.0
        for i in range(n):
            b = births[i]
            if room[i] >= b:
                self.hh[i] += b; room[i] -= b; newh += b
            else:
                ok = max(0.0, room[i]); self.hh[i] += ok; room[i] -= ok; newh += ok
                self._migrants(b - ok, room)
        lost = np.minimum(total, cold * 0.15)                                   # a cold winter ends some households
        self.hh = np.maximum(0, self.hh - lost)
        # ---- the town -----------------------------------------------------------------------------------------------------------
        nonfarm = self.servers[H] + self.fishers[H] + self.miners[H] + (self.sea_m + self.land_m) * 0.5
        allh = self.hh[H] + nonfarm
        strict = nonfarm - self.fishers[H]           # the town label without the fishers (a fishing village is not a town)
        if allh >= p.town_hh and strict >= 0.5 * allh:
            self.strict_run += 1
            if self.strict_run >= 3 and self.strict_year is None:
                self.strict_year = year
        else:
            self.strict_run = 0
        if allh >= p.town_hh and nonfarm >= 0.5 * allh:
            self.town_run += 1
            if self.town_run >= 3 and self.town_year is None:
                self.town_year = year
        else:
            self.town_run = 0
        # ---- record -------------------------------------------------------------------------------------------------------------
        out.update(households=float(total.sum()), farm=float(self.hh.sum()), miners=float(self.miners.sum()), fishers=float(self.fishers.sum()),
                   servers=float(self.servers.sum()), merchants=self.sea_m + self.land_m, people=float((total * size).sum()),
                   hunger=float(short), spec_hunger=float(hunger_spec.sum()), under=float(np.mean(under)),
                   blooms=float(blooms.sum()), blooms_sold=float(blooms.sum() - iron_unsold), tools=float(np.average(self.tools, weights=np.maximum(1e-9, self.hh))),
                   iron_short=float(iron_left.sum()), salt_short=float(salt_left.sum()), salt_want=float(salt_want.sum()),
                   herring=float(herring_made.sum() - herring_unsold), herring_share=float((herr_got.sum()) / max(1, (total * size).sum() * p.need_person)),
                   calls=calls, skipper_margin=float(sk_margin), exports=float(exports), imports=float(imports), debt=float(self.debt.sum()),
                   bound=float(np.sum((self.debt / np.maximum(1.0, self.hh)) > 36.0) / n),  # villages whose households owe a season's catch (36) or more
                   sea_earn=float(sea_earn), land_earn=float(land_earn), flows={k: float(v) for k, v in flows.items()},
                   wood=float(self.S.sum() / self.K.sum()), carried=float(carried.sum()), cold=float(cold.sum()), cold_lost=float(lost.sum()),
                   coal_short=float(max(0.0, charcoal_need - coal_got)),
                   seals=float(seals.sum()), seal_stock=float(self.sealS / max(1e-9, self.sealK)), hunters=float(hunters.sum()),
                   seal_meat_sold=float(meat_sold.sum()), seal_meat_eaten=float(meat_eaten.sum()), outer=float((self.hh * self.outer).sum()),
                   church=self.church is not None, churches=len(self.churches), parish=float(np.sum(total * self.parish) / max(1, total.sum())),
                   tenants=float(self.tenants.sum()), lord_rent=float(self.lord_rent), lord_wealth=float(self.lord_wealth),
                   bigmill=self.bigmill is not None, town=self.town_year is not None, harbour_hh=float(allh), harbour_nonfarm=float(nonfarm),
                   wealth_gini=float(gini(np.maximum(0, np.append(self.wealth, [self.lord_wealth] if self.lord is not None else [])))),
                   spare_winter=float(np.sum(spare["winter"] - used["winter"]) / max(1, np.sum(spare["winter"]))),
                   spare_summer=float(np.sum(spare["summer"] - used["summer"]) / max(1, np.sum(spare["summer"]))),
                   spare_autumn=float(np.sum(spare["autumn"] - used["autumn"]) / max(1, np.sum(spare["autumn"]))),
                   spare_spring=float(np.sum(spare["spring"] - used["spring"]) / max(1, np.sum(spare["spring"]))),
                   miner_hours=float(self.miners.sum() * size.mean() * p.worker_share * 4 * p.season_hours * 0.75))
        self.wealth *= 0.92          # [chosen] what is held is spent on feasts, gifts, building, cloth: 8% a year
        self.log.append(out)
        # the spoiling of the grain surplus that did not move: wealth only grows from what moved (above)
        return out

    def _join(self, i, kind):
        """One household becomes a specialist at village i: from its own farm households, or a migrant from a crowded village."""
        arr = getattr(self, kind)
        if self.hh[i] >= 2:
            self.hh[i] -= 1; arr[i] += 1
        else:
            arr[i] += 1  # a migrant: counted where it came from by the wood's room below
            j = int(np.argmax(self.hh))
            self.hh[j] = max(0, self.hh[j] - 1)

    def _migrants(self, k, room):
        """Households the wood cannot carry at home move: first where work waits (the harbour's serving, the mine, the fishers), then
        to the nearest village whose wood has room; else they are not founded (the game's hearth rule: no new hearth)."""
        if k <= 0:
            return
        for i in np.argsort(-room):
            if room[i] <= 0:
                break
            q = min(k, room[i])
            self.hh[i] += q; room[i] -= q; k -= q
            if k <= 0:
                return

    def _maybe_church(self, year):
        """Churches are raised one by one: a patron (the estate's lord, or a village grown rich) builds for the largest parish not yet
        served that it can reach within 4 travel hours of its green; with no patron, from church_vote_year the villages of an unserved
        parish of 10+ households build one together at its most central village. A parish is every village within 2 travel hours
        (Kim, 7 Dec)."""
        p, n = self.p, self.n
        total = self.hh + self.miners + self.fishers + self.servers
        uncovered = ~self.parish
        cnt = np.array([np.sum((total * uncovered)[(self.T[i] <= p.rite_reach) | (np.arange(n) == i)]) for i in range(n)])
        rich = int(np.argmax(self.wealth))
        def best_near(home):
            ok = [(cnt[i], i) for i in range(n) if i == home or (not np.isnan(self.T[home, i]) and self.T[home, i] <= 4)]
            return max(ok)
        by = None
        if self.lord is not None and self.lord_wealth >= p.church_cost_r and best_near(self.lord)[0] >= 5:
            site, by = best_near(self.lord)[1], "estate"
            self.lord_wealth -= p.church_cost_r
        elif self.wealth[rich] >= p.church_cost_r * 2 and best_near(rich)[0] >= 5:
            site, by = best_near(rich)[1], "rich village"
            self.wealth[rich] -= p.church_cost_r
        elif year >= p.church_vote_year and cnt.max() >= 10 and (year - (self.churches[-1][1] if self.churches else -99)) >= 5:
            site, by = int(np.argmax(cnt)), "parish vote"
        else:
            return
        self.churches.append((site, year, by))
        if self.church is None:
            self.church, self.church_year, self.church_by = site, year, by
        self.parish |= np.array([(i == site) or (not np.isnan(self.T[site, i]) and self.T[site, i] <= p.rite_reach) for i in range(n)])
        self.parish_id = getattr(self, "parish_id", np.full(n, -1))
        for i in range(n):
            if self.parish_id[i] < 0 and ((i == site) or (not np.isnan(self.T[site, i]) and self.T[site, i] <= p.rite_reach)):
                self.parish_id[i] = len(self.churches) - 1

    def _estate(self, year, under, pon, farm_need, out):
        """Households in distress sell; the richest buyer near (the lord once there is one, else the richest village's best household)
        buys the farm and lets it back on avrad."""
        p, n = self.p, self.n
        if self.lord is None:
            rich = int(np.argmax(self.wealth))
            if self.wealth[rich] >= p.farm_price * 2:
                self.lord = rich; self.lord_wealth = self.wealth[rich] * 0.5; self.wealth[rich] *= 0.5
        if self.lord is None:
            return
        L = self.T[self.lord]
        sales = 0
        for i in range(n):
            if np.isnan(L[i]) or L[i] > 12:
                continue
            dz = (1.0 if pon[i] < 1 + p.distress else 0.3) * (1.0 + (self.debt[i] / max(1e-9, self.hh[i]) > 0.9 * p.credit_limit))
            k = self.hh[i] * under[i] * p.sell_share * dz        # of the households under need this year, a few sell
            while k >= 1 or (k > 0 and self.r.random() < k):
                if self.lord_wealth < p.farm_price or self.tenants[i] >= self.hh[i]:
                    break
                self.lord_wealth -= p.farm_price; self.tenants[i] += 1; sales += 1; k -= 1
        rent = float(np.sum(self.tenants * self.size * p.need_person * p.pon_p50 * p.avrad))
        self.lord_rent = rent
        self.lord_wealth += rent * p.rent_worth   # grain rent is worth only what can be sold of it
        if self.bigmill is None and self.lord_wealth >= p.bigmill_cost:
            self.bigmill, self.bigmill_year = self.lord, year
            self.lord_wealth -= p.bigmill_cost
        if self.bigmill is not None:
            self.lord_wealth += np.sum((self.hh * self.size * p.need_person)[(self.T[self.bigmill] <= p.rite_reach) | (np.arange(n) == self.bigmill)]) * p.multure * 0.3
        out["farm_sales"] = sales


def gini(x):
    x = np.sort(np.asarray(x, float))
    if x.size == 0 or x.sum() <= 0:
        return 0.0
    i = np.arange(1, x.size + 1)
    return float((2 * np.sum(i * x) / (x.size * x.sum())) - (x.size + 1) / x.size)


def run(d, on, p, seed, years):
    R = Run(d, on, p, seed)
    for y in range(years):
        R.step(y)
    return R


SUMMARY = ("churches", "people", "households", "hunger", "under", "miners", "fishers", "servers", "merchants", "blooms", "blooms_sold", "tools",
           "iron_short", "salt_short", "herring", "herring_share", "calls", "exports", "imports", "debt", "bound", "wood", "carried",
           "cold", "cold_lost", "wood_bought", "coal_short", "parish", "tenants", "lord_rent", "harbour_hh", "harbour_nonfarm", "wealth_gini",
           "spare_winter", "spare_summer", "spare_autumn", "spare_spring", "sea_earn", "land_earn", "charcoal_trees", "charcoal_bought",
           "seals", "seal_stock", "hunters", "seal_meat_sold", "seal_meat_eaten", "outer")


def summarise(R, last=20):
    L = R.log
    s = {k: float(np.mean([x[k] for x in L[-last:]])) for k in SUMMARY}
    s["people_end"] = L[-1]["people"]
    s["specialists"] = float(np.mean([(x["miners"] + x["fishers"] + x["servers"] + x["merchants"]) / max(1, x["households"]) for x in L[-last:]]))
    s["hamlet"] = bool(R.mine_info and R.mine_info.get("hamlet"))
    s["town_year"] = R.town_year
    s["strict_year"] = R.strict_year
    s["church_year"] = R.church_year; s["church_by"] = R.church_by
    s["bigmill_year"] = R.bigmill_year
    s["lord"] = R.lord
    fl = {}
    for x in L[-last:]:
        for k, v in x["flows"].items():
            fl[k] = fl.get(k, 0) + v / last
    s["flows"] = fl
    return s


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("island")
    ap.add_argument("--years", type=int, default=100)
    ap.add_argument("--reps", type=int, default=3)
    ap.add_argument("--on", default=",".join(SYSTEMS))
    a = ap.parse_args()
    d = load_island(a.island)
    on = [x for x in a.on.split(",") if x]
    for rep in range(a.reps):
        R = run(d, on, P(), rep, a.years)
        s = summarise(R)
        print(json.dumps({k: (round(v, 3) if isinstance(v, float) else v) for k, v in s.items()}))
    d = R.d
    print("harbour", d["V"][R.harbour]["name"], "mine", R.mine is not None and d["V"][R.mine]["name"], "fish", d["V"][R.fish_at]["name"], "church", R.church is not None and d["V"][R.church]["name"])
