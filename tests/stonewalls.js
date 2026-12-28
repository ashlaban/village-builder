// @suite integration
// Walls of stone (VB-370; sim/stonewalls): any building that stands at a farm may have its walls laid in stone; it then wears slower, lasts
// longer and gives the couple standing. A well-off head does so by itself, a player as a task of the plan. Populous, seed 8, small island.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  SW = VB['sim/stonewalls'],
  Stores = VB['sim/stores'],
  Records = VB['sim/facilityrecords'],
  Fac = VB['sim/facilities'],
  { HOUSE, houseTerm, houseCondition, houseStructure } = VB['sim/house'],
  { standingParts } = VB['sim/society'],
  { YEAR } = VB['sim/rules'],
  { setAutoOff } = require('./lib/byhand.js')(VB),
  { checkState } = require('./lib/invariants.js');
const near = (a, b, m) => assert(Math.abs(a - b) < 1e-6, `${m}: ${a}, ${b}`);
const fill = (st, h, n) => {
  if (Stores.heldOf(h, 'stone') > 0) Stores.take(st, h, 'stone', Stores.heldOf(h, 'stone'), 'stonewalls');
  if (n > 0) Stores.put(st, h, 'stone/granite', n, 'pick');
};
const first = (st) =>
  st.liveHouseholds
    .map((id) => st.households[id])
    .find((h) => {
      const f = h.farmstead === null ? null : st.farmsteads[h.farmstead];
      return f && h.holder !== null && f.rung !== 'shelter' && st.villages[f.village].farmsteads.length > 2;
    });

const st = Sim.seed(island(8), 8, 'populous'),
  hh = first(st),
  f = st.farmsteads[hh.farmstead];

// ---- which buildings, and what holds one back ----
f.grade = 'ground';
assert.match(SW.wallsWhy(st, hh, f, 'house'), /does not stand on stone/);
f.grade = 'stone';
for (const what of ['house', 'barn', 'byre', 'storehouse'])
  assert.strictEqual(SW.wallsWhy(st, hh, f, what), null, what);
assert.match(SW.wallsWhy(st, hh, f, 'smithy'), /has no smithy yet/);
assert.match(SW.wallsWhy(st, hh, f, 'boat'), /no building/);
// each gain is by the rule of the house's parts: 0.05 for 120 rations of work
for (const [what, R] of Object.entries(SW.ROWS)) {
  const rations = (R.hours + R.stone * SW.STONEWALLS.load) * VB['sim/crops'].landRate();
  assert(Math.abs(R.gain - (0.05 * rations) / 120) < 0.01, `${what}: ${R.gain} for ${rations} rations`);
}
near(SW.ROWS.house.gain, HOUSE.gain.walls, 'the house gain in one place and the other');
near(SW.ROWS.hall.gain, HOUSE.gain.hallWalls, 'and the great house');

// ---- a head left to itself: well off beside its neighbours, not when poor ----
fill(st, hh, 0);
hh.grain = { ...hh.grain, barley: 0 };
assert.strictEqual(SW.next(st, hh), null, 'a poor one does not');
hh.grain = { ...hh.grain, barley: 20000 };
const what = SW.next(st, hh);
assert(what && SW.worth(st, hh, f, what) > SW.STONEWALLS.slack * SW.cost(hh, f, what), `a well-off one does (${what})`);
assert.strictEqual(SW.stoneShort(st, hh, f), SW.rowOf(f, what).stone, 'and lacks its stone');

// ---- the outbuildings: slower wear, longer life, standing ----
const byre = Records.standing(st, f, 'byre'),
  wear = Records.wearing(byre),
  parts = () => standingParts(st, st.pawns[hh.holder]),
  part = (name) => parts().find((x) => x[0] === name);
fill(st, hh, SW.ROWS.byre.stone - 1);
SW.laid(st, f, hh, 'byre');
assert.strictEqual(byre.walls, undefined, 'a load short');
fill(st, hh, SW.ROWS.byre.stone);
SW.laid(st, f, hh, 'byre');
assert(byre.walls === 'stone' && Stores.heldOf(hh, 'stone') === 0, 'laid');
near(part('Outbuildings of stone')[1], SW.ROWS.byre.gain, 'its standing');
near(Records.wearing(byre), wear / 2, 'its wear');
st.t += YEAR;
near(Fac.conditionOf(st, byre), 1 - wear / 2, 'after a year');
near(part('Outbuildings of stone')[1], SW.ROWS.byre.gain * (1 - wear / 2), 'its standing as it is kept');
st.t -= YEAR;
Records.fallIn(st, byre);
assert.strictEqual(byre.walls, undefined, 'fallen in, it is built again in timber');
assert(!part('Outbuildings of stone'));

// ---- the house ----
const term = houseTerm(st, f) / houseCondition(st, f);
fill(st, hh, SW.ROWS.house.stone);
SW.laid(st, f, hh, 'house');
assert(f.walls === 'stone' && houseStructure(st, f) === 1);
near(houseTerm(st, f) / houseCondition(st, f), term + HOUSE.gain.walls, 'the house’s standing');
assert(
  parts().some((x) => /stone (farm)?house/.test(x[0])),
  'its name',
);
const c0 = houseCondition(st, f);
st.t += YEAR / 4;
near(
  (c0 - houseCondition(st, f)) * 4,
  HOUSE.wearStone - HOUSE.wearWalls - (f.roof === 'tile' ? HOUSE.wearTile : 0),
  'wear',
);
st.t -= YEAR / 4;
VB['sim/house'].newHouse(st, f);
assert.strictEqual(f.walls, 'stone', 'kept when the house is built up');
const V = Sim.farmView(st, f.id).walls;
assert(V.find((x) => x.what === 'house').stone && !V.find((x) => x.what === 'barn').stone, 'as the page reads it');

// ---- as a task of the plan: stone gathered, the walls laid, and nothing else begun (no foundation it did not ask for) ----
{
  const st = Sim.seed(island(8), 8, 'populous'),
    h = first(st),
    f = st.farmsteads[h.farmstead];
  f.grade = 'ground';
  Sim.inhabit(st, h.holder);
  setAutoOff(st, h.holder);
  const add = (what) => Sim.plan(st, h.holder, 'add', { stonewalls: f.house, what });
  assert.match(String(add('house')), /does not stand on stone/);
  assert.strictEqual(add('storehouse'), true);
  assert.match(String(add('storehouse')), /already planned/);
  assert.match(String(add('byre')), /one building at a time/);
  assert.strictEqual(SW.next(st, h), 'storehouse');
  const need = SW.ROWS.storehouse.stone,
    seen = new Set();
  for (let d = 0; d < 6 * 24 && Stores.heldOf(h, 'stone') < 3; d++) {
    Sim.advance(st, 1);
    for (const j of st.jobs.values()) if (j.farm === f) seen.add(j.kind);
  }
  assert(Stores.heldOf(h, 'stone') >= 3, `its stone comes home (${Stores.heldOf(h, 'stone')}; ${[...seen]})`);
  Stores.put(st, h, 'stone/granite', need, 'pick');
  const store = () => Records.standing(st, f, 'storehouse');
  for (let d = 0; d < 40 * 24 && !store().walls; d++) Sim.advance(st, 1);
  Sim.advance(st, 1); // its plan is tidied on the hour
  assert.strictEqual(store().walls, 'stone', 'laid by the plan');
  assert.strictEqual(f.grade, 'ground', 'no foundation it did not ask for');
  assert(
    !VB['sim/steps'].taskPlan(st, h.holder).tasks.some((t) => t.kind === 'stonewalls'),
    'the task leaves the plan',
  );
  assert.deepStrictEqual(checkState(st).slice(0, 3), [], 'the state holds');
}
console.log('stonewalls ok: any building at a farm walled in stone, for its long life and the standing');
