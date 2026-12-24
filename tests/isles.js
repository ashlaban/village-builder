// @suite integration
// The plan of an archipelago whose islands are made one at a time, and one island of it (gen/isles; Kim, 24 Dec 2026): the islands
// asked for, each on large hexes of its own, the land's shares held, and an island the same whenever it is made, on its planned land.
const assert = require('node:assert');
const VB = require('../src/load.js');
const { plan, isleOptions, ISLES } = VB['gen/isles'];
const { groupOf } = VB['world/groups'];
const { toAxial, DIR_EVEN, DIR_ODD } = VB['world/grid'];

const make = (seed, opt) => {
  const it = VB.gen.generate(seed, opt);
  let r;
  while (!(r = it.next()).done);
  return r.value;
};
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

// the islands made: last first and again, each is the same; no two touch
{
  const p = planned(3),
    own = new Int16Array(p.COLS * p.ROWS),
    made = new Map();
  for (const i of p.isles.slice().reverse()) made.set(i.id, make(i.seed, isleOptions(p, i, {})));
  const again = p.isles[p.isles.length - 1],
    twice = make(again.seed, isleOptions(p, again, {}));
  for (const f of ['he', 'biome', 'riverTo', 'rain', 'trees', 'vein'])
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
console.log('isles: ok');
