// @suite fast
// The tiles' groups of seven (Kim, 23 Dec 2026; world/groups): every tile has one seat in one group at each level, a tile and its
// neighbours hold all seven seats, a group is in one piece, a step never leads past a neighbouring group, and on a world the groups share
// out its tiles, each round its middle's place on the map.
const assert = require('assert');
const VB = require('../src/load.js'),
  G = VB['world/groups'],
  { hexDist, toAxial } = VB['world/grid'];
const { tinyWorld } = require('./lib/tiny.js');
const STEPS = G.SEATS.slice(1),
  key = (h) => h.join();
G.SEATS.forEach(([q, r], k) => assert.strictEqual(G.seat(q, r), k, `seat ${k}`));
for (let q = -40; q <= 40; q++)
  for (let r = -40; r <= 40; r++) {
    const g = G.groupOf(q, r);
    assert.ok(g.every(Number.isInteger), `the group of ${q}, ${r} is whole: ${g}`);
    assert.strictEqual(hexDist(q, r, ...G.middleOf(...g)), G.seat(q, r) ? 1 : 0, 'its middle is it or a neighbour');
    assert.strictEqual(new Set(G.SEATS.map(([u, v]) => G.seat(q + u, r + v))).size, 7, 'all seven seats round it');
    assert.deepStrictEqual(G.groupOf(q, r, 2), G.groupOf(...g), 'two levels are one, twice');
    for (const [u, v] of STEPS)
      assert.ok(hexDist(...g, ...G.groupOf(q + u, r + v)) <= 1, 'a step leads to the same group or one beside it');
  }
for (const level of [1, 2, 3]) {
  const all = G.membersOf(2, -3, level),
    left = new Set(all.map(key));
  assert.strictEqual(left.size, 7 ** level, `level ${level}: ${left.size} tiles`);
  assert.deepStrictEqual(all[0], G.middleOf(2, -3, level), 'the middle first');
  for (const t of all) assert.deepStrictEqual(G.groupOf(...t, level), [2, -3], 'each member is of the group');
  const todo = [all[0]];
  left.delete(key(all[0]));
  while (todo.length) {
    const [q, r] = todo.pop();
    for (const [u, v] of STEPS) if (left.delete(key([q + u, r + v]))) todo.push([q + u, r + v]);
  }
  assert.strictEqual(left.size, 0, `level ${level} is in one piece`);
}
const w = tinyWorld(Array(23).fill('.'.repeat(31)));
for (const level of [1, 2]) {
  const { of, list } = G.tileGroups(w, level);
  assert.strictEqual(
    list.reduce((n, g) => n + g.tiles.length, 0),
    w.N,
    'the groups share out the tiles',
  );
  list.forEach((g, k) => g.tiles.forEach((i) => assert.strictEqual(of[i], k)));
  // the group of one tile alone, as the whole map's
  for (const i of [0, 5, w.COLS + 3, w.N >> 1, w.N - 1]) {
    const g = G.groupAt(w, i, level);
    assert.deepStrictEqual({ x: g.x, y: g.y }, { x: list[of[i]].x, y: list[of[i]].y });
  }
  assert.strictEqual(new Set([...of.keys()].map((i) => G.groupAt(w, i, level).key)).size, list.length);
  const whole = list.filter((g) => g.tiles.length === 7 ** level);
  assert.ok(whole.length > 3);
  for (const g of whole) {
    const mid = g.tiles.find((i) => Math.hypot(w.hx[i] - g.x, w.hy[i] - g.y) < 0.01);
    assert.ok(mid !== undefined, "a whole group's place is its middle tile's");
    const q = toAxial(mid % w.COLS, (mid / w.COLS) | 0);
    assert.deepStrictEqual(G.middleOf(...G.groupOf(...q, level), level), q);
  }
  assert.strictEqual(G.tileGroups(w, level).list, list, 'worked out once a world');
}
console.log('groups ok');
