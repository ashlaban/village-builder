// @suite extended
// Planned islands in the page (gen/isles; Kim, 24 Dec 2026), in real Chromium on a phone's screen: the editor's Islands choice shows its
// settings, Regenerate raises the islands asked for, Play starts a game there, and that game, saved to a slot, comes back on the same land after a
// reload. `node tests/browser-planned.js OUTDIR` also leaves screenshots in OUTDIR.
const { builtPage, setPace, routeAssets } = require('./lib/page');
const { chromium } = require('playwright'),
  assert = require('node:assert'),
  fs = require('fs'),
  path = require('path');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '..', 'node_modules/pixi.js/dist/pixi.min.js')),
  out = process.argv[2] || null;
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined }),
    page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: out ? 2 : 1,
      hasTouch: true,
    }),
    errors = [];
  page.setDefaultTimeout(90000);
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.stack || e.message));
  await page.route(/^https?:\/\//, (r) =>
    /pixi(\.min)?\.js/.test(r.request().url())
      ? r.fulfill({ contentType: 'application/javascript', body: pixi })
      : r.fulfill({ contentType: 'text/css', body: '' }),
  );
  await routeAssets(page);
  await page.route('https://village.test/', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: browserHTML(
        builtPage().replace(
          HOOK,
          `${HOOK} window.__isles = { get st() { return st; }, get w() { return w; }, get unsaved() { return unsaved; }, storeSave: (k) => storeSave(k) };`,
        ),
      ),
    }),
  );
  const shot = (name) => out && page.screenshot({ path: path.join(out, name) }),
    set = (id, v) =>
      page.evaluate(
        ([i, x]) => {
          const e = document.getElementById(i);
          e.value = x;
          e.dispatchEvent(new Event('input', { bubbles: true }));
        },
        [id, String(v)],
      ),
    raised = () =>
      page.waitForFunction(
        () =>
          !document.getElementById('edGo').disabled &&
          !document.getElementById('edFacts').hidden &&
          document.getElementById('edBar').hidden,
      ),
    playing = () =>
      page.waitForFunction(
        () =>
          document.getElementById('loader').classList.contains('done') &&
          !!window.__isles.st &&
          document.getElementById('landing').hidden &&
          document.getElementById('editor').hidden &&
          !document.body.classList.contains('demo'),
      ),
    land = () =>
      page.evaluate(() => {
        const w = window.__isles.w,
          seen = new Uint8Array(w.N),
          sizes = [];
        let sum = 0;
        for (let s = 0; s < w.N; s++) {
          sum = (Math.imul(sum, 31) + Math.round(w.he[s] * 1e5) + w.river[s]) | 0;
          if (w.ocean[s] || seen[s]) continue;
          const q = [s];
          seen[s] = 1;
          for (let h = 0; h < q.length; h++)
            for (let d = 0; d < 6; d++) {
              const j = w.nb[q[h] * 6 + d];
              if (j >= 0 && !w.ocean[j] && !seen[j]) ((seen[j] = 1), q.push(j));
            }
          sizes.push(q.length);
        }
        return { sum, cols: w.COLS, rows: w.ROWS, islands: sizes.filter((n) => n > 40).length };
      });
  await page.goto('https://village.test/');
  await page.waitForFunction(() => !document.getElementById('landing').hidden);
  await page.evaluate(() => document.getElementById('landEdit').click());
  await raised();
  assert(
    await page.evaluate(() => document.getElementById('edPlan').hidden),
    'the settings are put away while the islands fall as they may',
  );
  await set('edSeed', 7);
  await set('edIsles', 'planned');
  assert(await page.evaluate(() => !document.getElementById('edPlan').hidden), 'and shown once they are planned');
  await page.evaluate(() => document.getElementById('edIsles').scrollIntoView({ block: 'start' }));
  await shot('1-settings.png');
  await page.evaluate(() => document.getElementById('edGo').click());
  await raised();
  await page.waitForTimeout(1500);
  await shot('2-islands.png');
  assert.strictEqual((await land()).islands, 9, 'one large, two medium and six small islands');
  await set('edSmall', 2);
  await set('edIsleGap', 2);
  await page.evaluate(() => document.getElementById('edGo').click());
  await raised();
  const made = await land();
  assert.strictEqual(made.islands, 5, 'the islands asked for');
  // a game there, saved and gone on with after a reload
  await page.evaluate(() => document.getElementById('edPlay').click());
  await playing();
  await setPace(page, 0);
  assert.deepStrictEqual(await land(), made, 'the game is played on the land shown');
  assert.strictEqual(await page.evaluate(() => window.__isles.unsaved), false, 'and can be saved');
  assert.strictEqual(await page.evaluate(() => window.__isles.w.made.isles.gap), 2, 'with the distance asked for');
  const at = await page.evaluate(async () => {
    const { st } = window.__isles,
      was = [st.t, st.pawns.length, st.scenario]; // the save is of this moment
    await window.__isles.storeSave('1');
    return was;
  });
  await page.reload();
  await page.waitForFunction(() => !document.getElementById('landing').hidden);
  await page.evaluate(() => document.getElementById('landLoad').click());
  await page.waitForSelector('#savesBody [data-load]');
  await shot('3-saves.png');
  await page.evaluate(() => document.querySelector('#savesBody [data-load]').click());
  await playing();
  await setPace(page, 0);
  assert.deepStrictEqual(await land(), made, 'the save comes back on the same land');
  assert.deepStrictEqual(
    await page.evaluate(() => [window.__isles.st.t, window.__isles.st.pawns.length, window.__isles.st.scenario]),
    at,
  );
  await page.waitForTimeout(3000);
  await shot('4-loaded.png');
  assert.deepStrictEqual(errors, [], 'no errors in the page');
  await browser.close();
  console.log('browser-planned: ok');
})().catch((e) => {
  console.error('BROWSER ISLES FAIL:', e.message);
  process.exit(1);
});
