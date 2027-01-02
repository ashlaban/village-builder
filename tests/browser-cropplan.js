// @suite extended
// The crop planning mode (page/ui2cropplan; Kim, 30 Dec 2026), in real Chromium by touch on a phone's screen: it opens from Plan and closes
// again; a crop is held, tapped and stroked over the fields; years are added and taken away; a stroke is one undo; the numbers on the
// fields add up to the year's and the years' to the farm's; a new field is begun on free ground and given up with the bin; and the sim holds
// what the map shows. `node tests/browser-cropplan.js OUTDIR` also leaves screenshots in OUTDIR.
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
// Winter after winter II: a new year on the page, every field's ground free; seed of rye and peas beside the barley
const WINTER = `{ const id = played(), { f, hh } = playedHouse();
  Sim.setAuto(st, id, false);
  while (Sim.cal(st.t).season !== 3 || Sim.cal(st.t).sday < 5) Sim.advance(st, Sim.DAY);
  hh.grain.rye = 110; hh.grain.peas = 90; hh.grain.barley = Math.max(hh.grain.barley || 0, 320);
  for (const x of f.fields) { delete x.turn; Object.assign(x, { stage: 'stubble', sown: null, held: 0, rotation: 'every', step: 0, crop: 'barley', bore: 'barley', nutrients: 1 }); }
  redraw('all');
  JSON.stringify({ fields: f.fields.map((x) => x.tile), farm: f.id }); }`;

// Three fields cleared in spring and three in summer (Kim, 30 Dec 2026: "i want to clear 3 fields in the spring, and three in summer"): with
// a crop held a season is picked in the paper, and each new field waits for it; it is in the household's plan, and is moved on its card
async function seasons(page, { at, frames, shot, G, plan, text, on, press, hold, year, adds, freeSpots }) {
  const N0 = (await plan()).fields.length,
    waits = async () => (await plan()).fields.filter((q) => q.making).map((q) => JSON.stringify(q.clear)),
    spring = '{"year":0,"season":0}',
    summer = '{"year":0,"season":1}',
    marked = async () =>
      JSON.parse(
        await at(
          `JSON.stringify([...u2Anchor.values()].filter((x) => x.el.classList.contains('free')).map((x) => x.tile).sort())`,
        ),
      ),
    // tile i in sight above the paper
    centre = async (i) => {
      await at(`cam.x = w.hx[${i}]; cam.y = w.hy[${i}] + 40 / cam.z; 1`);
      await frames();
    };
  if ((await page.locator('[data-hud="cropseason"]').count()) === 0) await hold('barley');
  await year(0);
  await shot('free.png');
  assert.match(await text('.u2-cropbody'), /New fields are cleared in/);
  // it is winter, its ground frozen: not to be cleared then, so spring is the first there is
  const winter = page.locator('[data-hud="cropseason"][data-k="3"]');
  assert.ok(await winter.isDisabled());
  assert.match(await text('.u2-cropwork'), /Winter.*frozen ground/);
  assert.strictEqual(await page.locator('[data-hud="cropseason"][data-k="0"]').getAttribute('aria-pressed'), 'true');
  // next year's winter has a day or more before the frost
  await year(1);
  assert.ok(await winter.isEnabled());
  await shot('nextwinter.png');
  await year(0);
  for (const s of [0, 1]) {
    await press('cropseason', `[data-k="${s}"]`);
    for (let k = 0; k < 3; k++) {
      let [i] = await freeSpots();
      if (i === undefined) {
        // the rest of the free ground lies under the paper: the map moved up, as a thumb would
        await centre(await at(`[...u2Anchor.values()].find((x) => x.el.classList.contains('free')).tile`));
        [i] = await freeSpots();
      }
      assert.ok(i !== undefined, 'free ground in sight');
      const free = await marked();
      await on(i);
      // the ground marked stays as it was but for the field taken (Kim: "Why is a field possibility added all of a sudden?")
      assert.deepStrictEqual(
        await marked(),
        free.filter((x) => x !== i),
      );
    }
    await adds(s ? 'three more in summer' : 'three in spring');
    await shot(s ? 'summer.png' : 'spring.png');
  }
  assert.strictEqual((await plan()).fields.length, N0 + 6);
  assert.deepStrictEqual(await waits(), [spring, spring, spring, summer, summer, summer]);
  const rows = page.locator('.u2-cropwork');
  assert.match(await rows.nth(1).textContent(), /Spring.*Clear/);
  assert.match(await rows.nth(2).textContent(), /Summer.*Clear/);
  // in the plan of a household planned by hand, each to be sown in its crop's window
  const made = (await plan()).fields.filter((q) => q.making).map((q) => q.tile),
    tasks = async () =>
      JSON.parse(await at(`JSON.stringify(planNow().tasks.filter((x) => x.kind === 'plant').map((x) => x.site))`));
  assert.deepStrictEqual((await tasks()).sort(), [...made].sort());
  // its card puts a field a season on; undo puts it back
  await press('croplook');
  await centre(made[0]);
  await on(made[0]);
  await shot('clearcard.png');
  await press('cropclear', '[aria-pressed="true"]');
  assert.strictEqual((await waits())[0], summer);
  await press('cropundo');
  assert.strictEqual((await waits())[0], spring);
  // with a season picked and nothing to paint, a tap moves it too
  await on(made[0]);
  await hold('barley');
  await press('cropseason', '[data-k="2"]');
  await centre(made[5]);
  await on(made[5]);
  assert.strictEqual((await waits())[5], '{"year":0,"season":2}');
  await press('cropundo');
  assert.strictEqual((await waits())[5], summer);
  // the six taken back, their tasks with them, and laid once more
  for (let k = 0; k < 6; k++) await press('cropundo');
  assert.strictEqual((await plan()).fields.length, N0);
  assert.deepStrictEqual(await tasks(), []);
  await press('croplook');
  await at('cropsView(playedHouse().f); 1');
  await frames();
}
async function mode(page, { at, tap, frames, shot, touch, G }) {
  const plan = async () => JSON.parse(await at(`JSON.stringify(Sim.cropPlan(st, ${G.farm}))`)),
    lists = async () => (await plan()).fields.map((q) => q.courses.join()),
    text = (sel) => page.locator(sel).first().textContent(),
    // where tile i's centre lies on the screen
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
    press = async (hud, more = '') => {
      await tap(`.u2-crops [data-hud="${hud}"]${more}`);
      await frames();
    },
    hold = async (k) => {
      await press('cropbrushes');
      await press('cropbrush', `[data-k="${k}"]`);
    },
    year = (y) => press('cropyear', `[data-k="${y}"]`),
    number = (s) =>
      Number(
        s
          .split(' of ')[0]
          .replace('−', '-')
          .replace(/[^0-9-]/g, ''),
      ),
    // what the fields show, against the tab of the year, and the tabs against the farm's
    adds = async (what) => {
      const s = JSON.parse(
        await page.evaluate(() =>
          JSON.stringify({
            fields: [...document.querySelectorAll('.u2-cropf:not(.free) > div > div')].map((e) =>
              [...e.childNodes]
                .filter((n) => n.nodeType === 3)
                .map((n) => n.textContent)
                .join(''),
            ),
            tabs: [...document.querySelectorAll('.u2-croptabs b')].map((e) => e.textContent),
            on: [...document.querySelectorAll('.u2-croptabs button:not(.u2-cropdel):not(.u2-cropadd)')].findIndex(
              (e) => e.getAttribute('aria-pressed') === 'true',
            ),
          }),
        ),
      );
      const sum = (l) => l.reduce((n, x) => n + (x === 'rest' || x === '' ? 0 : number(x)), 0);
      assert.strictEqual(sum(s.fields), number(s.tabs[s.on]), `the fields add up to their tab: ${what}`);
      assert.strictEqual(
        sum(s.tabs.slice(0, -1)),
        number(s.tabs[s.tabs.length - 1]),
        `the years to the farm's: ${what}`,
      );
    };
  // in: from the mode button, Plan, Crop planning
  await tap('#u2Mode');
  await tap('#u2Modes [data-mode="plan"]');
  await tap('#u2Modes [data-sub="crops"]');
  await frames();
  assert.ok(await page.locator('#u2Crops').isVisible(), 'the paper is there');
  assert.strictEqual(await page.locator('.u2-cropf').count(), G.fields.length);
  assert.strictEqual(await page.locator('[data-hud="croplook"]').getAttribute('aria-pressed'), 'true', 'it only looks');
  await adds('as it is');
  await shot('open.png');
  // looking: a tap opens a field's card, another shuts it, and nothing changes
  const [a, b, c] = G.fields,
    was = await lists();
  await on(a);
  assert.match(await text('.u2-cropbody'), /This field.*Harvest.*Seed.*Food.*Dung.*Soil/);
  await shot('field.png');
  await on(a);
  assert.match(await text('.u2-cropbody'), /Field work/);
  assert.deepStrictEqual(await lists(), was);
  // its dung a button a year: off, and on again by an undo
  await on(a);
  const dung = () => page.locator('[data-hud="cropdung"]').first().getAttribute('aria-pressed');
  assert.strictEqual(await dung(), 'true');
  await press('cropdung');
  assert.strictEqual(await dung(), 'false');
  assert.ok((await plan()).fields[0].bare.some(Boolean), 'ploughed without dung');
  await adds('without dung');
  await shot('nodung.png');
  await press('cropundo');
  assert.strictEqual(await dung(), 'true');
  await on(a);
  // two years more, and each field its own crops
  await press('cropyears', '[data-by="1"]');
  await press('cropyears', '[data-by="1"]');
  assert.strictEqual((await plan()).years, 3);
  await adds('three years');
  await hold('fallow');
  await year(1);
  await on(a);
  await hold('rye');
  await shot('held.png');
  await year(2);
  await on(a);
  assert.strictEqual((await lists())[0], 'barley,fallow,rye');
  await adds('a field of its own');
  // rye for this year is refused in words
  await year(0);
  await on(b);
  assert.match(await text('.u2-croptools p'), /too late for rye this year/i);
  assert.strictEqual((await lists())[1], 'barley,barley,barley');
  // a stroke over two fields is one change
  await hold('peas');
  const [p, q] = [await spot(b), await spot(c)];
  await touch('touchStart', ...p);
  for (let k = 1; k <= 8; k++) await touch('touchMove', p[0] + ((q[0] - p[0]) * k) / 8, p[1] + ((q[1] - p[1]) * k) / 8);
  await touch('touchEnd');
  await frames();
  assert.ok(
    (await lists()).slice(1, 3).every((l) => l === 'peas,barley,barley'),
    'both painted',
  );
  await shot('painted.png');
  await adds('painted');
  await press('cropundo');
  assert.ok(
    (await lists()).slice(1, 3).every((l) => l === 'barley,barley,barley'),
    'one undo for the stroke',
  );
  // the farm's total, and a year taken away
  await year('total');
  assert.match(await text('.u2-cropbody'), /Whole farm.*Harvest.*Eaten.*Left over/);
  await shot('total.png');
  await year(2);
  await press('cropyears', '[data-by="-1"]');
  assert.strictEqual((await plan()).years, 2);
  await press('cropundo');
  assert.strictEqual((await lists())[0], 'barley,fallow,rye', 'and laid again as it was');
  // a new field on free ground, its crops with the others'; the bin gives it up, and undo brings it back
  await year(0);
  await hold('barley');
  await shot('ground.png');
  // the free ground marked that lies under no button
  const freeSpots = async () => {
    const list = JSON.parse(
        await at(
          `JSON.stringify([...u2Anchor.values()].filter((x) => x.el.classList.contains('free')).map((x) => x.tile))`,
        ),
      ),
      out = [];
    for (const i of list) {
      const clear = ([x, y]) =>
        [-20, 0, 20].every((d) => document.elementFromPoint(x + d, y + d)?.closest('.u2') === null);
      if (await page.evaluate(clear, await spot(i))) out.push(i);
    }
    return out;
  };
  const free = (await freeSpots()).at(-1) ?? -1;
  assert.ok(free >= 0, 'free ground in sight');
  await on(free);
  let made = (await plan()).fields.find((x) => x.tile === free);
  assert.ok(made && made.making && made.courses.join() === 'barley,barley,barley', 'begun, and in the plan');
  assert.ok(await at(`!!cropProject(${free})`), 'a project of the household');
  await adds('with a new field');
  await press('croplook');
  await on(free);
  await shot('new.png');
  await press('cropbin');
  assert.ok(!(await plan()).fields.some((x) => x.tile === free) && !(await at(`!!cropProject(${free})`)), 'given up');
  await press('cropundo');
  assert.ok(
    (await plan()).fields.some((x) => x.tile === free),
    'and back',
  );
  await press('cropundo');
  await press('cropundo');
  assert.ok(!(await plan()).fields.some((x) => x.tile === free), 'taken back');
  // ground beyond the marks is taken by a tap too, and ground that may not be says why (Kim, 30 Dec 2026: "it wasn't possible in the mode")
  const [far, no] = JSON.parse(
    await at(`{ const { f, hh } = playedHouse(), { fieldWhy, builtTiles } = VB['sim/fieldplans'], B = builtTiles(st),
      marked = new Set([...u2Anchor.values()].map((x) => x.tile)), r = stage.getBoundingClientRect(), D = { ok: -1, no: -1 };
      for (let i = 0; i < w.N; i++) {
        const x = r.left + r.width / 2 + (w.hx[i] - cam.x) * cam.z, y = r.top + r.height / 2 + (w.hy[i] - cam.y) * cam.z;
        if (marked.has(i) || x < 90 || x > 300 || y < 0 || y > 660) continue;
        const k = fieldWhy(st, f, hh, i, B) === null ? 'ok' : 'no';
        if (D[k] < 0) D[k] = i;
      }
      if (D.ok < 0) for (let i = 0; i < w.N; i++) if (!marked.has(i) && fieldWhy(st, f, hh, i, B) === null) { D.ok = i; break; }
      JSON.stringify([D.ok, D.no]); }`),
  );
  assert.ok(far >= 0 && no >= 0, 'unmarked ground of both kinds');
  await hold('barley');
  const count = async () => (await plan()).fields.length,
    had = await count();
  await at(`cropTap(${no}); 1`);
  await frames();
  assert.strictEqual(await count(), had);
  assert.ok((await text('.u2-croptools p')).length > 5, 'why not');
  await at(`cropTap(${far}); 1`);
  await frames();
  assert.strictEqual(await count(), had + 1, 'made beyond the marks');
  await press('cropundo');
  assert.strictEqual(await count(), had);
  await seasons(page, { at, frames, shot, G, plan, text, on, press, hold, year, adds, freeSpots });
  // a field already made is let go only at the bin's second tap
  await on(c);
  await press('cropbin');
  assert.match(await text('.u2-croptools p'), /Tap the bin again/);
  assert.strictEqual(Number(await at(`playedHouse().f.fields.length`)), G.fields.length);
  await on(c);
  // out: the plan's button, lit and named for the crops; off, it is Who goes where's again
  const button = () => page.locator('#u2PlanBtn').evaluate((b) => [b.ariaPressed, b.ariaLabel]);
  assert.deepStrictEqual(await button(), ['true', 'Crop planning: tap to close']);
  await tap('#u2PlanBtn');
  await frames();
  assert.strictEqual(await page.locator('#u2Crops').isVisible(), false);
  assert.strictEqual(await page.locator('#u2Who').isVisible(), false, 'to the bare map');
  assert.deepStrictEqual(await button(), ['false', 'Who goes where']);
  assert.strictEqual(await page.locator('.u2-cropf').count(), 0, "the map's own marks again");
  await at(`Sim.advance(st, 30 * Sim.DAY); 1`);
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
      shot = async (name) => out && page.screenshot({ path: path.join(out, name) });
    await at('setSpeed(0); stopIntro(); 1');
    await dismissLife(page);
    const G = JSON.parse(await at(WINTER));
    assert.ok(G.fields.length >= 3, 'three fields');
    await frames();
    const cdp = await page.context().newCDPSession(page),
      touch = (type, x, y) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await mode(page, { at, tap, frames, shot, touch, G });
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log('browser-cropplan: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
