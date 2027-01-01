// @sys page/ui2isles: the Villages lens: the archipelago at a glance, one question about its villages at a time (VB-2238, VB-2239)
// ======== the archipelago at a glance (Kim, 23 Dec 2026) ========
// "An abstraction of the villages and how they connect, focusing not on trade but on social groupings and connections and livelihood and
// flow of goods." Every village is a disc, larger with its people; the view chosen in the row over the bottom corners says what the disc, the
// lines and the coloured shapes tell (Kim, 23 Dec: "don't be afraid of splitting information into more modes"), each view one question:
// who is kin, who gathers with whom, what they live on, how long the food lasts, what goods pass, who owes whom, and what holds a culture
// together (sim/villagemap). The gold pointer over the played pawn on the map (page/play yoursMark) stands over what is the player's:
// its village, its gathering's host, its culture's centre (Kim, 24 Dec). A tap on a disc opens the village, with that view's facts, the
// others faded. Far out the discs are nudged apart so that none hides another; zoomed in they slide back to their greens. A read of st.
const ISLE_LIVINGS = {
    fields: { say: 'fields', icon: 'grain', color: 0xd9a93a },
    animals: { say: 'animals', icon: 'cow', color: 0xa35a3c },
    fish: { say: 'fish', icon: 'fish', color: 0x3f7fa6 },
    wild: { say: 'wild food', icon: 'gathered', color: 0x5e8f4e },
    made: { say: 'made and sold', icon: 'cookpot', color: 0x7b5a94 },
  },
  ISLE_COLORS = [0x2f8f96, 0xc9684f, 0x8b6bb0, 0xc79a2b, 0x5b7f3a, 0xb0527f], // the cultures in the order they arose, or the gatherings
  ISLE_PAPER = 0xf7f0df,
  ISLE_INK = 0x1f2a26,
  ISLE_RED = 0xb3352a,
  ISLE_WEAK = 0xc98a2e,
  ISLE_FOOD = { short: 0xb3352a, enough: 0xd8dfae, plenty: 0x3f7a4c },
  ISLE_DEBT = { owes: 0xb3352a, lent: 0x3f7a4c },
  ISLE_NUMBERS = 12, // of the lines of a view (its `most` strongest), those that carry their number
  ISLE_CHOSEN = 8, // the lines of a chosen village, unless its view shows them all
  ISLE_CLOSE = 6, // the villages a panel lists
  ISLE_HAMLET = 8, // under so many people a village is a small disc with a small name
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
const isleColor = (k) => ISLE_COLORS[k % ISLE_COLORS.length];
const isleDay = () => Math.floor(st.t / Sim.DAY);
const isleName = (id) => esc(st.villages[id].name);
const isleOther = (l, id) => (l.a === id ? l.b : l.a);
const isleOf = (list, id) => list.filter((l) => l.a === id || l.b === id);
const isleHost = (id) => isleMap.gatherings.find((g) => g.villages.includes(id));
const isleSmall = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(Math.round(n)));
// ---- the views ----
// Each: say (its name) and what (the question it answers), its icon, the color of its lines and how many it shows at `most`; links
// (its lines, the strongest first: {a, b, n}, with a color of its own or `even`: all as wide; near: those shown for a chosen village, else
// its own), groups (the shapes: {color, villages}),
// disc (what a village's disc wears: {fill, ink, ring: [[share, color]], html, badge}), key ([colour, word, what it says]) and note (its
// words), and facts (the panel's inside for a village).
// yours: what beside its village is the player's, and where that is for the played village.
const ISLE_VIEWS = {
  family: {
    say: 'Family',
    what: 'who is kin',
    icon: () => goodIcon('married'),
    color: 0x8c2f3c,
    most: 20,
    links: () => isleMap.family,
    groups: () => isleMap.groups.map((g) => ({ color: isleColor(g.culture), villages: g.villages })),
    key: () =>
      isleCultures().map((c) => [isleColor(c), esc(st.cenv.cultures[c].name), 'culture: villages bound by family']),
    note: 'A number in a disc is its people, on a line the pairs of parents, children and siblings living apart.',
    facts: (v) => {
      const pairs = (view, o) => (isleOf(isleMap[view], v.id).find((l) => isleOther(l, v.id) === o) || { n: 0 }).n,
        rows = isleMap.villages
          .map((x) => [x.id, pairs('family', x.id), pairs('friends', x.id)])
          .filter(([o, kin, friends]) => o !== v.id && kin + friends > 0)
          .sort((a, b) => 3 * b[1] + b[2] - 3 * a[1] - a[2]);
      return isleTable([goodIcon('married'), goodIcon('friend')], rows);
    },
  },
  gatherings: {
    say: 'Gatherings',
    what: 'who meets',
    icon: () => occasionIcon('gathering'),
    color: ISLE_INK,
    most: Infinity,
    even: true,
    yours: ['gathering', (v) => isleHost(v.id)?.host],
    near: (l, id) => isleHost(id)?.villages.includes(l.a), // the whole gathering
    links: () =>
      isleMap.gatherings.flatMap((g, k) =>
        g.villages
          .filter((v) => v !== g.host)
          .map((v) => ({ a: Math.min(v, g.host), b: Math.max(v, g.host), n: 1, color: isleColor(k) })),
      ),
    groups: () => isleMap.gatherings.map((g, k) => ({ color: isleColor(k), villages: g.villages })),
    disc: (v) =>
      isleMap.gatherings.some((g) => g.host === v.id)
        ? { fill: ISLE_INK, ink: ISLE_PAPER, html: occasionIcon('gathering') }
        : {},
    key: () => [[ISLE_INK, 'host', 'the village that holds the gathering']],
    note: 'Villages of one shape gather together: there they trade, make friends and find matches, and their customs draw closer.',
    facts: (v) => {
      const g = isleHost(v.id);
      if (!g) return '<p class="u2-islesay">Goes to no gathering this winter.</p>';
      const { start } = Sim.marketWhen(st, g.host),
        days = Math.max(0, Math.ceil((start - st.t) / Sim.DAY));
      return (
        `<p class="u2-islesay">${occasionIcon('gathering')}<span>At ${isleName(g.host)}, ${days ? `in ${plural(days, 'day')}` : 'now'}</span></p>` +
        isleTable(
          [goodIcon('people'), actIcon('walk')],
          g.villages
            .filter((o) => o !== v.id)
            .map((o) => [
              o,
              isleMap.villages.find((x) => x.id === o).people,
              `${Math.round(VB['sim/villagehours'].hoursBetween(st, v.id, o))}h`,
            ]),
        )
      );
    },
  },
  living: {
    say: 'Livelihood',
    what: 'what they live on',
    icon: () => goodIcon('field'),
    color: ISLE_INK,
    most: 0,
    links: () => [],
    disc: (v) => {
      const L = ISLE_LIVINGS[v.apart];
      return {
        ring: Sim.LIVINGS.map((k) => [v.live[k], ISLE_LIVINGS[k].color]),
        ink: mixColor(L.color, ISLE_INK, 0.25),
        html: goodIcon(L.icon),
      };
    },
    key: () => Object.values(ISLE_LIVINGS).map((l) => [l.color, l.say, '']),
    note: 'The ring is what a village lived on last year, its icon what it leans on more than the others do.',
    facts: (v) =>
      `<div class="u2-islebar">${Sim.LIVINGS.map(
        (k) => `<i style="flex:${v.live[k].toFixed(3)};background:${hex6(ISLE_LIVINGS[k].color)}"></i>`,
      ).join('')}</div>` +
      `<ul class="u2-islelive">${Sim.LIVINGS.map(
        (k) =>
          `<li>${goodIcon(ISLE_LIVINGS[k].icon)}<span>${ISLE_LIVINGS[k].say}</span><b>${Math.round(100 * v.live[k])}%</b></li>`,
      ).join('')}</ul>`,
  },
  food: {
    say: 'Food',
    what: 'how many days it lasts',
    icon: () => goodIcon('meals'),
    color: 0x8c2f3c,
    most: 20,
    links: () => isleMap.family, // whom the hungry ask first
    disc: (v) => {
      const tone = v.food.short ? 'short' : v.food.plenty ? 'plenty' : 'enough';
      return {
        fill: ISLE_FOOD[tone],
        ink: tone === 'enough' ? ISLE_INK : 0xffffff,
        html: isleSmall(v.food.days),
        badge: v.food.hungry || '',
      };
    },
    quiet: true,
    key: () => [
      [ISLE_FOOD.short, 'short', 'runs out before the next harvest'],
      [ISLE_FOOD.enough, 'enough', 'lasts to the next harvest'],
      [ISLE_FOOD.plenty, 'plenty', 'lasts a year beyond it'],
    ],
    note: 'The number is the days the stores last, the red badge the households that went hungry this season. The lines are family: whom the hungry ask first.',
    facts: (v) =>
      `<p class="u2-islesay">${goodIcon('meals')}<span>${plural(Math.round(v.food.days), 'day')} of food</span></p>` +
      (v.food.hungry
        ? `<p class="u2-islesay bad">${goodIcon('hunger')}<span>${plural(v.food.hungry, 'household')} went hungry</span></p>`
        : '') +
      isleTable(
        [goodIcon('married'), goodIcon('meals')],
        isleOf(isleMap.family, v.id).map((l) => {
          const o = isleOther(l, v.id);
          return [o, l.n, `${Math.round(isleMap.villages.find((x) => x.id === o).food.days)}d`];
        }),
      ),
  },
  goods: {
    say: 'Goods',
    what: 'what passes',
    icon: () => goodIcon('cart'),
    color: 0x3a4a55,
    most: 8,
    links: () => isleMap.goods,
    key: () => [],
    note:
      'Goods sold, swapped or given this year and the last, a line wider the more they are worth; its marks are the good that weighs ' +
      'most each way. What is lent stands in Debts.',
    facts: (v) =>
      isleTable(
        ['gives', 'gets'],
        isleOf(isleMap.goods, v.id).map((l) => {
          const way = (away) =>
            l.net
              .filter(([, n]) => (n > 0 === (l.a === v.id)) === away)
              .slice(0, 3)
              .map(([g]) => goodIcon(g))
              .join('');
          return [isleOther(l, v.id), way(true), way(false)];
        }),
      ),
  },
  debts: {
    say: 'Debts',
    what: 'who owes whom',
    icon: () => actIcon('scales'),
    color: 0x7a5a2c,
    most: 10,
    links: () => isleMap.debts,
    disc: (v) => {
      const n = isleOwes(v.id);
      return Math.abs(n) < 1
        ? { html: '' }
        : { fill: n > 0 ? ISLE_DEBT.owes : ISLE_DEBT.lent, ink: 0xffffff, html: isleSmall(Math.abs(n)) };
    },
    key: () => [
      [ISLE_DEBT.owes, 'owes', 'owes the others more than they owe it'],
      [ISLE_DEBT.lent, 'is owed', 'is owed more than it owes'],
    ],
    note: 'Loans and rents still to be paid between villages, in rations. An arrow points to the one that is owed.',
    facts: (v) =>
      isleTable(
        ['owes', 'is owed'],
        isleOf(isleMap.debts, v.id).map((l) => {
          const net = l.a === v.id ? l.net : -l.net; // the two ways of n, from their sum and their difference
          return [isleOther(l, v.id), ...[(l.n + net) / 2, (l.n - net) / 2].map((n) => (n >= 1 ? isleSmall(n) : ''))];
        }),
      ) || '<p class="u2-islesay">Nothing owed to or by other villages.</p>',
  },
  culture: {
    say: 'Culture',
    yours: ['culture’s centre', (v) => v.hold.centre],
    what: 'what binds it',
    icon: () => ICON.customs,
    color: 0x2f8f96,
    most: Infinity,
    links: () =>
      isleMap.villages
        .filter((v) => v.id !== v.hold.centre && isleMap.villages.some((x) => x.id === v.hold.centre))
        .map((v) => ({
          a: Math.min(v.id, v.hold.centre),
          b: Math.max(v.id, v.hold.centre),
          n: v.hold.tie,
          color: isleTie(v),
        }))
        .sort((x, y) => y.n - x.n),
    disc: (v) => ({
      ring: [[v.hold.tie, isleTie(v)]],
      fill: mixColor(ISLE_PAPER, isleColor(v.culture), 0.25),
      html: v.id === v.hold.centre ? ICON.customs : v.hold.differs.length || '',
    }),
    key: () => [
      ...isleCultures().map((c) => [isleColor(c), esc(st.cenv.cultures[c].name), 'culture']),
      [ISLE_WEAK, 'weak tie', 'breaks off if its customs also grow far apart'],
      ...(isleMap.villages.some((v) => v.hold.parting)
        ? [[ISLE_RED, 'parting', 'breaks off within a few years if nothing changes']]
        : []),
    ],
    note:
      'The lines go to the culture’s centre. The ring is how strongly a village is tied to it, by the walk, kin and a shared gathering; ' +
      'the number is its customs that differ.',
    facts: (v) =>
      `<p class="u2-islesay">${ICON.customs}<span>${esc(st.cenv.cultures[v.culture].name)}${
        v.id === v.hold.centre
          ? ', its centre'
          : `, tied ${Math.round(100 * v.hold.tie)}% to ${isleName(v.hold.centre)}`
      }</span></p>` +
      (v.hold.differs.length
        ? `<p class="u2-islesub">Its own customs</p><ul class="u2-islelive">${v.hold.differs.map((d) => `<li><span>${esc(d)}</span></li>`).join('')}</ul>`
        : '<p class="u2-islesub">Keeps all of its culture’s customs</p>'),
  },
};
const isleTie = ({ hold, culture }) => (hold.parting ? ISLE_RED : hold.weak ? ISLE_WEAK : isleColor(culture));
const isleCultures = () => [...new Set(isleMap.villages.map((v) => v.culture))].sort((a, b) => a - b);
// What village id owes the others beyond what they owe it, in rations
const isleOwes = (id) => isleOf(isleMap.debts, id).reduce((s, l) => s + (l.a === id ? l.net : -l.net), 0);
// A panel's table: the villages of `rows` ([village id, a cell for each head]), the first few
const isleTable = (heads, rows) =>
  rows.length
    ? `<table class="u2-isletab"><tr><th></th>${heads.map((h) => `<th>${h}</th>`).join('')}</tr>${rows
        .slice(0, ISLE_CLOSE)
        .map(
          ([o, ...cells]) =>
            `<tr><td>${isleName(o)}${isleYours().has(o) ? yoursMark() : ''}</td>${cells.map((c) => `<td>${c || ''}</td>`).join('')}</tr>`,
        )
        .join('')}</table>`
    : '';
// ---- the drawing ----
// Where the discs stand at this step of the zoom: each drawn to its green and pushed off the others, reckoned in pixels
function layIsles() {
  const z = 2 ** (isleStep() / 6),
    P = isleMap.villages.map((v) => {
      const c = st.villages[v.id].center,
        x = w.hx[c] * z,
        y = w.hy[c] * z;
      return { id: v.id, x, y, hx: x, hy: y, r: 7.5 + 1.45 * Math.sqrt(v.people) };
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
    all = V.links().filter((l) => V.even || isleView === 'culture' || l.n >= 1);
  return {
    top: all.length ? all[0].n : 1,
    list: all
      .filter((l) => sel < 0 || (V.near ? V.near(l, sel) : l.a === sel || l.b === sel))
      .slice(0, sel < 0 || V.most === Infinity ? V.most : ISLE_CHOSEN),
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
const mixColor = (a, b, k) =>
  [16, 8, 0].reduce((c, s) => c | (Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k) << s), 0);
const ISLE_UNDER = mixColor(0x6f8a80, ISLE_PAPER, 0.6); // the map under the wash, land and sea as one
// The shape round a group: its discs joined along the shortest tree, `more` pixels beyond them
function strokeGroup(g, more) {
  const P = g.villages.map((v) => isleAt.of.get(v)),
    joined = [P[0]],
    left = P.slice(1),
    G = isleG.shapes,
    // whole, in the colour it would have at 0.8 over the washed map, so that where its parts overlap nothing shows. Thinned as one by a
    // filter, the first tap on the lens held a phone 594 ms: the card built the filter's program (1 Jan 2027).
    color = mixColor(ISLE_UNDER, more > 0 ? g.color : mixColor(ISLE_PAPER, g.color, 0.34), 0.8);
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
function drawIsles() {
  if (!isleG) {
    isleG = { wash: new PIXI.Graphics(), shapes: new PIXI.Graphics(), lines: new PIXI.Graphics() };
    L.isles.addChild(isleG.wash, isleG.shapes, isleG.lines);
  }
  for (const k in isleG) isleG[k].clear();
  const out = 4 * w.W,
    V = ISLE_VIEWS[isleView],
    groups = V.groups ? V.groups() : [];
  isleG.wash.rect(-out, -out, w.W + 2 * out, w.H + 2 * out).fill({ color: ISLE_PAPER, alpha: 0.6 });
  for (const more of [2, 0]) for (const g of groups) strokeGroup(g, more);
  const { top, list } = isleLinks();
  for (const l of [...list].reverse()) {
    const q = isleBend(l),
      wide = V.even ? 4 : V.quiet ? 1 + 2.5 * Math.sqrt(l.n / top) : 1.4 + 7.5 * Math.sqrt(l.n / top);
    for (const [c, more] of [
      [ISLE_PAPER, 3],
      [l.color ?? V.color, 0],
    ])
      isleG.lines
        .moveTo(q.a.x, q.a.y)
        .quadraticCurveTo(q.x, q.y, q.b.x, q.b.y)
        .stroke({ color: c, width: (wide + more) / cam.z, cap: 'round' });
  }
}
const isleLaying = () =>
  isleOn && isleMap ? `${isleMap.day}|${isleStep()}|${isleView}|${isleSel()}|${isleHome()}` : '';
// The played village, or -1
const isleHome = () => {
  const { hh } = playedHouse();
  return hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead].village : -1;
};
// The villages under the gold pointer in this view: the played one, and what else there is the player's
const isleYours = () => {
  const home = isleMap.villages.find((v) => v.id === isleHome());
  return new Set(home ? [home.id, ISLE_VIEWS[isleView].yours?.[1](home)] : []);
};
// Every frame: read again as the game's day turns, laid and drawn again when that, the zoom's step, the view or the village chosen changes
function refreshIsles() {
  if (!isleOn || !st) return;
  if (!isleMap || isleMap.day !== isleDay()) {
    isleMap = { day: isleDay(), ...Sim.villageMap(st) };
    isleAt = null;
    layIslesKey();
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
  const D = { fill: ISLE_PAPER, ink: ISLE_INK, ring: [], html: v.people, badge: '', ...ISLE_VIEWS[isleView].disc?.(v) };
  let from = 0;
  const ring = D.ring
      .map(([share, color]) => {
        const part = 100 * share,
          arc =
            `<circle r="${(r - 2.25).toFixed(2)}" fill="none" pathLength="100" stroke="${hex6(color)}" stroke-width="4.5" ` +
            `stroke-dasharray="${part.toFixed(1)} 100" stroke-dashoffset="${(-from).toFixed(1)}" transform="rotate(-90)"/>`;
        from += part;
        return part > 0.2 ? arc : '';
      })
      .join(''),
    R = (r + 1.5).toFixed(1),
    size = Math.min(17, 2 * r - (D.ring.length ? 9 : 4)); // the icon's, inside the ring
  return (
    `<svg viewBox="-${R} -${R} ${2 * R} ${2 * R}" style="width:${2 * R}px;height:${2 * R}px"><circle r="${R}" fill="#1f2a26"/>` +
    `<circle r="${r}" fill="${hex6(D.fill)}"/>${ring}</svg>` +
    `<b style="color:${hex6(D.ink)};--s:${size.toFixed(1)}px">${D.html}</b><span>${isleName(v.id)}</span>` +
    (D.badge ? `<s>${D.badge}</s>` : '') +
    (isleYours().has(v.id)
      ? `<em title="${v.id === isleHome() ? 'Your village' : `Your ${ISLE_VIEWS[isleView].yours[0]}`}">${yoursMark()}</em>`
      : '')
  );
}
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
    turned = (deg) => `<i style="transform:rotate(${deg.toFixed(0)}deg)"></i>`,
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
    if (isleView === 'family') {
      if (sel >= 0 || k < ISLE_NUMBERS) chip(l, q, 'n', () => `<b>${l.n}</b>`);
    } else if (isleView === 'debts') {
      // to the one that is owed, at the balance
      if (Math.abs(l.net) >= 1)
        chip(l, q, 'n', (turn) => turned(l.net > 0 ? turn : turn + 180) + `<b>${isleSmall(Math.abs(l.net))}</b>`);
    } else if (isleView === 'goods') {
      // the good that weighs most each way, on balance
      const goods = [(v) => v > 0, (v) => v < 0].map((way) => l.net.find(([, v]) => way(v)));
      goods.forEach((g, back) => {
        if (!g) return;
        chip(
          l,
          q,
          back ? 'back' : 'to',
          (turn) => `${turned(turn + 180 * back)}<b title="${esc(g[0])}">${goodIcon(g[0])}</b>`,
        );
      });
    }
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
      cls: `u2-isle${v.people < ISLE_HAMLET ? ' small' : ''}${sel < 0 || v.id === sel || near.has(v.id) || !ISLE_VIEWS[isleView].most ? '' : ' dim'}`,
      html: isleDisc(v, at.r),
      why: '',
    });
  }
  return marks;
}
// ---- a village's panel: the view's facts ----
function anchorIsle(id) {
  const v = isleOn && isleMap ? isleMap.villages.find((x) => x.id === id) : null;
  if (!v) return null;
  return {
    title: st.villages[id].name,
    html:
      `<p class="u2-islehead">${v.people}${goodIcon('people')}${isleYours().has(id) ? yoursMark() : ''}<span>${ISLE_VIEWS[isleView].say}</span></p>` +
      ISLE_VIEWS[isleView].facts(v),
  };
}
// ---- the row of views, over the bottom corners ----
function renderIsles() {
  u2.isleviews.hidden = !isleOn;
  if (!isleOn || !needsDraw('isleviews', isleView)) return;
  const on = ISLE_VIEWS[isleView];
  u2.isleviews.innerHTML =
    `<p><b>${on.say}</b> ${on.what}</p>` +
    Object.entries(ISLE_VIEWS)
      .map(
        ([k, v]) =>
          `<button type="button" data-isle="${k}" aria-pressed="${k === isleView}" aria-label="${v.say}" title="${v.say}">${v.icon()}</button>`,
      )
      .join('');
}
u2.isleviews.addEventListener('click', (e) => {
  const b = e.target.closest('[data-isle]');
  if (!b) return;
  isleView = b.dataset.isle; // an open village stays open: its facts and lines change
  layIslesKey();
  refreshIsles();
  redraw('marks');
  renderHud();
});
// The key of the view shown
function layIslesKey() {
  const V = ISLE_VIEWS[isleView];
  $('islesKey').innerHTML = `<ul>${V.key()
    .map(
      ([color, word, say]) =>
        `<li data-word="${word}"><i class="rock" style="background:${hex6(color)}"></i> ${word}${say ? `: ${say}` : ''}</li>`,
    )
    .join('')}</ul><p>${V.note} The gold pointer marks your village${V.yours ? ` and your ${V.yours[0]}` : ''}.</p>`;
}
registerOverlay({
  id: 'isles',
  name: 'Villages',
  icon: 'regions',
  group: 'people',
  set: setIsles,
  refresh: refreshIsles,
  keeps: true,
  reset: resetIsles,
  layer: L.isles,
  keyEl: $('islesKey'),
});
