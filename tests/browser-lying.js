// @suite extended
// The household's things lying on the ground, on a phone (Kim, 30 Dec 2026; page/ui2lying): a small red triangle stands over each tile
// where a load of the played household's lies, in any season, and over no neighbour's; a tap on it opens the tile and says what lies
// there, its ring offering Carry home, which puts it into the plan; it goes once the load is taken up. No page error.
const { builtPage, setPace, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '../node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
const html = browserHTML(
  builtPage().replace(
    HOOK,
    HOOK +
      ' window.__ly = { get st() { return st; }, house: () => playedHouse(), at: () => ui.at, tasks: () => planNow().tasks.filter((t) => t.kind === "carryhome").map((t) => t.site), shut: () => closePlace(), fresh: () => redraw("all"), ' +
      // whether tile i has its triangle, asked at 10x h game hours from now
      'shownIn: (i, h) => { const was = [speed, st.t]; speed = 10; st.t += (h * Sim.DAY) / 24; const on = lyingShown(playedHouse().hh).has(i); [speed, st.t] = was; return on; }, ' +
      'view: (i, z) => { stopIntro(); cam.x = w.hx[i]; cam.y = w.hy[i] - 90; cam.z = zt = z; vel.x = vel.y = 0; } };',
  ),
);
assert(html.includes('window.__ly'), 'page hook exists');
const SHOTS = process.env.VB_SHOTS; // a folder: the screens as pictures
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 699 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      }),
      errors = [];
    page.setDefaultTimeout(60000);
    page.on('pageerror', (e) => errors.push(e.message));
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    await page.goto('https://village.test/');
    await page.waitForFunction(() => !document.getElementById('landing').hidden);
    await page.click('#landNew');
    await page.click('[data-sc="founders"]');
    await page.selectOption('#genSize', 's');
    await page.fill('#genSeed', '7');
    await page.locator('#genForm').evaluate((f) => f.dispatchEvent(new Event('submit', { cancelable: true })));
    await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, {
      timeout: 120000,
    });
    await page.click('#choosePlay');
    await setPace(page, 0);
    const shot = (k) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${k}.png`) });
    const marks = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('#u2Pins > .u2-lying')].map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width };
        }),
      );
    const none = (await marks()).length;
    // two loads of timber and hay on one tile, sheaves on a field of the farm (which has a pin of its own), and a neighbour's grain
    const T = await page.evaluate(() => {
      const { st, house, view, fresh } = window.__ly,
        { hh, f } = house(),
        w = st.w,
        L = VB['sim/lying'],
        own = { type: 'household', id: hh.id },
        used = new Set([...st.farmsteads.flatMap((x) => [x.house, ...x.fields.map((q) => q.tile)])]),
        free = [...Array(w.N).keys()]
          .filter((i) => !w.water[i] && !used.has(i))
          .sort(
            (a, b) =>
              Math.hypot(w.hx[a] - w.hx[f.house], w.hy[a] - w.hy[f.house]) -
              Math.hypot(w.hx[b] - w.hx[f.house], w.hy[b] - w.hy[f.house]),
          ),
        other = st.households.find((x) => x.id !== hh.id && !x.dissolved);
      const a = free[2],
        b = f.fields.length ? f.fields[0].tile : free[7],
        c = free[12];
      const n = VB['sim/rules'].TRAVEL.load;
      L.leave(st, 'leftTimber', 3 * n, a, own);
      L.leave(st, 'hay', n, a, own);
      L.leave(st, 'leftGoods', 2, b, own, { of: { good: 'cloth' } });
      L.leave(st, 'leftTimber', 3 * n, c, { type: 'household', id: other.id });
      view(f.house, 1.3);
      fresh();
      return { a, b, c };
    });
    await page.waitForFunction((n) => document.querySelectorAll('#u2Pins > .u2-lying').length === n, none + 2);
    await page.waitForTimeout(1200);
    await shot('1-map');
    const two = await marks();
    assert(
      two.every((m) => m.width > 12),
      `readable at the zoom the game opens at: ${JSON.stringify(two)}`,
    );
    // a tap on the timber's triangle opens its tile, with the words of what lies there
    const at = await page.evaluate(() => {
      const el = [...document.querySelectorAll('#u2Pins > .u2-lying')].at(-2).getBoundingClientRect();
      return [el.left + el.width / 2, el.top + el.height / 2];
    });
    await page.touchscreen.tap(...at);
    await page.waitForFunction((a) => window.__ly.at() === a, T.a);
    await page.waitForTimeout(600);
    await shot('2-tap');
    const words = await page.evaluate(() => document.getElementById('u2Pins').textContent);
    assert(/Yours, lying here: timber, hay/.test(words), `the tile says what lies there: ${words}`);
    // and its ring offers to carry it home: a tap names the act, the next puts it into the plan (Kim, 30 Dec 2026; sim/carryhome)
    const home = page.locator('#u2Pins button[data-chain="carryhome"]').first();
    await home.tap();
    await page.waitForTimeout(600);
    await shot('3-carry');
    if (!(await page.evaluate(() => window.__ly.tasks().length))) await home.tap();
    await page.waitForFunction((a) => window.__ly.tasks().includes(a), T.a);
    await page.waitForTimeout(600);
    await shot('4-planned');
    // taken up, it goes
    await page.evaluate(() => {
      const { st, house, shut, fresh } = window.__ly;
      for (const l of [...VB['sim/lying'].ownedPiles(st, { type: 'household', id: house().hh.id })])
        VB['sim/lying'].take(st, l.id, Infinity);
      shut();
      fresh();
    });
    await page.waitForFunction(() => document.querySelectorAll('#u2Pins > .u2-lying').length === 0);
    // at 10x what is set down and soon taken up again gets none, which would only flash (Kim, 1 Jan 2027); what stays does, and keeps it
    const late = await page.evaluate((i) => {
      const { st, house, shownIn } = window.__ly;
      VB['sim/lying'].leave(st, 'leftTimber', 9, i, { type: 'household', id: house().hh.id });
      return [0, 10, 31, 32].map((h) => shownIn(i, h));
    }, T.a);
    assert.deepStrictEqual(late, [false, false, true, true], 'a triangle at 10x only over what has lain a while');
    assert.deepStrictEqual(errors, []);
    console.log('ok: a red triangle over the things of the household lying on the ground, and none over a neighbour’s');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
