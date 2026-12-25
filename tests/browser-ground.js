// @suite extended
// The land painted on the graphics card (draw/groundgl) is the land the processor paints (draw/bake bakeChunk), at every level, in summer, autumn,
// frost, deep winter and the thaw: at most one texel in 2,000 differs by more than 2 of 256 (the card counts in shorter numbers, so a texel
// on a tile's very edge may fall to its neighbour), and the page paints its own chunks with it. The browser's own software card stands in
// for a real one, which the page would refuse for its slowness.
const { builtPage, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '../node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
const html = browserHTML(
  builtPage().replace(
    HOOK,
    HOOK +
      ' window.__ground = { VB: () => VB, w: () => w, paint: () => paintOf(w), card: () => !!landCard, fails: () => landFails };',
  ),
);
assert(html.includes('window.__ground'), 'page hook exists');

// In the page: each season's look at each level round the largest stretch of land and shore; [name, texels painted, texels off].
function compare() {
  const G = window.__ground,
    VB = G.VB(),
    w = G.w(),
    P = G.paint(),
    { LV, TEX, bakeChunk } = VB['draw/bake'],
    { normalLooks } = VB['draw/season'],
    DAY = VB['sim/rules'].DAY,
    canvas = document.createElement('canvas');
  canvas.width = canvas.height = TEX;
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true }),
    paint = VB['draw/groundgl'].groundPainter(gl),
    got = new Uint8Array(TEX * TEX * 4),
    out = [];
  // the land tile nearest the map's middle that has a coast
  let at = -1,
    best = Infinity;
  for (let i = 0; i < w.N; i++) {
    const d = Math.hypot(w.hx[i] - w.W / 2, w.hy[i] - w.H / 2);
    if (w.water[i] || d >= best || !w.nb.slice(i * 6, i * 6 + 6).some((j) => j >= 0 && w.ocean[j])) continue;
    best = d;
    at = i;
  }
  const looks = { summer: null };
  for (const [name, day] of Object.entries({ autumn: 34, frost: 40, winter: 47, thaw: 2 }))
    looks[name] = normalLooks(w, day * DAY);
  for (const [name, look] of Object.entries(looks))
    for (const l of [0, 1, 2]) {
      const cx = Math.floor(w.hx[at] / LV[l].size),
        cy = Math.floor(w.hy[at] / LV[l].size),
        img = new ImageData(TEX, TEX);
      for (const _ of bakeChunk(w, P, l, cx, cy, img, look));
      paint(w, P, l, cx, cy, look);
      gl.readPixels(0, 0, TEX, TEX, gl.RGBA, gl.UNSIGNED_BYTE, got);
      let set = 0,
        off = 0;
      for (let y = 0; y < TEX; y++)
        for (let x = 0; x < TEX; x++) {
          const a = (y * TEX + x) * 4,
            b = ((TEX - 1 - y) * TEX + x) * 4, // the card's rows run up
            alpha = img.data[a + 3];
          if (alpha || got[b + 3]) set++;
          if (
            Math.abs(alpha - got[b + 3]) > 2 ||
            [0, 1, 2].some((n) => Math.abs((img.data[a + n] * alpha) / 255 - got[b + n]) > 2)
          )
            off++;
        }
      out.push([`${name} l${l}`, set, off]);
    }
  return out;
}

(async () => {
  const browser = await chromium.launch(),
    page = await browser.newPage(),
    errors = [];
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, opts) {
      return get.call(this, kind, opts && { ...opts, failIfMajorPerformanceCaveat: false });
    };
  });
  await routeAssets(page);
  await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
    /pixi(\.min)?\.js/.test(r.request().url())
      ? r.fulfill({ contentType: 'application/javascript', body: pixi })
      : r.fulfill({ contentType: 'text/css', body: '' }),
  );
  await page.goto('https://village.test/');
  await page.waitForFunction(() => window.__ground && window.__ground.w());
  const rows = await page.evaluate(compare);
  for (const [name, set, off] of rows) {
    assert(set > 1000, `${name}: too little is painted to compare (${set} texels)`);
    assert(off <= set / 2000, `${name}: ${off} of ${set} texels differ from the processor's`);
  }
  await page.waitForFunction(() => window.__ground.card() || window.__ground.fails());
  assert.strictEqual(await page.evaluate(() => window.__ground.fails()), 0, 'the page paints its chunks on the card');
  assert.deepStrictEqual(errors, []);
  await browser.close();
  console.log(`ground ok: ${rows.length} chunks alike, at most ${Math.max(...rows.map((r) => r[2]))} texels off`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
