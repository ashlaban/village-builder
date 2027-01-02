// @suite integration
// The level health heals to (sim/living; Kim, 2 Jan 2027: health follows how people live): what each lack takes of it, that it goes there
// over a season and never at once, that health stops at it, and that a journey leaves it where it stands. Every number from the table.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { LIVING, aimOf, levelOf, livingView, eats, settle } = VB['sim/living'],
  { feedHousehold, updateHealth, ate } = VB['sim/hunger'],
  Water = VB['sim/water'],
  House = VB['sim/house'],
  Dress = VB['sim/dress'],
  Stores = VB['sim/stores'];
const { island } = require('./lib/probe.js');
const { checkState } = require('./lib/invariants.js');
const near = (a, b, m) => assert(Math.abs(a - b) < 1e-9, `${m}: ${a} and ${b}`);

const st = Sim.seed(island(7), 7, 'founders');
Sim.advance(st, Sim.DAY);
const hh = st.households[0],
  f = st.farmsteads[hh.farmstead],
  p = st.pawns[hh.holder];
// each lack by itself, off the best life this farm's water allows
const best = () => {
  hh.fare = 0;
  hh.cold = 0;
  p.hunger = 0;
  p.dress = { worth: 1, at: st.t, grade: 1 };
};
best();
assert(!House.crowded(st, hh), 'a founders household fits its house');
const top = 100 * (1 - LIVING.water * (1 - Water.goodness(st, f)));
near(aimOf(st, p, hh), top, 'the best life: only the water lacks');
eats(hh, 2, 0, true);
near(aimOf(st, p, hh), top, 'cooked and varied');
eats(hh, 2, 0, false);
near(aimOf(st, p, hh), top * (1 - LIVING.plain), 'cooked and plain');
eats(hh, 0, 2, false);
near(aimOf(st, p, hh), top * (1 - LIVING.uncooked), 'uncooked');
assert(LIVING.uncooked > LIVING.plain && LIVING.plain > 0, 'uncooked below cooked below varied (Kim, 4 Dec 2026)');
eats(hh, 1, 1, false);
near(hh.fare, (LIVING.plain + LIVING.uncooked) / 2, 'half of each');
best();
p.hunger = 0.5;
near(aimOf(st, p, hh), top * (1 - LIVING.short * 0.5), 'short meals');
best();
hh.cold = 0.25;
near(aimOf(st, p, hh), top * (1 - LIVING.cold * 0.25), 'a cold house');
best();
p.dress.worth = 0;
near(aimOf(st, p, hh), top * (1 - LIVING.rags), 'nothing left of the clothes');
p.dress.worth = Dress.DRESS.mend;
near(aimOf(st, p, hh), top, 'clothes not yet due are no lack');
best();
const few = hh.members;
hh.members = Array(2 * House.roomOf(f)).fill(p.id);
near(aimOf(st, p, hh), top * (1 - LIVING.crowd / 2), 'twice the people the house has room for');
hh.members = few;

// the panel's reckoning sums to where it settles
hh.fare = LIVING.uncooked;
hh.cold = 1;
const V = livingView(st, p.id);
near(100 - V.parts.reduce((s, x) => s + x.points, 0), V.settles, 'the points taken off 100');
assert.strictEqual(V.parts.find((x) => x.key === 'fare').label, 'Uncooked food');

// it starts at 100, and goes a twelfth of the way a day, down and up again: nothing of it is for ever
best();
delete p.level;
settle(st, p, hh);
near(p.level, 100 - (100 - top) / LIVING.days, 'the first day');
p.level = top;
hh.fare = LIVING.uncooked;
settle(st, p, hh);
near(p.level, top - (top * LIVING.uncooked) / LIVING.days, 'a day of worse food');
for (let d = 0; d < 20 * LIVING.days; d++) settle(st, p, hh);
assert(Math.abs(p.level - aimOf(st, p, hh)) < 1e-3, 'it goes all the way in time');
const low = p.level;
best();
for (let d = 0; d < LIVING.days; d++) settle(st, p, hh);
assert(p.level > low + (top - low) / 2, 'a season of good living brings back more than half');

// health: mends to the level and no further, comes down with it, and is never lifted by it
p.ill = undefined;
p.level = 70;
p.health = 69;
updateHealth(st, p, true);
assert.strictEqual(p.health, 70, 'it mends to the level');
p.level = 60;
updateHealth(st, p, true);
assert.strictEqual(p.health, 60, 'it comes down with the level');
p.health = 30;
updateHealth(st, p, true);
assert(p.health > 30 && p.health < 40, 'from below it mends a day at a time');

// a day's meal away from home moves no level; one at home does, by what was eaten
ate(st, p, 1, 1);
assert.strictEqual(levelOf(p), 60, 'on a journey it stands still');
for (const g of ['meals', 'flour']) Stores.take(st, hh, g, Stores.heldOf(hh, g), 'build');
hh.larder = [];
hh.fresh = [];
Stores.put(st, hh, 'grain', 300, 'start', { barley: 300 });
Stores.put(st, hh, 'wood', 50, 'start');
feedHousehold(st, hh, 0, undefined);
assert(levelOf(p) > 60, 'at home it goes toward how they live');
near(hh.fare, LIVING.plain, 'barley alone, cooked, is plain');
Stores.take(st, hh, 'wood', Stores.heldOf(hh, 'wood'), 'burn');
Stores.take(st, hh, 'meals', Stores.heldOf(hh, 'meals'), 'build');
feedHousehold(st, hh, 0, undefined);
near(hh.fare, LIVING.uncooked, 'with no wood it is eaten uncooked');
checkState(st);
console.log('living ok');
