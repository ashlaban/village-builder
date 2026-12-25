// @suite extended
// VB-092, the new interface (page/ui2anchor; Kim, 29 Nov): the played household's stores, opened by the Social mode's Household, as a
// thin list over the farmstead: a row for each good its head reckons (food, firewood, hay; Sim.supplyOutlook), each with a chip of the
// seasons the store lasts, whose tap unfolds the reckoning under it and whose second tap folds it. The village's table of the old
// interface has no place in the new one yet (its Village submode is not built).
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
    ' window.__storesTest = { get st() { return st; }, get Sim() { return Sim; }, played: () => played(), alerts: () => (alertsStale(), alertsPlayed()) };',
);
const html = browserHTML(rawHTML);
assert(html.includes('window.__storesTest'), 'page hook exists');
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
    await page.click('#choosePlay'); // the suggested pawn: a holder of the first village
    await setPace(page, 0);
    // the goods its head reckons: those the outlook gives a reading
    const want = await page.evaluate(() => {
      const { st, Sim } = window.__storesTest,
        O = Sim.supplyOutlook(st, st.pawns[window.__storesTest.played()].household);
      return ['food', 'fuel', 'hay'].filter((k) => O[k] && O[k].state !== 'none').length;
    });
    assert(want >= 2, `the household reckons food and firewood at least: ${want}`);
    // Social, then Household
    await page.click('#u2Mode');
    await page.click('#u2Modes [data-mode="social"]');
    await page.click('#u2Modes [data-sub="household"]');
    await page.waitForSelector('.u2-astore li');
    const rows = await page.locator('.u2-astore li:has(.u2-aday)').count();
    assert.strictEqual(rows, want, 'a row for each good the head reckons');
    const chip = page.locator('.u2-astore .u2-aday').first();
    assert.strictEqual(await chip.getAttribute('aria-pressed'), 'false');
    assert(
      /^Lasts .+ on the store alone/.test(await chip.getAttribute('aria-label')),
      'the chip says how long it lasts',
    );
    await chip.click();
    await page.waitForFunction(
      () => document.querySelector('.u2-astore .u2-aday').getAttribute('aria-pressed') === 'true',
    );
    await page.locator('.u2-astore .u2-aday').first().click();
    await page.waitForFunction(
      () => document.querySelector('.u2-astore .u2-aday').getAttribute('aria-pressed') === 'false',
    );
    // the food's amount unfolds its kinds, the counted ones (salt meat) under their own name, not as fresh food
    await page.evaluate(() => {
      const { st } = window.__storesTest;
      st.households[st.pawns[window.__storesTest.played()].household].goods['salt meat'] = 50;
    });
    const amount = page.locator('.u2-astore [data-k="food-amount"]');
    await amount.click();
    await page.waitForSelector('.u2-astore [data-k="food-amount"][aria-pressed="true"]');
    const kinds = await page.locator('.u2-astore li:has([data-k="food-amount"])').innerHTML();
    assert(/Salt meat/.test(kinds), `the salt meat has its row: ${kinds}`);
    await amount.click();
    // the five tools, each a row of its own with its condition in hundredths (VB-2243); a worn one red
    const tools = await page.evaluate(() => {
      const { st, Sim } = window.__storesTest,
        hh = st.households[st.pawns[window.__storesTest.played()].household],
        view = Sim.toolsView(st, hh.id);
      return {
        want: view.map((x) => [x.tool, `${Math.round(x.condition * 100)}%`, x.worn]),
        got: [...document.querySelectorAll('.u2-astore li[data-tool]')].map((li) => [
          li.dataset.tool,
          li.querySelector('.u2-atool').textContent,
          li.querySelector('.u2-atool').classList.contains('worn'),
        ]),
        icons: new Set(
          [...document.querySelectorAll('.u2-astore li[data-tool] .u2-aico')].map((x) =>
            x.innerHTML.replace(/id="[^"]*"/g, ''),
          ),
        ).size,
      };
    });
    assert.strictEqual(tools.want.length, 5, 'five tools');
    assert.deepStrictEqual(tools.got, tools.want, 'a row for each tool with its condition');
    assert.strictEqual(tools.icons, 5, 'each tool its own icon');
    // the stores' alert (the playtest of 11 Dec: the year-2 hay ran out with nothing in the alert column): with the hay store emptied
    // while the herd is in its stall, the column holds the hay's problem; with hay back, none
    const hay = await page.evaluate(() => {
      const { st, Sim } = window.__storesTest,
        hh = st.households[st.pawns[window.__storesTest.played()].household],
        O = Sim.supplyOutlook(st, hh.id);
      if (!O.hay || O.hay.state === 'none' || !(O.hay.parts.need[0] > 0)) return null;
      const keep = hh.goods.hay;
      hh.goods.hay = 0;
      const a = window.__storesTest.alerts().find((x) => x.k === 'store-hay');
      hh.goods.hay = keep;
      const b = window.__storesTest.alerts().find((x) => x.k === 'store-hay' && x.level === 2);
      return { level: a ? a.level : -1, line: a ? a.line : '', after: !!b };
    });
    if (hay) {
      assert.strictEqual(hay.level, 2, `an empty hay store in the stall season is a problem: ${JSON.stringify(hay)}`);
      assert(/^Hay: none left/.test(hay.line), hay.line);
      assert(!hay.after, 'with the hay back, no empty-store problem');
    } else console.log('browser-stores: no hay needed now, the stores alert not checked');
    // an alert the game raises by recording an event of a kind declared with `alert` (sim/eventkinds): a crop lost to the frost at the
    // played farm is a problem, in the event's own words, newest of its kind only; an event at another farm raises none
    const raisedAlert = await page.evaluate(() => {
      const { st } = window.__storesTest,
        hh = st.households[st.pawns[window.__storesTest.played()].household],
        other = st.farmsteads.find((x) => x.id !== hh.farmstead),
        n = st.record.length;
      st.record.push({
        t: st.t,
        kind: 'frost',
        farm: hh.farmstead,
        household: hh.id,
        text: 'Frost took the barley, still growing.',
      });
      if (other) st.record.push({ t: st.t + 1, kind: 'frost', farm: other.id, text: 'Frost took the rye elsewhere.' });
      const got = window.__storesTest.alerts().filter((x) => x.k.startsWith('ev-frost-'));
      st.record.length = n;
      return got.map((x) => ({ level: x.level, line: x.line, event: !!x.event }));
    });
    assert.deepStrictEqual(
      raisedAlert,
      [{ level: 2, line: 'Frost took the barley, still growing', event: true }],
      `a recorded frost at the played farm raises its problem alert: ${JSON.stringify(raisedAlert)}`,
    );
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log(`browser-stores: the played household's stores, ${rows} goods; a chip unfolds and folds its reckoning`);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
