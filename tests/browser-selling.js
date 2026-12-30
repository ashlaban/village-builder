// @suite extended
// Selling what was ordered, by taps on a phone's screen (Kim, 22 Dec 2026; page/ui2sell, VB-2224): the status icon beside the portrait says
// what is ready; a tap opens the round on the farm; each buyer pays as chosen; the trip planned is a bar in the plan; while it is out the
// icon says so; home again, a card tells who took what and gave what, and leads to who owes. VB_SHOTS=folder keeps a picture of each step.
const { builtPage, setPace, routeAssets, dismissLife, dragTo, PAN } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const shots = process.env.VB_SHOTS || ''; // a folder: a picture of each step
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
const rawHTML = builtPage().replace(
  HOOK,
  HOOK +
    ' window.__sellTest = { get st() { return st; }, get Sim() { return Sim; }, get VB() { return VB; }, played: () => played(),' +
    ` pan: ${PAN},` +
    ' redraw: () => { u2Epoch++; redraw("all"); } };',
);
const html = browserHTML(rawHTML);
assert(html.includes('window.__sellTest'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: shots ? 2 : 1 }),
      errors = [];
    page.setDefaultTimeout(15000);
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
    // a test's write: three neighbours have ordered pots of the played household, which has four to spare; one can pay in grain
    const buyers = await page.evaluate(() => {
      const { st, Sim, VB, played, redraw } = window.__sellTest,
        P = VB['sim/pottery'],
        Stores = VB['sim/stores'],
        hh = st.households[st.pawns[played()].household],
        near = st.households.filter((h) => h !== hh && !h.dissolved && h.holder !== null).slice(0, 3);
      Sim.advance(st, 30); // past the founding's first morning, which gives every household its things
      P.potInUse(st, hh);
      const spare = P.potsHeld(st, hh);
      const all = 6 + P.COOKPOT.spare - 1; // four to sell beyond the pots it keeps (up to four, Kim 22 Dec 2026)
      for (let i = spare; i < all; i++)
        Stores.put(st, hh, 'cookpot', 1, { kind: 'plot', grade: i === all - 1 ? 3 : 1 });
      Stores.put(st, near[0], 'grain', 200, { kind: 'plot' }, { barley: 200 });
      // they lack what they ordered: one pot in use and no spare, the second of them none at all
      near.forEach((h, i) => {
        h.cookpots = [0, P.COOKPOT.spare - 1, 0, 0, 0]; // the spares beyond the order's (up to four pots)
        h.cookpot = i === 1 ? null : { grade: 1, end: st.t + 2 * Sim.YEAR };
      });
      st.asks = { open: {}, tally: {} };
      const sought = Math.floor(st.t / (Sim.YEAR / 4));
      st.asks.open.cookpot = near.map((h, i) => ({
        household: h.id,
        n: i === 1 ? 2 : 1,
        made: st.t,
        basis: 'swap',
        maker: hh.id,
        sought,
      }));
      st.asks.tally.cookpot = { asked: 3, met: 0, lapsed: 0 };
      redraw();
      return near.map((h) => h.id);
    });
    let k = 0;
    const shot = async (name) => {
      if (!shots) return;
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(shots, `${++k}-${name}.png`) });
    };
    // a tap on what the player sees there: whatever lies over it takes the tap, as a finger's would
    const tap = async (sel) => {
      await page.waitForTimeout(500); // a panel just opened takes no tap (page/ui2hud)
      await page.locator(sel).first().click();
      await page.waitForTimeout(150);
    };
    const jobMark = () => page.evaluate(() => document.getElementById('u2Job').getAttribute('aria-label'));
    await page.locator('#u2PlanBtn').click(); // a new game starts with the plan put away
    await page.waitForFunction(() => !document.getElementById('u2Job').hidden);
    assert.match(await jobMark(), /4 of 4 ready/, 'the status icon: ready to sell');
    await shot('status');
    // the icon opens the round, on the farm
    await tap('#u2Job');
    await shot('round');
    // the whole panel has room, the plan strip standing aside if it must (Kim, 25 Dec 2026), and the strip back once it is closed
    await dragTo(page, '.u2-anch:has(.u2-sellb)', (x, y) => page.evaluate((d) => window.__sellTest.pan(...d), [x, y]));
    await page.waitForFunction(() => {
      const el = [...document.querySelectorAll('.u2-anch')].find((x) => x.querySelector('.u2-sellb'));
      if (!el) return false;
      const b = el.getBoundingClientRect();
      return b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight;
    });
    assert.strictEqual(await page.locator('.u2-sellbs:not(.who) .u2-sellb').count(), 3, 'its three buyers');
    await tap(`.u2-sellb[data-h="${buyers[1]}"]`);
    // it owns no field yet: no debt can be taken of it (sim/credit trusts)
    assert(await page.locator('[data-hud="sellpay"][data-k="debt"]').isDisabled(), 'no debt from the landless');
    await tap('[data-hud="sellpay"][data-k="gift"]');
    await tap(`.u2-sellb[data-h="${buyers[2]}"]`);
    await tap('[data-hud="sellpay"][data-k="gift"]');
    await shot('payment');
    await tap('[data-hud="sellgo"]');
    const plan = await page.evaluate(() => {
      const { st, Sim, played } = window.__sellTest;
      return Sim.salePlanOf(st, st.pawns[played()].household);
    });
    assert(plan && plan.stops.length === 3, `the trip is planned (${JSON.stringify(plan)})`);
    assert.deepStrictEqual(
      buyers.map((h) => plan.stops.find((s) => s.household === h).pay),
      ['grain', 'gift', 'gift'],
      'each pays as chosen',
    );
    await shot('planned');
    await tap('#u2Job'); // the panel away again, and the strip back if it stood aside
    assert.strictEqual(
      await page.locator('.u2-lbar.mine[title*="Selling trip"]').count(),
      1,
      'a task in the plan strip',
    );
    // out on the round, and home: the card tells what came in
    const run = (cond) =>
      page.evaluate((cond) => {
        const { st, Sim, played, redraw } = window.__sellTest,
          hid = st.pawns[played()].household;
        for (let i = 0; i < 24 * 14; i++) {
          if (cond === 'out' ? Sim.saleOutOf(st, hid) : st.households[hid].sold) break;
          Sim.advance(st, 1);
        }
        const sold = st.households[hid].sold || null;
        if (sold && !sold.done.some((d) => d.debt)) sold.done[1].debt = 8; // a test's write: the card as one who owes is told
        redraw();
        return sold;
      }, cond);
    await run('out');
    await page.waitForFunction(() => /out selling/.test(document.getElementById('u2Job').getAttribute('aria-label')));
    assert.strictEqual(await page.locator('.u2-lbar.sale').count(), 1, 'its bar in the plan strip');
    await shot('out');
    const sold = await run('home');
    assert(sold && sold.done.length === 3, `sold to all three (${JSON.stringify(sold)})`);
    await page.waitForSelector('.u2-liferow[data-life="sale"]');
    await shot('home');
    assert.strictEqual(await page.locator('.u2-sellhome li').count(), 3, 'the card names the three');
    await page.locator('[data-life-debts]').click();
    await page.waitForSelector('.u2-ftab[data-k="debts"][aria-selected="true"]');
    await shot('debts');
    assert.deepStrictEqual(errors, [], `no page errors: ${errors.slice(0, 3)}`);
    console.log('browser-selling ok: from the status icon to the round, its bar, home and who owes, by taps');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
