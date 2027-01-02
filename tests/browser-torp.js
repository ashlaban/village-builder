// @suite extended
// A farm site for a child chosen in the build mode (Kim, 27 Dec 2026; page/ui2torp): its button turns on the House sites overlay with the line
// beyond which a farm founds a village, a site there is tapped and begun, with no portrait on it before the grant.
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
      tap = (sel) => page.locator(sel).first().click();
    // the played head's eldest child at home made a youth, with an alderman in office; the build mode open
    const kid = await at(`{ setSpeed(0); const { id, hh, f } = playedHouse(), v = st.villages[f.village];
      const other = v.farmsteads.map((x) => st.farmsteads[x].household).find((x) => x !== null && x !== hh.id);
      v.alderman = st.households[other].holder; VB['sim/graph'].single(st, 'alderman', v.id, v.alderman);
      const k = kidsHome(id)[0]; if (k !== undefined) { st.pawns[k].born -= 16 * 1152; st.pawns[k].age += 16; }
      buildMode(); stopIntro(); redraw('all'); k; }`);
    assert.ok(Number.isInteger(kid), 'a child at home');
    await dismissLife(page);
    // a tap on the child's portrait in its parent's panel opens the child's at its Summary, with its choices
    await at(`openFace(played()); ui.ftab = 'dyn'; redraw('all');`);
    await tap(`.u2-fbody [data-hud="faceof"][data-pawn="${kid}"]`);
    assert.strictEqual(await at('JSON.stringify([ui.face, ui.ftab])'), JSON.stringify([kid, 'sum']));
    // a farm site is a construction alone (Kim, 27 Dec 2026): neither among the child's acts nor the Decisions, but an alert at 14 opens it
    assert.strictEqual(await page.locator('.u2-kid [data-k="site"]').count(), 0);
    assert.strictEqual(await at(`Sim.decisions(st, played()).some((d) => /farm site/i.test(d.title))`), false);
    assert.ok(await at(`!ui.torpSeen.has('kid${kid}')`));
    await at(`UI_CLICKS.openSite({ pawn: ${kid} })`);
    assert.strictEqual(await at('JSON.stringify([ui.place, ui.torpFor])'), JSON.stringify(['torp', kid]));
    assert.ok(await at(`ui.torpSeen.has('kid${kid}')`), 'the alert is answered');
    await at(`trayPick(null); buildMode(); redraw('all');`);
    assert.strictEqual(await at('overlayOn'), null, 'the overlay is put away');
    await tap('.u2-ttile[data-k="farm"]');
    assert.strictEqual(await at('ui.place'), 'torp', 'a site is being chosen');
    assert.strictEqual(await at('ui.torpFor'), null, 'for anyone, unless a child is chosen (Kim, 28 Dec 2026)');
    await tap(`[data-hud="torpfor"][data-pawn="${kid}"]`);
    assert.strictEqual(await at('overlayOn.id'), 'sitescore', 'the House sites overlay is on');
    assert.ok(await at('hsNewLine.length > 0'), 'the line beyond which a farm founds a village');
    const site = await at(`{ const t = [...torpPlaces(playedHouse().hh).places.values()].find((x) => x.found).house;
      cam.z = zt = 60 / w.HW; centreOn(t); trayTap(t); redraw('all'); t; }`);
    // it may start as a farmhouse (Kim, 28 Dec 2026): the hex and the child are kept, the overlay stays
    await tap('[data-hud="traysize"][data-k="timber"]');
    assert.strictEqual(
      await at('JSON.stringify([ui.tpick, ui.place, ui.site, ui.torpFor, overlayOn.id])'),
      JSON.stringify(['timber', 'torp', site, kid, 'sitescore']),
    );
    await tap('[data-hud="traybuild"]');
    assert.strictEqual(await at('torpPlans(playedHouse().hh)[0].rung'), 'timber', 'begun as a farmhouse');
    const plan = await at(
      `JSON.stringify(torpPlans(playedHouse().hh).map((p) => [torpHouse(p), torpChild(p), p.newLand !== undefined]))`,
    );
    assert.strictEqual(plan, JSON.stringify([[site, kid, true]]), 'begun there, for the child, on new land');
    assert.strictEqual(await at('overlayOn'), null, 'the overlay is put away again');
    // the torp is nobody's until it is granted: its panel shows no portrait; the child's own panel says that it is being built
    await page.locator('.u2-torpwho .u2-torpsay').first().waitFor();
    assert.strictEqual(
      await page.locator('.u2-torpwho [data-hud="faceof"]').count(),
      0,
      'no portrait before the grant',
    );
    await at(`openFace(${kid})`);
    assert.strictEqual(await at('ui.face'), kid, "the child's panel");
    await page.locator('.u2-kid [data-hud="torpshow"]').first().waitFor(); // it says that a farm is being built, and shows where
    // the child as the goal (page/ui2goal): the flag on its panel, and the way there in the alert column, whose first act is its match
    await tap('.u2-kid .u2-goalflag');
    assert.strictEqual(await at('Sim.goalOf(st, playedHouse().hh)'), `child/${kid}`);
    await at(`u2Fold(null); redraw('all'); 0`);
    // the site's panel, still open, lies over the alert on a phone (Kim, 2 Jan 2027: the open panel in front); a tap on the map shuts it
    await page.touchscreen.tap(195, 700);
    await page.waitForFunction(() => window.__work('ui.at') < 0);
    await page.locator('#u2 [data-k="alert-goal"]').click();
    await page.locator('.u2-goal .u2-goalway li').first().waitFor();
    assert.match(await page.locator('.u2-goal .u2-goalway').textContent(), /A farm.*It is being built.*Age.*A match/);
    await tap('.u2-goal .u2-goalflag');
    assert.strictEqual(await at('Sim.goalOf(st, playedHouse().hh)'), null, 'dropped');
    assert.deepStrictEqual(errors, []);
    console.log('browser-torp ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
