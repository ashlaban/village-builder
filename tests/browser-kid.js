// @suite extended
// The choices on a child, in the child's own panel and its parent's Dynasty tab (Kim, 1 and 2 Jan 2027; page/ui2kid): the heir named, a child
// sent away and called home, a portion given; and the junior branch in the Dynasty tab.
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
    const shot = async (name) => {
        if (!process.env.SHOTS) return;
        await page.waitForTimeout(600);
        await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
      },
      tab = (k) => tap(`.u2-ftab[data-k="${k}"]`);
    // a head who may name another heir and send a child away, played from then on
    const [me, heir, kid] = JSON.parse(
      await at(`(() => {
      for (let q = 0; q < 12; q++) {
        if (q) Sim.advance(st, 48);
        for (const h of st.households) {
          if (!h || h.dissolved || h.holder === null || h.farmstead === null) continue;
          const ds = Sim.decisions(st, h.holder).filter((d) => d.band === 'any'),
            x = ds.find((d) => d.key === 'heir'),
            s = ds.find((d) => d.key === 'send' && d.args.craft !== null && (!x || d.args.to !== x.args.to)) || ds.find((d) => d.key === 'send');
          if (!x || !s) continue;
          playAs(h.holder); stopIntro(); redraw('all');
          return JSON.stringify([h.holder, x.args.to, s.args.to]);
        }
      }
      return '[]';
    })()`),
    );
    assert.ok(me !== undefined, 'a head with both choices');
    await dismissLife(page);
    // ---- the heir: unfolded in the Dynasty tab, taken in the child's own panel ----
    await at(`openFace(${me}); ui.ftab = 'dyn'; redraw('all'); 0`);
    await tap(`.u2-like [data-k="heir-${heir}"]`);
    await page.locator('.u2-kidmore [data-hud="kidtake"]').waitFor();
    await page.locator('.u2-kidmore').scrollIntoViewIfNeeded();
    await shot('1-dynasty');
    await at(`openFace(${heir}); 0`);
    assert.strictEqual(await at('ui.ftab'), 'sum', 'a child opens at its choices');
    await tap(`.u2-kid [data-k="heir-${heir}"]`);
    await page.locator('.u2-kidmore [data-hud="kidtake"]').waitFor();
    await shot('2-heir');
    await tap('.u2-kidmore [data-hud="kidtake"]');
    await page.locator('.u2-kidsay', { hasText: 'Your heir' }).waitFor();
    assert.strictEqual(await at(`Sim.successor(st, ${me}).id`), heir);
    // ---- sent away: asked of a house, and what came of it said ----
    await dismissLife(page);
    await at(`u2Fold(null); openFace(${kid}); 0`);
    await tap(`.u2-kid [data-k="send-${kid}"], .u2-kid [data-k="send"]`);
    await page.locator('.u2-kidask [data-hud="kidtake"]').first().waitFor();
    await shot('3-send');
    await tap('.u2-kidask [data-hud="kidtake"]');
    await dismissLife(page);
    await at(`u2.facep.hidden && u2Fold('face'); redraw('facep'); 0`);
    await page
      .locator('.u2-kidsay', { hasText: /Asked|Away with|would not take in|Sent/ })
      .first()
      .waitFor();
    await shot('4-asked');
    // ---- called home: a child who is away ----
    await at(`{ const o = st.households.find((h) => h && !h.dissolved && h.holder !== null && h.farmstead !== null && h.id !== st.pawns[${me}].household);
      if (!Sim.fosterOf(st, ${kid})) {
        st.offers = st.offers.filter((x) => x.basis !== 'foster' || x.gives.child !== ${kid}); delete st.pawns[${kid}].ask;
        VB['sim/fosterlings'].sent(st, { child: ${kid}, home: st.pawns[${me}].household, house: o.id, craft: null, teacher: null, since: st.t, paid: st.t });
      }
      u2Epoch++; redraw('all'); }`);
    await dismissLife(page);
    await at(`openFace(${kid}); 0`);
    await page.locator('.u2-kidsay', { hasText: 'Away with' }).waitFor();
    await page.locator(`.u2-kid [data-k="callHome-${kid}"]`).waitFor();
    await shot('5-away');
    // ---- a portion: its alert opens the child's panel, the act unfolded ----
    await at(
      `{ st.pawns[${heir}].portion = { household: st.pawns[${me}].household, t: st.t }; u2Epoch++; redraw('all'); }`,
    );
    if (await at(`decisionsNow(${me}).some((d) => d.key === 'endow' && d.band === 'ready')`)) {
      await at(`UI_CLICKS.openKid({ pawn: ${heir}, k: 'endow-${heir}' }); redraw('all'); 0`);
      await page.locator('.u2-kidmore [data-hud="kidtake"]', { hasText: 'Give it' }).waitFor();
      await shot('6-portion');
    }
    // ---- the junior branch, in the Dynasty tab: what is missing ----
    await at(`{ const hh = st.households[st.pawns[${me}].household];
      hh.livelihood = { elite: 0, landed: 3, rent: 0, keep: 0, interest: 0, hours: 0, wages: 0, last: null };
      VB['sim/events'].emit(st, 'livelihood', { households: [hh] });
      const d = st.dynasties[st.pawns[${me}].dynasty];
      d.head = st.households.find((h) => h && !h.dissolved && h.holder !== null && h.id !== hh.id).holder;
      hh.livelihood.landed = 0;
      u2Epoch++; openFace(${me}); ui.ftab = 'dyn'; redraw('all'); }`);
    await tap('[data-hud="kidact"][data-k="branch"]');
    await page.locator('.u2-dpart[data-part="legacy"] .u2-dwords', { hasText: 'not yet' }).waitFor();
    await shot('7-branch');
    assert.deepStrictEqual(errors, []);
    console.log('browser-kid ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
