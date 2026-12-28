// @suite integration
// Ironware at home (VB-2418, sim/homeset, sim/ironware; Kim, 28 Dec 2026): a lot at home is put to use where none is; the hearth burns a
// tenth less and a twentieth of the illnesses are spared, for ten years; then it is worn out and the next is wanted.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Ironware = VB['sim/ironware'],
  Homeset = VB['sim/homeset'],
  House = VB['sim/house'],
  Rules = VB['sim/registry'],
  Stores = VB['sim/stores'],
  Targets = VB['sim/targets'],
  { YEAR } = VB['sim/rules'];
const { island } = require('./lib/probe.js');
const { checkState } = require('./lib/invariants.js');
const assert = require('assert');
const near = (a, b, m) => assert(Math.abs(a - b) < 1e-9, `${m}: ${a} and ${b}`);
const GOOD = 'ironware';
const st = Sim.seed(island(1), 1, 'populous');
Sim.advance(st, Sim.DAY);
const hh = st.households.find(
    (x) => !x.dissolved && x.farmstead !== null && !Ironware.wanted(st, x) && Ironware.wantsSet(st, x),
  ),
  p = st.pawns[hh.holder],
  held = () => Stores.heldOf(hh, GOOD),
  sick = () => Rules.value(st, 'illness.incidence', p),
  dies = () => Rules.value(st, 'death.hazard', p);
Stores.take(st, hh, GOOD, held(), 'build');
Homeset.settle(st, hh);
assert.strictEqual(Targets.need(st, hh, GOOD), 1, 'one is wanted for the home');
const before = [House.fireOf(st, hh), House.burnToday(st, hh), sick(), dies()];

// --- put to use: it stays a lot of the store, held for the home
Stores.put(st, hh, GOOD, 2, 'start');
Ironware.fitHome(st, hh);
assert(Homeset.inUse(st, hh));
assert.strictEqual(held(), 2);
assert.strictEqual(Ironware.ironwareView(st, hh.id).held, 1, 'one beside the set in use');
assert.strictEqual(Targets.need(st, hh, GOOD), 1, 'no second is wanted');
near(House.fireOf(st, hh), before[0] * 0.9, 'the fire');
near(House.burnToday(st, hh), before[1] * 0.9, "the day's firewood");
near(sick(), before[2] * 0.95, 'the illnesses that pass');
near(dies() / before[3], 0.95, 'and those that kill');
assert.deepStrictEqual(checkState(st), []);

// --- a building takes the other one, never the set
const f = st.farmsteads[hh.farmstead];
hh.fitsIron = true;
VB['sim/projectplans'].makeProject(st, 'household', hh.id, {
  what: 'timberhouse',
  steps: [{ kind: 'timberframe', place: f.house, hours: 100 }],
});
Ironware.buildIn(st, hh);
assert.strictEqual(held(), 1);
VB['sim/projectplans'].makeProject(st, 'household', hh.id, {
  what: 'rebuild',
  steps: [{ kind: 'rebuildwalls', place: f.house, hours: 100 }],
});
Ironware.buildIn(st, hh);
assert.strictEqual(held(), 1, 'the set stays at home');

// --- worn out: gone from the store, its good with it, and the next put to use; one given away is no longer in use
const { t } = st;
hh.ironset.end = t; // its ten years over
assert(!Homeset.inUse(st, hh));
near(House.fireOf(st, hh), before[0], 'the fire as before');
Stores.put(st, hh, GOOD, 1, 'start');
hh.ironset.end = t;
Ironware.fitHome(st, hh);
assert.strictEqual(held(), 1, 'the worn one is gone');
near(Homeset.left(st, hh), 10 * YEAR, 'the next begins its years');
Stores.take(st, hh, GOOD, 1, 'build');
assert(!Homeset.inUse(st, hh));
Homeset.settle(st, hh);
assert.strictEqual(hh.ironset, undefined);
assert.deepStrictEqual(checkState(st), []);
console.log('homeset ok');
