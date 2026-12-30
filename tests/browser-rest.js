// @suite extended
// A phone's page left for another app (page/chunks restPictures): the pictures out of sight and the land kept to paint on from are let go,
// what is in sight stays shown, and the map paints again after the return. No page error.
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
      ' window.__rs = { open: () => !!st && !demo && !building, left: () => pending + (job ? 1 : 0), ' +
      'go: (dx) => { stopIntro(); cam.x += dx; cam.z = zt = 1.5; vel.x = vel.y = 0; }, ' +
      'all: () => [...chunks].map(([k, c]) => ({ k, l: c.l, shown: c.spr.visible, land: !!c.land, width: c.canvas.width })) };',
  ),
);
assert(html.includes('window.__rs'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 699 }, isMobile: true, hasTouch: true }),
      errors = [];
    page.setDefaultTimeout(60000);
    page.on('pageerror', (e) => errors.push(e.message));
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    await page.goto('https://village.test/#t7');
    await page.waitForFunction(() => window.__rs && window.__rs.open());
    const painted = async () => {
      await page.waitForTimeout(200);
      await page.waitForFunction(() => window.__rs.left() === 0, null, { polling: 100 });
      await page.waitForTimeout(100);
    };
    for (const dx of [0, 900, 900]) {
      await page.evaluate((d) => window.__rs.go(d), dx);
      await painted();
    }
    // hidden, and what is left read in the same turn, before a frame paints again
    const r = await page.evaluate(() => {
      const was = window.__rs.all();
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      const now = window.__rs.all();
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      return { was, now };
    });
    assert(
      r.was.some((c) => c.land),
      'the land is kept while the game is looked at',
    );
    assert(
      r.was.some((c) => c.l < 2 && !c.shown),
      'some close pictures are out of sight before',
    );
    assert(!r.now.some((c) => c.land), 'no land is kept once the page is left');
    assert(!r.now.some((c) => c.l < 2 && !c.shown), 'no close picture out of sight is kept');
    assert.deepStrictEqual(
      r.now.map((c) => c.k),
      r.was.filter((c) => c.l === 2 || c.shown).map((c) => c.k),
      'the overview and what is in sight stay',
    );
    assert(
      r.now.every((c) => c.width > 0),
      'no kept picture is emptied',
    );
    await page.evaluate(() => window.__rs.go(-900));
    await painted();
    assert(
      (await page.evaluate(() => window.__rs.all())).some((c) => c.l < 2 && c.shown),
      'painted again on return',
    );
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log(`browser-rest: ok (${r.was.length} pictures, ${r.now.length} once the page is left)`);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
