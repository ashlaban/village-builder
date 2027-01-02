// @suite extended
// Goods sent for in the farm's Trade tab (Kim, 2 Jan 2027; page/ui2party): the alert of a trading party opens the tab at its row, which says
// what the way costs and has the button; the alderman calls one and joins it, and it stands there with its day.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const { workedYear } = require('./lib/tools.js');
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
    };
    // a test's write (as tests/tradeparty.js): iron only at the farthest farm, and a played head, the alderman too, whose tools want mending
    const found = JSON.parse(
      await at(`(() => {
      const P = VB['sim/tradeparty'], KIT = VB['sim/toolset'].KIT,
        setTools = (h, at) => (h.tools = Object.fromEntries(KIT.map((t) => [t, { at }]))),
        hs = st.liveHouseholds.map((id) => st.households[id]).filter((h) => h.farmstead !== null && h.holder !== null),
        house = (h) => st.farmsteads[h.farmstead].house;
      let A = null, B = null, far = 0;
      for (const a of hs) for (const b of hs) {
        const n = VB['sim/hex'].hexSteps(st.w, house(a), house(b));
        if (n > far) [far, A, B] = [n, a, b];
      }
      P.PARTY.near = Math.floor(far / 2);
      P.PARTY.hours = 1000;
      const near = hs.filter((h) => st.farmsteads[h.farmstead].village === st.farmsteads[A.farmstead].village);
      for (const h of hs) h.metal.iron = 0;
      B.metal.iron = 9;
      setTools(B, 1);
      for (const h of near) { setTools(h, 0.6); h.toolHours = [0, ${JSON.stringify(workedYear(0))}, ${JSON.stringify(workedYear(300))}]; }
      st.villages[st.farmsteads[A.farmstead].village].alderman = A.holder;
      VB['sim/board'].countAll(st);
      playAs(A.holder); stopIntro(); u2Epoch++; redraw('all');
      const ds = partyDecs(), d = ds.find((x) => x.key === 'tradeparty' && x.band === 'ready');
      return JSON.stringify(d ? [A.holder, decId(d), decGo(d), ds.map((x) => x.key)] : null);
    })()`),
    );
    assert.ok(found, 'a head who may send for goods');
    const [me, id, go] = found;
    assert.deepStrictEqual(go, { party: id }, 'its alert leads to the Trade tab');
    await dismissLife(page);
    await at(`partyOpen(${JSON.stringify(id)}); redraw('all'); 0`);
    await page.locator('.u2-partymore [data-hud="partygo"]').waitFor();
    assert.ok(await page.locator('.u2-partymore .u2-dtrip').count(), 'the walk, the food and the price');
    await page.waitForTimeout(600); // a panel just drawn takes no tap (page/ui2hud)
    await shot('1-send-for');
    // the alderman calls one for the village, and then joins it as any head asked along does
    await tap('.u2-partyrow:has-text("For the village") > button');
    await page.locator('.u2-partymore', { hasText: 'of the village want it' }).waitFor();
    await tap('.u2-partymore [data-hud="partygo"]');
    assert.strictEqual(await at('(st.tradeParties || []).length'), 1, 'called');
    await dismissLife(page);
    await tap('.u2-partyrow:has-text("A party of your village") > button');
    await page.locator('.u2-partymore .u2-dtrip').waitFor();
    await shot('2-join');
    await tap('.u2-partymore [data-hud="partygo"]');
    assert.ok(await at(`partiesOf(st.households[st.pawns[${me}].household]).length === 1`), 'joined');
    await dismissLife(page);
    await page.locator('.u2-partygone', { hasText: 'sets out in' }).waitFor();
    await shot('3-joined');
    assert.deepStrictEqual(errors, []);
    console.log('browser-party ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
