// @suite extended
// The notice board (sim/notices) in the interface: the green's panel of the played settler's village lists the paid work it could take today;
// a tap takes a job, the board then shows where it works and lets it leave. Its other tabs list the goods for sale, one of which it buys, and
// those wanted.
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
    // ten in the morning; a neighbour of the village is made rich, with grinding to do beyond its own hands
    await run(`setSpeed(0); {
      const mine = st.households[st.pawns[played()].household], v = st.farmsteads[mine.farmstead].village;
      while (st.t % 24 < 10 || st.t % 24 > 11) Sim.advance(st, 1);
      const f = st.farmsteads.find((x) => x.village === v && x.household !== null && x.household !== mine.id && st.households[x.household].holder !== null),
        hh = st.households[f.household];
      window.__hirer = f.name;
      VB['sim/stores'].put(st, hh, VB['sim/stores'].grainGood('barley'), 6000, 'harvest');
      VB['sim/stores'].put(st, mine, 'tar', 40, 'away'); // the farms round about lack it
      VB['sim/board'].countAll(st);
      for (let i = 0; i < 3; i++) VB['sim/jobs'].post(st, 'grind:test' + i, 'grind', { type: 'household', id: hh.id }, f.house, { hours: 5, farm: f });
      const i = st.villages[v].center;
      ui.panel = { kind: 'green', tile: i, over: null, id: v }; cam.z = zt = U2_PANEL_Z; centreOn(i); redraw('all'); }`);
    await page.waitForTimeout(500);
    await dismissLife(page);
    await run(`{ const v = st.farmsteads[st.households[st.pawns[played()].household].farmstead].village, i = st.villages[v].center;
      ui.panel = { kind: 'green', tile: i, over: null, id: v }; centreOn(i); redraw('all'); }`);
    const chip = page.locator('[data-k="notices"]').first(),
      hirer = await page.evaluate(() => window.__hirer),
      take = page.locator('.u2-notices li', { hasText: hirer }).locator('[data-hud="takehire"]').first();
    await shot('1-green');
    await chip.click();
    await take.waitFor();
    // once the panel has unfolded and the map slid to it
    let box = await take.boundingBox();
    for (let was = null; !was || was.x !== box.x || was.y !== box.y || was.height !== box.height;) {
      was = box;
      await page.waitForTimeout(700);
      box = await take.boundingBox();
    }
    await shot('2-board');
    assert(box.x >= 0 && box.x + box.width <= 390 && box.height >= 30, 'Take is on the screen, and a finger wide');
    // the goods: a tab for those for sale, where one is bought, and one for those wanted
    const tab = (k) => page.locator(`[data-hud="boardtab"][data-k="${k}"]`),
      ordered = "VB['sim/woodsale'].purchaseOf(st, st.households[st.pawns[played()].household])";
    await tab('buy').click();
    await shot('5-for-sale');
    await page.locator('[data-hud="buygood"]').first().click();
    await page.waitForFunction((x) => window.__keep(`!!${x}`), ordered);
    await page.locator('.u2-notices small', { hasText: /ordered of/i }).waitFor();
    await shot('5b-ordered');
    await tab('sell').click();
    await page.locator('[data-hud="sellwanted"]').first().waitFor();
    await shot('6-wanted');
    await tab('work').click();
    await take.waitFor();
    await take.click();
    await page.locator('[data-hud="leavehire"]').waitFor();
    assert(await run('Sim.hireOf(st, played()) !== null'), 'hired');
    await run("Sim.advance(st, 2); redraw('all')");
    assert(
      await run('st.agents[played()].job && st.agents[played()].job.owner.id === Sim.hireOf(st, played()).household'),
      'and at the work',
    );
    await page.waitForTimeout(300);
    await shot('3-hired');
    await page.locator('[data-hud="leavehire"]').click();
    await page.waitForFunction(() => window.__keep('Sim.hireOf(st, played()) === null'));
    // one job a day: there is nothing more to take, and the chip says why
    await run("Sim.advance(st, 1); redraw('all')");
    if (!(await page.getByText(/has worked for another farm/i).count())) await chip.click();
    await page.getByText(/has worked for another farm/i).waitFor();
    await shot('4-done');
    assert.deepStrictEqual(errors, []);
    console.log('browser-notices: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
