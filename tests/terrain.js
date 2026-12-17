// @suite integration
// The land's layers (world/terrain; Kim, 17 Dec 2026): a generated world's biome is what its soil and vegetation, its slope and its
// climate work out to, on every land tile, in both height models; and the editor's brush keeps it so.
const assert = require('assert');
const VB = require('../src/load.js'),
  T = VB['world/terrain'],
  { B, BIOMES } = VB['world/biomes'];
const world = (seed, heightModel) => {
  const it = VB.gen.generate(seed, { cols: 120, rows: 85, heightModel });
  let r;
  while (!(r = it.next()).done);
  return r.value;
};
for (const model of ['provinces', 'noise'])
  for (const seed of [3, 7]) {
    const w = world(seed, model),
      off = [];
    for (let i = 0; i < w.N; i++) if (!w.water[i] && T.biomeOf(w, i) !== w.biome[i]) off.push(i);
    assert.deepStrictEqual(
      off.slice(0, 5).map((i) => `${i}: ${BIOMES[w.biome[i]].key} laid, ${BIOMES[T.biomeOf(w, i)].key} worked out`),
      [],
      `${model} seed ${seed}: every land tile's biome is its layers'`,
    );
    assert.ok(
      [...w.veg].some((v) => v === T.VEG.WOOD),
      `${model} seed ${seed}: woods laid`,
    );
  }
// the brush: a meadow tile painted wood is a wood of the place's forest type, and painted back meadow again
const w = world(7, 'provinces'),
  t = w.biome.findIndex((b) => b === B.MEADOW);
VB['gen/cover'].set(w, t, B.PINE);
assert.ok(
  w.veg[t] === T.VEG.WOOD && w.biome[t] === T.forestType(w, t),
  'painted wood takes the forest type of its place',
);
VB['gen/cover'].set(w, t, B.MEADOW);
assert.ok(w.biome[t] === B.MEADOW && w.veg[t] === T.VEG.GRASS, 'painted meadow is grass on till');
console.log(
  "terrain ok: every land tile's biome is worked out from its soil, vegetation, slope and climate; the brush keeps it so",
);
