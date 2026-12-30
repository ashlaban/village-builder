// @suite extended
// A farmhand or a maid picked from a list and bargained with (page/ui2comers), in real Chromium on a phone's screen: the button on the
// People list, the list, the table, their own terms and the yes. `node tests/browser-comers.js OUTDIR` leaves screenshots there.
const { builtPage, routeAssets } = require('./lib/page');
const { chromium } = require('playwright'),
  assert = require('node:assert'),
  fs = require('fs'),
  path = require('path');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '..', 'node_modules/pixi.js/dist/pixi.min.js')),
  out = process.argv[2] || null;
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined }),
    page = await browser.newPage({
      viewport: { width: 390, height: 664 },
      deviceScaleFactor: out ? 2 : 1,
      hasTouch: true,
      reducedMotion: 'reduce',
    }),
    errors = [];
  page.setDefaultTimeout(30000);
  page.on('pageerror', (e) => errors.push(e.stack || e.message));
  await page.route(/^https?:\/\//, (r) =>
    /pixi(\.min)?\.js/.test(r.request().url())
      ? r.fulfill({ contentType: 'application/javascript', body: pixi })
      : r.fulfill({ contentType: 'text/css', body: '' }),
  );
  await routeAssets(page);
  const html = builtPage();
  assert(html.includes(HOOK), 'the hook');
  await page.route('https://village.test/', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: browserHTML(
        html.replace(
          HOOK,
          `${HOOK} window.__plan = { get st() { return st; }, Sim: () => Sim, steps: () => VB['sim/steps'].taskPlan(st, st.player.pawn).steps, draw: () => { ui.aheadHTML = null; redraw('sheet', 'marks', 'plan'); }, stale: () => { alertsStale(); redraw('year'); }, openFarm: (t) => { ui.at = t; cam.z = zt = U2_PANEL_Z; centreOn(t); redraw('all'); } };`,
        ),
      ),
    }),
  );
  await page.goto('https://village.test/');
  await page.waitForFunction(() => !document.getElementById('landing').hidden);
  await page.click('#landNew');
  await page.click('[data-sc="founders"]');
  await page.fill('#genSeed', '890163');
  await page.click('#genGo');
  await page.waitForSelector('#choose:not([hidden])');
  await page.click('#choosePlay');
  await page.waitForSelector('#u2PlanBtn[aria-pressed]');
  await page.waitForTimeout(2000); // the camera's flight
  const shot = (name) => out && page.screenshot({ path: path.join(out, name) });
  await page.evaluate(() => {
    const { st } = window.__plan,
      hh = st.households[st.pawns[st.player.pawn].household];
    VB['sim/stores'].put(st, hh, VB['sim/stores'].grainGood('barley'), 2000, 'harvest');
    window.__plan.openFarm(st.farmsteads[hh.farmstead].house);
  });
  await page.waitForTimeout(800);
  await page.locator('[data-k="people"]').first().click();
  const button = page.locator('[data-hud="comers"]').first();
  await button.waitFor();
  await button.scrollIntoViewIfNeeded();
  await shot('1-people.png');
  await button.click();
  await page.waitForSelector('.u2-comers');
  await shot('2-list.png');
  const row = page.locator('.u2-comer:not([disabled])').first();
  await row.waitFor();
  await row.click();
  await page.waitForSelector('.u2-table');
  await shot('3-table.png');
  // too little: they name their own terms
  const slide = (n) =>
    page.evaluate((v) => {
      const el = document.querySelector('.u2-tslide input');
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, n);
  await slide(3);
  assert(await page.locator('.u2-tans.no').count(), 'three grain a year is too little');
  await shot('4-low.png');
  await page.locator('[data-table="send"]').click();
  await page.waitForFunction(() => window.__plan.st.offers.some((o) => o.basis === 'place'));
  await page.evaluate(() => {
    const { st } = window.__plan,
      o = st.offers.find((x) => x.basis === 'place');
    VB['sim/offers'].conclude(st, o);
    window.__plan.stale();
  });
  await page.waitForSelector('#u2Acol .u2-oface');
  await page.waitForTimeout(500);
  await shot('5-counter.png');
  await page.locator('#u2Acol .u2-yalert:has(.u2-oface)').first().click();
  await page.waitForSelector('.u2-table [data-table="yes"]');
  await shot('6-answer.png');
  await page.locator('[data-table="yes"]').click();
  const came = await page.evaluate(() => {
    const { st } = window.__plan,
      hh = st.households[st.pawns[st.player.pawn].household];
    return hh.members.map((id) => st.pawns[id]).filter((p) => p.servant && p.wage).length;
  });
  assert.strictEqual(came, 1, 'the one agreed with lives here now');
  assert.deepStrictEqual(errors, []);
  await browser.close();
  console.log('browser-comers: ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
