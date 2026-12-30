// @suite extended
// Proposals in the page (page/ui2offer; Kim, 26 Dec 2026): a proposal to the played pawn puts its proposer's face in the alert column, with
// its line beside it for a while, and the game runs on; a tap unfolds what is given and asked, with No and Yes; Yes carries it out and
// takes the face away; a match stands the same way, with no card and no pause.
// SHOTS=DIR writes phone screenshots.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '..', 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(
  builtPage().replace(
    HOOK,
    'window.__offerTest = { get st() { return st; }, get Sim() { return Sim; }, get speed() { return speed; }, ' +
      'setSpeed: (v) => setSpeed(v), played: () => played(), stale: () => alertsStale() };\n' +
      HOOK,
  ),
);
assert(html.includes('window.__offerTest'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: process.env.SHOTS ? 2 : 1,
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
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
    const shot = async (name) => {
      if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
    };
    await page.goto('https://village.test/#pt7');
    await page.waitForSelector('#choose:not([hidden])');
    await page.locator('button', { hasText: 'Play as' }).first().click();
    await page.waitForFunction(() => !document.getElementById('u2').hidden && __offerTest.played() !== null);
    await dismissLife(page);
    const cast = await page.evaluate(() => {
      const { st } = __offerTest,
        me = st.pawns[__offerTest.played()];
      const hh = st.households[me.household],
        buyer = st.households.find((h) => !h.dissolved && h.id !== hh.id && h.holder !== null);
      VB['sim/stores'].put(st, hh, 'tar', 4, 'away');
      __offerTest.setSpeed(1);
      return { me: me.id, buyer: buyer.holder, name: st.pawns[buyer.holder].given };
    });
    await page.waitForTimeout(500);
    // 1. a neighbour asks to buy tar: the face, its line, and the game runs on
    const FACE = '#u2Acol .u2-yalert:has(.u2-oface)';
    const made = await page.evaluate(({ me, buyer }) => {
      const { st } = __offerTest,
        r = VB['sim/commands'].issue(st, {
          actor: buyer,
          verb: 'offer',
          target: me,
          args: { basis: 'sale', wants: { good: 'tar', n: 1 }, gives: { good: 'grain', n: 60 } },
          source: 'planner',
        });
      __offerTest.stale();
      return r;
    }, cast);
    assert.strictEqual(made, true);
    await page.waitForSelector(FACE);
    await page.waitForTimeout(700);
    assert.strictEqual(
      await page.locator('#u2Acol .u2-ypanel').count(),
      0,
      'nothing opens by itself (Kim, 30 Dec 2026)',
    );
    assert.ok((await page.getAttribute(FACE, 'aria-label')).includes(`${cast.name} asks to buy`), 'its face says who');
    assert.strictEqual(await page.evaluate(() => __offerTest.speed), 1, 'the game runs on');
    await shot('offer-arrives');
    await page.click(FACE);
    await page.waitForSelector('.u2-opanel');
    const box = await page.evaluate(() => {
      const { x, width } = document.querySelector('.u2-opanel').getBoundingClientRect();
      return { x, width };
    });
    assert.ok(box.x >= 0 && box.x + box.width <= 390, `the panel is on the screen: ${JSON.stringify(box)}`);
    assert.ok(/4 days to answer/.test(await page.textContent('.u2-opanel')), await page.textContent('.u2-opanel'));
    await shot('offer-open');
    const low = await page.evaluate(() =>
      Math.min(...[...document.querySelectorAll('.u2-oacts button')].map((b) => b.getBoundingClientRect().height)),
    );
    assert.ok(low >= 40, `a thumb hits it: ${low}`);
    await page.click('.u2-oacts [data-yes="1"]');
    await page.waitForFunction((f) => !document.querySelector(f), '.u2-opanel');
    assert.ok(/Agreed with/.test(await page.textContent('#u2Acol .u2-oslip')), 'what came of it is said');
    assert.ok(await page.evaluate((id) => !__offerTest.st.offers.some((o) => o.from === id), cast.buyer), 'closed');
    await shot('offer-agreed');
    // 2. a match: the same face, no card, no pause
    const match = await page.evaluate(() => {
      const { st, Sim } = __offerTest,
        R = VB['sim/records'],
        free = (sex) =>
          st.pawns.filter(
            (q) => q.sex === sex && q.age >= 18 && q.household !== null && !VB['sim/unwed'].notFreeWhy(st, q),
          );
      // a man and a woman of two homes, both free: the woman is played, and it is asked of who speaks for her
      const [m, f] = free('m')
        .flatMap((x) => free('f').map((y) => [x, y]))
        .find(([x, y]) => x.household !== y.household && R.spokesmanOf(st, x.id) !== R.spokesmanOf(st, y.id));
      const home = m.household;
      Sim.inhabit(st, f.id);
      const r = VB['sim/commands'].issue(st, {
        actor: R.spokesmanOf(st, m.id),
        verb: 'offer',
        target: R.spokesmanOf(st, f.id),
        args: { basis: 'match', gives: { man: m.id, home }, wants: { woman: f.id }, due: st.t + 24 },
        source: 'asking',
      });
      __offerTest.stale();
      return r;
    });
    assert.strictEqual(match, true);
    await page.waitForFunction(() =>
      [...document.querySelectorAll('#u2Acol .u2-yalert')].some((b) => /would marry you/.test(b.ariaLabel)),
    );
    assert.ok(!(await page.locator('#u2Life .u2-lifecard').isVisible()), 'no card');
    assert.strictEqual(await page.evaluate(() => __offerTest.speed), 1, 'no pause');
    await shot('match-arrives');
    await page.click('#u2Acol .u2-yalert[aria-label*="would marry you"]');
    await page.waitForSelector('.u2-opanel');
    assert.ok(/12 days to answer/.test(await page.textContent('.u2-opanel')), await page.textContent('.u2-opanel'));
    await shot('match-open');
    await page.click('.u2-oacts [data-yes="0"]');
    await page.waitForFunction((f) => !document.querySelector(f), '.u2-opanel');
    assert.strictEqual(
      await page.evaluate(() => __offerTest.Sim.offersTo(__offerTest.st, __offerTest.played()).length),
      0,
    );
    assert.deepStrictEqual(errors, []);
    console.log('browser-offers: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
