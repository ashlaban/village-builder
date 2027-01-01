// @suite extended
// The sea chart behind the loading screen (page/chart), on a phone held upright: a planned archipelago's islands are inked in one at a time,
// clear of the words, the ship sails on with the work done, and the chart's canvases are let go of once the game is in sight, also when
// motion is to be reduced. A second chart in the same page is seen whole.
const { builtPage, routeAssets } = require('./lib/page');
const { browserHTML } = require('./lib/browser');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const HOOK = 'let st = null,\n';
(async () => {
  const pixi = fs.readFileSync(path.join(__dirname, '..', 'node_modules/pixi.js/dist/pixi.min.js')),
    html = browserHTML(builtPage().replace(HOOK, 'window.__work = (s) => eval(s);\n' + HOOK));
  assert(html.includes('window.__work'), 'page hook exists');
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      const page = await browser.newPage({ viewport: { width: 390, height: 664 }, reducedMotion }),
        errors = [];
      page.setDefaultTimeout(60000);
      page.on('pageerror', (e) => errors.push(e.stack || e.message));
      await page.route(/^https?:\/\//, (r) =>
        /pixi(\.min)?\.js/.test(r.request().url())
          ? r.fulfill({ contentType: 'application/javascript', body: pixi })
          : r.fulfill({ contentType: 'text/css', body: '' }),
      );
      await routeAssets(page);
      await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
      await page.goto('https://village.test/');
      await page.waitForSelector('#landing:not([hidden])');
      // every change of the chart as the page makes it: the page is too busy while it generates to be asked
      const seen = await page.evaluate(async () => {
        const art = document.getElementById('loaderArt'),
          ship = document.getElementById('chartShip'),
          isles = [],
          sailed = [];
        new MutationObserver((all) => {
          for (const m of all) {
            for (const n of m.addedNodes) if (n.className === 'isle') isles.push(n.getBoundingClientRect().toJSON());
            if (m.target === ship && ship.style.transform) sailed.push(parseFloat(ship.style.transform.slice(10)));
          }
        }).observe(art, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
        window.__work("build(7, 'founders', 't', null, false, { isles: true }); 1");
        const at = (q) => document.querySelector(q).getBoundingClientRect(),
          words = [at('.load-title').bottom, at('.load-foot').top];
        await new Promise((ok) => {
          const wait = () =>
            document.getElementById('loader').classList.contains('done') ? ok() : setTimeout(wait, 50);
          wait();
        });
        await new Promise((ok) => setTimeout(ok, 1500));
        return { isles, sailed, words, left: art.querySelectorAll('canvas').length, hidden: ship.hidden };
      });
      assert(seen.isles.length > 3, `islands come one at a time: ${seen.isles.length}`);
      // between the title and the words at the foot; an outlying one may be cut by the sheet's side
      for (const b of seen.isles)
        assert(
          b.top + 10 >= seen.words[0] && b.bottom - 10 <= seen.words[1],
          `between the words: ${JSON.stringify(b)}`,
        );
      assert(seen.isles.filter((b) => b.right > 20 && b.left < 370).length > 3, 'on the sheet');
      assert(seen.sailed.length > 5 && seen.sailed.at(-1) > seen.sailed[0], 'the ship sails');
      assert(
        seen.sailed.every((x, k) => !k || x >= seen.sailed[k - 1]),
        'and never back',
      );
      assert.deepStrictEqual([seen.left, seen.hidden], [0, true], 'the chart is let go of');
      // the page behind has the game's sea again, and the chart's paper while it is up: an iPhone's bar with the clock takes its colour from it
      const grounds = () =>
        page.evaluate(() =>
          [document.documentElement, document.body, document.getElementById('loader')].map(
            (e) => getComputedStyle(e).backgroundColor,
          ),
        );
      const [paper, sea] = ['rgb(217, 194, 148)', 'rgb(22, 57, 95)'];
      assert.deepStrictEqual(await grounds(), [sea, sea, sea], 'the sea behind the game');
      assert(!(await page.isVisible('#loader')), 'and nothing of the loader left over it');
      // as on an iPhone whose screen the page reaches the foot of: its corners are rounded there, and the frame's with them
      await page.addStyleTag({ content: '.loader-art { padding: 0 0 34px !important; }' });
      // a second chart in the same page shows its frame too: a rule for the game's own sheets once hid it from the second game on
      // (of another seed: the first one's land is kept, page/landstore, and its chart soon gone)
      await page.evaluate(() => {
        window.__work("build(8, 'founders', 't', null, false, { isles: true }); 1");
      });
      await page.waitForFunction(
        () =>
          document.getElementById('loader').getAnimations().length === 0 && document.querySelector('#loaderArt .isle'),
      );
      assert.deepStrictEqual(await grounds(), [paper, paper, paper], "the chart's paper behind the chart");
      // a home screen app is opened too short, and grows while the chart is up without the browser telling of it, the window's own size left
      // as it was: the frame, the ship, the islands and the map's canvas follow
      const foot = () =>
        page.evaluate(() => [
          document.querySelector('#chartSheet path:nth-of-type(2)').getBoundingClientRect().bottom,
          parseFloat(document.getElementById('chartShip').style.transform.split(',')[1]),
          parseFloat(/** @type {HTMLElement} */ (document.querySelector('#loaderArt .isle')).style.top),
          document.querySelector('#stage canvas').getBoundingClientRect().bottom,
        ]);
      const box = (h) =>
        page.waitForFunction(
          (h) =>
            document.getElementById('chartSheet').getAttribute('viewBox') === `0 0 390 ${h}` &&
            document.querySelector('#stage canvas').getBoundingClientRect().height === h,
          h,
        );
      const short = await page.addStyleTag({ content: '#stage, .loader { bottom: 47px !important; }' });
      await box(617);
      const was = await foot();
      await short.evaluate((e) => e.remove());
      await box(664);
      const now = await foot();
      assert(Math.abs(was[0] - 610) < 2 && Math.abs(now[0] - 657) < 2, `the frame at the foot: ${was[0]}, ${now[0]}`);
      assert(now[1] > was[1] && now[2] > was[2], `the ship and the islands with it: ${was}, ${now}`);
      assert(now[3] === 664, `the map to the foot: ${now[3]}`);
      // the words at the foot grown taller, as when their font comes late: the ship keeps clear of them
      const clear = () =>
        page.evaluate(
          () =>
            document.querySelector('.load-foot').getBoundingClientRect().top -
            parseFloat(document.getElementById('chartShip').style.transform.split(',')[1]),
        );
      const before = await clear();
      const late = await page.addStyleTag({ content: '#loadFacts { padding-bottom: 42px !important; }' });
      await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
      const after = await clear();
      assert(before > 10 && after > 10, `the ship over the words at the foot: ${before}, ${after}`);
      await late.evaluate((e) => e.remove());
      const shot = await loadImage(await page.screenshot()),
        g = createCanvas(390, 664).getContext('2d');
      g.drawImage(shot, 0, 0);
      const row = g.getImageData(0, 500, 20, 1).data,
        dark = Math.min(...Array.from({ length: 20 }, (_, x) => row[4 * x]));
      assert(dark < 120, `the second chart's frame is seen: ${dark}`);
      const darkest = (x, y) => {
        const d = g.getImageData(x, y, 9, 9).data;
        return Math.min(...Array.from({ length: 81 }, (_, k) => d[4 * k]));
      };
      assert(darkest(4, 4) < 120, 'a square corner at the top');
      assert(darkest(4, 651) > 120 && darkest(377, 651) > 120, 'none where the screen is rounded, at the foot');
      assert.deepStrictEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
  console.log('the sea chart: islands inked in one at a time, the ship sails, all let go of');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
