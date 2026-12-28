// @suite integration
// Stone as a task of the plan (Kim, 28 Dec 2026: "Stone should be ordered in batches, as is timber"): the head of a household planned by
// hand orders n loads on a stony meadow tile or a rock, and a member brings them home a trip at a time, each counted on the task, which
// ends 'gathered'; from a tile picked bare before that it goes on at the nearest place with more, and ends 'gone' where there is none. On a tiny world.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  K = VB['sim/kinds'],
  Bld = VB['sim/building'],
  Stores = VB['sim/stores'],
  { BUILD } = VB['sim/rules'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { bfs } = VB['sim/hex'],
  { walkable } = VB['sim/walking'];
const assert = require('assert');
// meadow, with hills to the east
const rows = Array.from({ length: 14 }, () => '.'.repeat(16) + '^'.repeat(10));
const st = tinyState(tinyWorld(rows, { stones: 40 }), [{ at: [8, 7], farms: 1 }], { seed: 4, still: true }),
  w = st.w,
  hh = st.households[st.liveHouseholds[0]],
  f = st.farmsteads[hh.farmstead],
  id = hh.holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
Sim.advance(st, Sim.DAY);
const near = [...bfs(w, f.house, BUILD.stoneReach + 6, walkable(w)).dist.keys()],
  why = (t) => K.goalWhy(st, id, 'stones', t),
  meadow = near.find((t) => t !== f.house && Bld.stoneKind(w, t) === 'pick' && /too few/.test(why(t) || '')),
  rock = near.find((t) => Bld.stoneKind(w, t) === 'quarry' && why(t) === null);
assert(meadow !== undefined && rock !== undefined, 'a meadow with too few stones, and rock in reach');
assert.match(why(near.find((t) => Bld.stoneKind(w, t) === 'quarry' && why(t))) || 'beyond', /beyond|long/);
const task = () => Sim.planView(st, id).tasks.find((t) => t.kind === 'stones'),
  held = () => Stores.heldOf(hh, 'stone');
// orders n loads at tile t and plays until the task is over: how it ended, and the loads it brought
function order(t, n) {
  const was = held();
  assert.strictEqual(Sim.plan(st, id, 'add', { stones: t, n }), true);
  assert(task(), 'in the plan');
  for (let h = 0; h < 24 * 14 && task(); h++) Sim.advance(st, 1);
  assert(!task(), 'over within 14 days');
  return [Sim.planView(st, id).last.which, held() - was];
}
assert.match(String(Sim.plan(st, id, 'add', { stones: rock, n: 21 })), /1 to 20/);
assert.deepStrictEqual(order(rock, 4), ['gathered', 4], 'four loads quarried');
w.stones[meadow] = 200;
assert.deepStrictEqual(order(meadow, 3), ['gathered', 3], 'three loads picked');
assert.strictEqual(w.stones[meadow], 125, 'and off the tile');
assert.strictEqual(Bld.stoneLies(w, meadow), 2);
assert.deepStrictEqual(order(meadow, 4), ['gathered', 4], 'picked bare after two, it goes on at the rock');
assert.strictEqual(Bld.stoneLies(w, meadow), 0);
w.stones[meadow] = 125;
{
  const { quarryOn } = BUILD,
    B = VB['world/biomes'].B;
  for (let t = 0; t < w.biome.length; t++) if (quarryOn[w.biome[t]] !== undefined) w.biome[t] = B.BEACH;
}
assert.deepStrictEqual(order(meadow, 6), ['gone', 2], 'with no other place, the two that lay there are home');
assert.match(why(meadow), /too few/);
assert.deepStrictEqual(checkState(st), []);
console.log('stones-task ok');
