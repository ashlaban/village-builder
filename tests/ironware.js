// @suite integration
// Ironware (VB-2416, sim/ironware; Kim, 28 Dec 2026): a head that builds with it has a lot made or ordered, built in as it raises a house or
// an outbuilding; the stages not begun take a fifth less work and the building wears a quarter slower. Nobody needs it, and it goes home
// from a building given up.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Ironware = VB['sim/ironware'],
  Records = VB['sim/facilityrecords'],
  Projects = VB['sim/projects'],
  Targets = VB['sim/targets'],
  Stores = VB['sim/stores'],
  House = VB['sim/house'],
  Iron = VB['sim/ironwork'];
const { island } = require('./lib/probe.js');
const { checkState } = require('./lib/invariants.js');
const assert = require('assert');
const near = (a, b, m) => assert(Math.abs(a - b) < 1e-9, `${m}: ${a} and ${b}`);
const st = Sim.seed(island(1), 1, 'populous');
const id = st.households.find((x) => x.farmstead !== null).holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
const hh = st.households[st.pawns[id].household],
  f = st.farmsteads[hh.farmstead];
Sim.advance(st, Sim.DAY);
const begin = (what) =>
    VB['sim/projectplans'].makeProject(st, 'household', hh.id, {
      what,
      ...VB['sim/makings'].MAKINGS[what].begin(st, hh, f),
    }),
  held = () => Stores.heldOf(hh, 'ironware'),
  hours = (p) => p.steps.map((s) => s.hours),
  lots = (n) => Stores.put(st, hh, 'ironware', n, 'start');
for (const kind of ['barn', 'byre', 'storehouse']) Records.raze(st, f, kind);
f.rung = null;
House.newHouse(st, f);

// --- a head's choice: none wanted till it says so, then one lot for a barn
const barn = begin('barn');
Records.foundOn(st, 'barn', f, barn);
assert.strictEqual(Targets.need(st, hh, 'ironware'), 0, 'a player that has not said so wants none');
lots(1);
Ironware.buildIn(st, hh);
assert.strictEqual(held(), 1, 'nor is it built in unasked');
const plain = hours(barn);
assert.strictEqual(Sim.head(st, id, 'fitIronware', { on: true }), true);
assert.strictEqual(held(), 0, 'built in at once');
assert.strictEqual(barn.ironware, 1);
plain.forEach((h, i) => near(barn.steps[i].hours, h * 0.8, 'a fifth less work'));
assert.strictEqual(Targets.need(st, hh, 'ironware'), 0, 'and wants no more');

// --- given up, it goes home
VB['sim/projectplans'].drop(st, barn);
assert.strictEqual(held(), 1, 'home again');

// --- a stage begun keeps its hours; the building stands and wears a quarter slower
const again = begin('barn');
Records.foundOn(st, 'barn', f, again);
again.steps[0].done = 1;
Ironware.buildIn(st, hh);
near(again.steps[0].hours, plain[0], 'a stage begun');
near(again.steps[1].hours, plain[1] * 0.8, 'the next');
const wear = Records.wearing(Records.ofFarm(st, f, 'barn'));
while (Projects.projectsOf(st, 'household', hh.id).includes(again)) {
  Records.raiseOn(st, again);
  VB['sim/events'].emit(st, 'stepDone', { type: 'household', id: hh.id, plan: again });
}
const stands = Records.standing(st, f, 'barn');
near(Records.wearing(stands), wear * 0.75, 'the wear');
assert.strictEqual(held(), 0, 'its ironware is in it');
Records.fallIn(st, stands);
near(Records.wearing(stands), wear, 'gone when it falls in');

// --- a farmhouse: the house wears slower, till it is built anew
const year = () => {
  const at = st.t,
    c = House.houseCondition(st, f);
  st.t += VB['sim/rules'].YEAR;
  const w = c - House.houseCondition(st, f);
  st.t = at;
  return w;
};
const before = year();
lots(1);
const house = begin('timberhouse');
Ironware.buildIn(st, hh);
assert.strictEqual(house.ironware, 1);
House.newHouse(st, f);
for (let i = 0; i < 2; i++) VB['sim/events'].emit(st, 'stepDone', { type: 'household', id: hh.id, plan: house });
near(year(), before * 0.75, "the house's wear");
House.newHouse(st, f);
near(year(), before, 'built anew without');

// --- the lots by the work: a great house takes six
assert.strictEqual(Ironware.lotsOf({ steps: VB['sim/greathouse'].hallSteps(f.house) }), 6);

// --- the smith: at its own smithy it makes what it lacks, of a quarter of a bloom
const own = begin('byre');
Records.foundOn(st, 'byre', f, own);
Records.seedOn(st, f, 'smithy');
Stores.put(st, hh, 'charcoal', 5, 'start');
Stores.put(st, hh, 'metal/iron', 3, 'start');
assert.strictEqual(Targets.need(st, hh, 'ironware'), 1);
const iron = Stores.heldOf(hh, 'metal/iron');
assert.strictEqual(Ironware.made(st, hh), 1);
near(iron - Stores.heldOf(hh, 'metal/iron'), Ironware.IRONWARE.iron, 'its iron');
assert(Iron.quote(2, 'metal/iron', 0.25).work > 0);

// --- a head left to itself weighs it: a farmhouse's work pays for a lot, and it is asked for
Sim.setAuto(st, id, true);
assert(Ironware.worthIn(st, { ...own, what: 'timberhouse', steps: house.steps }) > 9);
assert.deepStrictEqual(checkState(st), []);
console.log('ironware ok');
