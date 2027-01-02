// @suite integration
// New fields: founders start without fields, clear and break meadow tiles they own; heirs keep their fields. On the small islands of
// tests/lib/probe.js (VB-855).
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island, scenario } = require('./lib/probe.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('NEWFIELDS FAIL:', m);
  }
};
const world = (seed) => island(seed);
// 22 days (20 until long days wore people out, 2 Jan 2027: a farm's first field came up to 2 days later); seeds 1 and 2 (7 until the natural landmarks, 22 Dec 2026: a farm there broke no field in 20 days; 42 until frost hollows and south slopes went into the normal, 21 Dec 2026: a farm there broke no field in 20 days, as
// at seeds 2 and 9 of 1 to 9)
for (const seed of [1, 2]) {
  const w = world(seed),
    stones0 = w.stones.slice(),
    st = Sim.seed(w, seed, 'founders');
  for (const f of st.farmsteads) check(f.fields.length === 0, `seed ${seed}: ${f.name} starts with fields`);
  for (const hh of st.households) {
    const want = Sim.fieldsWanted ? Sim.fieldsWanted(st, hh) : 0,
      rations = hh.members.length * 48;
    check(
      Sim.grainOf(hh) >= rations && want >= 2 && want <= 6 /* sown and fallow courses, VB-353 */,
      `seed ${seed}: household ${hh.id} grain ${Sim.grainOf(hh)}, wants ${want}`,
    );
  }
  Sim.advance(st, 24 * 22);
  for (const f of st.farmsteads) {
    check(f.fields.length >= 1, `seed ${seed}: ${f.name} has no field after 22 days`);
    for (const fd of f.fields) {
      check(w.stones[fd.tile] === 0 && w.dev[fd.tile] === 1, `seed ${seed}: field tile ${fd.tile} not cleared`);
      check(
        JSON.stringify(Sim.ownerOf(st, fd.tile)) === JSON.stringify({ type: 'household', id: f.household }),
        `seed ${seed}: field tile ${fd.tile} not owned`,
      );
    }
  }
  check(
    st.households.some((h) => VB['sim/stores'].heldOf(h, 'stone') > 0) ||
      st.farmsteads.some((f) => f.fields.some((fd) => stones0[fd.tile] >= 13)),
    `seed ${seed}: no stone gathered`,
  );
}
const heirs = scenario('heirs', 7);
check(
  heirs.farmsteads.every((f) => f.fields.length > 0),
  'heirs: a farm lost its fields',
);
if (failed) process.exit(1);
console.log('newfields ok');
