// @suite fast
// How much grain a household can spare, by what it is asked for (sim/spare): what each purpose keeps back, and a village's store.
const assert = require('assert');
const VB = require('../src/load.js'),
  { island } = require('./lib/probe.js');
const { margin, spare, payable, SPARE } = VB['sim/spare'],
  { dailyNeed, seedReserve } = VB['sim/hunger'],
  { askDaysAt, NEED } = VB['sim/foodneed'],
  { HELP, YEAR_DAYS } = VB['sim/rules'];
const st = VB.sim.seed(island(7), 7, 'populous', null, { spring: true }),
  hh = st.households.find((h) => !h.dissolved && h.farmstead !== null && h.holder !== null && seedReserve(st, h) > 0),
  seed = seedReserve(st, hh),
  need = dailyNeed(st, hh);
// grain is all the food it has, and it can grind it
hh.goods.meals = hh.goods.flour = 0;
hh.larder = [];
hh.fresh = [];
hh.sheaves = {};
const grindWorth = VB['sim/foodneed'].grainWorth(st, hh);
const days = {
  eat: 0,
  pay: HELP.floorDays,
  give: VB['sim/traits'].bufferOf(st, hh.holder),
  hire: HELP.floorDays + SPARE.hireYears * YEAR_DAYS,
  lend: HELP.floorDays + askDaysAt(st),
};
assert(seed > 0 && need > 0, 'setup: a farm that sows and eats');
for (const [use, keeps] of Object.entries(days)) {
  hh.grain = { barley: seed + keeps * need + 7 };
  assert(Math.abs(spare(st, hh, use) - 7) < 1e-6, `${use}: what is above the seed and ${keeps} days`);
  hh.grain = { barley: seed + keeps * need - 7 };
  assert.strictEqual(spare(st, hh, use), 0, `${use}: nothing below it`);
  assert(Math.abs(margin(st, hh, use) + 7) < 1e-6, `${use}: the margin says how much it lacks`);
}
// building and selling count food at its worth in the pot
for (const [use, years] of [
  ['build', SPARE.buildYears],
  ['sell', NEED.beyondYears],
]) {
  const keeps = (years * YEAR_DAYS * need) / grindWorth;
  hh.grain = { barley: keeps - 7 };
  assert.strictEqual(spare(st, hh, use), 0, `${use}: nothing under ${years} years of food`);
  hh.grain = { barley: keeps + seed + 100 };
  assert(spare(st, hh, use) > 0, `${use}: some beyond ${years} years of food and the seed`);
}
hh.grain = { barley: seed + HELP.floorDays * need + 7.5 };
assert.strictEqual(payable(st, hh), 7, 'it pays in whole rations');
// a village's store holds back its common fields' seed, whatever it is asked for
const v = st.villages[0],
  held = VB['sim/stores'].reserved(st, v, 'grain');
v.grain = { barley: held + 50 };
for (const use of ['eat', 'pay', 'lend']) assert.strictEqual(spare(st, v, use), 50, `the store, to ${use}`);
console.log('spare ok');
