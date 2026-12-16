// @suite integration
// What is placed by hand may lie on a wood (Kim, 16 Dec): a village or a household placed deep in a forest is laid under the normal
// building rules, its house, fields and green felled and grubbed first (sim/layout clearSites); a field keeps its forest ground
// (sim/fieldrec, VB-1525). One generator: the scenarios' villages do the same.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { B } = VB['world/biomes'];
const { checkState } = require('./lib/invariants.js');
const { island } = require('./lib/probe.js'),
  SIZE = { cols: 60, rows: 44 },
  SEED = 3;
const wooded = (w, t) => t >= 0 && (w.biome[t] === B.FOREST || w.biome[t] === B.PINE);
// the land round the first village a populous seeding lays there, painted broadleaf forest four tiles out, as the editor's brush paints it
const Cover = VB['gen/cover'],
  at = Sim.seed(island(SEED, SIZE), SEED, 'populous').villages[0].center;
const forested = () => {
  const w = island(SEED, SIZE);
  for (const t of VB['sim/hex'].bfs(w, at, 4, () => true).dist.keys()) Cover.set(w, t, B.FOREST);
  return w;
};
const w0 = forested();
assert(wooded(w0, at), 'the site is wooded');
for (const place of [
  { village: at, farms: 3 },
  { farm: at, fill: 'full' },
]) {
  const w = forested(),
    st = Sim.seed(w, SEED, 'manual', [place]),
    kind = place.village !== undefined ? 'village' : 'household';
  assert(st.farmsteads.length >= 1, `a ${kind} is laid in the forest`);
  const built = st.farmsteads.flatMap((f) => [f.house, ...f.fields.map((fd) => fd.tile)]);
  for (const v of st.villages) if (v.green) built.push(v.center);
  const was = built.filter((t) => wooded(w0, t));
  assert(was.length > 0, `the ${kind} stands where wood stood`);
  for (const t of built) {
    assert(!wooded(w, t), `${kind}: tile ${t} is cleared before it is built on`);
    assert(w.trees[t] === 0 && w.treesMax[t] === 0, `${kind}: no tree stands or grows back on tile ${t}`);
  }
  for (const f of st.farmsteads)
    for (const fd of f.fields)
      if (wooded(w0, fd.tile))
        assert(fd.ground === 'forest' || fd.ground === 'pine', `a field keeps its forest ground`);
  for (const v of st.villages)
    assert(
      v.wood.every((t) => !built.includes(t)),
      `${kind}: its wood is no cleared tile`,
    );
  assert.deepStrictEqual(checkState(st), [], `${kind}: the state is sound`);
  Sim.advance(st, 24 * 4);
  assert.deepStrictEqual(checkState(st), [], `${kind}: and runs`);
}
// one generator (Kim, 16 Dec): a scenario's own villages clear woods the same way
{
  const w = forested(),
    st = Sim.seed(w, SEED, 'populous');
  const onWood = st.farmsteads.filter((f) => wooded(w0, f.house) || f.fields.some((fd) => wooded(w0, fd.tile)));
  assert(onWood.length > 0, 'populous: houses or fields laid where the painted wood stood');
  for (const f of onWood)
    for (const t of [f.house, ...f.fields.map((fd) => fd.tile)]) assert(!wooded(w, t), 'and cleared');
}
console.log(
  `forestplace ok: a village and a household laid in a painted forest (tile ${at}), cleared first, as populous's own villages are`,
);
