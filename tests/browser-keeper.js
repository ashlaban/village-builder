// @suite extended
// Animals placed out, a trade for a term of years (Kim, 27 Dec 2026; sim/placed), in the interface: Animals on the ring at another farm's
// house opens the trade's panel; its steppers set the rent and the years, the other head's answer shown; Offer makes it, and the
// Obligations tab holds it. A proposal from another farm waits as a face in the alert column.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..'),
  shots = process.env.VB_SHOTS; // a folder for pictures of the steps, when named
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__keep = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__keep'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: shots ? 2 : 1,
      }),
      errors = [],
      run = (s) => page.evaluate((x) => window.__keep(x), s),
      shot = (name) => (shots ? page.screenshot({ path: path.join(shots, `${name}.png`) }) : null);
    page.setDefaultTimeout(+(process.env.VB_WAIT || 90000));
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
    // a cow and ewes at the played farm, hay for them at the neighbour's
    await run(`setSpeed(0); {
      const hh = st.households[st.pawns[played()].household], f = st.farmsteads[hh.farmstead], H = VB['sim/herds'],
        g = st.farmsteads.find((x) => x !== f && x.village === f.village && x.household !== null),
        to = st.households[g.household], clear = (h) => h.herds.forEach((k) => {
          const d = st.herds[k]; d.cull = []; if (d.head) d.head = []; else d.ewes = d.rams = d.lambs = 0; });
      clear(hh); clear(to);
      const c = H.herdOf(st, hh, 'cattle') || H.makeHerd(st, hh, 'cattle'), s = H.herdOf(st, hh, 'sheep') || H.makeHerd(st, hh, 'sheep');
      H.addHead(st, c, 'f', st.t - 4 * VB['sim/rules'].YEAR, 'cow'); H.addHead(st, c, 'f', st.t - 5 * VB['sim/rules'].YEAR, 'cow');
      s.ewes = 6;
      VB['sim/stores'].put(st, to, 'hay', 120, 'mow');
      ui.at = g.house; cam.z = zt = U2_PANEL_Z; centreOn(g.house); redraw('all'); }`);
    await page.waitForTimeout(500);
    await dismissLife(page);
    const ring = page.locator('.u2-ract[data-hud="keeper"]').first();
    if (!(await ring.isVisible())) await page.locator('[data-hud="ringgrp"][aria-label^="More"]').click();
    await ring.click(); // its label, then the panel
    await page.waitForTimeout(500);
    await shot('1-ring');
    await ring.click();
    await page.waitForSelector('.u2-placing');
    assert((await page.locator('.u2-placing li').count()) >= 3, 'two cows and the ewes, and what others would sell');
    const says = () => page.locator('.u2-plsays').innerText();
    assert.match(await says(), /Yes/, 'a fair rent is taken');
    await shot('2-panel');
    // a hard rent is refused, before it is offered
    const more = page.locator('[aria-label="More: rent"]');
    while (await more.isEnabled()) {
      await more.click();
      await page.waitForTimeout(200);
    }
    assert.match(await says(), /No/, 'the highest rent is not');
    await shot('3-hard');
    for (let k = 0; k < 3; k++) {
      await page.locator('[aria-label="Less: rent"]').click();
      await page.waitForTimeout(200);
    }
    await page.locator('[data-hud="keeperoffer"]').click();
    const mine = () =>
      run(`Sim.debtsOf(st, st.households[st.pawns[played()].household]).filter((x) => x.kind === 'placed').length`);
    assert.strictEqual(await mine(), 1, 'agreed');
    await run(`openDebts()`);
    const row = page.locator('#u2Facep', { hasText: 'Animals kept' });
    await row.waitFor();
    await page.waitForTimeout(500);
    await page.locator('#u2Facep [data-k^="debt-"]').first().click();
    await page.waitForTimeout(300);
    assert.match(await page.locator('#u2Facep').innerText(), /Rent a year\s*4[\s\S]*Then owed\s*40/);
    await shot('4-obligations');
    // another farm proposes: a face in the alert column, its panel with the terms, and Yes
    await run(`{
      const hh = st.households[st.pawns[played()].household], f = st.farmsteads[hh.farmstead], H = VB['sim/herds'],
        g = st.farmsteads.find((x) => x !== f && x.village === f.village && x.household !== null), by = st.households[g.household],
        s = H.herdOf(st, by, 'sheep') || H.makeHerd(st, by, 'sheep');
      s.ewes = 4; u2.facep.hidden = true; ui.at = -1;
      const r = Sim.command(st, { actor: by.holder, verb: 'offer', target: played(),
        args: { basis: 'placing', gives: { good: 'sheep', n: 4 }, wants: { rent: 0.1, years: 10 } }, source: 'planner' });
      if (r !== true) throw new Error(r);
      u2Epoch++; alertsStale(); redraw('all'); }`);
    const face = page.locator('#u2Acol .u2-yalert:has(.u2-oface)');
    await face.waitFor();
    await shot('5-face');
    await face.click();
    await page.waitForSelector('.u2-opanel');
    assert.match(
      await page.locator('.u2-opanel').innerText(),
      /4 ewes to keep for 10 years, for 2\.4 grain a year and 24 owed at the end/i,
    );
    await shot('6-offer');
    await page.locator('.u2-oyes').click();
    assert.strictEqual(await mine(), 2, 'kept');
    assert.deepStrictEqual(errors, [], `no page errors: ${errors.join('; ')}`);
    console.log('browser-keeper: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
