// @sys page/ui2isles: the Villages lens: the archipelago at a glance, each village's living and what ties it to the others (VB-2238)
// ======== the archipelago at a glance (Kim, 23 Dec 2026) ========
// "An abstraction of the villages and how they connect, focusing not on trade but on social groupings and connections and livelihood and
// flow of goods." Every village is a disc, larger with its people, ringed by what it lives on, its icon what it leans on more than the
// others do. A coloured shape holds the villages bound by family within one culture, in the culture's colour. The lines are one of three
// views, chosen in the row over the plan strip: family, friends, goods (sim/villagemap). A tap on a disc opens the village: its living and
// the villages closest to it, the others faded. Far out the discs are nudged apart so that none hides another; zoomed in they slide back
// to their greens. All of it is a read of st.
const ISLE_LIVINGS = {
    fields: { say: 'fields', icon: 'grain', color: 0xd9a93a },
    animals: { say: 'animals', icon: 'cow', color: 0xa35a3c },
    fish: { say: 'fish', icon: 'fish', color: 0x3f7fa6 },
    wild: { say: 'wild food', icon: 'gathered', color: 0x5e8f4e },
    made: { say: 'made and sold', icon: 'cookpot', color: 0x7b5a94 },
  },
  ISLE_VIEWS = {
    family: { say: 'Family', icon: 'married', color: 0x8c2f3c, most: 20 },
    friends: { say: 'Friends', icon: 'friend', color: 0x2f6b55, most: 20 },
    goods: { say: 'Goods', icon: 'cart', color: 0x3a4a55, most: 13 },
  },
  ISLE_CULTURES = [0x2f8f96, 0xc9684f, 0x8b6bb0, 0xc79a2b, 0x5b7f3a, 0xb0527f], // by culture, in the order they arose; then round again
  ISLE_PAPER = 0xf7f0df,
  ISLE_NUMBERS = 12, // of the lines of a view (the `most` strongest), those that carry their number
  ISLE_CLOSE = 6, // the villages a panel lists
  ISLE_GAP = 38; // pixels kept between two discs, for a name and a line
let isleOn = false,
  isleView = 'family',
  isleMap = null, // {day, ...sim/villagemap's}
  isleAt = null, // {step, of: Map(village -> {x, y (on the map), r (pixels)})}
  isleKey = '', // what the drawing shows
  isleLaid = '', // what the marks were last laid for
  isleG = null; // {wash, shapes, lines}
const isleStep = () => Math.round(6 * Math.log2(cam.z));
const isleSel = () => (ui.panel && ui.panel.kind === 'isle' ? ui.panel.id : -1);
const isleColor = (culture) => ISLE_CULTURES[culture % ISLE_CULTURES.length];
const isleDay = () => Math.floor(st.t / Sim.DAY);
// Where the discs stand at this step of the zoom: each drawn to its green and pushed off the others, reckoned in pixels
function layIsles() {
  const z = 2 ** (isleStep() / 6),
    P = isleMap.villages.map((v) => {
      const c = st.villages[v.id].center,
        x = w.hx[c] * z,
        y = w.hy[c] * z;
      return { id: v.id, x, y, hx: x, hy: y, r: 11 + 0.8 * Math.sqrt(v.people) };
    });
  for (let k = 0; k < 600; k++) {
    let moved = 0;
    for (const p of P) {
      p.x += (p.hx - p.x) * 0.03;
      p.y += (p.hy - p.y) * 0.03;
    }
    for (let i = 0; i < P.length; i++)
      for (let j = 0; j < i; j++) {
        const a = P[i],
          b = P[j],
          dx = a.x - b.x || 0.1,
          dy = a.y - b.y,
          d = Math.hypot(dx, dy * 0.8), // a name stands under its disc: more room downwards
          f = ((a.r + b.r + ISLE_GAP - d) / d) * 0.3;
        if (!(f > 0)) continue;
        a.x += dx * f;
        a.y += dy * f;
        b.x -= dx * f;
        b.y -= dy * f;
        moved++;
      }
    if (!moved) break; // all have room: at their greens
  }
  isleAt = { step: isleStep(), of: new Map(P.map((p) => [p.id, { x: p.x / z, y: p.y / z, r: p.r }])) };
}
// The lines shown, the strongest first: the view's, or a chosen village's
function isleLinks() {
  const sel = isleSel(),
    V = ISLE_VIEWS[isleView],
    all = isleMap[isleView].filter((l) => l.n >= 1);
  return {
    top: all.length ? all[0].n : 1,
    list: all.filter((l) => sel < 0 || l.a === sel || l.b === sel).slice(0, sel < 0 ? V.most : 8),
  };
}
// A line's bend: the middle point of its curve, a little to one side, so that two lines between neighbours part
function isleBend(l) {
  const a = isleAt.of.get(l.a),
    b = isleAt.of.get(l.b),
    dx = b.x - a.x,
    dy = b.y - a.y,
    d = Math.hypot(dx, dy) || 1,
    off = Math.min(26 / cam.z, d * 0.14) / d;
  return { a, b, x: (a.x + b.x) / 2 - dy * off, y: (a.y + b.y) / 2 + dx * off };
}
const isleOnLine = ({ a, b, x, y }, t) => [
  (1 - t) ** 2 * a.x + 2 * t * (1 - t) * x + t * t * b.x,
  (1 - t) ** 2 * a.y + 2 * t * (1 - t) * y + t * t * b.y,
];
// The shape round a group: its discs joined along the shortest tree, `more` pixels beyond them
function strokeGroup(g, more) {
  const P = g.villages.map((v) => isleAt.of.get(v)),
    joined = [P[0]],
    left = P.slice(1),
    G = isleG.shapes,
    color = more > 0 ? isleColor(g.culture) : mixColor(ISLE_PAPER, isleColor(g.culture), 0.34);
  while (left.length) {
    let best = null;
    for (const a of joined)
      for (const b of left) {
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (!best || d < best.d) best = { d, a, b };
      }
    G.moveTo(best.a.x, best.a.y).lineTo(best.b.x, best.b.y);
    G.stroke({ color, width: (34 + 2 * more) / cam.z, cap: 'round' });
    joined.push(best.b);
    left.splice(left.indexOf(best.b), 1);
  }
  for (const p of P) G.circle(p.x, p.y, (p.r + 11 + more) / cam.z);
  G.fill(color);
}
const mixColor = (a, b, k) =>
  [16, 8, 0].reduce((c, s) => c | (Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k) << s), 0);
function drawIsles() {
  if (!isleG) {
    isleG = { wash: new PIXI.Graphics(), shapes: new PIXI.Graphics(), lines: new PIXI.Graphics() };
    // the shapes are drawn whole and thinned as one, so that where their parts overlap nothing shows
    isleG.shapes.filters = [new PIXI.AlphaFilter({ alpha: 0.8 })];
    L.isles.addChild(isleG.wash, isleG.shapes, isleG.lines);
  }
  for (const k in isleG) isleG[k].clear();
  const out = 4 * w.W;
  isleG.wash.rect(-out, -out, w.W + 2 * out, w.H + 2 * out).fill({ color: ISLE_PAPER, alpha: 0.6 });
  for (const more of [2, 0]) for (const g of isleMap.groups) strokeGroup(g, more);
  const { top, list } = isleLinks(),
    { color } = ISLE_VIEWS[isleView];
  for (const l of [...list].reverse()) {
    const q = isleBend(l),
      wide = 1.4 + 7.5 * Math.sqrt(l.n / top);
    for (const [c, more] of [
      [ISLE_PAPER, 3],
      [color, 0],
    ])
      isleG.lines
        .moveTo(q.a.x, q.a.y)
        .quadraticCurveTo(q.x, q.y, q.b.x, q.b.y)
        .stroke({ color: c, width: (wide + more) / cam.z, cap: 'round' });
  }
}
const isleLaying = () => (isleOn && isleMap ? `${isleMap.day}|${isleStep()}|${isleView}|${isleSel()}` : '');
// Every frame: read again as the game's day turns, laid and drawn again when that, the zoom's step, the view or the village chosen changes
function refreshIsles() {
  if (!isleOn || !st) return;
  if (!isleMap || isleMap.day !== isleDay()) {
    isleMap = { day: isleDay(), ...Sim.villageMap(st) };
    isleAt = null;
    isleCultures();
  }
  if (!isleAt || isleAt.step !== isleStep()) layIsles();
  if (isleLaid !== isleLaying()) {
    isleLaid = isleLaying();
    redraw('marks');
  }
  if (isleKey === isleLaying()) return;
  isleKey = isleLaying();
  drawIsles();
}
function setIsles(on) {
  isleOn = on;
  L.isles.visible = on;
  L.labels.visible = !on; // the discs carry the names
  resetIsles();
  if (isleSel() >= 0) ui.panel = null;
  if (on) refreshIsles();
  else if (isleG) for (const k in isleG) isleG[k].clear();
}
function resetIsles() {
  isleMap = isleAt = null;
  isleKey = '';
}
// ---- the marks: the discs, and on the lines their numbers or goods ----
function isleDisc(v, r) {
  let from = 0;
  const ring = Sim.LIVINGS.map((k) => {
      const part = 100 * v.live[k],
        arc =
          `<circle r="${(r - 2.75).toFixed(2)}" fill="none" pathLength="100" stroke="${hex6(ISLE_LIVINGS[k].color)}" stroke-width="5.5" ` +
          `stroke-dasharray="${part.toFixed(1)} 100" stroke-dashoffset="${(-from).toFixed(1)}" transform="rotate(-90)"/>`;
      from += part;
      return part > 0.2 ? arc : '';
    }).join(''),
    R = (r + 1.5).toFixed(1),
    apart = ISLE_LIVINGS[v.apart];
  return (
    `<svg viewBox="-${R} -${R} ${2 * R} ${2 * R}" style="width:${2 * R}px;height:${2 * R}px"><circle r="${R}" fill="#1f2a26"/>` +
    `<circle r="${r}" fill="${hex6(ISLE_PAPER)}"/>${ring}</svg>` +
    `<b style="color:${hex6(mixColor(apart.color, 0x1f2a26, 0.25))}">${goodIcon(apart.icon)}</b><span>${esc(st.villages[v.id].name)}</span>`
  );
}
// The good a line carries most of on balance; grain, which pays for the rest, only where nothing else passed. toB: from a to b
function isleGood(l, toB) {
  const way = l.net.filter(([, v]) => (toB ? v > 0 : v < 0));
  return way.find(([g]) => !isGrain(g)) || way[0] || null;
}
const isGrain = (g) => g === 'grain' || g.startsWith('grain/');
// Where along its line a chip stands: the middle, or the nearest place to it clear of the discs and of the chips laid before it
function isleClear(q, laid) {
  const free = (t) => {
    const [x, y] = isleOnLine(q, t),
      far = (p, r) => Math.hypot(p.x - x, p.y - y) * cam.z > r;
    return [...isleAt.of.values()].every((p) => far(p, p.r + 9)) && laid.every((p) => far(p, 21));
  };
  const t = [0.5, 0.43, 0.57, 0.36, 0.64, 0.29, 0.71].find(free) ?? 0.5,
    [x, y] = isleOnLine(q, t);
  laid.push({ x, y });
  return t;
}
function isleChips(marks) {
  const sel = isleSel(),
    { list } = isleLinks(),
    laid = [],
    chip = (l, q, cls, html) => {
      const t = isleClear(q, laid),
        tile = st.villages[l.a].center,
        [x, y] = isleOnLine(q, t),
        [u, v] = isleOnLine(q, t + 0.02);
      marks.push({
        id: `isleline${l.a}-${l.b}-${cls}`,
        tile,
        off: [x - w.hx[tile], y - w.hy[tile]],
        cls: `u2-islechip ${isleView}`,
        html: html((Math.atan2(v - y, u - x) * 180) / Math.PI),
        why: '',
        still: true,
      });
    };
  list.forEach((l, k) => {
    const q = isleBend(l);
    if (isleView !== 'goods') {
      if (sel >= 0 || k < ISLE_NUMBERS) chip(l, q, 'n', () => `<b>${l.n}</b>`);
      return;
    }
    // one good, the one that weighs most; both ways for a village chosen
    const goods = [isleGood(l, true), isleGood(l, false)],
      size = (g) => (g ? Math.abs(g[1]) * (isGrain(g[0]) ? 1e-3 : 1) : -1),
      most = size(goods[0]) >= size(goods[1]) ? 0 : 1;
    goods.forEach((g, back) => {
      if (!g || (sel < 0 && back !== most)) return;
      chip(
        l,
        q,
        back ? 'back' : 'to',
        (turn) =>
          `<i style="transform:rotate(${(turn + 180 * back).toFixed(0)}deg)"></i><b title="${esc(g[0])}">${goodIcon(g[0])}</b>`,
      );
    });
  });
}
// The lens's marks, for the land's (page/ui2land landMarks)
const isleMarksKey = () => isleLaying();
function islePins() {
  if (!isleOn || !isleMap || !isleAt) return [];
  const sel = isleSel(),
    marks = [],
    near = new Set(isleLinks().list.flatMap((l) => [l.a, l.b]));
  isleChips(marks);
  for (const v of isleMap.villages) {
    const at = isleAt.of.get(v.id),
      tile = st.villages[v.id].center;
    marks.push({
      id: `isle${v.id}`,
      tile,
      off: [at.x - w.hx[tile], at.y - w.hy[tile]],
      cls: `u2-isle${sel < 0 || v.id === sel || near.has(v.id) ? '' : ' dim'}`,
      html: isleDisc(v, at.r),
      why: '',
    });
  }
  return marks;
}
// ---- a village's panel: what it lives on, and the villages closest to it ----
function anchorIsle(id) {
  const v = isleOn && isleMap ? isleMap.villages.find((x) => x.id === id) : null;
  if (!v) return null;
  const other = (l) => (l.a === id ? l.b : l.b === id ? l.a : -1),
    find = (view, o) => isleMap[view].find((l) => other(l) === o),
    group = new Map(isleMap.groups.flatMap((g) => g.villages.map((x) => [x, g]))),
    goodsOf = (l, away) => {
      const way = l ? l.net.filter(([, n]) => (n > 0 === (l.a === id)) === away) : [];
      return [...way.filter(([g]) => !isGrain(g)), ...way.filter(([g]) => isGrain(g))]
        .slice(0, 2)
        .map(([g]) => goodIcon(g))
        .join('');
    },
    rows = isleMap.villages
      .filter((x) => x.id !== id)
      .map((x) => {
        const fam = find('family', x.id),
          fri = find('friends', x.id),
          goods = find('goods', x.id);
        // closest first: a tie of family weighs as three friends, and as goods worth 120 rations (Proposed)
        return { x, fam, fri, goods, close: (fam ? 3 * fam.n : 0) + (fri ? fri.n : 0) + (goods ? goods.n / 40 : 0) };
      })
      .filter((r) => r.close > 0)
      .sort((a, b) => b.close - a.close || a.x.id - b.x.id)
      .slice(0, ISLE_CLOSE);
  const ours = group.get(id),
    cell = (v) => `<td>${v}</td>`,
    row = ({ x, fam, fri, goods }) =>
      `<tr><td><i style="background:${group.get(x.id) === ours ? hex6(isleColor(v.culture)) : 'none'}"></i>` +
      `${esc(st.villages[x.id].name)}</td>${cell(fam ? fam.n : '')}${cell(fri ? fri.n : '')}` +
      `${cell(goodsOf(goods, true))}${cell(goodsOf(goods, false))}</tr>`,
    part = (k) => `<i style="flex:${v.live[k].toFixed(3)};background:${hex6(ISLE_LIVINGS[k].color)}"></i>`,
    share = (k) =>
      `<span title="${ISLE_LIVINGS[k].say}">${goodIcon(ISLE_LIVINGS[k].icon)}${Math.round(100 * v.live[k])}%</span>`,
    heads =
      `<tr><th></th><th aria-label="Family">${goodIcon('married')}</th><th aria-label="Friends">${goodIcon('friend')}</th>` +
      '<th>gives</th><th>gets</th></tr>';
  return {
    title: st.villages[id].name,
    html:
      `<p class="u2-islehead">${v.people}${goodIcon('people')}<span>${esc(st.cenv.cultures[v.culture].name)}</span></p>` +
      `<div class="u2-islebar">${Sim.LIVINGS.map(part).join('')}</div>` +
      `<p class="u2-islelive">${Sim.LIVINGS.map(share).join('')}</p>` +
      (rows.length ? `<table class="u2-isletab">${heads}${rows.map(row).join('')}</table>` : ''),
  };
}
// ---- the row of views, over the plan strip ----
function renderIsles() {
  u2.isleviews.hidden = !isleOn;
  if (!isleOn || !needsDraw('isleviews', isleView)) return;
  u2.isleviews.innerHTML = Object.entries(ISLE_VIEWS)
    .map(
      ([k, v]) =>
        `<button type="button" data-isle="${k}" aria-pressed="${k === isleView}" aria-label="${v.say}" title="${v.say}">${goodIcon(v.icon)}</button>`,
    )
    .join('');
}
u2.isleviews.addEventListener('click', (e) => {
  const b = e.target.closest('[data-isle]');
  if (!b) return;
  isleView = b.dataset.isle; // an open village stays open: its lines change
  refreshIsles();
  renderHud();
});
// The key: the livings of the rings, and the cultures there are
function isleCultures() {
  const on = [...new Set(isleMap.villages.map((v) => v.culture))].sort((a, b) => a - b);
  $('islesKey').innerHTML =
    '<ul>' +
    Object.values(ISLE_LIVINGS)
      .map((l) => `<li data-word="${l.say}"><i class="rock" style="background:${hex6(l.color)}"></i> ${l.say}</li>`)
      .join('') +
    on
      .map(
        (c) =>
          `<li data-word="${esc(st.cenv.cultures[c].name)}"><i class="blob" style="border-color:${hex6(isleColor(c))};` +
          `background:${hex6(mixColor(ISLE_PAPER, isleColor(c), 0.34))}"></i> ${esc(st.cenv.cultures[c].name)} culture</li>`,
      )
      .join('') +
    '</ul><p>A ring shows what a village lived on last year, its icon what it leans on more than the others do. A shape holds villages of ' +
    'one culture bound by family. The lines: pairs of close family, pairs of friends, or the goods that passed this year and the last, ' +
    'with what went mostly one way.</p>';
}
registerOverlay({
  id: 'isles',
  name: 'Villages',
  icon: 'regions',
  group: 'people',
  set: setIsles,
  refresh: refreshIsles,
  reset: resetIsles,
  layer: L.isles,
  keyEl: $('islesKey'),
});
