"""Abstract economic simulation of a peddler (gårdfarihandlare) on a real generated island.

Prototype for the thread "Design peddling as a player role" (5 Dec 2026). Not game code.

Reads info.json (written by mock.js from the game: populous scenario, seed 7, small map): the villages, their farms, and the
game's own walking hours between greens by land and over a normal winter's ice. One village is taken as the town.

Units follow the game: worth in rations (sim/norms WORTH), weight in "rations of weight" (sim/fair WEIGHT; a back load is 30,
TRAVEL.load; a hand sled taken as TRAVEL.hand 90), walking in game hours, TRAVEL.dayWalk 12 hours a game day on the road.
All other numbers are assumptions, named in ASSUME, and good to a factor of two at best.

Run: python3 peddler_sim.py [info.json]  ->  prints Markdown tables (the report quotes them).
"""
from __future__ import annotations

import itertools
import json
import random
import sys
from dataclasses import dataclass, field

# ---------------------------------------------------------------- assumptions
ASSUME = dict(
    town="Lillåker",            # the village taken as the island's town (central, at the narrows, a river mouth)
    home="Tranlunda",           # the peddler's own home: a cottage/torp 9-10 h from town
    # a household's yearly "town basket" in rations of worth, and weight per ration of worth (sim/norms, sim/fair)
    basket={"iron": 12.0, "cloth": 10.0, "small wares": 5.0},     # light goods a back can carry
    weight_per_worth={"iron": 5 / 30, "cloth": 10 / 40, "small wares": 0.1, "salt": 10 / 20},
    salt=10.0,                  # half a sack a year; by default it reaches the villages by boat and fair, not by peddler
    visits_per_year=2,          # historically 2-3 a year per household (research)
    hour_value={"winter": 0.15, "autumn": 0.25, "summer": 3 / 8},  # rations an hour of a farmer's time is worth (summer = a day's work 3 per 8 h)
    night=1.0,                  # a night's lodging, a ration's worth in kind (design: Lodging and carrying at a landing)
    day_walk=12.0,              # TRAVEL.dayWalk
    back=30.0, sled=90.0,       # TRAVEL.load, TRAVEL.hand
    alpha=0.5,                  # the share of a customer's saving the peddler keeps (haggling splits it)
    stranger=0.3,               # standing a village gives a peddler it has never dealt with (0..1)
)


@dataclass
class Village:
    id: int
    name: str
    farms: int
    standing: float = ASSUME["stranger"]
    bans: bool = False          # its custom: trade outside the town is improper (landsköp), reported by its alderman


@dataclass
class Island:
    villages: list[Village]
    hours: dict[str, list[list[float | None]]]
    town: int
    home: int

    def h(self, a: int, b: int, season: str) -> float:
        x = self.hours[season][a][b]
        return float("inf") if x is None else x


def load(path: str) -> Island:
    d = json.load(open(path))
    vs = [Village(v["id"], v["name"], v["farms"]) for v in d["villages"]]
    by = {v.name: v.id for v in vs}
    return Island(vs, {"winter": d["winter"], "autumn": d["land"], "summer": d["land"]}, by[ASSUME["town"]], by[ASSUME["home"]])


# ---------------------------------------------------------------- the household's side
def trip_cost(isl: Island, v: int, season: str) -> float:
    """What a household of village v spends to fetch its year's town basket itself: the round walk, valued at the season's
    hour, and the nights on the road beyond the first day (game hours; a day's walk is 12 h)."""
    if v == isl.town:
        return 0.0
    h = 2 * isl.h(v, isl.town, season)
    nights = max(0, int(h // ASSUME["day_walk"]))
    return h * ASSUME["hour_value"][season] + nights * ASSUME["night"]


def basket_worth(with_salt=False) -> float:
    return sum(ASSUME["basket"].values()) + (ASSUME["salt"] if with_salt else 0)


def basket_weight(with_salt=False) -> float:
    w = sum(ASSUME["basket"][g] * ASSUME["weight_per_worth"][g] for g in ASSUME["basket"])
    return w + (ASSUME["salt"] * ASSUME["weight_per_worth"]["salt"] if with_salt else 0)


# ---------------------------------------------------------------- the peddler's side
def route_hours(isl: Island, stops: list[int], season: str) -> float:
    """A loop from the town through the stops and back to the town."""
    path = [isl.town, *stops, isl.town]
    return sum(isl.h(a, b, season) for a, b in zip(path, path[1:]))


def best_loop(isl: Island, stops: list[int], season: str) -> list[int]:
    return min(itertools.permutations(stops), key=lambda p: route_hours(isl, list(p), season)) if stops else []


@dataclass
class Round:
    season: str
    loops: list[list[int]]
    cap: float                  # what the pack carries (30 on the back, 90 on a sled)
    with_salt: bool = False
    alpha: float = ASSUME["alpha"]
    peddlers: int = 1           # peddlers sharing the same customers
    rows: list[dict] = field(default_factory=list)

    def run(self, isl: Island, rng: random.Random | None = None, q0: float = 0.0) -> dict:
        """One visit of every loop. A household buys its share of the year's basket when the peddler's premium is no more than
        what its own trip would cost it, scaled by the standing its village gives the peddler (trust). The peddler sets the
        premium at alpha of the customer's saving. Returns the peddler's take, costs and hours."""
        visits = ASSUME["visits_per_year"]
        per_hh_w = basket_weight(self.with_salt) / visits
        per_hh_worth = basket_worth(self.with_salt) / visits
        income = walk = nights = sold_w = seized = 0.0
        served = 0
        self.rows = []
        for loop in self.loops:
            hours = route_hours(isl, loop, self.season)
            walk += hours
            # nights on the loop: one at each stop (lodging with a host), plus the road's
            nights += len(loop) + max(0, int(hours // ASSUME["day_walk"]) - len(loop))
            room = self.cap  # restocking in town at the loop's start; a fuller pack than the back needs a second pass
            for v in loop:
                vil = isl.villages[v]
                save = trip_cost(isl, v, self.season) / visits  # the share of the yearly trip one visit saves
                premium = self.alpha * save
                hh = vil.farms / self.peddlers
                takers = hh * min(1.0, vil.standing / ASSUME["stranger"] * 0.5)  # a stranger is met by half the doors
                n = min(takers, room / per_hh_w)
                room -= n * per_hh_w
                take = n * premium
                # landsköp: in a village whose custom bans it, the alderman may seize the pack (less likely the better liked)
                lost = 0.0
                if vil.bans and rng is not None and rng.random() < q0 * (1 - vil.standing):
                    lost = (self.cap - room) * 4  # the stock still carried, at ~4 rations of worth a unit of weight
                    room = 0
                income += take - lost
                seized += lost
                served += n
                sold_w += n * per_hh_w
                self.rows.append(dict(village=vil.name, farms=vil.farms, hours_to_town=isl.h(v, isl.town, self.season),
                                      own_trip=trip_cost(isl, v, self.season), served=n, premium=premium,
                                      markup=premium / per_hh_worth, take=take, lost=lost))
        cost = walk * ASSUME["hour_value"][self.season] + nights * ASSUME["night"]
        days = walk / ASSUME["day_walk"]
        return dict(income=income, cost=cost, net=income - cost, walk=walk, days=days, nights=nights, served=served,
                    sold_w=sold_w, seized=seized, per_day=(income - cost) / max(days, 1e-9))


# ---------------------------------------------------------------- reports
def md(rows: list[dict], cols: list[tuple[str, str, str]]) -> str:
    head = "| " + " | ".join(c[1] for c in cols) + " |\n|" + "---|" * len(cols) + "\n"
    return head + "".join("| " + " | ".join(format(r[c[0]], c[2]) for c in cols) + " |\n" for r in rows)


def main(path: str) -> None:
    isl = load(path)
    V = {v.name: v.id for v in isl.villages}
    print("## Island\n")
    print(f"Town: {ASSUME['town']}; peddler's home: {ASSUME['home']}; households (farms): {sum(v.farms for v in isl.villages)}\n")
    rows = [dict(village=v.name, farms=v.farms, w=isl.h(v.id, isl.town, "winter"), s=isl.h(v.id, isl.town, "summer"),
                 cw=trip_cost(isl, v.id, "winter"), cs=trip_cost(isl, v.id, "summer"),
                 mw=trip_cost(isl, v.id, "winter") / basket_worth(), ms=trip_cost(isl, v.id, "summer") / basket_worth())
            for v in isl.villages if v.id != isl.town]
    print(md(rows, [("village", "village", ""), ("farms", "farms", "d"), ("w", "h to town, winter", ".1f"),
                    ("s", "h to town, summer", ".1f"), ("cw", "own trip, winter (rations)", ".1f"),
                    ("cs", "own trip, summer", ".1f"), ("mw", "trip / basket, winter", ".0%"), ("ms", "summer", ".0%")]))
    print(f"\nBasket a household-year: {basket_worth():.0f} rations of worth, {basket_weight():.1f} of weight "
          f"(with salt {basket_worth(True):.0f} / {basket_weight(True):.1f}).\n")

    north = best_loop(isl, [V[n] for n in ["Ullvi", "Tranlunda", "Åsby", "Stensta", "Hallvik"]], "winter")
    east = best_loop(isl, [V[n] for n in ["Ullunda", "Gråvik"]], "winter")
    south = [V["Lindsta"]]
    loops = [north, east, south]
    print("Loops (winter, best order): " + "; ".join(" → ".join([ASSUME["town"], *[isl.villages[v].name for v in l], ASSUME["town"]])
                                                     + f" ({route_hours(isl, l, 'winter'):.0f} h)" for l in loops) + "\n")

    print("## One winter round, back pack vs sled, by village\n")
    out = []
    for name, cap, salt in [("back 30", ASSUME["back"], False), ("sled 90", ASSUME["sled"], False),
                            ("back 30, salt too", ASSUME["back"], True), ("sled 90, salt too", ASSUME["sled"], True)]:
        r = Round("winter", loops, cap, with_salt=salt)
        res = r.run(isl)
        out.append(dict(case=name, **res))
        if name == "sled 90":
            print(md(r.rows, [("village", "village", ""), ("farms", "farms", "d"), ("hours_to_town", "h to town", ".1f"),
                              ("served", "households served", ".1f"), ("markup", "markup", ".0%"), ("take", "peddler's take", ".1f")]))
    print()
    print(md(out, [("case", "case", ""), ("served", "households", ".1f"), ("sold_w", "weight sold", ".0f"),
                   ("walk", "hours walked", ".0f"), ("days", "game days", ".1f"), ("income", "take", ".1f"),
                   ("cost", "own cost", ".1f"), ("net", "net", ".1f"), ("per_day", "net a game day", ".2f")]))
    print(f"\nFor comparison: a game day's farm work in winter is worth {12 * ASSUME['hour_value']['winter']:.1f} rations "
          f"(12 h at {ASSUME['hour_value']['winter']}), in summer {8 * ASSUME['hour_value']['summer']:.1f} (8 h at 3/8).\n")

    print("## Season: the same round in autumn and summer (no ice, time dearer)\n")
    out = []
    for season in ["winter", "autumn", "summer"]:
        ls = [best_loop(isl, l, season) for l in loops]
        res = Round(season, ls, ASSUME["sled"] if season == "winter" else ASSUME["back"]).run(isl)
        out.append(dict(case=season + (" (sled)" if season == "winter" else " (back)"), **res))
    print(md(out, [("case", "case", ""), ("served", "households", ".1f"), ("walk", "hours walked", ".0f"),
                   ("income", "take", ".1f"), ("cost", "own cost", ".1f"), ("net", "net", ".1f"), ("per_day", "net a game day", ".2f")]))

    print("\n## How many peddlers the island carries (winter, sled, sharing customers)\n")
    out = []
    for n in [1, 2, 3, 4, 6]:
        res = Round("winter", loops, ASSUME["sled"], peddlers=n).run(isl)
        out.append(dict(n=n, **res))
    print(md(out, [("n", "peddlers", "d"), ("served", "households each", ".1f"), ("net", "net each", ".1f"),
                   ("per_day", "net a game day each", ".2f")]))

    print("\n## Haggling share (alpha) and standing over 10 years, with landsköp\n")
    print("Villages within 10 h of the town in winter hold the custom that trade outside the town is improper; there the "
          "alderman seizes the pack with chance q0 x (1 - standing) a visit. Standing rises a visit at a fair premium "
          "(alpha <= 0.5) and falls at a greedy one. 200 seeded runs each.\n")
    out = []
    for policy, alpha, skip_bans in [("fair", 0.4, False), ("haggle", 0.5, False), ("greedy", 0.9, False),
                                     ("fair, avoids banning villages", 0.4, True)]:
        for q0 in [0.0, 0.15, 0.4]:
            tot = []
            st_end = []
            for seed in range(200):
                rng = random.Random(seed)
                isl2 = load(path)
                for v in isl2.villages:
                    v.bans = v.id != isl2.town and isl2.h(v.id, isl2.town, "winter") <= 10
                ls = [[v for v in l if not (skip_bans and isl2.villages[v].bans)] for l in loops]
                ls = [l for l in ls if l]
                acc = 0.0
                for year in range(10):
                    for season, cap in [("winter", ASSUME["sled"]), ("autumn", ASSUME["back"])]:  # a year: two rounds
                        res = Round(season, [best_loop(isl2, l, season) for l in ls], cap, alpha=alpha).run(isl2, rng, q0)
                        acc += res["net"]
                        for l in ls:
                            for v in l:
                                s = isl2.villages[v].standing
                                isl2.villages[v].standing = s + 0.12 * (1 - s) if alpha <= 0.5 else s - 0.1 * s
                st_end.append(sum(isl2.villages[v].standing for l in ls for v in l) / max(1, sum(len(l) for l in ls)))
                tot.append(acc)
            out.append(dict(policy=policy, q0=q0, net=sum(tot) / len(tot) / 10, standing=sum(st_end) / len(st_end)))
    print("A year is a winter round on a sled over the ice and an autumn round with a back pack after the harvest.\n")
    print(md(out, [("policy", "policy", ""), ("q0", "landsköp q0", ".2f"), ("net", "net a year", ".1f"),
                   ("standing", "standing after 10 y", ".2f")]))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "info.json")
