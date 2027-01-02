// @suite extended
// Who goes where (page/ui2who; Kim, 30 Dec 2026), in real Chromium by touch on a phone's screen: it opens from Plan and closes again; a face,
// then places in order; a place, then faces; a stroke is one undo; a bar goes along its row and to another's; the days and weeks; the bin;
// several works at one place; and the sim's plan holds what the map shows. `node tests/browser-who.js OUTDIR` also leaves screenshots there.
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
// The second year's early summer on the page (in the first the frost leaves few fields): the meadows to mow soon, then the barley, and nothing in the plan
const SUMMER = `{ const { hh } = playedHouse(), id = played();
  Sim.setAuto(st, id, true); // its own rules sow the fields and mark the meadows
  const next = Sim.cal(st.t).year + 2; // a game starts in the winter before its first year
  while (Sim.cal(st.t).year < next || Sim.cal(st.t).sday < 8) Sim.advance(st, Sim.DAY);
  Sim.setAuto(st, id, false); // the spring's sowing over: from here on nobody of the house sets out on a journey of its own accord
  while (Sim.cal(st.t).season !== 1 || Sim.cal(st.t).sday < 1) Sim.advance(st, Sim.DAY);
  const pp = planNow();
  for (let i = pp ? pp.tasks.length - 1 : -1; i >= 0; i--) playerPlan('remove', { i });
  const N = Sim.whoGoes(st, id, hh.members);
  if (hh.members.some((m) => st.agents[m] && st.agents[m].away !== undefined)) throw new Error('someone of the house is away');
  redraw('all');
  JSON.stringify({ home: N.home, men: whoNow().men, works: N.works.map((x) => ({ kind: x.kind, site: x.site, i: x.i })), cal: Sim.cal(st.t) }); }`;

async function mode(page, { at, tap, frames, shot, touch, G }) {
  const text = (sel) => page.locator(sel).first().textContent(),
    // the works as the sim has them, by the tile of each
    works = async () => JSON.parse(await at('JSON.stringify(whoNow().works)')),
    work = async (tile) => (await works()).find((x) => x.site === tile),
    lane = async (m) =>
      JSON.parse(
        await at(
          `JSON.stringify(whoNow().lanes[${m}].map((c) => c.on.filter((j) => j >= 0).map((j) => whoNow().works[j].site)))`,
        ),
      ),
    spot = async (i) =>
      JSON.parse(
        await at(
          `{ const r = stage.getBoundingClientRect(); JSON.stringify([r.left + r.width / 2 + (w.hx[${i}] - cam.x) * cam.z, r.top + r.height / 2 + (w.hy[${i}] - cam.y) * cam.z]); }`,
        ),
      ),
    on = async (i) => {
      await page.touchscreen.tap(...(await spot(i)));
      await frames();
    },
    press = async (sel) => {
      await tap(`#u2Who ${sel}`);
      await frames();
    },
    face = (m) => press(`[data-hud="whoface"][data-k="${m}"]`),
    undo = () => press('[data-hud="whoundo"]'),
    drag = async (p, q) => {
      await touch('touchStart', ...p);
      for (let k = 1; k <= 8; k++)
        await touch('touchMove', p[0] + ((q[0] - p[0]) * k) / 8, p[1] + ((q[1] - p[1]) * k) / 8);
      await touch('touchEnd');
      await frames();
      await page.waitForTimeout(400);
    },
    mid = async (sel) => {
      const b = await page.locator(sel).first().boundingBox();
      return [b.x + b.width / 2, b.y + b.height / 2];
    };
  // in: from the mode button, Plan, Who goes where
  await tap('#u2Mode');
  await tap('#u2Modes [data-mode="plan"]');
  await tap('#u2Modes [data-sub="who"]');
  await frames();
  assert.ok(await page.locator('#u2Who').isVisible(), 'the paper is there');
  assert.strictEqual(await page.locator('.u2-whop.none').count(), G.works.length, 'every place white: nobody goes yet');
  assert.match(await text('.u2-whofoot'), /Nobody goes here yet/);
  await shot('open.png');
  const hay = G.works.filter((x) => x.kind === 'hay').map((x) => x.site),
    corn = G.works.filter((x) => x.kind === 'harvest').map((x) => x.site),
    [a, b] = G.men;
  // a face, then places in order
  await face(a);
  assert.match(await text('.u2-whofoot'), /Tap places in order/);
  await on(hay[1]);
  await on(hay[0]);
  await on(corn[0]);
  assert.deepStrictEqual((await work(hay[1])).who, [a]);
  assert.match(await text('.u2-whofoot'), /Ripe summer day/);
  assert.ok((await work(hay[1])).i < (await work(hay[0])).i, 'the order tapped is the order of the plan');
  assert.deepStrictEqual(
    [...new Set((await lane(a)).flat())],
    [hay[1], hay[0], corn[0]],
    'and of the days, one place after another',
  );
  assert.strictEqual(await page.locator('.u2-whop > i').count(), 3, 'the way is numbered');
  await shot('face-places.png');
  // one tapped again: off the list, and undone
  await on(hay[0]);
  assert.deepStrictEqual((await work(hay[0])).who, []);
  await undo();
  assert.deepStrictEqual((await work(hay[0])).who, [a]);
  // a stroke over two places, and one undo for both
  await face(a);
  await face(b);
  await drag(await spot(hay[2]), await spot(hay[3]));
  assert.deepStrictEqual([(await work(hay[2])).who, (await work(hay[3])).who], [[b], [b]]);
  await undo();
  assert.deepStrictEqual([(await work(hay[2])).i, (await work(hay[3])).i], [null, null], 'both out of the plan again');
  await face(b);
  // a place, then faces: two share it, and it is done sooner
  await on(corn[0]);
  const alone = (await work(corn[0])).ends;
  await face(b);
  const both = await work(corn[0]);
  assert.deepStrictEqual(both.who.sort(), [a, b].sort());
  assert.ok(alone === null || both.ends < alone, 'two are done sooner');
  await shot('place-faces.png');
  // its bar dragged to the other person's row, and along its own
  await press('[data-hud="whoweek"][data-k="0"]');
  const bar = (m, i) => `.u2-whobar[data-m="${m}"][data-k*="${i}"]`,
    row = await page.locator(`.u2-wholane[data-lane="${b}"]`).boundingBox(),
    from = await mid(bar(a, hay[0]));
  await drag(from, [from[0], row.y + row.height / 2]);
  assert.deepStrictEqual((await work(hay[0])).who, [b], 'given to the other');
  await undo();
  assert.deepStrictEqual((await work(hay[0])).who, [a]);
  const [p, q] = [await mid(bar(a, hay[0])), await mid(bar(a, hay[1]))];
  await drag(p, [q[0] - 60, q[1]]);
  assert.ok((await work(hay[0])).i < (await work(hay[1])).i, 'first now');
  await shot('week.png');
  // a day picked: who is where that day; the weeks
  await press('[data-hud="whoday"][data-k="2"]');
  await shot('day.png');
  // its row is that day by the hour; a bar dragged past another there goes behind it; the day tapped again gives the week back
  assert.strictEqual(await text('.u2-whorow.hours'), '69121518');
  const dayBars = async () =>
      await page.locator(`.u2-whobar[data-m="${a}"]`).evaluateAll((l) => l.map((e) => e.dataset.k)),
    [d1, d2] = await dayBars();
  assert.ok(d1 && d2 && d1 !== d2, 'two places that day');
  const [u, v] = [await mid('.u2-whorows.day .u2-whobar >> nth=0'), await mid('.u2-whorows.day .u2-whobar >> nth=1')];
  assert.ok(u[0] < v[0]);
  const row0 = JSON.stringify(await works());
  await drag(u, [v[0] + 60, u[1]]);
  assert.deepStrictEqual((await dayBars()).slice(0, 2), [d2, d1], 'the other first now');
  await undo();
  assert.strictEqual(JSON.stringify(await works()), row0);
  await press('[data-hud="whoday"][data-k="2"]');
  assert.strictEqual(await page.locator('.u2-whorow.hours').count(), 0);
  await press('[data-hud="whoday"][data-k="2"]');
  await press('[data-hud="whoweek"][data-k="2"]');
  await shot('week3.png');
  // the bin takes work off the plan; undo lays it as it was
  await press('[data-hud="whoweek"][data-k="0"]');
  await press(bar(a, hay[1]));
  if (!(await page.locator('[data-hud="whobin"]').count())) await press(bar(a, hay[1]));
  await shot('picked.png');
  const was = await work(hay[1]);
  await press('[data-hud="whobin"]');
  assert.strictEqual((await work(hay[1])).i, null);
  await undo();
  assert.deepStrictEqual([(await work(hay[1])).i, (await work(hay[1])).who], [was.i, was.who]);
  // a day of rest for the one held: its row stands empty of work that day, and one undo takes it back (Kim, 2 Jan 2027)
  await at(`{ Object.assign(ui.who, { held: -1, sel: null, at: -1, off: -1 }); redraw('who', 'marks'); 1; }`);
  await face(a);
  const rests = async () =>
      JSON.parse(await at(`JSON.stringify(whoNow().lanes[${a}].slice(4, 6).map((c) => c.on.every((j) => j === -3)))`)),
    day2 = await page.locator('#u2Who [data-hud="whorest"]').nth(2).getAttribute('data-k'),
    restBtn = `[data-hud="whorest"][data-k="${day2}"]`;
  await press(restBtn);
  assert.deepStrictEqual(await rests(), [true, true], 'the day is for rest');
  assert.strictEqual(await page.locator(`#u2Who ${restBtn}`).getAttribute('aria-pressed'), 'true');
  await shot('rest.png');
  await undo();
  assert.notDeepStrictEqual(await rests(), [true, true], 'and work again');
  await face(a);
  // a field's reaping cut in two: half and half, each its person's; the border slid; undone, and joined
  const pieces = async () =>
      (await works()).filter((x) => x.site === corn[0] && x.i !== null).sort((x, y) => x.i - y.i),
    who = async () => (await pieces()).map((x) => x.who),
    sizes = async () => (await page.locator('.u2-whocut .row b').allTextContents()).map(parseFloat),
    slide = async (v) => {
      await page.locator('.u2-whocut input').evaluate((el, n) => {
        el.value = String(n);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }, v);
      await frames();
    },
    plan0 = await at(`JSON.stringify(planNow().tasks.map((t) => [t.kind, t.site, t.part]))`),
    whole = (await pieces())[0];
  await at(
    `{ whoPick(whoNow().works.find((x) => x.i !== null && x.site === ${corn[0]}), ${a}); ui.who.held = -1; redraw('who', 'marks'); 1; }`,
  );
  await frames();
  await shot('whole.png');
  await press('[data-hud="whosnip"]');
  assert.deepStrictEqual(
    await who(),
    [
      [a, b],
      [a, b],
    ],
    'two pieces, both theirs still',
  );
  const [n1, n2] = await sizes();
  assert.ok(Math.abs(n1 - n2) <= 1 && n1 + n2 > 40, `half and half: ${n1} and ${n2}`);
  await face(a); // the piece behind is picked: it is b's alone now
  assert.deepStrictEqual(await who(), [[a, b], [b]]);
  await press('[data-hud="whosnip"]');
  assert.strictEqual((await pieces()).length, 3, 'a piece is cut again');
  await undo();
  assert.deepStrictEqual(await who(), [[a, b], [b]]);
  await shot('cut.png');
  assert.match(
    await text('.u2-whocut p small'),
    /Done|Not done|too late/,
    'a piece says when it is done, as whole work does',
  );
  // on the map the pieces are one work: one tap or stroke for all of it, one number
  const state = async () => (await works()).map((x) => [x.kind, x.site, x.i, x.who]),
    keep = await state();
  await on(corn[0]);
  assert.match(await text('.u2-whofoot'), /Which work/);
  const chips = page.locator('.u2-whochip');
  assert.deepStrictEqual(
    [await chips.nth(0).locator('.u2-whof').count(), await chips.nth(1).locator('.u2-whof').count()],
    [2, 1],
    'each piece with its people',
  );
  assert.match(await chips.nth(0).textContent(), /\d+ patches/);
  await shot('chips.png');
  await on(corn[0]);
  await face(b);
  await on(corn[0]);
  assert.deepStrictEqual(await who(), [[a], []], 'b goes to none of it');
  await undo();
  assert.deepStrictEqual(await state(), keep);
  await on(corn[0]);
  await drag(await spot(hay[2]), await spot(corn[0]));
  assert.deepStrictEqual(await who(), [[a, b], [b]], 'a stroke over it sends b to all of it');
  await undo();
  await undo();
  assert.deepStrictEqual(await state(), keep, 'the stroke one undo');
  await face(b);
  // the marks of whom a goes to are numbered without a gap, the cut field as one
  await press('[data-hud="whoundo"]'); // both pieces a's and b's again
  await face(a);
  const nos = JSON.parse(
    await at(
      `JSON.stringify([...document.querySelectorAll('.u2-whop i')].map((e) => +e.textContent).sort((x, y) => x - y))`,
    ),
  );
  assert.deepStrictEqual(
    nos,
    [...nos.keys()].map((k) => k + 1),
    `numbers ${nos}`,
  );
  assert.ok(nos.length > 1);
  await face(a);
  await on(corn[0]);
  await chips.nth(1).tap();
  await frames();
  await face(a);
  assert.deepStrictEqual(await who(), [[a, b], [b]]);
  await slide(10);
  assert.deepStrictEqual(await sizes(), [10, n1 + n2 - 10]);
  const [p1, p2] = await pieces();
  assert.ok(p1.hours < p2.hours / 3, 'the one does less, the other more');
  assert.ok(Math.abs(p1.hours + p2.hours - whole.hours) < whole.hours / 4, 'the work is the same');
  await slide(40);
  await press('[data-hud="whoweek"][data-k="2"]');
  await shot('slid.png');
  await press('[data-hud="whoweek"][data-k="0"]');
  assert.deepStrictEqual(
    [await sizes(), await who()],
    [
      [40, n1 + n2 - 40],
      [[a, b], [b]],
    ],
  );
  await press('[data-hud="whojoin"]');
  assert.deepStrictEqual(await who(), [[a, b]], 'one again');
  assert.strictEqual(await page.locator('.u2-whocut').count(), 0);
  await undo();
  assert.deepStrictEqual(await who(), [[a, b], [b]], 'the joining undone');
  for (let k = 0; k < 3; k++) await undo(); // both slides, and the giving: each finds its piece, whatever it is called now
  assert.deepStrictEqual(await who(), [
    [a, b],
    [a, b],
  ]);
  await undo();
  assert.deepStrictEqual(
    await at(`JSON.stringify(planNow().tasks.map((t) => [t.kind, t.site, t.part]))`),
    plan0,
    'as it was',
  );
  // new work: a tap on a wood offers its work to the person held; more trees, fewer; each act one undo
  const tasks = () => at(`JSON.stringify(planNow().tasks.map((t) => [t.kind, t.site, t.n]))`),
    wood =
      await at(`{ const { f } = playedHouse(), r = stage.getBoundingClientRect(), foot = u2.who.getBoundingClientRect().top;
      [...VB['sim/hex'].bfs(w, f.house, 6, () => true).dist.keys()].find((i) => {
        const x = r.left + r.width / 2 + (w.hx[i] - cam.x) * cam.z, y = r.top + r.height / 2 + (w.hy[i] - cam.y) * cam.z;
        return w.trees[i] >= 5 && x > 100 && x < 330 && y > 190 && y < foot - 40 && whoOffers(i).includes('fire') && !whoAt(whoNow(), i).length;
      }) ?? -1; }`),
    before = await tasks();
  assert.ok(wood >= 0, 'a wood in sight');
  await press(bar(a, hay[1]));
  if (!(await page.locator('.u2-whoface[aria-pressed="true"]').count())) await face(a);
  else {
    await on(G.home); // whatever is picked, let go
    await face(a);
  }
  await on(wood);
  assert.match(await text('.u2-whofoot'), /New work here/);
  assert.strictEqual(await tasks(), before, 'only asked so far');
  await shot('new.png');
  await press('[data-hud="whonew"][data-k="fire"]');
  const fell = await work(wood);
  assert.deepStrictEqual([fell.kind, fell.who, fell.n], ['wood', [a], 3]);
  assert.deepStrictEqual((await work(G.home)).who, [a], 'and the cutting is theirs too');
  await shot('newwork.png');
  const cutting = (await work(G.home)).n;
  await press('[data-hud="whocount"][data-by="1"]');
  assert.strictEqual((await work(wood)).n, 4);
  assert.ok((await work(G.home)).n > cutting, 'more to cut');
  await undo();
  assert.deepStrictEqual([(await work(wood)).n, (await work(G.home)).n], [3, cutting]);
  await undo();
  assert.strictEqual(await tasks(), before, 'both gone with one undo');
  // firewood by one, then timber, then firewood by another: both cut, each felling is counted with its own cutting, the timber is not
  const near = JSON.parse(
    await at(`JSON.stringify([...VB['sim/hex'].bfs(w, playedHouse().f.house, 8, () => true).dist.keys()]
      .filter((i) => w.trees[i] >= 5 && whoOffers(i).includes('fire') && !whoAt(whoNow(), i).length).slice(0, 3))`),
  );
  const put = async (who, k, i) => {
    await at(
      `{ Object.assign(ui.who, { held: ${who}, sel: null, off: -1, at: ${i} }); UI_CLICKS.whonew({ k: '${k}' }); 1; }`,
    );
    await frames();
  };
  await put(a, 'fire', near[0]);
  await put(a, 'timber', near[1]);
  await put(b, 'fire', near[2]);
  const house = async () => (await works()).find((x) => x.site === G.home && x.kind === 'firewood');
  assert.deepStrictEqual([(await house()).n, (await house()).who.sort()], [2 * cutting, [a, b].sort()]);
  assert.strictEqual(
    (await works()).filter((x) => x.i !== null).sort((x, y) => y.i - x.i)[0].kind,
    'firewood',
    'cut last',
  );
  const more = async (i) => {
    await at(`{ whoCount(whoNow().works.find((x) => x.site === ${i}), 4); 1; }`);
    await frames();
    return (await house()).n;
  };
  const per = await at('Sim.ECON.woodPerTrip');
  assert.strictEqual(await more(near[2]), 2 * cutting + per);
  for (let k = 0; k < 4; k++) await undo();
  assert.strictEqual(await tasks(), before, 'each act undone');
  await put(a, 'fire', near[0]);
  await put(a, 'timber', near[1]);
  // what is planned at a place says alike what is left of it, trees or trips
  const facts = JSON.parse(
    await at(`{ const out = [], { f } = playedHouse(), i = ${near[0]},
      j = [...VB['sim/hex'].bfs(w, f.house, 12, () => true).dist.keys()].find((x) => whoOffers(x).includes('fish'));
      woodActs(i, f, out);
      playerPlan('add', { fishing: j, n: 2 });
      tripActs('fish', j, out);
      playerPlan('lay', { tasks: [{ task: { fishing: j }, out: true }] });
      JSON.stringify(out.map((x) => [x.n, x.why.replace(/.*here: /, '')])); }`),
  );
  assert.deepStrictEqual(facts, [
    ['3', '3 loads still to bring home.'],
    ['2', '2 trips still to do.'],
  ]);
  assert.strictEqual(await more(near[1]), cutting, 'the timber is not cut');
  assert.strictEqual(await more(near[0]), cutting + per, 'its own felling is');
  await at(`{ whoPick(whoNow().works.find((x) => x.kind === 'firewood'), ${a}); redraw('who'); 1; }`);
  await frames();
  assert.strictEqual(await page.locator('[data-hud="whoshift"]').count(), 2, "the cutting's order");
  for (let k = 0; k < 4; k++) await undo();
  assert.strictEqual(await tasks(), before);
  // building: a tap on the house offers what can be built there, begun by the person held; the rest by the build menu, and back again
  await at(`ui.who.held = ${a}; ui.who.sel = null; redraw('who', 'marks'); 1`);
  await frames();
  await on(G.home);
  await shot('build.png');
  assert.match(await text('.u2-whofoot'), /New/);
  const offered = await page.locator('[data-hud="whobuild"]').evaluateAll((l) => l.map((e) => e.dataset.k));
  assert.ok(offered.includes('foundation') && offered.includes('timber') && !offered.includes('barn'), `${offered}`);
  await press('[data-hud="whobuild"][data-k="timber"]');
  const larger = (await works()).find((x) => x.kind === 'upgrade');
  assert.deepStrictEqual([larger.who, larger.what, larger.site], [[a], 'timber', G.home]);
  assert.match(await text('.u2-whofoot'), /Farmhouse/);
  await face(b); // two build it
  assert.deepStrictEqual((await works()).find((x) => x.kind === 'upgrade').who.sort(), [a, b].sort());
  await shot('built.png');
  await undo();
  await on(G.home); // its work, and what else can be built
  assert.match(await text('.u2-whofoot'), /Which work.*New/);
  assert.strictEqual(await page.locator('[data-hud="whobuild"][data-k="timber"]').count(), 0, 'in the plan already');
  await undo();
  assert.strictEqual(await tasks(), before);
  const ground = JSON.parse(
    await at(`{ const r = stage.getBoundingClientRect(), foot = u2.who.getBoundingClientRect().top, { f } = playedHouse();
      JSON.stringify([...VB['sim/hex'].bfs(w, f.house, 9, () => true).dist.keys()].filter((i) => {
        const x = r.left + r.width / 2 + (w.hx[i] - cam.x) * cam.z, y = r.top + r.height / 2 + (w.hy[i] - cam.y) * cam.z;
        return x > 100 && x < 330 && y > 190 && y < foot - 40 && !whoAt(whoNow(), i).length && i !== f.house && giftTakes('chapel', i);
      })); }`),
  );
  assert.ok(ground.length, 'ground for a chapel in sight');
  await on(ground[0]);
  await press('[data-hud="whomenu"]');
  assert.deepStrictEqual(JSON.parse(await at('JSON.stringify([!!ui.who, ui.bmode, ui.thex])')), [
    false,
    true,
    ground[0],
  ]);
  await shot('buildmenu.png');
  await at(`trayPick('chapel'); 1`);
  await frames();
  await shot('chapel.png');
  const asked = await at(`trayNow().needs.hours`);
  await tap('[data-hud="traybuild"]');
  await frames();
  assert.deepStrictEqual(
    JSON.parse(await at('JSON.stringify([!!ui.who, ui.bmode])')),
    [true, false],
    'back in this view',
  );
  await shot('back.png');
  const chapel = (await works()).find((x) => x.what === 'chapel');
  assert.ok(chapel && chapel.site === ground[0], 'its work is here');
  assert.ok(Math.abs(chapel.hours - asked) < 0.1, `${asked} h on the build menu, ${chapel.hours} h here`);
  assert.match(await text('.u2-whofoot'), /hapel|church/, 'and picked');
  assert.deepStrictEqual(chapel.who, [a]);
  await undo();
  await at(`ui.who.held = -1; redraw('all'); 1`);
  assert.strictEqual(await tasks(), before);
  // the menu left with nothing begun does not come back here
  await on(ground[0]);
  await press('[data-hud="whomenu"]');
  await at(`ui.bmode = false; redraw('all'); 1`);
  await frames();
  assert.strictEqual(await at('whoBack === null && !ui.who'), true);
  await at(`whoMode(); 1`);
  await frames();
  // several works at one place: which one is asked below, and a place far off is brought into sight by its name
  await press(bar(a, hay[1]));
  assert.strictEqual(await at(`playerPlan('add', { wood: ${near[0]}, n: 3 })`), true); // the timber to cut
  assert.strictEqual(await at(`playerPlan('add', { firewood: ${G.home} })`), true);
  const other = await at(`{ const N = Sim.whoGoes(st, played(), whoNow().men), t = planNow().tasks.length;
    ['stonebase', 'tileroof', 'stonewalls', 'upgrade', 'raise', 'drain'].find((k) => playerPlan('add', { [k]: ${G.home} }) === true) || ''; }`);
  await at(`redraw('all'); 1`);
  await frames();
  assert.ok(other, 'more than one work at the house');
  await on(G.home);
  assert.match(await text('.u2-whofoot'), /Which work/);
  assert.ok((await page.locator('.u2-whochip').count()) >= 2);
  await shot('house.png');
  await press('.u2-whochip');
  assert.strictEqual(await page.locator('[data-hud="whobin"]').count(), 1, 'one of them picked');
  // no wider than the phone
  assert.strictEqual(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  // what the view says is what comes to pass: the first place's hay is mown by the one sent there
  const first = (await works()).filter((x) => x.who.length && x.kind === 'hay').sort((x, y) => x.i - y.i)[0];
  const gone = await at(
    `{ let t = null; while (t === null && st.t < ${first.ends} + 96) { Sim.advance(st, 1); if (!planNow().tasks.some((x) => x.kind === 'hay' && x.site === ${first.site})) t = st.t; } t; }`,
  );
  assert.ok(gone !== null, 'mown and home within days of the hour shown (rain and the drying put it off)');
  // one mode at a time: the animals' takes its place and gives it back, and it opens over the Projects panel
  const shown = () => at(`[!!ui.who, !!ui.herd, !!ui.crops, ui.proj.on].join()`);
  await at(`herdMode(); 0`);
  await frames();
  assert.strictEqual(await shown(), 'false,true,false,false');
  await at(`whoMode(); 0`);
  await frames();
  assert.strictEqual(await shown(), 'true,false,false,false');
  await at(`whoMode(false); projOpen(true); 0`);
  await frames();
  await at(`whoMode(); 0`);
  await frames();
  assert.strictEqual(await shown(), 'true,false,false,false');
  await dismissLife(page); // what befell the house in the days played
  // from a tab and from the build menu, by its button
  for (const from of [`u2Open('stores')`, `u2Open('build')`]) {
    await at(`${from}; 0`);
    await frames();
    assert.strictEqual(await page.locator('#u2Who').isVisible(), false, from);
    await tap('#u2PlanBtn');
    await frames();
    assert.ok(await page.locator('#u2Who').isVisible(), `opened after ${from}`);
  }
  // work due by the frost that ends after its earliest day, or not within the weeks shown, says so
  const words = (ends) =>
    at(`{ const y = Math.floor(st.t / Sim.YEAR) * Sim.YEAR, day = (d) => y + (2 * Sim.SEASON_DAYS + d) * Sim.DAY;
      whoState({ i: 0, kind: 'harvest', who: [0], way: 0, late: false, from: null, due: { t: day(11), what: 'the frost' }, ends: ${ends} }) }`);
  assert.match(await words('day(10)'), /The frost may come first/);
  assert.doesNotMatch(await words('day(-5)'), /frost/);
  // the sleeping hours, from the alert of a lack of sleep: over the map, the view put away
  const bed = () => at('planNow().sleep.from');
  const slept = await bed();
  await at(`ALERT_GO.find((g) => g.hud === 'openPc').tap({ pc: 'sleep' }); renderHud(); 0`);
  await frames();
  assert.ok(await page.locator('#u2Pcard').isVisible(), 'the sleep card');
  await page.locator('#u2Pcard button', { hasText: 'To bed earlier' }).tap();
  await frames();
  assert.strictEqual(await bed(), slept - 1);
  await tap('#u2Pcard .u2-pico');
  await frames();
  assert.strictEqual(await page.locator('#u2Pcard').isVisible(), false);
  await tap('#u2PlanBtn');
  await frames();
  // its own button, out and in again
  const lit = () => page.getAttribute('#u2PlanBtn', 'aria-pressed');
  assert.strictEqual(await lit(), 'true');
  for (const on of [false, true, false]) {
    await tap('#u2PlanBtn');
    await frames();
    assert.strictEqual(await page.locator('#u2Who').isVisible(), on);
    assert.strictEqual(await lit(), String(on));
  }
  assert.strictEqual(await page.locator('.u2-whop').count(), 0, "the map's own marks again");
  // off, the button is as solid as the others (Kim, 1 Jan 2027)
  assert.strictEqual(await at(`getComputedStyle(u2.planbtn).opacity`), '1');
  await shot('closed.png');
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
    await page.goto('https://village.test/#t13');
    await page.waitForSelector('#choose:not([hidden])');
    await page.locator('button', { hasText: 'Play as' }).first().click();
    await page.waitForFunction(() => !document.getElementById('u2').hidden);
    const at = (js) => page.evaluate((s) => window.__work(s), js),
      frames = async () => {
        await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
        await page.waitForTimeout(350); // a tap within 300 ms of a drag is the drag's own click
      },
      tap = (sel) => page.locator(sel).first().tap(),
      shot = async (name) => out && page.screenshot({ path: path.join(out, name) });
    await at('setSpeed(0); stopIntro(); 1');
    await dismissLife(page);
    const G = JSON.parse(await at(SUMMER));
    await frames();
    const cdp = await page.context().newCDPSession(page),
      touch = (type, x, y) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await mode(page, { at, tap, frames, shot, touch, G });
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log('browser-who: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
