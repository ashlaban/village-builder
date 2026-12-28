// @suite extended
// A great house is begun in the build mode alone and placed on a hex of its own (Kim, 27 Dec 2026; page/ui2court): its button there marks
// the hexes beside the yard that are nobody's or the farm's, a field in crop among them, a tap on one says whose land it is, and the plan
// builds there; with no land of its own a neighbour's are marked, and once bought it is built there.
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
        if (!${buy}) {
          // two hexes beside the yard nobody's, and its own field there in crop
          for (const g of st.farmsteads)
            for (const m of g === f ? [] : [...g.meadows])
              if ([0, 1, 2, 3, 4, 5].some((k) => w.nb[f.house * 6 + k] === m.tile)) {
                g.meadows.splice(g.meadows.indexOf(m), 1);
                Land.release(st, m.tile);
                Own.setOwner(st, m.tile, null);
              }
          const own = VB['sim/court'].courtSites(st, f, 'planned').find((s) => s.from === 'field');
          own.holding.stage = 'growing';
          window.__crop = own.tile;
        }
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
      await at(`{ const { f } = playedHouse(); cam.z = zt = 70 / w.HW; centreOn(w.nb[f.house * 6]); 
        buildMode(); redraw('all'); }`);
      const choices = await at('JSON.stringify([...courtChoices()].map(([t, c]) => [t, c.from, !!c.lot]))');
      const list = JSON.parse(choices);
      assert(list.length > 0 && list.every((c) => c[2] === buy), `the hexes offered: ${choices}`);
      // no part of the farmhouse's upgrades: neither in the yard's list nor on the farm's construction ring
      const V = `Sim.farmView(st, playedHouse().f.id, st.player.pawn)`;
      assert.strictEqual(await at(`yardEntries(${V}).some((e) => e.what === 'hall')`), false);
      assert.strictEqual(
        await at(
          `{ const { hh, f } = playedHouse(); JSON.stringify(buildView(f.house, hh, f)).includes('reat house'); }`,
        ),
        false,
      );
      // a hex that would take it offers it at once
      const ring = `{ const { hh, f } = playedHouse(); buildView(${list[0][0]}, hh, f).acts.map((a) => a.label).join(); }`;
      assert.match(await at(ring), buy ? /Offer/ : /Great house/);
      await page.locator('[data-bset="new"]').click();
      await shot('0-button');
      await page.locator('[data-bset="hall"]').click();
      await shot('1-marked');
      assert.strictEqual(await at('ui.place'), 'court');
      const marked = await at(`JSON.stringify([...placeTiles(playedHouse().f)].sort())`);
      assert.deepStrictEqual(JSON.parse(marked), list.map((c) => c[0]).sort(), 'every one of them is marked');
      if (!buy) {
        const crop = await at('window.__crop');
        assert.ok(
          crop !== undefined && list.some((c) => c[0] === crop && c[1] === 'field'),
          `a field in crop too: ${crop} of ${choices}`,
        );
        assert.match(await at(`courtView(${crop}).facts.map((x) => x.label).join()`), /After the harvest/);
      }
      const site = list.find((c) => c[1] !== 'field')[0];
      await at(`ui.at = ${site}; centreOn(${site}); redraw('all');`);
      await shot('2-tapped');
      const go = page.locator(`[data-hud="${buy ? 'courtask' : 'courtbuild'}"]`).first();
      await go.click();
      const done = buy ? 'playedHouse().f.court !== undefined' : 'ui.place === null';
      if (!(await at(done))) await go.click(); // the first tap unfolds what it takes
      assert.strictEqual(await at(done), true, 'chosen');
      if (buy) {
        assert.strictEqual(await at('playedHouse().f.court'), site, 'bought');
        assert.strictEqual(await at('ui.place'), 'court', 'and next it is built there');
        assert.strictEqual(
          await at(`[...placeTiles(playedHouse().f)].join()`),
          String(site),
          'that hex alone is marked',
        );
        await shot('2b-bought');
        const build = page.locator('[data-hud="courtbuild"]').first();
        await build.click();
        if ((await at('ui.place')) !== null) await build.click();
        assert.strictEqual(await at('ui.place'), null);
      }
      {
        assert.strictEqual(
          await at(
            `st.plans.households.get(playedHouse().hh.id).ahead.find((s) => s.what.goal?.kind === 'upgrade').what.goal.on`,
          ),
          site,
        );
        await at(
          `for (let d = 0; d < 48 && !Sim.farmView(st, playedHouse().f.id).building; d++) Sim.advance(st, 6); redraw('all');`,
        );
        assert.strictEqual(await at('playedHouse().f.court'), site, 'begun on the hex chosen');
      }
      // while it is raised its hex has a panel of its own; a tap on the court is else a tap on the farm
      await at(
        `{ const f = playedHouse().f; ui.bmode = false; ui.at = -1; ui.panel = null; centreOn(f.court); anchorTap(null, f.court, f); redraw('all'); }`,
      );
      assert.strictEqual(await at('ui.panel && ui.panel.kind'), 'hall');
      await shot('3-raised');
      await at('ui.panel = null');
      const same = await at(
        `{ const f = playedHouse().f; VB['world/yards'].homeTile(w, loc(w.hx[f.court], w.hy[f.court], [0, 0])) === f.house; }`,
      );
      assert.strictEqual(same, true);
      await at(`closePlace(); ui.bmode = false; redraw('all');`);
      await shot('4-after');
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
