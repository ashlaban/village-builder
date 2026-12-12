// Working-together prototype (thread "Investigate how future ideas work together", 12 Dec 2026): throwaway, not game code.
// node docs/mocks/together/extract.js --seed S --map small|medium OUT.json      (a fresh populous island, its start)
// node docs/mocks/together/extract.js --load SAVE.json.gz OUT.json               (a run's save, e.g. year 20 from the Together run)
// Writes what the combined model (model.py) reads from a REAL generated island and its people: each village's people, farms, wood and
// its hearths, the forest it could reach, the nearest iron ore, bog ore, stream, salt spring and shore, the game's own walking hours
// between greens by land and over winter ice (sim/villagehours), boat hours between landings (design 02's Proposed boat rows, as the
// fair-merchant prototype read them), and the tiles (water, biome, trees, river, deposits) for the map pictures.
const root = require('path').resolve(__dirname, '../../..');
const VB = require(root + '/src/load.js');
const fs = require('fs'), zlib = require('zlib');
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const out = args[args.length - 1];
const SIZES = { small: [180, 130], medium: [280, 200] };
const G = VB['gen'], Sim = VB['sim'];
let st, seed, map;
if (opt('load')) {
  const f = opt('load'), raw = JSON.parse((f.endsWith('.gz') ? zlib.gunzipSync(fs.readFileSync(f)) : fs.readFileSync(f)).toString('utf8'));
  const d = raw && raw.build && raw.save ? raw.save : raw;
  seed = d.seed; map = Object.keys(SIZES).find((k) => SIZES[k][0] === d.cols && SIZES[k][1] === d.rows);
  const it = G.generate(seed, { cols: d.cols, rows: d.rows }); let r; while (!(r = it.next()).done);
  st = Sim.load(r.value, d);
} else {
  seed = +opt('seed', 11); map = opt('map', 'small');
  const it = G.generate(seed, { cols: SIZES[map][0], rows: SIZES[map][1] }); let r; while (!(r = it.next()).done);
  st = Sim.seed(r.value, seed, 'populous', null, {});
}
// the villages' winter hours are reckoned once the ice has formed in the run; a fresh start advances until they are
let days = 0;
while ((!st.winterHours || st.winterHours.some((x) => !x)) && days < 60 && !opt('load')) { Sim.advance(st, Sim.DAY); days++; }
const w = st.w, N = w.N, nb = w.nb, VH = VB['sim/villagehours'];
const DEP = { BOG: 2, IRON: 3, COPPER: 4, SILVER: 5, SALT: 8, PEAT: 9 };
const island = new Int32Array(N).fill(-1); let ni = 0;
for (let s = 0; s < N; s++) {
  if (w.water[s] || island[s] >= 0) continue;
  const q = [s]; island[s] = ni;
  for (let h = 0; h < q.length; h++) for (let k = 0; k < 6; k++) { const j = nb[q[h] * 6 + k]; if (j >= 0 && !w.water[j] && island[j] < 0) { island[j] = ni; q.push(j); } }
  ni++;
}
const islandSize = new Int32Array(ni); for (let i = 0; i < N; i++) if (island[i] >= 0) islandSize[island[i]]++;
const fromLand = new Int32Array(N).fill(-1), q0 = [];
for (let i = 0; i < N; i++) if (!w.water[i]) { fromLand[i] = 0; q0.push(i); }
for (let h = 0; h < q0.length; h++) for (let k = 0; k < 6; k++) { const j = nb[q0[h] * 6 + k]; if (j >= 0 && fromLand[j] < 0) { fromLand[j] = fromLand[q0[h]] + 1; q0.push(j); } }
const landSteps = (from, max = 1e9) => {
  const d = new Int32Array(N).fill(-1), q = [from]; d[from] = 0;
  for (let h = 0; h < q.length; h++) { if (d[q[h]] >= max) continue; for (let k = 0; k < 6; k++) { const j = nb[q[h] * 6 + k]; if (j >= 0 && !w.water[j] && d[j] < 0) { d[j] = d[q[h]] + 1; q.push(j); } } }
  return d;
};
const allotted = new Int32Array(N).fill(-1);
for (const v of st.villages) for (const t of v.wood || []) allotted[t] = v.id;
const alive = st.pawns.filter((p) => p.alive);
const hhAlive = st.households.filter((h) => !h.dissolved && h.members && h.members.length);
const salt = []; for (let i = 0; i < N; i++) if (w.deposit[i] === DEP.SALT) salt.push(i);
const nearest = (d, test) => { let best = null; for (let i = 0; i < N; i++) if (d[i] >= 0 && test(i) && (best === null || d[i] < best.steps)) best = { tile: i, steps: d[i] }; return best; };
const villages = st.villages.filter((v) => !v.dissolved).map((v) => {
  const d = landSteps(v.center);
  const farms = v.farmsteads.map((fid) => st.farmsteads[fid]).filter(Boolean);
  const hhs = farms.map((f) => (f.household !== null ? st.households[f.household] : null)).filter((h) => h && !h.dissolved && h.members && h.members.length);
  let fields = 0; for (const f of farms) fields += (f.fields || []).length;
  let woodTrees = 0; for (const t of v.wood || []) woodTrees += w.trees[t] || 0;
  let farTiles = 0, farTrees = 0, freeTiles = 0, freeTrees = 0;
  for (let i = 0; i < N; i++) if (d[i] >= 0 && d[i] <= 27 && w.treesMax[i] > 0) { farTiles++; farTrees += w.trees[i]; if (allotted[i] < 0) { freeTiles++; freeTrees += w.trees[i]; } }
  // landing: nearest land tile beside water
  let landing = null;
  for (let i = 0; i < N; i++) if (d[i] >= 0 && (landing === null || d[i] < landing.steps)) for (let k = 0; k < 6; k++) { const j = nb[i * 6 + k]; if (j >= 0 && w.water[j]) { landing = { tile: i, water: j, steps: d[i], ocean: !!w.ocean[j] }; break; } }
  const stream = nearest(d, (i) => w.river[i] >= 40);
  const brook = nearest(d, (i) => w.river[i] > 0);
  return { id: v.id, name: v.name, tile: v.center, col: v.center % w.COLS, row: Math.floor(v.center / w.COLS), x: Math.round(w.hx[v.center]), y: Math.round(w.hy[v.center]),
    island: island[v.center], islandSize: islandSize[island[v.center]], farms: farms.length, households: hhs.length,
    pop: hhs.reduce((s, h) => s + h.members.length, 0), fields, hearths: v.hearths ?? null, woodTiles: (v.wood || []).length, woodTrees: Math.round(woodTrees),
    farTiles, farTrees: Math.round(farTrees), freeTiles, freeTrees: Math.round(freeTrees),
    iron: nearest(d, (i) => w.deposit[i] === DEP.IRON), bog: nearest(d, (i) => w.deposit[i] === DEP.BOG), copper: nearest(d, (i) => w.deposit[i] === DEP.COPPER),
    stream: stream && { ...stream, flow: w.river[stream.tile] }, brook: brook && { ...brook, flow: w.river[brook.tile] },
    salt: salt.length ? nearest(d, (i) => i === salt[0]) : null, landing,
    houses: farms.map((f) => f.house) };
});
// boat hours between landings (water tiles within `reach` of land), as extract.js of the fair merchant
function boat(reach, perTile) {
  return villages.map((a) => {
    const d = new Int32Array(N).fill(-1), q = [];
    if (a.landing) { d[a.landing.water] = 1; q.push(a.landing.water); }
    for (let h = 0; h < q.length; h++) for (let k = 0; k < 6; k++) { const j = nb[q[h] * 6 + k]; if (j >= 0 && w.water[j] && fromLand[j] <= reach && d[j] < 0) { d[j] = d[q[h]] + 1; q.push(j); } }
    return villages.map((b) => (b.landing && d[b.landing.water] >= 0 ? +((d[b.landing.water] * perTile + 3) / 8).toFixed(2) : null));
  });
}
const idx = villages.map((v) => st.villages.indexOf(st.villages.find((x) => x.id === v.id)));
const land = [], winter = [];
for (const i of idx) { land.push([]); winter.push([]);
  for (const j of idx) { const l = VH.hoursBetween(st, i, j, 'land'), x = VH.hoursBetween(st, i, j, 'winter');
    land[land.length - 1].push(Number.isFinite(l) ? +l.toFixed(1) : null); winter[winter.length - 1].push(Number.isFinite(x) ? +x.toFixed(1) : null); } }
// deposits and the island's ore sites
const deposits = []; for (let i = 0; i < N; i++) if (w.deposit[i]) deposits.push([i, w.deposit[i], w.depositLeft ? w.depositLeft[i] : 0]);
// each rock iron ore tile as a mine site: its island, the nearest stream strong enough for a furnace's bellows (catchment 40+), the forest
// within 10 and 27 steps, the nearest village by land and the nearest shore (a landing for the iron's way out)
const mineSites = deposits.filter((x) => x[1] === DEP.IRON).map(([t]) => {
  const d = landSteps(t);
  let trees10 = 0, tiles10 = 0, trees27 = 0, tiles27 = 0;
  for (let i = 0; i < N; i++) if (d[i] >= 0 && w.treesMax[i] > 0) { if (d[i] <= 10) { tiles10++; trees10 += w.trees[i]; } if (d[i] <= 27) { tiles27++; trees27 += w.trees[i]; } }
  let shore = null;
  for (let i = 0; i < N && !shore; i++) {}
  for (let i = 0; i < N; i++) if (d[i] >= 0 && (shore === null || d[i] < shore.steps)) for (let k = 0; k < 6; k++) { const j = nb[i * 6 + k]; if (j >= 0 && w.water[j]) { shore = { tile: i, steps: d[i], ocean: !!w.ocean[j] }; break; } }
  const near = villages.map((v) => ({ id: v.id, steps: d[v.tile] })).filter((x) => x.steps >= 0).sort((a, b) => a.steps - b.steps)[0] || null;
  const stream = nearest(d, (i) => w.river[i] >= 40);
  return { tile: t, col: t % w.COLS, row: Math.floor(t / w.COLS), island: island[t], islandSize: islandSize[island[t]], biome: w.biome[t],
    stream: stream && { ...stream, flow: w.river[stream.tile] }, tiles10, trees10: Math.round(trees10), tiles27, trees27: Math.round(trees27), shore, village: near };
});
const doc = { seed, map, year: +(st.t / Sim.YEAR).toFixed(2), days, COLS: w.COLS, ROWS: w.ROWS, N, islands: ni,
  pop: alive.length, households: hhAlive.length, villages, mineSites, land, winter, boatSmall: boat(3, 0.5), boatLarge: boat(8, 0.35), saltSprings: salt, deposits,
  tiles: { water: Array.from(w.water), ocean: Array.from(w.ocean), biome: Array.from(w.biome), trees: Array.from(w.trees, (x) => Math.round(x)), treesMax: Array.from(w.treesMax),
    river: Array.from(w.river), elev: Array.from(w.he, (x) => +x.toFixed(3)), island: Array.from(island), allotted: Array.from(allotted), dev: Array.from(w.dev),
    hx: Array.from(w.hx, (x) => Math.round(x)), hy: Array.from(w.hy, (x) => Math.round(x)) } };
fs.writeFileSync(out, JSON.stringify(doc));
console.error(`seed ${seed} ${map} y${doc.year}: ${villages.length} villages, ${hhAlive.length} households, ${alive.length} people, ${ni} islands; salt ${salt}; wrote ${out}`);
