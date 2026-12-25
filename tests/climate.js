// @suite integration
// Climate at generation (VB-342): the seed's wind, erosion, rain carried by the wind and moisture dealt out by it (src/gen/climate.ts).
// The rules on small made-up grids: rain falls on the side of a rainHill that faces the wind and less behind it; erosion lowers land, never
// moves the coast and never raises a cell above its neighbours' reach; moisture hands the old values out again in the order of wetness.
// On generated worlds: the same seed gives the same wind, rain, moisture and biomes; the land wet by its slopes is the moist land.
const VB = require('../src/load.js'),
  G = VB.gen,
  C = VB['gen/climate'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('CLIMATE FAIL:', m);
  }
};
// generated anew each time, on the roomy island of tests/lib/probe.js (VB-862: six 120 by 85 maps took 3 s)
const world = (seed) => require('./lib/probe.js').generate(seed, require('./lib/probe.js').ROOMY);
const same = (a, b) => Buffer.compare(Buffer.from(a.buffer), Buffer.from(b.buffer)) === 0;
const mean = (a) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);

// 1. A ridge across the wind: an island from x = 20 to 60, its crest at 40, sea around it.
const CW = 81,
  CH = 24,
  ridge = new Float32Array(CW * CH);
for (let y = 0; y < CH; y++)
  for (let x = 0; x < CW; x++)
    ridge[y * CW + x] = x < 20 || x > 60 || y < 2 || y > CH - 3 ? -0.2 : 0.05 + 0.6 * (1 - Math.abs(x - 40) / 20);
const side = (rain, x0, x1) => {
  const v = [];
  for (let y = 6; y < CH - 6; y++) for (let x = x0; x < x1; x++) v.push(rain[y * CW + x]);
  return mean(v);
};
// Rain reads the relief smoothed over CLIMATE.rainReach (1.5 km), so its rainHill is broader: an island from x = 40 to 200 coarse cells
// (8 km), its crest at 120, 210 m high on a world of 350 m a unit, sea around it.
const RW = 241,
  RH = 101,
  rainHill = new Float32Array(RW * RH);
for (let y = 0; y < RH; y++)
  for (let x = 0; x < RW; x++)
    rainHill[y * RW + x] = x < 40 || x > 200 || y < 5 || y > RH - 6 ? -0.2 : 0.02 + 0.6 * (1 - Math.abs(x - 120) / 80);
const slope = (rain, x0, x1) => {
  const v = [];
  for (let y = 30; y < RH - 30; y++) for (let x = x0; x < x1; x++) v.push(rain[y * RW + x]);
  return mean(v);
};
const east = C.rainfall(rainHill, RW, RH, [1, 0], 350),
  west = C.rainfall(rainHill, RW, RH, [-1, 0], 350);
check(
  slope(east, 50, 115) > 1.5 * slope(east, 126, 191),
  `wind to the east: the west slope gets ${slope(east, 50, 115).toFixed(0)} mm, the east ${slope(east, 126, 191).toFixed(0)}`,
);
check(slope(west, 126, 191) > 1.5 * slope(west, 50, 115), 'wind to the west: the east slope is the wet one');
check(
  Math.abs(slope(east, 50, 115) - slope(west, 126, 191)) < 1e-3,
  `the two winds mirror each other: ${slope(east, 50, 115)} ${slope(west, 126, 191)}`,
);
// in mm a year (CLIMATE.coastMm on flat land fed by the sea): the windward slope of a 210 m rainHill within what Swedish rainHills get
check(
  slope(east, 50, 115) > 700 && slope(east, 50, 115) < 1200 && slope(east, 126, 191) > 350,
  `rain in mm a year: windward ${slope(east, 50, 115).toFixed(0)}, lee ${slope(east, 126, 191).toFixed(0)}`,
);
// the air drifts along the flow it is given, not the open wind: a flow from the east on a wind from the west wets the east slope
{
  const U = new Float32Array(RW * RH).fill(-1),
    V = new Float32Array(RW * RH),
    bent = C.rainfall(rainHill, RW, RH, [1, 0], 350, { U, V });
  check(
    Math.abs(slope(bent, 126, 191) - slope(west, 126, 191)) < 1e-3,
    'rain follows the flow it is given, not the open wind',
  );
}
// heights are read in metres: the same rainHill on a world of 120 m a unit is lower and gets less rain on its windward side
check(
  slope(C.rainfall(rainHill, RW, RH, [1, 0], 120), 50, 115) < slope(east, 50, 115),
  'a rainHill lower in metres gets less rain on its windward side',
);
for (const dir of [
  [0.6, 0.8],
  [-0.8, 0.6],
  [0, -1],
  [0.7071, -0.7071],
]) {
  const r = C.rainfall(ridge, CW, CH, dir);
  check(
    r.every((v) => v >= 0 && Number.isFinite(v)) && r.some((v) => v > 0),
    `rain is finite and falls for the wind ${dir}`,
  );
}

// 2. Erosion: a cone with a notch. The coast stays, nothing rises above the peak, the land loses height, and it is the same every time.
const cone = () => {
  const z = new Float32Array(60 * 60);
  for (let y = 0; y < 60; y++)
    for (let x = 0; x < 60; x++) {
      const d = Math.hypot(x - 30, y - 30);
      z[y * 60 + x] = d > 24 ? -0.1 : 0.02 + 0.8 * (1 - d / 24) + 0.03 * Math.sin(x * 1.7) * Math.cos(y * 1.3);
    }
  return z;
};
const before = cone(),
  after = cone(),
  again = cone();
C.erode(after, 60, 60);
C.erode(again, 60, 60);
check(
  before.every((v, k) => v > 0 === after[k] > 0),
  'erosion moves the coast',
);
check(
  Math.max(...after) <= Math.max(...before) &&
    mean(Array.from(after).filter((v) => v > 0)) < mean(Array.from(before).filter((v) => v > 0)),
  'erosion does not lower the land',
);
check(same(after, again), 'erosion differs between runs');
const dr = C.drainage(after, 60, 60);
let climbs = 0;
for (const k of dr.order) if (dr.down[k] < 0) climbs++;
check(dr.order.length === after.filter((v) => v > 0).length && !climbs, 'not every land cell drains to water');
check(
  dr.order.every(
    (k, n) =>
      !n || dr.fill[dr.order[n - 1]] < dr.fill[k] || (dr.fill[dr.order[n - 1]] === dr.fill[k] && dr.order[n - 1] < k),
  ),
  'the drainage is not listed by water level, then cell',
);

// 2b. Lakes (gen/climate pools): a bowl with no way out fills to its rim and is one lake, at its own level, low by the sea or high in
// the hills; a hollow of a few cells is no lake; the sea is not touched. Below the old shoreline (clayLine) the bowl's floor is clay:
// water d metres deep stands d / (1 + d / clayDepth); above it the ground is left as it was.
const bowl = (base, r) => {
  const z = new Float32Array(60 * 60);
  for (let y = 0; y < 60; y++)
    for (let x = 0; x < 60; x++) {
      const d = Math.hypot(x - 30, y - 30);
      z[y * 60 + x] = d > 26 ? -0.1 : d < r ? base - 0.05 * (1 - d / r) : base + 0.02 + 0.001 * (26 - d);
    }
  return z;
};
{
  for (const [base, metres] of [
    [0.06, 120],
    [0.4, 350],
  ]) {
    const z = bowl(base, 8),
      was = Float32Array.from(z),
      p = C.pools(z, 60, 60, metres),
      mid = 30 * 60 + 30,
      cells = p.lake.filter((l) => l === 0).length,
      rim = base + 0.02 + 0.001 * 18,
      clay = rim * metres < C.CLIMATE.clayLine,
      d = (p.fill[mid] - was[mid]) * metres,
      want = clay ? d / (1 + d / C.CLIMATE.clayDepth) : d;
    check(
      p.lakes === 1 && cells > 100 && p.lake[mid] === 0 && p.lake[30 * 60 + 45] < 0,
      `a bowl at ${base} is one lake (${p.lakes} lakes, ${cells} cells), its rim land`,
    );
    check(
      Math.abs(p.fill[mid] - rim) < 0.002,
      `the lake stands at its rim (${p.fill[mid].toFixed(3)} vs ${rim.toFixed(3)})`,
    );
    check(
      Math.abs((p.fill[mid] - z[mid]) * metres - want) < 0.01 && z.every((v, k) => p.lake[k] === 0 || v === was[k]),
      `a lake ${clay ? 'below' : 'above'} the old shoreline is ${((p.fill[mid] - z[mid]) * metres).toFixed(1)} m deep, not ${want.toFixed(1)}`,
    );
    check(p.sea[0] === 1 && p.lake[0] === -1, 'the sea is made a lake');
  }
  check(C.pools(bowl(0.06, 1.2), 60, 60).lakes === 0, 'a hollow of a few cells is made a lake');
}
// 2c. Rivers (gen/climate riverErode): a pass wears the slopes running into a lake and lays the load on its floor, never above the
// surface; the lake's level (its outlet) does not rise; the same each run. The bowl's sides rise outwards but for a channel out.
{
  const z = bowl(0.4, 8);
  for (let k = 0; k < z.length; k++) {
    const x = (k % 60) - 30,
      y = ((k / 60) | 0) - 30,
      d = Math.hypot(x, y);
    if (d > 8 && d <= 26 && !(x > 0 && Math.abs(y) <= 1)) z[k] = 0.42 + (0.3 * (d - 8)) / 18;
  }
  const was = Float32Array.from(z),
    again = Float32Array.from(z),
    before = C.pools(Float32Array.from(z), 60, 60, 350),
    mid = 30 * 60 + 30;
  C.riverErode(z, 60, 60, 350);
  C.riverErode(again, 60, 60, 350);
  const after = C.pools(Float32Array.from(z), 60, 60, 350),
    worn = z.filter((v, k) => v < was[k] - 1e-6).length;
  check(before.lake[mid] === 0, 'the test bowl holds no lake');
  check(worn > 100, `a river pass wears ${worn} cells of the slopes`);
  check(
    z[mid] > was[mid] && z[mid] <= before.fill[mid],
    `the lake floor is not raised by its load (${was[mid]} -> ${z[mid]})`,
  );
  check(after.fill[mid] <= before.fill[mid] + 1e-6, 'the river pass raises the lake surface');
  check(same(z, again), 'the river pass differs between runs');
}

// 3. Moisture: the old values, in the order of wetness.
{
  const tiles = [4, 1, 7, 2],
    wet = [0, 0.9, 0.1, 0, 0.5, 0, 0, 0.5],
    was = Float32Array.from([0, 0.2, 0.8, 0, 0.6, 0, 0, 0.4]),
    hm = Float32Array.from(was);
  C.moisture(tiles, wet, was, hm);
  check(
    Math.abs(hm[2] - 0.2) < 1e-6 &&
      Math.abs(hm[4] - 0.4) < 1e-6 &&
      Math.abs(hm[7] - 0.6) < 1e-6 &&
      Math.abs(hm[1] - 0.8) < 1e-6,
    `moisture by wetness: ${Array.from(hm).join(' ')}`,
  );
  check(hm[0] === 0 && hm[3] === 0, 'moisture is written off the listed tiles');
}

// 3b. Shelter: on the ridge of 1, a tile per coarse cell, the slope behind the crest is in the lee of the wind and the slope that faces it
// is not; the wind turned round turns the two about; water has none.
const lee = (dir) => {
  const STEP = 16,
    N = CW * CH,
    hx = new Float32Array(N),
    hy = new Float32Array(N),
    land = [];
  for (let k = 0; k < N; k++) {
    hx[k] = (k % CW) * STEP;
    hy[k] = ((k / CW) | 0) * STEP;
    if (ridge[k] > 0) land.push(k);
  }
  const csample = (arr, x, y) => VB['world/grid'].csample({ STEP, CW, CH }, arr, x, y);
  return C.shelter({ elev: ridge, CW, CH, csample, hx, hy, hm: new Float32Array(N), N, land, HW: 3 * STEP, STEP }, dir);
};
const shE = lee([1, 0]),
  shW = lee([-1, 0]);
check(
  side(shE, 42, 50) > 0.2 && side(shE, 30, 39) === 0,
  `wind to the east: shelter ${side(shE, 42, 50).toFixed(2)} behind the crest, ${side(shE, 30, 39).toFixed(2)} on its face`,
);
check(side(shW, 30, 38) > 0.2 && side(shW, 41, 50) === 0, 'wind to the west: the west slope is the lee');
check(C.CLIMATE.metres === VB['gen/water'].WATERTABLE.metres, 'shelter and the water table read heights alike');
check(
  shE.every((v, k) => v >= 0 && v <= 1 && (ridge[k] > 0 || v === 0)),
  'shelter is out of 0..1, or on water',
);
// the generated woods (Kim, 20 Dec 2026): a row of tiles a hex apart, the wind to the east, a wood on tile 3; under the trees woodIn, behind
// them the windbreak rule from the wood's near edge (0.66, 0.26, 0.07 at 1, 2, 3 hexes), none upwind or beyond; what is left multiplies
{
  const n = 10,
    HW = 10,
    nb = new Int32Array(6 * n).fill(-1),
    hx = new Float32Array(n),
    hy = new Float32Array(n),
    base = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    hx[k] = k * HW;
    if (k + 1 < n) nb[6 * k] = k + 1;
    if (k > 0) nb[6 * k + 3] = k - 1;
  }
  base[5] = 0.5;
  const land = [...Array(n).keys()],
    sh = C.woodShelter({ N: n, nb, hx, hy, HW, land }, base, (k) => k === 3, [1, 0]),
    want = [0, 0, 0, C.CLIMATE.woodIn, 0.66, 1 - 0.5 * (1 - 0.26), 0.07, 0, 0, 0];
  check(
    want.every((v, k) => Math.abs(sh[k] - v) < 0.01),
    `woods: shelter ${[...sh].map((v) => v.toFixed(2)).join(' ')}, wanted ${want.map((v) => v.toFixed(2)).join(' ')}`,
  );
}

// 4. The airflow (Kim, 16 Dec 2026): a round hill in open sea, the wind to the east. In a layer lower than its top the air stops on it and
// goes round, quicker past its flanks; in a deep layer it crosses, a little quicker on the crest. Pressure is higher in front of the hill
// than on its flanks, and the open sea far up the wind has the open wind.
const FW = 120,
  FH = 90,
  hill = new Float32Array(FW * FH).fill(-0.2);
for (let y = 0; y < FH; y++)
  for (let x = 0; x < FW; x++) {
    const r = Math.hypot(x - 60, y - 45);
    if (r < 15) hill[y * FW + x] = 0.9 * Math.cos((r / 15) * (Math.PI / 2)) + 0.01;
  }
const fl = (layer) => {
  const a = C.airflow(hill, FW, FH, [1, 0], layer),
    at = (x, y) => {
      const k = Math.round(y / a.F) * a.AW + Math.round(x / a.F);
      return { s: Math.hypot(a.u[k], a.v[k]), p: a.p[k] };
    };
  return { top: at(60, 45), flank: at(60, 45 - 18), front: at(42, 45), sea: at(3, 45) };
};
const low = fl(100),
  deep = fl(600);
check(low.top.s === 0, `a hill above the air layer still has wind on its top (${low.top.s.toFixed(2)})`);
check(low.flank.s > 1.05, `air going round the hill is not quicker past its flank (${low.flank.s.toFixed(2)})`);
check(deep.top.s > 1 && deep.top.s < 1.5, `a deep layer crosses the hill at ${deep.top.s.toFixed(2)} of the open wind`);
check(low.front.p > low.flank.p && deep.front.p > deep.top.p, 'pressure is not higher in front of the hill');
check(Math.abs(deep.sea.s - 1) < 0.05, `the open sea up the wind has ${deep.sea.s.toFixed(2)} of the open wind`);
// Stability (Kim, 17 Dec 2026): in stable air (3) the wind crossing the hill at 300 m is slower on its crest than in neutral air and
// turns more on its flank; a level island keeps the open wind at any stability.
const turn = (a, x, y) => {
  const k = Math.round(y / a.F) * a.AW + Math.round(x / a.F);
  return { s: Math.hypot(a.u[k], a.v[k]), deg: Math.abs((Math.atan2(a.v[k], a.u[k]) * 180) / Math.PI) };
};
const neutral = C.airflow(hill, FW, FH, [1, 0], 300, C.CLIMATE.metres, 1),
  stable = C.airflow(hill, FW, FH, [1, 0], 300, C.CLIMATE.metres, 3),
  flat = C.airflow(
    hill.map((h) => (h > 0 ? 0.5 : h)),
    FW,
    FH,
    [1, 0],
    300,
    C.CLIMATE.metres,
    3,
  );
check(turn(stable, 60, 45).s < turn(neutral, 60, 45).s, 'stable air is no slower on the crest than neutral air');
check(
  turn(stable, 52, 36).deg > turn(neutral, 52, 36).deg + 2,
  'stable air turns no more on the flank than neutral air',
);
check(
  Math.abs(turn(flat, 60, 45).s - 1) < 0.05,
  `stable air over a level island moves at ${turn(flat, 60, 45).s.toFixed(2)}`,
);

// 5. Generated worlds.
const winds = [];
for (const seed of [3, 7, 42]) {
  const w = world(seed),
    w2 = world(seed);
  check(
    w.wind[0] === w2.wind[0] &&
      w.wind[1] === w2.wind[1] &&
      same(w.rain, w2.rain) &&
      same(w.hm, w2.hm) &&
      same(w.biome, w2.biome) &&
      same(w.shelter, w2.shelter) &&
      same(w.flow, w2.flow) &&
      same(w.pressure, w2.pressure) &&
      same(w.elev, w2.elev),
    `seed ${seed}: the climate differs between generations`,
  );
  check(Math.abs(Math.hypot(w.wind[0], w.wind[1]) - 1) < 1e-9, `seed ${seed}: the wind is not a unit vector`);
  winds.push(Math.atan2(w.wind[1], w.wind[0]));
  const land = [];
  let off = 0;
  for (let i = 0; i < w.N; i++) {
    if (!(w.rain[i] >= 0 && w.rain[i] <= 3000) || (w.water[i] && w.rain[i] !== 0)) off++;
    if (!(w.shelter[i] >= 0 && w.shelter[i] <= 1) || (w.water[i] && w.shelter[i] !== 0)) off++;
    if (!w.water[i]) land.push(i);
  }
  check(!off, `seed ${seed}: ${off} tiles with rain out of 0..3000 mm or shelter out of 0..1, or on water`);
  // moisture follows the local wetness (gen/climate rawWet), not the regional rain in mm
  const wetC = C.rawWet(w),
    wetAt = (i) => VB['world/grid'].csample(w, wetC, w.hx[i], w.hy[i]);
  land.sort((a, b) => wetAt(a) - wetAt(b));
  const q = land.length >> 2,
    dry = mean(land.slice(0, q).map((i) => w.hm[i])),
    wet = mean(land.slice(-q).map((i) => w.hm[i]));
  check(
    wet > dry + 0.15,
    `seed ${seed}: the wettest quarter of the land has moisture ${wet.toFixed(2)}, the driest ${dry.toFixed(2)}`,
  );
}
check(new Set(winds.map((a) => a.toFixed(3))).size === winds.length, 'the seeds share a wind');

// The normal per tile (world/climate tiles; Kim, 19 Dec 2026): on a strip of land 40 tiles wide between open sea on the west and the
// map's east edge, flat at sea level on one row's latitude, the coast is milder in January and cooler in July than the far inland, by
// at most NORMAL.seaJan and seaJul; and a hill is colder by the lapse.
{
  const WC = VB['world/climate'],
    NO = WC.NORMAL,
    COLS = 60,
    ROWS = 3,
    N = COLS * ROWS,
    nb = new Int32Array(N * 6).fill(-1),
    water = new Uint8Array(N),
    ocean = new Uint8Array(N),
    landDist = new Int16Array(N),
    he = new Float32Array(N),
    hx = new Float32Array(N),
    hy = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const x = i % COLS;
    hx[i] = 10 * i;
    nb[i * 6] = x > 0 ? i - 1 : -1;
    nb[i * 6 + 1] = x < COLS - 1 ? i + 1 : -1;
    water[i] = ocean[i] = x < 20 ? 1 : 0;
    landDist[i] = Math.max(0, 20 - x);
    he[i] = x === 50 ? 1 : 0.01;
  }
  const t = WC.tiles({ N, nb, ocean, landDist, water, he, hx, hy, metres: 300, lat: 59, ROWS: 1, COLS: N }),
    coast = 21,
    inland = 45;
  check(
    t.tJan[coast] > t.tJan[inland] + 0.5,
    `the coast's January ${t.tJan[coast].toFixed(2)}, inland ${t.tJan[inland].toFixed(2)}`,
  );
  check(
    t.tJul[coast] < t.tJul[inland] - 0.3,
    `the coast's July ${t.tJul[coast].toFixed(2)}, inland ${t.tJul[inland].toFixed(2)}`,
  );
  check(t.tJan[coast] - t.tJan[inland] <= NO.seaJan, 'the sea moves January by at most seaJan');
  check(
    Math.abs(t.tJul[54] - t.tJul[50] - (NO.lapseKm * (300 - 3)) / 1000) < 0.1,
    `the hill 300 m up is ${(t.tJul[54] - t.tJul[50]).toFixed(2)} degrees colder in July`, // 54: out of the hollow at its foot
  );
  check(t.hold[0] === 1 && t.hold[COLS - 1] < t.hold[coast], 'the open sea is held whole, the far inland least');
}
// Local warmth (Kim, 20 Dec 2026): a column of land tiles a hex apart north to south (the map's y grows southwards), no sea. Its upper
// half falls 18 m a hex to the south (tan 0.12, a 7 degree south slope): warmer in July, beside the lapse, by sunJul x slope / sunSlope; a pit 40 m deep in its lower, level half is a full frost hollow, hollowJan and hollowJul colder.
{
  const WC = VB['world/climate'],
    NO = WC.NORMAL,
    N = 24,
    nb = new Int32Array(N * 6).fill(-1),
    zero = new Uint8Array(N),
    landDist = new Int16Array(N).fill(99),
    he = new Float32Array(N),
    hx = new Float32Array(N),
    hy = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    nb[i * 6 + 1] = i > 0 ? i - 1 : -1; // north
    nb[i * 6 + 4] = i < N - 1 ? i + 1 : -1; // south
    hy[i] = 10 * i;
    he[i] = (i < 12 ? 300 - 18 * i : 100) / 300;
  }
  he[18] = 60 / 300;
  const t = WC.tiles({ N, nb, ocean: zero, landDist, water: zero, he, hx, hy, metres: 300, lat: 59, ROWS: 1, COLS: N }),
    lw = WC.localWarmth({ N, nb, water: zero, he, hx, hy, metres: 300 }),
    lapse = (m) => (NO.lapseKm * m) / 1000,
    slope = 18 / NO.hexMetres;
  check(
    Math.abs(lw.sun[6] - slope) < 1e-4 && lw.hollow[6] < 1e-4,
    `the slope reads ${lw.sun[6].toFixed(3)} (hollow ${lw.hollow[6]}), wanted ${slope}`,
  );
  check(
    Math.abs(t.tJul[6] - t.tJul[15] + lapse(192 - 100) - (NO.sunJul * slope) / NO.sunSlope) < 0.01,
    `a south slope's July is ${(t.tJul[6] - t.tJul[15] + lapse(192 - 100)).toFixed(2)} warmer than level ground, beside the lapse`,
  );
  check(lw.hollow[18] === 1 && lw.sun[18] === 0, `the pit is a hollow of ${lw.hollow[18]}`);
  check(
    Math.abs(t.tJan[18] - t.tJan[15] - lapse(40) + NO.hollowJan) < 0.01 &&
      Math.abs(t.tJul[18] - t.tJul[15] - lapse(40) + NO.hollowJul) < 0.01,
    `the frost hollow: January ${(t.tJan[18] - t.tJan[15] - lapse(40)).toFixed(2)}, July ${(t.tJul[18] - t.tJul[15] - lapse(40)).toFixed(2)}`,
  );
}
if (failed) process.exit(1);
console.log(
  `climate ok: a hill is wet where it faces the wind (${slope(east, 50, 115).toFixed(0)} mm, ${slope(east, 126, 191).toFixed(0)} in its lee); erosion keeps the coast; ` +
    `moisture follows wetness; the lee of the ridge is sheltered (${side(shE, 42, 50).toFixed(2)}); ` +
    `air stops on a hill above its layer and passes its flanks at ${low.flank.s.toFixed(2)}, crosses it at ${deep.top.s.toFixed(2)} in a deep one; seeds 3, 7 and 42 repeat, winds at ${winds.map((a) => Math.round((a * 180) / Math.PI)).join(', ')} degrees`,
);
