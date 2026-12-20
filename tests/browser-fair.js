// @suite extended
// The fair in the new interface (Kim, 8 Dec 2026; page/ui2occ): on to the first fair of #pt7, its event mark over the green; a tap
// unfolds its panel, whose dealers chip lists the dealers there with their goods; a tap on one opens the swap on the ring at the mark, a
// group for each of the dealer's goods; an act unfolds with Fell's slider, and a second tap queues the offer (the verb offer, basis swap).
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
    // on until the played pawn stands at the fair with a load and another dealer is there, and the fair has begun (about 44 days)
    const fair = await page.evaluate(() =>
      window.__fair(`(async () => {
        setSpeed(0);
        const me = played();
        for (let k = 0; k < 10 * 24 * 120; k++) {
          Sim.advance(st, 0.1);
          if (k % 240 === 0) await new Promise((r) => setTimeout(r, 0));
          const s = Sim.fairSides(st, me);
          if (s && s.dealers.length) break;
        }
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
    assert(fair && fair.kind === 'gathering', 'the played pawn reaches the fair with a load');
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
    await page.waitForSelector('.u2-ring .grp');
    assert.strictEqual(
      await page.locator('.u2-ring .grp').count(),
      JSON.parse(dealer)[0],
      "a group for each of the dealer's goods",
    );
    await page.waitForTimeout(500);
    await page.locator('.u2-ring .grp').first().dispatchEvent('click');
    await page.locator('.u2-ring .u2-ract.sub').first().dispatchEvent('click');
    await page.waitForSelector('.u2-fslider');
    await page.locator('.u2-ring .u2-ract.open').first().dispatchEvent('click');
    const q = await page.evaluate(() =>
      window.__fair(
        'JSON.stringify(Sim.controlOf(st, st.player.pawn).queue.map((x) => [x.verb, x.args && x.args.basis]))',
      ),
    );
    assert(
      JSON.parse(q).some(([v, b]) => v === 'offer' && b === 'swap'),
      `the swap is offered: ${q}`,
    );
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log(`browser-fair: the fair's mark, its panel, ${JSON.parse(dealer).length} dealers, a swap offered`);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
