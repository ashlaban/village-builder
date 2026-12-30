// @suite extended
// The market round a gathering, by taps on a phone's screen (Kim, 22 Dec 2026; page/ui2market, VB-2224): a gathering ahead keeps its mark
// over its green, the days until it at its shoulder, with the map far out too; a tap unfolds what its farms want, a good a row, whose tap
// shows the buyers; the bar's next tab what they have to spare; the catchment is outlined while it is open, and gone with it; what is
// ready leads on to the round. VB_SHOTS=folder keeps a picture of each step.
const { builtPage, dismissLife, routeAssets, dragTo, PAN } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const shots = process.env.VB_SHOTS || '';
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__mkt = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__mkt'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: shots ? 2 : 1,
      }),
      errors = [];
    page.setDefaultTimeout(30000);
    page.on('pageerror', (e) => errors.push(e.message));
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    const run = (s) => page.evaluate((x) => window.__mkt(x), s);
    let step = 0;
    const shot = async (name) => {
      if (!shots) return;
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(shots, `${++step}-${name}.png`) });
    };
    await page.goto('https://village.test/#pt7');
    await page.waitForSelector('#choose:not([hidden])');
    // a game starts planned by hand (Kim, 28 Dec 2026), and here the head's own rules plan: no one is chosen, then the suggested pawn is
    // taken over, on automatic as any pawn is
    await page.click('#chooseWatch');
    await run('Sim.inhabit(st, suggestedPawn()); 0');
    await page.waitForFunction(() => !document.getElementById('u2').hidden);
    // past the first gathering (the autumn's meetings choose where it is held), and on till the next year's orders
    const host = await run(`(async () => {
      setSpeed(0);
      for (let d = 0; d < 62; d++) {
        Sim.advance(st, 24);
        await new Promise((r) => setTimeout(r, 0));
      }
      stopIntro();
      const me = playedHouse().hh, g = marketsAll()[0], asks = st.asks.open;
      // a test's write: two of its farms have ordered a pot of the played household, which has them ready
      const near = g.villages.flatMap((v) => st.villages[v].farmsteads).map((i) => st.farmsteads[i].household)
        .filter((h) => h !== null && h !== me.id && st.households[h].holder !== null).slice(0, 2);
      asks.cookpot = (asks.cookpot || []).filter((a) => !near.includes(a.household));
      for (const household of near)
        asks.cookpot.push({ household, n: 1, made: st.t, basis: 'swap', maker: me.id, sought: Math.floor(st.t / (Sim.YEAR / 4)) });
      VB['sim/pottery'].potInUse(st, me);
      // the two ordered, beyond what its own house needs (which shifts with play)
      const pots = VB['sim/targets'].MADE.get('cookpot'),
        short = Math.ceil(VB['sim/targets'].need(st, me, 'cookpot') - pots.held(st, me)) + 2;
      for (let i = 0; i < short; i++) VB['sim/stores'].put(st, me, 'cookpot', 1, { kind: 'plot' });
      cam.z = zt = 0.45;
      cam.x = w.hx[st.villages[g.host].center];
      cam.y = w.hy[st.villages[g.host].center];
      u2Epoch++;
      redraw('all');
      return g.host;
    })()`);
    await dismissLife(page);
    await page.locator('#u2PlanBtn').tap(); // a new game starts with the plan put away
    const id = `mkt${host}`;
    await page.waitForFunction((k) => window.__mkt(`u2Anchor.has('${k}')`), id);
    await shot('mark');
    const tapMark = async () => {
      const [x, y] = await run(
        `{ const q = u2Anchor.get('${id}').el.getBoundingClientRect(); [q.left + q.width / 2, q.top + q.height / 2] }`,
      );
      await page.touchscreen.tap(x, y);
    };
    await tapMark();
    const panel = page.locator('.u2-anch.market .u2-abody');
    await panel.waitFor();
    await page.waitForFunction(() => window.__mkt('ui.sell.fit === 0'));
    const drag = () => dragTo(page, '.u2-anch.market .u2-abody', (x, y) => run(`(${PAN})(${x}, ${y})`));
    await drag();
    const whole = async (what) => {
      await page.waitForFunction(
        () =>
          window.__mkt('ui.sell.fit === 0') &&
          !document.querySelector('.u2-anch.market .u2-abody').getAnimations().length,
      );
      await drag();
      const b = await panel.boundingBox(),
        foot = await run('u2.ahead.getBoundingClientRect().top');
      assert(
        b.y >= 76 && b.y + b.height <= foot,
        `${what}: between the top bar and the plan: ${JSON.stringify(b)}, ${foot}`,
      );
    };
    await page.waitForTimeout(400); // the taps that soon after are not the panel's
    const box = await panel.boundingBox();
    assert(
      box.x >= 0 && box.x + box.width <= 390 && box.y >= 76,
      `the panel is whole on the screen: ${JSON.stringify(box)}`,
    );
    assert(await run('marketDrawn !== ""'), 'the catchment is outlined');
    assert.match(
      await panel.locator('.u2-mktwhen').innerText(),
      /I, days 1–3\s*(<1h|\d+h|[\d½]+d.*)\s*in \d+d/,
      'when it is held, the walk there, the days until it',
    );
    const M = await run(`JSON.stringify(Sim.marketRound(st, playedHouse().hh, ${host}))`).then(JSON.parse);
    const rows = () => panel.locator('[data-hud="mktgood"]').evaluateAll((L) => L.map((b) => b.dataset.good)),
      first = await rows(),
      seen = [...first];
    await shot('want');
    for (let k = 0; k < 5 && M.wants.length > new Set(seen).size; k++) {
      await panel.locator('[data-hud="mktmore"]').tap();
      await page.waitForTimeout(100);
      await whole('the goods after the first');
      seen.push(...(await rows()));
    }
    assert.deepStrictEqual(
      [...new Set(seen)], // a page with a row of two lines holds fewer, and starts with one already seen (marketShorter)
      M.wants.map((x) => x.good),
      'a row for each good wanted, the most worth first',
    );
    const pots = panel.locator('[data-good="cookpot"]');
    // round to the page that holds the pots
    for (let k = 0; k < 6 && !(await pots.count()); k++) {
      await panel.locator('[data-hud="mktmore"]').tap();
      await page.waitForTimeout(100);
    }
    await pots.tap();
    await panel.locator('.u2-mktwho').first().waitFor();
    assert.strictEqual(
      await panel.locator('.u2-mktwho button').count(),
      M.wants.find((x) => x.good === 'cookpot').buyers.length,
      'its buyers',
    );
    await whole('a good unfolded');
    await shot('buyers');
    await panel.locator('.u2-fact[data-k="spare"]').tap();
    await panel.getByText('To spare').first().waitFor();
    await whole('what they have to spare');
    await shot('spare');
    await run('marketShorter(20)'); // too tall by what no goods of it make up
    await panel.locator('.u2-fact[data-k="mfarms"]').tap();
    await shot('farms');
    await panel.locator('.u2-fact[data-k="want"]').tap();
    await panel.locator('[data-good="cookpot"]').tap(); // folded again
    await whole('what they want again');
    assert.deepStrictEqual(await rows(), first, 'as many goods as before another list was open');
    // round to the first goods again, then less room: the first of them still shown
    await run(
      `ui.panel.rows = 8, ui.panel.more = ${Math.ceil(M.wants.length / 8)}, ui.sell.fit = performance.now(), redraw('marks')`,
    );
    await whole('a list too long for its room');
    assert.strictEqual((await rows())[0], first[0], 'shortened from the goods that were shown');
    // one good over the six its room holds is not shown with them: the panel would be laid again without end
    const shown = await run(
      `{ const was = ui.panel.rows; ui.panel.rows = 6; const n = marketRows(Array(7).fill('<li class="u2-mktrow">')).split('u2-mktrow"').length - 1; ui.panel.rows = was; n }`,
    );
    assert(shown <= 6, `no more goods than its room holds: ${shown}`);
    await panel.locator('[data-hud="selljob"]').tap();
    await page.waitForSelector('[data-seg="buyers"]');
    assert(
      await run('ui.panel === null && marketDrawn === ""'),
      'on to the round: the market and its outline are gone',
    );
    await shot('sell');
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log('browser-market ok: the mark, what is wanted and by whom, what is to spare, and on to the round');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
