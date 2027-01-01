// @suite integration
// The box that draw/paths drawOver tells for its picture of the ways over the fields holds all that is painted: the page cuts the picture
// to it (page/chunks cutWay), and what lay outside would be lost.
const assert = require('assert'),
  { createCanvas } = require('@napi-rs/canvas');
const VB = require('../src/load.js'),
  Paths = VB['draw/paths'],
  { LV, TEX } = VB['draw/bake'];
const w = require('./lib/probe.js').generate(1);
VB.sim.seed(w, 1, 'populous');
let pictures = 0,
  kept = 0;
for (const l of [0, 1]) {
  const lv = LV[l];
  for (let cy = 0; cy * lv.size < w.H; cy++)
    for (let cx = 0; cx * lv.size < w.W; cx++) {
      const box = [...Paths.NO_BOX],
        c = Paths.drawOver(w, lv, cx, cy, l, () => createCanvas(TEX, TEX), null, undefined, box);
      if (!c) continue;
      const d = c.getContext('2d').getImageData(0, 0, TEX, TEX).data,
        [x0, y0, x1, y1] = box.map((v, k) => (v - (k % 2 ? cy : cx) * lv.size) * lv.scale);
      let painted = 0;
      for (let y = 0, p = 3; y < TEX; y++)
        for (let x = 0; x < TEX; x++, p += 4)
          if (d[p]) {
            painted++;
            assert(
              x + 1 > x0 && x < x1 && y + 1 > y0 && y < y1,
              `level ${l} ${cx},${cy}: ${x},${y} is painted outside`,
            );
          }
      if (painted) pictures++;
      kept += Math.max(0, Math.min(TEX, x1) - Math.max(0, x0)) * Math.max(0, Math.min(TEX, y1) - Math.max(0, y0));
    }
}
assert(pictures > 1, `only ${pictures} pictures have a way on them`);
console.log(`waysbox: ok (${pictures} pictures, ${Math.round((100 * kept) / pictures / TEX ** 2)}% kept)`);
