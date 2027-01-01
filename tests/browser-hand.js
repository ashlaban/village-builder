// @suite extended
// A hand asked for from the other pawn's own panel (Kim, 1 Jan 2027; page/ui2torp handActs): its button unfolds whom for, Ask opens the
// bargaining table on the two, and once asked the panel says that an answer is awaited.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__work = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__work'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: process.env.SHOTS ? 2 : 1,
      }),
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
    const at = (js) => page.evaluate((s) => window.__work(s), js),
      tap = (sel) => page.locator(sel).first().click();
    await at('setSpeed(0)');
    // a house with one to marry and one it may ask for; the played pawn its head
    const [me, kid, other] = JSON.parse(
      await at(`(() => {
      for (let q = 0; q < 120; q++) {
        if (q) Sim.advance(st, 24);
        for (const h of st.households) {
          if (!h || h.dissolved || h.holder === null || h.farmstead === null) continue;
          for (const d of Sim.decisions(st, h.holder)) {
            if (d.key !== 'ask' || d.band !== 'ready' || d.args.for === h.holder) continue;
            const T = Sim.askTable(st, h.holder, d.args);
            if (!T || T.barred || T.them === d.args.partner) continue;
            playAs(h.holder); stopIntro(); redraw('all');
            return JSON.stringify([h.holder, d.args.for, d.args.partner]);
          }
        }
      }
      return '[]';
    })()`),
    );
    assert.ok(me !== undefined, 'a pair to ask for');
    await dismissLife(page);
    const shot = async (name) => {
      if (!process.env.SHOTS) return;
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
    };
    // the other's own panel has the button; unfolded, it says whom for
    await at(`openFace(${other})`);
    await page.locator('.u2-kid [data-k="hand"]').waitFor();
    await shot('1-button');
    await tap('.u2-kid [data-k="hand"]');
    await page.locator(`[data-hud="handask"][data-for="${kid}"]`).waitFor();
    await shot('2-for-whom');
    // Ask opens the table on the two, and its Ask makes the offer
    await tap(`[data-hud="handask"][data-for="${kid}"]`);
    await page.locator('#u2Decp .u2-table').waitFor();
    await shot('3-table');
    await tap('#u2Decp [data-table="ask"]');
    assert.ok(
      await at(`st.offers.some((o) => o.basis === 'match' && [o.gives.man, o.wants.woman].includes(${kid}) &&
        [o.gives.man, o.wants.woman].includes(${other}))`),
      'asked',
    );
    // the panel, opened again, says that an answer is awaited, and the child is not offered again
    await dismissLife(page);
    await at(`u2Fold(null); openFace(${other})`);
    await page.locator('.u2-kidsay', { hasText: 'answer within' }).waitFor();
    assert.strictEqual(await page.locator(`[data-hud="handask"][data-for="${kid}"]`).count(), 0);
    await shot('4-asked');
    // nothing of it in the panel of one of its own house
    await at(`openFace(${kid})`);
    assert.strictEqual(await page.locator('.u2-kid [data-k="hand"]').count(), 0);
    assert.deepStrictEqual(errors, []);
    console.log('browser-hand ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
