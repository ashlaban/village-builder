#!/usr/bin/env node
// The pictures on the start's scenario cards (page/start; Kim, 25 Dec 2026: nothing placed by hand): the game's own map, photographed.
// Every scenario is raised on the same showcase island (page/loader DEMO, the first of DEMO.start) and framed by the start's own rule
// (page/start frameOf: its largest village), here close about its houses and green, without names or clouds. Heirs and empty farms
// is its empty farm and the nearest farm lived in, under the Land overlay (page/land), which greys the one no one holds. Populous Villages is many
// villages and not one (Kim, 25 Dec 2026): a medium archipelago of the same seed under the Villages overlay (page/ui2isles), each village
// a disc with its people, all of them in the picture.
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
const SCENARIOS = ['founders', 'hamlets', 'solo', 'heirs'],
  W = 260,
  H = 150,
  FAR = 3; // the overview's screen to a card's: the discs keep their size in pixels, so a larger screen parts them
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
// what the photographer reaches in the page's closure
const SEAM = ` window.__pic = {
  get shown() { return start && start.shown && start.shown.sc; },
  get pending() { return pending; },
  get seed() { return DEMO.start[0]; },
  // the showcase's largest village, close; or, where one of its farms stands empty, that farm and the nearest one held, under the Land overlay
  village(sc) {
    speed = 0;
    L.labels.renderable = L.clouds.renderable = L.shadows.renderable = false;
    const v = st.villages[start.shown.village],
      farms = v.farmsteads.map((id) => st.farmsteads[id]),
      empty = sc === 'heirs' ? farms.find((f) => f.household === null) : null,
      far = (f) => Math.hypot(w.hx[f.house] - w.hx[empty.house], w.hy[f.house] - w.hy[empty.house]),
      held = empty && farms.filter((f) => f.household !== null).sort((a, b) => far(a) - far(b))[0],
      t = empty ? [empty.house, held.house] : [v.center, ...farms.map((f) => f.house)],
      x = t.map((i) => w.hx[i]),
      y = t.map((i) => w.hy[i]),
      m = w.HW * 0.9;
    if (empty) chooseOverlay('land');
    start.place = { x0: Math.min(...x) - m, x1: Math.max(...x) + m, y0: Math.min(...y) - m, y1: Math.max(...y) + m };
  },
  // every village of the open game, as the Villages overlay lays them: the discs shift with the zoom, so it goes out until all have room
  overview() {
    speed = 0;
    stopIntro();
    followPlayed = false;
    chooseOverlay('isles');
    for (cam.z = zMax; ; cam.z *= 0.97) {
      layIsles();
      const P = [...isleAt.of.values()],
        edge = (by, sign) => Math.max(...P.map((p) => sign * p[by] + (p.r + 14) / cam.z)),
        [x1, x0, y1, y0] = [edge('x', 1), -edge('x', -1), edge('y', 1), -edge('y', -1)];
      cam.x = (x0 + x1) / 2;
      cam.y = (y0 + y1) / 2;
      if ((x1 - x0) * cam.z < innerWidth && (y1 - y0) * cam.z < innerHeight) break;
      if (cam.z < zMin()) throw new Error('the villages do not fit the picture');
    }
    zt = cam.z;
  },
};`;
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
async function open(browser, html, viewport) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 });
  page.setDefaultTimeout(90000);
  await page.route(/^https?:\/\//, (r) =>
    /pixi(\.min)?\.js/.test(r.request().url())
      ? r.fulfill({ contentType: 'application/javascript', body: pixi })
      : r.fulfill({ contentType: 'text/css', body: '' }),
  );
  await routeAssets(page);
  await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.goto('https://village.test/');
  await page.waitForFunction(() => !document.getElementById('landing').hidden);
  return page;
}
// painted in full: nothing left to paint for a second and a half
const painted = (page) =>
  page.evaluate(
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
async function keep(page, sc, clip) {
  const shot = await loadImage(await page.screenshot({ clip })),
    c = createCanvas(2 * W, 2 * H),
    g = c.getContext('2d'),
    file = path.join(out, `${sc}.webp`);
  g.imageSmoothingQuality = 'high';
  g.drawImage(shot, 0, 0, c.width, c.height);
  fs.writeFileSync(file, c.toBuffer('image/webp', 82));
  console.log(`${path.relative(root, file)}: ${c.width} by ${c.height}, ${fs.statSync(file).size} bytes`);
}
async function villages(browser, html) {
  const page = await open(browser, html, { width: 1000, height: 700 });
  // only the picture is left on the screen, as large as a card's
  await page.addStyleTag({
    content:
      `#startView { position: fixed !important; left: 100px; top: 100px; width: ${W}px; height: ${H}px; aspect-ratio: auto !important; }` +
      ' body.pic * { visibility: hidden !important; } body.pic #stage, body.pic #stage * { visibility: visible !important; }',
  });
  await page.click('#landNew');
  for (const sc of SCENARIOS) {
    await page.evaluate((k) => document.querySelector(`#startCards [data-sc="${k}"]`).click(), sc);
    await page.waitForFunction((k) => window.__pic.shown === k, sc);
    await page.evaluate((k) => {
      window.__pic.village(k);
      document.body.classList.add('pic');
    }, sc);
    await painted(page);
    await keep(page, sc, { x: 100, y: 100, width: W, height: H });
    await page.evaluate(() => document.body.classList.remove('pic'));
  }
}
async function overview(browser, html) {
  const page = await open(browser, html, { width: W * FAR, height: H * FAR });
  await page.click('#landNew');
  await page.click('#startCards [data-sc="populous"]');
  await page.selectOption('#genSize', 'm');
  await page.fill('#genSeed', String(await page.evaluate(() => window.__pic.seed)));
  await page.click('#genGo');
  await page.waitForFunction(() => !document.getElementById('choose').hidden);
  await page.click('#choosePlay'); // the discs are the played game's
  await page.evaluate(() => window.__pic.overview());
  // the map and the discs alone, without names, and no pointer over the player's own
  await page.addStyleTag({
    content:
      'body * { visibility: hidden !important; } #stage, #stage *, .u2-isle, .u2-isle * { visibility: visible !important; }' +
      ' .u2-isle :is(span, em) { display: none !important; }',
  });
  await painted(page);
  await keep(page, 'populous');
}
(async () => {
  const built = builtPage();
  if (!built.includes(HOOK)) throw new Error('hook not found');
  const html = browserHTML(built.replace(HOOK, () => HOOK + SEAM)),
    one = html.replace(/^ {2}start: \[(\d+)[^\]]*\],$/m, '  start: [$1],'); // the showcase on its first seed
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  await Promise.all([villages(browser, one), overview(browser, html)]);
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
