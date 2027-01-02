// @suite extended
// Status effects (page/ui2effects; Kim, 2 Jan 2027): one mark the same in the pawn's panel and where the pawn is small. A well pawn shows
// none; an ill, hungry, sleepless one in rags shows its marks on the folded portrait (the worst first, three at most), on its row in the
// people's list and, with their words, in its panel on every tab, where a tap unfolds why; nothing tells whether an ill pawn will live.
// SHOTS=DIR writes phone screenshots.
const { builtPage, routeAssets } = require('./lib/page');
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
    'window.__eff = { get st() { return st; }, played: () => played(), stop: () => setSpeed(0), row: (id) => anchorPeople([st.pawns[id]]), ' +
      'face: (id) => openFace(id), of: (id) => effectsOf(id), draw: () => { redraw("all"); renderHud(); } };\n' +
      HOOK,
  ),
);
assert(html.includes('window.__eff'), 'page hook exists');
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
    page.setDefaultTimeout(60000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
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
    await page.waitForFunction(() => !document.getElementById('u2').hidden && __eff.played() >= 0);
    const me = await page.evaluate(() => {
      __eff.stop();
      const p = __eff.st.pawns[__eff.played()];
      p.hunger = 0;
      if (p.sleep) p.sleep.owed = 0;
      __eff.draw();
      return p.id;
    });
    const words = (sel) => page.$$eval(sel, (ls) => ls.map((l) => l.title || l.textContent));
    assert.deepStrictEqual(await words('#u2Face .u2-effs i'), [], 'a well pawn has no mark');
    // all four at once
    await page.evaluate((id) => {
      const st = __eff.st,
        p = st.pawns[id];
      p.ill = { cause: 'illness', from: st.t - 30, until: st.t + 40 };
      p.hunger = 0.3;
      p.sleep = { ...(p.sleep || {}), owed: 14 };
      if (p.dress) p.dress.worth = 0;
      __eff.draw();
    }, me);
    const all = await page.evaluate((id) => __eff.of(id).map((e) => [e.k, e.level]), me);
    assert.deepStrictEqual(
      all.slice(0, 3),
      [
        ['ill', 'problem'],
        ['hungry', 'warning'],
        ['tired', 'warning'],
      ],
      'the worst first',
    );
    const small = ['Ill', 'Hungry', 'Short of sleep'];
    assert.deepStrictEqual(await words('#u2Face .u2-effs i'), small, 'on the folded portrait');
    assert(!(await page.$('#u2Face .u2-eff')), 'the portrait has the marks alone');
    await shot('1-portrait');
    const row = await page.evaluate((id) => __eff.row(id), me);
    for (const w of small) assert(row.includes(`title="${w}"`), `${w} on the row in the people's list`);
    // the same marks in the panel, on every tab
    await page.click('#u2Face');
    await page.waitForSelector('#u2Facep .u2-eff[data-k="eff-ill"]');
    for (const tab of ['sum', 'needs', 'rel']) {
      await page.click(`#u2Facep .u2-ftab[data-k="${tab}"]`);
      await page.waitForSelector(`#u2Facep .u2-ftab[data-k="${tab}"][aria-selected="true"]`);
      const got = await page.$$eval('#u2Facep .u2-eff span', (ls) => ls.map((l) => l.textContent));
      assert.deepStrictEqual(got.slice(0, 3), small, `in the panel on ${tab}`);
      await shot(`2-panel-${tab}`);
    }
    const look = (sel) => page.$eval(sel, (i) => [i.className, i.innerHTML]);
    assert.deepStrictEqual(
      await look('#u2Facep .u2-eff[data-k="eff-ill"] i'),
      await look('#u2Face .u2-effs i'),
      'one mark: the same icon and colour in both',
    );
    await page.click('#u2Facep .u2-ftab[data-k="sum"]');
    await page.waitForTimeout(500); // a tap just after another is ignored (ui.tapAt)
    await page.click('#u2Facep .u2-eff[data-k="eff-hungry"]');
    await page.waitForSelector('#u2Facep .u2-effwhy');
    assert(/30%/.test(await page.textContent('#u2Facep .u2-effwhy')), 'a tap unfolds why');
    await shot('3-why');
    // an illness that kills and one that passes read the same
    const ill = (passes) =>
      page.evaluate(
        ([id, passes]) => {
          const st = __eff.st;
          st.pawns[id].ill = { cause: 'illness', from: st.t - 30, until: st.t + 40, ...(passes ? { passes } : {}) };
          return JSON.stringify(__eff.of(id)[0]);
        },
        [me, passes],
      );
    assert.strictEqual(await ill(true), await ill(false), 'whether the pawn will live is not told');
    // those it knows carry theirs on their rows
    const wife = await page.evaluate((id) => {
      const st = __eff.st,
        other = Sim.relationsOf(st, id)[0].id;
      Object.assign(st.pawns[other], { hunger: 0.6, ill: { cause: 'illness', from: st.t, until: st.t + 40 } });
      __eff.draw();
      return other;
    }, me);
    await page.click('#u2Facep .u2-ftab[data-k="rel"]');
    await page.waitForSelector(`#u2Facep .u2-fwho[data-pawn="${wife}"] .u2-effs i`);
    assert.deepStrictEqual(
      await words(`#u2Facep .u2-fwho[data-pawn="${wife}"] .u2-effs i`),
      ['Ill', 'Hungry'],
      'on a row',
    );
    await shot('4-rows');
    // worn out by long days, and resting today (sim/worn): each its own mark, the rest's green
    await page.evaluate(
      ([id, other]) => {
        const { pawns, t } = __eff.st;
        for (const i of [id, other]) Object.assign(pawns[i], { ill: undefined, hunger: 0 });
        pawns[id].sleep.owed = 0;
        if (pawns[id].dress) pawns[id].dress.worth = 100;
        pawns[id].worn = { hours: 10.9, today: 0, off: [Math.floor(t / 24) + 2] };
        pawns[other].worn = { hours: 11.6, today: 0, off: [Math.floor(t / 24)] };
        __eff.draw();
      },
      [me, wife],
    );
    await page.waitForTimeout(500);
    await page.waitForSelector(`#u2Facep .u2-fwho[data-pawn="${wife}"] .u2-effs i.ag`);
    assert.deepStrictEqual(await words(`#u2Facep .u2-fwho[data-pawn="${wife}"] .u2-effs i`), ['Worn out', 'Resting']);
    await shot('5-worn-rows');
    await page.click('#u2Facep .u2-ftab[data-k="sum"]');
    await page.waitForTimeout(500);
    await page.click('#u2Facep .u2-eff[data-k="eff-worn"]');
    await page.waitForSelector('#u2Facep .u2-effwhy');
    assert(/10\.9h.*in 2 days/.test(await page.textContent('#u2Facep .u2-effwhy')), 'why, and when it rests');
    await shot('5-worn');
    assert.deepStrictEqual(errors, []);
    console.log('browser-effects: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
