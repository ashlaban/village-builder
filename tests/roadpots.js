// @suite fast
// Cooking on the road (sim/roadpots; Kim, 22 Dec 2026): a traveller cooks its pack, in a spare pot of its household's where it has one
// (never the one in use) and a full ration from a ration of grain, else a rough meal on the fire with none (COOKPOT.waste of one); the
// pot comes home with what is left of the pack; a clay pot may break on the road, and the rest then feeds as far as a rough meal does.
const assert = require('assert'),
  VB = require('../src/load.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const Stores = VB['sim/stores'],
  Road = VB['sim/roadpots'],
  { COOKPOT } = VB['sim/pottery'],
  { DAY, TRAVEL } = VB['sim/rules'];
const { moveTo, refreshRoles } = VB['sim/heirs'];
const W = 180;
const far = () =>
  tinyState(
    tinyWorld(Array(9).fill('.'.repeat(W)), { seed: 7 }),
    [
      { at: [6, 4], farms: 1, sizes: [5] },
      { at: [W - 8, 4], farms: 1, sizes: [5] },
    ],
    { seed: 7 },
  );
const brideOf = (st, hh) =>
  hh.members.find((id) => id !== hh.holder && st.pawns[id].sex === 'f' && st.pawns[id].age >= 14);
// the rates: a full ration in a pot, a rough meal on the fire
assert.strictEqual(Road.rate({ good: 'cookpot', grade: 1 }), 1, 'a ration of grain cooked in a pot feeds a ration');
assert.strictEqual(Road.rate(null), COOKPOT.waste, 'on the fire with no pot, as far as a meal improvised at home');
assert.ok(COOKPOT.waste > far().ECON.uncooked, 'a rough meal feeds more than grain eaten raw');
assert.strictEqual(COOKPOT.spare, 3, 'a head keeps up to four pots: one in use and three spares (Kim, 22 Dec 2026)');

// with no spare pot: no pot packed, the pack costs 1 / waste of grain a ration
{
  const st = far(),
    left = st.households[1],
    bride = brideOf(st, left);
  Stores.put(st, left, 'grain', 50, 'harvest', { barley: 50 });
  const g0 = Stores.grainOf(left);
  moveTo(st, bride, st.households[0].id);
  refreshRoles(st);
  const j = st.away[0];
  assert.ok(j && !j.pot, 'no spare pot: none packed');
  assert.ok(
    Math.abs(g0 - Stores.grainOf(left) - j.food / COOKPOT.waste) < 1e-9,
    `the pack at the rough meal's rate: ${j.food}`,
  );
}
// with two spares: the best goes in the pack, the pot in use stays, and the pack costs a ration of grain a ration
{
  const st = far(),
    left = st.households[1],
    bride = brideOf(st, left);
  Stores.put(st, left, 'grain', 50, 'harvest', { barley: 50 });
  Stores.put(st, left, 'cookpot', 1, { kind: 'fire', grade: 1 });
  Stores.put(st, left, 'cookpot', 1, { kind: 'fire', grade: 3 });
  const g0 = Stores.grainOf(left),
    inUse = left.cookpot;
  moveTo(st, bride, st.households[0].id);
  refreshRoles(st);
  const j = st.away[0];
  assert.deepStrictEqual(j.pot, { good: 'cookpot', grade: 3 }, 'the best spare packed');
  assert.strictEqual(Stores.heldOf(left, 'cookpot'), 1, 'one spare left at home');
  assert.strictEqual(left.cookpot, inUse, 'the pot in use stays');
  assert.ok(
    Math.abs(g0 - Stores.grainOf(left) - j.food) < 1e-9,
    `a ration of grain a ration, cooked in the pot: ${j.food}`,
  );
  // the trip ends: with the pot unbroken it goes into the store of the household the bride now belongs to on arrival
  let n = 0;
  while (st.away.length && n++ < 10) VB.sim.advance(st, DAY);
  assert.strictEqual(st.away.length, 0, 'the journey ends');
  const back = Stores.heldOf(st.households[0], 'cookpot') + Stores.heldOf(left, 'cookpot');
  assert.ok(back === 2 || back === 1, `the pot home again, or broken on the road (${back} spares)`);
  assert.deepStrictEqual(checkState(st), [], 'invariants after a journey with a pot');
}
// a stay over with its pot whole and food left: the grain put back is what the pack still holds at the pot's rate, and the pot is home
{
  const st = far(),
    left = st.households[1],
    bride = brideOf(st, left);
  Stores.put(st, left, 'grain', 50, 'harvest', { barley: 50 });
  Stores.put(st, left, 'cookpot', 1, { kind: 'fire', grade: 3 });
  moveTo(st, bride, st.households[0].id);
  refreshRoles(st);
  const s = st.away[0],
    hh = st.households[0],
    g0 = Stores.grainOf(hh);
  assert.ok(s.pot && s.food > 0, 'setup: a pot and food in the pack');
  s.back = true;
  s.bed = st.farmsteads[hh.farmstead].house;
  VB['sim/events'].emit(st, 'atBed', st.agents[bride]);
  assert.strictEqual(Stores.heldOf(hh, 'cookpot'), 1, 'the pot is home');
  assert.ok(
    Math.abs(Stores.grainOf(hh) - g0 - s.food) < 1e-9,
    `a ration left goes back as a ration of grain: ${Stores.grainOf(hh) - g0} for ${s.food}`,
  );
}
// a pot broken on the road: the rest of the pack feeds as far as a rough meal does
{
  const j = { food: 4, pot: { good: 'cookpot', grade: 1 } };
  VB['sim/journeys'].potBroken(far(), j);
  assert.ok(!j.pot && Math.abs(j.food - 4 * COOKPOT.waste) < 1e-9, `broken: the rest cooked on the fire (${j.food})`);
}
console.log(
  'roadpots ok: a rough meal on the fire with no pot, the best spare packed and cooked in, home again or broken',
);
