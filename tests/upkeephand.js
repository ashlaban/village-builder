// @suite fast
// A farm's outbuildings under a head who plans by hand (Kim, 28 Dec 2026; playtest of the master smith): one worn below its mending is
// offered, a suggestion nobody does until the plan takes it up, and warned of; put into the plan it is mended; mending put off costs the
// hours of the wear it has by then; and a building at the end of its structure falls in at its own time, not when the head changes.
const assert = require('assert');
const VB = require('../src/load.js'),
  probe = require('./lib/probe.js');
const Sim = VB.sim,
  F = VB['sim/facilities'],
  R = VB['sim/facilityrecords'],
  { projectsOf } = VB['sim/projects'],
  { DAY } = VB['sim/rules'];
const st = probe.state();
st.naturalDeaths = false;
const f = st.farmsteads.find((x) => x.household !== null),
  hh = st.households[f.household],
  me = hh.holder;
for (const k of ['barn', 'byre', 'storehouse']) if (!R.ofFarm(st, f, k)) R.standsWhole(st, k, f.house, f);
const [barn, byre, store] = ['barn', 'byre', 'storehouse'].map((k) => R.ofFarm(st, f, k));
for (const x of [barn, byre, store]) Object.assign(x, { condition: 1, condAt: st.t, structure: 1 });
Sim.inhabit(st, me);
Sim.setAuto(st, me, false);
barn.condition = 0.5;
const worns = () => F.wornOf(st, VB['sim/jobs'].suggestedTo(st, hh.id));
const mending = () => projectsOf(st, 'household', hh.id).filter((p) => p.what === 'upkeep');
const until = (ok, days) => {
  for (let d = 0; d < days && !ok(); d++) Sim.advance(st, DAY);
  return ok();
};
// offered on the household's planning day, as a suggestion
assert(
  until(() => worns().length > 0, 12),
  'a worn barn is offered',
);
const [worn] = worns();
assert.strictEqual(worn.name, 'barn');
assert.strictEqual(F.mendingOf(st, worn.key).name, 'barn', 'its job says what it mends');
assert.strictEqual(st.jobs.get(worn.key).suggested, true, 'a suggestion, not work begun');
assert.strictEqual(mending().length, 1, 'the whole ones are not');
// put off, its hours follow the wear
const was = st.jobs.get(worn.key).hours;
barn.condition = 0.2;
barn.condAt = st.t;
assert(
  until(() => st.jobs.get(worn.key).hours > was, 12),
  `mending put off takes longer (${was} hours, then ${st.jobs.get(worn.key).hours})`,
);
assert.strictEqual(barn.built !== null && F.conditionOf(st, barn) < 0.3, true, 'and nobody has mended it unasked');
// the byre falls in at the end of its structure, its head planning by hand, and its mending with it; the barn stands
byre.condition = 0.4;
byre.condAt = st.t;
assert(
  until(() => worns().length === 2, 12),
  'the byre offered beside the barn',
);
Object.assign(byre, { structure: 0.03, condAt: st.t });
assert.deepStrictEqual(
  F.oldOf(st, f).map((x) => x.name),
  ['byre'],
  'it is told that the byre is at the end of its life',
);
byre.structure = 0;
assert(
  until(() => byre.built === null, 12),
  'it falls in',
);
assert(barn.built !== null && store.built !== null, 'the others stand');
assert.deepStrictEqual(
  mending().map((p) => p.facility),
  [barn.id],
  'its mending ends with it',
);
// planned, it is mended
const key = worns()[0].key;
assert.strictEqual(Sim.plan(st, me, 'add', { key }), true);
assert.strictEqual(worns().length, 0, 'in the plan: no warning');
assert(
  until(() => F.conditionOf(st, barn) > 0.9, 30),
  'the barn is mended',
);
assert.strictEqual(mending().length, 0, 'and its mending is over');
console.log('upkeephand ok');
