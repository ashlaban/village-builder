// Farmer-trader prototype (20 Dec 2026): throwaway, not game code.
// node docs/mocks/farmer-trader/marsh.js > docs/mocks/farmer-trader/marsh.json
// For the villages of docs/mocks/fair-merchant/info{3,7,11}.json (by their green's tile): reed and marsh tiles, peat soil and bog iron ore
// within 12 steps over land of the green, on the same generated island (populous, small map).
const root = require('path').resolve(__dirname, '../../..');
const VB = require(root + '/src/load.js');
const T = VB['world/terrain'], GEO = VB['world/geology'];
const out = {};
for (const seed of [3, 7, 11]) {
  const info = require(`../fair-merchant/info${seed}.json`);
  const it = VB['gen'].generate(seed, { cols: 180, rows: 130 });
  let r;
  while (!(r = it.next()).done);
  const w = r.value;
  out[seed] = info.villages.map((v) => {
    const dist = new Map([[v.tile, 0]]), q = [v.tile];
    for (let h = 0; h < q.length; h++) {
      const d = dist.get(q[h]);
      if (d >= 12) continue;
      for (let k = 0; k < 6; k++) {
        const j = w.nb[q[h] * 6 + k];
        if (j >= 0 && !w.water[j] && !dist.has(j)) { dist.set(j, d + 1); q.push(j); }
      }
    }
    let marsh = 0, peat = 0, bog = 0;
    for (const i of q) {
      if (w.veg[i] === T.VEG.REEDS) marsh++;
      if (w.soil[i] === T.SOIL.PEAT) peat++;
      if (w.deposit[i] === GEO.DEPOSIT.BOG_IRON) bog++;
    }
    return { name: v.name, land: w.water[v.tile] ? 0 : q.length, marsh, peat, bog };
  });
}
console.log(JSON.stringify(out));
