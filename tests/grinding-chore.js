// @suite integration
// Grinding as a standing chore (Kim, 11 Dec 2026): in a hand-planned household's routine, its grinding (at the quern, or the trip to the
// mill: one routine kind, sim/steps routineCovers) is planned work, not a suggestion, and flour is ground. And the food a household holds
// counts its grain as the pot makes it: a ration a unit with a quern (or a mill in reach), 1 / ECON.unground of one without.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Stores = VB['sim/stores'],
  { foodSum, FOOD } = VB['sim/foodneed'];
const { island } = require('./lib/probe.js');
const assert = require('assert');
const st = Sim.seed(island(7), 7, 'solo', null, {});
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const hh = st.households[st.pawns[id].household];
Sim.advance(st, Sim.DAY);
Stores.put(st, hh, 'grain/barley', 100, 'start');
// the grain counted as the pot makes it
assert(VB['sim/quern'].quernOf(st, hh), 'the settler has a quern');
const withQuern = foodSum(st, hh, FOOD.grain);
assert(Math.abs(withQuern - Stores.grainOf(hh)) < 1e-9, `with a quern a ration a unit: ${withQuern}`);
const q = hh.quern;
hh.quern = null;
const without = foodSum(st, hh, FOOD.grain);
assert(
  Math.abs(without - Stores.grainOf(hh) / VB['sim/rules'].ECON.unground) < 1e-9,
  `without one, as grain cooked whole: ${without}`,
);
hh.quern = q;
// the routine with grinding in it: planned work
Stores.take(st, hh, 'flour', Stores.heldOf(hh, 'flour'), 'grind');
assert.strictEqual(Sim.plan(st, id, 'routine', { kinds: ['water', 'cook', 'grind'] }), true);
const flour0 = Stores.heldOf(hh, 'flour');
let suggested = false;
for (let h = 0; h < 24 * 2; h++) {
  Sim.advance(st, 1);
  const j = st.jobs.get(`grind:h${hh.id}`);
  if (j && j.suggested) suggested = true;
}
assert(!suggested, 'grinding in the routine is planned work, not a suggestion');
assert(Stores.heldOf(hh, 'flour') > flour0, `flour ground: ${flour0} -> ${Stores.heldOf(hh, 'flour')}`);
console.log(
  `grinding-chore: grain ${withQuern.toFixed(1)} with a quern, ${without.toFixed(1)} without; flour ${Stores.heldOf(hh, 'flour').toFixed(1)}`,
);
