// @suite fast
// Routes: cache keys never collide on a Large map, far targets are found, and the search takes the cheapest way by terrain (VB-096)
// and over worn paths (VB-110).
const VB = require('../src/load.js'),
  { B } = VB['world/biomes'],
  { route, findRoute, routeCost, refreshRoutes, costChanged } = VB['sim/routes'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('ROUTES FAIL:', m);
  }
};
const grid = (COLS, ROWS) => {
  const N = COLS * ROWS,
    nb = new Int32Array(N * 6).fill(-1);
  for (let i = 0; i < N; i++) {
    const c = i % COLS,
      r = (i / COLS) | 0,
      o = r & 1 ? 1 : 0;
    const cand = [
      [c - 1, r],
      [c + 1, r],
      [c - 1 + o, r - 1],
      [c + o, r - 1],
      [c - 1 + o, r + 1],
      [c + o, r + 1],
    ];
    cand.forEach(([x, y], k) => {
      if (x >= 0 && x < COLS && y >= 0 && y < ROWS) nb[i * 6 + k] = y * COLS + x;
    });
  }
  return { N, COLS, nb, water: new Uint8Array(N), biome: new Uint8Array(N).fill(B.MEADOW) };
};
{
  const COLS = 380,
    w = grid(COLS, 270),
    N = w.N;
  const st = { w, pathCache: new Map(), routeFallbacks: 0, routeDirty: new Set() };
  // (100029, 100030) and (100030, 30) share the old key from * 100000 + to; the second is too far to walk at a reach of 200 steps (the
  // reach before the journey scale's 536, VB-780, which crosses this grid), so it falls back
  const { ROUTE } = VB['sim/routes'],
    reach = ROUTE.reach;
  ROUTE.reach = 200;
  const straight = VB.count.routeStraight;
  const p1 = route(st, 100029, 100030);
  check(VB.count.routeStraight === straight, 'a walk with a route is not counted straight (VB-1688)');
  const p2 = route(st, 100030, 30);
  check(VB.count.routeStraight === straight + 1, 'a walk into a pocket out of reach is counted straight (VB-1688)');
  ROUTE.reach = reach;
  check(p1.length === 2 && p1[0] === 100029 && p1[1] === 100030, 'first pair gets its own path');
  check(
    p2.length === 1 && p2[0] === 30 && st.routeFallbacks === 1,
    'second pair gets its own path, a counted fallback',
  );
  st.routeFallbacks = 0;
  const far = route(st, 0, 100 + 100 * COLS);
  check(
    far.length > 60 && far[far.length - 1] === 100 + 100 * COLS && st.routeFallbacks === 0,
    'a far target is found',
  );
  const back = route(st, 100 + 100 * COLS, 0);
  check(
    back.length === far.length && back.every((t, k) => t === far[far.length - 1 - k]),
    'the way back is the way there, reversed',
  );
  w.water.fill(1);
  w.water[0] = 0;
  route(st, 0, N - 1);
  check(st.routeFallbacks === 1, 'unreachable target counts one fallback');
}
{
  // a thick wood between two points: across it costs 4 a tile; round it is longer but cheaper once the wood is wide enough (a hill is
  // its slope's alone, below, since the terrain's layers, Kim, 17 Dec 2026)
  const COLS = 30,
    w = grid(COLS, 30),
    at = (c, r) => r * COLS + c;
  for (let r = 11; r <= 17; r++) for (let c = 11; c <= 18; c++) w.biome[at(c, r)] = B.FOREST;
  const from = at(8, 14),
    to = at(21, 14),
    p = findRoute(w, from, to);
  const crossesHill = p.some((t) => w.biome[t] === B.FOREST),
    straight = 13;
  check(!!p && p[0] === from && p[p.length - 1] === to, 'a route is found');
  check(
    !crossesHill && p.length - 1 > straight,
    `the route goes round the wood (${p.length - 1} steps, cost ${routeCost(w, p)})`,
  );
  // a narrow ridge is cheaper to cross than to go round
  w.biome.fill(B.MEADOW);
  for (let r = 0; r < 30; r++) w.biome[at(14, r)] = B.HILLS;
  const q = findRoute(w, from, to);
  check(
    q.some((t) => w.biome[t] === B.HILLS) && q.length - 1 === straight,
    'a hill line with no way round is crossed straight',
  );
  // the tundra is closed: a wall of snow with one gap is passed only through the gap
  w.biome.fill(B.MEADOW);
  for (let r = 0; r < 30; r++) if (r !== 25) w.biome[at(14, r)] = B.TUNDRA;
  const s = findRoute(w, from, to);
  check(
    s && !s.some((t) => w.biome[t] === B.TUNDRA) && s.includes(at(14, 25)),
    'the tundra is never crossed; the gap is taken',
  );
  w.biome[at(14, 25)] = B.TUNDRA;
  check(findRoute(w, from, to) === null, 'no route through a closed wall of snow');
  // a tile's cost changes: at the end of the day the cache is emptied, so no route is served from before the change (VB-236)
  w.biome.fill(B.MEADOW);
  const st = { w, pathCache: new Map(), routeFallbacks: 0, routeDirty: new Set() };
  const r1 = route(st, from, to),
    r2 = route(st, at(2, 2), at(4, 2));
  check(
    route(st, from, to) === r1 && r2 === route(st, at(2, 2), at(4, 2)),
    'with no change a route is served from the cache',
  );
  refreshRoutes(st);
  check(st.pathCache.size === 2, 'nothing changed: the cache stays');
  w.biome[r1[5]] = B.MARSH;
  costChanged(st, r1[5]);
  refreshRoutes(st);
  check(
    st.pathCache.size === 0 && st.routeDirty.size === 0,
    'a tile changed: the cache is emptied and the changes forgotten',
  );
  const r3 = route(st, from, to);
  check(r3 !== r1 && !r3.includes(r1[5]), 'the route is searched again, round the dearer tile');
}
{
  // slopes (Tobler's hiking function, symmetric; VB-438): a raised block of meadow between two points is walked round, though its ground
  // is as easy as the rest; the cost is the same up and down, the terrain's times a factor that grows with the rise and stops at the cap
  const { SLOPE, terrainCost } = VB['sim/walking'],
    { stepCost, slopeFactor } = VB['sim/walking'];
  const COLS = 30,
    w = grid(COLS, 30),
    at = (c, r) => r * COLS + c;
  w.he = new Float32Array(w.N).fill(0.2);
  for (let r = 12; r <= 16; r++) for (let c = 11; c <= 18; c++) w.he[at(c, r)] = 0.5;
  const from = at(8, 14),
    to = at(21, 14),
    p = findRoute(w, from, to),
    flat = (q) => q.every((t) => w.he[t] < 0.3);
  check(
    !!p && flat(p) && p.length - 1 > 13,
    `the route goes round the raised ground (${p && p.length - 1} steps, cost ${p && routeCost(w, p).toFixed(2)})`,
  );
  const back = findRoute(w, to, from);
  check(Math.abs(routeCost(w, back) - routeCost(w, p)) < 1e-9, 'the way back costs what the way there does');
  const a = at(10, 14),
    b = at(11, 14),
    rise = Math.abs(w.he[a] - w.he[b]);
  check(
    stepCost(w, a, b) === stepCost(w, b, a) &&
      Math.abs(stepCost(w, a, b) - Math.min(SLOPE.max, Math.exp(SLOPE.tobler * SLOPE.grade * rise))) < 1e-9,
    `a step up costs what the step down does, the terrain times the slope's factor (${stepCost(w, a, b)})`,
  );
  check(
    stepCost(w, at(2, 2), at(3, 2)) === 1 && stepCost(w, at(13, 14), at(14, 14)) === 1,
    'level ground, low or high, costs the terrain alone',
  );
  w.he[b] = 1;
  check(slopeFactor(w, a, b) === SLOPE.max, 'the steepest step costs the cap');
  w.he[b] = 0.5;
  // the factor multiplies the terrain: the same step over ground twice as hard to walk costs twice as much
  {
    const meadow = stepCost(w, a, b);
    w.biome[a] = w.biome[b] = B.FOREST;
    check(
      Math.abs(stepCost(w, a, b) - terrainCost(w, a) * meadow) < 1e-9,
      `a slope on hard ground costs in proportion (${stepCost(w, a, b)})`,
    );
    w.biome[a] = w.biome[b] = B.MEADOW;
  }
  // the factor is convex in the rise, so the same climb in two steps costs less than in one: a ramp is cheaper than a cliff
  {
    const f = (r) => Math.min(SLOPE.max, Math.exp(SLOPE.tobler * SLOPE.grade * r));
    check(2 * f(rise / 2) < 1 + f(rise), 'a ramp is cheaper than a cliff');
  }
  // with slopes off the raised ground is crossed straight
  const grade = SLOPE.grade;
  SLOPE.grade = 0;
  const q = findRoute(w, from, to);
  SLOPE.grade = grade;
  check(q.length - 1 === 13 && !flat(q), 'with grade 0 the raised ground is crossed straight');
  // water at an end of a route lies at sea level, whatever its sea-floor depth
  w.he[at(0, 0)] = -0.8;
  w.he[at(1, 0)] = 0.1;
  check(
    Math.abs(slopeFactor(w, at(0, 0), at(1, 0)) - Math.exp(SLOPE.tobler * SLOPE.grade * 0.1)) < 1e-6,
    'a sea floor counts as sea level',
  );
}
{
  // two farms with a lane between them that bends round a meadow: the lane is taken when it is quicker than the straight way
  const COLS = 30,
    w = grid(COLS, 30),
    at = (c, r) => r * COLS + c;
  w.dev = new Uint8Array(w.N);
  w.worn = new Uint8Array(w.N);
  const from = at(5, 15),
    to = at(15, 15);
  w.dev[from] = w.dev[to] = 1;
  const lane = (up) => {
    // from `from` up `up` rows, along, and back down to `to`
    w.worn.fill(0);
    const tiles = [];
    for (let r = 15; r >= 15 - up; r--) tiles.push(at(5, r));
    for (let c = 6; c <= 15; c++) tiles.push(at(c, 15 - up));
    for (let r = 15 - up + 1; r <= 15; r++) tiles.push(at(15, r));
    for (const t of tiles) if (!w.dev[t]) w.worn[t] = 3;
    return new Set(tiles);
  };
  const onLane = (p, set) => p.slice(1, -1).every((t) => set.has(t));
  let set = lane(1),
    p = findRoute(w, from, to);
  check(
    onLane(p, set) && p.length - 1 > 10,
    `a lane one row off the straight way is taken (${p.length - 1} steps, cost ${routeCost(w, p).toFixed(2)})`,
  );
  set = lane(4);
  p = findRoute(w, from, to);
  check(
    !onLane(p, set) && p.length - 1 === 10,
    `a lane four rows off is not (${p.length - 1} steps, cost ${routeCost(w, p).toFixed(2)})`,
  );
  // on meadow, trodden ground, paths and lanes are quicker by PATHS.speed
  const { PATHS, TERRAIN: T } = VB['sim/walking'],
    cost = VB['sim/walking'].tileCost,
    t = at(20, 20);
  const stages = (biome) => {
    w.biome[t] = biome;
    const c = [0, 1, 2, 3].map((s) => {
      w.worn[t] = s;
      return cost(w, t);
    });
    w.worn[t] = 0;
    w.biome[t] = B.MEADOW;
    return c;
  };
  const m = stages(B.MEADOW),
    f = stages(B.FOREST);
  check(
    m.every((c, s) => Math.abs(m[0] / c - PATHS.speed[s]) < 1e-9),
    `stage speeds on meadow: ${m.map((c) => (m[0] / c).toFixed(3))}`,
  );
  // every kind of ground has a cost of its own (VB-439), from its layers (Kim, 17 Dec 2026): hills and bare rock their footing alone,
  // below heather (bare rock as heather), their climb the slope's; then pine, broadleaf and marsh
  {
    const tc = VB['sim/walking'].terrainCost,
      costOf = (b) => {
        w.biome[t] = b;
        const c = tc(w, t);
        w.biome[t] = B.MEADOW;
        return c;
      },
      kinds = [B.MEADOW, B.BEACH, B.HILLS, B.HEATH, B.PINE, B.FOREST, B.MARSH].map(costOf);
    check(
      new Set(kinds).size === kinds.length &&
        kinds.every((c, k) => !k || c > kinds[k - 1]) &&
        costOf(B.MOUNTAIN) === costOf(B.HEATH),
      `each ground its own cost: ${kinds}`,
    );
  }
  // roads (a path or a lane) clear the ground, and a path is a bad road (Kim, 15 Nov; VB-780): thick forest is more than twice as slow as
  // a road through it, which is a third to two thirds slower than open meadow, which is a little slower than a road over meadow
  for (const s of [2, 3])
    check(
      f[0] > 2 * f[s] && f[s] > 1.3 * m[0] && f[s] < 1.7 * m[0] && m[0] > m[s] && m[s] > 0.8 * m[0],
      `forest ${f[0]}, its road ${f[s].toFixed(3)}, meadow ${m[0]}, its road ${m[s].toFixed(3)} (stage ${s})`,
    );
  check(f[1] < f[0] && f[1] > 1.5 * m[0], `trodden forest is still slow (${f[1].toFixed(3)})`);
  check(
    Math.abs(f[2] - (1 + (T.wood[B.FOREST] - 1) * (1 - PATHS.clear[2])) / PATHS.speed[2]) < 1e-9,
    'a worn tile costs (1 + (terrain - 1)(1 - clear)) / speed',
  );
}
// VB-198: use a tiny bound to exercise real hits, searches, and saves without a large fixture.
{
  const assert = require('assert'),
    { ROUTE } = VB['sim/routes'];
  const { tinyWorld, tinyState } = require('./lib/tiny.js'),
    { checkState } = require('./lib/invariants.js');
  const rows = Array(20).fill('.'.repeat(30)),
    w = tinyWorld(rows);
  const st = tinyState(w, [{ at: [10, 10], farms: 2, sizes: [6, 5] }], { seed: 7 });
  const key = (a, b) => a * w.N + b,
    keys = (s) => [...s.pathCache.keys()];
  const savedMax = ROUTE.cacheMax;
  assert.strictEqual(savedMax, 8000, 'the measured production cache bound is 8,000 (VB-236)');
  try {
    ROUTE.cacheMax = 3;
    const first = route(st, 0, 1);
    route(st, 2, 3);
    route(st, 4, 5);
    assert.strictEqual(route(st, 0, 1), first, 'a direct hit returns the same path');
    assert.deepStrictEqual(
      keys(st),
      [key(0, 1), key(2, 3), key(4, 5)],
      'a direct hit keeps its place (first in, first out)',
    );
    const evictions = VB.count.routeEvict;
    route(st, 6, 7);
    assert.strictEqual(VB.count.routeEvict, evictions + 1, 'each eviction is counted at its owner');
    assert.deepStrictEqual(keys(st), [key(2, 3), key(4, 5), key(6, 7)], 'insertion evicts the oldest');
    const searches = VB.count.routeSearch;
    const reverse = route(st, 5, 4);
    assert.deepStrictEqual(reverse, [5, 4]);
    assert.strictEqual(VB.count.routeSearch, searches, 'a reverse hit does not search');
    assert.deepStrictEqual(
      keys(st),
      [key(4, 5), key(6, 7), key(5, 4)],
      'a reverse hit inserts its result and leaves its source where it is',
    );
    route(st, 2, 3);
    assert.strictEqual(VB.count.routeSearch, searches + 1, 'an evicted route can be searched again');
    assert.strictEqual(st.pathCache.size, ROUTE.cacheMax);
    assert.deepStrictEqual(checkState(st), [], 'a bounded cache passes the state invariant');

    const load = () => VB.sim.load(tinyWorld(rows), JSON.parse(JSON.stringify(VB.sim.save(st))));
    const back = load();
    assert.deepStrictEqual([...back.pathCache], [...st.pathCache], 'save/load preserves paths and their order');
    route(st, 8, 9);
    route(back, 8, 9);
    assert.deepStrictEqual([...back.pathCache], [...st.pathCache], 'the next eviction is identical after a save/load');
    // A failed reverse lookup must stay a counted search, rather than reversing a straight-walk fallback.
    st.pathCache.clear();
    w.water.fill(1);
    w.water[0] = 0;
    w.water[15] = 0; // land, cut off by water from tile 0 (a walk begun in water would wade ashore: findRoute)
    w.biome[15] = w.biome[0];
    assert.deepStrictEqual(route(st, 0, 15), [15]);
    const fallbacks = st.routeFallbacks,
      misses = VB.count.routeSearch;
    assert.deepStrictEqual(route(st, 15, 0), [0]);
    assert.strictEqual(st.routeFallbacks, fallbacks + 1);
    assert.strictEqual(VB.count.routeSearch, misses + 1);
  } finally {
    ROUTE.cacheMax = savedMax;
  }
}
{
  // Developed ground walks as open ground (tileCost), so the three acts that develop a tile tell the route cache, once, when it was not
  // developed before: a household's broken field, its meadow, a village plot's broken field.
  const assert = require('assert'),
    { tinyWorld, tinyState } = require('./lib/tiny.js');
  const st = tinyState(tinyWorld(Array(14).fill('.'.repeat(22))), [{ at: [7, 7], farms: 2 }]);
  const farm = st.farmsteads[0],
    hh = st.households[farm.household];
  const fresh = (n) => {
    const out = [];
    for (let i = 0; out.length < n; i++) if (!st.w.dev[i] && !st.used.has(i)) out.push(i);
    return out;
  };
  const [field, meadow, plotTile] = fresh(3);
  st.routeDirty.clear();
  VB['sim/newground'].broken(st, field, 0);
  assert(st.routeDirty.has(field), 'breaking a field tells the route cache');
  VB['sim/meadows'].addMeadow(st, farm, hh, meadow);
  assert(st.routeDirty.has(meadow), 'making a meadow tells the route cache');
  const tr = { tile: plotTile, kind: 'field', i: 0, steps: ['break'] },
    other = { tile: plotTile + 1, kind: 'field', i: 0, steps: ['break'] };
  const job = () => ({ tr, plot: { holder: { id: 0 }, steps: [{ places: [tr, other] }, {}, {}] } });
  VB['sim/expansion'].finishStep(st, job());
  assert(st.routeDirty.has(plotTile), 'breaking a village plot tells the route cache');
  st.routeDirty.clear();
  tr.i = 0;
  VB['sim/expansion'].finishStep(st, job());
  assert(!st.routeDirty.has(plotTile), 'ground already developed changes no cost');
}
// The kept lists of walking reach (VB-452): reachTiles gives a new search's tiles in its order, the same list at the next ask; water is
// left out; and a tile whose standing changes after all (here water drained, told by costChanged) has the lists searched again.
{
  const { reachTiles, walkable } = VB['sim/walking'],
    { bfs } = VB['sim/hex'];
  const COLS = 20,
    w = grid(COLS, 20),
    from = 10 * COLS + 10,
    wet = from + 2;
  w.water[wet] = 1;
  const st = { w, pathCache: new Map(), routeFallbacks: 0, routeDirty: new Set() };
  const fresh = () => [...bfs(w, from, 4, walkable(w)).dist.keys()];
  const kept = reachTiles(w, from, 4);
  check(
    kept[0] === from && kept.length === fresh().length && fresh().every((t, i) => kept[i] === t),
    'the kept list is the search, in its order',
  );
  check(!kept.includes(wet), 'water is not in walking reach');
  check(reachTiles(w, from, 4) === kept, 'the next ask gets the kept list');
  check(reachTiles(w, from, 3).length < kept.length, 'a shorter reach has its own list');
  costChanged(st, from + 1);
  check(reachTiles(w, from, 4) === kept, 'a cost changed on ground that can still be stood on keeps the lists');
  w.water[wet] = 0;
  costChanged(st, wet);
  const again = reachTiles(w, from, 4);
  check(
    again !== kept && again.includes(wet) && fresh().every((t, i) => again[i] === t),
    'a tile that can now be stood on has the lists searched again',
  );
}
// Wading (Kim, 12 Dec 2026): a pawn cut off from home by the thaw wades, slowly; only when cut off. A strip of land, a channel of water,
// and an islet: the islet has no dry route to the land; wadeHome finds the wet one, puts it in the cache, and counts its wet steps; with a
// dry way round it wades nothing.
{
  const COLS = 12,
    w = grid(COLS, 3),
    { wadeHome, hasRoute: dry, ROUTE } = VB['sim/routes'];
  for (let r = 0; r < 3; r++) for (const c of [5, 6]) w.water[r * COLS + c] = 1; // the channel, from top to bottom
  const st = { w, pathCache: new Map(), routeFallbacks: 0, routeDirty: new Set() },
    home = 1 * COLS + 1,
    islet = 1 * COLS + 10;
  check(!dry(st, islet, home), 'the islet has no dry route home');
  check(findRoute(w, islet, home) === null, 'nor does a walk that does not wade');
  const n = wadeHome(st, islet, home),
    p = route(st, islet, home);
  check(n === 2, `the channel waded is two tiles wide (${n})`);
  check(
    p[0] === islet && p[p.length - 1] === home && p.some((t) => w.water[t]),
    'the walk home reads the wet route from the cache',
  );
  check(routeCost(w, p) > 0 && ROUTE.wade > 1, 'wading is slow');
  w.water[2 * COLS + 5] = 0;
  w.water[2 * COLS + 6] = 0; // a ford at the bottom row: a dry way round
  st.pathCache.clear();
  check(wadeHome(st, islet, home) === 0, 'with a dry way, it does not wade');
}
if (failed) process.exit(1);
console.log('routes ok');
