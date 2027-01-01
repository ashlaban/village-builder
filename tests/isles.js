// @suite integration
// The plan of an archipelago whose islands are made one at a time, and one island of it (gen/isles; Kim, 24 Dec 2026): the islands
// asked for, each on large hexes of its own, the land's shares held, and an island the same whenever it is made, on its planned land.
const assert = require('node:assert');
const VB = require('../src/load.js');
const { plan, isleOptions, ISLES } = VB['gen/isles'];
const { groupOf } = VB['world/groups'];
const { toAxial, DIR_EVEN, DIR_ODD } = VB['world/grid'];

const make = (seed, opt) => {
  const it = (opt.isle ? VB.gen.ground : VB.gen.generate)(seed, opt); // an island alone: its land, not yet settled
  let r;
  while (!(r = it.next()).done);
  return r.value;
};
// the shares of the work done that the loading bar shows only rise, under 1, and often enough that the page is not frozen for long
for (const opt of [{}, { isles: {} }]) {
  const shares = [...VB.gen.generate(3, { cols: 60, rows: 45, ...opt })];
  assert(shares.length > 15 && shares.every((p, k) => p > (k ? shares[k - 1] : 0) && p < 1), `the bar: ${shares}`);
}
// what is told of each island as it is raised (page/chart's sea chart) lies where the world has its land, and telling it changes nothing
for (const opt of [{}, { isles: {} }]) {
  const told = [],
    size = { cols: 60, rows: 45, ...opt },
    w = make(3, { ...size, raised: (land, x, y, plan) => told.push({ land, x, y, plan }) }),
    at = new Set();
  assert(opt.isles ? told.length > 3 : told.length === 1, `islands told: ${told.length}`);
  const key = (x, y) => `${Math.round((2 * x) / w.HW)},${Math.round(y / (1.5 * w.R))}`;
  for (const { land, x, y, plan } of told) {
    assert.strictEqual(!!plan, !!opt.isles, 'a planned map tells where its land will stand');
    for (let i = 0; i < land.N; i++) if (!land.water[i]) at.add(key(land.hx[i] + x, land.hy[i] + y));
  }
  // all but a pond or two that is filled once the whole map is settled
  const land = [...w.water.keys()].filter((i) => !w.water[i]),
    missed = land.filter((i) => !at.has(key(w.hx[i], w.hy[i])));
  assert(missed.length < land.length / 100, `${missed.length} of ${land.length} land tiles were not told`);
  const plain = make(3, size);
  assert.deepStrictEqual([w.water, w.biome], [plain.water, plain.biome], 'telling changes nothing');
}
const planned = (seed, isles, land = 3600) => plan(seed, { land, R: 28, wind: [200, 280], isles });

for (const seed of [1, 2, 3, 5, 7, 42]) {
  const p = planned(seed);
  assert.deepStrictEqual(planned(seed), p, 'a seed has one plan');
  const count = (size) => p.isles.filter((i) => i.size === size).length;
  assert.deepStrictEqual([count('large'), count('medium'), count('small')], [ISLES.large, ISLES.medium, ISLES.small]);
  const held = new Map();
  for (const i of p.isles) {
    assert(
      i.window.col >= 0 && i.window.row >= 0 && i.window.row % 8 === 0,
      'a window starts on the map, on a coarse row',
    );
    for (const g of i.groups) {
      assert(!held.has(g.join()), `seed ${seed}: islands ${held.get(g.join())} and ${i.id} share a large hex`);
      held.set(g.join(), i.id);
    }
    const mine = new Set(i.groups.map((g) => g.join()));
    for (const [c, r] of i.land) {
      assert(c >= 0 && c < p.COLS && r >= 0 && r < p.ROWS, 'planned land lies on the map');
      const [q, s] = toAxial(c, r);
      assert(
        mine.has(groupOf(q, s, ISLES.level).join()),
        "planned land lies in the island's large hexes, the map's own",
      );
    }
  }
  const land = p.isles.reduce((a, i) => a + i.tiles, 0),
    share = [0, 1, 2].map((c) => p.isles.reduce((a, i) => a + i.share[c] * i.tiles, 0) / land);
  [0.5, 0.4, 0.1].forEach((s, c) => assert(Math.abs(share[c] - s) < 0.01, `the land's shares are held: ${share}`));
}
assert.strictEqual(planned(7, { large: 2, medium: 0, small: 3 }).isles.length, 5, 'the number asked for');
// a medium island has bays and capes of its own, not one plain side after another (Kim, 25 Dec 2026): the edges of its shore for the root of its
// tiles were 10.3 on these maps before its noise was scaled with it, and are 15.4
{
  const rough = [];
  for (let seed = 1; seed <= 8; seed++)
    for (const i of planned(seed, {}, 8424).isles.filter((x) => x.size === 'medium')) {
      const land = new Set(i.land.map((t) => t.join()));
      let edges = 0;
      for (const [c, r] of i.land)
        for (const [dc, dr] of r & 1 ? DIR_ODD : DIR_EVEN) if (!land.has([c + dc, r + dr].join())) edges++;
      rough.push(edges / Math.sqrt(land.size));
    }
  const mean = rough.reduce((a, b) => a + b, 0) / rough.length;
  assert(mean > 13, `the medium islands' shores are plain: ${mean.toFixed(1)}`);
}
{
  const near = planned(7, { gap: 0 }),
    wide = planned(7, { gap: 2 });
  assert(wide.COLS * wide.ROWS > near.COLS * near.ROWS, 'a wider gap makes a wider map');
  assert.deepStrictEqual(
    wide.isles.map((i) => i.land.length),
    near.isles.map((i) => i.land.length),
    'and the same islands',
  );
}

// islands gather in groups (Kim, 25 Dec 2026): the larger ones have open water round them, and small ones lie close beside others
{
  const steps = (a, b) => {
    let least = Infinity;
    for (const [q, r] of a.groups)
      for (const [u, v] of b.groups)
        least = Math.min(least, Math.max(Math.abs(q - u), Math.abs(r - v), Math.abs(q + r - u - v)));
    return least;
  };
  let close = 0,
    all = 0;
  for (const seed of [1, 2, 3, 5, 7, 42]) {
    const { isles } = planned(seed, { gap: 8 }),
      large = isles.filter((i) => i.size !== 'small');
    for (const i of isles) {
      const near = Math.min(...(i.size === 'small' ? isles : large).filter((j) => j !== i).map((j) => steps(i, j)));
      if (i.size !== 'small')
        assert(near >= 5, `seed ${seed}: open water round a ${i.size} island: ${near} large hexes`);
      else (all++, (close += near <= 4));
    }
  }
  assert(close > all / 3 && close < all, `small islands beside another: ${close} of ${all}`);
}

// the islands made: last first and again, each is the same; no two touch
{
  const p = planned(3),
    own = new Int16Array(p.COLS * p.ROWS),
    made = new Map();
  for (const i of p.isles.slice().reverse()) made.set(i.id, make(i.seed, isleOptions(p, i, {})));
  const again = p.isles[p.isles.length - 1],
    twice = make(again.seed, isleOptions(p, again, {}));
  for (const f of ['he', 'hm', 'water', 'level', 'elev', 'macro'])
    assert.deepStrictEqual(twice[f], made.get(again.id)[f], `an island made again has the same ${f}`);
  for (const i of p.isles) {
    const w = made.get(i.id),
      mine = new Set(i.land.map((t) => t.join()));
    let land = 0,
      on = 0;
    for (let t = 0; t < w.N; t++) {
      if (w.ocean[t]) continue;
      const c = i.window.col + (t % w.COLS),
        r = i.window.row + ((t / w.COLS) | 0);
      land++;
      if (mine.has([c, r].join())) on++;
      own[r * p.COLS + c] = i.id + 1;
    }
    assert(
      on > 0.8 * mine.size && on > 0.8 * land,
      `island ${i.id} stands on its planned land: ${on} of ${mine.size}, ${land}`,
    );
  }
  for (let t = 0; t < own.length; t++)
    if (own[t])
      for (const [dc, dr] of ((t / p.COLS) | 0) & 1 ? DIR_ODD : DIR_EVEN) {
        const o = own[t + dr * p.COLS + dc];
        assert(!o || o === own[t], 'no two islands touch');
      }
}
// the whole map of them: each island as it was made, one salt spring and one flower meadow at most, rivers that reach water, and the
// islands asked for as pieces of land, whatever else is left a skerry
for (const seed of [3, 7]) {
  const opt = { cols: 100, rows: 100, isles: {} },
    w = make(seed, opt),
    p = planned(seed),
    biggest = p.isles[0],
    alone = make(biggest.seed, isleOptions(p, biggest, {}));
  assert.deepStrictEqual([w.COLS, w.ROWS], [p.COLS, p.ROWS]);
  assert.strictEqual(w.seed, seed);
  for (let t = 0; t < alone.N; t++) {
    if (alone.water[t]) continue;
    const j = (biggest.window.row + ((t / alone.COLS) | 0)) * w.COLS + biggest.window.col + (t % alone.COLS);
    assert(
      !w.water[j] && Math.abs(w.he[j] - alone.he[t]) < 1e-6,
      'the land of the map is the land its island was made with',
    );
    const x = Math.abs(w.hx[j] - alone.hx[t] - (w.hx[biggest.window.col] - alone.hx[0]));
    assert(x < 0.05, 'and lies where its window does');
  }
  const { DEPOSIT } = VB['world/geology'],
    { LANDMARK } = VB['world/landmarks'],
    count = (a, k) => a.reduce((n, x) => n + (x === k ? 1 : 0), 0);
  assert.strictEqual(count(w.deposit, DEPOSIT.SALT), 1, 'one salt spring to the map');
  assert(count(w.landmark, LANDMARK.MEADOW) <= 1, 'at most one flower meadow');
  const seen = new Uint8Array(w.N);
  let islands = 0;
  for (let s = 0; s < w.N; s++) {
    if (w.riverTo[s] >= 0) {
      let k = s;
      for (let n = 0; w.riverTo[k] >= 0 && n < w.N; n++) k = w.riverTo[k];
      assert(w.water[k], 'a river ends in water');
    }
    if (w.ocean[s] || seen[s]) continue;
    const piece = [s];
    seen[s] = 1;
    for (let k = 0; k < piece.length; k++)
      for (let d = 0; d < 6; d++) {
        const j = w.nb[piece[k] * 6 + d];
        if (j >= 0 && !w.ocean[j] && !seen[j]) ((seen[j] = 1), piece.push(j));
      }
    if (piece.length > ISLES.islet) islands++;
  }
  assert.strictEqual(islands, 9, `seed ${seed}: the islands asked for`);
}
console.log('isles: ok');
