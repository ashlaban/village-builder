// @suite integration
// The fences' sheets of painted sides (page/beastart): every side a fence can have finds room on them, in any order, each look in a place of its own with
// nothing of it painted outside, and a stretch is four corners a side, standing on that side's ends.
const assert = require('assert'),
  fs = require('fs'),
  path = require('path'),
  { createCanvas } = require('@napi-rs/canvas');
const VB = require('../src/load.js');
const PIXI = {
  MeshGeometry: class {
    constructor(o) {
      Object.assign(this, o);
    }
  },
};
const load = new Function(
    'PIXI',
    'Noise',
    'makeCanvas',
    'texFrom',
    `${fs.readFileSync(path.join(__dirname, '../src/page/beastart.js'), 'utf8')}
  return { FENCE, fenceSheets, fenceGeometry };`,
  ),
  page = () => load(PIXI, VB['gen/noise'], createCanvas, () => ({ source: { update() {} } }));

const R = 28,
  corner = (k) => [Math.cos(((k * 60 - 30) * Math.PI) / 180) * R, Math.sin(((k * 60 - 30) * Math.PI) / 180) * R],
  sides = [];
for (let k = 0; k < 6; k++) {
  const [[x1, y1], [x2, y2]] = [corner(k), corner(k + 1)];
  sides.push({ x1, y1, x2, y2 }, { x1: x2, y1: y2, x2: x1, y2: y1 }); // round the hex either way
}
const half = (1 - 7 / R) / 2, // beside a church's gate (page/churchart)
  halves = sides.map((e) => ({ ...e, x2: e.x1 + (e.x2 - e.x1) * half, y2: e.y1 + (e.y2 - e.y1) * half }));
// every look of every side: a stretch's sides take the broken looks in turn from its id. In several orders, as play asks for them in any.
const shuffled = (list, seed) => {
  const r = VB['gen/noise'].mulberry32(seed);
  return list
    .map((e) => [r(), e])
    .sort((a, b) => a[0] - b[0])
    .map((x) => x[1]);
};
let looks = 0;
for (let seed = 0; seed < 60; seed++) {
  const { FENCE, fenceSheets, fenceGeometry } = page();
  fenceGeometry({ id: 0, edges: shuffled([...sides, ...halves], seed) }, false);
  const broken = [];
  for (let id = 0; id < FENCE.broken; id++) for (const e of sides) broken.push({ id, edges: [e] });
  for (const s of shuffled(broken, seed)) fenceGeometry(s, true);
  if (seed) continue; // the rest only for room: a side without any throws
  for (const [n, S] of fenceSheets.entries()) {
    const { wide, high } = FENCE.sheets[n],
      spots = [...S.spots.values()];
    looks += spots.length;
    for (const [i, a] of spots.entries())
      for (const b of spots.slice(0, i))
        assert(
          a.u >= b.u + b.wide + FENCE.gap ||
            b.u >= a.u + a.wide + FENCE.gap ||
            a.v >= b.v + b.high + FENCE.gap ||
            b.v >= a.v + a.high + FENCE.gap,
          'two looks stand too close on the sheet',
        );
    const d = S.canvas.getContext('2d').getImageData(0, 0, wide, high).data;
    let painted = 0;
    for (let y = 0, p = 3; y < high; y++)
      for (let x = 0; x < wide; x++, p += 4) {
        if (!d[p]) continue;
        painted++;
        // a texel's room round each, as the card blends it with its neighbours
        assert(
          spots.some((s) => x > s.u && x < s.u + s.wide - 1 && y > s.v && y < s.v + s.high - 1),
          `${x},${y} is painted outside its look`,
        );
      }
    assert(painted > 1000, 'the looks are painted');
  }
}

const g = page().fenceGeometry({ id: 0, edges: [...sides, ...halves] }, false);
assert.strictEqual(g.positions.length, 8 * (sides.length + halves.length), 'four corners a side');
for (const [i, e] of sides.entries()) {
  const q = [...g.positions.slice(8 * i, 8 * i + 8)],
    xs = q.filter((_, k) => k % 2 === 0),
    ys = q.filter((_, k) => k % 2);
  for (const [x, y] of [
    [e.x1, e.y1],
    [e.x2, e.y2],
  ])
    assert(
      x > Math.min(...xs) && x < Math.max(...xs) && y > Math.min(...ys) && y < Math.max(...ys),
      `side ${i} holds both its ends`,
    );
}
console.log(`fencesheet: ok (${looks} looks)`);
