// @suite extended
// VB-1908, reworked by Kim's solo playtest (1 Dec): the Build mode in the new interface (solo, tiny, seed 7). Landed, the farm set to a
// cottage: Build opens no sheet; the mode's settings show on the lower edge; a tap on the farmstead opens its construction ring with
// what can be built there, each with its days of work at once; the first tap on the barn unfolds it, the second puts it in the plan.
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
    'window.__yardTest = { get st() { return st; }, get ui() { return ui; }, start: () => ({ speed, auto: Sim.controlOf(st, st.player.pawn).auto }), plan: () => planNow(), redraw: () => redraw("marks") };\n' +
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
    await page.evaluate(() => {
      const st = window.__yardTest.st,
        f = st.farmsteads[st.households[st.pawns[st.player.pawn].household].farmstead];
      f.camp = false; // a cottage, with its byre: the rungs as the state derives them (sim/ladder rungOf)
      f.booth = false;
      f.rung = 'cottage'; // settled in steps, its shelter roofed (VB-1937 leaves a settled farm at the shelter)
      VB['sim/facilityrecords'].seedOn(st, f, 'byre'); // VB-1911: a facility of the farm
      document.querySelector('[data-mode="build"]').click(); // the Build mode (page/ui2bmode): no sheet; a tap on a tile opens its ring
      window.__yardTest.ui.at = f.house; // the farmstead's tile tapped
      window.__yardTest.redraw();
    });
    await page.waitForFunction(() => document.querySelector('#u2Pins .u2-ring [data-hud="bup"]'));
    const first = await page.evaluate(() => ({
      sheet: !document.getElementById('u2Sheet').hidden,
      sets: !document.getElementById('u2Msets').hidden,
      // the ring's construction acts, the "more" group's among them once unfolded
      acts: [...document.querySelectorAll('#u2Pins .u2-ring [data-hud="bup"]')].map((b) => b.dataset.what),
      days: [...document.querySelectorAll('#u2Pins .u2-ring [data-hud="bup"] i em')].every((e) =>
        /\d/.test(e.textContent),
      ),
    }));
    assert.strictEqual(first.sheet, false, 'the Build mode opens no sheet (Kim, 1 Dec)');
    assert.strictEqual(first.sets, true, "the mode's settings show on the lower edge");
    assert(first.days, 'each building on the ring shows its days of work at once');
    const grp = await page.$('#u2Pins .u2-ring [data-hud="ringgrp"]');
    if (grp) {
      // tapped until it unfolds: a tap while the camera still flies to the landing presses nothing (page/ui2hud)
      await page.waitForFunction(() => {
        if (document.querySelector('#u2Pins .u2-ring .sub[data-hud="bup"]')) return true;
        if (!window.__yardTest.ui.ring) document.querySelector('#u2Pins .u2-ring [data-hud="ringgrp"]').click();
        return false;
      });
    }
    const all = await page.evaluate(() =>
      [...document.querySelectorAll('#u2Pins .u2-ring [data-hud="bup"]')].map((b) => b.dataset.what).sort(),
    );
    assert.deepStrictEqual(
      all,
      ['barn', 'foundation', 'roof', 'storehouse', 'timber'],
      `the farmstead's ring: what can be built there (the byre stands): ${all}`,
    );
    // the first tap on the barn unfolds what it takes and gives; the second puts it in the plan
    const tapBarn = () =>
      page.evaluate(() => {
        window.__yardTest.ui.tapAt = 0;
        document.querySelector('#u2Pins .u2-ring [data-hud="bup"][data-what="barn"]').click();
      });
    await page.waitForFunction(() => {
      if (document.querySelector('#u2Pins .u2-runf')) return true;
      window.__yardTest.ui.tapAt = 0;
      document.querySelector('#u2Pins .u2-ring [data-hud="bup"][data-what="barn"]').click();
      return false;
    });
    await tapBarn();
    await page.waitForFunction(() => {
      const P = window.__yardTest.plan();
      return !!P && P.tasks.some((t) => /barn/.test(JSON.stringify(t)));
    });
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log(
      `browser-yard: the Build mode's ring at the farmstead: ${all.join(', ')}; the barn unfolded and planned`,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
