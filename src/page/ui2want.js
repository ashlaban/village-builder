// @sys page/ui2want: the Wanted lens: who wants a good over the whole map, how badly, and the ways to the makers who serve them (VB-2224)
// ======== the map of wants (Kim, 22 Dec 2026) ========
// One good at a time, chosen in a row of the goods wanted. The land round each house that wants it is shaded by how badly (goes without,
// running low, would like it and would buy: sim/market villageWants), a mark gives the pieces; far out a village is one mark in the
// colour of its worst level, its houses show as one zooms in (Kim). An order is drawn along the way people walk from its maker, wider
// where more goes; a maker's mark, green, counts what is ordered of it. A want no maker has room for is ringed in dashes. A tap on a mark
// lists who wants the good there and who makes it for them. All of it is a read of st; ui.want is the good chosen.
const WANT_Z = 0.6, // zoomed in past this the houses have marks of their own
  WANT_LEVELS = [
    { word: 'without', say: 'goes without', color: 0xb3352a },
    { word: 'low', say: 'running low', color: 0xe0a326 },
    { word: 'would buy', say: 'would like it, and would buy it', color: 0x9fb8ab },
    { word: '', say: 'ordered, but would not buy it now', color: 0 }, // no shade, no swatch: a plain mark
  ],
  // what the levels say of the mending of tools, by the hours the wear costs in a year (sim/market WORN)
  WANT_WORN = [
    { word: 'a day lost', say: 'worn tools cost a day of work a year, or more' },
    { word: 'half a day', say: 'half a day of work or more' },
    { word: 'less', say: 'less than that' },
  ],
  WANT_MAKER = 0x1f5a43,
  WANT_HALO = 0xf7f0df;
let wantOn = false,
  wantLaid = '', // what the marks were last laid for
  wantAt = -1, // the page's time it was last read
  wantKey = '', // what the drawing shows
  wantG = null,
  want = null, // {good, hour, list, goods, makers: Map(household -> pieces ordered of it)}
  wantWays = { day: -1, by: new Map() }; // the ways between two houses, found again each game day
const wantNear = () => cam.z >= WANT_Z;
const wantHouse = (hid) => st.farmsteads[st.households[hid].farmstead].house;
const wantVillage = (hid) => st.farmsteads[st.households[hid].farmstead].village;
const wantPieces = (list) => list.reduce((s, x) => s + x.n, 0);
const wantWorst = (list) => Math.min(...list.map((x) => x.level));
// no maker for it: none has room for the order, or it is not ordered yet and cannot be made at home
const wantUnserved = (x) => x.maker === null && !x.own;
// The good shown: the one chosen, else the one most ordered of the played household, else the mending for a household with a smithy, else
// cooking pots, else the first wanted
function wantGood(goods) {
  if (ui.want) return ui.want;
  const { hh } = playedHouse(),
    mine = hh ? sellOrders(hh).sort((a, b) => b.n - a.n)[0] : null;
  if (mine) return mine.good;
  if (hh && goods.includes('mending') && VB['sim/ironwork'].ownSmithy(st, hh)) return 'mending';
  return goods.includes('cookpot') ? 'cookpot' : goods[0] || 'cookpot';
}
// The good on the lens's button and its key
const wantIcon = () => (want ? want.good : ui.want || 'cookpot');
function readWant() {
  const goods = Sim.wantedGoods(st),
    good = wantGood(goods),
    list = Sim.villageWants(st, good),
    makers = new Map();
  for (const x of list) if (x.maker !== null) makers.set(x.maker, (makers.get(x.maker) || 0) + x.n);
  wantLegend(good === 'mending');
  // the good chosen keeps its button when nobody wants it any more
  want = { good, hour: Math.floor(st.t), list, goods: goods.includes(good) ? goods : [good, ...goods], makers };
}
function wantWay(from, to) {
  const day = Math.floor(st.t / Sim.DAY);
  if (wantWays.day !== day) wantWays = { day, by: new Map() };
  const k = `${from}>${to}`;
  if (!wantWays.by.has(k)) wantWays.by.set(k, VB['sim/routes'].findRoute(w, from, to));
  return wantWays.by.get(k);
}
// The ways of the orders, joined: at each tile the tiles it goes on to, with the pieces that pass, [tile, n], the most first
function wantFlows() {
  const flow = new Map(),
    add = (a, b, n) => {
      if (!flow.has(a)) flow.set(a, new Map());
      flow.get(a).set(b, (flow.get(a).get(b) || 0) + n);
    };
  for (const x of want.list) {
    const way = x.maker === null ? null : wantWay(wantHouse(x.maker), wantHouse(x.household));
    if (!way) continue;
    for (let i = 1; i < way.length; i++) {
      add(way[i - 1], way[i], x.n);
      add(way[i], way[i - 1], x.n);
    }
  }
  return new Map([...flow].map(([t, on]) => [t, [...on].sort((a, b) => b[1] - a[1])]));
}
// One pass over the ways, `more` pixels wider than the pieces make them: rounded through each tile from side to side
function strokeWays(flows, color, more) {
  const wide = (n) => (1.6 + 0.55 * Math.min(9, n) + more) / cam.z;
  for (const [t, on] of flows) {
    const side = (o) => [(w.hx[t] + w.hx[o]) / 2, (w.hy[t] + w.hy[o]) / 2],
      from = side(on[0][0]);
    if (on.length === 1) {
      wantG.moveTo(w.hx[t], w.hy[t]).lineTo(from[0], from[1]);
      wantG.stroke({ color, width: wide(on[0][1]), cap: 'round' });
    }
    for (const [o, n] of on.slice(1)) {
      const to = side(o);
      wantG.moveTo(from[0], from[1]).quadraticCurveTo(w.hx[t], w.hy[t], to[0], to[1]);
      wantG.stroke({ color, width: wide(n), cap: 'round' });
    }
  }
}
function drawWant() {
  if (!wantG) {
    wantG = new PIXI.Graphics();
    L.wanted.addChild(wantG);
  }
  wantG.clear();
  const done = new Set(),
    shade = (houses, color) => {
      let any = false;
      for (const house of houses)
        for (const t of VB['sim/hex'].bfs(w, house, 1, () => true).dist.keys())
          if (!done.has(t)) {
            done.add(t);
            wantG.poly(hexPoly(t));
            any = true;
          }
      if (any) wantG.fill({ color, alpha: 0.5 });
    };
  WANT_LEVELS.slice(0, 3).forEach((l, k) =>
    shade(
      want.list.filter((x) => x.level === k).map((x) => wantHouse(x.household)),
      l.color,
    ),
  );
  shade([...want.makers.keys()].map(wantHouse), WANT_MAKER);
  const flows = wantFlows();
  strokeWays(flows, WANT_HALO, 2);
  strokeWays(flows, WANT_MAKER, 0);
}
// Every frame: read again as the game's hour turns, at most twice a second; drawn again when that or the zoom's step changes, since the
// ways keep their width on the screen
function refreshWant() {
  if (!wantOn || !st) return;
  if (!want || (time - wantAt >= 0.5 && want.hour !== Math.floor(st.t))) {
    wantAt = time;
    readWant();
  }
  if (wantLaid !== wantMarksKey()) {
    wantLaid = wantMarksKey(); // zoomed in or out past WANT_Z too
    redraw('marks');
  }
  const key = `${want.good}|${want.hour}|${Math.round(4 * Math.log2(cam.z))}`;
  if (key === wantKey) return;
  wantKey = key;
  drawWant();
}
function setWant(on) {
  wantOn = on;
  L.wanted.visible = on;
  want = null;
  wantKey = '';
  if (ui.panel && ui.panel.kind === 'want') ui.panel = null;
  if (on) refreshWant();
  else if (wantG) wantG.clear();
}
function resetWant() {
  want = null;
  wantKey = '';
  ui.want = null;
  wantWays = { day: -1, by: new Map() };
}
// ---- the marks ----
// What the marks show, for the land's marks to be laid again (page/ui2land landMarks)
const wantMarksKey = () => (wantOn && want ? `${want.good}|${want.hour}|${wantNear()}` : '');
const wantChip = (n, cls) => `<span class="${cls}">${sellN(n)}${goodIcon(want.good)}</span>`;
function wantPins() {
  if (!wantOn || !want) return [];
  const near = wantNear(),
    at = new Map(), // a house's tile near, a village's green far out
    place = (hid) => {
      const v = wantVillage(hid),
        tile = near ? wantHouse(hid) : st.villages[v].center;
      if (!at.has(tile)) at.set(tile, { id: near ? `wanth${hid}` : `wantv${v}`, tile, list: [], made: 0 });
      return at.get(tile);
    };
  for (const x of want.list) place(x.household).list.push(x);
  for (const [hid, n] of want.makers) place(hid).made += n;
  return [...at.values()].map(({ id, tile, list, made }) => ({
    id,
    tile,
    cls: `u2-want${near ? '' : ' v'}`,
    html:
      (list.length
        ? wantChip(wantPieces(list), `k${wantWorst(list)}${list.some(wantUnserved) ? ' unserved' : ''}`)
        : '') + (made ? wantChip(made, 'maker') : ''),
    why: '',
  }));
}
// ---- a mark's panel: who wants the good there, and who makes it for them ----
const wantFace = (hid) =>
  `<button type="button" data-hud="faceof" data-pawn="${st.households[hid].holder}" aria-label="${esc(sellWho(hid).given)}">` +
  `${sellFace(hid)}</button>`;
const wantMends = () => want.good === 'mending';
// A client of a smith's, under its row: the tools it wants or wants mended, each with its condition, and the grain it could pay
function wantClient(x) {
  const C = Sim.smithClient(st, st.households[x.household], want.good);
  if (!C) return '';
  const tools = C.tools.map(({ tool, at }) => {
    const words = `${cap(tool)}, ${Math.round(at * 100)}% sound`;
    return `<span title="${words}" aria-label="${words}">${goodIcon('tool/' + tool)}${Math.round(at * 100)}%</span>`;
  });
  const pay = `can pay ${Math.round(C.pay)} rations of grain`;
  return (
    `<div class="u2-wantcli">${tools.join('')}` +
    `<span class="pay" title="${pay}" aria-label="${pay}">${goodIcon('grain')}${Math.round(C.pay)}</span></div>`
  );
}
function wantRow(x) {
  const who = x.own
    ? `<em>${wantMends() ? 'mends' : 'makes'} its own</em>`
    : x.maker === null
      ? `<em class="none">no ${wantMends() ? 'smith' : 'maker'}</em>`
      : `${wantFace(x.maker)}<em>${esc(sellWho(x.maker).given)}</em>`;
  return (
    `<li class="u2-wantli">${wantFace(x.household)}<span>${esc(sellWho(x.household).given)}</span>` +
    `<b class="k${x.level}" title="${(wantMends() ? WANT_WORN : WANT_LEVELS)[x.level].say}">${sellN(x.n)}${goodIcon(want.good)}</b>` +
    `<i>${x.maker === null ? '' : actIcon('walk')}</i><span class="by">${who}</span>${wantClient(x)}</li>`
  );
}
// The panel of mark `mark` (a village's, wantv, or a house's, wanth), or null once the lens is off or the mark is gone
function anchorWant(mark) {
  if (!wantOn || !want) return null;
  const id = +mark.slice(5),
    here = mark.startsWith('wantv') ? (hid) => wantVillage(hid) === id : (hid) => hid === id,
    list = want.list.filter((x) => here(x.household)).sort((a, b) => a.level - b.level || b.n - a.n),
    made = [...want.makers].filter(([hid]) => here(hid)).sort((a, b) => b[1] - a[1]);
  if (!list.length && !made.length) return null;
  const rows = made.map(([hid, n]) => {
    const for_ = want.list.filter((x) => x.maker === hid);
    return (
      `<li class="u2-wantli">${wantFace(hid)}<span>${esc(sellWho(hid).given)}</span>` +
      `<b class="maker">${sellN(n)}${goodIcon(want.good)}</b><i>${actIcon('walk')}</i>` +
      `<span class="by">${for_.map((x) => wantFace(x.household)).join('')}</span></li>`
    );
  });
  const clients = wantMends() || want.good.startsWith('tool/'); // rows of two lines, a few at a time
  const wants = list.map(wantRow),
    shown = clients ? marketRows(wants) : wants.join('');
  const seg = (icon, name, body) =>
    body
      ? `<section class="u2-aseg" data-seg="want">${sellHead(icon, name)}<ul class="u2-alist">${body}</ul></section>`
      : '';
  return {
    title: `${sellName(want.good)}, ${mark.startsWith('wantv') ? st.villages[id].name : sellWho(id).given}`,
    html:
      `<div class="u2-atab">${seg(actIcon('purse'), wantMends() ? 'Worn here' : 'Wanted here', shown)}` +
      `${seg(actIcon('build'), wantMends() ? 'Mended here' : 'Made here', rows.join(''))}</div>`,
  };
}
// ---- the row of goods, over the plan strip ----
function renderWant() {
  u2.wantgoods.hidden = !wantOn || !want;
  if (u2.wantgoods.hidden || !needsDraw('wantgoods', `${want.good}|${want.goods}`)) return;
  u2.wantgoods.innerHTML = want.goods
    .map(
      (g) =>
        `<button type="button" data-want="${esc(g)}" aria-pressed="${g === want.good}" aria-label="${esc(sellName(g))}" ` +
        `title="${esc(sellName(g))}">${goodIcon(g)}</button>`,
    )
    .join('');
}
u2.wantgoods.addEventListener('click', (e) => {
  const b = e.target.closest('[data-want]');
  if (!b) return;
  ui.want = b.dataset.want;
  ui.panel = null;
  want = null;
  refreshWant();
  renderHud();
});
// The key, for a good or for the mending of tools (`mends`)
function wantLegend(mends) {
  const key = $('wantedKey');
  if (key.dataset.mends === String(mends)) return;
  key.dataset.mends = String(mends);
  key.innerHTML =
    '<ul>' +
    WANT_LEVELS.slice(0, 3)
      .map((l, k) => ({ ...l, ...(mends ? WANT_WORN[k] : {}) }))
      .map((l) => `<li data-word="${l.word}"><i class="rock" style="background:${hex6(l.color)}"></i> ${l.say}</li>`)
      .join('') +
    `<li data-word="no ${mends ? 'smith' : 'maker'}"><i class="dash" style="border-color:#1f2a26"></i> ` +
    `${mends ? 'no smithy in reach' : 'no maker for it yet'}</li>` +
    `<li data-word="${mends ? 'smith' : 'maker'}"><i class="rock" style="background:${hex6(WANT_MAKER)}"></i> ` +
    `${mends ? 'a smith, and the tools that come to it' : 'a maker, and what is ordered of it'}</li></ul>` +
    (mends
      ? '<p>The number is the worn tools. The lines are the ways to the smithy each household goes to.</p>'
      : '<p>The lines are the ways from maker to buyer, wider where more goes. ' +
        'A plain mark: ordered, but the buyer would not buy it now.</p>');
}
wantLegend(false);
registerOverlay({
  id: 'wanted',
  name: 'Wanted',
  icon: 'grazing',
  group: 'people',
  set: setWant,
  refresh: refreshWant,
  reset: resetWant,
  layer: L.wanted,
  keyEl: $('wantedKey'),
});
