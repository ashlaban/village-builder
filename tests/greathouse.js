// @suite fast
// The great house (sim/greathouse), the rung above the farmhouse: begun only from a farmhouse on stone; raised in part by hired neighbours
// paid in grain, who are paid only from what the household holds beyond SPARE.buildYears of its need; it gives its holder more standing,
// stands a century and more while it is mended, and is the farm's, whoever holds it. On a tiny village of three farms.
const assert = require('assert');
const VB = require('../src/load.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const Sim = VB.sim,
  { issue } = VB['sim/commands'],
  { projectsOf } = VB['sim/projects'],
  { BUILD, DAY, YEAR } = VB['sim/rules'],
  { HOUSE, houseTerm, houseStructure, keepHouse, newHouse, roomOf, ROOM } = VB['sim/house'],
  { hallWhy, decorWhy } = VB['sim/greathouse'],
  { margin } = VB['sim/spare'],
  { doneOf } = VB['sim/work'],
  { ageOf } = VB['sim/ages'],
  Stores = VB['sim/stores'];
const rows = Array.from({ length: 12 }, (_, i) => (i < 4 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = tinyState(tinyWorld(rows, { stones: 200 }), [{ at: [8, 7], farms: 3 }], { seed: 4, herds: true });
st.naturalDeaths = false;
const hh = st.households[2],
  f = st.farmsteads[hh.farmstead],
  begin = () =>
    issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'greathouse' }, source: 'pawn' });

// ---- 1. what it is begun from ----
assert.match(hallWhy(st, hh), /no farmhouse yet/);
f.rung = 'timber';
f.grade = 'ground';
assert.match(hallWhy(st, hh), /does not stand on stone/);
f.grade = 'stone';
newHouse(st, f);
assert.strictEqual(hallWhy(st, hh), null);
const before = houseTerm(st, f);

// ---- 2. raised, neighbours paid in grain ----
Stores.put(st, hh, Stores.grainGood('barley'), 4000, 'harvest');
assert(
  margin(st, hh, 'show') > 0 && margin(st, hh, 'show') < margin(st, hh, 'hire'),
  'keeps more back than for a barn',
);
for (const p of projectsOf(st, 'household', hh.id)) assert.notStrictEqual(p.small, false);
assert.strictEqual(begin(), true);
assert.match(hallWhy(st, hh), /under way/);
VB.count.handsHiredProject = VB.count.wagesPaidHired = 0;
let days = 0;
while (f.rung !== 'hall' && days < 400) {
  Sim.advance(st, DAY);
  days++;
  // stage by stage the work is there to do; the store is kept full, so that this asks the building, not the harvest
  if (margin(st, hh, 'show') < 200) Stores.put(st, hh, Stores.grainGood('barley'), 500, 'harvest');
}
assert.strictEqual(f.rung, 'hall', `finished within ${days} days`);
assert(VB.count.handsHiredProject > 0 && VB.count.wagesPaidHired > 0, 'neighbours were hired and paid');
assert.deepStrictEqual(checkState(st), []);

// ---- 3. what it gives, and how long it stands ----
newHouse(st, f);
assert(Math.abs(houseTerm(st, f) - before - HOUSE.gain.hall) < 1e-9, 'standing');
assert.strictEqual(roomOf(f), ROOM.hall);
assert.match(hallWhy(st, hh), /has a great house/);
const t0 = st.t;
let years = 0;
while (houseStructure(st, f) > 0.2 && years < 400) {
  st.t += YEAR; // only the closed forms of the wear are read here
  years++;
  if (VB['sim/house'].houseCondition(st, f) < HOUSE.mendBelow) keepHouse(st, f, 1);
}
st.t = t0;
assert(years >= 100, `mended, it stands ${years} years`);

// ---- 4. its decoration: work for a skilled hand alone (Kim, 26 Dec 2026), of the household or hired ----
const D = BUILD.greatHouse.decor,
  stock = () => {
    if (margin(st, hh, 'show') < 300) Stores.put(st, hh, Stores.grainGood('barley'), 600, 'harvest');
  },
  startDecor = () =>
    issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'decoration' }, source: 'pawn' }),
  setSkill = (l) => {
    for (const id of st.living) (st.pawns[id].skills ??= {}).building = { level: l, at: st.t };
  };
assert.strictEqual(decorWhy(st, hh) === null || /being decorated/.test(decorWhy(st, hh)), true);
stock();
if (decorWhy(st, hh) === null) assert.strictEqual(startDecor(), true);
f.decor = 0;
const doneHours = () =>
  Object.values(st.jobs)
    .filter((j) => j && j.kind === 'halldecor')
    .reduce((s, j) => s + doneOf(st, j), 0);
const unskilled = doneHours();
for (let i = 0; i < 12; i++) {
  setSkill(0.3);
  Sim.advance(st, DAY);
  stock();
}
assert.strictEqual(f.decor, 0, 'no unskilled hand carves');
assert.strictEqual(doneHours(), unskilled, 'nor begins to');
setSkill(0.05);
const plain = houseTerm(st, f),
  carver = st.living.find((id) => {
    const p = st.pawns[id];
    return p.household !== null && p.household !== hh.id && ageOf(st, p) > 20 && ageOf(st, p) < 50;
  });
st.pawns[carver].skills.building = { level: 0.7, at: st.t };
VB.count.handsHiredProject = 0;
for (days = 0; f.decor < 1 && days < 300; days++) {
  Sim.advance(st, DAY);
  stock();
}
assert.strictEqual(f.decor, 1, `a round is done within ${days} days`);
assert(VB.count.handsHiredProject > 0, 'by the one skilled neighbour, hired');
newHouse(st, f);
assert.strictEqual(f.decor, undefined, 'its carving goes with the old walls');
assert.deepStrictEqual(checkState(st), []);
console.log(
  `greathouse: ${BUILD.greatHouse.hours.join('+')} h, built in ${days} days with ${VB.count.handsHiredProject} days hired for ` +
    `${VB.count.wagesPaidHired} rations; mended, sound for ${years} years`,
);
