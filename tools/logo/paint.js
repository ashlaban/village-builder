// The logo's map (Kim, 4 Dec 2026): a generated archipelago painted by the game's own map painter, headless on @napi-rs/canvas, with no
// trees or marks (draw/bake bakeChunk only: land and sea). Also writes the world's tiles (centre, radius, land or water), from which
// tools/logo/icons.py draws the ink coast.
// usage: node tools/logo/paint.js [--seed 38] [--cols 56] [--rows 40] [--out DIR]
//   writes DIR/map.png (level 0, one texel a world unit) and DIR/tiles.json; defaults: seed 38, 56 by 40 tiles, out work/logo
//   the logo is seed 38 at 56 by 40; a finer grid paints the same islands with smaller tiles, not more of them
require('../help.js')(__filename);
const fs = require('fs'),
  path = require('path');
const root = path.join(__dirname, '..', '..');
const VB = require(path.join(root, 'src', 'load.js'));
const { createCanvas } = require(path.join(root, 'node_modules', '@napi-rs', 'canvas'));
const { drawing } = require(path.join(root, 'tools', 'samepixels.js'));
const opt = (k, d) => {
  const i = process.argv.indexOf('--' + k);
  return i < 0 ? d : process.argv[i + 1];
};
const seed = +opt('seed', 38),
  cols = +opt('cols', 56),
  rows = +opt('rows', 40),
  out = path.resolve(opt('out', path.join(root, 'work', 'logo')));
fs.mkdirSync(out, { recursive: true });
const D = drawing(VB);
const it = D.generate(seed, { cols, rows });
let r;
while (!(r = it.next()).done);
const w = r.value,
  TEX = D.TEX,
  size = D.LV[0].size;
const full = createCanvas(Math.ceil(w.W), Math.ceil(w.H)),
  g = full.getContext('2d');
// the sea underneath, as the page lays it
const sea = createCanvas(w.CW, w.CH);
D.water(w, sea.getContext('2d'));
g.imageSmoothingEnabled = true;
g.drawImage(sea, 0, 0, full.width, full.height);
// the land, chunk by chunk, without rivers, paths or decorations
const P = D.paintOf(w);
for (let cy = 0; cy * size < w.H; cy++)
  for (let cx = 0; cx * size < w.W; cx++) {
    const c = createCanvas(TEX, TEX),
      cg = c.getContext('2d'),
      img = cg.createImageData(TEX, TEX),
      job = VB['draw/bake'].bakeChunk(w, P, 0, cx, cy, img);
    while (!job.next().done);
    cg.putImageData(img, 0, 0);
    g.drawImage(c, cx * TEX, cy * TEX);
  }
fs.writeFileSync(path.join(out, 'map.png'), full.toBuffer('image/png'));
const B = VB['world/biomes'].BIOMES;
fs.writeFileSync(
  path.join(out, 'tiles.json'),
  JSON.stringify({
    seed,
    cols: w.COLS,
    rows: w.ROWS,
    R: w.R,
    W: w.W,
    H: w.H,
    hx: Array.from(w.hx, (v) => +v.toFixed(2)),
    hy: Array.from(w.hy, (v) => +v.toFixed(2)),
    land: Array.from(w.biome, (b) => (B[b].water ? 0 : 1)),
  }),
);
console.log(`seed ${seed}, ${cols} by ${rows}: ${full.width} by ${full.height} -> ${out}`);
