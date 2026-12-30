// @suite extended
// The overlays that name each patch of the map (Biomes, Soil, Winter: page/biomemap patchLabels), on a phone: showing one draws a
// picture a kind, not one a patch (hundreds of canvases and textures in one frame; the Biomes overlay crashed on Kim's phone, 30 Dec
// 2026), and a name off the screen is not shown. No page error.
const { builtPage, setPace, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '../node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
const raw = builtPage().replace(
  HOOK,
  HOOK +
    ' window.__pn = { choose: (id) => chooseOverlay(id), zoom: (z) => { stopIntro(); cam.z = zt = z; }, ' +
    'names: (id) => ({ biomemap: bmPatches, edsoil: slPatches, edwinter: wnPatches })[id].map((p) => ({ kind: p.kind, shown: p.t.visible, ' +
    'dx: Math.abs(w.hx[p.at] - cam.x) * cam.z - app.screen.width / 2, dy: (Math.abs(w.hy[p.at] - cam.y) - p.span / 2) * cam.z - app.screen.height / 2 })) };',
);
const html = browserHTML(raw);
assert(html.includes('window.__pn'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 699 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      }),
      errors = [];
    page.setDefaultTimeout(60000);
    page.on('pageerror', (e) => errors.push(e.message));
    // every canvas handed to the graphics card
    await page.addInitScript(() => {
      window.__up = 0;
      const C = WebGL2RenderingContext.prototype;
      for (const k of ['texImage2D', 'texSubImage2D']) {
        const was = C[k];
        C[k] = function (...a) {
          const s = a[a.length - 1];
          if (s && s.getContext) window.__up++;
          return was.apply(this, a);
        };
      }
    });
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    await page.goto('https://village.test/');
    await page.waitForFunction(() => !document.getElementById('landing').hidden);
    await page.click('#landNew');
    await page.click('[data-sc="founders"]');
    await page.selectOption('#genSize', 's');
    await page.fill('#genSeed', '7');
    await page.locator('#genForm').evaluate((f) => f.dispatchEvent(new Event('submit', { cancelable: true })));
    await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, {
      timeout: 120000,
    });
    await page.click('#choosePlay');
    await setPace(page, 0);
    await page.evaluate(() => window.__pn.zoom(1.2));
    await page.waitForTimeout(3000); // the map's own pictures are made first
    for (const id of ['biomemap', 'edsoil', 'edwinter']) {
      await page.evaluate((k) => ((window.__up = 0), window.__pn.choose(k)), id);
      await page.waitForTimeout(1000);
      const { up, names } = await page.evaluate((k) => ({ up: window.__up, names: window.__pn.names(k) }), id),
        kinds = new Set(names.map((n) => n.kind)).size,
        shown = names.filter((n) => n.shown);
      console.log(`${id}: ${names.length} patches of ${kinds} kinds, ${shown.length} names shown, ${up} pictures made`);
      assert(names.length > kinds, `${id} has more patches than kinds`);
      // Winter writes its days as numbers on the tiles too, each a picture of its own
      if (id !== 'edwinter') assert(up <= kinds + 10, `${id}: a picture a kind at most: ${up} for ${kinds} kinds`);
      assert(
        shown.every((n) => n.dx <= 91 && n.dy <= 91),
        `${id}: no name shown far off the screen`,
      );
    }
    assert.deepStrictEqual(errors, []);
    console.log('browser patch names: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
