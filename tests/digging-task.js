// @suite integration
// Digging as a task of the plan (Kim, 14 Dec 2026: "Fix it!", the Dig act on any tile with clay, bog iron or peat): a hand-planned
// household's head adds "dig 2 loads" at the nearest deposit it may dig; a member digs there and carries each load home, counted on
// the task, which ends 'dug' with the loads in the store and the tile 2 loads lower, though the household's own want (DIG.stock) is met.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  K = VB['sim/kinds'],
  Dig = VB['sim/dig'];
const { island } = require('./lib/probe.js');
const assert = require('assert');
const { bfs } = VB['sim/hex'];
const st = Sim.seed(island(3), 3, 'solo', null, {}); // seed 3 (7 until lakes stood at their own level, 20 Dec 2026)
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const hh = st.households[st.pawns[id].household],
  f = st.farmsteads[hh.farmstead];
Sim.advance(st, Sim.DAY);
let tile = -1;
for (const [t] of bfs(st.w, f.house, Dig.DIG.reach, () => true).dist)
  if (['clay', 'ore/bog'].includes(Dig.goodOf(st.w, t)) && K.goalWhy(st, id, 'digging', t) === null) {
    tile = t;
    break;
  }
assert(tile >= 0, 'a deposit of clay or bog iron to dig within reach');
assert.notStrictEqual(K.goalWhy(st, id, 'digging', f.house), null, 'nothing to dig at the house');
const good = Dig.goodOf(st.w, tile),
  held0 = VB['sim/stores'].heldOf(hh, good),
  left0 = Dig.left(st, tile);
// the household's own want met, so only the task digs
VB['sim/stores'].dug(st, hh, good, Math.max(0, Dig.DIG.stock - held0));
const held1 = VB['sim/stores'].heldOf(hh, good);
assert.strictEqual(Sim.plan(st, id, 'add', { digging: tile, n: 2 }), true);
const task = () => Sim.planView(st, id).tasks.find((t) => t.kind === 'digging');
assert(task(), 'the digging task is in the plan');
for (let h = 0; h < 24 * 8 && task(); h++) Sim.advance(st, 1);
const P = Sim.planView(st, id);
assert(!task(), 'the digging task ended within 8 days');
assert.strictEqual(P.last && P.last.which, 'dug', `it ended dug: ${JSON.stringify(P.last)}`);
assert.strictEqual(VB['sim/stores'].heldOf(hh, good), held1 + 2, `2 loads of ${good} home`);
assert.strictEqual(Dig.left(st, tile), left0 - 2, 'the tile 2 loads lower');
// a rock ore's trip burns firewood (MINE): with none free its task waits, says why and asks for no trip; with some home it is posted
{
  const { DEPOSIT } = VB['world/geology'],
    Stores = VB['sim/stores'],
    was = [st.w.deposit[tile], st.w.depositLeft[tile]];
  st.w.deposit[tile] = DEPOSIT.TIN;
  st.w.depositLeft[tile] = 5;
  assert.strictEqual(Sim.plan(st, id, 'add', { digging: tile, n: 1 }), true);
  const keys = () => {
    const out = [];
    K.KINDS.dig.available(st, hh, f, VB['sim/rules'].cal(st.t), (key) => out.push(key));
    return out.filter((k) => k === `dig:h${hh.id}:${tile}`).length;
  };
  const G = K.GOALS.digging,
    t = task(),
    asks = () => G.ask(st, hh.id, { ...t, site: tile });
  for (const k of [...st.jobs.keys()]) if (k === `dig:h${hh.id}:${tile}`) st.jobs.delete(k);
  Stores.take(st, hh, 'wood', Stores.heldOf(hh, 'wood'), 'burn');
  assert.strictEqual(keys(), 0, 'no firewood: no trip, which would bring nothing');
  assert(!asks(), 'and none asked for');
  assert.deepStrictEqual(G.hold(st, hh.id, G.at(st, hh.id, tile)), ['firewood'], 'it says what it waits for');
  Stores.put(st, hh, 'wood', 20 + Stores.reserved(st, hh, 'wood'), 'cutting');
  assert(keys() === 1 && asks(), 'firewood home: the trip is posted');
  assert.strictEqual(G.hold(st, hh.id, G.at(st, hh.id, tile)), null);
  [st.w.deposit[tile], st.w.depositLeft[tile]] = was;
}
console.log(`digging-task: dig 2 loads of ${good} at ${tile} ended dug`);
