// @suite extended
// The fair in the new interface (Kim, 8 Dec 2026; page/ui2occ): on to the first fair of #pt7, its event mark over the green; a tap
// unfolds its panel, whose dealers chip lists the dealers there with their goods; a tap on one opens the bargaining
// table (page/ui2table; Kim, 26 Dec 2026) with the goods of both loads; goods named on each side fill the other's bar, and Offer makes the
// swap or is said no to; a swap offered to the played pawn opens the same table, with No, Change and Yes.
const { builtPage, dismissLife, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__fair = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__fair'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
      errors = [];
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
    // on until dealers with loads meet at the fair (about 44 days); one of them is played, whoever the run sent there
    const fair = await page.evaluate(() =>
      window.__fair(`(async () => {
        setSpeed(0);
        const dealer = () => st.fair && st.fair.loads.find((id) => (Sim.fairSides(st, id)?.dealers.length ?? 0) > 0);
        for (let k = 0; k < 24 * 100 && dealer() === undefined; k++) {
          Sim.advance(st, 1);
          if (k % 24 === 0) await new Promise((r) => setTimeout(r, 0));
        }
        const me = dealer();
        if (me === undefined) return null;
        Sim.inhabit(st, me);
        const g = st.occasions.find((o) => o.id === st.agents[me].occasion);
        if (!g) return null;
        while (st.t < g.start + 0.5) Sim.advance(st, 0.1);
        for (let n = 0; n < 40; n++) {
          const d = document.querySelector('[data-life-dismiss]');
          if (!d) break;
          d.click();
          await new Promise((r) => setTimeout(r, 50));
        }
        stopIntro();
        cam.x = g.x;
        cam.y = g.y;
        cam.z = zt = 1;
        redraw('all');
        return { id: g.id, kind: g.kind };
      })()`),
    );
    assert(fair && fair.kind === 'gathering', 'dealers with loads meet at the fair');
    await page.waitForFunction((id) => window.__fair(`u2Anchor.has('occ${id}')`), fair.id);
    // the tap on the fair's mark, tried again if no panel opens: on a loaded machine a life card born of the run can come up over the map
    // after it was put away, and take the tap (an Extended run of 12 Dec)
    for (let tries = 0; ; tries++) {
      await dismissLife(page);
      const at = await page.evaluate(
        (id) =>
          window.__fair(
            `{ const q = u2Anchor.get('occ${id}').el.getBoundingClientRect(); [q.left + q.width / 2, q.top + q.height / 2] }`,
          ),
        fair.id,
      );
      await page.mouse.click(at[0], at[1]);
      const opened = await page
        .waitForSelector('.u2-anch.occ', { timeout: tries < 2 ? 20000 : 90000 })
        .then(() => true)
        .catch((e) => {
          if (tries >= 2) throw e;
          return false;
        });
      if (opened) break;
    }
    assert.strictEqual(await page.locator('.u2-anch.occ h2').innerText(), 'The fair', "the fair's panel");
    await page.waitForTimeout(500); // a tap that soon after the one that opened the panel presses nothing in it
    await page.locator('.u2-anch.occ [data-k="deal"]').click();
    const rows = page.locator('.u2-anch.occ [data-hud="swapwith"]');
    await rows.first().waitFor({ state: 'attached' });
    const dealer = await page.evaluate(() =>
      window.__fair(`{ const d = Sim.fairSides(st, played()).dealers; JSON.stringify(d.map((x) => x.goods.length)) }`),
    );
    assert.strictEqual(await rows.count(), JSON.parse(dealer).length, 'a row for each dealer');
    await rows.first().dispatchEvent('click'); // the list may reach under the top bar
    const table = page.locator('.u2-table'),
      tap = (sel) => table.locator(sel).first().dispatchEvent('click'),
      shot = async (name) => {
        if (process.env.VB_SHOTS) await page.screenshot({ path: path.join(process.env.VB_SHOTS, name) });
      };
    await table.waitFor();
    await shot('fair-1-open.png');
    assert.strictEqual(
      await table.locator('[data-table="new"][data-k="they"]').count(),
      JSON.parse(dealer)[0],
      "each of the dealer's goods can be asked for",
    );
    assert(await table.locator('[data-table="send"].off').count(), 'nothing to offer yet');
    await tap('[data-table="new"][data-k="they"]');
    await tap('[data-table="new"][data-k="you"]');
    assert.strictEqual(await table.locator('[data-table="lot"]').count(), 2, 'a good on each side');
    const slider = table.locator('[data-table="amount"]'),
      most = await slider.getAttribute('max');
    await slider.evaluate((x) => {
      x.value = x.max;
      x.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.strictEqual(await table.locator('.u2-lot.sel b').innerText(), most, 'the slider sets the amount');
    assert(await table.locator('.u2-tmeter .g').count(), "the goods fill the other's bar");
    await shot('fair-2-goods.png');
    const swaps = () => page.evaluate(() => window.__fair("st.record.filter((e) => e && e.kind === 'swap').length"));
    // the deal the other would take, found by its own reckoning, is laid out and offered: the goods change hands at once
    const deal = await page.evaluate(() =>
      window.__fair(`(() => {
        const me = played(), S = Sim.fairSides(st, me);
        for (const d of S.dealers)
          for (const t of d.goods)
            for (const g of S.mine)
              for (let n = 1; n <= g.n; n++) {
                const T = g.good !== t.good && Sim.swapTable(st, me, d.id, [{ good: g.good, n }], [{ good: t.good, n: 1 }]);
                if (T && T.yes) {
                  openTable({ swap: d.id });
                  bargain.set = { you: { [g.good]: n }, they: { [t.good]: 1 } };
                  drawTable();
                  return { you: g.good, n, they: t.good };
                }
              }
        return null;
      })()`),
    );
    assert(deal, 'some dealer would take a swap');
    assert(await table.locator('.u2-tans.yes').count(), 'the other head would say yes');
    await shot('fair-3-yes.png');
    const before = await swaps();
    await tap('[data-table="send"]');
    assert.strictEqual(await swaps(), before + 2, `the swap is made, told by both: ${JSON.stringify(deal)}`);
    assert(await table.count().then((n) => n === 0 || table.isHidden()), 'the table is folded');
    // a swap offered to the played pawn: the table with No, Change and Yes
    const offered = await page.evaluate(() =>
      window.__fair(`(() => {
        const me = played(), S = Sim.fairSides(st, me);
        for (const d of S.dealers)
          for (const g of d.goods)
            for (const t of S.mine) {
              if (g.good === t.good) continue;
              const r = Sim.command(st, { actor: d.id, verb: 'offer', target: me, source: 'player',
                args: { basis: 'swap', gives: { good: g.good, n: 1 }, wants: { good: t.good, n: 1 } } });
              const o = st.offers.find((x) => x.basis === 'swap' && x.to === me);
              if (r === true && o) return offersNow().some((x) => x.id === o.id && x.head === d.id) ? o.id : 'no head';
            }
        return null;
      })()`),
    );
    assert(Number.isInteger(offered), `a swap waits for the played pawn: ${offered}`);
    await page.evaluate((id) => window.__fair(`UI_CLICKS.openTable({ id: ${id} })`), offered);
    for (const b of ['no', 'edit', 'yes']) await table.locator(`[data-table="${b}"]`).waitFor();
    await shot('fair-4-offered.png');
    await tap('[data-table="edit"]');
    await tap('[data-table="lot"][data-k="they"]');
    await table.locator('[data-table="amount"]').waitFor();
    await tap('[data-table="back"]');
    await tap('[data-table="yes"]');
    assert(
      await page.evaluate((id) => window.__fair(`!st.offers.some((o) => o.id === ${id})`), offered),
      'answered yes, the offer is closed',
    );
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log(
      `browser-fair: the fair's mark, its panel, ${JSON.parse(dealer).length} dealers, the table, a swap made and one answered`,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
