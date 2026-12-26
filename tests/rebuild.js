// @suite fast
// VB-2137 part 2b: a house rebuilt in place (sim/rebuild; Kim, 1 Dec). A house whose structure has run below REBUILD.below is weighed
// by its head at the yearly look and rebuilt where it stands: the walls wait for their timber, the household lives in the old house
// meanwhile, and with the roof on the house is whole again (both conditions) and the old house's timber is firewood. A sound house is
// not rebuilt, and the verb refuses it. An outbuilding at the end of its structure falls in, to be built again where it stood. On a
// tiny village of three farms.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const { projectsOf } = VB['sim/projects'],
  { houseStructure, houseCondition } = VB['sim/house'],
  { REBUILD, rebuildWhy } = VB['sim/rebuild'],
  { DAY } = VB['sim/rules'],
  Stores = VB['sim/stores'];
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = tinyState(tinyWorld(rows, { stones: 200 }), [{ at: [8, 7], farms: 3 }], { seed: 4, herds: true });
st.naturalDeaths = false;
const hh = st.households[0],
  f = st.farmsteads[hh.farmstead],
  other = st.farmsteads[st.households[1].farmstead];
// two houses near their end, by a test's write; one kept sound
for (const g of [f, other]) Object.assign(g, { structure: 1, condition: 1, condAt: st.t });
f.structure = REBUILD.below / 2;
assert.match(String(rebuildWhy(st, st.households[1])), /still stands sound/, 'a sound house is not rebuilt');
assert.strictEqual(rebuildWhy(st, hh), null, 'a house near its end may be rebuilt');
const people = [...hh.members];
let begun = null;
for (let i = 0; i < 500 * 24 && houseStructure(st, f) < 0.99; i++) {
  Sim.advance(st, 1);
  if (begun === null && projectsOf(st, 'household', hh.id).some((p) => p.what === 'rebuild')) {
    begun = st.t;
    f.rung = 'timber'; // a test's write: a timber house finished meanwhile
    f.tarredUntil = st.t + 100 * VB['sim/rules'].YEAR; // and the old walls tarred
  }
}
assert(begun !== null, 'the head began the rebuilding by itself, at its look');
const spare = hh.ledger.filter((e) => e.kind === 'timber' && e.good === 'wood' && e.t >= begun).map((e) => e.n);
assert(
  spare.includes(VB['sim/rules'].BUILD.timber * REBUILD.firewood),
  `firewood by the timber of the walls raised: ${spare}`,
);
f.rung = undefined;
assert.strictEqual(f.tarredUntil, 0, 'the new walls are not tarred');
assert(houseStructure(st, f) > 0.99 && houseCondition(st, f) > 0.99, `rebuilt whole: ${houseStructure(st, f)}`);
// the household stays: each of its people still lives in it, or has moved to land of its own over the years (a plot asked for when
// asked, sim/asking)
assert.deepStrictEqual(
  hh.members.filter((m) => people.includes(m)),
  people.filter((m) => st.pawns[m].alive && !(st.pawns[m].household !== hh.id && VB['sim/holding'].landed(st, m))),
  'the household stays',
);
assert(!projectsOf(st, 'household', st.households[1].id).some((p) => p.what === 'rebuild'), 'the sound house left');
assert(
  st.record.some((e) => e.kind === 'cottage' && /is rebuilt/.test(e.text || '')),
  'the rebuilding told',
);
assert(Stores.heldOf(hh, 'wood') >= 0, 'its stores stand');
assert.deepStrictEqual(checkState(st), [], 'invariants');
// an outbuilding at the end of its structure falls in on its household's planning day, the same record, to be built again (part 2c)
const Fac = VB['sim/facilityrecords'],
  F = VB['sim/facilities'],
  g = st.households[1],
  gf = st.farmsteads[g.farmstead],
  byre = Fac.standing(st, gf, 'byre');
assert(byre, 'the farm has its byre');
Object.assign(byre, { condition: 0, condAt: st.t, structure: 0.001 });
const id = byre.id;
for (let i = 0; i < 20 * 24 && byre.built !== null; i++) Sim.advance(st, 1);
assert.strictEqual(byre.built, null, 'fallen in');
assert.strictEqual(st.facilities[id], byre, 'the same record, its id kept');
assert(
  st.record.some((e) => e.kind === 'facilityFell' && e.farm === gf.id),
  'the fall told',
);
assert.strictEqual(F.structureOf(st, byre), 1, 'to be built whole again');
assert.deepStrictEqual(checkState(st), [], 'invariants after the fall');
console.log(
  `rebuild ok: begun on day ${(begun / DAY).toFixed(1)}, the house whole again by day ${(st.t / DAY).toFixed(1)}`,
);
