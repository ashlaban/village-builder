// @suite extended
// Clay and stone for when there is time (Kim, 28 Dec 2026; sim/ahead spareWork, page/ui2ahead): chips on a row of their own in the plan
// strip, on no day; a tap says so, and dragged onto a member's lane one is given to that member.
const { builtPage, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__spare = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__spare'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
      errors = [],
      at = (s) => page.evaluate((x) => window.__spare(x), s);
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
    // the played head plans by itself until its plan holds some clay or stone that no lack makes pressing
    const found = await at(`{
      setSpeed(0); stopIntro(); Sim.setAuto(st, played(), true);
      const spare = () => Sim.agenda(st, played()).plan.some((e) => e.spare);
      for (let k = 0; k < 60 && !spare(); k++) Sim.advance(st, 4);
      ui.laneSpan = 'day'; redraw('all'); spare() }`);
    assert(found, 'setup: a plan with clay or stone for when there is time');
    await page.locator('#u2PlanBtn').tap(); // a new game starts with the plan put away
    const row = page.locator('.u2-ahead .u2-lane.spare'),
      chip = row.locator('.u2-lbar.spare').first();
    await chip.waitFor();
    const n = await row.locator('.u2-lbar').count(),
      i = await chip.getAttribute('data-i');
    assert.strictEqual(await page.locator(`.u2-ahead .u2-lbar[data-i="${i}"]`).count(), 1, 'on no other lane');
    await chip.click();
    await page.locator('#u2Lpop', { hasText: 'When there is time' }).waitFor({ timeout: 10000 }); // drawn with the next frame
    await chip.click();
    const drag = async (y) => {
      const c = await chip.boundingBox();
      await page.mouse.move(c.x + 8, c.y + 8);
      await page.mouse.down();
      await page.mouse.move(c.x + 60, y ?? c.y + 8, { steps: 4 });
      await page.mouse.up();
    };
    // let go on its own row it stays; on a member's lane it is that member's to do
    await drag(null);
    assert.strictEqual(await row.locator('.u2-lbar').count(), n, 'still for when there is time');
    const lane = await page.locator('.u2-ahead .u2-lane[data-m]').first().boundingBox();
    await drag(lane.y + 12);
    await page.waitForFunction(
      (k) => document.querySelectorAll('.u2-ahead .u2-lane.spare .u2-lbar').length === k,
      n - 1,
    );
    assert.deepStrictEqual(errors, []);
    console.log('browser-spare ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
