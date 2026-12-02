// @suite fast
// VB-2137 part 2b: a house rebuilt in place (sim/rebuild; Kim, 1 Dec). A house whose structure has run below REBUILD.below is weighed
// by its head at the yearly look and rebuilt where it stands: the walls wait for their timber, the household lives in the old house
// meanwhile, and with the roof on the house is whole again (both conditions) and the old house's timber is firewood. A sound house is
// not rebuilt, and the verb refuses it. On a tiny village of three farms.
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
  if (begun === null && projectsOf(st, 'household', hh.id).some((p) => p.what === 'rebuild')) begun = st.t;
}
assert(begun !== null, 'the head began the rebuilding by itself, at its look');
assert(houseStructure(st, f) > 0.99 && houseCondition(st, f) > 0.99, `rebuilt whole: ${houseStructure(st, f)}`);
assert.deepStrictEqual(
  hh.members.filter((m) => people.includes(m)),
  people.filter((m) => st.pawns[m].alive),
  'the household stays',
);
assert(!projectsOf(st, 'household', st.households[1].id).some((p) => p.what === 'rebuild'), 'the sound house left');
assert(
  st.record.some((e) => e.kind === 'cottage' && /is rebuilt/.test(e.text || '')),
  'the rebuilding told',
);
assert(Stores.heldOf(hh, 'wood') >= 0, 'its stores stand');
assert.deepStrictEqual(checkState(st), [], 'invariants');
console.log(
  `rebuild ok: begun on day ${(begun / DAY).toFixed(1)}, the house whole again by day ${(st.t / DAY).toFixed(1)}`,
);
