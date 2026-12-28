// @suite extended
// Neighbours hired by the day (sim/daywork) in the interface: the People tab of the played head's farm shows the rations to spare for it,
// their reckoning after a tap, and the switch; another farm's shows none of it.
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
const html = browserHTML(builtPage().replace(HOOK, 'window.__keep = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__keep'), 'page hook exists');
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
      run = (s) => page.evaluate((x) => window.__keep(x), s),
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
    // two years' food and more at the played farm
    await run(`setSpeed(0); {
      const hh = st.households[st.pawns[played()].household], f = st.farmsteads[hh.farmstead];
      VB['sim/stores'].put(st, hh, VB['sim/stores'].grainGood('barley'), 3000, 'harvest');
      ui.at = f.house; cam.z = zt = U2_PANEL_Z; centreOn(f.house); redraw('all'); }`);
    await page.waitForTimeout(500);
    await dismissLife(page);
    const tab = page.locator('[data-k="people"]').first(),
      sw = page.locator('[data-hud="hirehands"][data-daily]');
    // the farm's tab: a set of ironware in use at home and its years left (sim/homeset)
    await run(
      `{ const hh = playedHouse().hh; VB['sim/stores'].put(st, hh, 'ironware', 1, 'start'); VB['sim/homeset'].putToUse(st, hh); redraw('all'); }`,
    );
    await page.locator('[data-k="farm"]').first().click();
    const set = page.locator('[data-k="ironset"]');
    await set.waitFor();
    assert.match(await set.innerText(), /10 y/, 'the years the set lasts');
    await set.click();
    await page.getByText('Illnesses').waitFor();
    await shot('0-ironware');
    await tab.click();
    await sw.waitFor();
    await shot('1-people');
    assert.strictEqual(await sw.getAttribute('aria-pressed'), 'false', 'nobody is hired unasked');
    const spare = page.locator('[data-k="daywork"]');
    assert(parseInt(await spare.innerText(), 10) > 500, 'the rations to spare');
    await spare.click();
    await page.getByText("2 years' food").waitFor();
    await shot('2-reckoning');
    await spare.click(); // it folds away again
    await sw.click();
    await page.waitForFunction(() =>
      window.__keep(
        'st.households[st.pawns[played()].household].daywork === true && !!document.querySelector(\'[data-daily][aria-pressed="true"]\')',
      ),
    );
    await shot('3-on');
    await sw.click();
    await page.waitForFunction(() =>
      window.__keep('st.households[st.pawns[played()].household].daywork === undefined'),
    );
    // another farm's people: no switch
    await run(`{ const me = st.households[st.pawns[played()].household].farmstead, f = st.farmsteads[me],
      g = st.farmsteads.find((x) => x !== f && x.village === f.village && x.household !== null);
      ui.at = g.house; centreOn(g.house); redraw('all'); }`);
    await page.waitForTimeout(500);
    await page.getByText('living here').waitFor();
    assert.strictEqual(await sw.count(), 0, "a neighbour's hiring is its head's");
    assert.deepStrictEqual(errors, []);
    console.log('browser-daywork: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
