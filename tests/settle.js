// @suite fast
// The levels at which what flows out of each cell is what is put in, settled over groups of cells (Kim, 25 Dec 2026; gen/settle): the
// balance holds in every cell, a body of cells that nothing leaves is settled too, and a map four times as wide takes about as many rounds.
const assert = require('assert');
const VB = require('../src/load.js'),
  { settled } = VB['gen/settle'];

// a square map n cells to a side, `ease(i, j)` how readily it flows between neighbours; the edge open unless `closed`
function map(n, ease, closed = false) {
  const N = n * n,
    sum = new Float64Array(N),
    start = new Int32Array(N + 1),
    to = [],
    by = [];
  for (let i = 0; i < N; i++) {
    const x = i % n,
      y = (i / n) | 0;
    for (const [X, Y] of [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ]) {
      const inside = X >= 0 && Y >= 0 && X < n && Y < n,
        j = Y * n + X,
        e = inside ? ease(i, j) : closed ? 0 : 1;
      sum[i] += e;
      if (inside && e) (to.push(j), by.push(e));
    }
    start[i + 1] = to.length;
  }
  return { sum, start, to: Int32Array.from(to), by: Float64Array.from(by) };
}
const place = (n) => (i) => [i % n, (i / n) | 0],
  up = (x, y) => [x >> 1, y >> 1];
const solve = (a, b, n) => settled(a, b, place(n), up, 1e-8);
// the most any cell is out of balance at levels x
const wrong = (a, x, b) =>
  Math.max(
    ...b.map((v, i) => {
      let s = a.sum[i] * x[i];
      for (let p = a.start[i]; p < a.start[i + 1]; p++) s -= a.by[p] * x[a.to[p]];
      return Math.abs(s - v);
    }),
  );
const uneven = (i, j) => 1 + ((Math.min(i, j) * 7919) % 50) / 5; // from 1 to 11, the same both ways

const rounds = [32, 128].map((n) => {
  const a = map(n, uneven),
    b = Float64Array.from({ length: n * n }, (_, i) => Math.sin(i)),
    s = solve(a, b, n);
  assert.ok(wrong(a, s.x, b) < 1e-6, `${n} cells wide: every cell balances (${wrong(a, s.x, b)})`);
  return s.rounds;
});
assert.ok(rounds[1] <= 1.5 * rounds[0] + 1, `four times as wide, about as many rounds: ${rounds}`);
{
  // two closed halves, a wall between them: as much is put in as taken out of each
  const n = 40,
    half = (i) => (i % n < 20 ? 0 : 1),
    a = map(n, (i, j) => (half(i) === half(j) ? uneven(i, j) : 0), true),
    b = new Float64Array(n * n);
  [b[0], b[n * n - 21], b[25], b[n * n - 1]] = [1, -1, 2, -2];
  const { x } = solve(a, b, n);
  assert.ok(wrong(a, x, b) < 1e-6, `closed bodies balance too (${wrong(a, x, b)})`);
  assert.ok(
    x[0] > x[n * n - 21] && x[25] > x[n * n - 1],
    'the level falls from where it is put in to where it is taken out',
  );
}
{
  const a = map(8, () => 0, true),
    { x, rounds: none } = solve(a, new Float64Array(64), 8);
  assert.ok(x.every((v) => v === 0) && none === 0, 'cells apart, nothing put in: nothing to settle');
}
console.log(`settle ok: ${rounds.join(' and ')} rounds on maps 32 and 128 cells wide`);
