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
  over = round.filter((c) => tileOf(c) === field);
assert.ok(joinedUp(round));
assert.ok(over.length >= 7, `a crop grown over the way: the walk goes on through it: ${over.length} small hexes`);
assert.deepStrictEqual(walk(from, to), round, 'and that is the way kept');
w.biome[field] = VB['world/biomes'].B.FOREST; // ground grown dear: the way kept over it holds no longer
if (w.veg) w.veg[field] = VB['world/terrain'].VEG.WOOD;
w.dev[field] = 0;
const aside = walk(from, to);
assert.ok(joinedUp(aside));
assert.ok(
  aside.filter((c) => tileOf(c) === field).length < over.length / 2,
  'a wood grown over the way: the walk goes round it',
);
assert.deepStrictEqual(walk(from, to), aside, 'and that is the way kept now');
for (let d = 1; d < W.FOOTWAYS.days; d++) W.ageFootways(w);
assert.strictEqual(w.footways.size, 1, 'kept until its last day');
W.ageFootways(w);
assert.strictEqual(w.footways.size, 0, 'then let go');

// ---- the searches' queue ----
{
  const q = S.Buckets,
    keys = Array.from({ length: 5000 }, (_, k) => ((k * 7919) % 4001) / 13 + (k % 3) * 60); // past its first room, in no order
  q.clear();
  keys.forEach((key, e) => q.push(key, e));
  let last = -1;
  for (let n = keys.length; n > 0; n--) {
    assert.strictEqual(q.size(), n);
    const least = q.least(),
      key = keys[q.pop()];
    assert.ok(
      least >= last && key >= least && key < least + 1 / 16,
      `the least first, to a bucket's width: ${key} at ${least}`,
    );
    last = least;
  }
  q.push(3, 1);
  q.push(1, 2); // a key below the last taken is taken next
  assert.deepStrictEqual([q.pop(), q.pop(), q.size()], [2, 1, 0]);
  q.push(9, 5);
  q.clear();
  q.push(2, 7);
  assert.deepStrictEqual([q.size(), q.pop()], [1, 7], 'cleared, nothing of before is left');
}

// ---- a long walk, in stretches ----
{
  const v = tinyState(tinyWorld(Array(15).fill('.'.repeat(40))), [{ at: [2, 12], farms: 1 }]).w,
    G = VB['world/groups'],
    { axialOf } = VB['world/grid'],
    mid = (t) => G.seat(axialOf(v, t), Math.floor(t / v.COLS)) === 0,
    a = 7 * v.COLS + 2,
    b = 7 * v.COLS + 37,
    p = findRoute(v, a, b),
    turns = p.slice(W.FOOTWAYS.rest, -W.FOOTWAYS.rest).filter(mid),
    long = S.wayOver(v, p, v.hx[a], v.hy[a], v.hx[b], v.hy[b]),
    beside = (cells) => cells.every((c, k) => !k || [0, 1, 2, 3, 4, 5].some((d) => N.beside(v, cells[k - 1], d) === c));
  assert.ok(
    p.length > W.FOOTWAYS.stretch + W.FOOTWAYS.rest && turns.length > 0,
    'a walk longer than a stretch, by a middle tile',
  );
  assert.ok(beside(long), 'the stretches are joined with no gap');
  assert.deepStrictEqual(
    [long[0], long[long.length - 1]],
    [a * 49, b * 49].map((c) => N.cellAt(v, c / 49, v.hx[c / 49], v.hy[c / 49])),
  );
  for (const t of turns)
    assert.ok(
      long.some((c) => Math.floor(c / 49) === t),
      `it goes through tile ${t}`,
    );
  assert.strictEqual(new Set(long).size, long.length, 'and over no small hex twice');
  assert.ok(v.footways.size > 1, 'and the ways to each stretch end are kept');
  const before = VB.count.smallExpand;
  assert.deepStrictEqual(S.wayOver(v, p, v.hx[a], v.hy[a], v.hx[b], v.hy[b]), long, 'the same walk goes the same way');
  assert.ok(VB.count.smallExpand - before <= 2 * v.footways.size, 'by the ways kept, with next to no search');
}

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
