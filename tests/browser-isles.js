// @suite extended
// The Villages lens, by taps on a phone's screen (Kim, 23 Dec 2026; page/ui2isles, VB-2238): chosen in the lens corner's People group, it
// draws a disc a village, none over another far out and each at its green zoomed in, the shapes of its groups and the lines of one of
// seven views, each its own question; the player's gold pointer stands over its village; a tap on a disc opens the village and fades those it has no tie to; a second tap on the lens puts it all away.
// VB_SHOTS=folder keeps the pictures.
const { builtPage, dismissLife, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const shots = process.env.VB_SHOTS || '';
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__isle = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__isle'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: shots ? 2 : 1,
      }),
      errors = [];
    page.setDefaultTimeout(30000);
    page.on('pageerror', (e) => errors.push(e.message));
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    const run = (s) => page.evaluate((x) => window.__isle(x), s),
      until = (s) => page.waitForFunction((x) => window.__isle(x), s);
    let step = 0;
    const shot = async (name) => {
      if (!shots) return;
      await page.waitForTimeout(1200); // the picture is drawn once a second (lib/browser)
      await page.screenshot({ path: path.join(shots, `${++step}-${name}.png`) });
    };
    await page.goto('https://village.test/#pt7');
    await page.waitForSelector('#choose:not([hidden])');
    await page.locator('button', { hasText: 'Play as' }).first().click();
    await page.waitForFunction(() => !document.getElementById('u2').hidden);
    // a test's write: goods pass between the first two villages
    await run(`(() => {
      setSpeed(0);
      stopIntro();
      const T = VB['sim/traffic'],
        [a, b] = st.villages.map((v) => st.households.find((h) => !h.dissolved && st.farmsteads[h.farmstead].village === v.id)).filter(Boolean);
      T.passed(st, a, b, 'tar', 4);
      T.passed(st, b, a, 'grain', 30);
      const X = st.villages.map((v) => w.hx[v.center]), Y = st.villages.map((v) => w.hy[v.center]);
      cam.x = (Math.min(...X) + Math.max(...X)) / 2;
      cam.y = (Math.min(...Y) + Math.max(...Y)) / 2;
      cam.z = zt = zMin();
      redraw('all');
      return 0;
    })()`);
    await dismissLife(page);
    assert(await page.locator('#u2Isleviews').isHidden(), 'no views with the lens off');
    const lens = async () => {
      await page.locator('#u2LensBtn').tap();
      await page.locator('[data-u2grp="folk"]').tap();
    };
    await lens();
    await page.locator('#u2LensBtn').tap(); // the list folded: the map is free
    const villages = await run('isleMap.villages.length');
    assert(villages >= 2, `villages: ${villages}`);
    await until(`[...u2Anchor.keys()].filter((k) => /^isle\\d+$/.test(k)).length === ${villages}`);
    const discs = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.u2-isle > svg')].map((e) => {
          const q = e.getBoundingClientRect();
          return [q.left + q.width / 2, q.top + q.height / 2, q.width / 2];
        }),
      );
    const far = await discs();
    far.forEach(([x, y, r], i) =>
      far
        .slice(0, i)
        .forEach(([X, Y, R]) => assert(Math.hypot(x - X, y - Y) > r + R, `discs apart: ${JSON.stringify(far)}`)),
    );
    await shot('family');
    await page.waitForSelector('#u2KeyBtn'); // the key is back a frame after the list is folded
    const row = await page.locator('#u2Isleviews').boundingBox(),
      strip = await page.locator('#u2KeyBtn').boundingBox();
    assert(row.x >= 0 && row.x + row.width <= strip.x, `the row clear of the key: ${JSON.stringify([row, strip])}`);
    assert.strictEqual(
      await page.locator('.u2-isle em[title="Your village"] .u2-yours').count(),
      1,
      'the pointer over its village',
    );
    const views = await page.locator('[data-isle]').evaluateAll((all) => all.map((e) => e.dataset.isle));
    assert.strictEqual(views.length, 7, `the views: ${views}`);
    for (const v of views) {
      await page.locator(`[data-isle="${v}"]`).tap();
      await until(
        `isleLaid.includes('|${v}|') && u2.isleviews.querySelector('[data-isle="${v}"]').getAttribute('aria-pressed') === 'true'`,
      );
      await shot(v);
    }
    await page.locator('[data-isle="goods"]').tap();
    await until(`!!document.querySelector('.u2-islechip.goods [title="tar"]')`);
    await shot('goods');
    // a village opened
    const id = await run('isleMap.goods[0].a'),
      [x, y] = await run(
        `{ const q = u2Anchor.get('isle${id}').el.getBoundingClientRect(); [q.left + q.width / 2, q.top + q.height / 2] }`,
      );
    await page.touchscreen.tap(x, y);
    const panel = page.locator('.u2-anch.isle .u2-abody');
    await panel.waitFor();
    const said = await panel.innerText();
    assert(said.includes(await run(`st.villages[${id}].name`)), `the village's name: ${said}`);
    assert(said.includes(await run(`st.villages[isleMap.goods[0].b].name`)), `and the one it deals with: ${said}`);
    await until('ui.sell.fit === 0');
    await shot('village');
    // it stays open through the views, with each one's facts
    for (const v of views) {
      await page.locator(`[data-isle="${v}"]`).tap();
      await page.waitForFunction(
        (say) => document.querySelector('.u2-anch.isle .u2-islehead span')?.textContent === say,
        await run(`ISLE_VIEWS['${v}'].say`),
      );
    }
    await run('closePlace()');
    await panel.waitFor({ state: 'detached' });
    // zoomed in, every disc is at its green
    await run('cam.z = zt = 1; 0');
    await until('isleAt && isleAt.step === isleStep()');
    const off = await run(
      `Math.max(...[...isleAt.of].map(([v, p]) => Math.hypot(p.x - w.hx[st.villages[v].center], p.y - w.hy[st.villages[v].center])))`,
    );
    assert(off < 1, `zoomed in, the discs at their greens: ${off}`);
    await lens();
    await until(`![...u2Anchor.keys()].some((k) => k.startsWith('isle'))`);
    assert(await page.locator('#u2Isleviews').isHidden(), 'a second tap puts the lens away');
    assert(await run('L.labels.visible'), "the map's own names are back");
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log('browser-isles ok: discs apart, seven views, a village opened, at their greens zoomed in');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
