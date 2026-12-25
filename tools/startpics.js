#!/usr/bin/env node
// The pictures on the start's scenario cards (page/start; Kim, 25 Dec 2026: nothing placed by hand): the game's own map, photographed.
// Every scenario is raised on the same showcase island (page/loader DEMO, the first of DEMO.start) and framed by the start's own rule
// (page/start frameOf: its largest village), here close about its houses and green, without names or clouds.
// usage: node tools/startpics.js [--out DIR]
//   writes DIR/<scenario>.webp, W by H at twice the size of a card; out assets/start. Run it again when the map's look has changed.
require('./help.js')(__filename);
const fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright'),
  { createCanvas, loadImage } = require('@napi-rs/canvas');
const { builtPage, routeAssets } = require('../tests/lib/page'),
  { browserHTML } = require('../tests/lib/browser');
const root = path.join(__dirname, '..'),
  at = process.argv.indexOf('--out'),
  out = path.resolve(at < 0 ? path.join(root, 'assets', 'start') : process.argv[at + 1]);
const SCENARIOS = ['founders', 'solo', 'heirs', 'populous'],
  W = 260,
  H = 150;
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
(async () => {
  const html = builtPage();
  if (!html.includes(HOOK)) throw new Error('hook not found');
  const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined }),
    page = await browser.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 2 });
  page.setDefaultTimeout(60000);
  await page.route(/^https?:\/\//, (r) =>
    /pixi(\.min)?\.js/.test(r.request().url())
      ? r.fulfill({ contentType: 'application/javascript', body: pixi })
      : r.fulfill({ contentType: 'text/css', body: '' }),
  );
  await routeAssets(page);
  const seam =
    ' window.__pic = { get shown() { return start && start.shown && start.shown.sc; }, get pending() { return pending; },' +
    ' clear() { speed = 0; L.labels.renderable = L.clouds.renderable = L.shadows.renderable = false;' +
    ' const v = st.villages[start.shown.village], t = [v.center, ...v.farmsteads.map((id) => st.farmsteads[id].house)], x = t.map((i) => w.hx[i]), y = t.map((i) => w.hy[i]), m = w.HW * 0.9;' +
    ' start.place = { x0: Math.min(...x) - m, x1: Math.max(...x) + m, y0: Math.min(...y) - m, y1: Math.max(...y) + m }; } };';
  await page.route('https://village.test/', (r) =>
    r.fulfill({
      contentType: 'text/html',
      // the menu's own island is drawn from the same one seed
      body: browserHTML(html.replace(HOOK, HOOK + seam).replace(/^ {2}start: \[(\d+)[^\]]*\],$/m, '  start: [$1],')),
    }),
  );
  await page.goto('https://village.test/');
  await page.waitForFunction(() => !document.getElementById('landing').hidden);
  // only the picture is left on the screen, as large as a card's
  await page.addStyleTag({
    content:
      `#startView { position: fixed !important; left: 100px; top: 100px; width: ${W}px; height: ${H}px; aspect-ratio: auto !important; }` +
      ' body.pic #genScreen { visibility: hidden; }',
  });
  await page.click('#landNew');
  fs.mkdirSync(out, { recursive: true });
  for (const sc of SCENARIOS) {
    await page.evaluate((k) => document.querySelector(`#startCards [data-sc="${k}"]`).click(), sc);
    await page.waitForFunction((k) => window.__pic.shown === k, sc);
    await page.evaluate(() => {
      window.__pic.clear();
      document.body.classList.add('pic');
    });
    // painted in full: nothing left to paint for a second and a half
    await page.evaluate(
      () =>
        new Promise((done) => {
          let since = performance.now();
          const look = () => {
            if (window.__pic.pending) since = performance.now();
            if (performance.now() - since > 1500) done();
            else requestAnimationFrame(look);
          };
          look();
        }),
    );
    const shot = await loadImage(await page.screenshot({ clip: { x: 100, y: 100, width: W, height: H } })),
      c = createCanvas(shot.width, shot.height);
    c.getContext('2d').drawImage(shot, 0, 0);
    const file = path.join(out, `${sc}.webp`);
    fs.writeFileSync(file, c.toBuffer('image/webp', 82));
    console.log(`${path.relative(root, file)}: ${shot.width} by ${shot.height}, ${fs.statSync(file).size} bytes`);
    await page.evaluate(() => document.body.classList.remove('pic'));
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
