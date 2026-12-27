// @suite extended
// A village's standing on its green's panel (Kim, 27 Dec 2026; sim/villagename): the crown chip, and behind a tap its place among the villages, its renown
// and what the standing comes from.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..'),
  shots = process.env.VB_SHOTS; // a folder for pictures of the steps, when named
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__vn = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__vn'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: shots ? 2 : 1,
      }),
      errors = [],
      run = (s) => page.evaluate((x) => window.__vn(x), s),
      shot = (name) => (shots ? page.screenshot({ path: path.join(shots, `${name}.png`) }) : null);
    page.setDefaultTimeout(+(process.env.VB_WAIT || 90000));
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
    // a village three years on in name: its gathering hosted, food sent out, somebody known; one farm hungry
    await run(`setSpeed(0); {
      const v = st.villages[st.farmsteads[st.households[st.pawns[played()].household].farmstead].village],
        other = st.villages.filter((u) => u !== v).slice(0, 3);
      for (const u of [v, ...other]) u.gathering = { ...u.gathering, host: v.id, year: 1, ale: u === v ? 6 : 0 };
      v.aid = [250, st.t];
      const f = v.farmsteads.map((k) => st.farmsteads[k]).filter((x) => x.household !== null),
        head = (x) => st.pawns[st.households[x.household].holder];
      head(f[0]).renown = 0.6;
      if (f[1]) head(f[1]).hungerLog = Array(12).fill(0.5);
      for (let k = 0; k < 12; k++) VB['sim/villagename'].reckonVillages(st);
      window.__open = () => { ui.panel = { kind: 'green', tile: v.center, over: null, id: v.id }; cam.z = zt = U2_PANEL_Z; centreOn(v.center); redraw('all'); };
      window.__open(); }`);
    await page.waitForTimeout(500);
    await dismissLife(page);
    await page.evaluate(() => window.__open());
    const chip = page.locator('[data-k="standing"]').first(),
      want = await run(
        `Sim.villageNameOf(st, st.farmsteads[st.households[st.pawns[played()].household].farmstead].village)`,
      );
    assert.strictEqual(
      (await chip.innerText()).trim(),
      String(Math.round(100 * want.total)),
      'the crown and its points',
    );
    await chip.click();
    const rows = page.locator('.u2-stand li');
    await rows.first().waitFor();
    await page.waitForTimeout(700);
    await shot('village-standing');
    assert.strictEqual(await rows.count(), want.from.filter((x) => Math.round(100 * x.v)).length, 'a row a source');
    const words = await page.locator('.u2-srank').first().innerText();
    assert(words.replace(/\s+/g, '').includes(`${want.place[0]}/${want.place[1]}`), `its place: ${words}`);
    const box = await page.locator('.u2-stand').first().boundingBox();
    assert(box.x >= 0 && box.x + box.width <= 390, 'on the screen');
    assert.deepStrictEqual(errors, []);
    console.log('browser-villagename ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
