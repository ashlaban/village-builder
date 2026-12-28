// @sys page/ui2market: the gathering's mark on the map and the market round it: what its farms want and have to spare (VB-2224)
// ======== the market round a gathering (Kim, 22 Dec 2026) ========
// Every gathering keeps a mark over the green it is held on, its badge the days until it, also with the map far out; while it is on, the
// event mark stands there instead (page/ui2occ), and its panel holds the same lists. A tap opens ui.panel {kind: 'market', id (the host
// village's), good (the row unfolded)}: the tabs of its bar are what the farms want, what they have to spare, the farms and what they
// can pay (sim/market). While it is open the catchment is outlined on the map: the land round its farms, and the ways to the green.
const MARKET_SOON = 4; // days before a gathering when its mark turns dark
const MARKET_ROWS = 6, // the goods a list shows at a time, fewer where the screen has no room for them (marketShorter)
  MARKET_FEW = 3;
const marketMarkId = (host) => `mkt${host}`;
const marketDays = (W) => Math.max(0, Math.ceil((W.start - st.t) / Sim.DAY));
const marketsAll = () => VB['sim/gathering'].gatherings(st).map((g) => ({ ...g, ...Sim.marketWhen(st, g.host) }));
function marketPins() {
  if (overlayOn) return []; // an overlay has the map to itself
  return marketsAll()
    .filter((g) => st.t < g.start)
    .map((g) => {
      const days = marketDays(g),
        name = st.villages[g.host].name;
      return {
        id: marketMarkId(g.host),
        tile: st.villages[g.host].center,
        cls: `u2-round occ market${days <= MARKET_SOON ? ' work' : ''}`,
        html: roundIcon(occasionIcon('gathering'), fmtDays(days, 'icon')),
        why: `The gathering at ${name}, in ${plural(days, 'day')}: tap for its market.`,
      };
    });
}
// ---- its lists ----
// The rows of a list, a few at a time, and a row that shows the next in their place, after the last the first again
function marketRows(rows) {
  const fitted = ui.panel && ui.panel.rows, // as many as its room holds (marketShorter), and never one over
    n = fitted || MARKET_ROWS;
  if (rows.length <= (fitted ? n : n + 1)) return rows.join('');
  const pages = Math.ceil(rows.length / n),
    at = ((ui.panel && ui.panel.more) || 0) % pages,
    left = rows.length - (at + 1) * n;
  return (
    rows.slice(at * n, (at + 1) * n).join('') +
    `<li class="u2-mktrow more"><button type="button" data-hud="mktmore" data-first="${at * n}">${left > 0 ? `${left} more` : 'The first again'}</button></li>`
  );
}
// The market panel stands `over` pixels, as laid, taller than its room (page/ui2sell sellFit): its lists show fewer rows, the first of
// those now shown still among them. True when they do.
function marketShorter(over) {
  const P = ui.panel,
    rows = /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.u2-anch.market .u2-mktrow:not(.more)')),
    next = /** @type {HTMLElement | null} */ (document.querySelector('.u2-anch.market .u2-mktrow.more button'));
  if (over < 1 || !P || P.kind !== 'market' || rows.length <= MARKET_FEW) return false;
  P.rows = Math.max(MARKET_FEW, rows.length - Math.ceil(over / rows[0].offsetHeight));
  P.more = Math.floor((next ? +next.dataset.first : 0) / P.rows);
  ui.sell.fit = performance.now();
  redraw('marks');
  return true;
}
const MARKET_WHO = [
  ['you', 'you'],
  ['others', 'others'],
  ['none', 'no maker'],
  ['own', 'make own'],
];
const marketSum = (x) => MARKET_WHO.reduce((s, [k]) => s + x[k], 0);
const marketPrice = (p) => `<b>${sellN(p)}${goodIcon('grain')}</b>`;
// A good wanted: its bar by who makes it, the pieces, the price; unfolded, the buyers, village by village (a tap: the buyer)
function marketWantRow(x, big, villages) {
  const open = ui.panel && ui.panel.good === x.good,
    name = sellName(x.good),
    n = marketSum(x),
    parts = MARKET_WHO.filter(([k]) => x[k] > 0.01),
    say = parts.map(([k, w]) => `${sellN(x[k])} ${w}`).join(', ');
  return (
    `<li class="u2-mktrow"><button type="button" data-hud="mktgood" data-good="${esc(x.good)}" aria-expanded="${open}" ` +
    `aria-label="${esc(`${name}: ${say}`)}"><span class="u2-aico">${goodIcon(x.good)}</span><span>${esc(name)}</span>` +
    `<i class="u2-mktbar" style="width:${Math.round(Math.max(25, (100 * Math.sqrt(n)) / big))}%">${parts
      .map(([k]) => `<u class="${k}" style="flex:${x[k].toFixed(2)}"></u>`)
      .join('')}</i><b>${sellN(n)}</b>${marketPrice(x.price)}</button></li>` +
    (open
      ? villages
          .map((v) => [v, x.buyers.filter((b) => b.village === v)])
          .filter(([, B]) => B.length)
          .map(
            ([v, B]) =>
              `<li class="u2-mktwho"><span>${esc(st.villages[v].name)}</span><span>${B.map(
                (b) =>
                  `<button type="button" data-hud="faceof" data-pawn="${st.households[b.household].holder}" ` +
                  `aria-label="${esc(sellWho(b.household).given)}">${sellFace(b.household)}</button>`,
              ).join('')}</span></li>`,
          )
          .join('')
      : '')
  );
}
function marketFacts(host) {
  const { hh } = playedHouse();
  if (!hh) return [];
  const M = Sim.marketRound(st, hh, host),
    big = Math.max(...M.wants.map((x) => Math.sqrt(marketSum(x)))),
    ready = sellPlanned(hh) ? 0 : Sim.tradeView(st, hh).reduce((s, g) => s + g.ready, 0),
    one = M.wants.find((x) => ui.panel && ui.panel.good === x.good), // a good unfolded stands alone
    over = M.spares.filter((x) => x.n),
    goods = one
      ? marketWantRow(one, big, M.villages)
      : marketRows(M.wants.map((x) => marketWantRow(x, big, M.villages))),
    missing = M.spares.filter((x) => x.lack > 0 && !x.n),
    seg = (icon, name, body) =>
      `<div class="u2-atab"><section class="u2-aseg" data-seg="market">${sellHead(icon, name)}${body}</section></div>`;
  return [
    M.wants.length
      ? {
          k: 'want',
          icon: actIcon('purse'),
          n: String(M.wants.length),
          label: 'They want',
          list: seg(
            actIcon('purse'),
            'They want',
            `<ul class="u2-alist u2-mkt">${goods}</ul>` +
              `<p class="u2-mktkey">${MARKET_WHO.map(([k, w]) => `<span><u class="${k}"></u>${w}</span>`).join('')}</p>` +
              (ready
                ? `<div class="u2-sellacts">${sellAct('data-hud="selljob" data-k="sell"', actIcon('walk'), `Sell what is ready (${ready})`, ' go')}</div>`
                : ''),
          ),
        }
      : null,
    M.spares.length
      ? {
          k: 'spare',
          icon: goodIcon('cart'),
          n: String(over.length),
          label: 'To spare',
          list:
            seg(
              goodIcon('cart'),
              'To spare',
              `<ul class="u2-alist u2-mkt">${marketRows(
                over.map(
                  (x) =>
                    `<li class="u2-mktrow spare"><div><span class="u2-aico">${goodIcon(x.good)}</span><span>${esc(sellName(x.good))}</span>` +
                    `<em>${x.lack > 0 ? 'you lack' : ''}</em><b>${x.n}</b>${marketPrice(x.price)}</div></li>`,
                ),
              )}</ul>`,
            ) +
            (missing.length
              ? `<section class="u2-aseg" data-seg="lack">${sellHead(actIcon('no'), 'You lack, none to spare')}<div class="u2-mktlack">` +
                `${missing.map((x) => `<span title="${esc(sellName(x.good))}">${goodIcon(x.good)}${sellN(x.lack)}</span>`).join('')}</div></section>`
              : ''),
        }
      : null,
    {
      k: 'mfarms',
      icon: actIcon('home'),
      n: String(M.farms),
      label: plural(M.farms, 'farm'),
      why: `${plural(M.farms, 'other farm')} in ${plural(M.villages.length, 'village')}: ${M.villages.map((v) => st.villages[v].name).join(', ')}.`,
    },
    {
      k: 'mpay',
      icon: goodIcon('grain'),
      n: String(Math.round(M.pay)),
      label: 'What they can pay',
      why: `The farms could pay ${Math.round(M.pay)} rations of grain and still keep what they need.`,
    },
  ].filter(Boolean);
}
// When it is held, the walk there and the days until it, at a glance (Kim, 22 Dec 2026)
function marketWhenHTML(g) {
  const { hh } = playedHouse(),
    c = Sim.cal(g.start),
    first = (c.doy % 12) + 1,
    last = first + Math.round((g.end - g.start) / Sim.DAY) - 1,
    week = U2_WEEK[Math.floor((first - 1) / 4)],
    from = ((first - 1) % 4) + 1, // the day of the game week, 1 to 4
    walk = hh ? Sim.marketWalk(st, hh, g.host) : Infinity,
    way = !Number.isFinite(walk) ? '–' : walk < 1 ? '<1h' : fmtWork(Math.round(walk), 'short'),
    days = marketDays(g),
    fact = (icon, val, say) => `<span title="${esc(say)}" aria-label="${esc(say)}">${icon}${val}</span>`,
    held = `${from}–${from + last - first}`;
  return (
    '<div class="u2-sellcost u2-mktwhen">' +
    fact(
      seasonIcon(c.season),
      `${week}, days ${held}`,
      `Held in ${Sim.SEASONS[c.season]}, week ${week}, days ${held}`,
    ) +
    fact(actIcon('walk'), way, `${way} of walking there, one way`) +
    fact(actIcon('clock'), `in ${fmtDays(days, 'short')}`, `${plural(days, 'day')} until it is held`) +
    '</div>'
  );
}
// The mark's panel, or null once the gathering is on (its event mark has it then) or is held no more
function anchorMarket(host) {
  const g = marketsAll().find((x) => x.host === host);
  if (!g || st.t >= g.start || overlayOn) return null;
  return {
    title: `Gathering at ${st.villages[host].name}`,
    extra: marketWhenHTML(g),
    facts: marketFacts(host),
  };
}
Object.assign(UI_CLICKS, {
  mktmore: () => {
    if (!ui.panel) return;
    ui.panel.more = (ui.panel.more || 0) + 1;
    ui.sell.fit = performance.now();
  },
  mktgood: (d) => {
    if (!ui.panel) return;
    ui.panel.good = ui.panel.good === d.good ? null : d.good;
    ui.sell.fit = performance.now();
  },
});
// ---- the catchment on the map while the panel is open ----
const MARKET_LAND = 5, // steps round a farm's house that the outline takes in
  marketG = new PIXI.Graphics();
let marketDrawn = '';
// The land round the farms of a district, never the water: a set of tiles
function marketLand(villages) {
  const S = new Set();
  for (const v of villages)
    for (const id of st.villages[v].farmsteads)
      if (st.farmsteads[id].household !== null)
        for (const t of VB['sim/hex'].bfs(w, st.farmsteads[id].house, MARKET_LAND, () => true).dist.keys())
          if (!w.water[t]) S.add(t);
  return S;
}
function renderMarket() {
  const P = ui.panel,
    on = P && P.kind === 'market' ? P.id : P && P.kind === 'occ' && ui.ainfo === 'want' ? marketHostOf(P.id) : null,
    key = on === null ? '' : `${on}|${Math.round(4 * Math.log2(cam.z))}`; // the lines keep their width on the screen, by steps
  if (key === marketDrawn) return;
  marketDrawn = key;
  if (!marketG.parent) L.land.parent.addChildAt(marketG, L.land.parent.getChildIndex(L.land));
  marketG.clear();
  if (on === null) return;
  const villages = VB['sim/gathering'].district(st, on),
    land = marketLand(villages),
    edges = [],
    ways = [];
  for (const t of land) {
    const p = hexPoly(t);
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6,
        [ax, ay, bx, by] = [p[2 * i], p[2 * i + 1], p[2 * j], p[2 * j + 1]];
      if (!land.has(loc(ax + bx - w.hx[t], ay + by - w.hy[t], [0, 0]))) edges.push([ax, ay, bx, by]);
    }
  }
  for (const v of villages) {
    const way = v === on ? null : VB['sim/routes'].findRoute(w, st.villages[v].center, st.villages[on].center);
    if (way) ways.push(way);
  }
  for (const [color, wide] of [
    [0xf7f0df, 7],
    [0x8a3a1d, 3.5],
  ]) {
    for (const [ax, ay, bx, by] of edges) marketG.moveTo(ax, ay).lineTo(bx, by);
    for (const way of ways) {
      marketG.moveTo(w.hx[way[0]], w.hy[way[0]]);
      for (const t of way.slice(1)) marketG.lineTo(w.hx[t], w.hy[t]);
    }
    marketG.stroke({ color, width: wide / cam.z, cap: 'round', join: 'round' });
  }
}
// The host of the gathering an event mark stands for (st.occasions' id), or null for an ale evening
function marketHostOf(id) {
  const o = occOn().find((x) => x.id === id);
  return o && o.kind === 'gathering' ? o.village : null;
}
