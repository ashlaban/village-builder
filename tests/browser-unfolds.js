// @suite extended
// What the top bar and the mode corner unfold shows whole (Kim, 2 Jan 2027: the interface review's three small bugs), on phones, a phone
// on its side and a desktop: each submode's name stands on the screen inside its list, nothing lies over the season's words, and the
// Decisions' list points at the Decisions button.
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
const html = browserHTML(builtPage().replace(HOOK, 'window.__unfolds = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__unfolds'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    // with motion: a panel measured while it unfolds had its pointer in the wrong place
    const page = await browser.newPage({
        viewport: { width: 390, height: 664 },
        hasTouch: true,
        deviceScaleFactor: shots ? 2 : 1,
      }),
      errors = [],
      run = (s) => page.evaluate((x) => window.__unfolds(x), s);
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
    await run('setSpeed(0), stopIntro()');
    for (const [width, height] of [
      [320, 568],
      [390, 664],
      [390, 844],
      [750, 330],
      [1366, 800],
    ]) {
      const size = `${width}x${height}`,
        shot = (name) => shots && page.screenshot({ path: path.join(shots, `${size}-${name}.png`) });
      await page.setViewportSize({ width, height });
      await run("u2Fold(null), (ui.yinfo = null), redraw('all')");
      await page.waitForTimeout(300);
      // the submodes' names
      await page.click('#u2Mode');
      const modes = await page
        .locator('#u2Modes [data-mode][aria-expanded]')
        .evaluateAll((l) => l.map((e) => e.dataset.mode));
      assert(modes.includes('plan'), `${size}: Plan has submodes`);
      for (const mode of modes) {
        await page.click(`#u2Modes [data-mode="${mode}"]`);
        await page.waitForSelector(`#u2Modes [data-mode="${mode}"][aria-expanded="true"]`);
        await shot(mode);
        const names = await page.evaluate(() => {
          const list = document.getElementById('u2Modes').getBoundingClientRect();
          return [...document.querySelectorAll('#u2Modes .u2-tilt')].map((e) => {
            const r = e.getBoundingClientRect();
            return [
              e.textContent,
              r.width > 0 &&
                r.top >= Math.max(0, list.top) &&
                r.right <= Math.min(innerWidth, list.right) &&
                r.left >= list.left &&
                r.bottom <= list.bottom,
            ];
          });
        });
        assert(
          names.length && names.every((n) => n[1]),
          `${size}: ${mode}'s names show whole: ${JSON.stringify(names)}`,
        );
      }
      await run('u2Fold(null)');
      // the season's words: nothing of the interface lies over them
      await page.click('#u2Season .u2-yline');
      await page.waitForSelector('#u2Season .u2-ypanel');
      await page.waitForTimeout(300);
      await shot('season');
      const over = await page.evaluate(() => {
        const r = document.querySelector('.u2-ypanel').getBoundingClientRect(),
          seen = new Set();
        for (let x = r.left + 6; x < r.right - 5; x += 6)
          for (let y = r.top + 6; y < r.bottom - 5; y += 6) {
            const e = document.elementFromPoint(x, y);
            if (!e?.closest('.u2-ypanel')) seen.add(e ? e.closest('[id]')?.id : 'off the screen');
          }
        return [...seen];
      });
      assert.deepStrictEqual(over, [], `${size}: nothing over the season's words`);
      await page.click('#u2Season .u2-yline');
      await page.waitForSelector('#u2Season .u2-ypanel', { state: 'detached' });
      // the Decisions' pointer: one, in the middle of its button, touching the list
      await page.click('#u2Dec');
      await page.waitForSelector('#u2Decp .u2-dlist');
      await page.waitForTimeout(300);
      await shot('decisions');
      const at = await page.evaluate(() => {
        const wrap = document.querySelector('.u2-decwrap'),
          p = getComputedStyle(wrap, '::after'),
          box = wrap.getBoundingClientRect(),
          b = document.getElementById('u2Dec').getBoundingClientRect(),
          half = (parseFloat(p.width) + 2 * parseFloat(p.borderLeftWidth)) / 2,
          top = box.top + parseFloat(p.top),
          list = document.getElementById('u2Decp').getBoundingClientRect().top;
        return {
          own:
            p.content !== 'none' && getComputedStyle(document.getElementById('u2Decp'), '::after').display === 'none',
          off: Math.abs(box.left + parseFloat(p.left) + parseFloat(p.marginLeft) + half - (b.left + b.width / 2)),
          touches: top < list && top + 2 * half > list,
        };
      });
      assert(at.own && at.off < 2 && at.touches, `${size}: the list points at its button: ${JSON.stringify(at)}`);
      await page.click('#u2Dec');
    }
    assert.deepStrictEqual(errors, []);
    console.log('browser-unfolds: the submodes named, the season told and the Decisions pointed at, at five sizes');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
