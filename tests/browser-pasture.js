// @suite extended
// The animal planning mode's pasture view (page/ui2grass; Kim, 30 Dec 2026), in real Chromium by touch on a phone's screen: the grass, the herd and the
// room add up on the paper, the tabs and the map's labels; the grass tool takes a hex in and lets it go from the year chosen on; a stroke is
// one undo; a hex shared with a neighbour is halved and named; a pasture is picked and binned; and the hay view keeps the drawing.
// VB_SHOTS names a folder for pictures.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..'),
  shots = process.env.VB_SHOTS,
  width = +(process.env.VB_WIDTH || 390);
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__keep = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__keep'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: shots ? 2 : 1,
      }),
      errors = [],
      run = (s) => page.evaluate((x) => window.__keep(x), s),
      wait = () => page.waitForTimeout(400),
      shot = (name) => (shots ? page.screenshot({ path: path.join(shots, `${name}.png`) }) : null);
    page.setDefaultTimeout(+(process.env.VB_WAIT || 90000));
    page.on('pageerror', (e) => (errors.push(e.message), console.error(e.message)));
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
    // a spring morning, its head planning by hand: cattle, a flock with its lambs, some hay, and four meadows with their grass standing
    const own = await run(`(() => {
      setSpeed(0);
      while (Sim.cal(st.t).doy !== 8) Sim.advance(st, 24);
      Sim.setAuto(st, played(), false);
      const { hh, f } = playedHouse(), H = VB['sim/herds'], M = VB['sim/meadows'], Y = VB['sim/rules'].YEAR, S = VB['sim/stores'];
      hh.herds.forEach((k) => { const d = st.herds[k]; d.cull = []; if (d.head) d.head = []; else d.ewes = d.rams = d.lambs = 0; });
      const c = H.herdOf(st, hh, 'cattle') || H.makeHerd(st, hh, 'cattle'), s = H.herdOf(st, hh, 'sheep') || H.makeHerd(st, hh, 'sheep');
      for (const [x, age, k] of [['f', 6, 'cow'], ['f', 5, 'cow'], ['f', 4, 'cow'], ['m', 5, 'ox'], ['f', 1, 'heifer'], ['m', 1, 'steer']]) H.addHead(st, c, x, st.t - (age + 0.1) * Y, k);
      s.ewes = 12; s.lambs = 11;
      while (f.meadows.length < 4) M.addMeadow(st, f, hh, M.chooseMeadow(st, f));
      f.meadows.length = 4;
      for (const m of f.meadows) m.stage = 'grass';
      for (const t of (planNow() || { tasks: [] }).tasks.map((t, i) => [t, i]).filter(([t]) => t.kind === 'hay').reverse()) playerPlan('remove', { i: t[1] });
      { const n = S.heldOf(hh, 'hay'); if (n > 0) S.take(st, hh, 'hay', n, 'fodder'); }
      S.put(st, hh, 'hay', 30, 'mow');
      for (const o of st.households) if (o !== hh && o.grazing) o.grazing.tiles = []; // the ground free, until a neighbour is given some below
      redraw('all');
      return { meadows: f.meadows.map((m) => m.tile), hid: hh.id };
    })()`);
    await wait();
    await dismissLife(page);
    const press = async (sel) => {
        await page.locator(sel).first().tap();
        await wait();
      },
      mode = async (sub) => {
        await press('#u2Mode');
        if (!(await page.locator(`#u2Modes [data-sub="${sub}"]`).isVisible()))
          await press('#u2Modes [data-mode="plan"]');
        await press(`#u2Modes [data-sub="${sub}"]`);
      },
      hud = (h, more = '') => press(`#u2Herd [data-hud="${h}"]${more}`),
      spot = (i) =>
        run(
          `(() => { const r = stage.getBoundingClientRect(); return [r.left + r.width / 2 + (w.hx[${i}] - cam.x) * cam.z, r.top + r.height / 2 + (w.hy[${i}] - cam.y) * cam.z]; })()`,
        ),
      on = async (i) => {
        await page.touchscreen.tap(...(await spot(i)));
        await wait();
      },
      cdp = await page.context().newCDPSession(page),
      drag = async (points) => {
        const send = (type, p) =>
          cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
        await send('touchStart', points[0]);
        for (let i = 1; i < points.length; i++)
          for (let k = 1; k <= 6; k++)
            await send(
              'touchMove',
              [0, 1].map((a) => points[i - 1][a] + ((points[i][a] - points[i - 1][a]) * k) / 6),
            );
        await send('touchEnd');
        await wait();
      },
      // the year's names and numbers on the paper
      sums = () =>
        page
          .locator('.u2-hsum > span')
          .evaluateAll((els) => els.map((e) => [e.firstChild.textContent, e.lastChild.textContent]));
    await mode('animals');
    await hud('herdview', '[data-k="grass"]');
    const land = () =>
        run(
          `(() => { const G = Sim.pastureLook(st, ${own.hid}); return { ...G, cows: [...G.cows], by: [...G.by] }; })()`,
        ),
      sum = (list) => list.reduce((a, b) => a + b, 0),
      quarters = (s) => {
        const m = /^(−?)(\d*)([¼½¾]?)$/.exec(s.trim());
        assert(m && (m[2] || m[3]), `a number of cows: ${s}`);
        return (m[1] ? -1 : 1) * (+m[2] + { '': 0, '¼': 0.25, '½': 0.5, '¾': 0.75 }[m[3]]);
      },
      says = async (what) => {
        const G = await land(),
          y = await run('ui.herd.year'),
          s = (await sums()).map(([name, v]) => [name, quarters(v)]);
        assert(Math.abs(s[0][1] - G.look[y].feeds) <= 0.13, `the grass: ${what}`);
        assert(Math.abs(s[1][1] - G.look[y].herd) <= 0.13, `the herd: ${what}`);
        assert.equal(s[2][1], Math.abs(s[0][1] - s[1][1]), `it adds up: ${what}`);
        const tabs = (await page.locator('#u2Herd .u2-croptabs > span b').allTextContents()).map(quarters);
        assert.equal(tabs[y], s[0][1] - s[1][1], what);
        const labels = (await page.locator('.u2-grasslab:not(.other):not(.claim)').allTextContents()).map(quarters);
        assert(Math.abs(sum(labels) - s[0][1]) <= 0.13 * (labels.length + 1), `the labels: ${what}`);
      };
    await says('as the rule lays it out');
    if (shots) await page.waitForTimeout(1500); // the map is painted anew where the view goes to the pasture
    await shot('g1-open');
    // the map set where two free hexes lie side by side, and a third
    await run(`(() => { const F = grassFree(grassSim(), grassSim().look[0].tiles), at = (t) => [0,1,2,3,4,5].map((k) => w.nb[t * 6 + k]).filter((j) => F.includes(j));
      const t = F.reduce((a, b) => (at(b).length > at(a).length ? b : a)); cam.x = w.hx[t]; cam.y = w.hy[t] + 60 / cam.z; redraw('all'); })()`);
    await wait();
    const cam = await run('[cam.x, cam.y, cam.z].join()'),
      G0 = await land(),
      first = G0.look[0].tiles;
    assert(first.length && !G0.look[0].drawn);
    // the grass tool: a tap on free ground takes it in from this year on, a tap on the pasture lets it go
    await hud('herdscythe');
    await shot('g2-tool');
    const seen = async (i) => {
        const [x, y] = await spot(i);
        return page.evaluate(
          ([x, y]) =>
            x > 70 &&
            x < innerWidth - 20 &&
            y > 140 &&
            y < document.querySelector('#u2Herd').getBoundingClientRect().top - 70,
          [x, y],
        );
      },
      free = [];
    for (const i of await run(`grassFree(grassSim(), grassSim().look[0].tiles)`)) if (await seen(i)) free.push(i);
    assert(free.length >= 3, 'free ground in sight');
    await on(free[0]);
    let G = await land();
    assert(
      G.look.every((q) => q.drawn && q.tiles.includes(free[0])),
      'taken in, every year',
    );
    assert.equal(G.look[0].tiles.length, first.length + 1);
    await says('one more');
    await hud('herdundo');
    assert.deepEqual((await land()).look[0].tiles, first);
    assert(!(await land()).look[0].drawn, 'the undo gives it back to the rule');
    // next year alone and on
    await hud('herdyear', '[data-k="1"]');
    const next = [];
    for (const i of await run(`grassFree(grassSim(), grassSim().look[1].tiles)`)) if (await seen(i)) next.push(i);
    await on(next[0]);
    G = await land();
    assert(
      !G.look[0].drawn && G.look[1].tiles.includes(next[0]) && G.look[2].tiles.includes(next[0]),
      'from next year on',
    );
    await says('next year');
    await hud('herdundo');
    await hud('herdyear', '[data-k="0"]');
    // a stroke, one undo
    const pairs = await run(
      `(() => { const F = ${JSON.stringify(free)}; for (const a of F) for (let k = 0; k < 6; k++) if (F.includes(w.nb[a * 6 + k])) return [a, w.nb[a * 6 + k]]; return null; })()`,
    );
    assert(pairs, 'two free hexes side by side');
    await drag([await spot(pairs[0]), await spot(pairs[1])]);
    G = await land();
    assert(
      pairs.every((t) => G.look[0].tiles.includes(t)),
      'a stroke draws',
    );
    await shot('g3-drawn');
    await hud('herdundo');
    assert.deepEqual((await land()).look[0].tiles, first, 'one undo');
    await drag([await spot(pairs[0]), await spot(pairs[1])]);
    // a neighbour's herds graze one of them: striped, halved, named
    await run(`(() => { const o = st.households.find((h) => h.id !== ${own.hid} && !h.dissolved && h.farmstead !== null && h.herds.length);
      const nb = [0,1,2,3,4,5].map((k) => w.nb[${pairs[0]} * 6 + k]).filter((j) => j >= 0 && !w.water[j]);
      o.grazing = { tiles: [${pairs[0]}, ...nb.slice(0, 3), ...${JSON.stringify(free.filter((t) => !pairs.includes(t)))}], laid: Sim.cal(st.t).day, house: st.farmsteads[o.farmstead].house }; redraw('all'); })()`);
    await wait();
    G = await land();
    assert(G.look[0].shared.includes(pairs[0]) && G.others.length >= 1, 'shared');
    await says('a hex shared');
    await hud('herdlook');
    await on(pairs[0]);
    await shot('g4-shared');
    assert(/Shared with \S/.test(await page.locator('#u2Herd .u2-grassmates').textContent()));
    await on(pairs[0]);
    // a hex of the neighbour's taken with the tool is claimed: its label counts the days to the autumn meeting, a tap shows who stands with whom
    // and what their word weighs, and the bin lets it go
    await hud('herdscythe');
    const take = [];
    for (const i of await run(`grassFree(grassSim(), grassSim().look[0].tiles).filter((t) => grassSim().by.has(t))`))
      if (await seen(i)) take.push(i);
    assert(take.length, "the neighbour's ground in sight");
    await on(take[0]);
    const claims = () => run(`Sim.grassClaims(st, ${own.hid}).map((c) => ({ ...c, me: c.by === ${own.hid} }))`);
    let [c] = await claims();
    assert(c.me && c.tiles.includes(take[0]), 'claimed');
    assert.match(await page.locator('.u2-grasslab.claim').first().textContent(), /^25 days$/);
    await shot('g6-claimed');
    await hud('herdlook');
    await on(take[0]);
    await shot('g7-sides');
    assert.match(await page.locator('.u2-claimhead').textContent(), /^Claimed from .*25 days$/);
    const sides = await page
      .locator('.u2-siderow[data-side]')
      .evaluateAll((els) => els.map((e) => [e.querySelectorAll('img').length, +e.querySelector('b').textContent]));
    ['by', 'on', 'none'].forEach((k, i) => {
      assert.equal(sides[i][0], c.sides[k].length, `the heads: ${k}`);
      assert.equal(sides[i][1], Math.round(100 * sum(c.sides[k].map((h) => h.w))), `their word: ${k}`);
    });
    assert.equal(/ you would get/.test(await page.locator('.u2-grassmates').textContent()), c.sides.won);
    await hud('herdbin');
    assert.equal((await claims()).length, 0, 'the claim is let go');
    await hud('herdundo');
    [c] = await claims();
    assert(c.tiles.includes(take[0]), 'and claimed again');
    await hud('herdundo');
    assert(!(await land()).look[0].tiles.includes(take[0]));
    // a neighbour that claims the farm's own: an alert says so, and the paper turned round
    await run(`(() => { const o = st.households.find((h) => h.id !== ${own.hid} && !h.dissolved && h.herds.length && h.grazing?.tiles.length);
      const C = VB['sim/grassclaims']; C.drawPastures(st, o, [${pairs[1]}]); alertsStale(); redraw('all'); })()`);
    await wait();
    assert.match(
      await run(`alertsNow(playedHouse().hh, playedHouse().f).find((a) => /pastureClaimed/.test(a.k)).line`),
      /claims pasture that .* grazes/,
    );
    await on(pairs[1]);
    await shot('g8-against');
    assert.match(await page.locator('.u2-claimhead').textContent(), / claims it25 days$/);
    await run(
      `(() => { for (const h of st.households) if (h.id !== ${own.hid} && h.grassClaims) { h.grassClaims = undefined; h.grazing.drawn = undefined; } redraw('all'); })()`,
    );
    await on(pairs[1]);
    // the worst year, and the bin
    await hud('herdyear', '[data-k="total"]');
    await shot('g5-all');
    await hud('herdyear', '[data-k="0"]');
    await on(pairs[1]);
    await hud('herdbin');
    assert(!(await land()).look[0].tiles.includes(pairs[0]), 'the pasture picked is out');
    await hud('herdundo');
    assert.equal(await run('[cam.x, cam.y, cam.z].join()'), cam, 'the map keeps still');
    // the hay view keeps the drawing
    await hud('herdview', '[data-k="hay"]');
    await page.locator('.u2-hcells[data-row="cow"] button').first().tap();
    await wait();
    assert((await land()).look[0].tiles.includes(pairs[0]), 'a cull leaves the pasture as drawn');
    // out: by its button, the plan's button, Projects, and the crop mode
    await mode('animals');
    assert(await page.locator('#u2Herd').isHidden(), 'a second tap leaves it');
    await mode('animals');
    await mode('crops');
    assert(await page.locator('#u2Herd').isHidden());
    assert(await page.locator('#u2Crops').isVisible(), 'the crops take its place');
    await mode('animals');
    assert(await page.locator('#u2Crops').isHidden());
    await press('#u2PlanBtn');
    assert(await page.locator('#u2Herd').isHidden());
    assert.deepEqual(errors, []);
    console.log('browser-pasture: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
