// @suite extended
// The smith's workshops on the page (page/ui2smith, VB-2242): the four workshops stand in the Home group of the played house's ring
// while the farm has none, dimmed with a tap saying what is lacking, or begun from there; once begun or built they are gone.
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
    'window.__smithTest = { get st() { return st; }, get Sim() { return Sim; }, pause: () => setSpeed(0), stale: () => alertsStale(), ' +
      'farm: () => playedHouse().f, hh: () => playedHouse().hh, open: (i) => { ui.at = i; redraw("marks"); }, VB };\n' +
      HOOK,
  ),
);
assert(html.includes('window.__smithTest'), 'page hook exists');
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
    await page.waitForFunction(() => !document.getElementById('u2').hidden && window.__smithTest.st?.player);
    // the stores emptied of a workshop's makings but one load of stone: both acts stand, dimmed, and a tap says what is lacking
    const farm = await page.evaluate(() => {
      const T = window.__smithTest,
        { VB, st } = T,
        hh = T.hh(),
        Stores = VB['sim/stores'];
      T.pause();
      T.farm().camp = false;
      for (const good of ['stone/granite', 'clay', 'metal/iron'])
        Stores.take(st, hh, good, Stores.heldOf(hh, good), 'use');
      Stores.put(st, hh, 'stone/granite', 1, 'plot');
      hh.tools = undefined; // sound
      T.open(T.farm().house);
      return T.farm().house;
    });
    await page.waitForTimeout(600);
    // the act of a workshop on the ring, its group unfolded first; and a tap on it, with what the page then says
    const at = (what) => `#u2Pins button[data-hud="workshop"][data-target="${what}"]`;
    const show = async (what) => {
      if (await page.locator(at(what)).count()) return true;
      const home = page.locator('#u2Pins button[data-hud="ringgrp"][data-slot="home"][aria-expanded="false"]');
      if (!(await home.count())) return false; // one act alone in its group stands on the ring itself
      // (a tap while the opening flight still runs presses nothing: tried until the group is open)
      for (let k = 0; k < 40 && (await home.count()); k++) {
        await home.evaluate((b) => b.click());
        await page.waitForTimeout(400);
      }
      return (await page.locator(at(what)).count()) > 0;
    };
    const tap = async (what) => {
      await page.evaluate((q) => document.querySelector(q).click(), at(what));
      await page.waitForTimeout(500);
      return page.evaluate(() => document.querySelector('#u2Pins .u2-msg')?.textContent || '');
    };
    const underWay = (what) =>
      page.evaluate((x) => {
        const T = window.__smithTest;
        return T.VB['sim/projects'].underWay(T.st, T.hh().id, x);
      }, what);
    const LACKS = {
      smithy: /smithy needs 3 more loads of stone and 1 more bloom of iron/,
      'furnace/bloomery': /bloomery needs 3 more loads of stone and 2 more loads of clay/,
      'furnace/copper': /copper furnace needs 2 more loads of stone and 2 more loads of clay/,
      pottery: /pottery needs 1 more load of stone and 2 more loads of clay.*costs \d+ rations, brings \d+ a year/,
    };
    for (const [what, words] of Object.entries(LACKS)) {
      assert(await show(what), `${what}: on the ring while the farm has none`);
      assert(await page.locator(`${at(what)}.dim`).count(), `${what}: dimmed while something is lacking`);
      assert.match(await tap(what), words, `${what}: a tap says what is lacking and how much`);
      assert(!(await underWay(what)), `${what}: not begun`);
    }
    if (process.env.VB_SHOT) await page.screenshot({ path: `${process.env.VB_SHOT}-lacks.png` });
    // the goal (page/ui2goal): the flag beside what is lacking sets it, its entry opens with the act to do next and the way, whose act goes
    // into the plan at a tap, and the same flag there drops it
    const goal = () => page.evaluate(() => window.__smithTest.hh().goal ?? null),
      press = (q) => page.evaluate((x) => document.querySelector(x).click(), q),
      entry = '#u2 [data-k="alert-goal"]';
    await show('smithy');
    await tap('smithy');
    await press('#u2Pins .u2-goalflag');
    assert.strictEqual(await goal(), 'smithy');
    await page.waitForSelector('.u2-goal .u2-goalway li.short');
    assert.match(await page.locator(entry).first().getAttribute('aria-label'), /Goal: smithy/);
    const way = '.u2-goalway button[data-target^="pick:"], .u2-goalway button[data-target^="quarry:"]';
    assert.ok(await page.locator(way).count(), 'the stone can be ordered at once');
    if (process.env.VB_SHOT) await page.screenshot({ path: `${process.env.VB_SHOT}-goal.png` });
    await press(way);
    await page.waitForFunction((x) => !document.querySelector(x), way, { timeout: 10000 }).catch(() => {});
    assert.strictEqual(await page.locator(way).count(), 0, 'in the plan, no longer a button');
    await press('.u2-goal .u2-goalflag');
    await page.waitForTimeout(500);
    assert.strictEqual(await goal(), null, 'dropped');
    assert.strictEqual(await page.locator(entry).count(), 0, 'and its entry gone');
    // the makings at home: the first tap shows what it takes, the second begins it, and the act is gone from the ring
    await page.evaluate((house) => {
      const T = window.__smithTest,
        put = (good, n) => T.VB['sim/stores'].put(T.st, T.hh(), good, n, 'plot');
      put('stone/granite', 13);
      put('clay', 8);
      put('metal/iron', 4);
      T.open(house);
    }, farm);
    await page.waitForTimeout(600);
    for (const what of Object.keys(LACKS)) {
      assert(await show(what), `${what}: on the ring`);
      assert(!(await page.locator(`${at(what)}.dim`).count()), `${what}: not dimmed with its makings at home`);
      await tap(what);
      assert(!(await underWay(what)), `${what}: the first tap shows what it takes`);
      if (process.env.VB_SHOT && what === 'smithy') await page.screenshot({ path: `${process.env.VB_SHOT}-open.png` });
      await tap(what);
      assert(await underWay(what), `${what}: begun from the house`);
      assert(!(await show(what)), `${what}: no act while it is under way`);
    }
    // built, the acts stay away
    const left = await page.evaluate(() => {
      const T = window.__smithTest,
        R = T.VB['sim/facilityrecords'];
      for (const what of ['smithy', 'furnace/bloomery', 'furnace/copper', 'pottery', 'tilekiln'])
        R.seedOn(T.st, T.farm(), what);
      return T.Sim.workshopsView(T.st, T.hh().id).length;
    });
    assert.strictEqual(left, 0, 'with all built, none to begin');
    assert.deepStrictEqual(errors, [], 'no page error');
    console.log('browser-smith ok: the four workshops begun from the ring, dimmed with what is lacking');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
