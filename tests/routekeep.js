// @suite fast
// The route cache kept valid (Kim, 4 Dec; VB-1563's bound): on a constructed grid of mixed ground, tiles change cost day after day and
// in the middle of a day (ground and wear); after every change and every question, each route the cache holds is the route a search
// finds on the ground as it stands, and the cache is never emptied by the day; some routes stay through changes, some are dropped.
const assert = require('assert');
const VB = require('../src/load.js'),
  { B } = VB['world/biomes'];
const { route, hasRoute, findRoute, costChanged } = VB['sim/routes'];
const COLS = 60,
  ROWS = 50,
  N = COLS * ROWS,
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
let seed = 12345;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const KINDS = [B.MEADOW, B.MEADOW, B.HEATH, B.FOREST, B.PINE];
const hx = new Float64Array(N),
  hy = new Float64Array(N);
for (let i = 0; i < N; i++) {
  hx[i] = (i % COLS) + 0.5 * (((i / COLS) | 0) & 1);
  hy[i] = ((i / COLS) | 0) * 0.866;
}
const w = {
  N,
  COLS,
  ROWS,
  nb,
  hx,
  hy,
  HW: 1,
  water: new Uint8Array(N),
  worn: new Uint8Array(N),
  biome: Uint8Array.from({ length: N }, () => KINDS[(rnd() * KINDS.length) | 0]),
};
for (let i = 0; i < 60; i++) w.water[(rnd() * N) | 0] = 1; // a few ponds to go round
const st = { w, pathCache: new Map(), routeFallbacks: 0 };
// A pool of pairs walked day after day (a door and its fields), most of them short, a few across the grid.
const pick = () => {
  let t;
  do t = (rnd() * N) | 0;
  while (w.water[t]);
  return t;
};
const pairs = [];
for (let i = 0; i < 80; i++) {
  const a = pick();
  let b = a;
  for (let s = 0, n = i % 10 ? 4 + ((rnd() * 8) | 0) : 40; s < n; s++) {
    const j = nb[b * 6 + ((rnd() * 6) | 0)];
    if (j >= 0 && !w.water[j]) b = j;
  }
  if (b !== a) pairs.push([a, b]);
}
// Every route cached is the one a search from its lower end finds now (an entry of no route is dropped at any change).
const valid = (when) => {
  for (const [k, e] of st.pathCache) {
    const a = Math.floor(k / N),
      b = k % N;
    assert.ok(a < b, 'an entry is keyed by its lower end first');
    assert.deepStrictEqual(
      e.p,
      findRoute(w, a, b),
      `${when}: the cached route ${a} to ${b} is the route a search finds`,
    );
  }
};
let kept = 0,
  changes = 0;
for (let day = 0; day < 40; day++) {
  for (let q = 0; q < 60; q++) {
    const [a, b] = pairs[(rnd() * pairs.length) | 0];
    if (q % 7 === 0) hasRoute(st, a, b);
    else route(st, a, b);
    if (q === 30)
      for (let k = 0; k < 2; k++) {
        const t = pick(),
          before = st.pathCache.size;
        w.worn[t] = (w.worn[t] + 1) % 4;
        costChanged(st, t);
        changes++;
        kept += st.pathCache.size > 0 && st.pathCache.size === before ? 1 : 0;
        valid(`day ${day}, mid-day change`);
      }
  }
  for (let k = 0; k < 1 + ((rnd() * 4) | 0); k++) {
    // the day's changes: a wood felled or grown, a way worn
    const t = pick();
    if (rnd() < 0.5) w.biome[t] = KINDS[(rnd() * KINDS.length) | 0];
    else w.worn[t] = (w.worn[t] + 1) % 4;
    costChanged(st, t);
    changes++;
    valid(`day ${day}, end of day`);
  }
  assert.ok(st.pathCache.size > 0, 'the cache is not emptied by the day');
}
assert.ok(kept > 0, `some changes leave every route cached (${kept} of ${changes})`);
assert.ok(VB.count.routeDropped > 0, 'and routes a change could touch are dropped');
console.log(`routekeep: ok (${changes} changes; every route cached after each is the route a search finds)`);
// In a run (a founders year on a small map, seed 7): at each day's end every route the cache holds is the route a search finds then.
{
  const { ROUTE } = VB['sim/routes'],
    G = VB.gen,
    Sim = VB.sim;
  const it = G.generate(7, { cols: 120, rows: 85 });
  let r;
  while (!(r = it.next()).done);
  const run = Sim.seed(r.value, 7, 'founders'),
    NN = run.w.N * run.w.N;
  let checked = 0;
  for (let d = 0; d < 24; d++) {
    Sim.advance(run, Sim.DAY);
    for (const [k, e] of run.pathCache) {
      const cls = Math.floor(k / NN),
        a = Math.floor((k % NN) / run.w.N),
        b = k % run.w.N;
      assert.deepStrictEqual(
        e.p,
        findRoute(run.w, a, b, ROUTE.reach, cls),
        `run day ${d}: the cached route ${a} to ${b}`,
      );
      checked++;
    }
  }
  assert.ok(checked > 0, 'routes were cached in the run');
  console.log(`routekeep: in a run, ${checked} cached routes checked against a search`);
}
// A memo kept valid is no state (Kim, 4 Dec): the same run with no cache at all (ROUTE.cacheMax 0, every route searched as asked) ends
// in the same save, and a run loaded from a save, its cache empty, goes on as the one saved.
{
  const { ROUTE } = VB['sim/routes'],
    G = VB.gen,
    Sim = VB.sim;
  const world = () => {
    const it = G.generate(7, { cols: 120, rows: 85 });
    let r;
    while (!(r = it.next()).done);
    return r.value;
  };
  const run = (max, days) => {
    const was = ROUTE.cacheMax;
    ROUTE.cacheMax = max;
    try {
      const s = Sim.seed(world(), 7, 'founders');
      Sim.advance(s, Sim.DAY * days);
      return s;
    } finally {
      ROUTE.cacheMax = was;
    }
  };
  const a = run(ROUTE.cacheMax, 16),
    b = run(0, 16);
  assert.ok(a.pathCache.size > 0 && b.pathCache.size === 0, 'one run kept routes, the other none');
  assert.ok(!('pathCache' in Sim.save(a).state), 'the cache is not saved');
  assert.strictEqual(
    JSON.stringify(Sim.save(a)),
    JSON.stringify(Sim.save(b)),
    'with and without the cache: the same run',
  );
  const back = Sim.load(world(), JSON.parse(JSON.stringify(Sim.save(a))));
  assert.strictEqual(back.pathCache.size, 0, 'a run loaded starts with an empty cache');
  Sim.advance(a, Sim.DAY * 4);
  Sim.advance(back, Sim.DAY * 4);
  assert.strictEqual(JSON.stringify(Sim.save(back)), JSON.stringify(Sim.save(a)), 'and goes on as the run saved');
  console.log('routekeep: a run with the cache and one without are the same run; a loaded run goes on the same');
}
