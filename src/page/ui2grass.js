// @sys page/ui2grass: the animal planning mode's pasture view (Kim, 30 Dec 2026): the farm's pastures drawn on the map year by year, and the cows they feed
// ======== the pasture view of the animal planning mode ========
// Beside the hay view (page/ui2herd; Kim: "it's clear we need two views here, hay production and summer pasture"), on the same tabs, tools
// and undo. The farm's pasture is a region with one outline and one label, the standard cows its grass feeds (Kim); there may be several. With the
// grass tool a tap or a stroke over free ground takes it in, from the year chosen on, and over the pasture lets it go; with the eye the map is
// looked at, and a tap picks a pasture. The other farms' pastures lie in their own colours; a hex two farms graze is striped, its grass halved.
// A hex the farm takes of another's pasture is claimed (sim/grassclaims; Kim: "The autumn meeting decides"): its label counts the days to
// the meeting, and a tap on it shows which heads stand with whom. All is reckoned by the sim (sim/herdland), and a drawing is the head's
// plan (the verb herdPlan, a year's `land`).
const GRASS_HUE = '#9fd06a',
  GRASS_OTHERS = ['#7a4fa3', '#2f6fb0', '#b0522f', '#5a6f1c', '#2a8a86', '#9c3f6d'],
  GRASS_NEAR = 5; // free ground is offered this many steps round the house, and two round the pastures
const grassSim = () => Sim.pastureLook(st, playedHouse().hh.id);
// Cows in quarters, as a sheep is one: 7¾
const cowsSay = (v) => {
  const q = Math.round(Math.abs(v) * 4),
    whole = q >> 2,
    part = ['', '¼', '½', '¾'][q % 4];
  return `${v < 0 && q ? '−' : ''}${whole || !part ? whole : ''}${part}`;
};
const quarter = (v) => Math.round(v * 4) / 4,
  grassNet = (q) => quarter(q.feeds) - quarter(q.herd);
// The pastures among `tiles`: those joined, the largest first
function grassParts(tiles) {
  const left = new Set(tiles),
    out = [];
  for (const t of tiles) {
    if (!left.delete(t)) continue;
    const got = [t];
    for (const i of got)
      for (let k = 0; k < 6; k++) {
        const j = w.nb[i * 6 + k];
        if (left.delete(j)) got.push(j);
      }
    out.push(got);
  }
  return out.sort((a, b) => b.length - a.length);
}
const grassFeeds = (G, tiles) =>
  addUp(tiles.map((t) => (G.cows.get(t) || 0) / (1 + (G.by.get(t) ? G.by.get(t).length : 0))));
const grassPick = (tiles, sel) => (sel >= 0 && grassParts(tiles).find((p) => p.includes(sel))) || null;
const grassFarm = (hid) => st.farmsteads[st.households[hid].farmstead].name;

// ---- the claims ----
const GRASS_CLAIM = '#c4572f';
// The farm's claims, and those on its land, that lie in this year's pastures; none beside a later year's
const grassClaimed = (G) => (grassYear(G) ? [] : Sim.grassClaims(st, playedHouse().hh.id));
const grassClaimAt = (G, i) => grassClaimed(G).find((c) => c.tiles.includes(i)) || null;
// The days to the autumn meeting that settles them, as the page says them
function grassDays() {
  const M = VB['sim/meetings'].MEETING,
    n = (((M.season * Sim.SEASON_DAYS + M.sday - Sim.cal(st.t).doy) % Sim.YEAR_DAYS) + Sim.YEAR_DAYS) % Sim.YEAR_DAYS;
  return n ? `${n} day${n === 1 ? '' : 's'}` : 'Today';
}
const grassHue = (G, hid) =>
  GRASS_OTHERS[
    Math.max(
      0,
      G.others.findIndex((q) => q.id === hid),
    ) % GRASS_OTHERS.length
  ];
// The paper of the claim picked: whose it is, the heads by the side they take, and the farm that would have the land now
function grassSides(G, c) {
  const me = playedHouse().hh.id,
    other = c.by === me ? c.on : c.by,
    name = esc(grassFarm(other)),
    mine = c.by === me ? c.sides.by : c.sides.on,
    its = c.by === me ? c.sides.on : c.sides.by,
    row = (k, label, list, hue) =>
      `<div class="u2-siderow" data-side="${k}"><span>${label}</span><div>${list
        .map((h) => {
          const who = st.pawns[h.id];
          return `<img src="${faceOf(h.id)}" alt="${esc(Sim.fullName(who))}" style="border-color:${hue}">`;
        })
        .join('')}</div><b>${statusN(addUp(list.map((h) => h.w)))}</b></div>`;
  return (
    `<div class="u2-claimhead">${occasionIcon('meeting')}<span>${c.by === me ? `Claimed from ${name}` : `${name} claims it`}</span>` +
    `<b>${grassDays()}</b></div>` +
    '<div class="u2-siderow head"><span>Heads of the farms</span><span>Standing and renown</span></div>' +
    row('mine', 'With you', mine, '#4f8f3a') +
    row('its', `With ${name}`, its, grassHue(G, other)) +
    row('none', 'No side', c.sides.none, '#9a9484') +
    `<p class="u2-grassmates">Were the meeting today, ${(c.by === me) === c.sides.won ? 'you' : name} would ${c.sides.won ? 'get' : 'keep'} the pasture.</p>`
  );
}

// ---- on the map ----
// The year shown on the map: the one chosen; of all years, the one with the least room
function grassYear(G) {
  const C = ui.herd,
    net = G.look.map(grassNet);
  return C.total ? net.indexOf(Math.min(...net)) : C.year;
}
// The free ground offered to the tool
function grassFree(G, own) {
  const has = new Set(own),
    f = playedHouse().f,
    near = new Set();
  for (const [from, steps] of [
    [[f.house], GRASS_NEAR],
    [own, 2],
  ])
    for (let ring = from, n = 0; n < steps; n++) {
      ring = [...new Set(ring.flatMap((i) => [0, 1, 2, 3, 4, 5].map((k) => w.nb[i * 6 + k])))].filter((j) => j >= 0);
      for (const j of ring) near.add(j);
    }
  return [...near].filter((t) => G.cows.has(t) && !has.has(t));
}
// The drawing over the map, one picture set on the farm's house and scaled with it
function grassPicture(G, own, free) {
  const o = playedHouse().f.house,
    z = U2_PIN_Z,
    [hw, r] = [((Math.sqrt(3) * w.R) / 2) * z, w.R * z],
    corner = [
      [0, -r],
      [hw, -r / 2],
      [hw, r / 2],
      [0, r],
      [-hw, r / 2],
      [-hw, -r / 2],
    ],
    at = (t) => [(w.hx[t] - w.hx[o]) * z, (w.hy[t] - w.hy[o]) * z],
    pt = (p, d, k = 1) => `${(p[0] + d[0] * k).toFixed(1)} ${(p[1] + d[1] * k).toFixed(1)}`,
    hex = (t, k = 1) => `M${corner.map((c) => pt(at(t), c, k)).join('L')}Z`,
    fill = (list) => list.map((t) => hex(t)).join('');
  const edge = (list) => {
    const has = new Set(list);
    let s = '';
    for (const t of has) {
      const joined = [0, 1, 2, 3, 4, 5].map((k) => w.nb[t * 6 + k]).filter((j) => has.has(j));
      corner.forEach((a, i) => {
        const b = corner[(i + 1) % 6],
          [mx, my] = [a[0] + b[0], a[1] + b[1]]; // the middle of the next tile that way
        if (joined.some((j) => Math.hypot((w.hx[j] - w.hx[t]) * z - mx, (w.hy[j] - w.hy[t]) * z - my) < r / 2)) return;
        s += `M${pt(at(t), a)}L${pt(at(t), b)}`;
      });
    }
    return s;
  };
  const line = (d, hue, wide) =>
      `<path d="${d}" fill="none" stroke="${hue}" stroke-width="${wide}" stroke-linecap="round"/>`,
    shared = own.filter((t) => G.by.has(t)),
    claim = grassClaimAt(G, ui.herd.sel),
    sel = claim ? claim.tiles : grassPick(own, ui.herd.sel);
  return (
    '<svg class="u2-grassmap" viewBox="-32 -37 64 74" aria-hidden="true"><defs><pattern id="u2Stripes" width="13" height="13" ' +
    'patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="13" fill="#c4572f"/></pattern></defs>' +
    `<path d="${free.map((t) => hex(t, 0.95)).join('')}" fill="#f7f0df" fill-opacity=".8" stroke="#fff" stroke-width="2"/>` +
    G.others
      .map((q, i) => {
        const hue = GRASS_OTHERS[i % GRASS_OTHERS.length];
        return `<path d="${fill(q.tiles)}" fill="${hue}" fill-opacity=".35"/>${line(edge(q.tiles), hue, 4)}`;
      })
      .join('') +
    `<path d="${fill(own)}" fill="${GRASS_HUE}" fill-opacity=".72"/>` +
    (shared.length ? `<path d="${fill(shared)}" fill="url(#u2Stripes)" fill-opacity=".7"/>` : '') +
    line(edge(own), '#1f2a26', 5) +
    (sel ? line(edge(sel), '#c08a1e', 6) : '') +
    free
      .map(
        (t) =>
          `<text x="${at(t)[0].toFixed(1)}" y="${(at(t)[1] + 5).toFixed(1)}">+${cowsSay(grassFeeds(G, [t]))}</text>`,
      )
      .join('') +
    '</svg>'
  );
}
// The tile of a pasture nearest its middle, for its label
function grassMid(tiles) {
  const x = addUp(tiles.map((t) => w.hx[t])) / tiles.length,
    y = addUp(tiles.map((t) => w.hy[t])) / tiles.length,
    far = (t) => Math.hypot(w.hx[t] - x, w.hy[t] - y);
  return tiles.reduce((a, b) => (far(b) < far(a) ? b : a));
}
function grassMarks() {
  if (!needsRead('marks')) return;
  const C = ui.herd,
    G = grassSim(),
    key = G && [G.look, G.others, C.year, C.total, C.tool, C.sel, grassClaimed(G).map((c) => [c.by, c.on, c.tiles])];
  if (!needsDraw('marks', `grass|${Math.floor(st.t)}|${JSON.stringify(key)}`)) return;
  const marks = [];
  if (G) {
    herdYearIn(G);
    const own = G.look[grassYear(G)].tiles,
      claims = grassClaimed(G),
      claimed = new Set(claims.flatMap((c) => c.tiles)),
      clear = (part) => (part.every((t) => claimed.has(t)) ? part : part.filter((t) => !claimed.has(t))),
      label = (tiles, n, cls, hue = '', name = '') => ({
        id: `graze${tiles[0]}`,
        tile: grassMid(clear(tiles)),
        cls: `u2-cropf u2-grasslab ${cls}`,
        html: `<span${hue ? ` style="border-color:${hue}"` : ''}>${name ? `<small>${esc(name)}</small>` : ''}${goodIcon('cow')}${cowsSay(n)}</span>`,
      });
    marks.push({
      id: 'grassmap',
      tile: playedHouse().f.house,
      cls: 'u2-cropf',
      html: grassPicture(G, own, C.tool && (C.year || !G.over) ? grassFree(G, own) : []),
    });
    G.others.forEach((q, i) => {
      const free = q.tiles.filter((t) => !own.includes(t));
      if (free.length)
        marks.push(
          label(grassParts(free)[0], q.feeds, 'other', GRASS_OTHERS[i % GRASS_OTHERS.length], grassFarm(q.id)),
        );
    });
    for (const part of grassParts(own))
      marks.push(label(part, grassFeeds(G, part), part.includes(C.sel) && !claimed.has(C.sel) ? 'sel' : 'own'));
    for (const c of claims)
      for (const part of grassParts(c.tiles))
        marks.push({
          id: `claim${c.by}-${c.on}-${part[0]}`,
          tile: grassMid(part),
          cls: `u2-cropf u2-grasslab claim${c.tiles.includes(C.sel) ? ' sel' : ''}`,
          html: `<span>${occasionIcon('meeting')}${grassDays()}</span>`,
        });
  }
  ui.pins = [];
  u2Marks(marks);
}

// ---- the drawing ----
// Tile i taken into the pastures (`add`), or let go, in the year chosen and those after it. True when something changed.
function grassDraw(i, add) {
  const C = ui.herd,
    G = grassSim();
  if (!G || !G.cows.has(i)) return false;
  if (!C.year && G.over) return (herdSay('The grazing is over for this year. Draw it from next year.'), false);
  if (G.look[C.year].tiles.includes(i) === add) return false;
  if (add && Sim.barredTiles(st, playedHouse().hh, [i], C.year).length)
    return (
      herdSay(`The autumn meeting gave it to ${grassFarm(G.by.get(i)[0])}. You must wait to claim it again.`),
      false
    );
  const plan = Sim.herdLists(herdSim());
  for (let y = C.year; y < plan.length; y++) {
    const rest = G.look[y].tiles.filter((t) => t !== i);
    plan[y].land = add ? [...rest, i] : rest;
  }
  return herdLay(plan);
}
// The pasture picked let go, from the year chosen on. The grass tool draws it again.
function grassBin() {
  const C = ui.herd,
    G = grassSim(),
    y0 = C.total ? 0 : C.year,
    claim = grassClaimAt(G, C.sel),
    gone = claim ? claim.tiles : grassPick(G.look[grassYear(G)].tiles, C.sel),
    plan = Sim.herdLists(herdSim());
  if (!y0 && G.over) return herdSay('The grazing is over for this year.');
  for (let y = y0; y < plan.length; y++) plan[y].land = G.look[y].tiles.filter((t) => !gone.includes(t));
  C.sel = -1;
  if (herdLay(plan)) herdSay(claim ? 'The claimed land is let go.' : 'The pasture is out of the plan.');
}
function grassTap(i) {
  const C = ui.herd,
    G = grassSim();
  C.say = null;
  if (G && C.tool) {
    const own = G.look[C.year].tiles.includes(i);
    if (!G.cows.has(i)) herdSay('The herds cannot graze there.');
    else grassDraw(i, !own);
  } else if (G) {
    const claim = grassClaimAt(G, i),
      part = claim ? claim.tiles : grassPick(G.look[grassYear(G)].tiles, i);
    C.sel = part && !part.includes(C.sel) ? i : -1;
  }
  redraw('herd', 'marks');
  return true;
}
// With the tool held, a press on the ground offered, or on the pasture, is a stroke that draws, or lets go, all it goes over, as one change
const grassGrab = mapGrab;
mapGrab = (sx, sy) => {
  if (!ui.herd || ui.herd.view !== 'grass' || !u2Live()) return grassGrab(sx, sy);
  const C = ui.herd,
    G = C.tool && grassSim(),
    under = (x, y) => loc(...toWorld(x, y), [0, 0]),
    from = under(sx, sy);
  if (!G) return null;
  const own = G.look[C.year].tiles,
    add = !own.includes(from);
  if (add && !grassFree(G, own).includes(from)) return null;
  const done = new Set(),
    before = C.past.length;
  return (x, y, first) => {
    if (first === true || first === 'cancel') return;
    for (const i of [from, under(x, y)]) {
      if (done.has(i)) continue;
      done.add(i);
      grassDraw(i, add);
      C.past.length = Math.min(C.past.length, before + 1); // one stroke, one undo
    }
    renderHud();
  };
};

// ---- the paper below ----
function grassYearBody(q) {
  const net = grassNet(q),
    sheep = Math.round(1 / VB['sim/rules'].HERD.herding.sheep),
    sums = [
      ['Grass feeds', cowsSay(q.feeds)],
      ['Herd', cowsSay(q.herd)],
      [net < 0 ? 'Too many' : 'Room for', cowsSay(Math.abs(net)), net < 0 ? 'bad' : ''],
    ];
  let eaten = 0;
  const rows = q.rows.map((r) => {
    const [icon, name] = HERD_KINDS[r.k],
      cells = herdCells(r.n).map(([, n]) => {
        eaten += (n * r.cows) / r.n;
        return (
          `<span class="${n > 1 ? 'many ' : ''}${eaten > quarter(q.feeds) + 0.01 ? 'un' : ''}" ` +
          `style="flex-grow:${(1 + 0.35 * Math.log2(n)).toFixed(2)}">${goodIcon(icon)}${n > 1 ? `<i>${n}</i>` : ''}</span>`
        );
      });
    return (
      `<div class="u2-hrow" data-key="${r.k}"><span>${name}</span>` +
      `<div class="u2-hcells${r.n > 2 * HERD_CELLS ? ' num' : ''}">${cells.join('')}</div><b>${r.n}</b><b>${cowsSay(r.cows)}</b></div>`
    );
  });
  const words = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'][sheep] || sheep;
  return (
    `<div class="u2-hsum">${sums.map(([name, v, cls = '']) => `<span>${name}<b class="${cls}">${v}</b></span>`).join('')}</div>` +
    `<div class="u2-hrow head"><span>Herd</span><span>${rows.length ? `${words} sheep graze as one cow` : 'No animals'}</span>` +
    `<span>Head</span><span>Cows</span></div>${rows.join('')}`
  );
}
// The table of the pasture picked, or of all of them, a column a year
function grassTable(G, sel) {
  const C = ui.herd,
    of = (q) => (sel ? grassPick(q.tiles, C.sel) : q.tiles),
    line = (name, g) =>
      `<div class="u2-croprow"><span>${name}</span>${G.look
        .map((q, y) => `<span>${of(q) ? g(q, of(q), y) : '–'}</span>`)
        .join('')}</div>`,
    shared = (tiles) => tiles.filter((t) => G.by.has(t)),
    mates = [...new Set(G.look.flatMap((q) => shared(of(q) || []).flatMap((t) => G.by.get(t))))];
  return [
    line(sel ? 'Pasture' : 'In cows', (q, _, y) => (y === C.year && !C.total ? `<b>${y + 1}</b>` : y + 1)),
    line('Grass feeds', (q, tiles) => `<b>${cowsSay(grassFeeds(G, tiles))}</b>`),
    ...(sel
      ? []
      : [
          line('Herd', (q) => `−${cowsSay(q.herd)}`),
          line('Left over', (q) => `<b class="${grassNet(q) < 0 ? 'bad' : 'good'}">${cowsSay(grassNet(q))}</b>`),
        ]),
    line('Hexes', (q, tiles) => tiles.length),
    line('Shared', (q, tiles) => shared(tiles).length || '–'),
    mates.length ? `<p class="u2-grassmates">Shared with ${mates.map((id) => esc(grassFarm(id))).join(', ')}</p>` : '',
  ].join('');
}
// The paper of the view: {tabs' chips, body}
function grassPaper(G) {
  const C = ui.herd,
    own = G.look[grassYear(G)].tiles,
    claim = grassClaimAt(G, C.sel),
    sel = claim ? claim.tiles : grassPick(own, C.sel);
  if (!sel) C.sel = -1;
  const net = G.look.map(grassNet);
  return {
    chips: net.map((v) => [cowsSay(v), v < 0]),
    last: ['Worst year', cowsSay(Math.min(...net)), Math.min(...net) < 0],
    body: claim ? grassSides(G, claim) : sel || C.total ? grassTable(G, sel) : grassYearBody(G.look[C.year]),
  };
}
UI_CLICKS.herdview = (d) => {
  const C = ui.herd;
  if (C.view === d.k) return;
  Object.assign(C, { view: d.k, tool: false, sel: -1, say: null });
  // the pastures may lie elsewhere than the meadows: brought into sight as the mode's opening does, if they are not
  const { f } = playedHouse(),
    G = d.k === 'grass' && grassSim(),
    tiles = G ? G.look[grassYear(G)].tiles : herdSim().meadows.map((m) => m.tile);
  cropsView(f, tiles.length ? tiles : [f.house]);
  redraw('herd', 'marks');
};
