// @suite extended
// Mending the farm's outbuildings, planning by hand (Kim, 28 Dec 2026; page/ui2conds): a barn worn below its mending raises a warning
// whose fix is Mend barn on the house's ring; its tap puts the work into the plan, and the warning is gone. One at the end of its
// structure is told.
const { builtPage, setPace, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
const rawHTML = builtPage().replace(
  HOOK,
  HOOK +
    ' window.__upkeepTest = { get st() { return st; }, get Sim() { return Sim; }, get VB() { return VB; }, played: () => played(),' +
    ' alerts: () => (alertsStale(), alertsPlayed()), acts: (i) => { const p = st.pawns[played()], hh = st.households[p.household],' +
    ' f = st.farmsteads[hh.farmstead]; return placeView(i, played(), hh, f).acts.map((a) => [a.data.hud, a.data.target, a.say]); },' +
    ' click: (k, target) => UI_CLICKS[k]({ target }) };',
);
const html = browserHTML(rawHTML);
assert(html.includes('window.__upkeepTest'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }),
      errors = [];
    page.setDefaultTimeout(60000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    await page.goto('https://village.test/');
    await page.waitForFunction(() => !document.getElementById('landing').hidden);
    await page.click('#landNew');
    await page.click('[data-sc="founders"]');
    await page.selectOption('#genSize', 't');
    await page.selectOption('#genIsles', ''); // the seed's land as this test knows it
    await page.fill('#genSeed', '7');
    await page.locator('#genForm').evaluate((form) => form.dispatchEvent(new Event('submit', { cancelable: true })));
    await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, {
      timeout: 120000,
    });
    await page.click('#choosePlay');
    await setPace(page, 0);
    // a test's write: the played farm has a whole barn and byre by its house
    const house = await page.evaluate(() => {
      const { st, VB, played } = window.__upkeepTest,
        R = VB['sim/facilityrecords'],
        f = st.farmsteads[st.households[st.pawns[played()].household].farmstead];
      for (const k of ['barn', 'byre'])
        Object.assign(R.ofFarm(st, f, k) || R.standsWhole(st, k, f.house, f), {
          condition: 1,
          condAt: st.t,
          structure: 1,
        });
      return f.house;
    });
    const wear = (kind, to) =>
      page.evaluate(
        ([k, o]) => {
          const { st, Sim, VB, played } = window.__upkeepTest,
            f = st.farmsteads[st.households[st.pawns[played()].household].farmstead];
          Object.assign(VB['sim/facilityrecords'].ofFarm(st, f, k), o, { condAt: st.t });
          Sim.advance(st, 8 * Sim.DAY);
        },
        [kind, to],
      );
    const read = () =>
      page.evaluate((h) => {
        const T = window.__upkeepTest,
          of = (k) => {
            const a = T.alerts().find((x) => x.k === k);
            return a ? { level: a.level, line: a.line, fix: a.fix } : null;
          };
        return { worn: of('worn'), aged: of('aged'), acts: T.acts(h).filter((a) => /^Mend the/.test(a[2])) };
      }, house);
    let r = await read();
    assert(!r.worn && !r.aged && !r.acts.length, `whole: nothing said (${JSON.stringify(r)})`);
    await wear('barn', { condition: 0.45 });
    r = await read();
    assert(r.worn && r.worn.level === 1 && /^The barn is worn/.test(r.worn.line), `worn: ${JSON.stringify(r)}`);
    assert(
      r.acts.length === 1 && r.worn.fix[0].tile === house && r.acts[0][1] === r.worn.fix[0].target,
      `its fix is the act on the house's ring (${JSON.stringify(r)})`,
    );
    await page.evaluate((k) => window.__upkeepTest.click('planadd', k), r.acts[0][1]);
    r = await read();
    assert(!r.worn && !r.acts.length, `in the plan: no warning (${JSON.stringify(r)})`);
    await wear('byre', { structure: 0.03 });
    r = await read();
    assert(r.aged && r.aged.level === 0 && /byre is worn out by age/.test(r.aged.line), `old: ${JSON.stringify(r)}`);
    assert.deepStrictEqual(errors, [], `no page errors: ${errors.slice(0, 3)}`);
    console.log('browser-upkeep ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
