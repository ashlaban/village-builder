// @suite fast
// Cliffs (Kim, 20 and 21 Dec 2026): the generator lays them by a least drop (GenOptions cliffs; CLIFFS.drop when not given, 0 none):
// each stands on a side the land falls at least that far across, is set on both its tiles, joins a run, stands on no river's tile and
// walls no land off; and no walk steps over one, up or down: a route goes round, and the searches of what is in reach stop at it.
const VB = require('../src/load.js');
const { cliffBetween, cliffList, cliffHeight } = VB['world/cliffs'];
const { CLIFFS } = VB['gen/cliffs'];
const { slopeFactor, stepCost, walkable, partOf } = VB['sim/walking'];
const { findRoute, routeCost } = VB['sim/routes'];
const { bfs } = VB['sim/hex'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('CLIFFS FAIL:', m);
  }
};
const raise = (opt) => {
  const it = VB.gen.generate(3, { cols: 90, rows: 64, ...opt });
  let r;
  while (!(r = it.next()).done);
  return r.value;
};
// How many runs of cliffs, joined where their ends meet, are shorter than CLIFFS.run.
function shortRuns(x) {
  const runs = [];
  for (const [top, foot] of cliffList(x)) {
    const [mx, my] = [(x.hx[top] + x.hx[foot]) / 2, (x.hy[top] + x.hy[foot]) / 2],
      [dx, dy] = [x.hx[foot] - x.hx[top], x.hy[foot] - x.hy[top]],
      k = x.R / 2 / Math.hypot(dx, dy),
      ends = [1, -1].map((s) => `${Math.round(2 * (mx - s * dy * k))},${Math.round(2 * (my + s * dx * k))}`),
      met = runs.filter((r) => ends.some((e) => r.ends.has(e))),
      run = { n: 1, ends: new Set(ends) };
    for (const r of met) {
      run.n += r.n;
      for (const e of r.ends) run.ends.add(e);
      runs.splice(runs.indexOf(r), 1);
    }
    runs.push(run);
  }
  return runs.filter((r) => r.n < CLIFFS.run).length;
}
const DROP = CLIFFS.levels[3],
  plain = raise({ cliffs: 0 }),
  w = raise({ cliffs: DROP });

// none at 0, the game's own by default, and nothing else of the world moves with them
check(
  plain.cliff.every((c) => c === 0),
  'a world raised with cliffs: 0 has no cliff',
);
check(
  w.he.every((h, i) => h === plain.he[i]) && w.biome.every((b, i) => b === plain.biome[i]),
  'the cliffs change neither the heights nor the cover',
);

check(cliffList(raise({})).length > 0, "a world raised with no choice has the game's cliffs");

// where they stand
const all = cliffList(w);
check(all.length >= 6, `the steep world has cliffs (${all.length})`);
let low = 0,
  oneSided = 0,
  wet = 0,
  sea = 0;
for (const [top, foot, d] of all) {
  if ((cliffHeight(w, top) - cliffHeight(w, foot)) * w.metres < DROP - 1e-6) low++;
  if (!((w.cliff[foot] >> ((d + 3) % 6)) & 1) || !cliffBetween(w, foot, top) || !cliffBetween(w, top, foot)) oneSided++;
  if (w.river[top] || w.river[foot] || (w.water[top] && w.water[foot])) wet++;
  if (w.water[foot]) sea++;
}
check(low === 0, `every cliff falls at least ${DROP} m (${low} do not)`);
check(oneSided === 0, `every cliff is set on both its tiles (${oneSided} are not)`);
check(wet === 0, `no cliff on a river's tile or between two water tiles (${wet})`);

// no land walled off: the tiles a pawn walks between are the same pieces with the cliffs as without
const pieces = (x) => {
  const m = new Map();
  for (let i = 0; i < x.N; i++) {
    const p = partOf(x, i);
    if (p >= 0) m.set(p, (m.get(p) || 0) + 1);
  }
  return [...m.values()].sort((a, b) => b - a).join(',');
};
check(pieces(w) === pieces(plain), 'the cliffs wall no land off');

// no step over a cliff, either way, and the way round is found
const land = all.filter(([, foot]) => !w.water[foot]);
check(land.length > 0, 'some cliffs stand between two land tiles');
let crossed = 0,
  lost = 0,
  short = 0,
  reached = 0;
for (const [top, foot] of land.slice(0, 40)) {
  check(
    slopeFactor(w, top, foot) === Infinity && stepCost(w, foot, top) === Infinity,
    'a step over a cliff has no cost',
  );
  const p = findRoute(w, top, foot, 1e9);
  if (!p) {
    lost++;
    continue;
  }
  for (let k = 1; k < p.length; k++) if (cliffBetween(w, p[k - 1], p[k])) crossed++;
  if (p.length < 3 || !(routeCost(w, p) < Infinity)) short++;
  if (bfs(w, top, 1, walkable(w)).dist.has(foot)) reached++;
}
check(lost === 0, `the foot of a cliff is reached from its top by a way round (${lost} are not)`);
check(crossed === 0, `no route steps over a cliff (${crossed} steps do)`);
check(short === 0, `the way round is longer than the one step (${short})`);
check(reached === 0, `a search of what is in reach does not step over a cliff (${reached})`);
// a cliff left out so that no land is walled off leaves no lone face behind: every cliff of the land stands in a run of CLIFFS.run
{
  const { lay } = VB['gen/cliffs'],
    { mulberry32 } = VB['gen/noise'],
    t = require('./lib/tiny.js').tinyWorld(Array(20).fill('.'.repeat(20)));
  // land smoothed between 7 by 7 random heights; seeds where the open ground once cut a run short
  for (const seed of [50, 65, 99, 215]) {
    const r = mulberry32(seed),
      h = Array.from({ length: 49 }, () => r());
    for (let i = 0; i < t.N; i++) {
      const x = ((i % 20) / 19) * 5.99,
        y = (((i / 20) | 0) / 19) * 5.99,
        a = (y | 0) * 7 + (x | 0),
        [u, v] = [x % 1, y % 1];
      t.he[i] = (h[a] * (1 - u) + h[a + 1] * u) * (1 - v) + (h[a + 7] * (1 - u) + h[a + 8] * u) * v + 0.05;
    }
    Object.assign(t, lay({ ...t, level: new Float32Array(t.N) }, 200, 35));
    check(shortRuns(t) === 0, `land ${seed}: ${shortRuns(t)} runs of under ${CLIFFS.run} cliffs`);
  }
  check(shortRuns(w) === 0, `the world has ${shortRuns(w)} runs of under ${CLIFFS.run} cliffs`);
}
if (failed) process.exit(1);
console.log(
  `cliffs ok: ${all.length} cliffs (${sea} sea cliffs) at ${DROP} m on a 90 by 64 world, none walling land off`,
);
