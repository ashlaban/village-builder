"""Writes spec.json for mock.js: the peddler's rounds, village chips and cards over the real map. Numbers from peddler_sim."""
import json

import peddler_sim as P

info = json.load(open("info.json"))
isl = P.load("info.json")
V = {v["name"]: v for v in info["villages"]}
ID = {v["name"]: v["id"] for v in info["villages"]}
TOWN, HOME = P.ASSUME["town"], P.ASSUME["home"]

# the sim's winter sled round, for the chips' numbers
north = P.best_loop(isl, [ID[n] for n in ["Ullvi", "Tranlunda", "Åsby", "Stensta", "Hallvik"]], "winter")
east = P.best_loop(isl, [ID[n] for n in ["Ullunda", "Gråvik"]], "winter")
south = [ID["Lindsta"]]
rnd = P.Round("winter", [north, east, south], P.ASSUME["sled"])
res = rnd.run(isl)
rows = {r["village"]: r for r in rnd.rows}
bans = {n for n in V if n != TOWN and isl.h(ID[n], ID[TOWN], "winter") <= 10}

INK, PAPER, PINE, GOLD, RED, ICE = "#1f2a26", "#f7f0df", "#2f6b4f", "#c08a1e", "#a8392b", "#dff1fb"
# icons, 24x24, the game's stroke (page/goodicons, kindicons) where it has one; new ones drawn in the same manner
IC = {
    "standing": '<path d="M4 18h16M5 15l-1-8 5 4 3-6 3 6 5-4-1 8z"/>',
    "butter": '<path d="M8 21h8l1-11H7zM7.5 14h9M12 10V3M10 3h4"/>',
    "wool": '<path d="M7 17a4 4 0 0 1-1-7.8A4 4 0 0 1 12 6a4 4 0 0 1 6 3.2A4 4 0 0 1 17 17zM9 17v3M15 17v3"/>',
    "boat": '<path d="M3 14h18l-3 5H6zM12 14V4l6 7h-6"/>',
    "iron": '<path d="M4 15l3-6h10l3 6zM4 15v3h16v-3M9 9l1-3h4l1 3"/>',
    "cloth": '<path d="M5 6h11a3 3 0 0 1 0 6H5zM5 12h11a3 3 0 0 1 0 6H5zM5 6v12M8 9h6M8 15h6"/>',
    "wares": '<path d="M5 19L18 6M16 4l4 4M6 14c-3 0-3 5 0 5s3-5 0-5zM14 18h6M17 15v6"/>',
    "salt": '<path d="M7 7c0-2 10-2 10 0l2 12c0 2-14 2-14 0zM7 7c2 1 8 1 10 0M10 13h.01M14 12h.01M12 16h.01"/>',
    "hide": '<path d="M6 4c2 1 10 1 12 0l-1 5 3 3-3 2 1 6c-3-1-9-1-12 0l1-6-3-2 3-3z"/>',
    "pack": '<path d="M7 8a5 5 0 0 1 10 0v12H7zM7 13h10M10 8V6h4v2M10 16h4"/>',
    "sled": '<path d="M3 15h15c2 0 3-1 3-3M6 15l1 3h10l1-3M5 10h12v5H5zM8 10V7h6v3"/>',
    "night": '<path d="M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z"/>',
    "town": '<path d="M3 20h18M5 20v-8l3-3 3 3v8M13 20V8l3-4 3 4v12M7.5 15v5M16 12h.01M16 15h.01"/>',
    "home": '<path d="M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6"/>',
    "ban": '<path d="M12 4v15M5 7h14M5 7l-2.5 6a2.8 2.8 0 0 0 5 0zM19 7l-2.5 6a2.8 2.8 0 0 0 5 0zM8 20h8"/><circle cx="12" cy="12" r="10.5"/><path d="M5 19L19 5"/>',
    "credit": '<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h4M15 15l2 2 3-4"/>',
    "goodwill": '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
    "swap": '<path d="M4 8h14l-3-3M20 16H6l3 3"/>',
    "news": '<path d="M4 12a8 8 0 0 1 16 0M7 12a5 5 0 0 1 10 0M10 12a2 2 0 0 1 4 0M12 12v8"/>',
    "clock": '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
}


def ico(k, size=18, color=INK, sw=1.8):
    return (f'<svg class="i" width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="{color}" stroke-width="{sw}" '
            f'stroke-linecap="round" stroke-linejoin="round">{IC[k]}</svg>')


def xy(n):
    return V[n]["x"], V[n]["y"]


OWED = round(res["sold_w"] / P.basket_weight() * P.basket_worth())
CSS = f"""
#pm {{ position: fixed; inset: 0; z-index: 99999; pointer-events: none; font-family: Georgia, 'Iowan Old Style', serif; color: {INK}; }}
#pm > svg {{ position: absolute; left: 0; top: 0; }}
#pm .card {{ position: absolute; background: {PAPER}; border: 1.5px solid {INK}; border-radius: 14px; box-shadow: 0 2px 8px rgba(15,22,19,.35);
  padding: 8px 10px; font-size: 13px; line-height: 1.25; }}
#pm .chip {{ position: absolute; transform: translate(-50%, 0); background: rgba(247,240,223,.93); border: 1.5px solid {INK};
  border-radius: 10px; padding: 2px 6px; font: 600 12px/1.3 system-ui, sans-serif; display: flex; gap: 5px; align-items: center; white-space: nowrap; }}
#pm .chip.ban {{ border-color: {RED}; }}
#pm .i {{ vertical-align: -4px; }}
#pm .row {{ display: flex; align-items: center; gap: 6px; margin: 3px 0; font: 600 13px/1.3 system-ui, sans-serif; }}
#pm .row .n {{ min-width: 18px; text-align: right; }}
#pm .lbl {{ font: 600 10px/1.2 system-ui, sans-serif; letter-spacing: .04em; text-transform: uppercase; color: #55605a; margin-top: 6px; }}
#pm h3 {{ margin: 0 0 4px; font-size: 15px; }}
#pm .bar {{ height: 8px; border: 1.5px solid {INK}; border-radius: 5px; background: #ddd3bb; overflow: hidden; flex: 1; }}
#pm .bar > i {{ display: block; height: 100%; background: {GOLD}; }}
#pm .pos {{ color: {PINE}; }} #pm .neg {{ color: {RED}; }}
#pm .tag {{ position: absolute; font: 700 15px/1 Georgia, serif; color: {INK}; text-shadow: 0 0 3px {PAPER}, 0 0 3px {PAPER}; transform: translate(-50%, -50%); }}
#pm .dots b {{ display: inline-block; width: 6px; height: 6px; border-radius: 50%; border: 1px solid {INK}; margin-right: 1px; }}
#pm .dots b.on {{ background: {PINE}; }}
"""


def dots(s):
    on = round(s * 5)
    return '<span class="dots">' + "".join(f'<b class="{"on" if k < on else ""}"></b>' for k in range(5)) + "</span>"


def line(a, b, color, dash="", w=4, arrow=True):
    (x1, y1), (x2, y2) = xy(a), xy(b)
    m = 'marker-end="url(#arr)"' if arrow else ""
    # stop a little short of the green so the arrow and the chip stay readable
    return (f'<line x1="[[x:{x1}]]" y1="[[y:{y1}]]" x2="[[x:{x1 + (x2 - x1) * 0.93}]]" y2="[[y:{y1 + (y2 - y1) * 0.93}]]" '
            f'stroke="{color}" stroke-width="{w}" stroke-linecap="round" {dash} {m}/>')


def loop_svg(names, color, dash=""):
    path = [TOWN, *names, TOWN]
    out = "".join(line(a, b, INK, dash, 7, False) for a, b in zip(path, path[1:]))   # a dark casing under the line
    return out + "".join(line(a, b, color, dash, 4) for a, b in zip(path, path[1:]))


nm = lambda ids: [isl.villages[i].name for i in ids]
DEFS = (f'<defs><marker id="arr" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto">'
        f'<path d="M0 0L10 5L0 10z" fill="{INK}"/></marker></defs>')

# ---------------------------------------------------------------- shot 1: the island, the winter round
svg = DEFS + loop_svg(nm(north), GOLD) + loop_svg(nm(east), ICE, 'stroke-dasharray="10 7"') + loop_svg(nm(south), GOLD)
html = ""
OFF = {"Hallvik": (-70, 18), "Stensta": (40, -62), "Ullvi": (55, -60), "Tranlunda": (-30, 22), "Åsby": (0, 22)}
for n, v in V.items():
    x, y = v["x"], v["y"]
    dx, dy = OFF.get(n, (0, 14))
    if n == TOWN:
        html += (f'<div class="chip" style="left:[[x:{x}]]px;top:calc([[y:{y}]]px + 14px)">{ico("town", 16)} town · stock '
                 f'{ico("credit", 15)} on credit</div>')
        continue
    r = rows.get(n)
    ban = n in bans
    home = f'{ico("home", 15, PINE)}' if n == HOME else ""
    html += (f'<div class="chip{" ban" if ban else ""}" style="left:calc([[x:{x}]]px + {dx}px);top:calc([[y:{y}]]px + {dy}px)">{home}'
             f'{ico("standing", 15)}{dots(P.ASSUME["stranger"])} {ico("people", 15) if False else ""}'
             f'{r["served"]:.0f}/{v["farms"]} · +{r["markup"]:.0%}{" " + ico("ban", 16, RED) if ban else ""}</div>')
    html += f'<div style="position:absolute;left:calc([[x:{x}]]px - 46px);top:calc([[y:{y}]]px - 10px)"><span style="display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:{PAPER};border:1.5px solid {INK}">{ico("night", 13, "#3b4a6b")}</span></div>'
html += f"""<div class="card" style="right:18px;top:18px;width:300px">
<h3>{ico("sled", 20)} Winter round</h3>
<div class="row">{ico("clock")} <span class="n">{res['days']:.1f}</span> days on the road · {ico("night")} {res['nights']:.0f} nights</div>
<div class="row">{ico("pack")} sled <div class="bar"><i style="width:{res['sold_w'] / 90:.0%}"></i></div> {res['sold_w']:.0f}/90</div>
<div class="row">{ico("iron")}{ico("cloth")}{ico("wares")} out · {ico("butter")}{ico("hide")}{ico("wool")} back</div>
<div class="lbl">the round's reckoning, rations</div>
<div class="row">take <span class="pos">+{res['income']:.0f}</span> · road <span class="neg">−{res['cost']:.0f}</span> · net <b class="pos">+{res['net']:.0f}</b></div>
<div class="row">{ico("credit")} owed to the town: {OWED} by spring</div>
</div>
<div class="card" style="left:18px;bottom:18px;width:300px;font:600 12px/1.5 system-ui,sans-serif">
<div><svg width="34" height="8"><line x1="2" y1="4" x2="32" y2="4" stroke="{GOLD}" stroke-width="4"/></svg> on foot, by the land ways</div>
<div><svg width="34" height="8"><line x1="2" y1="4" x2="32" y2="4" stroke="{ICE}" stroke-width="4" stroke-dasharray="7 5"/></svg> over the sound's ice (winter only)</div>
<div>{ico("standing", 14)}{dots(.3)} standing with the village · n/N doors that buy · +% over town worth</div>
<div>{ico("ban", 14, RED)} custom: trade outside the town is improper (landsköp)</div>
<div>{ico("night", 14, "#3b4a6b")} a night with a host · {ico("home", 14, PINE)} the peddler's cottage</div>
<div style="color:#55605a;font-weight:500">Lines are drawn straight between greens; in play they follow the ways.</div>
</div>"""
W, H = info["W"], info["H"]
shots = [dict(name="1-island-winter-round.png", view=[W / 2 - 250, H / 2 - 150, min(1440 / W, 900 / H) * 0.98], svg=svg, html=html)]

# ---------------------------------------------------------------- shot 2: a door in Åsby
ax, ay = xy("Åsby")
door = f"""<div class="card" style="left:calc([[x:{ax}]]px + 60px);top:calc([[y:{ay}]]px - 260px);width:330px">
<h3>{ico("swap", 20)} At the door · Åsby</h3>
<div class="lbl">the pack gives · town worth</div>
<div class="row">{ico("iron")}<span class="n">1</span> {ico("cloth")}<span class="n">1</span> {ico("wares")}<span class="n">3</span> <span style="margin-left:auto">85 <span class="pos">+15</span></span></div>
<div class="lbl">the house gives</div>
<div class="row">{ico("butter")}<span class="n">3</span> {ico("hide")}<span class="n">5</span> <span style="margin-left:auto">75</span></div>
<div class="row">{ico("credit")} owes <b>25</b> · at the autumn round</div>
<div class="row" style="font-weight:500;color:#55605a">haggled · their own walk to town: 9.7</div>
<div class="row">{ico("goodwill", 16, PINE)} <span class="pos">+0.1</span> {ico("news", 16)} news {ico("night")} sleeps here</div>
</div>
<div style="position:absolute;left:calc([[x:{ax}]]px - 13px);top:calc([[y:{ay}]]px - 13px);width:26px;height:26px;border-radius:50%;background:{GOLD};border:2px solid {INK};display:grid;place-items:center">{ico("pack", 16)}</div>"""
door_svg = (f'<path d="M{{{{{ax},{ay}}}}} L{{{{{ax},{ay}}}}}" />' +
            f'<line x1="[[x:{ax}]]" y1="[[y:{ay}]]" x2="calc(0)" y2="0" stroke="none"/>')
pointer = f'<polyline points="{{{{{ax},{ay}}}}}" />'
shots.append(dict(name="2-door-deal-asby.png", view=[ax + 120, ay - 40, 0.75], svg="", html=door))

# ---------------------------------------------------------------- shot 3: phone, stocking up in the town on credit
tx, ty = xy(TOWN)
stock = f"""<div class="card" style="left:12px;right:12px;top:calc([[y:{ty}]]px + 40px)">
<h3>{ico("town", 20)} Lillåker · stock on credit</h3>
<div class="row">{ico("iron")} bloom <span style="margin-left:auto">30</span></div>
<div class="row">{ico("cloth")} cloth <span style="margin-left:auto">40</span></div>
<div class="row">{ico("wares")} needles, knives <span style="margin-left:auto">5</span></div>
<div class="row">{ico("salt")} salt <span style="margin-left:auto">20</span> <span style="color:#55605a;font-weight:500">heavy</span></div>
<div class="row">{ico("sled")} <div class="bar"><i style="width:66%"></i></div> 59/90</div>
<div class="row">{ico("credit")} owe Lillåker's merchant <b>{OWED}</b> · due spring, day 1</div>
<div class="row" style="font-weight:500;color:#55605a">{ico("clock",16)} 10½ days round · 8 villages · 3 ban it</div>
</div>
<div style="position:absolute;left:calc([[x:{tx}]]px - 14px);top:calc([[y:{ty}]]px - 14px);width:28px;height:28px;border-radius:50%;background:{GOLD};border:2px solid {INK};display:grid;place-items:center">{ico("sled", 17)}</div>"""
shots.append(dict(name="3-phone-town-credit.png", view=[tx, ty + 330, 0.55], viewport=dict(width=390, height=844, dsf=3), svg="", html=stock))

json.dump(dict(css=CSS, shots=shots), open("spec.json", "w"), ensure_ascii=False, indent=1)
print("wrote spec.json", res)
