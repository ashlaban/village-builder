// @suite extended
// A swipe to another app on an iPhone is not the game's (Kim, 1 Jan 2027; page/away): begun at the foot of the screen it moves nothing and
// taps nothing, a touch the phone takes puts the map back, and one under way as the page is left is over. A tap at the foot still taps.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '../node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__run = (code) => eval(code);\n' + HOOK));
assert(html.includes('window.__run'), 'page hook exists');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
      }),
      errors = [];
    page.setDefaultTimeout(90000);
    page.on('pageerror', (e) => errors.push(e.message));
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34 } });
    const run = (code) => page.evaluate((c) => window.__run(c), code);
    await page.goto('https://village.test/#pt7');
    await page.waitForSelector('#choose:not([hidden])');
    await page.locator('button', { hasText: 'Play as' }).first().click();
    await page.waitForFunction(() => !document.getElementById('u2').hidden);
    await dismissLife(page);
    await run('setSpeed(0); stopIntro(); cam.z = zt = 1.3; vel.x = vel.y = 0; centreOn(playedHouse().f.house)');
    await page.waitForTimeout(500);
    assert.strictEqual(await run('footStrip()'), 34, 'the strip is the safe area at the foot');
    const touch = (type, points = []) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const at = () => run('[cam.x, cam.y, cam.z, vel.x, vel.y]');
    const swipe = async (y, end) => {
      await touch('touchStart', [[195, y]]);
      for (let k = 1; k <= 10; k++) await touch('touchMove', [[195, y - 12 * k]]);
      if (end) await touch(end);
    };
    const rest = await at();
    assert(
      await page.evaluate(() => document.elementFromPoint(195, 831).tagName === 'CANVAS'),
      'the map lies at the foot',
    );

    // from the foot: nothing moves, neither as it goes nor after it, whether the phone takes it or the finger is lifted
    await swipe(831);
    assert.deepStrictEqual(await at(), rest, 'the map stands still under a swipe from the foot');
    await touch('touchCancel');
    assert.deepStrictEqual(await at(), rest, 'and when the phone has taken it');
    await swipe(831, 'touchEnd');
    await page.waitForTimeout(200);
    assert.deepStrictEqual(await at(), rest, 'and when the finger is lifted');
    assert(!(await run('ui.at >= 0')), 'a swipe from the foot taps no tile');

    // from elsewhere the map goes with the finger, and back where the phone takes the touch
    await swipe(700);
    assert((await at())[1] > rest[1] + 20, 'a finger above the foot drags the map');
    await touch('touchCancel');
    await page.waitForTimeout(200);
    assert.deepStrictEqual(await at(), rest, 'a drag the phone took is put back');
    await touch('touchStart', [[195, 420]]);
    await touch('touchCancel');
    await page.waitForTimeout(200);
    assert(!(await run('ui.at >= 0')), 'a touch the phone took is no tap');

    // the page left with a finger down: the touch is over, and the next one is a drag, not a pinch with the old
    await swipe(700);
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.deepStrictEqual([await at(), await run('pointers.size')], [rest, 0], 'leaving the page ends the touch');
    await touch('touchEnd');
    await page.waitForTimeout(200);
    assert.deepStrictEqual(
      [await at(), await run('ui.at >= 0')],
      [rest, false],
      'its finger lifted later does nothing',
    );

    // two fingers pinch though one of them is at the foot
    await touch('touchStart', [[195, 831]]);
    await touch('touchStart', [
      [195, 831],
      [195, 500],
    ]);
    for (let k = 1; k <= 5; k++)
      await touch('touchMove', [
        [195, 831 - 10 * k],
        [195, 500 + 10 * k],
      ]);
    await touch('touchEnd');
    assert((await at())[2] < rest[2] - 0.1, 'a pinch with a finger at the foot zooms');
    await run(`Object.assign(cam, { x: ${rest[0]}, y: ${rest[1]}, z: ${rest[2]} }); zt = cam.z; vel.x = vel.y = 0`);

    // a tap at the foot
    await touch('touchStart', [[195, 831]]);
    await touch('touchEnd');
    await page.waitForTimeout(200);
    assert(await run('ui.at >= 0'), 'a tap at the foot taps its tile');
    await run('closePlace()');
    assert.deepStrictEqual(errors, []);
    console.log('browser-away: a swipe to another app moves and taps nothing');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
