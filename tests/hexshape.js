// @suite fast
// The map's outline (Kim, 19 Dec 2026): a world is generated as a rectangle (the default) or as a hexagon holding the same land mass.
// On a small generated island, 120 by 85 (a few seconds): a hexagon world is taller than the rectangle, its map as wide as a flat-topped hexagon
// of its height (world/grid hexGrid), its land within a few percent of the rectangle's of the same seed and size, and every tile outside the hexagon
// open sea; world/grid inside is the rectangle's distance to its edge where there is no shape, and within() keeps a point inside the
// hexagon.
const assert = require('assert');
const VB = require('../src/load.js'),
  G = VB.gen,
  Grid = VB['world/grid'];
const { generated } = require('./lib/worlds.js');
const make = (opt) => {
  return generated(5, { cols: 120, rows: 85, ...opt });
};
const land = (w) => w.water.reduce((n, x) => n + (x ? 0 : 1), 0);
const rect = make({}),
  hex = make({ shape: 'hex' });
assert.strictEqual(rect.shape, 'rect');
assert.strictEqual(hex.shape, 'hex');
assert.deepStrictEqual([rect.COLS, rect.ROWS], [120, 85]);
assert.deepStrictEqual(Grid.hexGrid(120, 85), { cols: hex.COLS, rows: hex.ROWS });
assert.ok(
  hex.ROWS > rect.ROWS && Math.abs(hex.W / hex.H - 2 / Math.sqrt(3)) < 0.05,
  `hexagon grid ${hex.COLS} by ${hex.ROWS}`,
);
const a = land(rect),
  b = land(hex);
assert.ok(Math.abs(b - a) / a < 0.06, `land: rectangle ${a} tiles, hexagon ${b}`);
for (let i = 0; i < hex.N; i++)
  if (Grid.inside(hex, hex.hx[i], hex.hy[i]) < 0)
    assert.ok(hex.water[i] && hex.ocean[i], `tile ${i} outside the hexagon is land`);
assert.strictEqual(Grid.inside({ W: 100, H: 50 }, 10, 20), 10);
assert.deepStrictEqual(Grid.within({ W: 100, H: 50 }, -5, 60), [0, 50]);
const [x, y] = Grid.within(hex, 0, 0);
assert.ok(Math.abs(Grid.inside(hex, x, y)) < 1e-6, 'within() puts a far corner on the hexagon');
// A tile's number, column, row and axial place belong together (world/grid): each tile is found again from its column and row, its
// neighbours are one step away, and the steps between two tiles are those of the axial distance.
for (let i = 0; i < rect.N; i++) {
  assert.strictEqual(Grid.tileOn(rect, Grid.colOf(rect, i), Grid.rowOf(rect, i)), i);
  for (let k = 0; k < 6; k++) {
    const j = rect.nb[i * 6 + k];
    if (j >= 0) assert.strictEqual(Grid.hexSteps(rect, i, j), 1, `tiles ${i} and ${j}`);
  }
  const t = (i * 7919) % rect.N,
    at = (x) => [Grid.axialOf(rect, x), Grid.rowOf(rect, x)];
  assert.strictEqual(Grid.hexSteps(rect, i, t), Grid.hexDist(...at(i), ...at(t)));
}
// The ground's tint is kept on every second point each way (world/grid keepTint): exact there, the mean of its neighbours between them.
{
  const [CW, CH] = [6, 5],
    fine = Float32Array.from({ length: CW * CH }, (_, k) => ((k % CW) + 10 * ((k / CW) | 0)) / 100),
    w = { STEP: 16, CW, CH, macro: Grid.keepTint(fine, CW, CH) };
  assert.strictEqual(w.macro.length, 4 * 3);
  for (const [x, y] of [
    [0, 0],
    [2, 2],
    [1, 3],
  ])
    assert.ok(Math.abs(Grid.tintAt(w, x * 16, y * 16) - fine[y * CW + x]) < 1e-6, `tint at ${x}, ${y}`);
}
assert.strictEqual(rect.macro.length, Grid.tintSize(rect.CW) * Grid.tintSize(rect.CH));
console.log(`hexshape ok: rectangle ${a} land tiles, hexagon ${b} on ${hex.COLS} by ${hex.ROWS}`);
