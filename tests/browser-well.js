// @suite extended
// Gradual well wear in the new interface (Kim, 14 Dec 2026; page/ui2well): the well the played household draws at, half silted, raises
// the general alert as a warning whose fix is Maintain on the well's ring (the upkeep act of every building); its tap orders the
// upkeep, a project of the household; a well silted up raises it as a problem, its act Rebuild.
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
    ' window.__wellTest = { get st() { return st; }, get Sim() { return Sim; }, get VB() { return VB; }, played: () => played(),' +
    ' alerts: () => (alertsStale(), alertsPlayed()), acts: (i) => { const p = st.pawns[played()], hh = st.households[p.household],' +
    ' f = st.farmsteads[hh.farmstead]; return placeView(i, played(), hh, f).acts.map((a) => a.data.hud); },' +
    ' click: (k) => UI_CLICKS[k]({}), open(i) { ui.at = sel = i; ui.cinfo = ui.ring = null; redraw("marks"); } };',
);
const html = browserHTML(rawHTML);
assert(html.includes('window.__wellTest'), 'page hook exists');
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
    // a test's write: the played farm has a well of its own, by its house, whole
    const house = await page.evaluate(() => {
      const { st, VB, played } = window.__wellTest,
        hh = st.households[st.pawns[played()].household],
        f = st.farmsteads[hh.farmstead];
      VB['sim/water'].wellDug(st, f.house, null, f);
      VB['sim/facilityrecords'].standsWhole(st, 'well', f.house, f);
      return f.house;
    });
    const read = () =>
      page.evaluate((h) => {
        const T = window.__wellTest,
          a = T.alerts().find((x) => x.k === 'well');
        return { alert: a ? { level: a.level, n: a.n, line: a.line, fix: a.fix || null } : null, acts: T.acts(h) };
      }, house);
    let r = await read();
    assert(!r.alert, `a whole well: no alert (${JSON.stringify(r.alert)})`);
    // half silted: a warning, its fix Maintain on the house's ring
    await page.evaluate(() => {
      const { st, VB, played } = window.__wellTest,
        f = st.farmsteads[st.households[st.pawns[played()].household].farmstead];
      Object.assign(VB['sim/facilityrecords'].ofFarm(st, f, 'well'), { condition: 0.45, condAt: st.t });
    });
    r = await read();
    assert(
      r.alert && r.alert.level === 1 && r.alert.n === '55%' && /half silted/.test(r.alert.line),
      `half silted: a warning (${JSON.stringify(r.alert)})`,
    );
    assert(r.alert.fix && r.alert.fix.tile === house && r.alert.fix.hud === 'wellkeep', 'its fix is the well act');
    assert(r.acts.includes('wellkeep'), `Maintain on the house's ring (${r.acts})`);
    if (process.env.WELL_SHOT) {
      await page.evaluate((h) => window.__wellTest.open(h), house);
      await page.waitForTimeout(800);
      await page.screenshot({ path: process.env.WELL_SHOT });
    }
    const ordered = await page.evaluate(() => {
      const T = window.__wellTest;
      T.click('wellkeep');
      const hh = T.st.households[T.st.pawns[T.played()].household];
      return VB_projects(T, hh.id);
      function VB_projects(T, id) {
        return T.VB['sim/projects'].projectsOf(T.st, 'household', id).map((p) => p.what);
      }
    });
    assert(ordered.includes('upkeep'), `the tap orders the upkeep (${ordered})`);
    // silted up: a problem, its act Rebuild
    await page.evaluate(() => {
      const { st, VB, played } = window.__wellTest,
        hh = st.households[st.pawns[played()].household],
        f = st.farmsteads[hh.farmstead],
        fac = VB['sim/facilityrecords'].ofFarm(st, f, 'well');
      for (const p of VB['sim/projects'].projectsOf(st, 'household', hh.id).slice())
        if (p.what === 'upkeep')
          VB['sim/commands'].issue(st, {
            actor: hh.holder,
            verb: 'dropProject',
            target: hh.id,
            args: { plan: p.id },
            source: 'player',
          });
      VB['sim/facilityrecords'].fallIn(st, fac);
      VB['sim/water'].wellDug(st, f.house, null, f, false);
    });
    r = await read();
    assert(
      r.alert && r.alert.level === 2 && /silted up/.test(r.alert.line),
      `silted up: a problem (${JSON.stringify(r.alert)})`,
    );
    assert.deepStrictEqual(errors, [], `no page errors: ${errors.slice(0, 3)}`);
    console.log(
      'browser-well ok: half silted a warning with Maintain as its fix, ordered by a tap; silted up a problem',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
