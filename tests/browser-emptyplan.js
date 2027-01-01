// @suite extended
// The start planned by hand (Kim, 28 Dec 2026: "Start with an empty plan"), in real Chromium on a phone's screen: a new game holds no planned
// work, and the plan strip and the Projects panel are put away ("When starting a new game the plan should not be open"). The strip has no
// row of suggestions: what the household's ways suggest is planned from the ring of its tile, while the game is still paused. The mark of
// the row that is no person's tells what it is on a tap; one panel at a time; a task planned is dragged at once onto another member. `node tests/browser-emptyplan.js OUTDIR` also leaves screenshots in OUTDIR.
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
          `${HOOK} window.__plan = { get st() { return st; }, Sim: () => Sim, draw: () => redraw('sheet', 'marks', 'plan'), open: (i) => { ui.at = i; ui.aheadHTML = null; redraw('sheet', 'marks', 'plan'); } };`,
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
    panels = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.u2-lpop, .u2-pcard')]
          .filter((e) => e.getClientRects().length)
          .map((e) => e.innerText),
      ),
    plan = () =>
      page.evaluate(() => {
        const { st } = window.__plan,
          P = window.__plan.Sim().planView(st, st.player.pawn);
        return { t: st.t, routine: P.routine.length, tasks: P.tasks.map((t) => [t.key, t.who || null]) };
      }),
    bars = () => page.locator('.u2-ahead .u2-lbar').count();
  // 1. nothing is planned, and the plan is put away until its button is tapped
  const p0 = await plan();
  assert.deepStrictEqual([p0.routine, p0.tasks], [0, []], 'an empty plan');
  const shown = () =>
    page.evaluate(() => ['u2Ahead', 'u2Proj'].filter((k) => !document.getElementById(k).hidden).join());
  assert.strictEqual(await shown(), '', 'neither the plan nor the projects are open');
  assert.strictEqual(await page.getAttribute('#u2PlanBtn', 'aria-pressed'), 'false', 'its button says so');
  await shot('1-start.png');
  await tap('#u2PlanBtn');
  assert.strictEqual(await shown(), 'u2Ahead', 'opened by its button');
  assert.strictEqual(await bars(), 0, 'no bar on any lane');
  assert.strictEqual(await page.locator('.u2-ahead .u2-lgap').count(), 0, 'nor a suggestion');
  await shot('2-open.png');
  // 2. what the row that is no person's is, on a tap of its mark
  await tap('.u2-lane.unset .u2-lwho');
  const up = await panels();
  assert(up.length === 1 && /whoever is free/.test(up[0]), `the unassigned row explained: ${JSON.stringify(up)}`);
  await tap('.u2-lane.unset .u2-lwho');
  // 3. the grinding is suggested: planned from the ring of the house, a tap or two in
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
  assert.strictEqual(await page.locator('.u2-ahead .u2-lbar:not(.mine)').count(), 0, 'every bar is of the plan');
  await shot('4-planned.png');
  // 4. its small panel gives way to its card: never two
  await tap('.u2-lbar.mine');
  await tap('.u2-lpop [data-pc]');
  assert.strictEqual((await panels()).length, 1, 'one panel at a time');
  await tap('.u2-lbar.mine'); // the small one again, and shut
  await tap('.u2-lbar.mine');
  assert.strictEqual((await panels()).length, 0, 'and none');
  // 5. dragged at once onto the other member; and back to the unassigned row, where it stays while whoever is free works it (Kim, 28
  // Dec: "A task in the plan panel can't be moved back to unassigned"), a planting too
  const drag = async (i, onto) => {
      const bar = `.u2-lbar.mine[data-i="${i}"]`,
        from = await page.locator(bar).first().boundingBox(),
        lane = await page.locator(`.u2-lane[data-m="${onto}"]`).boundingBox();
      await page.mouse.move(from.x + 8, from.y + 10);
      await page.mouse.down();
      await page.mouse.move(from.x + 30, lane.y + 16, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(500);
      assert.strictEqual(await page.locator(`.u2-lane[data-m="${onto}"] ${bar}`).count(), 1, `task ${i} on ${onto}`);
      assert.strictEqual(await page.locator(bar).count(), 1, `task ${i} on no other lane`);
    },
    other = await page.evaluate(() => {
      const { st } = window.__plan,
        id = st.player.pawn;
      return st.households[st.pawns[id].household].members.find((m) => m !== id);
    });
  await drag(0, other);
  await page.evaluate(() => {
    const { st } = window.__plan,
      S = window.__plan.Sim(),
      id = st.player.pawn,
      { house } = st.farmsteads[st.households[st.pawns[id].household].farmstead],
      far = (t) => Math.hypot(st.w.hx[t] - st.w.hx[house], st.w.hy[t] - st.w.hy[house]);
    const near = [...st.w.hx.keys()].sort((a, b) => far(a) - far(b));
    // on wooded ground, whose trees are felled at once: the game starts in winter, and no field is cleared in frozen ground (Kim, 30 Dec)
    const wooded = (t) => {
      if (S.plan(st, id, 'add', { plant: t }) !== true) return false;
      const k = S.planView(st, id).tasks.findIndex((x) => x.site === t);
      if (S.planView(st, id).tasks[k].step === 'fell') return true;
      S.plan(st, id, 'remove', { i: k });
      return false;
    };
    if (!near.slice(0, 300).some(wooded)) throw new Error('nowhere to plant');
    S.advance(st, 0.1);
    window.__plan.draw();
  });
  await page.waitForSelector('.u2-lbar.mine[data-i="1"]');
  await drag(1, other);
  await page.evaluate(() => {
    for (let h = 0; h < 4; h++) window.__plan.Sim().advance(window.__plan.st, 1);
    window.__plan.draw();
  });
  await page.waitForTimeout(500);
  assert(
    await page.evaluate(() => [...window.__plan.st.jobs.values()].some((j) => j.kind === 'fell' && j.claims.length)),
    'the planting is begun',
  );
  await drag(1, 'u');
  await drag(0, 'u');
  await shot('5-dragged.png');
  assert.deepStrictEqual(errors, [], 'no page errors');
  await browser.close();
  console.log('browser-emptyplan: ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
