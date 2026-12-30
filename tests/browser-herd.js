// @suite extended
// Plan's animal mode (Kim, 30 Dec 2026; page/ui2herd): the animal button in the mode corner opens the herd over its winter's hay; a tap on
// a meadow plans its mowing and its hay joins the bar, a second takes it back; a row tapped shows its own numbers; the plan's other
// panels return by their buttons.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..'),
  shots = process.env.VB_SHOTS; // a folder for pictures of the steps, when named
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__keep = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__keep'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: shots ? 2 : 1,
      }),
      errors = [],
      run = (s) => page.evaluate((x) => window.__keep(x), s),
      shot = (name) => (shots ? page.screenshot({ path: path.join(shots, `${name}.png`) }) : null);
    page.setDefaultTimeout(+(process.env.VB_WAIT || 90000));
    page.on('pageerror', (e) => errors.push(e.message));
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
    // a summer morning; two cows, a heifer and six ewes, less hay than they eat, and two meadows with their grass standing
    await run(`setSpeed(0); for (let i = 0; i < 32; i++) Sim.advance(st, 24); 0`);
    const own = await run(`(() => {
      const hh = st.households[st.pawns[played()].household], f = st.farmsteads[hh.farmstead], H = VB['sim/herds'], M = VB['sim/meadows'],
        Y = VB['sim/rules'].YEAR;
      hh.herds.forEach((k) => { const d = st.herds[k]; d.cull = []; if (d.head) d.head = []; else d.ewes = d.rams = d.lambs = 0; });
      const c = H.herdOf(st, hh, 'cattle') || H.makeHerd(st, hh, 'cattle'), s = H.herdOf(st, hh, 'sheep') || H.makeHerd(st, hh, 'sheep');
      H.addHead(st, c, 'f', st.t - 4 * Y, 'cow'); H.addHead(st, c, 'f', st.t - 5 * Y, 'cow');
      H.addHead(st, c, 'f', st.t - 1.5 * Y, 'heifer');
      H.addHead(st, c, 'm', st.t - 13 * Y, 'ox'); // past its years: the count sends it whatever the hay
      s.ewes = 6;
      const S = VB['sim/stores']; { const n = S.heldOf(hh, 'hay'); if (n > 0) S.take(st, hh, 'hay', n, 'fodder'); }
      S.put(st, hh, 'hay', 30, 'mow');
      cam.z = zt = 1; centreOn(f.house); cam.y += 150; redraw('all');
      return { meadows: f.meadows.map((m) => [m.tile, m.stage]), plan: planNow().tasks.filter((t) => t.kind === 'hay').map((t) => t.site), cal: Sim.cal(st.t) };
    })()`);
    await page.waitForTimeout(400);
    await dismissLife(page);
    // by the corner: the mode, Plan, its animal button
    const mode = async (sub) => {
      await page.locator('#u2Mode').click();
      if (!(await page.locator(`[data-sub="${sub}"]`).isVisible())) await page.locator('[data-mode="plan"]').click();
      await page.locator(`[data-sub="${sub}"]`).click();
    };
    await mode('animals');
    await page.waitForSelector('.u2-herd:not([hidden]) .u2-jrow.herd');
    await page.waitForTimeout(400);
    await shot('1-herd');
    const row = (k) => page.locator(`.u2-jrow.herd[data-key="${k}"]`),
      chip = (k) => row(k).locator('.u2-jchip').innerText(),
      sums = async () => (await chip('hay')).split(' of ').map((x) => +x);
    const keys = await page.locator('.u2-jrow.herd').evaluateAll((els) => els.map((e) => e.dataset.key));
    // the order the count keeps them in: the ox past its years, sent whatever the hay, last
    assert.deepEqual(keys, ['hay', 'cow', 'heifer', 'ewe', 'spare', 'ox goes'], JSON.stringify(own));
    const need = await run(`VB['sim/rules'].stallAhead(Sim.cal(st.t)) * (1 + 1 + 0.6 + 6 * 0.2) * 1.1`),
      [hay, eats] = await sums();
    assert.equal(eats, Math.round(need), 'the winter of the herd, by the rates of the rules');
    assert.match(await page.locator('.u2-hsum').innerText(), new RegExp(`^${eats - hay} hay short$`));
    assert.deepEqual(
      [await chip('cow'), await chip('heifer'), await chip('ewe'), await chip('ox goes')],
      ['1 of 2 fed', 'not fed', 'not fed', 'too old'],
    );
    // a tap on a hex with hay plans its mowing, and its hay joins the bar
    const at = JSON.parse(
      await run(`(() => {
        const r = stageBox(), p = ui.herdAt.filter((p) => !p.on).map((p) => ({ ...p, x: r.left + r.width / 2 + (w.hx[p.tile] - cam.x) * cam.z,
          y: r.top + r.height / 2 + (w.hy[p.tile] - cam.y) * cam.z }));
        return JSON.stringify(p.filter((p) => { const e = document.elementFromPoint(p.x, p.y); return e && !e.closest('#u2 button, .u2-card, .u2-top'); })
          .sort((a, b) => b.own - a.own)[0] || null);
      })()`),
    );
    assert(at, 'a hex with hay is in view');
    const planned = () => run(`planNow().tasks.some((t) => t.kind === 'hay' && t.site === ${at.tile})`),
      cam = () => run('[cam.x, cam.y, cam.z].join()'),
      before = await cam();
    await page.touchscreen.tap(at.x, at.y);
    await page.waitForTimeout(700);
    assert(await planned(), 'the mowing is in the plan');
    assert(Math.abs((await sums())[0] - hay - at.hay) <= 1, 'its hay joins the bar');
    assert.equal(await cam(), before, 'the map keeps still');
    await shot('2-mown');
    assert.equal(await chip('cow'), 'fed', 'and feeds both the cows');
    await row('cow').locator('.u2-jname').click();
    await page.waitForTimeout(300);
    assert.match(
      await page.locator('.u2-hmore').innerText(),
      /21[\s\S]*10 meals[\s\S]*4 years/,
      'a row tapped: what one eats and gives, and who they are',
    );
    await shot('3-cow');
    await page.touchscreen.tap(at.x, at.y);
    await page.waitForTimeout(700);
    assert(!(await planned()), 'a second tap takes it back');
    assert.equal((await sums())[0], hay);
    // early in spring, the herd still in the byre: hay mown next summer is no help to it
    const spring = await run(`(() => {
      const V = herdView(playedHouse().hh, [{ tile: ${at.tile}, hay: 38, own: true, on: true }]), t = st.t;
      st.t = Math.floor(st.t / VB['sim/rules'].YEAR) * VB['sim/rules'].YEAR + 24 * 2;
      const S = herdView(playedHouse().hh, [{ tile: ${at.tile}, hay: 38, own: true, on: true }]);
      st.t = t;
      return [V.soon, S.soon, S.days];
    })()`);
    assert.deepEqual(spring.slice(0, 2), [true, false], `planned hay counts for the winter after it: ${spring}`);
    // back to the plan by its own button, and by the crop button of the corner
    await page.locator('[data-hud="projects"]').first().click();
    await page.waitForTimeout(500);
    assert(await page.locator('.u2-herd').isHidden(), 'Projects takes its place');
    assert(await page.locator('#u2Proj').isVisible());
    await mode('animals');
    await page.waitForTimeout(400);
    assert(await page.locator('#u2Proj').isHidden());
    await page.locator('[data-hud="herdoff"]').click();
    await page.waitForTimeout(400);
    assert(await page.locator('.u2-herd').isHidden(), 'its own button closes it');
    await mode('animals');
    await mode('crops');
    await page.waitForTimeout(400);
    assert(await page.locator('.u2-herd').isHidden(), 'and the crop button');
    assert.deepEqual(errors, []);
    console.log('browser-herd: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
