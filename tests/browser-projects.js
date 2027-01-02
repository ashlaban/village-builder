// @suite extended
// The Projects panel on a phone (page/ui2proj; Kim, 28 Dec 2026), in real Chromium by touch: the most urgent project first, a row unfolds in
// place and says why, the timeline scrolls sideways under names that stand still, the next deadline waits at the edge, Show folds the
// panel and rings the tiles, one of the Plan and Projects buttons is lit, a begun workshop can be put in the plan, and the head's roles
// say what the farm lacks. The view shown is the test's own (sim/projectview is tested in tests/projectview.js).
// `node tests/browser-projects.js OUTDIR` also leaves screenshots in OUTDIR.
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
// The test's view: haymaking late and on the days of the barley harvest, its deadline in sight; the barley's own far off; digging, free
const VIEW = `{
  const { id, hh, f } = playedHouse(), D = Sim.DAY, y0 = Math.floor(st.t / D) * D - 2 * D, crew = hh.members.slice(0, 2),
    at = (d) => y0 + d * D,
    step = (label, kind, a, b, close, what, meets) => ({ id: label, tasks: [], open: false, kind, label, hours: 20, start: at(a), end: at(b), crew, wait: null, planned: false,
      win: close === null ? null : { open: at(0), close: at(close), what }, late: close !== null && b > close, meets, clash: meets.length > 0,
      count: null, takes: null, cuts: null }),
    met = (key, label) => [{ key, label, who: crew, from: at(3), to: at(5) }],
    project = (key, kind, name, icon, s, spare) => ({ key, kind, name, crop: kind === 'crop' ? name : null, icon, fields: [],
      tiles: [f.house], steps: [s], spare }),
    load = Object.fromEntries(hh.members.map((m) => [m, Array.from({ length: 48 }, (_, d) => (crew.includes(m) && d === 3 ? 17 : 0))]));
  const v = { y0, yEnd: at(48), days: 48, free: 12, hands: hh.members, load, today: st.t, season: 2, byHand: true,
    goods: Sim.projectsView(st, id).goods, roles: Sim.projectsView(st, id).roles, needs: Sim.projectsView(st, id).needs,
    weeks: Array.from({ length: 12 }, (_, k) => ({ taken: k === 1 ? 9 : k === 2 ? 3 : 0, free: k ? 8 : 0, owed: k === 1 ? 1 : 0, holy: 0 })), projects: [
    project('work:dig', 'work', 'dig', 'dig', step('dig', 'dig', 6, 7, null, '', []), null),
    project('crop:barley', 'crop', 'barley', 'barley', step('harvest', 'reap', 3, 9, 30, 'frost', met('hay', 'hay')), 21),
    project('hay', 'hay', 'haymaking', 'hay', step('hay', 'mow', 3, 5, 4, 'end of haymaking', met('crop:barley', 'harvest')), -1),
  ] };
  window.__real = Sim.projectsView;
  window.__view = v;
  Sim.projectsView = () => v;
  crew.length; }`;
// The bars dragged by touch, on the game's own view and plan: two fellings of the head's, one after the other
async function dragged(page, { at, tap, box, frames, shot }) {
  const cdp = await page.context().newCDPSession(page),
    touch = (type, x, y) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] }),
    bar = (i) => `.u2-jbar[data-b="${ids[i]}"]`,
    // bar i taken by `days` and held; `let go` ends it
    hold = async (i, days) => {
      const b = await box(bar(i)),
        x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      await touch('touchStart', x, y);
      for (let k = 1; k <= 6; k++) await touch('touchMove', x + (days * 26 * k) / 6, y);
      await frames();
    },
    letGo = async () => {
      await touch('touchEnd');
      await frames();
    },
    plan = () =>
      at(
        `JSON.stringify(VB['sim/steps'].taskPlan(st, played()).steps.map((s) => [s.what.goal, s.start ?? null, s.who]))`,
      ),
    head = () => page.locator('.u2-jhead').textContent();
  const ids = JSON.parse(
    await at(`{ Sim.projectsView = window.__real; const id = played(); Sim.setAuto(st, id, false);
      for (let i = VB['sim/steps'].taskPlan(st, id).tasks.length; i--; ) playerPlan('remove', { i });
      const at = [];
      for (let i = 0; i < w.N && at.length < 2; i++) if (playerPlan('add', { wood: i, n: 12, hand: id }) === true) at.push(i);
      redraw('all'); JSON.stringify(at.map((i) => 'wood:' + i)); }`),
  );
  assert.strictEqual(ids.length, 2, 'two woods to fell in');
  await tap('#u2ProjBtn');
  await page.waitForSelector(bar(1));
  await frames();
  assert.strictEqual(await page.locator('.u2-jname[data-k="wood"] b').textContent(), 'Wood');
  const first = await plan(),
    x0 = (await box(bar(0))).x,
    x1 = (await box(bar(1))).x;
  assert.ok(x1 > x0 + 20, 'one after the other');
  assert.strictEqual(await page.locator(`${bar(0)}.clash, ${bar(1)}.clash`).count(), 0, 'and no clash');
  // the second taken back onto the first's days: red while held, and the plan not touched until it is let go
  await hold(1, -(x1 - x0) / 26);
  assert.match(await page.locator('.u2-jbub').textContent(), /busy/, 'the bubble says who is busy');
  assert.strictEqual(await plan(), first, 'a held bar changes nothing');
  await shot('held.png');
  await letGo();
  assert.match(await head(), /clash/, 'the head says what the move caused');
  assert.notStrictEqual(await plan(), first, 'the plan is changed');
  assert.ok(Math.abs((await box(bar(0))).x - x0) < 2, 'the other bar stays where it was');
  await tap('.u2-jundo');
  await frames();
  assert.strictEqual(await plan(), first, 'undone');
  // again, and then dragged clear of it: solved, and clearly so
  await hold(1, -(x1 - x0) / 26);
  await letGo();
  await hold(1, 6);
  assert.match(await page.locator('.u2-jbub.ok').textContent(), /✓/, 'the bubble says it fits');
  await letGo();
  assert.match(await head(), /no longer clash/, 'the head says what the move solved');
  assert.strictEqual(await page.locator('.u2-jrow.done .u2-jtick').count(), 1, 'its row has the tick');
  await shot('solved.png');
  // its people: a face tapped joins it, tapped again leaves it, and the last one stays
  await tap('.u2-jname[data-k="wood"]');
  await page.waitForSelector('.u2-jcrew button');
  const face = (on) => `li:has([data-s="${ids[1]}"]) .u2-jcrew button[aria-pressed="${on}"]`;
  await tap(face(false));
  await frames();
  assert.strictEqual(await page.locator(face(true)).count(), 2, 'two at it');
  await tap(face(true));
  await frames();
  await tap(face(true));
  await frames();
  assert.strictEqual(await page.locator(face(true)).count(), 1, 'the last one stays');
  await shot('people.png');
}
// Firewood added from the panel at a place tapped on the map, its amount changed, taken off again: the plan follows, each undone
// The alerts are the bonde's rows (Kim, 28 Dec 2026): as urgent as the row, their button opens it, and no mark lies on a wood by the neighbour's
async function alerted(page, { at, tap, frames }) {
  const now = async () => {
    await at('alertsStale(); 1');
    return JSON.parse(
      await at(`{ const { hh, f } = playedHouse(), v = Sim.projectsView(st, played());
        JSON.stringify({ needs: v.needs, has: alertsNow(hh, f).map((a) => [a.k, a.level]), fix: alertsNow(hh, f).flatMap(fixesOf).map((x) => x.hud) }); }`),
    );
  };
  await at(`{ const { hh } = playedHouse(), id = played(); Sim.setAuto(st, id, false);
    for (let i = VB['sim/steps'].taskPlan(st, id).tasks.length; i--; ) playerPlan('remove', { i });
    window.__fields = playedHouse().f.fields; playedHouse().f.fields = []; hh.goods.wood = 5; hh.goods.timber = 0; projOpen(false); 1; }`);
  const { needs, has, fix } = await now(),
    level = { ok: undefined, tight: 1, red: 2 };
  assert.notStrictEqual(needs.fields, 'ok', 'no field at all');
  assert.notStrictEqual(needs.fuel, 'ok', 'firewood runs out');
  assert.strictEqual(Object.fromEntries(has).fields, level[needs.fields]);
  assert.strictEqual(Object.fromEntries(has).fire, level[needs.fuel]);
  assert.ok(!fix.includes('fell'), 'the wood to fell in is the player’s choice');
  for (const [k, sel] of [
    ['fields', 'role:fields'],
    ['fire', 'role:fuel'],
  ]) {
    await at(`projOpen(false); ui.yinfo = 'alert-${k}'; redraw('all'); 1`);
    await tap('.u2-acell.open .u2-ygo');
    await frames();
    assert.strictEqual(await at('ui.proj.sel'), sel, `${k}: its row unfolded`);
    assert.strictEqual(await page.locator('.u2-jfacts').count(), 1);
  }
  await at(`playedHouse().f.fields = window.__fields; projOpen(false); alertsStale(); 1`);
}
async function added(page, { at, tap, box, frames, shot }) {
  const text = (sel) => page.locator(sel).first().textContent(),
    plan = () =>
      at(
        `JSON.stringify(VB['sim/steps'].taskPlan(st, played()).steps.map((s) => [s.what.goal, s.start ?? null, s.who]))`,
      );
  await at(`for (let i = VB['sim/steps'].taskPlan(st, played()).tasks.length; i--; ) playerPlan('remove', { i });
    { const { hh } = playedHouse(); hh.goods.wood = 9; hh.goods.timber = 0; } projOpen(false); redraw('all'); 1`);
  await tap('#u2ProjBtn');
  await page.waitForSelector('.u2-jrow.good.pin.bad[data-good="fuel"]'); // it runs out this winter: in sight at the foot
  await frames();
  assert.match(await text('.u2-jrow[data-good="fuel"] .u2-jchip.red'), /^to (autumn|winter) \d+$/, 'and says when');
  assert.strictEqual(await page.locator('.u2-jrow[data-good="fuel"] .u2-jout').count(), 1, 'the empty days red');
  await shot('store.png');
  const empty = await plan();
  // the roles (page/ui2projrole): what the farm lacks is said before anything is planned, and a row leads to the choice of a place alone
  assert.deepStrictEqual(await page.locator('.u2-jrole b').allTextContents(), ['Bonde', 'Timmerman']);
  assert.match(await text('.u2-jrow[data-role="fields"] .u2-jchip'), /^\d+ of \d+$/);
  await tap('.u2-jrow[data-role="build"] .u2-jname');
  assert.ok((await page.locator('.u2-jcans span').count()) > 0, 'what can be built, by name');
  await tap('.u2-jrow[data-good="fuel"] .u2-jname');
  assert.match(await text('.u2-jfacts'), /Burnt.*a year.*At home.*One tree.*Empty/);
  await shot('roles.png');
  await tap('.u2-jmore [data-hud="projadd"]');
  await page.waitForSelector('.u2-jback');
  assert.match(await text('.u2-jback'), /Firewood: tap a gold hex/);
  await tap('.u2-jback');
  await frames();
  assert.strictEqual(await plan(), empty, 'nothing planned for the player');
  await tap('.u2-jplus');
  await frames();
  await shot('add.png');
  // every kind of work offered knows its places
  for (const k of ['timber', 'field', 'hay', 'fish', 'hunt', 'dig'])
    assert.ok((await at(`projPlaces('${k}') instanceof Set ? 1 : 0`)) === 1, `${k}: its places`);
  await tap('[data-hud="projadd"][data-k="fire"]');
  await page.waitForSelector('.u2-jback');
  await frames();
  assert.match(await text('.u2-jback'), /tap a gold hex/);
  assert.ok((await box('#u2Proj')).height < 60, 'the map is free');
  assert.ok((await at('projG.context.instructions.length')) > 0, 'its places are marked');
  await shot('pick.png');
  const [x, y, clear] = await at(`(() => { const r = stage.getBoundingClientRect(),
      on = (i) => [r.left + r.width / 2 + (w.hx[i] - cam.x) * cam.z, r.top + r.height / 2 + (w.hy[i] - cam.y) * cam.z],
      open = ([a, b]) => { const e = document.elementFromPoint(a, b); return !!e && !e.closest('#u2 button, #u2Proj'); },
      all = [...ui.proj.pick.tiles].map(on), house = on(playedHouse().f.house);
    return [...(all.find(open) || all[0]), house]; })()`);
  await page.touchscreen.tap(...clear); // no gold hex: nothing happens
  await frames();
  assert.strictEqual(await plan(), empty, 'only a gold hex takes it');
  await page.touchscreen.tap(x, y);
  await page.waitForSelector('.u2-jamt');
  await frames();
  assert.match(await text('.u2-jhead.won'), /✓ Firewood lasts the winter/, 'solved, and said so');
  const tasks = JSON.parse(await plan());
  assert.deepStrictEqual(tasks.map((t) => t[0].kind).sort(), ['firewood', 'wood'], 'felled, and cut');
  assert.match(await text('.u2-jmore p'), /Makes 9 firewood/);
  const reserved = async () => JSON.parse(await plan()).find((t) => t[0].kind === 'firewood')[0].n;
  assert.strictEqual(await reserved(), 9, 'the timber of the three trees is reserved for the cutting');
  assert.match(await text('.u2-jamt b'), /^3 trees$/);
  assert.strictEqual(await page.locator('.u2-jrow.good.bad').count(), 0, 'the store row is red no more');
  await shot('added.png');
  await tap('.u2-jamt button');
  await frames();
  assert.match(await text('.u2-jname[data-k="wood"] .u2-jchip'), /too little/, 'two trees do not last the winter');
  assert.match(await text('.u2-jhead.new'), /Firewood runs out on winter day/);
  await shot('few.png');
  for (let k = 0; k < 18; k++) await tap('.u2-jamt button:last-of-type');
  await frames();
  assert.match(await text('.u2-jamt b'), /^20 trees$/);
  assert.ok(await page.locator('.u2-jamt button').last().isDisabled(), 'no more of one felling');
  assert.match(await text('.u2-jmore p'), /Makes 60 firewood/);
  assert.strictEqual(await reserved(), 60, 'more trees, more reserved');
  await shot('enough.png');
  const twenty = await plan();
  // timber home beside what is felled is not the cutting's, and does not keep its amount from following the trees
  await at(`playedHouse().hh.goods.timber = 5; redraw('all'); 1`);
  await tap('.u2-jamt button');
  await frames();
  assert.strictEqual(await reserved(), 57, 'a tree fewer, three fewer reserved');
  await tap('.u2-jundo');
  await frames();
  await at(`playedHouse().hh.goods.timber = 0; redraw('all'); 1`);
  await frames();
  assert.strictEqual(await plan(), twenty, 'undone');
  // a field sown on new ground is laid too, clear of the work of those who sow it, and leaves with its undoing
  const field = JSON.parse(
    await at(`{ const was = projTroubles(Sim.projectsView(st, played())).size, [i] = projPlaces('field'); projPut('field', i);
      const v = Sim.projectsView(st, played()), s = projSteps(v).find((x) => x.tasks.some((y) => y.task.plant === i));
      JSON.stringify({ set: s.tasks.find((y) => y.task.plant === i).set, clash: s.meets.length, more: projTroubles(v).size - was }); }`),
  );
  assert.deepStrictEqual(field, { set: true, clash: 0, more: 0 }, 'laid on free days');
  await frames();
  await tap('.u2-jundo');
  await frames();
  assert.strictEqual(await plan(), twenty, 'undone');
  await tap('.u2-jname[data-k="wood"]');
  await page.waitForSelector('.u2-joff');
  await tap('.u2-joff');
  await frames();
  assert.strictEqual(await plan(), empty, 'off the plan');
  await tap('.u2-jundo');
  await frames();
  assert.strictEqual(await plan(), twenty, 'and back');
  // Cut firewood on the house's ring with no timber home (Kim, 30 Dec 2026): the same picking, Cancel back to the map
  await tap('.u2-joff');
  await frames();
  assert.strictEqual(await plan(), empty, 'off again');
  const cut = async () => {
    await page.waitForTimeout(500); // a tap right after a panel shut presses nothing (page/ui2hud)
    await at(
      `projOpen(false); centreOn(playedHouse().f.house); ui.at = playedHouse().f.house; ui.ring = null; redraw('all'); 1`,
    );
    await frames();
    await tap('[data-hud="ringgrp"][data-slot="home"]');
    await tap('[data-hud="cutpick"]');
    assert.ok(await at('!ui.proj.on'), 'the first tap only names it');
    await tap('[data-hud="cutpick"]');
    await page.waitForSelector('.u2-jback');
    await frames();
  };
  await cut();
  assert.match(await text('.u2-jback'), /Firewood: tap a gold hex/);
  await tap('[data-hud="projback"]');
  await frames();
  assert.ok(
    await at(`!ui.proj.on && !ui.proj.pick && document.getElementById('u2Proj').hidden`),
    'cancelled to the map',
  );
  assert.strictEqual(await plan(), empty, 'and nothing planned');
  await cut();
  await at(`projTap([...ui.proj.pick.tiles][0]); redraw('all'); 1`);
  await frames();
  const both = JSON.parse(await plan()).map((t) => t[0].kind);
  assert.deepStrictEqual(both.sort(), ['firewood', 'wood'], 'felled, and cut');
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
    page.setDefaultTimeout(90000);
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
      tap = (sel) => page.locator(sel).first().tap(),
      box = (sel) => page.locator(sel).first().boundingBox(),
      frames = () => page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))),
      shot = async (name) => out && page.screenshot({ path: path.join(out, name) }),
      lit = () => at(`[u2.planbtn, u2.projbtn].map((b) => b.getAttribute('aria-pressed')).join()`);
    assert.strictEqual(await at(`setSpeed(0); stopIntro(); ${VIEW}`), 2, 'two hands at work');
    await dismissLife(page);
    assert.strictEqual(await lit(), 'false,false', 'a new game starts with both put away');
    await tap('#u2PlanBtn');
    await frames();
    assert.strictEqual(await lit(), 'true,false', 'who goes where is shown');
    await tap('#u2ProjBtn');
    await page.waitForSelector('.u2-jrow [data-k="hay"]');
    await frames();
    assert.strictEqual(await lit(), 'false,true', 'the Projects button alone is lit');
    const names = await page.locator('.u2-jrow:not(.good, .role, .axis) .u2-jname[data-k] b').allTextContents();
    assert.deepStrictEqual(names, ['Haymaking', 'Barley', 'Digging'], 'the most urgent first');
    assert.strictEqual(await page.locator('.u2-jhead .u2-jchip').textContent(), '2 to solve', 'one late, one clash');
    assert.strictEqual(await page.locator('.u2-jrow.hand').count(), 2, 'only the hands wanted for too much');
    // the hands of each game week (Kim, 29 Dec 2026), in the row of the days: the days of work planned of the days there are, none for a week
    // gone by, red where there is more work than days; its chip is the rest of the season; a tap says what the numbers are
    assert.strictEqual(await page.locator('.u2-jrow.axis .u2-jwk').count(), 11, 'a number each game week to come');
    assert.deepStrictEqual(
      await page.locator('.u2-jrow.axis .u2-jwk.red').allTextContents(),
      ['9 of 8'],
      'one overfull',
    );
    assert.strictEqual(await page.locator('.u2-jrow.axis .u2-jchip.red').textContent(), '12 of 16', 'the season it is');
    await tap('.u2-jrow.axis .u2-jname');
    await page.waitForSelector('.u2-jmore');
    assert.match(
      await page.locator('.u2-jmore').textContent(),
      /One person working one day is 1.*People\s*6.*Owed outside\s*1/s,
    );
    await tap('.u2-jrow.axis .u2-jname');
    await frames();
    assert.strictEqual(await page.locator('.u2-jmore').count(), 0, 'and folds again');
    // a week of a later season overfull: its own number is red and the row is marked, the chip of the season it is stays as its weeks are
    const later = (a, b) => at(`{ const w = window.__view.weeks; w[1].taken = ${a}; w[5].taken = ${b}; 0; }`);
    await later(3, 9);
    await tap('.u2-jrow.axis .u2-jname');
    await page.waitForSelector('.u2-jmore');
    assert.deepStrictEqual(
      [
        await page.locator('.u2-jrow.axis .u2-jwk.red').allTextContents(),
        await page.locator('.u2-jrow.axis.bad').count(),
        await page.locator('.u2-jrow.axis .u2-jchip').textContent(),
        await page.locator('.u2-jrow.axis .u2-jchip.red').count(),
      ],
      [['9 of 8'], 1, '6 of 16', 0],
      'a later season overfull does not redden the chip of this one',
    );
    await later(9, 0);
    await tap('.u2-jrow.axis .u2-jname');
    await frames();
    await shot('list.png');
    // the panel stands inside the screen, clear of the corner buttons; every bar can be seen and its row tapped
    const panel = await box('#u2Proj'),
      corner = await box('#u2ProjBtn');
    assert.ok(panel.x >= 0 && panel.x + panel.width <= 390 && panel.y + panel.height <= corner.y, 'the panel fits');
    assert.ok((await box('.u2-jbar')).width >= 24, 'a bar shows its icon');
    // the frost is weeks away: its name waits at the right edge, and the haymaking's stands on its day
    const frost = await box('.u2-jrow:has([data-k="crop:barley"]) .u2-jflag em');
    assert.ok(Math.abs(frost.x + frost.width - (panel.x + panel.width)) < 4, 'the next deadline waits at the edge');
    // a tap unfolds the row where it is and says why
    const before = (await box('.u2-jname[data-k="hay"]')).y;
    await tap('.u2-jname[data-k="hay"]');
    await page.waitForSelector('.u2-jmore');
    await frames();
    assert.ok(Math.abs((await box('.u2-jname[data-k="hay"]')).y - before) < 1, 'the tapped row stays where it is');
    const why = await page.locator('.u2-jmore p').textContent();
    assert.match(why, /can’t do both haymaking and\s+the barley harvest on the same days/);
    assert.match(why, /1 day too late: haymaking ends before it is done/);
    assert.ok((await page.locator('.u2-jbusy').count()) >= 1, 'the days its people are busy elsewhere are shaded');
    await shot('unfolded.png');
    // the year scrolls sideways; the names, and what is unfolded, stand still; the game's redraw keeps the place
    await page.evaluate(() => (document.querySelector('.u2-jscroll').scrollLeft = 500));
    await at(`redraw('plan', 'proj')`);
    await frames();
    assert.strictEqual(await page.evaluate(() => document.querySelector('.u2-jscroll').scrollLeft), 500);
    assert.ok(Math.abs((await box('.u2-jname[data-k="hay"]')).x - panel.x) < 3, 'the name stands still');
    assert.ok(Math.abs((await box('.u2-jmore')).x - panel.x) < 3, 'and what it unfolds');
    // Show: the panel folds to one line and the project's tiles are ringed; back to the list as it was
    await tap('[data-hud="projshow"]');
    await page.waitForSelector('.u2-jback');
    await frames();
    assert.ok((await box('#u2Proj')).height < 60, 'the map is free');
    assert.ok((await at('projG.context.instructions.length')) > 0, 'its tiles are ringed');
    await shot('map.png');
    // another farm's work under the same name (another pawn played): its own tiles are ringed
    const was = await at('JSON.stringify(ui.proj.shown.tiles)');
    await at(
      `Sim.projectsView().projects.find((P) => P.key === 'hay').tiles = [playedHouse().f.house + 1]; redraw('plan', 'proj')`,
    );
    await frames();
    assert.notStrictEqual(await at('JSON.stringify(ui.proj.shown.tiles)'), was, 'the tiles follow the work');
    assert.ok(await at(`U2_DRAWN.get('projmark').includes('|' + ui.proj.shown.tiles + '|')`), 'and so do the rings');
    await tap('[data-hud="projback"]');
    await page.waitForSelector('.u2-jmore');
    await frames();
    assert.strictEqual(await at('projG.context.instructions.length'), 0, 'the rings are gone');
    // the Plan button puts who goes where in its place, the Projects button brings the panel back, and closes it to the bare map
    await tap('#u2PlanBtn');
    await page.waitForFunction(() => document.getElementById('u2Proj').hidden);
    assert.strictEqual(await lit(), 'true,false');
    await tap('#u2ProjBtn');
    await page.waitForSelector('.u2-jrow [data-k="hay"]');
    assert.strictEqual(
      await page.locator('#u2Proj [data-hud="projects"]').count(),
      0,
      'no way out of its own on the panel',
    );
    await tap('#u2ProjBtn');
    await page.waitForFunction(() => document.getElementById('u2Proj').hidden);
    assert.strictEqual(await lit(), 'false,false');
    // a workshop begun that is in nobody's plan says so, and its button puts its work there (VB-2415)
    await at(`{ const v = Sim.projectsView(), dig = v.projects.find((P) => P.key === 'work:dig');
      v.projects.push({ ...dig, key: 'shop:1', kind: 'shop', name: 'smithy', icon: 'build', todo: 'raisestage:f1' });
      window.__added = []; window.__plan = Sim.plan; Sim.plan = (...a) => (window.__added.push(a), true); redraw('plan', 'proj'); }`);
    await tap('#u2ProjBtn');
    await tap('.u2-jname[data-k="shop:1"]');
    await page.waitForSelector('.u2-jmore [data-hud="planadd"]');
    assert.match(await page.locator('.u2-jmore').textContent(), /Nobody works at it yet: it is not in the plan/);
    await page.locator('.u2-jmore [data-hud="planadd"]').scrollIntoViewIfNeeded();
    await tap('.u2-jmore [data-hud="planadd"]');
    assert.match(JSON.stringify(await page.evaluate(() => window.__added)), /"add",\{"key":"raisestage:f1"/);
    await at(`Sim.plan = window.__plan; projOpen(false); redraw('all'); 1`);
    await frames();
    await dragged(page, { at, tap, box, frames, shot });
    await added(page, { at, tap, box, frames, shot });
    await alerted(page, { at, tap, frames });
    assert.deepStrictEqual(errors, []);
    console.log('browser-projects ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
