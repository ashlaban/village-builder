// @suite extended
// The hex a great house is to stand on, chosen on the map by the played head (Kim, 27 Dec 2026; page/ui2court): its card in the yard says
// Choose place, the hexes are marked, a tap on one says whose land it is, and the plan builds there; with no land of its own it says Buy
// land, and the offer to the neighbour gets it.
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
const shots = process.env.VB_SHOTS || null; // a directory to leave pictures of the steps in
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    for (const buy of [false, true]) {
      const page = await browser.newPage({
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
          deviceScaleFactor: shots ? 2 : 1,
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
        shot = async (name) => {
          if (!shots) return;
          await page.waitForTimeout(700);
          await page.screenshot({ path: path.join(shots, `${buy ? 'buy' : 'own'}-${name}.png`) });
        };
      // a farmhouse on stone and grain enough; `buy`: the land beside the yard its neighbour's
      await at(`{ setSpeed(0); const { hh, f } = playedHouse(), Own = VB['sim/ownership'], Land = VB['sim/land'];
        Object.assign(f, { rung: 'timber', grade: 'stone' }); VB['sim/house'].newHouse(st, f);
        VB['sim/stores'].put(st, hh, 'grain/barley', 6000, 'harvest');
        if (${buy}) {
          const sites = VB['sim/court'].courtSites(st, f),
            g = st.farmsteads.find((x) => x !== f && x.household !== null && x.village === f.village && x.fields.length > 1);
          for (const s of sites) {
            if (s.from !== 'free') (s.from === 'field' ? f.fields : f.meadows).splice((s.from === 'field' ? f.fields : f.meadows).indexOf(s.holding), 1);
            Land.take(st, s.tile); Land.ground(st, s.tile, 1);
            Own.setOwner(st, s.tile, { type: 'household', id: g.household });
            g.meadows.push({ id: 90 + s.side, tile: s.tile, stage: 'grass', inherent: 1, mown: null, held: 0 });
          }
        }
        stopIntro(); redraw('all'); }`);
      await dismissLife(page);
      await at(`{ const { f } = playedHouse(); cam.z = zt = 70 / w.HW; centreOn(w.nb[f.house * 6]); ui.yard = 'hall'; ui.yardShow = true;
        buildMode(); redraw('all'); }`);
      const choices = await at('JSON.stringify([...courtChoices()].map(([t, c]) => [t, c.from, !!c.lot]))');
      const list = JSON.parse(choices);
      assert(list.length > 0 && list.every((c) => c[2] === buy), `the hexes offered: ${choices}`);
      assert.strictEqual(await at(`courtCall('hall')`), buy ? 'Buy land' : 'Choose place');
      await at(`UI_CLICKS.buildpick({ what: 'court' }); redraw('all');`);
      await shot('1-marked');
      assert.strictEqual(await at('ui.place'), 'court');
      const site = list[list.length - 1][0];
      await at(`ui.at = ${site}; centreOn(${site}); redraw('all');`);
      await shot('2-tapped');
      const go = page.locator(`[data-hud="${buy ? 'courtask' : 'courtbuild'}"]`).first();
      await go.click();
      if ((await at('ui.place')) !== null) await go.click(); // the first tap unfolds what it takes
      assert.strictEqual(await at('ui.place'), null, 'chosen');
      if (buy) {
        assert.strictEqual(await at('playedHouse().f.court'), site, 'bought');
        assert.strictEqual(await at(`courtCall('hall')`), null, 'and now it is built as any');
      } else {
        assert.strictEqual(
          await at(
            `st.plans.households.get(playedHouse().hh.id).ahead.find((s) => s.what.goal?.kind === 'upgrade').what.goal.on`,
          ),
          site,
        );
        await at(
          `for (let d = 0; d < 48 && playedHouse().f.court === undefined; d++) Sim.advance(st, 6); redraw('all');`,
        );
        assert.strictEqual(await at('playedHouse().f.court'), site, 'begun on the hex chosen');
      }
      // a tap on the court is a tap on the farm
      const same = await at(
        `{ const f = playedHouse().f; VB['world/yards'].homeTile(w, loc(w.hx[f.court], w.hy[f.court], [0, 0])) === f.house; }`,
      );
      assert.strictEqual(same, true);
      await at(`closePlace(); ui.bmode = false; redraw('all');`);
      await shot('3-after');
      assert.deepStrictEqual(errors, []);
      await page.close();
    }
    console.log('browser-court: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
