// @suite fast
// The head's choice of its felling tile (pawn controller step 4c; sim/woodpick pickWood): of the village's wood, the tile whose walk it
// reckons shortest; the best head nearly always the nearest, a poor one further off more often, never a tile without trees; -1 with
// no wood.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { pickWood } = VB['sim/woodpick'],
  { woodTiles } = VB['sim/forest'],
  { crow } = VB['sim/routes'];
const { tinyWorld } = require('./lib/tiny.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = Sim.seed(tinyWorld(rows), 7, 'founders');
const v = st.villages[0],
  from = st.farmsteads[0].house,
  ts = woodTiles(st, v);
assert.ok(ts.length > 3 && from >= 0, 'a village with wood and a house');
const walk = (t) => crow(st, from, t),
  least = Math.min(...ts.map(walk));
// how often a head of the given skill picks a tile at the shortest walk, of 200 picks
const nearest = (skill) => {
  let n = 0;
  for (let i = 0; i < 200; i++) {
    const t = pickWood(st, v, from, skill);
    assert.ok(ts.includes(t), `a tile of the wood: ${t}`);
    if (walk(t) <= least + 1e-9) n++;
  }
  return n;
};
const best = nearest(1),
  worst = nearest(0);
assert.ok(best >= worst, `the best head picks the nearest at least as often as the worst: ${best} vs ${worst}`);
assert.ok(best >= 100, `the best head picks the nearest tile most often: ${best} of 200`);
// under the best head, never a tile further than its doubt (a tenth either way) lets the nearest look
for (let i = 0; i < 100; i++) {
  const t = pickWood(st, v, from, 1);
  assert.ok(
    walk(t) <= least * (1.1 / 0.9) + 1e-9,
    `the best head's doubt is a tenth either way: ${walk(t)} vs ${least}`,
  );
}
// no wood: -1
const bare = structuredClone(st);
for (const t of woodTiles(bare, bare.villages[0])) bare.w.trees[t] = 0;
assert.strictEqual(pickWood(bare, bare.villages[0], from, 1), -1, 'no wood, no tile');
console.log(`pickwood ok: the nearest of ${ts.length} tiles ${best}/200 by the best head, ${worst}/200 by the worst`);
