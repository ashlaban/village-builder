// @suite integration
// The trees' sheet (page/treesheet): every sprite a tree can be drawn with lies on it in a place of its own, in every season, and an area's
// trees are four corners each, where the painted ground had them, with a shadow under all but the shrubs.
const assert = require('assert'),
  fs = require('fs'),
  path = require('path'),
  { createCanvas } = require('@napi-rs/canvas');
const VB = require('../src/load.js'),
  Marks = VB['draw/marks'],
  read = (f) => fs.readFileSync(path.join(__dirname, '../src/page', f), 'utf8');
const PIXI = {
  MeshGeometry: class {
    constructor(o) {
      Object.assign(this, o);
    }
  },
};
const { TREES, paintTreeSheet, treeGeometry, landSprites } = new Function(
  'PIXI',
  'Noise',
  'MarkArt',
  'makeCanvas',
  'MP',
  `${read('stookart.js')}\n${read('treesheet.js')}\nreturn { TREES, paintTreeSheet, treeGeometry, landSprites };`,
)(PIXI, VB['gen/noise'], Marks, createCanvas, { post: [120, 90, 70], line: 'rgb(44,32,28)' });
const S = landSprites(),
  size = Object.fromEntries(Object.entries(S).map(([k, set]) => [k, set.map((c) => [c.width, c.height])])),
  sheet = paintTreeSheet(S),
  spots = [...sheet.spots.values()];
assert(sheet.high <= 1024, `the sheet is ${sheet.high} texels high`);
for (const [i, [u, v, a, b]] of spots.entries()) {
  assert(u >= TREES.gap && v >= TREES.gap && u + a + TREES.gap <= sheet.wide && v + b + TREES.gap <= sheet.high);
  for (const [x, y, c, d] of spots.slice(0, i))
    assert(
      u >= x + c + TREES.gap || x >= u + a + TREES.gap || v >= y + d + TREES.gap || y >= v + b + TREES.gap,
      'two sprites stand too close on the sheet',
    );
}
// every kind, shape and season
const trees = [];
for (const k of Object.values(VB['draw/season'].TINT))
  for (let v = 0; v < 10; v++) {
    trees.push({ t: 'broad', x: 100 + v, y: 50, sc: 0.8, v, k }, { t: 'pine', x: 90, y: 60 + v, sc: 1.1, v, k });
    if (v < 4) trees.push({ t: 'shrub', x: 10, y: 20, v, snow: k === 4 });
  }
const { positions, uvs, indices } = treeGeometry(trees, S, sheet),
  cast = trees.filter((o) => o.t !== 'shrub').length;
assert.strictEqual(positions.length, 8 * (trees.length + cast), 'four corners a tree and a shadow');
assert.strictEqual(Math.max(...indices), 4 * (trees.length + cast) - 1);
for (const [i, o] of trees.entries()) {
  const at = 8 * (cast + i),
    near = (a, b) => assert(Math.abs(a - b) < 0.01, `tree ${i} (${o.t}): ${a}, not ${b}`),
    art = Marks.treeArt(o, S);
  [art.x, art.y, art.x + art.wide, art.y].forEach((v, c) => near(positions[at + c], v));
  near(positions[at + 5], art.y + art.high);
  // its own sprite, whole
  const [u, v] = sheet.spots.get(art.key + art.v),
    [a, b] = size[art.key][art.v];
  near(uvs[at] * sheet.wide, u);
  near(uvs[at + 1] * sheet.high, v);
  near(uvs[at + 4] * sheet.wide, u + a);
  near(uvs[at + 5] * sheet.high, v + b);
}
console.log(`treesheet: ok (${spots.length} sprites, ${sheet.wide} by ${sheet.high})`);
