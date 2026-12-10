// Mocks of overlay keys in ui2 (Dec 2026): a lens is chosen on #pt7 and its key drawn over the real page at phone size. Not game code.
// Run: node docs/mocks/ports/mock-legend.js OUTDIR. Dashed outline = a mocked part.
const root = require('path').join(__dirname, '../../..');
const { builtPage } = require(root + '/tests/lib/page');
const { browserHTML } = require(root + '/tests/lib/browser');
const fs = require('fs');
const { chromium } = require(root + '/node_modules/playwright');
const pixi = fs.readFileSync(root + '/node_modules/pixi.js/dist/pixi.min.js');
const out = process.argv[2];
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage({ ui2: true }).replace(HOOK, 'window.__e=(s)=>eval(s);\n' + HOOK));
const CSS = fs.readFileSync(__dirname + '/mock.css', 'utf8') + fs.readFileSync(__dirname + '/legend.css', 'utf8');
const DRAW = fs.readFileSync(__dirname + '/draw-legend.js', 'utf8');
(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: +(process.env.DSF || 2),
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(600000);
  page.on('pageerror', (e) => console.error('pageerror', e.message));
  page.on('console', (m) => console.log('console', m.text()));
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
  await page.evaluate(() => __e('setSpeed(0)'));
  await page.waitForTimeout(1500);
  for (const id of ['a-fert', 'a-water', 'a-ground', 'a-fert-open', 'b-water', 'b-water-open']) {
    await page.evaluate(
      (id) =>
        __e(
          `(()=>{const k=${JSON.stringify({ fert: 'fertility', water: 'freshwater', ground: 'ground' }[id.split('-')[1]])}; if(!overlayOn||overlayOn.id!==k) chooseOverlay(k); redraw('all')})()`,
        ),
      id,
    );
    await page.waitForTimeout(600);
    await page.evaluate(
      ([css, draw, id]) => {
        const s = document.createElement('style');
        s.className = 'pm-style';
        s.textContent = css;
        document.head.appendChild(s);
        __e(`var id=${JSON.stringify(id)};` + draw);
      },
      [CSS, DRAW, id],
    );
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/${id}.png` });
    console.log('ok', id);
  }
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
