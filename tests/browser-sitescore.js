// @suite extended
// The House sites overlay on a phone (Kim, 31 Dec 2026: the Populous game crashed on a tap on an alert; the one of a child with no farm
// waiting opens it): the land is scored over the frames, not in the tap; only what the overlay shows of a site is kept; its drawing is
// small; and once the land in use changes, scoring the tiles near the change gives what scoring them all does.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '../node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__run = (code) => eval(code);\n' + HOOK));
assert(html.includes('window.__run'), 'page hook exists');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 664 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
      }),
      errors = [];
    page.setDefaultTimeout(90000);
    page.on('pageerror', (e) => errors.push(e.message));
    // the largest pile of corners handed to the graphics card
    await page.addInitScript(() => {
      window.__most = 0;
      const C = WebGL2RenderingContext.prototype;
      for (const k of ['bufferData', 'bufferSubData']) {
        const was = C[k];
        C[k] = function (...a) {
          for (const x of a) if (ArrayBuffer.isView(x)) window.__most = Math.max(window.__most, x.byteLength);
          return was.apply(this, a);
        };
      }
    });
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    const run = (code) => page.evaluate((c) => window.__run(c), code);
    await page.goto('https://village.test/#pt7');
    await page.waitForSelector('#choose:not([hidden])');
    await page.locator('button', { hasText: 'Play as' }).first().click();
    await page.waitForFunction(() => !document.getElementById('u2').hidden);
    await dismissLife(page);
    await run('setSpeed(0); stopIntro(); 0');
    const kid = await run('kidsHome(played())[0] ?? null');
    await page.waitForTimeout(1500);
    await page.evaluate(() => (window.__most = 0));
    // the alert's Build, as a tap does it
    assert(
      await run(`UI_CLICKS.openSite({ pawn: ${kid} }); !!hsSiteRound && hsSiteBand === null`),
      'the tap does not score the land',
    );
    const done = () => page.waitForFunction(() => window.__run('!hsSiteRound && !!hsSiteBand'));
    // what is scored is shown as it comes, the whole map not waited for (Kim, 2 Jan 2027)
    await page.waitForFunction(() => window.__run('!!hsSiteBand'));
    const early = await run('hsSiteRound ? hsSiteRound.n / hsSiteRound.of : 1');
    assert(early < 0.3, `sites are shown before the map is scored: at ${Math.round(100 * early)}%`);
    await done();
    await page.waitForTimeout(300);
    const most = await page.evaluate(() => window.__most),
      sites = await run('hsSiteWorths.size');
    console.log(`${sites} sites, the largest drawing ${Math.round(most / 1000)} kB`);
    assert(sites > 100, 'the map has sites');
    assert(most < 400 * sites + 200000, `the shade is drawn small: ${most} bytes for ${sites} sites`);
    assert.strictEqual(
      await run(`[...new Set([...hsSiteWorths.values()].flatMap((s) => Object.keys(s)))].sort().join()`),
      'cost,short,startup,used',
      'nothing more of a site is kept',
    );
    // a tile in the middle of the sites taken in use: those near it are scored again, and all then are as if scored afresh
    const n = await run(`(() => { const c = playedHouse().f.house;
      const t = [...hsSiteWorths.keys()].reduce((a, b) => (VB['sim/hex'].hexSteps(w, b, c) < VB['sim/hex'].hexSteps(w, a, c) ? b : a));
      window.__was = JSON.stringify([...hsSiteWorths].sort((a, b) => a[0] - b[0]));
      st.used.add(t); hsBeginSites(); return hsSiteRound.of; })()`);
    assert.strictEqual(n, 0, 'only the tiles near the change are scored');
    await done();
    const same = await run(`(() => { const all = new Map(), run = hsRunNow();
      for (const _ of hsSiteScores(run, hsSiteTiles().tiles, hsSiteWells(run), all));
      const of = (m) => JSON.stringify([...m].sort((a, b) => a[0] - b[0]));
      return [of(all) === of(hsSiteWorths), of(all) !== window.__was]; })()`);
    assert.deepStrictEqual(same, [true, true], 'the change is read, and near it alone');
    // let go of while put away, its drawing goes; shown again, the sites are there at once, not scored again
    const again = await run(`(() => { const o = OVERLAYS.find((x) => x.id === 'sitescore');
      chooseOverlay(null); letGo(o); const gone = hsSiteBand === null, n = hsSiteWorths.size;
      chooseOverlay('sitescore'); return [gone, n > 100, !!hsSiteBand, !hsSiteRound || !hsSiteRound.of]; })()`);
    assert.deepStrictEqual(again, [true, true, true, true], 'the scores outlive the overlay put away');
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log('browser-sitescore ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
