// @suite extended
// The fields of one crop are one line of the plan (page/ui2crop; Kim, 29 Dec 2026, "Start with one line per crop"), in real Chromium by
// touch on a phone's screen: three fields to sow are one bar of the plan strip, with a mark where each but the last ends, one after another;
// dragged, all are moved, the first begins at the hour and the others follow it; the bar's card lists the fields, and one picked there
// is put earlier, or dragged off the bar to another member alone; a face ticked gives them all, Remove takes them all out; the pins on
// the map open the bar at their field; the Projects panel has the marks too, and moves them in the same order. Fields of another crop are
// a line of their own. `node tests/browser-crops.js OUTDIR` also leaves screenshots in OUTDIR.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '..', 'node_modules/pixi.js/dist/pixi.min.js')),
  out = process.argv[2] || null;
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__work = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__work'), 'page hook exists');
// Spring, the household planned by hand, its three fields barley to sow; in the plan a felling and the sowing of the three, all the played pawn's
const SPRING = `{ const id = played();
  while (Sim.cal(st.t).season !== 0) Sim.advance(st, Sim.DAY);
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
const RUN = '.u2-ahead .u2-lbar.mine[data-is*=" "]';

async function strip(page, { at, plan, tap, drag, frames, shot, G }) {
  const [A, B, C] = G.fields,
    crop = async () => (await plan()).filter((t) => t[0] === 'plant'),
    starts = async () => (await crop()).map((t) => [t[1], t[2] === null ? null : t[2] - G.day * 24]),
    box = (sel) => page.locator(sel).first().boundingBox();
  assert.strictEqual(
    await page.locator('.u2-ahead .u2-lbar.mine').count(),
    2,
    'the felling, and one bar for the three',
  );
  assert.strictEqual(await page.locator(`${RUN} .u2-lcount`).textContent(), '×3');
  assert.strictEqual(await page.locator(`${RUN} .u2-lfend`).count(), 2, 'a mark where the first and the second end');
  assert.strictEqual(await page.locator('.u2-ahead .u2-lover').count(), 0, 'one after another: no overlap');
  assert.match(await page.locator(RUN).getAttribute('aria-label'), /^Plant barley, 3 fields: /);
  await shot('strip.png');
  // the felling let go behind the line stands after all three, not after the first; and the line let go before it stands first
  const kinds = async () => (await plan()).map((t) => t[0]).join(' '),
    wood = '.u2-ahead .u2-lbar.mine:not([data-is*=" "])';
  await drag(wood, G.me, 3.1);
  assert.strictEqual(await kinds(), 'plant plant plant wood');
  assert.strictEqual(await page.locator(`${RUN} .u2-lcount`).textContent(), '×3', 'still one bar');
  await drag(wood, G.me, 0);
  assert.strictEqual(await kinds(), 'wood plant plant plant');
  await drag(RUN, G.me, 1.1);
  await drag(wood, G.me, 2.1);
  await drag(RUN, G.me, 0);
  assert.strictEqual(await kinds(), 'plant plant plant wood', 'by the hour the line begins at, not its middle');
  await drag(wood, G.me, 0);
  assert.strictEqual(await kinds(), 'wood plant plant plant');
  // the whole line, to the next morning: the first has the hour, the others follow it, all in their order
  await drag(RUN, G.me, 1.1);
  assert.deepStrictEqual(await starts(), [
    [A, 30],
    [B, null],
    [C, null],
  ]);
  const L = await box(`.u2-lane[data-m="${G.me}"]`),
    left = (await box(RUN)).x;
  assert.ok(Math.abs(left - (L.x + L.width / 4)) < 3, 'the bar begins there');
  assert.strictEqual(await page.locator('#u2Lpop').isVisible(), false, 'a drag opens no card');
  // its card: the fields, one picked is framed on the bar and put a place earlier; the hour stays the first's
  await tap(RUN);
  await frames();
  const field = page.locator('.u2-lpop [data-hud="lfield"]');
  assert.strictEqual(await field.count(), 3);
  assert.match(await page.locator('.u2-lpop header').textContent(), /Plant barley/);
  await field.nth(2).tap();
  await frames();
  assert.strictEqual(await page.locator(`${RUN} .u2-lfsel`).count(), 1, 'framed on the bar');
  await shot('picked.png');
  for (let k = 0; k < 2; k++) {
    await tap('.u2-lpop [data-hud="lfieldmove"][data-by="-1"]');
    await frames();
  }
  assert.deepStrictEqual(await starts(), [
    [C, 30],
    [A, null],
    [B, null],
  ]);
  assert.ok(await page.locator('.u2-lpop [data-by="-1"]').isDisabled(), 'none before the first');
  // the field picked, dragged along its own line: let go near its place it stays, past the next one's it changes places with it
  const was = await plan();
  await drag('.u2-ahead .u2-lfsel', G.me, 1.2);
  assert.deepStrictEqual(await plan(), was);
  assert.strictEqual(await page.locator(`${RUN} .u2-lfsel`).count(), 1, 'still picked');
  await drag('.u2-ahead .u2-lfsel', G.me, 1.7);
  assert.deepStrictEqual(await starts(), [
    [A, 30],
    [C, null],
    [B, null],
  ]);
  await drag('.u2-ahead .u2-lfsel', G.me, 1.1);
  assert.deepStrictEqual(await plan(), was, 'and back');
  // the field picked, dragged off the bar to another member: it alone; the rest keeps the line's hour
  await drag('.u2-ahead .u2-lfsel', G.other, 1.1, 'off.png');
  assert.deepStrictEqual(
    (await crop()).map((t) => [t[1], t[2] - G.day * 24 > 0 ? t[2] - G.day * 24 : null, t[3]]),
    [
      [C, 30, [G.other]],
      [A, 30, [G.me]],
      [B, null, [G.me]],
    ],
  );
  assert.strictEqual(await page.locator(`${RUN} .u2-lcount`).textContent(), '×2');
  assert.strictEqual(await page.locator(`.u2-lane[data-m="${G.other}"] .u2-lbar.mine`).count(), 1);
  // given back by a drag of its own bar behind them: the line is whole again
  await drag(`.u2-lane[data-m="${G.other}"] .u2-lbar.mine`, G.me, 1.1);
  assert.strictEqual(await page.locator(`${RUN} .u2-lcount`).textContent(), '×3', 'one line again');
  // a face ticked on the card: at all of them; and their pins on the map open the bar at the field
  await tap(RUN);
  await tap('.u2-lpop [data-hud="lhands"]');
  await tap(`.u2-lpop [data-hud="lhand"][data-hand="${G.other}"]`);
  await frames();
  assert.ok(
    (await crop()).every((t) => t[3].length === 2 && t[3].includes(G.other)),
    'both at every field',
  );
  assert.strictEqual(await page.locator(`${RUN}.ghost`).count(), 1, 'a ghost of the one bar on the other lane');
  await at(`ui.lpop = ui.lhands = null; planPinTap(planNow().tasks.findIndex((t) => t.site === ${B})); 1`);
  await frames();
  assert.strictEqual(await at('ui.lfield'), `plant:${B}:`, 'the pin of a field opens the bar at that field');
  await at(`planPinTap(planNow().tasks.findIndex((t) => t.site === ${B})); 1`);
  assert.strictEqual(await at('ui.lpop'), null, 'a second tap shuts it');
  await frames();
  // out of the plan, all
  const before = await plan();
  await tap(RUN);
  await tap('.u2-lpop [data-hud="lcropoff"]');
  await frames();
  assert.deepStrictEqual(await crop(), [], 'all three are out of the plan');
  assert.strictEqual((await plan()).length, before.length - 3, 'and nothing else');
  assert.strictEqual(await page.locator('.u2-ahead .u2-lbar.finished').count(), 0, 'taken out is not finished');
}
async function projects(page, { at, plan, tap, frames, shot, G }) {
  const [A, B, C] = G.fields;
  await at(`for (const x of [${C}, ${A}, ${B}]) playerPlan('add', { plant: x, hand: [played()] }); redraw('all'); 1`);
  await tap('#u2ProjBtn');
  const bar = '.u2-jbar[data-b="crop:barley/sow"]';
  await page.waitForSelector(bar);
  await frames();
  assert.strictEqual(await page.locator(`${bar} .u2-lfend`).count(), 2, 'the marks on its bar in Projects');
  await shot('projects.png');
  await at(`projMove('crop:barley/sow', { start: ${(G.day + 2) * 24 + 6} }); 1`);
  await frames();
  assert.deepStrictEqual(
    (await plan()).filter((t) => t[0] === 'plant').map((t) => t.slice(1, 3)),
    [
      [C, (G.day + 2) * 24 + 6],
      [A, null],
      [B, null],
    ],
    'moved there, they keep their order and follow the first',
  );
  await at(`projOpen(false); projSay(null); ui.planOff = false; redraw('all'); 1`);
  await frames();
  assert.strictEqual(await page.locator(`${RUN} .u2-lcount`).textContent(), '×3', 'one bar on the strip');
  // a field of another crop is a line of its own
  await at(`playedHouse().f.fields.find((x) => x.tile === ${B}).crop = 'rye'; ui.aheadHTML = null; redraw('all'); 1`);
  await frames();
  assert.deepStrictEqual(
    await page.evaluate(() => [...document.querySelectorAll('.u2-ahead .u2-lbar.mine')].map((b) => b.dataset.is)),
    ['0', '1 2', '3'],
    'the felling, the barley, the rye',
  );
}
// Their work posted and one under way, the fields taken out of the plan and planned anew are to do, not done (Kim, 30 Dec 2026: the bar was
// dark, as all done)
async function anew(page, { at, tap, frames, G }) {
  const add = `for (const x of ${JSON.stringify(G.fields)}) playerPlan('add', { plant: x, hand: [played()] }); redraw('all'); 1`,
    out = `for (let i = planNow().tasks.length; i--; ) playerPlan('remove', { i }); redraw('all'); 1`;
  await at(`playedHouse().f.fields.forEach((x) => (x.crop = 'barley')); 1`);
  await at(out);
  await at(add);
  await frames();
  for (let k = 0; k < 6; k++) await at(`Sim.advance(st, 10); redraw('all'); 1`);
  await frames();
  const posted = `planNow().tasks.filter((t) => t.kind === 'plant' && st.jobs.has(t.key)).length`;
  assert.ok((await at(posted)) > 1, 'their jobs are posted');
  await tap(RUN);
  await tap('.u2-lpop [data-hud="lcropoff"]');
  await frames();
  assert.strictEqual(await page.locator('.u2-ahead .u2-lbar.finished').count(), 0, 'taken out is not finished');
  await at(add);
  await frames();
  const done = JSON.parse(await at(`JSON.stringify([...ui.lanePins.map.values()].map((p) => p.frac))`));
  assert.ok(done.length === 3 && done.every((x) => x < 0.5), `none of them is done: ${done}`);
}
(async () => {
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
      shot = async (name) => out && page.screenshot({ path: path.join(out, name) }),
      plan = async () =>
        JSON.parse(
          await at(
            `JSON.stringify(VB['sim/steps'].taskPlan(st, played()).steps.map((s) => [s.what.goal.kind, s.what.goal.site, s.start ?? null, s.who]))`,
          ),
        );
    await at('setSpeed(0); stopIntro(); 1');
    await dismissLife(page);
    const G = JSON.parse(await at(SPRING));
    assert.strictEqual(G.fields.length, 3, 'three fields');
    await frames();
    const cdp = await page.context().newCDPSession(page),
      touch = (type, x, y) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }),
      // the bar (or the field framed on it) at `sel` taken by its left end and let go with that end `days` along member m's lane
      drag = async (sel, m, days, hold = null) => {
        const b = await page.locator(sel).first().boundingBox(),
          L = await page.locator(`.u2-lane[data-m="${m}"]`).boundingBox(),
          [x, y] = [b.x + 10, b.y + b.height / 2],
          [dx, dy] = [L.x + (days * L.width) / 4 - b.x, L.y + 16 - y];
        await touch('touchStart', x, y);
        for (let k = 1; k <= 6; k++) await touch('touchMove', x + (dx * k) / 6, y + (dy * k) / 6);
        if (hold) await shot(hold);
        await touch('touchEnd');
        await frames();
      },
      T = { at, plan, tap, drag, frames, shot, G };
    await strip(page, T);
    await projects(page, T);
    await anew(page, T);
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log('browser-crops: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
