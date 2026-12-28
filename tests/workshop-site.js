// @suite integration
// A workshop begun (Kim, 28 Dec 2026): its stone, clay and iron are laid at its site at once, out of the store, so that no other work
// uses them; it shows in the Projects plan mode with the hours left; given up, what lies there goes home; built, nothing lies there. On a
// tiny world, a household planned by hand.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Stores = VB['sim/stores'],
  Projects = VB['sim/projects'],
  Records = VB['sim/facilityrecords'],
  Plans = VB['sim/projectplans'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const assert = require('assert');
const st = tinyState(tinyWorld(Array.from({ length: 14 }, () => '.'.repeat(26))), [{ at: [8, 7], farms: 1 }], {
    seed: 4,
    still: true,
  }),
  hh = st.households[st.liveHouseholds[0]],
  f = st.farmsteads[hh.farmstead],
  id = hh.holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
Sim.advance(st, Sim.DAY);
for (const g of ['stone', 'metal/iron', 'clay']) Stores.take(st, hh, g, Stores.heldOf(hh, g), 'build');
hh.tools = undefined; // sound: the iron for their mending is kept back
const iron = VB['sim/ironwork'].mendingNeed(st, hh) + 2,
  held = () => ['stone/granite', 'stone/sandstone', 'metal/iron'].map((g) => +Stores.heldOf(hh, g).toFixed(6));
const full = [2, 3, +iron.toFixed(6)];
['stone/granite', 'stone/sandstone', 'metal/iron'].forEach((g, i) => Stores.put(st, hh, g, full[i], 'start'));
const plan = () => Projects.projectsOf(st, 'household', hh.id).find((p) => p.what === 'smithy'),
  begin = () =>
    Sim.command(st, { actor: id, verb: 'project', target: hh.id, args: { what: 'smithy' }, source: 'player' });
assert.strictEqual(begin(), true);
const spent = plan().steps.reduce((n, s) => n + s.spends.stone, 0);
assert.strictEqual(Stores.heldOf(hh, 'stone'), 5 - spent, 'its stone is out of the store');
assert.strictEqual(plan().laid['stone/granite'], 2, 'the common stone first');
assert.strictEqual(plan().laid['metal/iron'], VB['sim/ironwork'].SMITHY.iron);
assert.strictEqual(Stores.reserved(st, hh, 'metal/iron'), 0, 'nothing is held back for it any more');
assert.deepStrictEqual(checkState(st), []);
// given up, all of it goes home, each stone by its kind
Plans.drop(st, plan());
assert.deepStrictEqual(held(), full);
// begun again, with every load of iron and stone left used for something else: it stands, and is built
assert.strictEqual(begin(), true);
for (const g of ['stone', 'metal/iron']) Stores.take(st, hh, g, Stores.heldOf(hh, g), 'build');
const row = () => Sim.projectsView(st, id).projects.filter((P) => P.kind === 'shop'),
  left = () => row()[0].steps.reduce((n, s) => n + s.hours, 0),
  all = left();
assert.strictEqual(row().length, 1);
assert.strictEqual(row()[0].name, 'smithy');
assert.strictEqual(
  all,
  plan().steps.reduce((n, s) => n + s.hours, 0),
  'all its hours are left',
);
// planned by hand, nobody works at it before it is in the plan
Sim.advance(st, 24);
assert.strictEqual(left(), all);
assert.strictEqual(Sim.plan(st, id, 'add', { key: row()[0].todo }), true);
assert.strictEqual(row()[0].todo, null, 'in the plan');
assert.strictEqual(row().length, 1, 'shown once');
let less = false;
for (let h = 0; h < 24 * 40 && plan(); h++) {
  Sim.advance(st, 1);
  if (plan() && left() < all - 1) less = true;
}
assert(less, 'fewer hours are left as it is worked at');
assert(Records.standing(st, f, 'smithy'), 'the smithy stands');
assert.strictEqual(row().length, 0, 'and is no project any more');
assert.deepStrictEqual(checkState(st), []);
console.log('workshop-site ok');
