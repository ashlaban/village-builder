// @suite integration
// Bog ore in the marshes (gen/geology marshOre; Kim, 21 Dec 2026): in a generated world every marsh of MARSH_ORE.least tiles or more
// that has a tile free for it holds bog iron ore, with loads to dig; a smaller marsh is given none by this rule.
const assert = require('assert');
const VB = require('../src/load.js'),
  { B } = VB['world/biomes'],
  { DEPOSIT } = VB['world/geology'],
  { MARSH_ORE } = VB['gen/geology'];
let big = 0;
for (const seed of [3, 7]) {
  const it = VB.gen.generate(seed, { cols: 120, rows: 85 });
  let r;
  while (!(r = it.next()).done);
  const w = r.value,
    seen = new Uint8Array(w.N);
  for (let s = 0; s < w.N; s++) {
    if (seen[s] || w.water[s] || w.biome[s] !== B.MARSH) continue;
    const marsh = [s];
    seen[s] = 1;
    for (let h = 0; h < marsh.length; h++)
      for (let d = 0; d < 6; d++) {
        const j = w.nb[marsh[h] * 6 + d];
        if (j >= 0 && !seen[j] && !w.water[j] && w.biome[j] === B.MARSH) {
          seen[j] = 1;
          marsh.push(j);
        }
      }
    if (marsh.length < MARSH_ORE.least) continue;
    big++;
    const ore = marsh.filter((i) => w.deposit[i] === DEPOSIT.BOG_IRON);
    assert.ok(
      ore.length > 0 || marsh.every((i) => w.deposit[i]),
      `seed ${seed}: the marsh at tile ${s} (${marsh.length} tiles) holds bog ore`,
    );
    for (const i of ore)
      assert.ok(w.depositLeft[i] > 0 && w.vein[i] > 0, `seed ${seed}: ore tile ${i} has loads and a vein`);
  }
}
assert.ok(big >= 3, `the worlds hold marshes of ${MARSH_ORE.least} tiles or more (${big})`);
console.log(`marshore ok (${big} marshes)`);
