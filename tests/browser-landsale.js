// @suite extended
// Land sold in the page (Kim, 27 Dec 2026): the Obligations tab lists the played household's own fields, each with the rent it would owe; a tap
// unfolds the buyer and the price, Sell asks once more and then sells; a neighbour's field for sale stands as a proposal, and Yes buys it.
// SHOTS=DIR writes phone screenshots.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '..', 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(
  builtPage().replace(
    HOOK,
    'window.__landTest = { get st() { return st; }, get Sim() { return Sim; }, get speed() { return speed; }, ' +
      'setSpeed: (v) => setSpeed(v), played: () => played(), stale: () => alertsStale(), redraw: () => redraw("all"), fold: () => u2Fold(null) };\n' +
      HOOK,
  ),
);
assert(html.includes('window.__landTest'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: process.env.SHOTS ? 2 : 1,
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
      }),
      errors = [];
    page.setDefaultTimeout(15000);
    page.on('pageerror', (e) => errors.push(e.message));
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    const shot = async (name) => {
      if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
    };
    await page.goto('https://village.test/#pt7');
    await page.waitForSelector('#choose:not([hidden])');
    await page.locator('button', { hasText: 'Play as' }).first().click();
    await page.waitForFunction(() => !document.getElementById('u2').hidden && __landTest.played() !== null);
    await dismissLife(page);
    // the played household owes a neighbour 150 past due; the other heads of its village are rich in grain
    const cast = await page.evaluate(() => {
      const { st, setSpeed, played, redraw } = __landTest,
        O = VB['sim/obligations'],
        me = st.households[st.pawns[played()].household],
        v = st.farmsteads[me.farmstead].village,
        near = st.households.filter(
          (h) => !h.dissolved && h.id !== me.id && h.holder !== null && st.farmsteads[h.farmstead].village === v,
        );
      setSpeed(0);
      for (const h of near) h.grain = { barley: 4000 };
      const id = O.create(st, {
        kind: 'loan',
        debtor: { type: 'household', id: me.id },
        creditor: { type: 'household', id: near[0].id },
        enforcer: { type: 'village', id: v },
        owes: { rations: 150 },
        lent: 120,
        due: st.t + 24,
      });
      st.obligations[id].status = 'overdue';
      redraw();
      return { me: me.id, near: near.map((h) => h.id) };
    });
    // 1. selling: a field a row, the buyer and the price on a tap, asked once more
    await page.click('#u2Face');
    await page.click('.u2-ftab[data-k="debts"]');
    const rows = page.locator('[data-hud="pinfo"][data-k^="sell-"]'),
      own = await rows.count();
    assert.ok(own > 0, 'its own fields are listed');
    await rows.first().scrollIntoViewIfNeeded();
    await shot('sell-list');
    await rows.first().click();
    const ask = page.locator('[data-hud="oweask"][data-act="sell"]');
    await ask.scrollIntoViewIfNeeded();
    assert.strictEqual(await page.locator('.u2-lotbuyer').count(), 1, 'who would have it, and for how much');
    await shot('sell-quote');
    await ask.click();
    const sell = page.locator('[data-hud="sellfield"]');
    await sell.scrollIntoViewIfNeeded();
    assert.match(
      await page.locator('.u2-oweask').innerText(),
      /for good\? You farm on as tenant, for \d+ grain a year/,
    );
    const box = await sell.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 390, `Sell is on the screen: ${JSON.stringify(box)}`);
    await shot('sell-ask');
    await sell.click();
    await page.waitForFunction(() => /^Sold to/.test(document.querySelector('.u2-owesaid')?.textContent || ''));
    assert.strictEqual(await rows.count(), own - 1, 'one field fewer of its own');
    assert.ok(!(await page.locator('#u2Life .u2-lifecard').isVisible()), 'no card for its own act');
    await page.locator('.u2-owesaid').scrollIntoViewIfNeeded();
    await shot('sell-sold');
    await page.evaluate(() => {
      __landTest.fold();
      __landTest.redraw();
    });
    // 2. buying: a neighbour in debt beyond its means sells at the meeting, and the played head is asked first
    const seller = await page.evaluate(({ me, near }) => {
      const { st, stale } = __landTest,
        O = VB['sim/obligations'],
        s = st.households[near.at(-1)];
      st.households[me].grain = { barley: 4000 };
      s.grain = {};
      const id = O.create(st, {
        kind: 'loan',
        debtor: { type: 'household', id: s.id },
        creditor: { type: 'household', id: near[0] },
        enforcer: { type: 'village', id: st.farmsteads[s.farmstead].village },
        owes: { rations: 200 },
        lent: 160,
        due: st.t + 24,
      });
      st.obligations[id].status = 'overdue';
      VB['sim/landsale'].sales(st, st.farmsteads[s.farmstead].village);
      stale();
      return { id: s.id, name: st.pawns[s.holder].given };
    }, cast);
    await page.waitForSelector('#u2Acol .u2-yalert:has(.u2-oface)');
    assert.ok(
      (await page.getAttribute('#u2Acol .u2-yalert:has(.u2-oface)', 'aria-label')).includes(
        `${seller.name} would sell you a field`,
      ),
    );
    await shot('buy-arrives');
    await page.click('#u2Acol .u2-yalert:has(.u2-oface)');
    await page.waitForSelector('.u2-opanel');
    assert.match(await page.textContent('.u2-opanel'), /They farm it on as your tenant, for \d+ grain a year/);
    await shot('buy-open');
    await page.click('.u2-oacts [data-yes="1"]');
    await page.waitForFunction(() => !document.querySelector('.u2-opanel'));
    const mine = await page.evaluate(
      ({ me, id }) =>
        [...__landTest.st.titles.values()].some((t) => t.basis === 'bought' && t.owner.id === me && t.user.id === id),
      { me: cast.me, id: seller.id },
    );
    assert.ok(mine, 'the field is its own, the seller its tenant');
    assert.deepStrictEqual(errors, []);
    console.log('browser-landsale: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
