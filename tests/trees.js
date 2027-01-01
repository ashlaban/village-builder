// @suite integration
// Trees per forest tile: seeding, felling, regrowth over 30 years, clearing to meadow, and the drawing stages.
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  F = VB['sim/forest'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('TREES FAIL:', m);
  }
};
// generated anew each time, for the seeding's determinism, on the small island of tests/lib/probe.js (VB-862: the full map took 2 s each)
const world = (seed) => require('./lib/probe.js').generate(seed);
const w1 = world(1), // seed 1 since the seed's wind blows from the south-west to west (20 Dec 2026): on 7 the felled tile's spare lay nearer another green (sim/territory woodWhy takes it, reckonWood does not); 7 before
  w2 = world(1);

// seeding: deterministic, 60 (broadleaf) or 80 (pine) +-20% on forest tiles, 0 elsewhere
check(
  Buffer.compare(Buffer.from(w1.trees.buffer), Buffer.from(w2.trees.buffer)) === 0,
  'trees differ between two generations of seed 1',
);
let forest = 0;
for (let i = 0; i < w1.N; i++) {
  const b = w1.biome[i],
    base = b === VB['world/biomes'].B.PINE ? 80 : b === VB['world/biomes'].B.FOREST ? 60 : 0;
  if (!base) {
    check(w1.trees[i] === 0 && w1.treesMax[i] === 0, `tile ${i} is not forest but has trees`);
    continue;
  }
  forest++;
  if (w1.treesMax[i] < base * 0.8 - 1 || w1.treesMax[i] > base * 1.2 + 1 || w1.trees[i] !== w1.treesMax[i])
    check(false, `tile ${i} has ${w1.trees[i]} of ${w1.treesMax[i]}, base ${base}`);
}
check(forest > 75, 'too few forest tiles'); // 100 until marsh stood at any height (20 Dec 2026), which took the wettest pine

// felling and clearing
const st = Sim.seed(w1, 1, 'founders'),
  v = st.villages[0],
  lot = v.wood.find((t) => w1.soil[t] === VB['world/terrain'].SOIL.TILL), // the first on till, which clears to meadow (stony ground clears
  // to hills: the first tile of the wood was stony once lakes stood at their own level, 20 Dec 2026)
  max = w1.treesMax[lot],
  YEAR_DAYS = Sim.YEAR_DAYS;
check(max > 0 && w1.trees[lot] === max, "the village wood's first tile is not a full forest tile");
F.fellTree(st, lot);
check(w1.trees[lot] === max - 1 && st.regrow.has(lot), 'one trip did not fell exactly one tree');

// regrowth: linear, from a single tree to full in 30 years, daily; a half-felled tile is full after 15 years
const other = st.villages.find((u) => u !== v && u.wood.length),
  otherWood = other ? other.wood.slice() : null;
w1.trees[lot] = 1;
let day = 0;
const grow = (days) => {
  for (let k = 0; k < days; k++, day++) F.growTrees(st);
};
grow(15 * YEAR_DAYS);
check(
  Math.abs(w1.trees[lot] - (1 + max / 2)) < 0.01,
  `after 15 years: ${w1.trees[lot]} trees, expected ${1 + max / 2}`,
);
grow(15 * YEAR_DAYS);
check(w1.trees[lot] === max && !st.regrow.has(lot), `after 30 years: ${w1.trees[lot]} of ${max}`);
check(st.treeDirty.has(lot), 'density stage changes were not reported to the page');

// clearing: at 0 trees the tile is meadow, never regrows, and leaves the village's wood, which takes the next wooded tile (VB-326)
w1.trees[lot] = 1;
st.regrow.add(lot);
st.treeDirty.clear();
const size = v.wood.length;
F.fellTree(st, lot);
check(
  w1.biome[lot] === VB['world/biomes'].B.MEADOW && w1.trees[lot] === 0 && w1.treesMax[lot] === 0,
  'tile did not become meadow at 0 trees',
);
check(!st.regrow.has(lot) && st.biomeDirty.has(lot), 'cleared tile still regrows or was not reported');
// it takes the next wooded tile where one is left to take (a small world may hold fewer than the wood wants)
const spare = [...w1.trees.keys()].some(
  (t) => t !== lot && w1.trees[t] > 0 && !v.wood.includes(t) && VB['sim/territory'].woodWhy(st, v, t) === null,
);
check(
  !v.wood.includes(lot) && v.wood.every((t) => w1.trees[t] > 0) && v.wood.length === (spare ? size : size - 1),
  `the wood did not move on: ${v.wood.length} of ${size}`,
);
const before = w1.trees[lot];
grow(30 * YEAR_DAYS);
check(w1.trees[lot] === before && w1.biome[lot] === VB['world/biomes'].B.MEADOW, 'cleared tile regrew');
if (other) check(other.wood.join() === otherWood.join(), "another village's wood changed");

// drawing: fewer trees at lower stages; a cleared tile has none
const stage = (t) => {
  w1.trees[tile] = t;
  return VB['world/biomes'].treeStage(w1, tile);
};
let tile = -1;
for (let i = 0; i < w1.N && tile < 0; i++)
  if (w1.biome[i] === VB['world/biomes'].B.FOREST && w1.treesMax[i] === 60) tile = i;
const m = w1.treesMax[tile];
check([m, 0.76 * m, 0.51 * m, 0.26 * m, 0.1 * m, 0].map(stage).join() === '4,4,3,2,1,0', 'stage thresholds');
const lv = VB['draw/bake'].LV[0],
  cx = Math.floor(w1.hx[tile] / lv.size),
  cy = Math.floor(w1.hy[tile] / lv.size);
const drawn = (t) => {
  w1.trees[tile] = t;
  let n = 0;
  const ctx = new Proxy({}, { get: (o, k) => (k === 'drawImage' ? () => n++ : () => {}), set: () => true });
  const S = { broad: Array(10).fill(1), pine: Array(8).fill(1), shrub: Array(4).fill(1) };
  VB['draw/bake'].decorateChunk(w1, ctx, 0, cx, cy, S);
  return n;
};
const d4 = drawn(m),
  d2 = drawn(0.4 * m),
  d1 = drawn(0.1 * m);
check(d4 > d2 && d2 > d1, `tree sprites do not thin out: ${d4}, ${d2}, ${d1}`);
// Trees asked for apart (page/treesheet) are the ones painted otherwise, none painted as well; on a field they stay in the painting, which the
// field covers.
const apart = (field, wanted = true) => {
  w1.trees[tile] = m;
  const was = w1.dev;
  w1.dev = new Uint8Array(w1.N);
  if (field) w1.dev[tile] = 1;
  let n = 0;
  const ctx = new Proxy({}, { get: (o, k) => (k === 'drawImage' ? () => n++ : () => {}), set: () => true }),
    S = { broad: Array(10).fill(1), pine: Array(8).fill(1), shrub: Array(4).fill(1) },
    trees = [];
  for (const _ of VB['draw/bake'].decorateSteps(w1, ctx, 0, cx, cy, S, null, 1, undefined, wanted ? trees : undefined));
  w1.dev = was;
  return { painted: n, trees };
};
const wild = apart(false),
  sown = apart(true),
  whole = apart(false, false),
  onTile = (o) => VB['world/grid'].hexAt(w1, o.x, o.y) === tile;
check(
  wild.trees.length > 0 && wild.painted < whole.painted / 4,
  `${wild.painted} of ${whole.painted} trees still painted`,
);
check(
  wild.trees.every((o, k) => !k || o.y >= wild.trees[k - 1].y),
  'the trees are not in order, the farthest first',
);
check(
  wild.trees.every(
    (o) => Math.floor(o.x / lv.size) === cx && Math.floor(o.y / lv.size) === cy, // else two areas would both draw it
  ),
  "another area's tree is given",
);
check(wild.trees.some(onTile) && !sown.trees.some(onTile), 'a tree on a field is drawn over it');
if (failed) process.exit(1);
console.log('trees ok');
