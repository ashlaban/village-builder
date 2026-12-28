// @suite extended
// A church given from the build mode (Kim, 27 Dec 2026; page/ui2work): the farm's ring has Give, which unfolds Bridge and Church; Church marks
// the tiles that would take one, a tap on one offers it with its cost, and a second tap of the act puts it into the plan.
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
    const at = (js) => page.evaluate((s) => window.__work(s), js),
      act = (sel) => page.locator(`.u2-ract${sel}`).first();
    // the map near the farm, its house open in the build mode; the island's few people are enough for a church
    await at(`setSpeed(0); for (const k of VB['sim/works'].CHURCHES) VB['sim/works'].WORKS.flock[k] = 0; buildMode(); stopIntro(); cam.z = zt = 60 / w.HW;
      ui.at = playedHouse().f.house; centreOn(ui.at); redraw('all');`);
    await dismissLife(page);
    await act('[data-hud="ringgrp"]:has-text("Give")').click();
    await act('[data-hud="buildpick"][data-what="church"]').click();
    if (!(await at('ui.place'))) await act('[data-hud="buildpick"][data-what="church"]').click(); // the first tap names it
    assert.strictEqual(await at('ui.place'), 'church', 'its place is being chosen');
    const tile = await at(`{ const { f } = playedHouse(); ui.at = [...placeTiles(f)].sort((a, b) =>
      Math.hypot(w.hx[a] - w.hx[f.house], w.hy[a] - w.hy[f.house]) - Math.hypot(w.hx[b] - w.hx[f.house], w.hy[b] - w.hy[f.house]))[0];
      centreOn(ui.at); redraw('all'); ui.at; }`);
    assert.ok(tile >= 0, 'a tile is marked');
    const give = act('[data-hud="giftput"]');
    await give.click();
    if ((await at('ui.place')) === 'church') await give.click(); // the first tap unfolds what it takes
    const tasks = await at(
      `JSON.stringify(planNow().tasks.filter((t) => t.kind === 'publicwork').map((t) => [t.site, t.what]))`,
    );
    assert.strictEqual(tasks, JSON.stringify([[tile, 'church']]), 'it is in the plan');
    // the village's chapel, set down by hand: its walls in stone are offered on its tile, and go into the plan
    const chapel = await at(`{ const { f, hh } = playedHouse(), R = VB['sim/facilityrecords'], W = VB['sim/works'],
        t = [...Array(w.N).keys()].find((j) => j !== ${tile} && W.placeWhy(st, f, 'chapel', j) === null), c = R.make(st, 'chapel', t, { type: 'household', id: hh.id });
      Object.assign(c, { giver: hh.holder, from: f.id, stage: 5, built: st.t });
      ui.place = null; ui.at = t; centreOn(t); redraw('all'); t; }`),
      planned = () =>
        at(
          `JSON.stringify(planNow().tasks.filter((t) => t.kind === 'publicwork' && t.site === ${chapel}).map((t) => t.what))`,
        ),
      walls = act('[data-hud="giftput"][data-what="stonechurch"]');
    // folded under Give with the larger churches, once the tile's ring is drawn
    const fold = act('[data-hud="ringgrp"]:has-text("Give")');
    await fold.waitFor();
    if ((await fold.getAttribute('aria-expanded')) !== 'true') await fold.click();
    await walls.click();
    if ((await planned()) === '[]') await walls.click();
    assert.strictEqual(await planned(), '["stonechurch"]', 'its walls in stone are in the plan');
    await at(
      `{ const c = VB['sim/facilityrecords'].at(st, ${chapel}); c.walls = 'stone'; c.enlarged = undefined; redraw('all'); }`,
    );
    await page.waitForTimeout(300);
    // a mill for the village, where it has no brook for one: the same way (Kim, 27 Dec 2026; sim/millgift)
    const mill = await at(`{ const { f } = playedHouse(), v = st.villages[f.village], M = VB['sim/mill'];
      M.siteFor(st, v) === null ? 'windmill' : 'mill'; }`);
    await at(`ui.at = playedHouse().f.house; centreOn(ui.at); redraw('all');`);
    await page.waitForTimeout(500); // the ring is drawn anew at the house
    const pick = act(`[data-hud="buildpick"][data-what="${mill}"]`);
    if (!(await pick.isVisible())) await act('[data-hud="ringgrp"]:has-text("Give")').click();
    await pick.click();
    if (!(await at('ui.place'))) await pick.click();
    const site = await at(
      `{ const { f } = playedHouse(); ui.at = [...placeTiles(f)][0] ?? -1; centreOn(ui.at); redraw('all'); ui.at; }`,
    );
    assert.ok(site >= 0, `a tile is marked for the ${mill}`);
    await give.click();
    if ((await at('ui.place')) === mill) await give.click();
    assert.strictEqual(
      await at(
        `planNow().tasks.filter((t) => t.kind === 'publicwork' && t.site === ${site}).map((t) => t.what).join()`,
      ),
      `${mill}/given`,
      'the mill is in the plan',
    );
    // a mill standing in stone is drawn, of either kind, and its panel names its giver
    for (const kind of ['mill', 'windmill']) {
      await at(`{ const { hh, f } = playedHouse(), v = st.villages[f.village], R = VB['sim/facilityrecords'], M = VB['sim/mill'];
        const fac = R.at(st, ${site}) || R.make(st, '${kind}/given', ${site}, { type: 'household', id: hh.id });
        Object.assign(fac, { giver: hh.holder, from: f.id, built: st.t });
        M.receive(st, v, fac, '${kind}'); M.wallUp(st, fac); st.visualDirty = true; ui.place = null; ui.bmode = false; ui.at = ${site}; redraw('all'); }`);
      await page.waitForTimeout(500);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${kind}.png` });
      assert.ok(
        await at(
          `L.objects.children.some((x) => [stoneArt('${kind}', 0), art.snowOf.get(stoneArt('${kind}', 0))].includes(x.texture))`,
        ),
        `a stone ${kind} is drawn`,
      );
    }
    assert.ok(await page.locator('[data-k="giver"], :text("Given by")').count(), 'its panel names its giver');
    assert.deepStrictEqual(errors, []);
    console.log('browser-work ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
