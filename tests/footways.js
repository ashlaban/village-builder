// @suite fast
// The ways people have walked, kept for others to join (Kim, 25 Dec 2026; sim/footways, sim/smallhex sharedRoute): a walk that meets the
// ways to its end goes on by them, they are given up where the ground changes and after some days, and a loaded game keeps them.
const assert = require('assert');
const VB = require('../src/load.js'),
  N = VB['world/nested'],
  F = VB['sim/foot'],
  W = VB['sim/footways'],
  S = VB['sim/smallhex'],
  { findRoute } = VB['sim/routes'],
  { save, load } = VB['sim/saves'],
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const probe = require('./lib/probe.js');

const w = tinyState(tinyWorld(Array(15).fill('.'.repeat(21))), [{ at: [2, 12], farms: 1 }]).w;
const tileOf = (c) => Math.floor(c / 49),
  at = (row, col) => row * w.COLS + col,
  ends = (a, b) => [w.hx[a], w.hy[a], w.hx[b], w.hy[b]],
  walk = (a, b) => S.sharedRoute(w, findRoute(w, a, b), ...ends(a, b)),
  joinedUp = (cells) => cells.every((c, k) => !k || [0, 1, 2, 3, 4, 5].some((d) => N.beside(w, cells[k - 1], d) === c));

// ---- joined, there and back ----
const from = at(7, 4),
  to = at(7, 15),
  first = walk(from, to);
assert.ok(joinedUp(first), 'each step leads to a small hex beside the last');
assert.strictEqual(w.footways.size, 1, 'the ways to one end are kept');
const [end] = w.footways.keys();
assert.strictEqual(end, first[first.length - 1], 'the end walked to, neither being a house');
assert.deepStrictEqual(walk(from, to), first, 'the same walk goes the same way');
assert.deepStrictEqual(walk(to, from), first.slice().reverse(), 'and home by it');
assert.strictEqual(w.footways.size, 1, 'both by the ways already kept');
const near = at(8, 5),
  second = walk(near, to);
assert.ok(joinedUp(second), 'a way of two parts has no gap');
assert.deepStrictEqual([tileOf(second[0]), second[second.length - 1]], [near, end], 'from its own start to the end');
const met = second.findIndex((c) => first.includes(c));
assert.ok(met > 0 && met < second.length / 2, `another walk soon meets the way: after ${met} of ${second.length}`);
assert.deepStrictEqual(second.slice(met), first.slice(first.indexOf(second[met])), 'and follows it to the end');

// ---- given up ----
const field = findRoute(w, from, to)[5];
w.dev[field] = 1;
w.shut ??= new Uint8Array(w.N);
w.shut[field] = 1;
const round = walk(from, to),
  deep = round.filter((c) => tileOf(c) === field && N.EDGE[c - field * 49] * w.HW >= F.SMALL.strip);
assert.ok(joinedUp(round));
assert.strictEqual(deep.length, 0, 'a crop grown over the way: the walk goes round it');
assert.deepStrictEqual(walk(from, to), round, 'and that is the way kept');
for (let d = 1; d < W.FOOTWAYS.days; d++) W.ageFootways(w);
assert.strictEqual(w.footways.size, 1, 'kept until its last day');
W.ageFootways(w);
assert.strictEqual(w.footways.size, 0, 'then let go');

// ---- in play ----
const st = probe.state();
Sim.advance(st, 24 * 3);
const u = st.w;
assert.ok(u.footways.size > 0, 'pawns have walked');
let hexes = 0;
for (const [e, { next }] of u.footways) {
  const ok = new Set([e]); // the small hexes known to lead to the end
  for (const c of next.keys()) {
    const way = new Set();
    let x = c;
    while (x !== undefined && !ok.has(x)) {
      assert.ok(!way.has(x), `the ways to ${e} run in a ring at ${x}`);
      way.add(x);
      x = next.get(x);
    }
    if (x !== undefined) for (const y of way) ok.add(y); // else a way given up further on
  }
  hexes += next.size;
}
const again = load(probe.world(), JSON.parse(JSON.stringify(save(st))));
assert.deepStrictEqual(again.w.footways, u.footways, 'a loaded game keeps them');
for (const s of [st, again]) Sim.advance(s, 24 * 2);
const where = (s) => s.agents.map((a) => [a.id, a.x, a.y]);
assert.deepStrictEqual(where(again), where(st), 'and its pawns walk as they would have');
assert.deepStrictEqual(again.w.footways, u.footways, 'by the same ways');
console.log(
  `footways ok: joined after ${met} of ${second.length} small hexes; ${u.footways.size} places in play, ${hexes} hexes`,
);
