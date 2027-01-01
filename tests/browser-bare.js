// @suite extended
// The map alone (page/ui2 bareMap; Kim, 1 Jan 2027: "It must be possible to hide the ui!"): the overlay menu's last row hides every button, panel and mark,
// a tap on the map then opens nothing, and the menu's corner, the one thing left, brings back what was open. H and Esc do it on a keyboard.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '../node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__keep = (s) => eval(s);\n' + HOOK));
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
      errors = [],
      keep = (s) => page.evaluate((s) => window.__keep(s), s);
    page.setDefaultTimeout(60000);
    page.on('pageerror', (e) => errors.push(e.message));
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    await page.goto('https://village.test/');
    await page.waitForFunction(() => !document.getElementById('landing').hidden);
    await keep('void build(7, "founders", "t", null, true)');
    await page.waitForFunction(() => window.__keep('!!st && !demo && !building'));
    await dismissLife(page);
    await keep('stopIntro(); mapTap(innerWidth / 2, innerHeight / 2)');
    await page.waitForFunction(() => window.__keep('ui.at >= 0') && document.querySelector('#u2Pins > *'));
    // what of the interface can be seen: the elements with a box that no style hides
    const seen = () =>
        page.evaluate(() =>
          [...document.querySelectorAll('#u2 button, #u2Pins > *')]
            .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility === 'visible')
            .map((el) => el.id || el.className)
            .sort(),
        ),
      at = await keep('ui.at'),
      before = await seen();
    assert(before.length > 5 && before.includes('u2LensBtn'), `the interface shows: ${before}`);
    await page.locator('#u2LensBtn').tap();
    await page.locator('[data-u2hide]').tap();
    await page.waitForTimeout(300);
    assert.deepStrictEqual(await seen(), ['u2LensBtn'], 'the eye alone is left');
    assert.strictEqual(await page.locator('#u2LensBtn').getAttribute('aria-label'), 'Show the interface');
    await page.touchscreen.tap(120, 600);
    await page.waitForTimeout(300);
    assert.deepStrictEqual([await seen(), await keep('ui.at')], [['u2LensBtn'], at], 'a tap on the map opens nothing');
    await page.locator('#u2LensBtn').tap();
    await page.waitForTimeout(300);
    assert.deepStrictEqual(await seen(), before, 'all is back as it was');
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await page.keyboard.press('h');
    assert.deepStrictEqual(await seen(), ['u2LensBtn'], 'H hides it');
    await page.keyboard.press('Escape');
    assert.deepStrictEqual(await seen(), before, 'Esc brings it back, and closes nothing');
    await page.keyboard.press('h');
    await keep('u2Fold("face")');
    assert.strictEqual(await keep('u2Bare'), false, 'a panel opened from a card brings the interface back');
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log('browser-bare: ok (hidden, a tap, shown again, the keys)');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
