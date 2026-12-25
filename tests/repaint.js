// @suite integration
// A chunk's land painted on from its last picture (draw/bake bakeChunk `last`) is the land painted anew, byte for byte, at every level,
// through the year's looks and as fields are broken and woods cleared; and where nothing changed, nothing is painted.
const assert = require('assert');
const VB = require('../src/load.js'),
  { generated } = require('./lib/worlds.js');
const { LV, TEX, bakeChunk } = VB['draw/bake'],
  { normalLooks } = VB['draw/season'],
  Paint = VB['draw/paint'],
  { B } = VB['world/biomes'],
  { DAY } = VB['sim/rules'];
const w = generated(7, { cols: 60, rows: 45 }),
  P = Paint.paint(w);
w.dev = new Uint8Array(w.N);
const blank = () => ({ data: new Uint8ClampedArray(TEX * TEX * 4) });
function paint(l, cx, cy, img, look, last) {
  const job = bakeChunk(w, P, l, cx, cy, img, look, last);
  let r;
  while (!(r = job.next()).done);
  return r.value;
}
let turned = 0;
for (const [l, cx, cy] of [
  [0, 1, 1],
  [0, 3, 2],
  [1, 0, 0],
  [2, 0, 0],
]) {
  assert(cx * LV[l].size < w.W && cy * LV[l].size < w.H, 'the chunk lies on the map');
  const img = blank();
  let last = null;
  [30, 35, 37, 40, 44, 47, 2, 4, 12].forEach((day, k) => {
    const look = normalLooks(w, day * DAY);
    for (let i = k * 31; i < w.N; i += 211) {
      if (w.water[i]) continue;
      if (k % 2) w.dev[i] ^= 1;
      else {
        w.biome[i] = w.biome[i] === B.FOREST ? B.MEADOW : B.FOREST;
        Paint.colour(P, w, i);
      }
    }
    const before = Buffer.from(img.data),
      anew = blank();
    last = paint(l, cx, cy, img, look, last);
    paint(l, cx, cy, anew, look);
    assert(
      Buffer.from(img.data).equals(Buffer.from(anew.data)),
      `level ${l}, ${cx},${cy}, day ${day}: not as painted anew`,
    );
    if (!before.equals(Buffer.from(img.data))) turned++;
    // nothing changed since: a picture blotted out stays so
    const blot = blank();
    paint(l, cx, cy, blot, look, last);
    assert(
      blot.data.every((v) => v === 0),
      'land that did not change is not painted again',
    );
  });
}
assert(turned > 20, `the pictures hardly change: ${turned}`);
console.log(`repaint ok: ${turned} pictures painted on as painted anew`);
