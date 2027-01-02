// @suite extended
// The animal planning mode (page/ui2herd; Kim, 30 Dec 2026), in real Chromium by touch on a phone's screen: it opens from Plan and closes again;
// the hay of a year adds up on the paper and the map; the scythe puts a meadow in by a tap and a stroke is one undo; a meadow taken out is
// put back with the scythe; a meadow is mown or not year by year on its card; a tap and a swipe over the herd's cells cull and keep; many
// animals stand in batches; years are added and taken away; and the sim holds what the page shows. VB_SHOTS names a folder for pictures.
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
const number = (s) => Number(s.replace('−', '-').replace(/[^0-9-]/g, ''));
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
      look = () => run(`Sim.herdLook(st, ${own.hid})`),
      spot = (i) =>
        run(
          `(() => { const r = stage.getBoundingClientRect(); return [r.left + r.width / 2 + (w.hx[${i}] - cam.x) * cam.z, r.top + r.height / 2 + (w.hy[${i}] - cam.y) * cam.z]; })()`,
        ),
      on = async (i) => {
        await page.touchscreen.tap(...(await spot(i)));
        await wait();
      },
      mows = async () => (await look()).meadows.map((m) => m.mow.map(Number).join('')),
      cdp = await page.context().newCDPSession(page),
      drag = async (points, end = 'touchEnd') => {
        const send = (type, p) =>
          cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
        await send('touchStart', points[0]);
        for (let i = 1; i < points.length; i++)
          for (let k = 1; k <= 6; k++)
            await send(
              'touchMove',
              [0, 1].map((a) => points[i - 1][a] + ((points[i][a] - points[i - 1][a]) * k) / 6),
            );
        await send(end);
        await wait();
      },
      // the year's names and numbers on the paper
      sums = () =>
        page
          .locator('.u2-hsum > span')
          .evaluateAll((els) => els.map((e) => [e.firstChild.textContent, e.lastChild.textContent])),
      // the paper adds up, and says what the sim does; the map too
      adds = async (what) => {
        const s = (await sums()).map(([name, v]) => [name, number(v)]),
          L = await look(),
          y = await run('ui.herd.year'),
          q = L.look[y];
        const [barn, mown, spoils, eaten, left] = s.map(([, v]) => v);
        assert.equal(barn + mown + spoils + eaten, s[4][0] === 'Missing' ? -left : left, `the hay adds up: ${what}`);
        assert.deepEqual([barn, mown, spoils, eaten], [q.barn, q.mown, -q.spoils || 0, -q.eaten], what);
        const marks = await page.locator('.u2-cropf:not(.free) > div > div').evaluateAll((els) =>
          els.map((e) =>
            [...e.childNodes]
              .filter((n) => n.nodeType === 3)
              .map((n) => n.textContent)
              .join(''),
          ),
        );
        assert.equal(
          marks.reduce((n, x) => n + (x === 'rest' ? 0 : number(x)), 0),
          mown,
          `the hexes add up to what is mown: ${what}`,
        );
        const tabs = await page.locator('#u2Herd .u2-croptabs > span b').allTextContents();
        assert.deepEqual(
          tabs.map(number),
          L.look.map((x) => x.left),
          what,
        );
        const hay = await page.locator('.u2-hrow:not(.head) > b:last-child').allTextContents();
        assert(Math.abs(hay.reduce((n, x) => n + +x, 0) - q.eaten) <= 3, `the herd's hay is what is eaten: ${what}`);
      };
    await mode('animals');
    // the last row stands whole on the paper (Kim, 1 Jan 2027: the lambs were cut at its foot)
    const whole = async (what) => {
      const [foot, paper] = await page.evaluate(() => {
        const body = document.querySelector('#u2Herd .u2-cropbody');
        return [body.lastElementChild, body].map((e) => e.getBoundingClientRect().bottom);
      });
      assert(foot <= paper, `the last row on the paper, ${what}: ${foot}, ${paper}`);
    };
    assert(await page.locator('#u2Herd').isVisible(), 'the paper is there');
    assert.equal(
      await page.locator('#u2Herd [data-hud="herdlook"]').getAttribute('aria-pressed'),
      'true',
      'it only looks',
    );
    assert.equal(await page.locator('.u2-cropf').count(), 4);
    assert.deepEqual(await mows(), ['000', '000', '000', '000'], 'its plan holds no haymaking yet');
    await adds('as it is');
    for (const y of [1, 2, 0]) {
      await hud('herdyear', `[data-k="${y}"]`);
      await whole(`year ${y + 1}`);
    }
    await shot('1-open');
    const still = () => run('[cam.x, cam.y, cam.z].join()'),
      cam = await still();
    // looking, a tap opens a meadow's card and changes nothing
    const [a, b, c, d] = own.meadows;
    await on(a);
    assert.equal(await page.locator('#u2Herd [data-hud="herdmow"]').count(), 3);
    await on(a);
    // the scythe: a tap mows from this year on, and the task is on the plan; free ground is offered
    await hud('herdscythe');
    const tasks = () => run(`planNow().tasks.filter((t) => t.kind === 'hay').map((t) => t.site)`);
    assert((await page.locator('.u2-cropf.free').count()) >= 4, 'the meadows not mown and new ground in white');
    await shot('2-scythe');
    await on(a);
    assert.equal((await mows())[0], '111');
    assert.deepEqual(await tasks(), [a]);
    await adds('one mown');
    // a stroke over two, one undo
    await drag([await spot(b), await spot(c)]);
    assert.deepEqual((await mows()).slice(1, 3), ['111', '111'], 'a stroke mows what it goes over');
    await hud('herdundo');
    assert.deepEqual((await mows()).slice(0, 3), ['111', '000', '000'], `one stroke, one undo: ${await mows()}`);
    for (const i of [b, c, d]) if (!(await look()).meadows.find((m) => m.tile === i).mow[0]) await on(i);
    assert.deepEqual(await mows(), ['111', '111', '111', '111']);
    await shot('3-mown');
    // one taken out with the bin, and put back with the scythe
    await hud('herdlook');
    await on(b);
    await hud('herdbin');
    assert.equal((await mows())[1], '000');
    assert.equal(await page.locator('.u2-cropf').count(), 4, 'it stays on the map, at rest');
    await hud('herdscythe');
    await on(b);
    assert.equal((await mows())[1], '111', 'put back');
    // next year off on its card
    await hud('herdlook');
    await on(b);
    await hud('herdmow', '[data-y="1"]');
    assert.equal((await mows())[1], '101');
    await whole('a meadow');
    await shot('4-meadow');
    await on(b);
    // the herd: a tap culls, a second keeps; a swipe goes over several; the batches
    const cells = (k) => page.locator(`.u2-hcells[data-row="${k}"] button`),
      row = async (k) => (await look()).look[await run('ui.herd.year')].rows.find((r) => r.k === k),
      mid = async (k, i) => {
        const r = await cells(k).nth(i).boundingBox();
        return [r.x + r.width / 2, r.y + r.height / 2];
      };
    assert.equal(await cells('cow').count(), 3);
    assert.equal(await cells('ewe').count(), 8, 'twelve ewes in eight cells');
    assert([5, 6].includes((await row('lamb')).goes.length), 'the ram lambs go by the rule');
    await cells('cow').nth(1).tap();
    await wait();
    assert.deepEqual((await row('cow')).goes, [1]);
    assert.equal(await cells('cow').nth(1).getAttribute('aria-pressed'), 'true');
    await adds('a cow culled');
    await cells('cow').nth(1).tap();
    await wait();
    assert.deepEqual((await row('cow')).goes, []);
    const kept = [(await row('ewe')).goes, await run('ui.herd.past.length')];
    await drag([await mid('ewe', 3), await mid('ewe', 1)], 'touchCancel');
    const after = [(await row('ewe')).goes, await run('ui.herd.past.length')];
    assert.deepEqual(after, kept, 'a swipe the phone took picks none (page/away)');
    await drag([await mid('ewe', 3), await mid('ewe', 1)]);
    const swept = [0, 1, 2, 3, 4, 5, 6, 7]; // the old go by the rule already
    assert.deepEqual((await row('ewe')).goes, swept, 'three batches of two more');
    await shot('5-culled');
    await hud('herdundo');
    assert.notDeepEqual((await row('ewe')).goes, swept, 'a swipe is one undo');
    // the years: another cull next year tells in the one after; a year more and one fewer
    await hud('herdyear', '[data-k="1"]');
    await adds('next year');
    await cells('cow').nth(0).tap();
    await wait();
    const L = await look();
    assert.equal(L.look[1].rows.find((r) => r.k === 'cow').goes.length, 1);
    await hud('herdyears', '[data-by="1"]');
    assert.equal((await look()).years, 4);
    await adds('the fourth year');
    await hud('herdyears', '[data-by="-1"]');
    assert.equal((await look()).years, 3);
    await hud('herdyear', '[data-k="total"]');
    assert.equal(await page.locator('#u2Herd .u2-croprow').count(), 8);
    await whole('all years');
    await shot('6-all');
    assert.equal(await still(), cam, 'the map keeps still');
    // a new meadow begun on free ground, and given up by the undo
    await hud('herdyear', '[data-k="0"]');
    await hud('herdscythe');
    const free = await run(
      `(() => { const T = Sim.newMeadows(st, ${own.hid}, 8); if (!T.length) return -1; cam.x = w.hx[T[0].tile]; cam.y = w.hy[T[0].tile] + 40; redraw('all'); return T[0].tile; })()`,
    );
    assert(free >= 0, 'there is ground for another');
    await wait();
    await shot('7-ground');
    await on(free);
    assert(
      (await look()).meadows.some((m) => m.tile === free && m.making && m.mow[0]),
      'a new meadow',
    );
    assert((await tasks()).includes(free), 'its haymaking on the plan');
    await shot('8-new');
    await hud('herdundo');
    assert(!(await look()).meadows.some((m) => m.tile === free), 'given up');
    assert(!(await tasks()).includes(free));
    // no line of the paper runs out of it
    const out = await page.evaluate(() =>
      [...document.querySelectorAll('#u2Herd .u2-croppaper *')]
        .filter(
          (e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && !e.closest('svg'),
        )
        .map((e) => `${e.className} ${e.textContent.slice(0, 30)}`),
    );
    assert.deepEqual(out, []);
    // out: by its button, the plan's button, Projects, and the crop mode
    await mode('animals');
    assert(await page.locator('#u2Herd').isHidden(), 'a second tap leaves it');
    await mode('animals');
    await mode('crops');
    assert(await page.locator('#u2Herd').isHidden());
    assert(await page.locator('#u2Crops').isVisible(), 'the crops take its place');
    await mode('animals');
    assert(await page.locator('#u2Crops').isHidden());
    const button = () => page.locator('#u2PlanBtn').evaluate((b) => [b.ariaPressed, b.ariaLabel]);
    assert.deepEqual(await button(), ['true', 'Animal planning: tap to close']);
    await press('#u2PlanBtn');
    assert(await page.locator('#u2Herd').isHidden());
    assert(await page.locator('#u2Who').isHidden(), 'to the bare map');
    assert.deepEqual(await button(), ['false', 'Who goes where']);
    assert.deepEqual(errors, []);
    console.log('browser-herd: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
