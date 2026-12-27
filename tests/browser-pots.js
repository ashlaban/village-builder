// @suite extended
// The household's ware on the page (page/ui2cookpot): the alerts of the cooking pot, the crockery and the pottery stand in the alert
// column, and their fixes are acts of the house's ring: the firing added to the plan, a pottery begun.
const { builtPage, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '..', 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(
  builtPage().replace(
    HOOK,
    'window.__potTest = { get st() { return st; }, get Sim() { return Sim; }, pause: () => setSpeed(0), stale: () => alertsStale(), ' +
      'farm: () => playedHouse().f, hh: () => playedHouse().hh, ' +
      'alerts: () => { alertsStale(); const { hh, f } = playedHouse(); return alertsShown(hh, f); }, open: (i) => { ui.at = i; redraw("marks"); }, VB };\n' +
      HOOK,
  ),
);
assert(html.includes('window.__potTest'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true }),
      errors = [];
    page.setDefaultTimeout(60000);
    page.on('pageerror', (e) => errors.push(e.stack));
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    await page.goto('https://village.test/#pt7');
    await page.waitForSelector('#choose:not([hidden])');
    await page.locator('button', { hasText: 'Play as' }).first().click();
    await page.waitForFunction(() => !document.getElementById('u2').hidden && window.__potTest.st?.player);
    // the last pot broken, the wooden set worn out, clay and wood at home, and two years' worth of orders
    await page.evaluate(() => {
      const T = window.__potTest,
        { VB, st } = T,
        hh = T.hh(),
        f = T.farm(),
        put = (good, n) => VB['sim/stores'].put(st, hh, good, n, 'plot');
      T.pause();
      f.camp = false;
      hh.cookpot = null;
      hh.crockery = { wood: null, clay: null };
      put('clay', 4);
      put('wood', 8);
      T.Sim.advance(st, 1); // the hour's jobs posted: the firing and the carving
      put('stone/granite', 4);
      hh.digAt = { house: f.house, year: 0, clay: f.house, 'ore/bog': -1, 'ore/iron': -1, peat: -1, far: false };
      const plan = st.plans.households.get(hh.id);
      plan.placed = {
        year: 0,
        goods: { cookpot: 10, 'crockery/clay': 6 },
        pay: { cookpot: 1000, 'crockery/clay': 600 },
        heard: 1,
      };
      VB['sim/seasonal'].goodTargets(st, plan, hh);
      T.stale();
      T.open(f.house);
    });
    await page.waitForTimeout(800);
    assert.deepStrictEqual(errors, [], `the page draws the alerts: ${errors[0]}`);
    const keys = await page.evaluate(() => [...document.querySelectorAll('#u2Acol [data-k]')].map((b) => b.dataset.k));
    for (const k of ['cookpot', 'crockery', 'pottery'])
      assert(keys.includes(`alert-${k}`), `${k} stands among the alerts: ${JSON.stringify(keys)}`);
    // each opened: its words and its button drawn
    for (const k of ['cookpot', 'crockery', 'pottery']) {
      await page.evaluate((x) => document.querySelector(`#u2Acol [data-k="alert-${x}"]`).click(), k);
      await page.waitForTimeout(300);
      assert.deepStrictEqual(errors, [], `the ${k} alert opens: ${errors[0]}`);
    }
    // a pot in use: warned of with no spare, not from the first spare on (design 08, The cooking pot)
    const warned = await page.evaluate(() => {
      const T = window.__potTest,
        { VB, st } = T,
        hh = T.hh();
      hh.cookpot = { grade: 1, end: st.t + 1000 };
      return [0, 1, 1].map((n) => {
        if (n) VB['sim/stores'].put(st, hh, 'cookpot', n, 'plot', { grade: 1 });
        const a = T.alerts().find((x) => x.k === 'cookpot');
        return [T.Sim.cookpotView(st, hh.id).spares, a ? a.line.slice(0, 20) : null];
      });
    });
    assert.deepStrictEqual(
      warned,
      [
        [0, 'No spare cooking pot'],
        [1, null],
        [2, null],
      ],
      'the warning only with no spare',
    );
    await page.evaluate(() => window.__potTest.open(window.__potTest.farm().house));
    await page.waitForTimeout(500);
    // the pottery begun from the ring's Home group
    const begun = await page.evaluate(async () => {
      const T = window.__potTest,
        find = () => document.querySelector('#u2Pins button[data-hud="workshop"][data-target="pottery"]');
      for (const g of document.querySelectorAll('#u2Pins button[data-hud="ringgrp"]')) {
        if (find()) break;
        g.click();
        await new Promise((r) => setTimeout(r, 400));
      }
      const b = find();
      if (!b) return 'no act on the ring';
      b.click(); // the first tap unfolds its words, the second does it
      await new Promise((r) => setTimeout(r, 600));
      find().click();
      await new Promise((r) => setTimeout(r, 300));
      return T.VB['sim/projects'].underWay(T.st, T.hh().id, 'pottery') ? 'begun' : 'not begun';
    });
    assert.strictEqual(begun, 'begun', 'the pottery is begun from the house');
    assert.deepStrictEqual(errors, [], 'no page error');
    console.log('browser-pots ok: the alerts of pot, crockery and pottery, and the pottery begun from the ring');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
