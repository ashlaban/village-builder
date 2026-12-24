// @suite integration
// One village in four of a populous island stands on a headland short of farmland (Kim, 24 Dec 2026; sim/layout findHeadland): its farms
// start with one field, and within their fields' reach there is far less land to farm than in the other villages.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { HEADLAND, FIELD_REACH } = VB['sim/layout'],
  { clearable } = VB['sim/crops'],
  { bfs } = VB['sim/hex'],
  { walkable } = VB['sim/walking'];
const { island } = require('./lib/probe.js');
const SEED = 7,
  st = Sim.seed(island(SEED, { cols: 180, rows: 130, cover: null, heightModel: 'provinces' }), SEED, 'populous'),
  farms = (v) => v.farmsteads.map((i) => st.farmsteads[i]),
  isHead = (v) => farms(v).every((f) => f.fields.length === 1);
// the tiles that may ever be farmed within a field's reach of a village's houses, a farm
const landAFarm = (v) => {
  const land = new Set();
  for (const f of farms(v))
    for (const t of bfs(st.w, f.house, FIELD_REACH, walkable(st.w)).dist.keys()) if (clearable(st.w, t)) land.add(t);
  return land.size / farms(v).length;
};
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const heads = st.villages.filter(isHead),
  others = st.villages.filter((v) => !isHead(v));
assert.strictEqual(
  heads.length,
  Math.floor((st.villages.length + 1) / HEADLAND.every),
  `${heads.length} of ${st.villages.length} villages stand on a headland`,
);
const scant = mean(heads.map(landAFarm)),
  ample = mean(others.map(landAFarm));
assert(scant < ample / 2, `farmland a farm: ${scant.toFixed(1)} on headlands, ${ample.toFixed(1)} elsewhere`);
for (const v of heads)
  assert(
    st.villages.some((u) => u !== v && bfs(st.w, v.center, HEADLAND.far, walkable(st.w)).dist.has(u.center)),
    `${v.name} has a village within reach to deal with`,
  );
console.log(
  `headland OK: ${heads.length} of ${st.villages.length} villages, ${scant.toFixed(1)} tiles a farm against ${ample.toFixed(1)}`,
);
