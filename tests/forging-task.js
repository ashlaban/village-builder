// @suite integration
// Forging as a task of the plan (Kim, 28 Dec 2026: "The player should be able to just make the smithing goods if they want"): the head of
// a household with a smithy of its own orders n of a tool or of the iron pot, though nobody wants one; its smith makes them of its own iron
// and charcoal, each counted on its own task, and the pieces lie in the store. It waits while a stuff is short, and is refused with no smithy.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  K = VB['sim/kinds'],
  Iron = VB['sim/ironwork'],
  Forging = VB['sim/forging'],
  Workmanship = VB['sim/workmanship'],
  Stores = VB['sim/stores'];
const { island } = require('./lib/probe.js');
const { checkState } = require('./lib/invariants.js');
const assert = require('assert');
const st = Sim.seed(island(7), 7, 'solo', null, {});
const id = st.households[0].holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const hh = st.households[st.pawns[id].household],
  f = st.farmsteads[hh.farmstead];
Sim.advance(st, Sim.DAY);
assert.match(K.goalWhy(st, id, 'forging', f.house), /no smithy/, 'no smithy, no forging');
assert.strictEqual(Forging.forgingView(st, hh.id), null);
VB['sim/facilityrecords'].seedOn(st, f, 'smithy');
assert.strictEqual(K.goalWhy(st, id, 'forging', f.house), null, 'forging at the smithy');
const add = (what, n) => Sim.plan(st, id, 'add', { forging: f.house, what, n }),
  tasks = () => Sim.planView(st, id).tasks.filter((t) => t.kind === 'forging'),
  held = (g) => Stores.heldOf(hh, g),
  play = (days, until) => {
    for (let h = 0; h < 24 * days && !until(); h++) Sim.advance(st, 1);
    return until();
  };
assert.match(String(add('sword', 1)), /name what to forge/);
assert.match(String(add('axe', 21)), /1 to 20/);
Stores.put(st, hh, 'charcoal', 20, 'start');
Stores.put(st, hh, 'metal/iron', 3, 'start');
const skill = Workmanship.skillFor(st, id, 'smithing'),
  iron = held('metal/iron'),
  was = { axe: held('tool/axe'), sickle: held('tool/sickle') };
assert.strictEqual(add('axe', 3), true);
assert.strictEqual(add('sickle', 1), true, 'another tool beside it');
assert.match(String(add('axe', 2)), /already planned/);
assert(
  play(8, () => !tasks().length),
  'forged within 8 days',
);
assert.strictEqual(Sim.planView(st, id).last.which, 'forged');
assert.deepStrictEqual([held('tool/axe') - was.axe, held('tool/sickle') - was.sickle], [3, 1], 'they lie in the store');
assert(Math.abs(iron - held('metal/iron') - 4 * Iron.takesOf('axe')) < 0.15, 'of its own iron');
assert(Workmanship.skillFor(st, id, 'smithing') > skill, 'and the smith is the better for it');
// with no iron left it waits, and says what for; the iron home, it goes on
Stores.take(st, hh, 'metal/iron', held('metal/iron'), 'forge');
assert.strictEqual(add('ironpot', 1), true);
Sim.advance(st, 24);
assert.match(JSON.stringify(tasks()[0].waits), /waits for iron/);
assert.strictEqual(Forging.forgingView(st, hh.id).wares.find((x) => x.what === 'ironpot').lacks, 'metal/iron');
Stores.put(st, hh, 'metal/iron', 2, 'start');
const pots = held('cookpot/iron');
assert(
  play(8, () => !tasks().length),
  'the pot is made',
);
assert.strictEqual(held('cookpot/iron') - pots, 1);
assert.deepStrictEqual(checkState(st), []);
console.log('forging-task ok');
