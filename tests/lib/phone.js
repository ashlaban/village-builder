// A game on a phone's screen by touch, for the browser tests of the plan strip (tests/browser-crops.js, browser-pieces.js): the page built and
// opened, `run(page, {at (a script run in the page), tap, drag, slide, frames, shot, plan})`, then no page error allowed.
const { builtPage, routeAssets, dismissLife } = require('./page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./browser');
const HOOK = 'let st = null,\n';
async function onPhone(name, out, run) {
  const pixi = fs.readFileSync(path.join(__dirname, '../..', 'node_modules/pixi.js/dist/pixi.min.js')),
    html = browserHTML(builtPage().replace(HOOK, 'window.__work = (s) => eval(s);\n' + HOOK));
  assert(html.includes('window.__work'), 'page hook exists');
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 664 },
        deviceScaleFactor: out ? 2 : 1,
        isMobile: true,
        hasTouch: true,
      }),
      errors = [];
    page.setDefaultTimeout(30000);
    page.on('pageerror', (e) => errors.push(e.stack || e.message));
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
      frames = async () => {
        await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
        await page.waitForTimeout(350); // a tap within 300 ms of a drag is the drag's own click
      },
      tap = (sel) => page.locator(sel).first().tap(),
      shot = async (file) => out && page.screenshot({ path: path.join(out, file) }),
      // the plan's tasks: [kind, tile, the hour given or null, its people, how many patches or null]
      plan = async () =>
        JSON.parse(
          await at(
            `JSON.stringify(VB['sim/steps'].taskPlan(st, played()).steps.map(({ what: { goal: g }, start, who }) => [g.kind, g.site, start ?? null, who, g.n ?? null]))`,
          ),
        );
    await at('setSpeed(0); stopIntro(); 1');
    await dismissLife(page);
    const cdp = await page.context().newCDPSession(page),
      touch = (type, x, y) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }),
      // a finger from (x, y) by (dx, dy) in six moves, sent at once: how long it is down (a tap or a drag) is not the machine's speed
      slide = async (x, y, dx, dy, hold = null) => {
        const sent = [touch('touchStart', x, y)];
        for (let k = 1; k <= 6; k++) sent.push(touch('touchMove', x + (dx * k) / 6, y + (dy * k) / 6));
        if (hold) (await Promise.all(sent), await shot(hold));
        await Promise.all([...sent, touch('touchEnd')]);
        await frames();
      },
      // the bar (or the field framed on it) at `sel` taken by its left end and let go with that end `days` along member m's lane
      drag = async (sel, m, days, hold = null) => {
        const b = await page.locator(sel).first().boundingBox(),
          L = await page.locator(`.u2-lane[data-m="${m}"]`).boundingBox(),
          y = b.y + b.height / 2;
        await slide(b.x + 10, y, L.x + (days * L.width) / 4 - b.x, L.y + 16 - y, hold);
      };
    await run(page, { at, plan, tap, drag, slide, frames, shot });
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log(`${name}: ok`);
  } finally {
    await browser.close();
  }
}
// Spring, the household planned by hand, its three fields barley to sow; in the plan a felling and the sowing of the three, all the played pawn's
const SPRING = `{ const id = played();
  while (Sim.cal(st.t).season !== 0) Sim.advance(st, Sim.DAY);
  playedHouse().hh.manure = 0; // no dung to cart before the ploughing (sim/soil dungWanted): the bars are the ploughing's alone
  const { f } = playedHouse(), far = (t) => Math.hypot(w.hx[t] - w.hx[f.house], w.hy[t] - w.hy[f.house]);
  Sim.setAuto(st, id, false);
  playerPlan('sleep', SLEEP_HOURS);
  for (const x of f.fields) Object.assign(x, { crop: 'barley', stage: 'stubble' });
  for (let i = VB['sim/steps'].taskPlan(st, id).tasks.length; i--; ) playerPlan('remove', { i });
  [...Array(w.N).keys()].sort((a, b) => far(a) - far(b)).some((t) => playerPlan('add', { wood: t, n: 3 }) === true);
  for (const x of f.fields) playerPlan('add', { plant: x.tile });
  for (let i = 0; i < 4; i++) playerPlan('hand', { i, hand: [id] });
  ui.slip = null; ui.planOff = false; ui.aheadHTML = null; redraw('all');
  JSON.stringify({ fields: f.fields.map((x) => x.tile), me: id, other: playedHouse().hh.members.find((m) => m !== id), day: Math.floor(st.t / 24) }); }`;
module.exports = { onPhone, SPRING };
