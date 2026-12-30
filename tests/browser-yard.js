// @suite extended
// VB-1908, reworked by Kim's solo playtest (1 Dec): the Build mode in the new interface (solo, tiny, seed 7). Landed, the farm set to a
// cottage: Build opens the build menu's tray (Kim, 28 Dec; page/ui2tray) with what can be built, each with its days of work,
// and what stands; a tap on the barn opens its card, and the card's button puts it in the plan.
// The farmstead has no build button of its own on the map: the Build mode is the one way in (Kim, 28 Dec 2026).
const { builtPage, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(
  builtPage().replace(
    HOOK,
    'window.__yardTest = { get st() { return st; }, get ui() { return ui; }, start: () => ({ speed, auto: Sim.controlOf(st, st.player.pawn).auto }), plan: () => planNow(), redraw: () => redraw("marks"), sites: () => [...placeTiles(playedHouse().f)], tap: (i) => trayTap(i), shut: () => u2Open(null) };\n' +
      HOOK,
  ),
);
assert(html.includes('window.__yardTest'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 800 } }),
      errors = [];
    page.setDefaultTimeout(90000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    await page.goto('https://village.test/#ot7');
    await page.waitForFunction(() => document.querySelector('[data-scout]'));
    await page.evaluate(() => document.querySelector('[data-scout]').click());
    await page.waitForFunction(() => document.querySelector('[data-site="settle"]'));
    await page.evaluate(() => document.querySelector('[data-site="settle"]').click());
    await page.waitForFunction(() => document.querySelector('[data-site="begin"]'));
    // Kim, 28 Dec 2026: the landing waits, paused and planned by hand, under its welcome and after it
    const start = () => page.evaluate(() => window.__yardTest.start());
    assert.deepStrictEqual(await start(), { speed: 0, auto: false }, 'the welcome: paused, planned by hand');
    await page.evaluate(() => document.querySelector('[data-site="begin"]').click());
    assert.deepStrictEqual(await start(), { speed: 0, auto: false }, 'begun: paused, planned by hand');
    // the corner's mode buttons come with the game the landing begins: waited for (an Extended run on a loaded machine found none yet)
    await page.waitForFunction(
      () => document.querySelector('[data-mode="build"]') && window.__yardTest && window.__yardTest.st,
    );
    // the camp: the menu opens on its first farmstead, and builds it on a hex tapped
    await page.waitForFunction(() => {
      window.__yardTest.shut();
      document.querySelector('[data-mode="build"]').click();
      return window.__yardTest.ui.tpick === 'farmstead' && window.__yardTest.sites().length > 0;
    });
    await page.evaluate(() => window.__yardTest.tap(window.__yardTest.sites()[0]));
    await page.waitForSelector('#u2Tray .u2-tsite .u2-pips');
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-camp.png` });
    await page.click('#u2Tray [data-hud="traybuild"]');
    await page.waitForFunction(() => window.__yardTest.plan().tasks.some((t) => t.kind === 'farmstead'));
    await page.evaluate(() => {
      window.__yardTest.shut();
      const st = window.__yardTest.st,
        f = st.farmsteads[st.households[st.pawns[st.player.pawn].household].farmstead];
      f.camp = false; // a cottage, with its byre: the rungs as the state derives them (sim/ladder rungOf)
      f.booth = false;
      f.rung = 'cottage'; // settled in steps, its shelter roofed (VB-1937 leaves a settled farm at the shelter)
      VB['sim/facilityrecords'].seedOn(st, f, 'byre'); // VB-1911: a facility of the farm
      document.querySelector('[data-mode="build"]').click(); // the Build mode (page/ui2tray): the build menu's tray
    });
    const tile = (k) => `#u2Tray .u2-ttile[data-k="${k}"]`;
    // the farmstead's sizes: the cottage that stands, a new one on other land; the farmhouse, built up in place; the great house, later
    // the button of the part shown folds the menu, and opens it again (Kim, 30 Dec 2026)
    const main = page.locator('#u2Msets [data-k="main"]');
    await main.click();
    await page.waitForSelector('#u2Tray', { state: 'hidden' });
    assert.strictEqual(await main.getAttribute('aria-pressed'), 'false', 'folded: no part is shown');
    await main.click();
    await page.click(tile('farm'));
    const sizes = await page.evaluate(() =>
      [...document.querySelectorAll('.u2-tsizes button')].map((b) => [b.dataset.k, b.className]),
    );
    assert.strictEqual(sizes.length, 3);
    assert.match(sizes[0][1], /stands/, 'the cottage stands');
    assert.deepStrictEqual(sizes[1], ['timber', 'can'], 'the farmhouse can be built up to');
    assert.deepStrictEqual(sizes[2], ['hall', 'no'], 'the great house waits');
    await page.click('[data-hud="traysize"][data-k="timber"]');
    await page.evaluate(() => {
      const T = window.__yardTest;
      T.tap(T.st.farmsteads[T.st.households[T.st.pawns[T.st.player.pawn].household].farmstead].house);
    });
    await page.locator('.u2-tgo', { hasText: 'Build up' }).waitFor(); // on the home's own hex it is built up; a new hex, a new farm
    await page.click(tile('farm'));
    await page.click('#u2Msets [data-k="out"]');
    await page.waitForSelector(tile('barn'));
    const first = await page.evaluate(() => ({
      parts: [...document.querySelectorAll('#u2Msets [data-hud="traypart"]')].map((b) => [
        b.getAttribute('aria-label'),
        b.textContent,
        !!b.querySelector('svg'),
      ]),
      can: [...document.querySelectorAll('#u2Tray .u2-ttile.can')].map((b) => b.dataset.k).sort(),
      has: [...document.querySelectorAll('#u2Tray .u2-ttile.has')].map((b) => b.dataset.k).sort(),
      days: [...document.querySelectorAll('#u2Tray .u2-ttile.can em')].every((e) => /\d/.test(e.textContent)),
    }));
    assert.deepStrictEqual(
      first.parts,
      ['Main building', 'Small buildings', 'Outbuildings'].map((name) => [name, '', true]),
      'the parts of the build menu, an icon each (Kim, 28 and 30 Dec)',
    );
    assert.deepStrictEqual(first.can, ['barn', 'foundation', 'roof', 'storehouse'], 'what can be built');
    assert.deepStrictEqual(first.has, ['byre'], 'what stands');
    assert(first.days, 'each building shows its days of work at once');
    // a tap on the barn opens its card; its button puts it in the plan and folds the card
    await page.click(tile('barn'));
    const card = await page.waitForSelector('#u2Tray .u2-tcard');
    assert.match(
      await card.innerText(),
      /Barn[\s\S]*Last[\s\S]*Build/,
      'the card: its name, its place in the queue, Build',
    );
    // built with ironware, or not (sim/ironware): the switch on the card says so for the household
    const iron = page.locator('#u2Tray [data-hud="fitiron"]');
    assert.strictEqual(await iron.getAttribute('aria-pressed'), 'false', 'no ironware unasked');
    await iron.click();
    await page.waitForFunction(() => {
      const st = window.__yardTest.st;
      return st.households[st.pawns[st.player.pawn].household].fitsIron === true;
    });
    await page.waitForSelector('#u2Tray [data-hud="fitiron"][aria-pressed="true"]');
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-iron.png` });
    await page.click('#u2Tray [data-hud="traybuild"]');
    await page.waitForFunction(() => {
      const P = window.__yardTest.plan();
      return !!P && P.tasks.some((t) => /barn/.test(JSON.stringify(t)));
    });
    await page.waitForSelector(`${tile('barn')}.plan`);
    assert.strictEqual(await page.locator('#u2Tray .u2-tcard').count(), 0, 'the card is folded');
    // the mode shut, the farmstead wears its stores' gauges and no build button
    await page.evaluate(() => window.__yardTest.shut());
    await page.waitForSelector('#u2Pins .u2-gauges');
    assert.strictEqual(await page.locator('#u2Pins .u2-round.up').count(), 0, 'no build button beside the house');
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-home.png` });
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log(`browser-yard: the build menu at the farmstead: ${first.can.join(', ')}; the barn chosen and planned`);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
