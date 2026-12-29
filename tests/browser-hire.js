// @suite extended
// A neighbour asks to hire a member of the played household (sim/hireahead), in real Chromium on a phone's screen: the ask says who, which
// day, how long and for what; a yes stands on that member's lane of the plan. `node tests/browser-hire.js OUTDIR` leaves screenshots there.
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
      { house } = st.farmsteads[hh.farmstead],
      far = (t) => Math.hypot(st.w.hx[t] - st.w.hx[house], st.w.hy[t] - st.w.hy[house]),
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
  // a neighbour asks for the other member, a day ahead
  const asked = await page.evaluate(({ me, other }) => {
    const { st } = window.__plan,
      hirer = st.households.find((h) => !h.dissolved && h.id !== st.pawns[me].household && h.holder !== null);
    const r = VB['sim/commands'].issue(st, {
      actor: hirer.holder,
      verb: 'offer',
      target: me,
      args: {
        basis: 'hire',
        gives: { good: 'grain', n: 3, rate: 0.375 },
        wants: { pawn: other, day: Math.floor(st.t / 24) + 1, work: 'field', hours: 8, walk: 1 },
      },
      source: 'pawn',
    });
    window.__plan.draw();
    return { r, name: st.pawns[other].given, from: st.pawns[hirer.holder].given };
  }, who);
  assert.strictEqual(asked.r, true);
  await page.evaluate(() => document.querySelector('#u2PlanBtn').click());
  await page.waitForSelector('#u2Acol .u2-oface', { timeout: 20000 });
  await page.locator('#u2Acol .u2-yalert:has(.u2-oface)').first().click();
  await page.waitForSelector('.u2-opanel');
  const text = await page.textContent('.u2-opanel');
  assert(text.includes(`would hire ${asked.name} for a day`) && /Tomorrow, 8 hours of work/.test(text), text);
  await shot('1-ask.png');
  await page.click('.u2-oacts [data-yes="1"]');
  await page.evaluate(() => document.querySelector('#u2PlanBtn').click());
  const bar = page.locator(`.u2-lane[data-m="${who.other}"] [aria-label="${asked.name}: Work for another farm"]`);
  await bar.waitFor();
  await page.waitForTimeout(600);
  await shot('2-plan.png');
  await bar.click();
  await page.getByText('own work waits').waitFor();
  await shot('3-bar.png');
  assert.deepStrictEqual(errors, []);
  await browser.close();
  console.log('browser-hire: ok');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
