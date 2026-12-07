"""Writes spec.json for mock.js: two merchants' circuits on seed 7's island, and the calendar of fairs today and spread out.

Numbers come from circuit.py (first calendar draw, spread calendar, partners, home at the harbour). Run beside info7.json:
  python3 gen_spec.py info7.json spec.json && SEED=7 node mock.js shots spec.json OUTDIR
"""
import json
import random
import sys

import circuit as C

INFO, OUT = sys.argv[1], sys.argv[2]
info = json.load(open(INFO))
isl = C.Island(INFO)
V = info["villages"]
H = isl.harbour
INK, PAPER, PINE, GOLD, RED, SEA, ICE = "#1f2a26", "#f7f0df", "#2f6b4f", "#c08a1e", "#a8392b", "#2b6f9e", "#dff1fb"
IC = {
    "boat": '<path d="M3 14h18l-3 5H6zM12 14V4l6 7h-6"/>',
    "cart": '<path d="M3 13h14v-5H3zM17 10h4M6 17a2 2 0 1 0 0 .01M14 17a2 2 0 1 0 0 .01M3 13l1 2h12l1-2"/>',
    "anchor": '<path d="M12 7v14M8 11h8M5 15a7 7 0 0 0 14 0M12 3a2 2 0 1 0 0 4 2 2 0 1 0 0-4"/>',
    "people": '<path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M16 11a2.5 2.5 0 1 0 0-5M17 14a5 5 0 0 1 4 6"/>',
    "clock": '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
    "butter": '<path d="M8 21h8l1-11H7zM7.5 14h9M12 10V3M10 3h4"/>',
    "hide": '<path d="M6 4c2 1 10 1 12 0l-1 5 3 3-3 2 1 6c-3-1-9-1-12 0l1-6-3-2 3-3z"/>',
    "salt": '<path d="M7 7c0-2 10-2 10 0l2 12c0 2-14 2-14 0zM7 7c2 1 8 1 10 0M10 13h.01M14 12h.01M12 16h.01"/>',
    "iron": '<path d="M4 15l3-6h10l3 6zM4 15v3h16v-3M9 9l1-3h4l1 3"/>',
    "night": '<path d="M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z"/>',
}


def ico(k, size=16, color=INK, sw=1.8):
    return (f'<svg class="i" width="{size}" height="{size}" viewBox="0 0 24 24" fill="none" stroke="{color}" stroke-width="{sw}" '
            f'stroke-linecap="round" stroke-linejoin="round">{IC[k]}</svg>')


CSS = f"""
#pm {{ position: fixed; inset: 0; z-index: 99999; pointer-events: none; font-family: Georgia, 'Iowan Old Style', serif; color: {INK}; }}
#pm > svg {{ position: absolute; left: 0; top: 0; }}
#pm .card {{ position: absolute; background: {PAPER}; border: 1.5px solid {INK}; border-radius: 14px; box-shadow: 0 2px 8px rgba(15,22,19,.35);
  padding: 8px 10px; font-size: 13px; line-height: 1.25; }}
#pm .chip {{ position: absolute; transform: translate(-50%, 0); background: rgba(247,240,223,.94); border: 1.5px solid {INK};
  border-radius: 10px; padding: 2px 6px; font: 600 12px/1.3 system-ui, sans-serif; display: flex; gap: 4px; align-items: center; white-space: nowrap; }}
#pm .chip.sea {{ border-color: {SEA}; }} #pm .chip.land {{ border-color: {GOLD}; }}
#pm .i {{ vertical-align: -3px; }}
#pm .row {{ display: flex; align-items: center; gap: 6px; margin: 3px 0; font: 600 13px/1.3 system-ui, sans-serif; }}
#pm .lbl {{ font: 600 10px/1.2 system-ui, sans-serif; letter-spacing: .04em; text-transform: uppercase; color: #55605a; margin-top: 6px; }}
#pm h3 {{ margin: 0 0 4px; font-size: 15px; }}
#pm .pos {{ color: {PINE}; }} #pm .neg {{ color: {RED}; }}
#pm .cal {{ display: grid; grid-template-columns: 62px repeat(12, 18px); gap: 2px; align-items: center; font: 600 11px/1 system-ui, sans-serif; }}
#pm .cal span {{ height: 16px; border-radius: 3px; background: #e6dcc4; display: grid; place-items: center; font-size: 10px; }}
#pm .cal span.f1 {{ background: #d9b45e; }} #pm .cal span.f2 {{ background: {GOLD}; color: {PAPER}; }} #pm .cal span.f3 {{ background: {RED}; color: {PAPER}; }}
#pm .cal span.g {{ outline: 2px solid {INK}; }}
#pm .badge {{ position: absolute; width: 26px; height: 26px; border-radius: 50%; border: 2px solid {INK}; display: grid; place-items: center; }}
"""


def best(kind):
    y = C.year(isl, kind, H, True, True, 0)
    return y


def xy(i):
    return V[i]["x"], V[i]["y"]


sea = best("small boat")
land = best("ox cart")
svg = '<!--routes-->'
paths, html = [], ""
chips = {}
sea_seasons = [s for s in C.SEASONS if sea[s][1]]
show = sea_seasons[0]
net, seq, gain, cost, days = sea[show]
stops = [H] + [f.village for f in seq] + [H]
for a, b in zip(stops, stops[1:]):
    if a != b:
        paths.append(dict(from_=V[a]["water"], to=V[b]["water"], reach=3, color=SEA, width=3))
for f in seq:
    if f.kind == "harbour":
        continue
    chips.setdefault(f.village, []).append(("sea", f"{ico('boat', 14, SEA)} {show} day {f.day + 1} · {ico('people', 14)} "
                                                   f"{sum(f.present.values()):.0f}"))
lnet, lseq, lgain, lcost, ldays = land["winter"]
lstops = [H] + [f.village for f in lseq] + [H]
for a, b in zip(lstops, lstops[1:]):
    if a == b:
        continue
    (x1, y1), (x2, y2) = xy(a), xy(b)
    for col, wd in ((INK, 8), (GOLD, 4)):
        svg += (f'<line x1="[[x:{x1}]]" y1="[[y:{y1}]]" x2="[[x:{x2}]]" y2="[[y:{y2}]]" stroke="{col}" stroke-width="{wd}" '
                f'stroke-dasharray="12 8" stroke-linecap="round"/>')
for f in lseq:
    if f.kind == "harbour":
        continue
    what = "yearly gathering" if f.kind == "gathering" else f.kind
    chips.setdefault(f.village, []).append(("land", f"{ico('cart', 14, GOLD)} winter day {f.day + 1} · {what} · {ico('people', 14)} "
                                                    f"{sum(f.present.values()):.0f}"))
# chip offsets in screen pixels, by village name, where the default (below the green) would cover another label
OFF = {"Ullvi": (40, -120), "Åsby": (-30, 40), "Stensta": (-40, 18)}
for v, cs in chips.items():
    x, y = xy(v)
    dx, dy = OFF.get(V[v]["name"], (0, 14))
    for k, (cls, txt) in enumerate(cs):
        html += (f'<div class="chip {cls}" style="left:calc([[x:{x}]]px + {dx}px);top:calc([[y:{y}]]px + {dy + 24 * k}px)">'
                 f'{V[v]["name"]} · {txt}</div>')
hx, hy = xy(H)
html += (f'<div class="badge" style="left:calc([[x:{hx}]]px - 13px);top:calc([[y:{hy}]]px - 13px);background:{PAPER}">{ico("anchor", 16)}</div>'
         f'<div class="chip" style="left:calc([[x:{hx}]]px - 60px);top:calc([[y:{hy}]]px + 120px)">{ico("anchor", 14)} {V[H]["name"]}: '
         f'harbour, both merchants live here</div>')
html += f"""<div class="card" style="right:18px;top:18px;width:310px">
<h3>Two merchants from one harbour</h3>
<div class="lbl">sea merchant · small boat, alone</div>
<div class="row">{ico('boat', 18, SEA)} {show}: {len([f for f in seq if f.kind != 'harbour'])} rites · {days:.1f} days out</div>
<div class="row">deals <span class="pos">+{gain:.0f}</span> · costs <span class="neg">−{cost:.0f}</span> · net <b class="pos">+{net:.0f}</b></div>
<div class="lbl">land merchant · ox cart, a sledge in winter</div>
<div class="row">{ico('cart', 18, GOLD)} winter: {', '.join(('yearly gathering' if f.kind == 'gathering' else f.kind) for f in lseq if f.kind != 'harbour')} · {ldays:.1f} days out</div>
<div class="row">deals <span class="pos">+{lgain:.0f}</span> · costs <span class="neg">−{lcost:.0f}</span> · net <b class="pos">+{lnet:.0f}</b></div>
<div class="lbl">what they carry</div>
<div class="row">{ico('salt')}{ico('iron')} out from the harbour</div>
<div class="row">{ico('butter')}{ico('hide')} back to it, for the boats</div>
<div class="row" style="font-weight:500;color:#55605a">in rations · costs are own hours and nights · a farmer's year of work ≈ 103</div>
</div>
<div class="card" style="left:18px;bottom:18px;width:330px;font:600 12px/1.5 system-ui,sans-serif">
<div><svg width="34" height="8"><line x1="2" y1="4" x2="32" y2="4" stroke="{SEA}" stroke-width="4"/></svg> by boat, along the shore (water within 3 tiles of land)</div>
<div><svg width="34" height="8"><line x1="2" y1="4" x2="32" y2="4" stroke="{GOLD}" stroke-width="4" stroke-dasharray="7 5"/></svg> by sledge over the ice, drawn straight between greens</div>
<div>{ico('people', 14)} households at the fair · day of the season (12 game days)</div>
</div>"""
W, Hh = info["W"], info["H"]
for p in paths:
    p["from"] = p.pop("from_")
shots = [dict(name="1-two-merchants.png", view=[W / 2 - 250, Hh / 2 - 150, min(1440 / W, 900 / Hh) * 0.98], svg=svg, html=html,
              paths=paths)]

# ---------------------------------------------------------------- shot 2: the calendar of fairs, today and spread out
def grid(spread, seed_off=0):
    cal = C.calendar(isl, spread, random.Random(1000 * isl.seed + seed_off))
    out = ""
    for s in C.SEASONS:
        count, gath = [0] * 12, [False] * 12
        for f in cal[s]:
            for d in range(f.day, min(12, f.day + f.days)):
                count[d] += 1
                gath[d] = gath[d] or f.kind == "gathering"
        out += f"<b>{s}</b>" + "".join(
            f'<span class="f{min(3, c)}{" g" if g else ""}">{c or ""}</span>' for c, g in zip(count, gath))
    return out


cal_html = f"""<div class="card" style="left:18px;top:18px;width:330px">
<h3>Fair days on the island, a year</h3>
<div class="lbl">today · rites in a 6-day window, meetings on one day, the gatherings on winter days 1 to 3</div>
<div class="cal">{grid(False)}</div>
<div class="lbl">spread out · each village and each gathering on days of its own</div>
<div class="cal">{grid(True)}</div>
<div class="row" style="font-weight:500;color:#55605a">number = fairs that day · ringed = a yearly gathering's day ·
one merchant reaches one fair a day at most</div>
</div>"""
shots.append(dict(name="2-calendar.png", view=[W / 2 - 250, Hh / 2 - 150, min(1440 / W, 900 / Hh) * 0.98], svg="", html=cal_html))

json.dump(dict(css=CSS, shots=shots), open(OUT, "w"), ensure_ascii=False, indent=1)
print("wrote", OUT, "sea", show, round(net, 1), "land", round(lnet, 1))
