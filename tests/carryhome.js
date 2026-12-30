// @suite integration
// Carrying home what lies on a tile (Kim, 30 Dec 2026; sim/carryhome): a household planned by hand orders it at the tile, and its hands
// bring home all that lies there, of every kind, and nothing of the same kind lying elsewhere; the task then leaves the plan. A tile with
// nothing of the household's, or a neighbour's things only, takes no such task. On a tiny world.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  K = VB['sim/kinds'],
  Lying = VB['sim/lying'],
  Stores = VB['sim/stores'],
  { TRAVEL } = VB['sim/rules'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { bfs } = VB['sim/hex'],
  { walkable } = VB['sim/walking'];
const assert = require('assert');
const st = tinyState(tinyWorld(Array.from({ length: 14 }, () => '.'.repeat(22))), [{ at: [8, 7], farms: 2 }], {
    seed: 4,
    still: true,
  }),
  [hh, other] = st.liveHouseholds.map((i) => st.households[i]),
  f = st.farmsteads[hh.farmstead],
  id = hh.holder,
  own = { type: 'household', id: hh.id };
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
Sim.advance(st, Sim.DAY);
const at = (d) => [...bfs(st.w, f.house, 8, walkable(st.w)).dist].filter(([, x]) => x === d).map(([t]) => t),
  a = at(3)[0],
  b = at(4).at(-1),
  c = at(5)[0],
  why = (t) => K.goalWhy(st, id, 'carryhome', t);
Lying.leave(st, 'leftTimber', 2 * TRAVEL.load, b, own); // first in the list, and not asked for
Lying.leave(st, 'leftTimber', 2 * TRAVEL.load, a, own);
Lying.leaveGoods(st, { good: 'pot' }, 2, a, own);
Lying.leave(st, 'leftTimber', TRAVEL.load, c, { type: 'household', id: other.id });
assert.strictEqual(why(a), null);
assert.match(String(why(c)), /nothing of the household/);
assert.match(String(why(at(2)[0])), /nothing of the household/);
const wood = Stores.heldOf(hh, 'wood'),
  pots = Stores.heldOf(hh, 'pot'),
  task = () => Sim.planView(st, id).tasks.find((t) => t.kind === 'carryhome');
assert.strictEqual(Sim.plan(st, id, 'add', { carryhome: a }), true);
assert(task(), 'in the plan');
let hours = 0;
for (; hours < 24 * 6 && task(); hours++) Sim.advance(st, 1);
assert(!task(), 'over within six days');
assert.deepStrictEqual(Lying.fetchable(st, own, a), [], 'nothing lies there any more');
assert.strictEqual(Lying.amountAt(st, b, 'leftTimber', own), 2 * TRAVEL.load, 'the timber elsewhere still lies');
assert.strictEqual(Stores.heldOf(hh, 'pot'), pots + 2, 'the pots are home');
assert(Stores.heldOf(hh, 'wood') > wood, 'and the timber');
assert.deepStrictEqual(checkState(st), []);
console.log(`carryhome ok: home after ${hours} hours`);
