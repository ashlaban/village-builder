// @suite extended
// The start planned by hand (Kim, 28 Dec 2026: "Start with an empty plan"), in real Chromium on a phone's screen: a new game holds no planned
// work, and neither Who goes where nor the Projects panel is open ("When starting a new game the plan should not be open"). What the
// household's ways suggest is planned from the ring of its tile, while the game is still paused, and stands in Who goes where; given to a
// member by a tap on the work and the face, and back to whoever is free. `node tests/browser-emptyplan.js OUTDIR` also leaves screenshots in OUTDIR.
const { builtPage, routeAssets } = require('./lib/page');
const { chromium } = require('playwright'),
  assert = require('node:assert'),
  fs = require('fs'),
  path = require('path');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '..', 'node_modules/pixi.js/dist/pixi.min.js')),
  out = process.argv[2] || null;
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined }),
    page = await browser.newPage({
      viewport: { width: 390, height: 664 },
      deviceScaleFactor: out ? 2 : 1,
      hasTouch: true,
      reducedMotion: 'reduce',
    }),
    errors = [];
  page.setDefaultTimeout(30000);
  page.on('pageerror', (e) => errors.push(e.stack || e.message));
  await page.route(/^https?:\/\//, (r) =>
    /pixi(\.min)?\.js/.test(r.request().url())
      ? r.fulfill({ contentType: 'application/javascript', body: pixi })
      : r.fulfill({ contentType: 'text/css', body: '' }),
  );
  await routeAssets(page);
  const html = builtPage();
  assert(html.includes(HOOK), 'the hook');
  await page.route('https://village.test/', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: browserHTML(
        html.replace(
          HOOK,
          `${HOOK} window.__plan = { get st() { return st; }, again: () => build(7, 'founders', 't'), Sim: () => Sim, draw: () => redraw('sheet', 'marks', 'plan'), open: (i) => { ui.at = i; redraw('sheet', 'marks', 'plan'); } };`,
        ),
      ),
    }),
  );
  await page.goto('https://village.test/');
  await page.waitForFunction(() => !document.getElementById('landing').hidden);
  await page.click('#landNew');
  await page.click('[data-sc="founders"]');
  await page.fill('#genSeed', '890163');
  await page.click('#genGo');
  await page.waitForSelector('#choose:not([hidden])');
  await page.click('#choosePlay');
  await page.waitForSelector('#u2PlanBtn[aria-pressed]');
  await page.waitForTimeout(2000); // the camera's flight
  const shot = (name) => out && page.screenshot({ path: path.join(out, name) }),
    tap = async (sel) => {
      await page.locator(sel).first().tap();
      await page.waitForTimeout(500);
    },
    plan = () =>
      page.evaluate(() => {
        const { st } = window.__plan,
          P = window.__plan.Sim().planView(st, st.player.pawn);
        return { t: st.t, routine: P.routine.length, tasks: P.tasks.map((t) => t.key) };
      });
  // 1. nothing is planned, and the plan is put away until its button is tapped
  const p0 = await plan();
  assert.deepStrictEqual([p0.routine, p0.tasks], [0, []], 'an empty plan');
  const shown = () => page.evaluate(() => ['u2Who', 'u2Proj'].filter((k) => !document.getElementById(k).hidden).join());
  assert.strictEqual(await shown(), '', 'neither the plan nor the projects are open');
  assert.strictEqual(await page.getAttribute('#u2PlanBtn', 'aria-pressed'), 'false', 'its button says so');
  await shot('1-start.png');
  await tap('#u2PlanBtn');
  assert.strictEqual(await shown(), 'u2Who', 'opened by its button');
  assert.strictEqual(await page.locator('.u2-whobar').count(), 0, 'no bar on any row');
  await shot('2-open.png');
  await tap('#u2PlanBtn');
  // 2. the grinding is suggested: planned from the ring of the house, a tap or two in
  const open = (i) =>
    page.evaluate((at) => {
      const { st } = window.__plan;
      window.__plan.open(at ? st.farmsteads[st.households[st.pawns[st.player.pawn].household].farmstead].house : -1);
    }, i);
  await open(true);
  await page.waitForTimeout(500);
  const grind = '[data-hud="planadd"][data-target^="grind"]';
  if (!(await page.locator(grind).count())) await tap('[data-hud="ringgrp"][data-slot="home"]');
  await shot('3-ring.png');
  await tap(grind); // what it takes
  assert.strictEqual((await plan()).tasks.length, 0, 'the first tap only tells what it takes');
  await tap(grind);
  await open(false);
  await page.waitForTimeout(500);
  assert.deepStrictEqual((await plan()).tasks.length, 1, 'planned');
  // 3. in Who goes where: whoever is free does it, until a face is tapped; that face again gives it back (Kim, 28 Dec: "A task in the
  // plan panel can't be moved back to unassigned")
  await tap('#u2PlanBtn');
  await shot('4-planned.png');
  const other = await page.evaluate(() => {
      const { st } = window.__plan,
        id = st.player.pawn;
      return st.households[st.pawns[id].household].members.find((m) => m !== id);
    }),
    who = () =>
      page.evaluate(() => VB['sim/steps'].taskPlan(window.__plan.st, window.__plan.st.player.pawn).steps[0].who);
  await tap('.u2-whobar[data-k]');
  for (const given of [[other], []]) {
    await tap(`.u2-who [data-hud="whoface"][data-k="${other}"]`);
    assert.deepStrictEqual(await who(), given);
  }
  await shot('5-given.png');
  // 4. nothing of the strip of days that stood here before (VB-2473) is in the page, and another new game starts with the view put away
  assert.ok(!/u2-round\.plan|u2-ahead|u2-lbar|planOff/.test(html), 'the strip is gone');
  assert.strictEqual(await shown(), 'u2Who');
  await page.evaluate(() => window.__plan.again());
  await page.waitForSelector('#choose:not([hidden])');
  await page.click('#choosePlay');
  await page.waitForTimeout(1000);
  assert.strictEqual(await shown(), '', 'put away in the next game');
  assert.deepStrictEqual(errors, [], 'no page errors');
  await browser.close();
  console.log('browser-emptyplan: ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
