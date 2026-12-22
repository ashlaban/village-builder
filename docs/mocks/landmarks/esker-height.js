// A finer height map of the esker demo's relief (esker.js writes <tag>-relief.json): hillshade from the north-west, a contour every
// 5 m, the sea blue, the esker's tiles dotted; four pixels a coarse cell, upsampled bilinearly.
//   node docs/mocks/landmarks/esker-height.js /tmp/esker/v2-relief.json /tmp/esker/v2-heightmap.png [title]
const { createCanvas } = require(require('path').join(__dirname, '../../../node_modules/@napi-rs/canvas'));
const fs = require('fs');
const [src, out, title = ''] = process.argv.slice(2);
const r = JSON.parse(fs.readFileSync(src, 'utf8'));
const up = 10,
  W = (r.cols - 1) * up,
  H = (r.rows - 1) * up;
const at = (gx, gy) => {
  gx = Math.max(0, Math.min(r.cols - 1.001, gx));
  gy = Math.max(0, Math.min(r.rows - 1.001, gy));
  const ix = gx | 0, iy = gy | 0, tx = gx - ix, ty = gy - iy, k = iy * r.cols + ix, e = r.elev;
  return (e[k] * (1 - tx) + e[k + 1] * tx) * (1 - ty) + (e[k + r.cols] * (1 - tx) + e[k + r.cols + 1] * tx) * ty;
};
const c = createCanvas(W, H + 40), g = c.getContext('2d'), img = g.createImageData(W, H);
const m = (x, y) => at(x / up, y / up) * r.metres;
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const h = m(x, y), o = (y * W + x) * 4;
    if (h <= 0) {
      img.data.set([120, 160, 185, 255], o);
      continue;
    }
    const cellM = r.STEP / up; // world units a pixel; a hex 150 m is 2R world units
    const mPerUnit = 150 / (2 * r.R);
    const dx = (m(x + 1, y) - m(x - 1, y)) / (2 * cellM * mPerUnit), dy = (m(x, y + 1) - m(x, y - 1)) / (2 * cellM * mPerUnit);
    const shade = Math.max(0, Math.min(1, 0.72 + 2.2 * (-dx - dy) / Math.SQRT2));
    const t = Math.min(1, h / 120);
    const base = [110 + 120 * t, 150 + 70 * t, 90 + 60 * t];
    const band = Math.floor(h / 5), edge = Math.floor(m(x + 1, y) / 5) !== band || Math.floor(m(x, y + 1) / 5) !== band;
    const thick = band % 4 === 3 && edge;
    const col = edge ? base.map((v) => v * (thick ? 0.35 : 0.65)) : base.map((v) => v * shade);
    img.data.set([...col.map((v) => Math.max(0, Math.min(255, v))), 255], o);
  }
g.putImageData(img, 0, 0);
g.fillStyle = 'rgba(150,40,30,0.85)';
for (const [x, y] of r.line) {
  const px = (x / r.STEP - r.c0) * up, py = (y / r.STEP - r.r0) * up;
  g.beginPath(); g.arc(px, py, 2.2, 0, 7); g.fill();
}
g.fillStyle = '#f4f1e8'; g.fillRect(0, H, W, 40);
g.fillStyle = '#222'; g.font = '13px sans-serif';
g.fillText(title, 10, H + 16);
g.fillText('contour every 5 m, thick every 20 m · red dots: esker tiles · a hex is 150 m', 10, H + 33);
fs.writeFileSync(out, c.toBuffer('image/png'));
