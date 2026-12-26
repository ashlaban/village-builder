// @suite integration
// The provinces height model (gen/relief; Kim, 17 Dec 2026): plains, uplands and mountains to 350 m on the noise's own coastline, and
// erosion's drainage down the steepest way (gen/climate steepest): on a plane tilted to the east-north-east the water runs east, not
// along the first neighbour the flood met.
const VB = require('../src/load.js'),
  C = VB['gen/climate'],
  R = VB['gen/relief'];
const { generated } = require('./lib/worlds.js');
// generated whole, as the editor raises it: 120 by 85 tiles (a probe island is too small to hold a mountain under the coast's slope)
const world = (heightModel, windFrom, relief) => {
  return generated(7, { cols: 120, rows: 85, heightModel, windFrom, relief });
};
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('RELIEF FAIL:', m);
  }
};
// Shares that leave no plains ask for none, whatever the rounding (1 - 0.7 - 0.3 is not 0).
for (const share of [
  [0, 0.7, 0.3],
  [0, 0.8, 0.2],
  [0, 0.45, 0.55],
])
  check(R.sharesOf(share)[0] === 0, `no plains asked for in ${share}: ${R.sharesOf(share)[0]}`);
// 1. Drainage on a tilted plane: falling 1 a cell eastwards and 0.3 northwards, sea on the east edge.
const CW = 30,
  CH = 20,
  z = new Float32Array(CW * CH);
for (let y = 0; y < CH; y++)
  for (let x = 0; x < CW; x++) z[y * CW + x] = x === CW - 1 ? -0.1 : 0.01 * (CW - x) + 0.003 * y;
const dr = C.drainage(z, CW, CH);
let eastward = 0,
  land = 0;
for (let y = 2; y < CH - 2; y++)
  for (let x = 2; x < CW - 3; x++) {
    const k = y * CW + x;
    land++;
    if (dr.down[k] === k + 1) eastward++;
  }
check(eastward === land, `water runs east on ${eastward} of ${land} cells of an eastward plane`);
// 2. A world in each model.
const noise = world('noise'),
  prov = world('provinces');
const metres = (w) => {
  const a = [];
  for (let i = 0; i < w.N; i++) if (!w.water[i]) a.push(w.he[i] * w.metres);
  return a.sort((x, y) => x - y);
};
const mn = metres(noise),
  mp = metres(prov),
  low = mp.filter((m) => m < 25).length / mp.length,
  high = mp.filter((m) => m > 150).length / mp.length;
check(
  noise.heightModel === 'noise' && noise.metres === C.CLIMATE.metres,
  'the noise model is the default, 1.0 = 120 m',
);
check(prov.heightModel === 'provinces' && prov.metres === R.RELIEF.metres, 'the provinces model reads 1.0 as 350 m');
check(
  mp[mp.length - 1] <= R.RELIEF.mountains[1] + 1,
  `no land above ${R.RELIEF.mountains[1]} m (${mp[mp.length - 1].toFixed(0)})`,
);
check(low > 0.35, `plains: ${(100 * low).toFixed(0)}% of the land below 25 m`);
check(high > 0.01, `mountains: ${(100 * high).toFixed(1)}% of the land above 150 m`);
let coast = 0;
for (let i = 0; i < noise.N; i++) coast += noise.water[i] !== prov.water[i] ? 1 : 0;
// (the provinces erode harder and pond other lakes, so a few shores move)
check(
  coast / noise.N < 0.05,
  `the coastline is the noise's: ${coast} of ${noise.N} tiles changed between land and water`,
);
// 3. The shape asked for (Kim, 20 Dec 2026): the provinces' shares and where the mountains form. No mountains and few uplands leave
// the land low; much mountain raises it; Core gathers the high ground nearer the map's middle than Rim does.
const above = (w, m) => metres(w).filter((x) => x > m).length / metres(w).length;
const flat = world('provinces', undefined, { share: [0.9, 0.1, 0] }),
  steep = world('provinces', undefined, { share: [0.2, 0.5, 0.3] });
check(
  above(flat, 150) === 0 && above(flat, 60) < 0.03,
  `flat: ${(100 * above(flat, 60)).toFixed(1)}% above 60 m, none above 150 m`,
);
check(
  above(steep, 150) > 2 * high,
  `rugged: ${(100 * above(steep, 150)).toFixed(1)}% above 150 m (default ${(100 * high).toFixed(1)}%)`,
);
const middle = (w) => {
  let s = 0,
    n = 0;
  for (let i = 0; i < w.N; i++)
    if (!w.water[i] && w.he[i] * w.metres > 100) {
      s += Math.hypot(w.hx[i] / w.H - w.W / w.H / 2, w.hy[i] / w.H - 0.5);
      n++;
    }
  return s / n;
};
const core = world('provinces', undefined, { layout: 'core' }),
  rim = world('provinces', undefined, { layout: 'rim' });
check(
  middle(core) < middle(rim) - 0.1,
  `core's high ground ${middle(core).toFixed(2)} from the middle, rim's ${middle(rim).toFixed(2)}`,
);
// Tilt toward the west raises the west; toward the east, the east (the mean map x of the land above 100 m, in map heights)
const highX = (w) => {
  let s = 0,
    n = 0;
  for (let i = 0; i < w.N; i++)
    if (!w.water[i] && w.he[i] * w.metres > 100) {
      s += w.hx[i] / w.H;
      n++;
    }
  return s / n;
};
const west = world('provinces', undefined, { layout: 'tilt', dir: 270 }),
  east = world('provinces', undefined, { layout: 'tilt', dir: 90 });
check(
  highX(west) < highX(east) - 0.3,
  `tilt: high ground at x ${highX(west).toFixed(2)} (west), ${highX(east).toFixed(2)} (east)`,
);
// Steeper shores let the coast's belt rise higher, and its gaps keep the interiors draining rather than ponding into lakes
const lakes = (w) => w.water.filter((v, i) => v && !w.ocean[i]).length / metres(w).length;
const coast1 = world('provinces', undefined, { layout: 'coast' }),
  coast3 = world('provinces', undefined, { layout: 'coast', steep: 3 });
check(
  above(coast3, 60) > above(coast1, 60),
  `coast: ${(100 * above(coast1, 60)).toFixed(1)}% above 60 m, steep x3 ${(100 * above(coast3, 60)).toFixed(1)}%`,
);
check(lakes(coast3) < 0.05, `coast steep x3: lakes ${(100 * lakes(coast3)).toFixed(1)}% of the land`);
const arch = world('provinces', undefined, { layout: 'arch' });
check(
  arch.he.some((v, i) => v !== prov.he[i]),
  'the arch moves the high ground',
);
if (failed) process.exit(1);
console.log(
  `relief ok: drainage runs down the steepest way; provinces: ${(100 * low).toFixed(0)}% of the land below 25 m, ` +
    `${(100 * high).toFixed(1)}% above 150 m, top ${mp[mp.length - 1].toFixed(0)} m (noise: top ${mn[mn.length - 1].toFixed(0)} m)`,
);
