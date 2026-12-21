// Farmer-trader prototype (thread "Review a two-tier farmer-trader system", 20 Dec 2026): throwaway, not game code.
// node docs/mocks/farmer-trader/places.js [SEED ...]  ->  Markdown on stdout
// What each village of a generated island (populous scenario, small map) has within reach on the map as the generator laid it: the
// things a good could be made from. Reach is REACH steps over land from the green (12 steps: about an hour and a half on meadow).
const root = require('path').resolve(__dirname, '../../..');
const VB = require(root + '/src/load.js');
const T = VB['world/terrain'], GEO = VB['world/geology'], BIO = VB['world/biomes'];
const REACH = 12;
const seeds = process.argv.slice(2).map(Number);
if (!seeds.length) seeds.push(3, 7, 11, 42);

const rows = [];
for (const seed of seeds) {
  const it = VB['gen'].generate(seed, { cols: 180, rows: 130 });
  let r;
  while (!(r = it.next()).done);
  const st = VB['sim'].seed(r.value, seed, 'populous', null, {});
  const w = st.w, nb = w.nb;
  for (const v of st.villages) {
    const dist = new Map([[v.center, 0]]), q = [v.center];
    for (let h = 0; h < q.length; h++) {
      const i = q[h], d = dist.get(i);
      if (d >= REACH) continue;
      for (let k = 0; k < 6; k++) {
        const j = nb[i * 6 + k];
        if (j >= 0 && !w.water[j] && !dist.has(j)) { dist.set(j, d + 1); q.push(j); }
      }
    }
    const c = { seed, name: v.name, farms: v.farmsteads.length, land: q.length, sea: 0, lake: 0, river: 0, pine: 0, broadleaf: 0, grass: 0,
      marsh: 0, till: 0, gdd: 0, stones: 0, dep: {}, rock: {} };
    for (const i of q) {
      for (let k = 0; k < 6; k++) {
        const j = nb[i * 6 + k];
        if (j >= 0 && w.water[j]) { if (w.ocean[j]) c.sea++; else c.lake++; break; }
      }
      if (w.river[i]) c.river++;
      if (w.veg[i] === T.VEG.WOOD) T.forestType(w, i) === BIO.B.PINE ? c.pine++ : c.broadleaf++;
      if (w.veg[i] === T.VEG.GRASS) c.grass++;
      if (w.veg[i] === T.VEG.REEDS) c.marsh++;
      if (w.soil[i] === T.SOIL.TILL) c.till++;
      c.gdd += w.gdd ? w.gdd[i] : 0;
      c.stones += w.stones ? w.stones[i] : 0;
      if (w.deposit[i]) { const k = GEO.DEPOSITS[w.deposit[i]].key; c.dep[k] = (c.dep[k] || 0) + 1; }
      const rk = GEO.ROCKS[w.rock[i]].key; c.rock[rk] = (c.rock[rk] || 0) + 1;
    }
    c.gdd = c.gdd / q.length;
    rows.push(c);
  }
}

const n = rows.length;
const has = (f, least = 1) => rows.filter((c) => f(c) >= least).length;
const pct = (k) => `${k} of ${n}`;
const spread = (f) => {
  const xs = rows.map(f).sort((a, b) => a - b);
  return `${xs[0].toFixed(0)} / ${xs[n >> 1].toFixed(0)} / ${xs[n - 1].toFixed(0)}`;
};
console.log(`# What villages have within reach (${n} villages, seeds ${seeds.join(', ')}, ${REACH} steps over land)\n`);
console.log('| on the map | villages that have it | tiles: least / median / most |');
console.log('|---|---|---|');
const line = (label, f, least = 1) => console.log(`| ${label} | ${pct(has(f, least))} | ${spread(f)} |`);
line('sea shore', (c) => c.sea);
line('lake shore', (c) => c.lake);
line('river or brook', (c) => c.river);
line('pine wood (10 tiles or more)', (c) => c.pine, 10);
line('broadleaf wood (10 tiles or more)', (c) => c.broadleaf, 10);
line('grass (10 tiles or more)', (c) => c.grass, 10);
line('reeds and marsh', (c) => c.marsh);
line('good soil, till (20 tiles or more)', (c) => c.till, 20);
for (const d of GEO.DEPOSITS.slice(1)) line(`deposit: ${d.name}${d.hidden ? ' (hidden)' : ''}`, (c) => c.dep[d.key] || 0);
for (const k of GEO.ROCKS.slice(1)) line(`bedrock: ${k.name}`, (c) => c.rock[k.key] || 0);
console.log(`\nSummer warmth (growing degree days, mean of the reach): least / median / most ${spread((c) => c.gdd)}.`);
console.log(`Field stones (sum of w.stones in reach): least / median / most ${spread((c) => c.stones)}.`);
console.log('\n## By island\n');
console.log('| seed | villages | sea | pine | broadleaf | clay | bog iron | salt | peat | limestone | sandstone | slate | soapstone or marble |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const s of seeds) {
  const R = rows.filter((c) => c.seed === s), k = (f, l = 1) => R.filter((c) => f(c) >= l).length;
  console.log(`| ${s} | ${R.length} | ${k((c) => c.sea)} | ${k((c) => c.pine, 10)} | ${k((c) => c.broadleaf, 10)} | ${k((c) => c.dep.clay || 0)} | ` +
    `${k((c) => c.dep.bogIron || 0)} | ${k((c) => c.dep.salt || 0)} | ${k((c) => c.dep.peat || 0)} | ${k((c) => c.rock.limestone || 0)} | ` +
    `${k((c) => c.rock.sandstone || 0)} | ${k((c) => c.rock.slate || 0)} | ${k((c) => (c.rock.soapstone || 0) + (c.rock.marble || 0))} |`);
}
