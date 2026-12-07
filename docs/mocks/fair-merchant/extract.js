// Fair merchant prototype (thread "Investigate the travelling fair merchant", 7 Dec 2026): throwaway, not game code.
// node docs/mocks/fair-merchant/extract.js SEED OUT.json [small|medium]
// Writes the facts the circuit model (circuit.py) reads from a real generated island, populous scenario:
//   villages (green tile, x, y, farms, island, landing tile and its walk, gathering host), the game's own walking hours between greens
//   by land and over a normal winter's ice (sim/villagehours), and two boat tables this prototype computes itself from the design's
//   Proposed boat rows (design 02, Boats: small boat 0.5 a tile of water within 3 tiles of land, large boat 0.35 a tile within 8,
//   3 to put out, read as costs in meadow steps, as TERRAIN's are, at SPEED 8 steps an hour; a landing is the shore tile nearest the green, used when within 2 h). The game has no boat table yet (VB-813).
const root = require('path').resolve(__dirname, '../../..');
const VB = require(root + '/src/load.js');
const fs = require('fs');
const [seedArg, out, size = 'small'] = process.argv.slice(2);
const SIZES = { small: [180, 130], medium: [280, 200] };
const G = VB['gen'];
const Sim = VB['sim'];
const it = G.generate(+seedArg, { cols: SIZES[size][0], rows: SIZES[size][1] });
let r;
while (!(r = it.next()).done);
const st = Sim.seed(r.value, +seedArg, 'populous', null, {});
let days = 0;
while ((!st.winterHours || st.winterHours.some((x) => !x)) && days < 60) {
  Sim.advance(st, Sim.DAY);
  days++;
}
const w = st.w, N = w.N, nb = w.nb, VH = VB['sim/villagehours'];
// land components (islands) by land neighbours
const island = new Int32Array(N).fill(-1);
let ni = 0;
for (let s = 0; s < N; s++) {
  if (w.water[s] || island[s] >= 0) continue;
  const q = [s];
  island[s] = ni;
  for (let h = 0; h < q.length; h++)
    for (let k = 0; k < 6; k++) {
      const j = nb[q[h] * 6 + k];
      if (j >= 0 && !w.water[j] && island[j] < 0) { island[j] = ni; q.push(j); }
    }
  ni++;
}
// water tiles' steps from land
const fromLand = new Int32Array(N).fill(-1), q0 = [];
for (let i = 0; i < N; i++) if (!w.water[i]) { fromLand[i] = 0; q0.push(i); }
for (let h = 0; h < q0.length; h++)
  for (let k = 0; k < 6; k++) {
    const j = nb[q0[h] * 6 + k];
    if (j >= 0 && fromLand[j] < 0) { fromLand[j] = fromLand[q0[h]] + 1; q0.push(j); }
  }
const STEP_H = 1 / 8 * 1.5; // a land step's hours to the shore: meadow's 1/8 h (SPEED 8) times 1.5 for rough ground (an assumption)
const villages = st.villages.map((v) => {
  // landing: the nearest land tile beside water, by steps over land from the green
  const seen = new Map([[v.center, 0]]), q = [v.center];
  let landing = -1, water = -1;
  for (let h = 0; h < q.length && landing < 0; h++) {
    const i = q[h];
    for (let k = 0; k < 6; k++) { const j = nb[i * 6 + k]; if (j >= 0 && w.water[j]) { landing = i; water = j; break; } }
    if (landing >= 0) break;
    for (let k = 0; k < 6; k++) { const j = nb[i * 6 + k]; if (j >= 0 && !w.water[j] && !seen.has(j)) { seen.set(j, seen.get(i) + 1); q.push(j); } }
  }
  return { id: v.id, name: v.name, tile: v.center, x: +w.hx[v.center].toFixed(0), y: +w.hy[v.center].toFixed(0), farms: v.farmsteads.length,
    island: island[v.center], landing, water, landingHours: landing >= 0 ? +(seen.get(landing) * STEP_H).toFixed(2) : null,
    ocean: water >= 0 ? !!w.ocean[water] : false,
    host: v.gathering ? v.gathering.host : null };
});
// land steps from each green to every tile of its island (a walker's steps; the model turns them into hours)
const stepsFrom = villages.map((v) => {
  const d = new Int32Array(N).fill(-1), q = [v.tile];
  d[v.tile] = 0;
  for (let h = 0; h < q.length; h++)
    for (let k = 0; k < 6; k++) { const j = nb[q[h] * 6 + k]; if (j >= 0 && !w.water[j] && d[j] < 0) { d[j] = d[q[h]] + 1; q.push(j); } }
  return d;
});
// a ferry: for each pair of islands that hold villages, the narrowest crossing by small boat (water within 3 tiles of land), from a shore
// tile of one to a shore tile of the other; the land merchant's way between islands is green -> crossing -> green (Kim, 7 Dec: the land
// merchant relies on ferries). Not in the game yet (design 02: "Not yet: a ferry kept at a crossing").
const isls = [...new Set(villages.map((v) => v.island))];
const ferries = [];
for (const A of isls) {
  const d = new Int32Array(N).fill(-1), from = new Int32Array(N).fill(-1), q = [];
  for (let i = 0; i < N; i++) if (island[i] === A) for (let k = 0; k < 6; k++) { const j = nb[i * 6 + k]; if (j >= 0 && w.water[j] && d[j] < 0) { d[j] = 1; from[j] = i; q.push(j); } }
  const best = new Map();
  for (let h = 0; h < q.length; h++) {
    const i = q[h];
    for (let k = 0; k < 6; k++) {
      const j = nb[i * 6 + k];
      if (j < 0) continue;
      if (!w.water[j]) { const B = island[j]; if (B !== A && isls.includes(B) && !best.has(B)) best.set(B, { a: from[i], b: j, tiles: d[i] }); continue; }
      if (fromLand[j] <= 3 && d[j] < 0) { d[j] = d[i] + 1; from[j] = from[i]; q.push(j); }
    }
  }
  for (const [B, f] of best) if (A < B) ferries.push({ A, B, ...f });
}
const ferry = villages.map((a) => villages.map((b) => {
  if (a.island === b.island) return null;
  let bestH = null;
  for (const f of ferries) {
    let x, y;
    if (f.A === a.island && f.B === b.island) { x = f.a; y = f.b; } else if (f.B === a.island && f.A === b.island) { x = f.b; y = f.a; } else continue;
    const s1 = stepsFrom[a.id][x], s2 = stepsFrom[b.id][y];
    if (s1 < 0 || s2 < 0) continue;
    const h = { walk: +((s1 + s2) * STEP_H).toFixed(1), water: +((f.tiles * 0.5 + 3) / 8).toFixed(2), tiles: f.tiles };
    if (!bestH || h.walk + h.water < bestH.walk + bestH.water) bestH = h;
  }
  return bestH;
}));
// boat hours between landings (water tiles only, within `reach` tiles of land), Dijkstra on uniform cost = BFS
function boat(reach, perTile) {
  const n = villages.length, T = [];
  for (const a of villages) {
    const d = new Int32Array(N).fill(-1), q = [];
    if (a.water >= 0) { d[a.water] = 1; q.push(a.water); }
    for (let h = 0; h < q.length; h++)
      for (let k = 0; k < 6; k++) {
        const j = nb[q[h] * 6 + k];
        if (j >= 0 && w.water[j] && fromLand[j] <= reach && d[j] < 0) { d[j] = d[q[h]] + 1; q.push(j); }
      }
    T.push(villages.map((b) => (b.water >= 0 && d[b.water] >= 0 ? +((d[b.water] * perTile + 3) / 8).toFixed(2) : null)));
  }
  return T;
}
const n = villages.length, land = [], winter = [];
for (let i = 0; i < n; i++) { land.push([]); winter.push([]);
  for (let j = 0; j < n; j++) {
    const l = VH.hoursBetween(st, i, j, 'land'), x = VH.hoursBetween(st, i, j, 'winter');
    land[i].push(Number.isFinite(l) ? +l.toFixed(1) : null); winter[i].push(Number.isFinite(x) ? +x.toFixed(1) : null); } }
const doc = { seed: +seedArg, size, days, W: w.W, H: w.H, islands: ni, villages, land, winter,
  boatSmall: boat(3, 0.5), boatLarge: boat(8, 0.35), ferries, ferry };
fs.writeFileSync(out, JSON.stringify(doc));
console.error(`seed ${seedArg}: ${n} villages on ${new Set(villages.map((v) => v.island)).size} islands; advanced ${days} days; wrote ${out}`);
