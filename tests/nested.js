// @suite fast
// The small hexes inside the tiles (Kim, 23 Dec 2026; world/nested, sim/foot, sim/smallhex): 49 to a tile, each in one tile and beside six,
// equally far; and over them a walk goes from end to end in the hours of its tiles, by the gates, round a standing crop, and along the
// way others have worn; the wear fades, and a way laid or blazed is there to follow.
const assert = require('assert');
const VB = require('../src/load.js'),
  N = VB['world/nested'],
  F = VB['sim/foot'],
  S = VB['sim/smallhex'],
  P = VB['sim/paths'],
  { hexAt } = VB['world/grid'],
  { findRoute } = VB['sim/routes'],
  { gatePoint } = VB['sim/entrances'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const probe = require('./lib/probe.js');

// ---- the grid ----
const w = tinyState(tinyWorld(Array(15).fill('.'.repeat(21))), [{ at: [2, 12], farms: 1 }]).w;
const mid = 7 * w.COLS + 10,
  step = w.HW / 7;
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-3, `${m}: ${a}, not ${b}`);
const tileOf = (c) => Math.floor(c / 49);
for (let c = mid * 49; c < mid * 49 + 49; c++) {
  const [x, y] = N.placeOf(w, c);
  assert.strictEqual(hexAt(w, x, y), mid, `small hex ${c} lies in its tile`);
  assert.strictEqual(N.cellAt(w, mid, x, y), c, 'the one nearest its own middle');
  const round = [0, 1, 2, 3, 4, 5].map((d) => N.beside(w, c, d));
  assert.strictEqual(new Set(round).size, 6, 'six beside it');
  round.forEach((b, d) => {
    const [u, v] = N.placeOf(w, b);
    near(Math.hypot(u - x, v - y), step, `the step to ${b}`);
    assert.strictEqual(hexAt(w, u, v), tileOf(b), 'which lies in the tile it is numbered by');
    assert.ok(
      [0, 1, 2, 3, 4, 5].some((k) => N.beside(w, b, k) === c),
      `${b} has ${c} beside it, direction ${d}`,
    );
  });
}
assert.strictEqual(new Set(Array.from({ length: 49 }, (_, s) => N.placeOf(w, mid * 49 + s).join())).size, 49);

// ---- a way over them ----
const from = 7 * w.COLS + 5,
  to = 7 * w.COLS + 14,
  route = findRoute(w, from, to),
  centre = (t) => [w.hx[t], w.hy[t]],
  walk = () => S.smallRoute(w, route, ...centre(from), ...centre(to));
const joinedUp = (cells) =>
  cells.every((c, k) => !k || [0, 1, 2, 3, 4, 5].some((d) => N.beside(w, cells[k - 1], d) === c));
const first = walk();
assert.ok(first && joinedUp(first), 'each step of a way leads to a small hex beside the last');
assert.deepStrictEqual(
  [tileOf(first[0]), tileOf(first[first.length - 1])],
  [from, to],
  'from its first tile to its last',
);
assert.deepStrictEqual(walk(), first, 'asked again it is the same');
// the hours are the tiles', and each tile of the route is entered once, in order
const way = route.map((t, k) => (k ? [...centre(t), VB['sim/walking'].stepCost(w, route[k - 1], t), t] : centre(t))),
  hours = (pts) =>
    pts.reduce((s, q, k) => (k ? s + Math.hypot(q[0] - pts[k - 1][0], q[1] - pts[k - 1][1]) * q[2] : 0), 0),
  line = S.smallWay(w, route, way);
near(hours(line) / hours(way), 1, 'the walk takes the hours of its tiles');
assert.deepStrictEqual(
  line.filter((q) => q[3] >= 0).map((q) => q[3]),
  route.slice(1),
  'the tiles it enters',
);
assert.deepStrictEqual(line[line.length - 1].slice(0, 2), centre(to), 'it ends where it should');

// ---- crops, wear, and ways laid ----
const inField = (cells, t) => cells.filter((c) => tileOf(c) === t).length;
const field = route[4];
w.dev[field] = 1;
w.shut ??= new Uint8Array(w.N); // the crops standing, compiled in play
w.shut[field] = 1;
const round = walk(),
  deep = round.filter((c) => tileOf(c) === field && N.EDGE[c - field * 49] * w.HW >= F.SMALL.strip);
assert.strictEqual(deep.length, 0, `a way keeps to the edge of a standing crop: ${deep.length} small hexes within it`);
w.dev[field] = 0;
w.shut[field] = 0;
assert.deepStrictEqual(walk(), first, 'with the field gone it goes as before');
// a way worn a little aside draws the walkers onto it
const beside = first.slice(8, -8).map((c) => N.beside(w, N.beside(w, c, 1), 1));
const shared = (cells) => cells.filter((c) => beside.includes(c)).length;
const before = shared(walk());
for (const c of beside) F.treadCell(w, c, 1000);
F.fadeFoot(w, 1);
assert.ok(shared(walk()) > before + beside.length / 3, `walkers follow a worn way: ${before} -> ${shared(walk())}`);
F.fadeFoot(w, 0.5);
const { n } = w.foot.get(tileOf(beside[0]));
assert.strictEqual(n[beside[0] % 49], 500, 'the wear fades');
F.fadeFoot(w, 1e-6);
assert.strictEqual(w.foot.size, 0, 'and is gone');
assert.deepStrictEqual(walk(), first, 'and the way with it');
P.layWay(w, route, 2);
const worn = [...w.foot].flatMap(([t, f]) => [...f.n.keys()].filter((s) => f.n[s] > 0).map((s) => t * 49 + s));
assert.ok(worn.length >= 7 * (route.length - 1), `a way laid by hand is worn small hex by small hex: ${worn.length}`);
assert.ok(
  route.every((t) => inField(worn, t) > 0),
  'on each of its tiles',
);

// ---- the costs, kept only for the tiles asked for ----
const costly = Object.assign(probe.state().w, { foot: new Map() }), // its houses and fields laid, no costs worked out
  asked = F.costsOf(costly),
  dry = Array.from({ length: costly.N }, (_, t) => t).filter((t) => !costly.water[t]),
  costOf = (c, t) => [
    ...c.fine.slice(c.slot[t] * 49, c.slot[t] * 49 + 49),
    ...c.mid.slice(c.slot[t] * 7, c.slot[t] * 7 + 7),
  ];
F.price(costly, asked, dry[0]);
const early = costOf(asked, dry[0]),
  room = asked.fine.length;
assert.strictEqual(asked.n, 1, 'a place for the one tile asked for, none for the rest');
for (const t of dry) F.price(costly, asked, t);
assert.ok(asked.fine.length > room, `the tables grew: ${dry.length} tiles priced`);
assert.strictEqual(asked.n, dry.length, 'a place for each tile priced, given once');
assert.deepStrictEqual(costOf(asked, dry[0]), early, 'a tile keeps its costs as the tables grow');
const other = Object.assign(probe.state().w, { foot: new Map() }),
  back = F.costsOf(other);
for (const t of dry.slice().reverse()) F.price(other, back, t);
for (const t of dry)
  assert.deepStrictEqual(costOf(back, t), costOf(asked, t), `tile ${t} costs the same whenever it is asked for`);

// ---- the gates of a village ----
const st = probe.state(),
  v = st.w;
let gated = 0;
for (const f of st.farmsteads)
  for (const g of st.farmsteads) {
    const p = f === g ? null : findRoute(v, f.house, g.house);
    if (!p) continue;
    const cells = S.smallRoute(v, p, v.hx[f.house], v.hy[f.house], v.hx[g.house], v.hy[g.house]);
    assert.ok(cells, `a way from ${f.name} to ${g.name}`);
    for (let k = 1; k < cells.length; k++) {
      const [a, b] = [tileOf(cells[k - 1]), tileOf(cells[k])];
      if (a === b) continue;
      for (const h of [a, b]) {
        const gate = v.dev[h] === 3 ? gatePoint(v, h) : null;
        if (!gate) continue;
        const [x, y] = N.placeOf(v, cells[k]);
        assert.ok(Math.hypot(x - gate[0], y - gate[1]) < 2 * step, `the yard at ${h} is entered by its gate`);
        gated++;
      }
    }
  }
assert.ok(gated > 0, 'some way goes by a gate');
console.log(`nested ok: 49 small hexes a tile, ${first.length} over ${route.length} tiles, ${gated} gates passed`);
