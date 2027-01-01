// @suite extended
// The page itself never zooms or slides on a phone (Kim, 28 Dec 2026: the whole interface had grown and gone off the screen): two fingers
// on a panel, a pin or a button leave the page as large as it was, and two fingers on the land zoom the map, as ever.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..'),
  shots = process.env.VB_SHOTS, // a folder for pictures, when named
  pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__keep = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__keep'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 700 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
      }),
      errors = [],
      run = (s) => page.evaluate((x) => window.__keep(x), s);
    page.setDefaultTimeout(90000);
    page.on('pageerror', (e) => errors.push(e.message));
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
    await page.waitForFunction(() => !document.getElementById('u2').hidden);
    await dismissLife(page);
    // some hay left lying near the house, which the map tells by a pin (page/ui2lying)
    await run(`{ const { hh, f } = playedHouse(), used = new Set(st.farmsteads.flatMap((x) => [x.house, ...x.fields.map((q) => q.tile)])),
      near = VB['sim/hex'].bfs(w, f.house, 9, () => true).dist;
      for (const t of [...near].filter(([t, d]) => d > 1 && !w.water[t] && !used.has(t)).slice(0, 3).map(([t]) => t))
        VB['sim/lying'].leave(st, 'hay', 10, t, { type: 'household', id: hh.id });
      u2Epoch++; 0 }`);
    // zoomed out to where the pins stand by group, one of them tapped: its panel over the land, as in Kim's picture
    await run(`setSpeed(0); stopIntro(); cam.z = zt = 0.45; vel.x = vel.y = 0;
      centreOn(playedHouse().f.house); redraw('all')`);
    const pin = page.locator('#u2Pins .u2-round.note').first();
    await pin.waitFor();
    await page.waitForTimeout(500);
    // the pins let the finger through to the land, which finds them (page/ui2land)
    const spot = await pin.boundingBox();
    await page.touchscreen.tap(spot.x + spot.width / 2, spot.y + spot.height / 2);
    await page.waitForSelector('.u2-notes');
    await page.waitForTimeout(500);
    const cdp = await page.context().newCDPSession(page),
      touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points }),
      zoom = () => page.evaluate(() => visualViewport.scale),
      mid = (q) =>
        page.evaluate((s) => {
          const r = document.querySelector(s).getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }, q);
    // two fingers going apart, the first set down at a, the second at b
    const spread = async (a, b) => {
      const at = (k) => [
        { x: a.x - k * 6, y: a.y, id: 0 },
        { x: b.x + k * 6, y: b.y, id: 1 },
      ];
      await touch('touchStart', at(0));
      for (let k = 1; k <= 10; k++) {
        await touch('touchMove', at(k));
        await page.waitForTimeout(16);
      }
      await touch('touchEnd', []);
      await page.waitForTimeout(300);
    };
    const grown = [];
    const see = async (what) => {
      const z = await zoom();
      if (z !== 1) grown.push(`${what}: ${z.toFixed(2)}`);
      if (shots) await page.screenshot({ path: path.join(shots, `${what.replace(/\W+/g, '-')}.png`) });
      await cdp.send('Emulation.resetPageScaleFactor');
    };
    for (const [what, q] of [
      ['a panel on the land', '.u2-notes'],
      ['a line of the panel', '.u2-notes button'],
      ['a pin', '#u2Pins .u2-round.note'],
      ['a button of the top bar', '#u2Menu'],
      ['the calendar', '#u2Cal'],
    ]) {
      if (!(await page.locator(q).count())) throw new Error(`${what} is not on the screen`);
      const c = await mid(q);
      await spread({ x: c.x - 8, y: c.y }, { x: c.x + 8, y: c.y });
      await see(what);
    }
    assert.deepStrictEqual(grown, [], 'two fingers zoom the page');
    // on the land, the map
    await run('cam.z = zt = 0.6; ui.panel = null; redraw("all")');
    await page.waitForTimeout(300);
    const z0 = await run('cam.z');
    await spread({ x: 180, y: 300 }, { x: 210, y: 300 });
    const z1 = await run('cam.z');
    assert(z1 > z0 * 1.5 && (await zoom()) === 1, `two fingers on the land zoom the map: ${z0} to ${z1}`);
    // every element, on every screen: no element lets the browser zoom, whatever rule set its touch-action
    const loose = await page.evaluate(() => [
      ...new Set(
        [...document.querySelectorAll('body, body *')]
          .filter((e) => !/^(none|pan-x|pan-y|pan-x pan-y)$/.test(getComputedStyle(e).touchAction))
          .map((e) => `${e.tagName} ${getComputedStyle(e).touchAction}`),
      ),
    ]);
    assert.deepStrictEqual(loose, [], 'elements the browser may zoom from');
    // Safari on iOS tells its page zoom by gesture events of its own, which Chromium lacks: the game refuses them
    const refused = await page.evaluate(() =>
      ['gesturestart', 'gesturechange'].map(
        (k) => !document.getElementById('u2Cal').dispatchEvent(new Event(k, { bubbles: true, cancelable: true })),
      ),
    );
    assert.deepStrictEqual(refused, [true, true], "Safari's page zoom is refused");
    assert.deepStrictEqual(errors, []);
    console.log(
      'browser-pagezoom: two fingers on a panel, a pin or a button leave the page as it is; on the land they zoom the map',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
