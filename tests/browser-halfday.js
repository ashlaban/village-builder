// @suite extended
// A week's plan is made in half working days (Kim, 29 Dec 2026: the work is planned by the season and tuned by the week), in real Chromium
// on a phone's screen: a task dropped on the plan strip's week begins with the morning or the afternoon it is let go on; one dropped on a
// half that already holds work of that person stands behind it, the same day, and nothing else moves; the end of an afternoon is the next
// morning. A day's span still plans by the quarter of an hour. `node tests/browser-halfday.js OUTDIR` also leaves screenshots in OUTDIR.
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
          `${HOOK} window.__plan = { get st() { return st; }, Sim: () => Sim, steps: () => VB['sim/steps'].taskPlan(st, st.player.pawn).steps, draw: () => { ui.aheadHTML = null; redraw('sheet', 'marks', 'plan'); } };`,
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
  const shot = (name) => out && page.screenshot({ path: path.join(out, name) });
  // a felling and a planting for the played pawn, a fishing for the other member: planned by hand, while the game is paused
  const who = await page.evaluate(() => {
    const { st } = window.__plan,
      S = window.__plan.Sim(),
      id = st.player.pawn,
      hh = st.households[st.pawns[id].household],
      { house } = st.farmsteads[hh.farmstead];
    while (S.winterDays(st, house, 0) === 0 && S.cal(st.t).season === 3) S.advance(st, 24); // a field is made once the ground has thawed
    const far = (t) => Math.hypot(st.w.hx[t] - st.w.hx[house], st.w.hy[t] - st.w.hy[house]),
      near = [...st.w.hx.keys()].sort((a, b) => far(a) - far(b)).slice(0, 400),
      other = hh.members.find((m) => m !== id);
    for (const [args, hand] of [
      [(t) => ({ wood: t, n: 3 }), id],
      [(t) => ({ fishing: t, n: 2 }), other],
      [(t) => ({ plant: t }), id],
    ]) {
      if (!near.some((t) => S.plan(st, id, 'add', args(t)) === true)) throw new Error('nowhere for a task');
      const r = S.plan(st, id, 'hand', { i: S.planView(st, id).tasks.length - 1, hand: [hand] });
      if (r !== true) throw new Error(r);
    }
    return { me: id, other };
  });
  await page.locator('#u2PlanBtn').first().tap();
  await page.evaluate(() => window.__plan.draw());
  await page.waitForTimeout(500);
  const D = 24,
    // a task of the plan by its kind: its place, its planned start, its bar's hours as drawn
    task = (kind) =>
      page.evaluate((k) => {
        const { st } = window.__plan,
          P = window.__plan.Sim().planView(st, st.player.pawn),
          i = P.tasks.findIndex((t) => t.kind === k),
          s = window.__plan.steps()[i];
        return { i, start: s.start, who: s.who, day0: Math.floor(st.t / 24), now: st.t };
      }, kind),
    // the bar of `kind` let go with its left edge at share f of the d-th day shown on member m's lane; `hold`: a picture while it hangs
    drag = async (kind, m, d, f, days = 4, hold = null) => {
      const { i } = await task(kind),
        bar = await page.locator(`.u2-lbar.mine[data-i="${i}"]`).first().boundingBox(),
        L = await page.locator(`.u2-lane[data-m="${m}"]`).boundingBox();
      await page.mouse.move(bar.x + 6, bar.y + 10);
      await page.mouse.down();
      await page.mouse.move(L.x + ((d + f) * L.width) / days + 6, L.y + 16, { steps: 8 });
      if (hold) await shot(hold);
      await page.mouse.up();
      await page.waitForTimeout(500);
      return task(kind);
    },
    barOf = (kind) =>
      page.evaluate((k) => {
        const { st } = window.__plan,
          i = window.__plan
            .Sim()
            .planView(st, st.player.pawn)
            .tasks.findIndex((t) => t.kind === k),
          b = document.querySelector(`.u2-ahead .u2-lbar.mine[data-i="${i}"]`).getBoundingClientRect();
        return { left: b.left, right: b.right };
      }, kind),
    lovers = () => page.locator('.u2-ahead .u2-lover').evaluateAll((els) => els.map((e) => e.style.left)),
    were = await lovers(), // before anything is put: the other member mends the fence, the fishing not yet given its hour
    over = async () => (await lovers()).filter((x) => !were.includes(x)).length;
  assert.strictEqual(await page.locator('.u2-ahead .u2-lspan').innerText(), '1w', "a week's span");
  // 1. let go anywhere in a morning: it begins with the morning (the planting out of its way first)
  await drag('plant', who.me, 3, 0.05);
  const fell = await drag('wood', who.me, 1, 0.15, 4, '1-held.png');
  assert.strictEqual(fell.start, (fell.day0 + 1) * D + 6, `the morning of the day after: ${fell.start}`);
  // 2. another of the same person's on the same morning: behind the first, which keeps its hour; no two at the same hours
  const sown = await drag('plant', who.me, 1, 0.05, 4, '2-held.png'),
    a = await barOf('wood'),
    b = await barOf('plant');
  assert.strictEqual((await task('wood')).start, fell.start, 'the first keeps its hour');
  assert(sown.start > fell.start && sown.start < fell.start + 6, `behind it, in the same morning: ${sown.start}`);
  assert(Math.abs(b.left - a.right) < 3, `the second bar begins where the first ends: ${a.right} ${b.left}`);
  assert.strictEqual(await over(), 0, 'no overlap');
  await shot('3-behind.png');
  // 3. past the middle of a morning: the afternoon; past the middle of an afternoon: the next morning
  assert.strictEqual((await drag('plant', who.me, 1, 0.45)).start, (fell.day0 + 1) * D + 12, 'the afternoon');
  assert.strictEqual((await drag('plant', who.me, 1, 0.8)).start, (fell.day0 + 2) * D + 6, 'the next morning');
  assert.strictEqual(
    (await drag('plant', who.me, 3, 0.95)).start,
    (fell.day0 + 3) * D + 12,
    'the last afternoon shown',
  );
  // 4. onto another member's lane: given to that member, on the half it was let go on, behind what that member has there
  const fish0 = await drag('fishing', who.other, 2, 0.02),
    given = await drag('wood', who.other, 2, 0.1);
  assert.strictEqual(fish0.start, (fell.day0 + 2) * D + 6, 'the fishing on a morning');
  assert.deepStrictEqual(given.who, [who.other], 'the felling is the other member’s');
  assert(
    given.start > fish0.start && given.start < (fell.day0 + 2) * D + 18,
    `behind the fishing, that day: ${given.start}`,
  );
  assert.strictEqual(await over(), 0, 'no overlap there either');
  await shot('4-given.png');
  // 5. a day's span plans by the quarter of an hour, as before
  await page.locator('.u2-ahead .u2-lspan').tap();
  await page.waitForTimeout(500);
  assert.strictEqual(await page.locator('.u2-ahead .u2-lspan').innerText(), '1d', "a day's span");
  await page.evaluate(() => {
    const { st } = window.__plan,
      S = window.__plan.Sim(),
      i = S.planView(st, st.player.pawn).tasks.findIndex((t) => t.kind === 'plant');
    S.plan(st, st.player.pawn, 'start', { i, start: st.t + 1 });
    window.__plan.draw();
  });
  await page.waitForTimeout(500);
  const day = await drag('plant', who.me, 0, 9.3 / 24, 1);
  assert.strictEqual(day.start, day.day0 * D + 9.25, `a quarter past nine: ${day.start}`);
  assert.deepStrictEqual(errors, [], 'no page errors');
  await browser.close();
  console.log('browser-halfday: ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
