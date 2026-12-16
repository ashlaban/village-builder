// @suite extended
// VB-1496: the map's overlays, driven by their registry (page/overlays): each on and off by its key, one at a time (never two layers),
// 0 for none, [ and ] to step. In the new interface (page/ui2modes) the lens corner unfolds the lenses it offers, Plain first: a choice
// shows that overlay alone, marks it pressed and folds the corner, Plain puts it away, and the corner's button folds it too; on a phone
// it fits the screen with rows 44px high. No console error.
// VB_SHOTS=DIR saves screenshots of the corner, shut and open, in the default and mural themes and on a phone (never into the repository).
const { builtPage, setPace } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
const rawHTML = builtPage().replace(
  HOOK,
  HOOK +
    ' window.__ov = { list: () => OVERLAYS.map((o) => ({ id: o.id, key: o.key })), ' +
    'on: () => overlayOn && overlayOn.id, layers: () => OVERLAYS.filter((o) => o.layer.visible).map((o) => o.id), ' +
    'lenses: () => u2LensList().map((l) => l.k), edOnly: () => U2_LENSES.filter((l) => l.edOnly).map((l) => l.k), speed: () => speed, theme: (k) => setTheme(k), ' +
    // VB-1581: the tile card's lines on water (page/water) for the first tile of a kind
    'water: () => { const of = (f) => { for (let i = 0; i < w.N; i++) if (f(i)) return waterLines(i); return null; }; ' +
    'return { river: of((i) => w.river[i] > 0), lake: of((i) => w.fresh[i] === 1), sea: of((i) => w.ocean[i] === 1), ' +
    'far: of((i) => !w.water[i] && !w.fresh[i] && w.freshWalk[i] > 1 && w.freshWalk[i] < Infinity && w.waterDepth[i] < Infinity), ' +
    'peak: of((i) => !w.water[i] && !w.fresh[i] && w.waterDepth[i] === Infinity) }; } };',
);
const html = browserHTML(rawHTML);
assert(html.includes('window.__ov'), 'page hook exists');
const shots = process.env.VB_SHOTS;
async function open(browser, opts) {
  const page = await browser.newPage(opts),
    errors = [];
  page.setDefaultTimeout(60000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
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
  await page.selectOption('#genSize', 't');
  await page.fill('#genSeed', '7');
  await page.locator('#genForm').evaluate((form) => form.dispatchEvent(new Event('submit', { cancelable: true })));
  await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, {
    timeout: 120000,
  });
  await page.click('#choosePlay');
  await setPace(page, 0);
  return { page, errors };
}
const shot = async (page, name) => {
  if (shots) await page.screenshot({ path: path.join(shots, `overlays-${name}.png`) });
};
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const { page, errors } = await open(browser, { viewport: { width: 1440, height: 900 } });
    const ov = await page.evaluate(() => window.__ov.list());
    assert(ov.length >= 3, `the registry holds the overlays: ${JSON.stringify(ov)}`);
    const lenses = await page.evaluate(() => window.__ov.lenses());
    assert.strictEqual(lenses[0], '', 'Plain is the first lens');
    for (const k of lenses.slice(1))
      assert(
        ov.some((o) => o.id === k),
        `the lens ${k} is an overlay of the registry`,
      );
    // in play every overlay but the archipelago editor's own (page/ui2modes edOnly)
    const edOnly = await page.evaluate(() => window.__ov.edOnly());
    for (const o of ov)
      assert(lenses.includes(o.id) !== edOnly.includes(o.id), `the lens corner offers every overlay of play: ${o.id}`);
    // the pressed lens is drawn by the frame (page/ui2modes renderModes): read a moment on
    const state = async () => {
      await page.waitForTimeout(300);
      return page.evaluate(() => ({
        on: window.__ov.on(),
        layers: window.__ov.layers(),
        pressed: [...document.querySelectorAll('#u2Lenses [data-u2lens][aria-pressed="true"]')].map(
          (b) => b.dataset.u2lens,
        ),
        open: !document.getElementById('u2Lenses').hidden,
      }));
    };
    const showing = async (id, how) => {
      const s = await state(),
        pressed = id ? (lenses.includes(id) ? [id] : []) : [''];
      assert.deepStrictEqual(
        [s.on, s.layers, s.pressed],
        [id, id ? [id] : [], pressed],
        `${how}: ${id || 'none'} alone shows: ${JSON.stringify(s)}`,
      );
      return s;
    };
    await showing(null, 'at the start');
    {
      // VB-1581: the tile card names the tile's source, or the nearest and the walk, and the well's band with its hours, never the metres
      const wl = await page.evaluate(() => window.__ov.water()),
        said = JSON.stringify(wl);
      assert(
        wl.river && wl.river.length === 1 && /^Fresh water: a (brook|stream|river)$/.test(wl.river[0]),
        `a river's tile names its water: ${said}`,
      );
      assert.deepStrictEqual(
        [wl.lake, wl.sea],
        [['Fresh water: a lake'], []],
        `a lake is fresh water, the sea none: ${said}`,
      );
      assert(
        wl.far &&
          /^Fresh water: a (lake|brook|stream|river), .+ away on foot$/.test(wl.far[0]) &&
          /^A well here: (shallow|middling|deep), \d+ to \d+ hours of digging$/.test(wl.far[1]),
        `inland: the nearest, the walk and the well's band: ${said}`,
      );
      assert(
        wl.peak && wl.peak.includes('No well can be dug here') && !/\d m\b|metre/.test(said),
        `no well is said, and no metres anywhere: ${said}`,
      );
    }
    await shot(page, 'shut');
    // the lens corner: a row each lens offers, Plain first; a choice shows it alone and folds the corner
    await page.click('#u2LensBtn');
    assert((await state()).open, 'the corner unfolds the lenses');
    await shot(page, 'open');
    const rows = await page.$$eval('#u2Lenses [data-u2lens]', (bs) => bs.map((b) => b.dataset.u2lens));
    assert.deepStrictEqual(rows, lenses, "a row for each lens, in the corner's order");
    await page.click('#u2LensBtn'); // folded again by its button
    assert(!(await state()).open, "the corner's button folds it");
    for (const k of lenses.slice(1)) {
      await page.click('#u2LensBtn');
      await page.click(`#u2Lenses [data-u2lens="${k}"]`);
      assert(!(await showing(k, 'through the corner')).open, 'a choice folds the corner');
    }
    await page.click('#u2LensBtn');
    await page.click('#u2Lenses [data-u2lens=""]');
    await showing(null, 'Plain');
    // the key (page/ui2key, Kim 9 Dec 2026): a strip of the lens's colours over the corner, a tap unfolds the overlay's whole key
    assert(await page.locator('#u2KeyBtn').isHidden(), 'no key strip with no lens on');
    await page.click('#u2LensBtn');
    assert(await page.locator('#u2KeyBtn').isHidden(), 'no key strip while the lenses are unfolded');
    await page.click('#u2Lenses [data-u2lens="fertility"]');
    await page.waitForTimeout(200);
    const strip = await page.$$eval('#u2KeyBtn .u2-ksw', (s) => s.map((e) => e.textContent));
    assert(
      strip.length >= 2 && strip.some((t) => /^\d+$/.test(t)),
      `the strip has fertility's colours and numbers: ${strip}`,
    );
    await page.click('#u2KeyBtn');
    await page.waitForTimeout(200);
    assert(await page.locator('#u2Keyp #fertilityKey').isVisible(), "a tap unfolds the overlay's own key");
    assert(await page.locator('#u2Keyp #groundKey').isHidden(), 'only the key of the lens on');
    await shot(page, 'key-open');
    await page.click('#u2KeyBtn');
    assert(await page.locator('#u2Keyp').isHidden(), 'a second tap folds the key');
    await page.click('#u2LensBtn');
    await page.click('#u2Lenses [data-u2lens=""]');
    await page.waitForTimeout(200);
    assert(await page.locator('#u2KeyBtn').isHidden(), 'Plain puts the strip away');
    // mural: the corner as the theme draws it
    await page.evaluate(() => window.__ov.theme('mural'));
    await page.click('#u2LensBtn');
    await shot(page, 'mural-open');
    await page.click('#u2LensBtn');
    await shot(page, 'mural-shut');
    await page.evaluate(() => window.__ov.theme('glass'));
    // by key, with the list shut: each overlay's letter or digit, again for none, 0 for none, [ and ] step and wrap
    await page.mouse.move(500, 400);
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press('0');
    await showing(null, '0');
    const keyed = ov.filter((o) => o.key); // an overlay may have no key of its own: the lenses and [ ] reach it
    for (const o of keyed) {
      await page.keyboard.press(o.key);
      await page.waitForTimeout(200);
      await showing(o.id, `key ${o.key}`);
    }
    await page.keyboard.press(keyed[keyed.length - 1].key);
    await showing(null, 'the key of the overlay on');
    await page.keyboard.press(keyed[0].key);
    await page.keyboard.press('0');
    await showing(null, '0');
    await page.keyboard.press(']');
    await showing(ov[0].id, '] with none on');
    for (let k = 1; k <= ov.length; k++) {
      await page.keyboard.press(']');
      await page.waitForTimeout(100);
      await showing(ov[k % ov.length].id, ']');
    }
    await page.keyboard.press('[');
    await showing(ov[ov.length - 1].id, '[ wraps');
    await page.keyboard.press('[');
    await showing(ov[ov.length - 2].id, '[');
    await page.keyboard.press('0');
    await showing(null, '0');
    // the speeds keep their digits
    await page.keyboard.press('2');
    assert.strictEqual(await page.evaluate(() => window.__ov.speed()), 3, 'the digit 2 is still 3x');
    await setPace(page, 0);
    assert.deepStrictEqual(errors, [], 'no console error');
    await page.close();
    // a phone: the unfolded lenses fit the screen, rows 44px high
    const phone = await open(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await phone.page.click('#u2LensBtn');
    await phone.page.waitForTimeout(300);
    const box = await phone.page.locator('#u2Lenses').boundingBox(),
      row = await phone.page.locator(`#u2Lenses [data-u2lens="${lenses[1]}"]`).boundingBox();
    assert(box.x >= 0 && box.x + box.width <= 390 && box.y >= 0, `the lenses fit a phone: ${JSON.stringify(box)}`);
    assert(row.height >= 44, `a row is 44px high on a phone: ${row.height}`);
    await shot(phone.page, 'phone-open');
    await phone.page.click('#u2LensBtn');
    await shot(phone.page, 'phone-shut');
    assert.deepStrictEqual(phone.errors, [], 'no console error on a phone');
    console.log(
      `overlays ok: ${ov.map((o) => `${o.id} (${o.key})`).join(', ')}; lenses ${lenses.slice(1).join(', ')}; by key, [ and ], on a phone`,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
