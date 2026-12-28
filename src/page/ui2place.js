// @sys page/ui2place: a tile's place panel and its ring of acts (Kim)
// ======== a tile's place panel and its ring of acts (Kim) ========
// A tap on a tile: an info panel attached to the top of the hex, growing upward, in the household panel's style (its name, then its
// state as chips at the bottom; a chip's words unfold above them), and the acts that can be done there as small icons with a label on
// the outline of an invisible larger hexagon around the tile. The panel covers the hexagon's two upper corners, so the acts take the
// other four: the tile's main act on the right, Walk always on the left, the rest on the lower corners; when there are more, the lower
// left corner is a group whose acts unfold on the outline of a hexagon twice as large, near it, as the submodes unfold beside a mode.
// The acts are plain data (Act, page/ui2kit), drawn only here: the ring is the one place a tile's acts show.
/** @type {(a: Act) => string} the act's attributes on its button */
const actAttrs = (a) =>
  Object.entries(a.data)
    .map(([k, v]) => `data-${k}="${esc(String(v))}"`)
    .concat(a.say ? [`aria-label="${esc(a.say)}"`, `title="${esc(a.say)}"`] : [])
    .concat(Object.entries(a.aria || {}).map(([k, v]) => `aria-${k}="${esc(v)}"`))
    .join(' ');
// The same act twice (the fire's mend and the house's own cutting): the first kept.
const actsOnce = (acts) => {
  const seen = new Set();
  return acts.filter((a) => {
    const k = JSON.stringify(a.data);
    return !seen.has(k) && seen.add(k);
  });
};
const ringAt = (deg, r) => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)];
// An act's key while it is unfolded (ui.ract): what it does, without its amount.
const actKey = (a) =>
  `${a.data.hud || a.data.tab}:${a.data.chain ?? a.data.target ?? a.data.what ?? a.data.tile ?? ''}`;
const ringAtCSS = ([dx, dy]) => `left:calc(var(--R) * ${dx.toFixed(3)});top:calc(var(--R) * ${dy.toFixed(3)})`;
// An act on the ring; one with a recipe unfolds on its first tap (data-unfold), and its unfold and slider are drawn with it.
// `fix`: the level of an alert this act (or this group) mends, marked on it (page/ui2alerts fixBadge), or -1.
// On a tile's ring in play (`two`), every act but a group's takes two taps (Kim, 15 Dec): the first shows its label (and its recipe,
// if it has one), the second does it (a `dim` one, which cannot be done yet, says why on its one tap);
// elsewhere (the landing's ring) only an act with a recipe does.
function ringItem(a, at, cls = '', fix = -1, two = false) {
  const key = a.recipe || (two && a.data.hud !== 'ringgrp' && !a.dim) ? actKey(a) : '',
    open = !!key && ui.ract === key;
  return (
    `<button type="button" class="u2-ract${a.go ? ' go' : ''}${a.dim ? ' dim' : ''}${open ? ' open' : ''}${cls}" ${actAttrs(a)}` +
    `${key ? ` data-unfold="${esc(key)}" aria-expanded="${open}"` : ''} style="${ringAtCSS(at)}">` +
    `<i>${a.icon}${a.plan ? '<s>+</s>' : ''}${a.days ? `<em>${esc(a.days)}</em>` : ''}${fixBadge(fix)}</i>` +
    `<span>${esc(a.label)}</span></button>` +
    (open && a.recipe ? ringUnfold(a, at) : '')
  );
}
// Where what is carried goes: a target on the outline of a hexagon round the unfolded act, at its lower left, as the acts lie round a
// tile (Kim): a target over a cart, and the target's name. Its tap unfolds the shortcuts on the outline of a hexagon round it:
// the village, home and a tile. Home only for now: the sim carries every load home; the others show, but cannot be chosen.
const CARRY_TO = [
  ['village', () => actIcon('village'), 'Village'],
  ['home', () => actIcon('home'), 'Home'],
  ['tile', () => goodIcon('tile'), 'A tile'],
];
const CARRY_AT = 120, // degrees from the act, y downwards: lower left
  CARRY_R = 0.8; // the hexagon's radius, in ring radii
function carryTo([x, y]) {
  const open = !!ui.carryOpen,
    to = CARRY_TO.find(([k]) => k === (ui.carryTo || 'home')),
    [dx, dy] = ringAt(CARRY_AT, CARRY_R),
    at = [x + dx, y + dy];
  let h =
    `<button type="button" class="u2-ract u2-rtarget${open ? ' open' : ''}" data-hud="carryto" aria-expanded="${open}" ` +
    `aria-label="Transport to: ${esc(to[2].toLowerCase())}" title="Transport to" style="${ringAtCSS(at)}">` +
    `<i>${goodIcon('cart')}${actIcon('target')}</i><span>${esc(to[2])}</span></button>`;
  // the shortcuts on the outline of a hexagon round the target: its upper left, left and lower left corners, clear of the act and of
  // Fell's slider on its right
  if (open)
    CARRY_TO.forEach(([k, icon, say], n) => {
      const [ex, ey] = ringAt([240, 180, 120][n], CARRY_R);
      h +=
        `<button type="button" class="u2-ract u2-rpick${k === to[0] ? ' go' : ''}" data-hud="carrypick" data-to="${k}" ` +
        `aria-label="${esc(say)}" title="${esc(say)}" aria-pressed="${k === to[0]}"${k === 'home' ? '' : ' disabled'} ` +
        `style="${ringAtCSS([at[0] + ex, at[1] + ey])}"><i>${icon()}</i><span>${esc(say)}</span></button>`;
    });
  return h;
}
// What an unfolded act takes and gives, in a thin panel above it whose pointer points at it: the walk to its site, what it takes,
// what it gives and the carrying of it to its target, the parts it has in that order, each step's hours above the arrow into the
// next, and the sum of them at the end; its slider beside it, if it has one.
// The pieces of a flow of steps, shared by the ring's unfold and the plan strip's list of a task's steps (page/ui2lpop; Kim, 3 Dec: "the
// same visual component"): a part (an icon, its count in a badge), the arrow into the next with the hours of the leg above it, the sum.
const flowPart = (p) =>
  `<span class="u2-rpart">${p.icon}${p.n === undefined || p.n === '' ? '' : `<b>${esc(String(p.n))}</b>`}</span>`;
const flowArrow = (h) => `<span class="u2-rarrow">${h ? `<b>${fmtWork(h, 'short')}</b>` : ''}${actIcon('next')}</span>`;
const flowSum = (h) => `<span class="u2-rsum"><i>Σ</i><b>${fmtWork(h, 'short')}</b></span>`;
function ringUnfold(a, at) {
  const R = a.recipe,
    part = flowPart,
    arrow = flowArrow,
    side = (ps) => `<span class="u2-rside">${ps.map(part).join('')}</span>`,
    nodes = []; // [its icons, the hours of the leg that leaves it]
  if (R.walk !== undefined) nodes.push([side([{ icon: actIcon('walk') }]), R.walk]);
  if (R.needs.length) nodes.push([side(R.needs), R.hours]);
  else if (nodes.length) nodes[0][1] += R.hours || 0; // nothing taken: the walk's arrow leads on into the work
  let h = nodes.length ? '' : arrow(R.hours); // nothing before it: the work's arrow leads into what it gives
  nodes.push([side(R.gives), R.carry]);
  if (R.carry !== undefined) {
    const way = HAUL.find(([by]) => by === (R.haul ? R.haul.by : 'back'));
    nodes.push([
      `<span class="u2-rside"><span class="u2-rpart u2-rway" title="${esc(way[1])}">${way[2]()}</span></span>`,
      0,
    ]);
  }
  nodes.forEach(([icons, hours], k) => (h += icons + (k < nodes.length - 1 ? arrow(hours) : '')));
  const total = (R.walk || 0) + (R.hours || 0) + (R.carry || 0);
  if (total && (R.walk !== undefined || R.carry !== undefined)) h += flowSum(total);
  // a tap on the strip unfolds its reckoning above it, by each way of carrying
  const calc = R.haul && ui.rcalc ? haulCalc(R) : '';
  return (
    `<div class="u2-runf${R.haul ? ' calc' : ''}" style="${ringAtCSS(at)}"${R.haul ? ' data-hud="rcalc"' : ''}>${calc}${h}</div>` +
    (R.carry !== undefined ? carryTo(at) : '') +
    (a.slider ? fellSVG(a, at) : '')
  );
}
// ---- what an act takes and gives, and the walking and carrying around it (RECIPE_* in page/ui2land) ----
// The recipe of a job kind or a plan's chain as a ring act's unfold shows it (page/ui2kit Recipe): where it is done and what it takes,
// what it gives, with the amounts known (`n`: {good: amount}) and its hours of work; null for a kind without a recipe.
function actRecipe(kind, n = {}, hours = undefined, legs = {}) {
  const r = RECIPE_CHAIN[kind] || (Sim.KINDS[kind] ? Sim.KINDS[kind] : null);
  if (!r) return null;
  const part = (x) => ({ icon: thingIcon(x), n: n[x] === undefined ? '' : n[x] });
  return {
    needs: [
      ...(r.at || [])
        .map((x) => RECIPE_PLACE[x])
        .filter(Boolean)
        .map(([g]) => ({ icon: iconOf(g) })),
      ...(r.needs || []).map(part),
    ],
    gives: (r.gives || []).map(part),
    hours,
    ...legs,
  };
}
// The walking hours from tile `from` to tile `to` by the route a pawn would take (sim/routes), read once an hour.
const walkMemo = { hour: -1, at: new Map() };
function walkHours(from, to) {
  if (from === to || from < 0 || to < 0) return 0;
  const hour = Math.floor(st.t),
    k = from * w.N + to;
  if (walkMemo.hour !== hour) walkMemo.at.clear();
  walkMemo.hour = hour;
  if (!walkMemo.at.has(k)) {
    const R = VB['sim/routes'],
      p = R.findRoute(w, from, to);
    walkMemo.at.set(k, p ? R.routeCost(w, p) / VB['sim/rules'].SPEED : undefined);
  }
  return walkMemo.at.get(k);
}
// The legs of work at tile i done from the farmstead (page/ui2kit Recipe): the walk there, and carrying `trips` loads home, walking
// back for the next between them; none at the farmstead itself.
function tripLegs(i, trips = 0) {
  const { f, hh } = playedHouse();
  if (!f || i === f.house) return {};
  const out = walkHours(f.house, i),
    back = walkHours(i, f.house);
  if (out === undefined) return {};
  if (!trips || back === undefined) return { walk: out };
  const haul = { loads: trips, out, back, by: haulBy(hh) };
  const L = haulLegs(haul, haul.by);
  return { walk: L.walk, carry: L.carry, haul };
}
// ---- carrying, three ways: by hand (on the back), by cart (a hand cart) and by ox cart ----
// A way's loads a trip (a back load each: sim/rules TRAVEL.load, TRAVEL.hand and TRAVEL.cart) and its pace, of an unladen pawn's: laden,
// and with the cart empty (a pawn with a cart walks at the cart's pace, laden or not: sim/carts pace).
const HAUL = [
  ['back', 'By hand', () => actIcon('walk') + actIcon('sack')],
  ['hand', 'By cart', () => goodIcon('cart')],
  ['ox', 'By ox cart', () => goodIcon('cart') + goodIcon('beast')],
];
const haulCap = (by) => (by === 'back' ? 1 : Sim.TRAVEL[by === 'hand' ? 'hand' : 'cart'] / Sim.TRAVEL.load);
const haulHas = (hh, by) => by === 'back' || !!(hh && hh.carts && hh.carts.some((c) => c.kind === by));
// The way the household's loads go: its ox cart, else its hand cart, else the back.
const haulBy = (hh) => (haulHas(hh, 'ox') ? 'ox' : haulHas(hh, 'hand') ? 'hand' : 'back');
// The walk out and the carrying of H ({loads, out, back: the walking hours each way, unladen}) by way `by`: the trips it takes, each
// laden home at the way's pace, and back out between them empty.
function haulLegs(H, by) {
  const trips = Math.ceil(H.loads / haulCap(by) - 1e-9),
    laden = Sim.TRAVEL.pace[by],
    empty = by === 'back' ? 1 : laden;
  return { walk: H.out / empty, carry: (trips * H.back) / laden + ((trips - 1) * H.out) / empty, trips };
}
// The reckoning of an unfolded act, behind a tap on its strip: each step's hours by each way of carrying (a column each; the way the
// household's loads go marked, the ways it has no cart for dimmed), the trips, and the sum.
function haulCalc(R) {
  const H = R.haul,
    { hh } = playedHouse(),
    cols = HAUL.map(([by]) => ({ by, ...haulLegs(H, by) })),
    t = (h) => fmtWork(h, 'short'),
    cls = (k) => `${cols[k].by === H.by ? 'on' : ''}${haulHas(hh, cols[k].by) ? '' : ' none'}`,
    row = (icon, cells) =>
      `<tr><th>${icon}</th>${cells.map((c, k) => `<td class="${cls(k)}">${c}</td>`).join('')}</tr>`;
  return (
    '<div class="u2-rcalc"><table>' +
    row(
      '',
      HAUL.map(([, , icon]) => icon()),
    ) +
    row(
      actIcon('walk'),
      cols.map((c) => t(c.walk)),
    ) +
    row(
      actIcon('build'),
      cols.map(() => t(R.hours || 0)),
    ) +
    row(
      goodIcon('cart'),
      cols.map((c) => `${t(c.carry)}<small>×${c.trips}</small>`),
    ) +
    row(
      '<i class="u2-sigma">Σ</i>',
      cols.map((c) => `<b>${t(c.walk + (R.hours || 0) + c.carry)}</b>`),
    ) +
    '</table></div>'
  );
}
// Whether a kind gives something that is carried home from where it is done: not one of what stays there (land laid out, a building).
const STAYS = new Set(
  'field,meadow,house,barn,byre,storehouse,booth,fence,green,well,trail,tar pit,facility,memorial,bloomery,copper furnace'.split(
    ',',
  ),
);
const givesLoad = (kind) => {
  const r = RECIPE_CHAIN[kind] || Sim.KINDS[kind];
  return !!r && (r.gives || []).some((x) => !STAYS.has(x));
};
// The hours of work of goal `name` (a chain of the plan) at tile i as the sim reckons its steps, or undefined where it cannot say.
function chainHours(name, i) {
  const { hh } = playedHouse(),
    G = hh ? VB['sim/kinds'].goalSteps(st, hh.id, name, i) : null;
  return G && G.steps.length ? G.steps.reduce((t, s) => t + s.hours * (s.n || 1), 0) : undefined;
}
// The ring keeps its order while its tile stays open (the playtest of 30 Nov: a press moved the next act under the finger, and the
// next tap hit the wrong one): the acts seen before keep their places, a new one comes after them, a gone one leaves its place to the
// next. Page state (ui.ringOrder), dropped when another tile opens.
/** @param {Act[]} rest @param {number} tile */
function ringSteady(rest, tile) {
  const o = ui.ringOrder && ui.ringOrder.tile === tile ? ui.ringOrder.keys : [],
    rank = (a) => {
      const k = o.indexOf(actKey(a));
      return k < 0 ? Infinity : k;
    },
    out = rest
      .map((a, i) => /** @type {[Act, number]} */ ([a, i]))
      .sort(([a, i], [b, j]) => rank(a) - rank(b) || i - j)
      .map(([a]) => a);
  ui.ringOrder = { tile, keys: [...o, ...out.map(actKey).filter((k) => !o.includes(k))] };
  return out;
}
// The ring's groups (Kim, 2 Dec: group the acts on the ring into sensible groups): by what an act works on, each an icon and a label;
// an act's group is its `group` (a job's: its kind's type, GROUP_OF_TYPE), else 'more'.
const RING_GROUPS = {
  land: [() => goodIcon('field'), 'Land'],
  wood: [() => goodIcon('timber'), 'Wood'],
  home: [() => goodIcon('meals'), 'Home'],
  beasts: [() => goodIcon('beast'), 'Animals'],
  wild: [() => goodIcon('fish'), 'Wild'],
  work: [() => actIcon('build'), 'Upkeep'],
  look: [() => actIcon('me'), 'See'],
  gift: [() => actIcon('gift'), 'Give'],
  more: [() => actIcon('queue'), 'More'],
};
const GROUP_OF_TYPE = {
  tilling: 'land',
  tending: 'land',
  harvest: 'land',
  wood: 'wood',
  household: 'home',
  husbandry: 'beasts',
  herding: 'beasts',
  foraging: 'wild',
  upkeep: 'work',
  crafts: 'work',
  duty: 'work',
  workday: 'work',
};
// An act's group: its own, else More.
const ringGroup = (a) => a.group || 'more';
// The ring's slots below the panel, a hexagon's corners as before: the main act on the right, then the lower right and lower left
// corners, and the left one, Walk's where the tile has Walk; past them, the last groups fold into More.
const RING_ARC = [60, 120, 180];
/** @param {Act[]} acts @param {number} [tile] the tile in play; none for the landing's ring (page/ui2site) */
function ringHTML(acts, tile) {
  const two = tile !== undefined;
  acts = actsOnce(acts);
  const walk = acts.filter((a) => a.walk),
    steady = ringSteady(
      acts.filter((a) => !a.walk).sort((a, b) => +!!b.go - +!!a.go), // go may be absent: undefined - true is NaN, no order
      tile,
    ),
    // the main act on the right: the tile's own (`go`, drawn as such), else the first, unless it is one of a group: with no main act a
    // group stays whole, its first act not alone on the ring a level above the others (Kim, 28 Dec 2026)
    lone = (a) => a.go || a.keep || !a.group || steady.filter((x) => x.group === a.group).length < 2,
    main = steady.length && lone(steady[0]) ? steady[0] : null,
    rest = main ? steady.slice(1) : steady,
    arc = main ? RING_ARC : [0, ...RING_ARC];
  // an act that is `keep` stands on the ring itself, never folded into a group (Kim, 2 Dec: Cut firewood always in sight); the others
  // by their group, in the order first seen; a group of one is its act
  const groups = new Map();
  for (const a of rest.filter((x) => !x.keep)) {
    const g = ringGroup(a);
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(a);
  }
  const alerts = alertsPlayed(),
    fixOf = (a) => fixLevel(alerts, a, tile);
  // Home the first group (Kim, 2 Dec), then one that holds an alert's fix, so that it is not folded away, the others as first seen
  const first = ([g, list]) => (g === 'home' ? 2 : list.some((x) => fixOf(x) >= 0) ? 1 : 0);
  let items = [
    ...rest.filter((x) => x.keep),
    ...[...groups]
      .sort((a, b) => first(b) - first(a))
      .map(([g, list]) => (list.length === 1 ? list[0] : { group: g, acts: list })),
  ];
  const max = arc.length - walk.length; // Walk has the left corner
  if (items.length > max) {
    const folded = items.slice(max - 1).flatMap((x) => (x.acts ? x.acts : [x]));
    items = [...items.slice(0, max - 1), { group: 'more', acts: folded }];
  }
  const slots = [];
  if (main) slots.push([0, main]);
  items.forEach((x, k) => slots.push([arc[k], x]));
  if (walk[0]) slots.push([180, walk[0]]);
  let h = '';
  for (const [deg, a] of slots) {
    if (!a.acts) {
      h += ringItem(a, ringAt(deg, 1), '', fixOf(a), two);
      continue;
    }
    const open = ui.ring === a.group,
      [icon, label] = RING_GROUPS[a.group] || RING_GROUPS.more;
    h += ringItem(
      act({ hud: 'ringgrp', slot: a.group }, icon(), label, {
        say: `${label}: ${a.acts.length} acts`,
        aria: { expanded: String(open) },
      }),
      ringAt(deg, 1),
      ` grp${open ? ' on' : ''}`,
      Math.max(...a.acts.map(fixOf)), // the group marked as the worst act in it
    );
    if (!open) continue;
    // the group's acts on the outline of a hexagon twice as large: its corners (2) and the middles of its sides (2 cos 30°), the
    // nearest to the group's corner first, never up under the panel; when they are more than it holds, the rest on a hexagon three
    // times as large beyond it, so that no act is ever left out (the playtest of 2 Dec: Cut firewood fell off the end)
    const near = Math.round(deg / 30) * 30,
      spots = [2, 3].flatMap((r) =>
        [0, 30, -30, 60, -60, 90, -90, 120]
          .map((d) => near + d)
          .map((d) => ringAt(d, ((d % 60) + 60) % 60 === 0 ? r : r * Math.cos(Math.PI / 6)))
          .filter(([, y]) => y > -0.3),
      );
    a.acts.forEach((g, k) => spots[k] && (h += ringItem(g, spots[k], ' sub', fixOf(g), two)));
  }
  return h;
}
/**
 * What a tapped tile shows: its name, the panel's own body above its words, its facts (chips and sentences), and its acts.
 * @typedef {{name: string, aside?: string, body: string, facts: object[], acts: Act[]}} PlaceView
 */
const POP_MS = 400; // how long after a tap what it opened is drawn as animating in
// The panel and the ring as two marks: the panel anchored above the hex (page/ui2 u2Place), the ring at the tile's centre.
/** @param {PlaceView} P @param {number} i */
function placeMarks(P, i) {
  /** @type {any[]} the debug menu's engine data a chip of its own (Kim, 15 Dec) */
  const facts = ui.engine ? [...P.facts, engineFact(i)] : P.facts;
  // no line after an act (Kim: remove the green text); a refusal still says why
  const listed = facts.find((x) => x && x.list && factOpen(x, 'cinfo')), // a chip whose tap opens a list (the household's people), or the tab open
    html = panelHTML({
      title: P.name,
      aside: P.aside || '',
      body: P.body,
      facts,
      words: listed ? listed.list : undefined,
      msg: ui.msg && ui.msg.bad && !ui.tab ? `<p class="u2-msg">${esc(ui.msg.text)}</p>` : '',
    });
  // what has just opened animates in (Kim, 15 Dec): the panel and the acts as the tile opens, a group's acts, an act's unfold; the
  // class is dropped at the next drawing after it, so that a rewrite later does not play it again
  const pop = ui.pop && performance.now() - ui.pop.t < POP_MS ? ui.pop.k : '';
  return [
    {
      id: `place-${i}`,
      tile: i,
      cls: `u2-anch place${pop === 'tile' ? ' pop' : ''}`,
      anchor: { over: null, down: false },
      html,
    },
    { id: `ring-${i}`, tile: i, cls: `u2-ring tap2${pop ? ` pop-${pop}` : ''}`, html: ringHTML(P.acts, i) },
  ];
}
// ---- the engine's data of a tile (Kim, 15 Dec: a tile debug button in the debug menu, its data in an unfold) ----
// With the debug menu's "Engine data on tiles" ticked (ui.engine), a tile's panel has a bug in its bar whose tap unfolds what the engine
// keeps of the tile, raw: its index, column, row and region, every per-tile array of the world (w) and of the state (st) at it, and the
// records that stand on it (a farmstead, a field, a meadow, a village's green), as their fields. Read only, page state only.
const ENGINE_SKIP = new Set(['hx', 'hy']); // drawn positions: the column and row say where it is
function engineVal(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(+v.toPrecision(4));
  if (v === null || v === undefined || typeof v !== 'object') return String(v);
  const j = JSON.stringify(v, (k, x) => (typeof x === 'number' && !Number.isInteger(x) ? +x.toPrecision(4) : x));
  return j && j.length > 160 ? `${j.slice(0, 157)}…` : String(j);
}
function engineRows(src, i) {
  return Object.keys(src)
    .filter((k) => !ENGINE_SKIP.has(k))
    .filter((k) => {
      const a = src[k];
      return a && (Array.isArray(a) || ArrayBuffer.isView(a)) && a.length === w.N;
    })
    .sort()
    .map((k) => [k, engineVal(src[k][i])]);
}
function engineFact(i) {
  const rows = [
      ['tile', String(i)],
      ['col, row', `${Grid.colOf(w, i)}, ${Grid.rowOf(w, i)}`],
      ['region', String(w.region[i])],
    ],
    recs = [];
  for (const f of st.farmsteads) {
    if (f.house === i) recs.push([`farmstead ${f.id}`, f]);
    (f.fields || []).forEach((x, k) => x.tile === i && recs.push([`farmstead ${f.id} field ${k}`, x]));
    (f.meadows || []).forEach((x, k) => x.tile === i && recs.push([`farmstead ${f.id} meadow ${k}`, x]));
  }
  for (const v of st.villages) if (v.center === i) recs.push([`village ${v.id}`, { name: v.name, green: v.green }]);
  const sec = (name, list) =>
    list.length
      ? `<h4>${esc(name)}</h4>` + list.map(([k, v]) => `<li><span>${esc(k)}</span><code>${esc(v)}</code></li>`).join('')
      : '';
  const recRows = recs.flatMap(([name, r]) =>
    Object.keys(r)
      .filter((k) => typeof r[k] !== 'function')
      .map((k) => [`${name}.${k}`, engineVal(r[k])]),
  );
  return {
    k: 'engine',
    icon: ICON.bug,
    n: '',
    label: 'Engine data',
    list:
      '<ul class="u2-pinfo u2-aeng">' +
      sec('Tile', rows) +
      sec('World (w)', engineRows(w, i)) +
      sec('State (st)', engineRows(st, i)) +
      sec('On it', recRows) +
      '</ul>',
  };
}
// ---- a field's own group (Kim): what is sown, how its work stands, when it is ripe, and what it is expected to give ----
// Its rows as the ground's below it; the expected yield a chip whose reckoning unfolds from it (as a store's, page/ui2anchor).
const FIELD_STAGE = {
  stubble: ['hoe', 'To hoe'],
  sown: ['sow', 'Sown'],
  growing: ['seed', 'Growing'],
  ripe: ['sickle', 'Ripe'],
  stooks: ['sheaves', 'In stooks'],
  fallow: ['weed', 'Overgrown'],
  scrub: ['weed', 'Overgrown'],
};
const placeRow = (icon, name, val, say = '') =>
  `<li${say ? ` title="${esc(say)}"` : ''}><span class="u2-aico">${icon}</span><span>${name}</span>` +
  `<span class="u2-anum">${val}</span></li>`;
// One section: its heading (an icon and a word) over its rows, or nothing when it has none.
const placeSeg = (k, icon, name, rows, cls = '') =>
  rows
    ? `<section class="u2-aseg" data-seg="${k}"><h3>${icon}<span>${name}</span></h3>` +
      `<ul class="u2-alist u2-aplace${cls}">${rows}</ul></section>`
    : '';
// Where field fd stands in its farm's rotation (Kim, 15 Dec): the courses in order as icons, this year's boxed (a crop picked out of
// turn stands in its place, dashed); then the crop sown next on it and when. Nothing for a field of one course (barley every year)
// but the next sowing. From sim/rotations fieldView, read when drawn.
function rotationRows(fd) {
  const FV = Sim.fieldView ? Sim.fieldView(st, fd.tile) : null;
  if (!FV) return '';
  const ic = (k) => (VB['sim/crops'].CROPS[k].fallow ? goodIcon('fallow') : u2CropIcon(k)),
    strip = FV.courses
      .map((k, j) => {
        const now = j === FV.step,
          cls = now ? (FV.turn ? 'now turn' : 'now') : '';
        return `<span class="u2-acourse ${cls}" title="${cap(VB['sim/crops'].CROPS[k].fallow ? 'rest' : k)}">${ic(now && FV.turn ? FV.crop : k)}</span>`;
      })
      .join(''),
    rot =
      FV.courses.length > 1
        ? placeRow(actIcon('round'), cap(FV.label), `<span class="u2-acourses">${strip}</span>`)
        : '',
    next = FV.next
      ? placeRow(actIcon('sow'), 'Next', `${ic(FV.next.crop)} ${esc(FV.next.when.replace(/^in /, ''))}`)
      : '';
  return rot + next;
}
// The crop's row, the one place where a field's crop is set (Kim, 28 Dec 2026): where the played head may set it (page/ui2land
// cropChoices) its name is a button, whose tap unfolds the crops under it, the one set now marked; one tap sets another.
function cropRow(fd, icon, name) {
  const X = cropChoices(fd.tile),
    // the crop it has is doubtful (no seed, too cold, too late): marked on the row itself, the words with the choices
    val =
      (fd.turn ? 'Out of turn' : '') +
      (X && X.crops.some((c) => c.now && c.doubt) ? '<i class="u2-fixbang">!</i>' : '');
  if (!X) return placeRow(icon, name, val);
  const open = ui.cinfo === 'crop',
    row =
      `<li class="u2-acrop"><button type="button" data-hud="pinfo" data-slot="cinfo" data-k="crop" aria-expanded="${open}" ` +
      `aria-label="${esc(name)}: change the crop"><span class="u2-aico">${icon}</span><span>${esc(name)}</span>` +
      `<span class="u2-anum">${val}</span><i class="u2-achev">${actIcon('next')}</i></button></li>`;
  if (!open) return row;
  const btns = X.crops
    .map(
      (c) =>
        `<button type="button" class="u2-chip" data-hud="${c.now ? 'pinfo' : 'sowturn'}" ` +
        (c.now
          ? 'data-slot="cinfo" data-k="crop"' // the crop it has: folds the choices again
          : `data-tile="${fd.tile}" data-what="${c.crop}" data-plant="${c.plant ? '1' : ''}"`) +
        ` aria-pressed="${c.now}">${c.icon}<span>${esc(c.name)}</span>${c.doubt ? '<i class="u2-fixbang">!</i>' : ''}</button>`,
    )
    .join('');
  return (
    row +
    '<li class="u2-acrops">' +
    (btns && `<div class="u2-crops">${btns}</div>`) +
    X.notes.map((n) => `<p>${esc(n)}</p>`).join('') +
    (X.idea
      ? `<button type="button" class="u2-chip" data-hud="idea" title="Suggested">${actIcon('offer')}<span>${esc(X.idea)}</span></button>`
      : '') +
    '</li>'
  );
}
function placeField(fd) {
  const C = VB['sim/crops'].CROPS[fd.crop],
    crop = C && !C.fallow,
    [icon, word] = FIELD_STAGE[fd.stage] || ['hoe', cap(fd.stage)];
  let rows =
    cropRow(fd, crop ? u2CropIcon(fd.crop) : goodIcon('fallow'), crop ? cap(fd.crop) : 'Fallow') +
    placeRow(actIcon(icon), 'Work', word) +
    rotationRows(fd);
  if (crop && (fd.stage === 'sown' || fd.stage === 'growing')) {
    const day = Math.floor(st.t / Sim.DAY),
      n = Math.max(0, VB['sim/weather'].ripeExpected(st.w, fd) - day); // by its tile's degree-days (sim/weather)
    rows += placeRow(actIcon('wait'), 'Ripe in', fmtDays(n, 'icon'));
  }
  if (crop && !['fallow', 'scrub', 'stooks'].includes(fd.stage)) {
    const R = fieldReckoning(fd),
      open = ui.cinfo === 'yield';
    rows +=
      `<li><span class="u2-aico">${u2CropIcon(fd.crop)}</span>` +
      `<span>${fd.stage === 'ripe' ? 'Standing' : 'Expected'}</span><span class="u2-adaywrap">` +
      `<button type="button" class="u2-aday" data-hud="pinfo" data-slot="cinfo" data-k="yield" aria-pressed="${open}" ` +
      `aria-label="Expected yield: about ${R.total} rations" title="How it is reckoned"><b>${R.total}</b>${goodIcon('meals')}</button>` +
      (open ? R.html : '') +
      '</span></li>';
  }
  return placeSeg('field', goodIcon('field'), 'Field', rows, ' u2-afield');
}
// The factors of a field's yield as its panel names them: each its icon and its word (sim/fields yieldParts).
const YIELD_PARTS = {
  fertility: [() => ICON.fertility, 'Fertility'],
  wetness: [() => goodIcon('water'), 'Wetness'],
  warmth: [() => ICON.temp, 'Warmth'],
  soil: [() => goodIcon('stone'), 'Soil'],
  again: [() => actIcon('round'), 'Same crop again'],
  tilth: [() => actIcon('hoe'), 'Tilth'],
  weather: [() => goodIcon('storm'), 'Weather so far'],
  trampled: [() => goodIcon('beast'), 'Trampled'],
  browsed: [() => goodIcon('beast'), 'Browsed'],
  part: [() => actIcon('sow'), 'Part sown'],
};
// What field fd is expected to give, in rations: the crop as the sim has it standing (sim/fields standing, as the Yield overlay and the
// reaping read it), laid out as its crop's yield, each factor that is not one, and the product. {total, lines, html}.
function fieldReckoning(fd) {
  const F = VB['sim/fields'],
    total = Math.round(F.standing(st, fd)),
    u = goodIcon('meals'),
    lines = [
      [u2CropIcon(fd.crop), cap(fd.crop), `${VB['sim/crops'].CROPS[fd.crop].yield}${u}`],
      ...F.yieldParts(st, fd)
        .filter(([, x]) => Math.abs(x - 1) > 0.005)
        .map(([k, x]) => {
          const [icon, label] = YIELD_PARTS[k];
          return [icon(), label, `×${x.toFixed(2)}`];
        }),
      ['<i class="u2-sigma">Σ</i>', '', `${total}${u}`, 'sum'],
    ];
  return { total, lines, html: reckonHTML(lines) };
}
// The tile's information as thin lists, as the stores are listed (Kim): an icon, a name, a number, in sections by where it comes from
// (Kim, 15 Dec: "segmented so it's easy to visually separate whence different information comes"), each under a thin heading of an
// icon and a word, and only the sections and rows the tile has: the land (fertility where it can be farmed, open meadow 100; the walk
// to fresh water one way; how hard it is grazed now, the Grazing overlay's bands in short), its stone (placeStone), its wood and its wild
// food (placeWild).
const PLACE_GRAZE = ['light', 'kept open', 'thinning', 'crowded', 'overgrazed'];
function placeList(i) {
  return placeMark(i) + placeLand(i) + placeClimate(i) + placeStone(i) + placeWild(i); // wood, then wild food
}
// The natural landmark on tile i (world/landmarks; Kim, 19 Dec 2026), first: its kind's icon and name, and its own name,
// then what it gives (world/landmarks effects); on a tile near one too, where its effect reaches.
const MARK_ICON = { oak: 'tree', boulder: 'granite', seal: 'seal', spring: 'water', rapids: 'rapids', meadow: 'hay' };
const EFFECT_ICON = {
  Foraging: () => ICON.wildfood,
  Talks: () => goodIcon('friend'),
  'Border cairn': () => goodIcon('stone'),
  'Rune stone': () => goodIcon('memorial'),
  Fishing: () => goodIcon('fish'),
  Winter: () => seasonIcon(3),
  Salmon: () => goodIcon('fish'),
  'Salmon run': () => seasonIcon(1),
  Hay: () => goodIcon('hay'),
  Ploughed: () => actIcon('plow'),
};
const markIcon = (kind) => goodIcon(MARK_ICON[VB['world/landmarks'].LANDMARKS[kind].key] || 'stone');
function placeMark(i) {
  const L = VB['world/landmarks'],
    here = L.kindAt(w, i),
    gives = L.effects(w, i);
  if (!here && !gives.length) return '';
  const head = (t, k) => placeRow(markIcon(k), L.LANDMARKS[k].name, esc(L.nameOf(w, t)), L.LANDMARKS[k].say);
  let rows = here ? head(i, here) : '',
    of = here ? i : -1;
  for (const e of gives) {
    if (e.tile !== of) rows += head((of = e.tile), e.kind);
    rows += placeRow(EFFECT_ICON[e.name](), e.name, e.much, e.say);
  }
  return placeSeg('mark', markIcon(here || gives[0].kind), 'Landmark', rows);
}
// In play the sections are tabs in the panel's bar, as the farmstead's are (page/ui2anchor houseTabs; Kim, 22 Dec 2026: the information
// in tabs, the look and feel kept): its landmark, if it has one or a landmark's effect reaches it, the land, the climate, the stone, and
// what grows and lives there. One stands open as the tile opens (`open`: on a landmark's own tile the landmark, else the land, on a water
// its fish), but on a field, whose own section is in the panel's body.
function placeTabs(i, open) {
  const trees = w.treesMax && w.treesMax[i] > 0,
    L = VB['world/landmarks'],
    here = L.kindAt(w, i),
    near = here || L.effects(w, i)[0]?.kind,
    tabs = [
      { k: 'mark', icon: near ? markIcon(near) : '', label: 'Landmark', html: placeMark(i) },
      { k: 'land', icon: goodIcon('soil'), label: 'The land', html: placeLand(i) },
      { k: 'climate', icon: ICON.temp, label: 'The climate', html: placeClimate(i) },
      { k: 'stone', icon: goodIcon('stone'), label: 'The stone', html: placeStone(i) },
      {
        k: 'wild',
        icon: trees ? goodIcon('tree') : ICON.wildfood,
        label: trees ? 'Wood and wild food' : 'Wild food',
        html: placeWild(i),
      },
    ].filter((t) => t.html),
    first = (here && tabs[0]) || tabs.find((t) => t.k === 'land') || tabs.find((t) => t.k === 'wild') || tabs[0];
  return tabs.map(({ html, ...t }) => ({
    ...t,
    n: '',
    open: open && t.k === first.k,
    list: `<div class="u2-atab">${html}</div>`,
  }));
}
// The tile's climate (Kim, 17 Dec 2026), as the overlays read it (page/edmaps): its height above the sea in metres (land only), the
// climate's normal temperature as "<degrees> <winter icon> / <degrees> <summer icon>" (Kim, 17 Dec), as on the Temperature overlay's
// labels, the growing degree-days of its normal year (w.gdd), and the prevailing wind near the ground.
function placeClimate(i) {
  let rows = '';
  if (!w.water[i])
    rows += placeRow(goodIcon('mountain'), 'Height', `${Math.round(tileMetres(w, i))} m`, 'Height above the sea');
  else rows += placeRow(goodIcon('mountain'), 'Depth', `${Math.round(tileDepth(w, i))} m`, 'Depth of the water');
  const [jan, jul] = tileTemps(w, i),
    deg = (t) => `${Math.round(t)}`.replace('-', '\u2212') + '\u00a0°C';
  rows += placeRow(
    ICON.temp,
    'Temperature',
    `${deg(jan)}<span class="u2-amakes">${seasonIcon(3)}</span>&ensp;/&ensp;${deg(jul)}<span class="u2-amakes">${seasonIcon(1)}</span>`,
    'Mean temperature in winter / in summer',
  );
  if (w.gdd)
    rows += placeRow(
      goodIcon('seed'),
      'Growing',
      `${Math.round(w.gdd[i] / 10) * 10}\u00a0°C·d`,
      'Growing degree-days a year: the degrees above 5 °C, summed over the year',
    );
  // the rain the wind leaves here (w.rain, mm a year), as the Rain overlay's label: to the nearest 10 mm
  if (w.rain && !w.water[i])
    rows += placeRow(goodIcon('rain'), 'Rain', `${Math.round(w.rain[i] / 10) * 10}\u00a0mm`, 'Rain a year, in mm');
  const wind = tileWind(w, i);
  if (wind !== null)
    rows += placeRow(ICON.wind, 'Wind', `${wind.toFixed(1)}\u00a0m/s`, 'Mean prevailing wind near the ground');
  return placeSeg('climate', ICON.temp, 'Climate', rows);
}
// world/terrain SOIL's codes in words (0: water)
const SOIL_NAMES = ['', 'Till', 'Stony till', 'Sand', 'Peat', 'Bare rock', 'Leached soil'];
function placeLand(i) {
  const C = VB['sim/crops'];
  let rows = '';
  // the soil the land lies on (w.soil, world/terrain SOIL; Kim, 20 Dec 2026), on every land tile
  const soil = w.soil && !w.water[i] ? SOIL_NAMES[w.soil[i]] : '';
  if (soil) rows += placeRow(goodIcon('soil'), 'Soil', soil);
  if (C.farmable(w, i)) rows += placeRow(ICON.fertility, 'Fertility', fertilityNumber(C.fertility(w, i)));
  const walk = w.freshWalk ? w.freshWalk[i] : Infinity;
  if (walk < VB['sim/water'].WATER.search)
    rows += placeRow(
      actIcon('water'),
      'Water',
      walk < 1 / 12 ? 'here' : `${Math.max(5, Math.round((walk * 60) / 5) * 5)} min`,
    );
  // a well dug here, by its band as the Water overlay marks it (page/water: never the metres), where no river runs through
  if (w.waterDepth && !w.water[i] && !w.river[i]) {
    const k = Water.band(w.waterDepth[i]);
    rows += placeRow(actIcon('water'), 'Well', Water.BANDS[k].name, 'How deep a well here would have to go');
  }
  if (w.graze && w.graze[i] > 0 && st) {
    const g = VB['sim/grazing'].grazeOf(st, i),
      bands = grazingBands();
    let k = -1;
    while (k + 1 < bands.length && g >= bands[k + 1].at) k++;
    if (k >= 0) rows += placeRow(actIcon('meadow'), 'Grazed', PLACE_GRAZE[k]);
  }
  return placeSeg('land', goodIcon('soil'), 'Land', rows);
}

// ---- what lies on the tile to be taken (Kim, 14 Dec): each resource the sim keeps there, an icon, its name and how much is left ----
// The field stones (w.stones, in the loads clearing and picking carry), the bedrock by its kind with the icons of what can be hewn of it
// (every good of stone whose kinds name the rock, sim/goods: slate only whetstones, soapstone and marble memorials), a deposit with its
// loads left (∞ for a source that does not run out; every deposit is known to all), the wild food of a wood
// or heath and the fish of a water as the rations still to be had (each its module's own stock today).
const STONES_LOAD = 25; // stones a load, as clearing and picking load them (sim/newground, sim/building)
const DEPOSIT_ICON = { clay: 'clay', bogIron: 'ore/bog', peat: 'peat', salt: 'salt', flint: 'stone' };
const madeOfRock = (rock) =>
  [...VB['sim/goods'].GOODS.values()].filter(
    (g) => g.material === 'stone' && g.id !== 'stone' && (g.kinds || []).includes(rock),
  );
// The rations still to be had from a stock s (0 to 1) by trips that each bring `trip` times the stock and lower it by `take`, while it
// holds a trip's least (sim/forage gather, sim/fish landCatch and their grounds): an amount, never a share (Kim).
function rationsLeft(s, R) {
  let n = 0;
  for (; s >= R.least - 1e-6; s -= R.take) n += R.trip * s;
  return Math.round(n);
}
// The stone of tile i (Kim, 15 Dec): its field stones as "Stone (granite) 4 <granite>", the loads left to pick, of the tile's own rock
// (the stones of a field are its bedrock broken up); its bedrock as "<mountain> Bedrock Granite" and the icons of what can be hewn of
// it; a deposit and its loads left.
function placeStone(i) {
  const G = VB['world/geology'],
    rock = G.rockKey(w, i),
    rockName = rock ? G.ROCKS[w.rock[i]].name : '';
  let rows = '';
  const loads = w.stones ? Math.floor(w.stones[i] / STONES_LOAD) : 0;
  if (!w.water[i] && loads > 0)
    rows += placeRow(
      goodIcon('stone'),
      rock ? `Stone (${rockName.toLowerCase()})` : 'Stone',
      `${loads}<span class="u2-amakes">${goodIcon(rock || 'stone')}</span>`,
      `${plural(loads, 'load')} of field stones to pick`,
    );
  if (rock) {
    const makes = madeOfRock(rock);
    rows += placeRow(
      goodIcon('mountain'),
      'Bedrock',
      `${esc(rockName)}<span class="u2-amakes">${makes.map((g) => goodIcon(g.id)).join('')}</span>`,
      makes.length ? `Can be hewn into: ${makes.map((g) => g.id).join(', ')}` : 'Building stone only',
    );
  }
  const d = w.deposit ? w.deposit[i] : 0;
  // with no run (the editor, page/editor edInfoMarks) every deposit is seen, as the Ground overlay shows them, with all its loads
  if (d) {
    const D = G.DEPOSITS[d],
      n = st ? Sim.depositLeftNow(st, i) : w.depositLeft ? w.depositLeft[i] : 0;
    rows += placeRow(
      goodIcon(DEPOSIT_ICON[D.key] || 'ore'),
      D.name,
      n === G.ENDLESS ? '∞' : `${n}`,
      `${D.name}: loads left`,
    );
  }
  return placeSeg('stone', goodIcon('stone'), 'Stone', rows);
}
// The wood and the wild food of tile i, a section each: the trees standing as the timber left in them (Kim, 15 Dec: a tree icon, the pieces of
// timber left, the timber icon the unit; a tree felled is ECON.woodPerTrip of it, sim/fieldplans woodOn), the forage of a wood or
// heath and the fish of a water as the rations still to be had (full stocks with no run), and the deer of its region (none with no run).
function placeWild(i) {
  const unit = (n, icon) => `${n}<span class="u2-amakes">${icon}</span>`,
    meals = (n) => unit(n, goodIcon('meals'));
  let rows = '';
  if (w.treesMax && w.treesMax[i] > 0) {
    const trees = Math.floor(w.trees[i]),
      timber = trees * Sim.ECON.woodPerTrip;
    rows += placeRow(
      goodIcon('tree'),
      'Trees',
      unit(timber, goodIcon('timber')),
      `${plural(trees, 'tree')} standing, ${timber} pieces of timber`,
    );
  }
  const wood = placeSeg('wood', goodIcon('tree'), 'Wood', rows);
  rows = '';
  const Fo = VB['sim/forage'],
    Fi = VB['sim/fish'];
  const more = VB['world/landmarks'].forageBonus(w, i); // more by a giant oak, whose own tile is gathering ground too
  if (w.forage && (Fo.wild(w, i) || VB['world/landmarks'].kindAt(w, i) === VB['world/landmarks'].LANDMARK.OAK))
    rows += placeRow(
      ICON.wildfood,
      'Forage',
      meals(Math.round(more * rationsLeft(st ? Fo.stock(st, i) : 1, Fo.FORAGE))),
      'Rations of berries, mushrooms and nuts left this year',
    );
  // more by salmon rapids while the salmon run
  const fishMore = VB['world/landmarks'].fishBonus(w, i, !!st && VB['world/landmarks'].salmonRun(Sim.cal(st.t)));
  if (w.fish && Fi.isWater(w, i))
    rows += placeRow(
      goodIcon('fish'),
      'Fish',
      Fi.runsDown(w, i)
        ? meals(Math.round(fishMore * rationsLeft(st ? Fi.stock(st, i) : 1, VB['sim/rules'].FISH)))
        : '∞',
      'Rations of fish to catch now; the stock grows back',
    );
  // the roe deer of the tile's region (sim/deer: counted a region, not a tile; Kim, 14 Dec 2026: option A), on a forest edge where
  // they are hunted: how many, and the meat a hunting trip brings on average (a kill's chance times its meat; none below the least)
  const De = VB['sim/deer'],
    DR = VB['sim/rules'].DEER;
  if (st && st.deer && De.edgeTile(w, i)) {
    const r = w.region[i],
      n = De.stock(st, r),
      per = n < DR.hunt.least ? 0 : DR.hunt.chance * De.density(st, r) * DR.hunt.meat;
    rows +=
      placeRow(
        actIcon('hunt'),
        'Deer',
        `${Math.round(n)}`,
        'Roe deer of this stretch of country, hunted at the edge of the wood',
      ) +
      placeRow(
        actIcon('hunt'),
        'A hunt',
        meals(per.toFixed(1)),
        'Meat a hunting trip brings on average, autumn and winter',
      );
  }
  return wood + placeSeg('wild', ICON.wildfood, 'Wild food', rows);
}

// ======== the felling amount: a slider beside Fell, in its unfold (Kim) ========
// A straight track beside Fell, FELL_SPAN tile widths long, turned FELL_TURN from square to Fell's direction, its middle where Fell's
// centre falls on it square, the amounts growing downwards, away from the panel; a little logarithmic: even steps through 1, 2, 3, 5,
// 10, 20, 30, 50, 100, none past the trees left (the trees left its last step). Dragging along it sets the amount (ui.fellAt), which
// the unfold's recipe follows; Fell, tapped again, plans it.
const FELL_STOPS = [1, 2, 3, 5, 10, 20, 30, 50, 100],
  FELL_OFF = 0.5, // how far from the track (in ring radii) the finger still moves the thumb
  FELL_SPAN = 2.5,
  FELL_TURN = Math.PI / 6,
  FELL_GAP = 0.62, // the line's distance from Fell's centre, in ring radii: clear of Fell's button and its label
  FELL_LEN = (FELL_SPAN * Math.sqrt(3)) / U2_RING; // a tile is sqrt(3)/U2_RING ring radii wide
// The steps of a slider up to `max`: its stops under it (Fell's, FELL_STOPS, unless the act names its own), and `max` as the last (Fell:
// the trees left; Give: the rations one carrier takes).
const fellSteps = (max, stops = FELL_STOPS) => [
  ...stops.filter((n) => n < max),
  Math.min(max, stops[stops.length - 1]),
];
// The track of Fell at (left, top) on the ring (in ring radii): its middle, its direction along and across, and its steps.
function fellTrack([left, top], steps) {
  const a = Math.atan2(top, left), // Fell's direction from the tile's centre
    b = a + (left >= 0 ? 1 : -1) * FELL_TURN, // the line's normal: Fell's direction turned, down and away from the panel
    G = { nx: Math.cos(b), ny: Math.sin(b), steps };
  [G.tx, G.ty] = [-G.ny, G.nx];
  if (G.ty < 0 || (G.ty === 0 && G.tx * left < 0)) [G.tx, G.ty] = [-G.tx, -G.ty];
  [G.mx, G.my] = [left + G.nx * FELL_GAP, top + G.ny * FELL_GAP];
  return G;
}
const fellAt = (G, u) => [G.mx + G.tx * (u - 0.5) * FELL_LEN, G.my + G.ty * (u - 0.5) * FELL_LEN];
// The slider's SVG for act `a` (Fell, Give) at `at` on the ring, its thumb at the act's amount.
function fellSVG(a, at) {
  const G = fellTrack(at, fellSteps(a.slider.max, a.slider.stops)),
    n = G.steps.length,
    k = Math.max(
      0,
      G.steps.findIndex((v) => v >= +a.data.n),
    ),
    u = n > 1 ? k / (n - 1) : 0,
    f = (v) => v.toFixed(3),
    pts = (from, to) =>
      Array.from({ length: 2 }, (_, q) =>
        fellAt(G, from + (to - from) * q)
          .map(f)
          .join(','),
      ).join(' '),
    [tx, ty] = fellAt(G, u),
    ticks = G.steps
      .map((v, j) => {
        const [x, y] = fellAt(G, n > 1 ? j / (n - 1) : 0);
        return (
          `<circle cx="${f(x)}" cy="${f(y)}" r="0.03" class="tick${j <= k ? ' on' : ''}"/>` +
          `<text x="${f(x + G.nx * 0.2)}" y="${f(y + G.ny * 0.2 + 0.04)}" class="${j === k ? 'on' : ''}">${v}</text>`
        );
      })
      .join('');
  return (
    `<svg class="u2-fslider" viewBox="-2.6 -2.6 5.2 5.2" data-tile="${a.slider.tile}" data-steps="${G.steps.join(',')}" ` +
    `data-of="${a.slider.of || 'fell'}" ` +
    `data-at="${at.map(f).join(',')}">` +
    `<polyline class="hit" points="${pts(0, 1)}"/><polyline class="track" points="${pts(0, 1)}"/>` +
    `<polyline class="fill" points="${pts(0, u)}"/>${ticks}` +
    `<circle class="thumb" cx="${f(tx)}" cy="${f(ty)}" r="0.17"/>` +
    `<text class="thumbn" x="${f(tx)}" y="${f(ty + 0.055)}">${G.steps[k]}</text></svg>`
  );
}
// The finger at (cx, cy) on the screen over slider svg: the step under it, or null when it is off the track.
function fellPick(svg, cx, cy) {
  const m = svg.getScreenCTM();
  if (!m) return null;
  const G = fellTrack(svg.dataset.at.split(',').map(Number), svg.dataset.steps.split(',').map(Number)),
    p = new DOMPoint(cx, cy).matrixTransform(m.inverse());
  let best = 0,
    d = Infinity;
  for (let q = 0; q <= 120; q++) {
    const [x, y] = fellAt(G, q / 120),
      e = Math.hypot(p.x - x, p.y - y);
    if (e < d) ((d = e), (best = q / 120));
  }
  return d > FELL_OFF ? null : G.steps[Math.round(best * (G.steps.length - 1))];
}
let fellDrag = false,
  fellOver = 0; // when a press on the track over a faded act of the ring began: its click (within a moment) is the slider's, not the act's
function fellMove(e) {
  const svg = u2.pins.querySelector('.u2-fslider');
  if (!svg) return;
  const n = fellPick(svg, e.clientX, e.clientY),
    of = svg.dataset.of,
    give = of === 'give',
    was =
      of === 'borrow'
        ? ui.borrowAt
        : of === 'lend'
          ? ui.lendAt
          : give
            ? ui.giveAt
            : TRIPS[of]
              ? ui.tripAt && ui.tripAt.of === of
                ? ui.tripAt
                : null
              : ui.fellAt;
  if (n === null || (was && was.tile === +svg.dataset.tile && was.n === n)) return;
  if (of === 'borrow')
    ui.borrowAt = { tile: +svg.dataset.tile, n }; // the rations Borrow asks there (page/ui2give borrowView)
  else if (of === 'lend')
    ui.lendAt = { tile: +svg.dataset.tile, n }; // the units Lend offers there (page/ui2give lendView)
  else if (give)
    ui.giveAt = { tile: +svg.dataset.tile, n }; // the rations Give offers there (page/ui2give)
  else if (TRIPS[of]) {
    ui.tripAt = { of, tile: +svg.dataset.tile, n };
    ui.tripN = { ...ui.tripN, [of]: n }; // the trips Fish or Hunt offers next (page/ui2wood)
  } else {
    ui.fellAt = { tile: +svg.dataset.tile, n };
    ui.fellN = n; // the amount a forest tile's Fell offers next
  }
  redraw('marks');
  renderHud();
}
u2.pins.addEventListener('pointerdown', (e) => {
  // the track's end can lie under another act of the ring, faded while Fell is unfolded (playtest round 5: the stop 20 under Make
  // hay): a press on the track there is the slider's
  const svg = u2.pins.querySelector('.u2-fslider');
  const over = !!(svg && e.target.closest('.u2-ract:not(.open)') && fellPick(svg, e.clientX, e.clientY) !== null);
  fellOver = over ? performance.now() : 0;
  if (!e.target.closest('.u2-fslider') && !over) return;
  fellDrag = true;
  e.preventDefault();
  fellMove(e);
});
window.addEventListener('pointermove', (e) => fellDrag && fellMove(e));
window.addEventListener('pointerup', () => (fellDrag = false));
window.addEventListener('pointercancel', () => (fellDrag = false));
window.addEventListener(
  'click',
  (e) => {
    if (!fellOver || performance.now() - fellOver > 800) return;
    fellOver = 0;
    e.stopPropagation();
    e.preventDefault();
  },
  true,
);
