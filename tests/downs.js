// @suite fast
// White cliffs (Kim, 21 Dec 2026: "sometimes ... like the cliffs of Dover"; gen/downs): some seeds have them and some do not, unless the
// options say; where they stand, a run of tall cliffs drops to the open sea from open limestone ground, and the coastline and the rest of
// the land stay where they were.
const assert = require('assert');
const VB = require('../src/load.js');
const { cliffList, cliffHeight } = VB['world/cliffs'];
const { BIOMES, B } = VB['world/biomes'];
const { ROCK } = VB['world/geology'];
const { mulberry32 } = VB['gen/noise'];
const { DOWNS } = VB['gen/downs'];
const { CLIMATE } = VB['gen/climate'];
const raise = (seed, downs) => {
  const it = VB.gen.generate(seed, { cols: 180, rows: 130, relief: { downs } });
  let r;
  while (!(r = it.next()).done);
  return r.value;
};
let has = 0;
for (let s = 1; s <= 200; s++) if (mulberry32(s ^ 0xd07e5)() < DOWNS.often) has++;
assert(has > 20 && has < 180, `some seeds have white cliffs and some do not (${has} of 200)`);

for (const seed of [2, 5]) {
  const w = raise(seed, true),
    plain = raise(seed, false),
    sea = (x) => cliffList(x).filter(([, foot]) => x.ocean[foot]),
    tall = sea(w).filter(([top]) => cliffHeight(w, top) * w.metres >= 50),
    tops = [...new Set(tall.map(([top]) => top))],
    of = (test) => tops.filter(test).length / tops.length;
  assert(tall.length >= 15, `seed ${seed}: a run of tall sea cliffs (${tall.length} sides)`);
  assert(sea(plain).length < tall.length / 2, `seed ${seed}: few without (${sea(plain).length})`);
  assert(of((t) => w.rock[t] === ROCK.LIMESTONE) > 0.9, 'on limestone');
  const open = of((t) => [B.MEADOW, B.HEATH, B.FOREST].includes(w.biome[t]));
  assert(open > 0.7, `seed ${seed}: green to the edge (${tops.map((t) => BIOMES[w.biome[t]].name)})`);
  let moved = 0,
    land = 0;
  for (let i = 0; i < w.N; i++) {
    if (!w.water[i]) land++;
    if (w.ocean[i] !== plain.ocean[i]) moved++;
  }
  assert(moved < land * 0.02, `seed ${seed}: the coast stays where it was (${moved} of ${land} tiles)`);
  // the lakes get their clay with the cliffs as without them: none is deeper than the clay leaves it (gen/climate clayBeds)
  const deepest = (x) => {
    let most = 0;
    for (let i = 0; i < x.N; i++) {
      if (x.water[i] && !x.ocean[i] && x.level[i] * x.metres < CLIMATE.clayLine)
        most = Math.max(most, (x.level[i] - x.he[i]) * x.metres);
    }
    return most;
  };
  assert(
    deepest(w) <= CLIMATE.clayDepth,
    `seed ${seed}: the lakes lie on their clay (${deepest(w).toFixed(1)} m deep)`,
  );
}
console.log('downs ok');
