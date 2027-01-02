// @suite extended
// VB-1496: the map's overlays, driven by their registry (page/overlays): each on and off by its key, one at a time (never two layers),
// 0 for none, [ and ] to step. In the new interface (page/ui2modes) the lens corner unfolds the groups (Kim, 20 Dec 2026); a
// group unfolds its lenses beside it, a choice shows that overlay alone and marks it pressed, the list still open
// until the corner's button folds it, and a second tap on the lens puts it away (Kim, 23 Dec 2026); a lens of several views
// (Paths, Wind, Soil) switches between them on its strip; the corner's button folds it too; on a phone it fits the
// screen with rows 44px high. No console error.
// VB_SHOTS=DIR saves screenshots of the corner, shut and open, on a desktop and on a phone (never into the repository).
const { builtPage, setPace, routeAssets } = require('./lib/page');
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
    'lenses: () => u2LensList().map((l) => l.k), speed: () => speed, choose: (id) => chooseOverlay(id), ' +
    'top: (k) => u2LensTop(k).k, groups: () => U2_LENS_GROUPS.map((g) => ({ k: g.k, lenses: u2GroupLenses(g).map((l) => l.k) })), ' +
    // what an overlay has drawn: its things on the map, and its meshes' corners in bytes
    'held: (id) => { const o = OVERLAYS.find((p) => p.id === id), todo = [o.layer], out = [0, 0]; while (todo.length) { const x = todo.pop(); ' +
    'if (!x.visible && x !== o.layer) continue; out[0]++; todo.push(...x.children); ' +
    'if (x.geometry && x.geometry.buffers) for (const b of x.geometry.buffers) out[1] += b.data.byteLength; } return out; }, ' +
    'keeps: (id) => !!OVERLAYS.find((p) => p.id === id).keeps, ' +
    // the walking time overlay: the tile it measures from, the tiles it shades, the played farm, and a bare tile of land to tap
    'reach: () => ({ from: reachFrom, shaded: reachBand ? reachBand.filter((b) => b !== 255).length : 0, house: playedHouse().f.house }), ' +
    'tapLand: () => { stopIntro(); const h = playedHouse().f.house; for (let i = 0; i < w.N; i++) { const d = Math.hypot(w.hx[i] - w.hx[h], w.hy[i] - w.hy[h]) / w.R; ' +
    "if (d > 8 && d < 20 && !w.dev[i] && VB['sim/walking'].passable(w, i) && reachBand[i] !== 255) { " +
    'vel.x = vel.y = 0; cam.x = w.hx[i]; cam.y = w.hy[i]; const r = app.canvas.getBoundingClientRect(); ' +
    'mapTap(r.width / 2, r.height / 2); return i; } } return -1; }, shut: () => closePlace(), ' +
    'views: (k) => u2LensViews(u2Lens(k)).map((v) => v.k), ' +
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
  await page.selectOption('#genSize', 't');
  await page.selectOption('#genIsles', ''); // the seed's land as this test knows it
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
    assert.strictEqual(lenses[0], '', 'the plain map is the first of the lenses, with no button');
    for (const k of lenses.slice(1))
      assert(
        ov.some((o) => o.id === k),
        `the lens ${k} is an overlay of the registry`,
      );
    // in play every overlay of the registry (Kim, 17 Dec 2026: the editor's too; the editor leaves out page/ui2modes ED_LENS_OFF)
    for (const o of ov) assert(lenses.includes(o.id), `the lens corner offers every overlay in play: ${o.id}`);
    // each lens is in one group, as its own button or as a view of one (Kim, 20 Dec 2026)
    const groups = await page.evaluate(() => window.__ov.groups()),
      tops = Object.fromEntries(await page.evaluate((ks) => ks.map((k) => [k, window.__ov.top(k)]), lenses.slice(1))),
      groupOf = (k) => groups.find((g) => g.lenses.includes(tops[k]));
    for (const k of lenses.slice(1)) {
      const n = groups.filter((g) => g.lenses.includes(tops[k])).length;
      assert.strictEqual(n, 1, `lens ${k} (shown by ${tops[k]}) sits in one group`);
    }
    // the pressed lens is drawn by the frame (page/ui2modes renderModes): read a moment on
    const state = async () => {
      await page.waitForTimeout(300);
      return page.evaluate(() => ({
        on: window.__ov.on(),
        layers: window.__ov.layers(),
        pressed: [...document.querySelectorAll('#u2Lenses [data-u2lens][aria-pressed="true"]')].map(
          (b) => b.dataset.u2lens,
        ),
        group: [...document.querySelectorAll('#u2Lenses [data-u2grp][aria-pressed="true"]')].map(
          (b) => b.dataset.u2grp,
        ),
        open: !document.getElementById('u2Lenses').hidden,
      }));
    };
    const showing = async (id, how) => {
      const s = await state(),
        pressed = id && lenses.includes(id) ? [tops[id]] : [],
        group = id && lenses.includes(id) ? [groupOf(id).k] : [];
      // a lens's own button shows pressed while its group is unfolded (as it is after a choice through the corner)
      if (id && !s.pressed.length) pressed.length = 0;
      assert.deepStrictEqual(
        [s.on, s.layers, s.pressed, s.group],
        [id, id ? [id] : [], pressed, group],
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
    // the lens corner: a row for each group; a group unfolds its lenses; a choice shows it alone, the list still open
    await page.click('#u2LensBtn');
    assert((await state()).open, 'the corner unfolds the lenses');
    await shot(page, 'open');
    const rows = await page.$$eval('#u2Lenses [data-u2lens], #u2Lenses [data-u2grp]', (bs) =>
      bs.map((b) => (b.dataset.u2grp !== undefined ? 'g:' + b.dataset.u2grp : b.dataset.u2lens)),
    );
    assert.deepStrictEqual(
      rows,
      groups.map((g) => 'g:' + g.k),
      'a row for each group',
    );
    await page.click(`#u2Lenses [data-u2grp="${groups[2].k}"]`);
    await page.waitForTimeout(200);
    const unfolded = await page.$$eval('#u2Lenses [data-u2lens]', (bs) => bs.map((b) => b.dataset.u2lens));
    assert.deepStrictEqual(unfolded, groups[2].lenses, 'a group unfolds its lenses beside it');
    await shot(page, 'group-open');
    await page.click('#u2LensBtn'); // folded again by its button
    assert(!(await state()).open, "the corner's button folds it");
    for (const k of lenses.slice(1)) {
      const top = tops[k],
        g = groupOf(k);
      if (!(await state()).open) await page.click('#u2LensBtn');
      await page.waitForTimeout(100);
      // the corner opens on the group of the lens shown; another group is unfolded by a tap on it
      if (g.lenses.length > 1 && !(await page.locator(`#u2Lenses [data-u2lens="${top}"]`).count()))
        await page.click(`#u2Lenses [data-u2grp="${g.k}"]`);
      const choose = g.lenses.length > 1 ? `[data-u2lens="${top}"]` : `[data-u2grp="${g.k}"]`;
      // the lens before may have been this one itself, for its other view: a tap would put it away
      if ((await state()).on !== top) await page.click(`#u2Lenses ${choose}`);
      assert((await showing(top, 'through the corner')).open, 'a choice leaves the list open');
      assert(await page.locator('#u2KeyBtn').isHidden(), 'no key strip while the list is open');
      if (top !== k) {
        // a view of a lens: chosen in the lens's key
        await page.click('#u2LensBtn'); // the list folded, the key's strip shows
        await page.waitForTimeout(200);
        const views = await page.$$eval('#u2KeyViews [data-u2view]', (bs) => bs.map((b) => b.dataset.u2view));
        assert.deepStrictEqual(
          views,
          await page.evaluate((t) => window.__ov.views(t), top),
          `the strip of ${top} shows its views, the key shut`,
        );
        await page.click(`#u2KeyViews [data-u2view="${k}"]`);
        assert(!(await showing(k, 'through its strip')).open, 'the list stays folded');
      }
    }
    // a look through them all leaves only the last two drawn (1 Jan 2027: 180 MB on a phone), and each is drawn whole again
    const through = () =>
        page.evaluate(async (ids) => {
          const out = {};
          for (const id of ids) {
            window.__ov.choose(id);
            await new Promise((ok) => setTimeout(ok, 1200)); // the page here draws a frame a second
            out[id] = window.__ov.held(id);
          }
          window.__ov.choose(null);
          return out;
        }, CHECKED),
      CHECKED = ['ground', 'fertility', 'woodland', 'edheight', 'edwind', 'edpress', 'edsoil', 'edwinter', 'nearest'],
      first = await through();
    const left = await page.evaluate((ids) => ids.map((id) => [id, window.__ov.held(id)[1]]), CHECKED);
    for (const [id, bytes] of left.slice(0, -2))
      assert(bytes < 1000 && first[id][0] > 1, `${id} is let go of: ${bytes} bytes, ${first[id]} when shown`);
    assert.deepStrictEqual(await through(), first, 'each is drawn again as it was');
    // in play the walking time is from the played farm at once, then from the tile tapped, also when its panel is shut (Kim, 2 Jan 2027:
    // the overlay stayed empty)
    await page.evaluate(() => window.__ov.choose('reach'));
    const reach = () => page.evaluate(() => window.__ov.reach()),
      home = await reach();
    assert(home.from === home.house && home.shaded > 100, `walking time from the farm: ${JSON.stringify(home)}`);
    const tapped = await page.evaluate(() => window.__ov.tapLand());
    assert(tapped >= 0, 'a tile of land to tap');
    await page.waitForTimeout(1200);
    assert.strictEqual((await reach()).from, tapped, 'walking time from the tile tapped');
    await page.evaluate(() => window.__ov.shut());
    await page.waitForTimeout(1200);
    const kept = await reach();
    assert(kept.from === tapped && kept.shaded > 100, `and still, its panel shut: ${JSON.stringify(kept)}`);
    await page.evaluate(() => window.__ov.choose(null));
    // a second tap puts the lens away: a lens of a group, a view by its lens's button, and the lens of a group of one
    const off = async (id) => {
      if (!(await state()).open) await page.click('#u2LensBtn');
      const alone = groupOf(id).lenses.length === 1;
      await page.click(alone ? `#u2Lenses [data-u2grp="${groupOf(id).k}"]` : `#u2Lenses [data-u2lens="${tops[id]}"]`);
      assert((await showing(null, `${id} tapped again`)).open, 'the list stays open as a lens is put away');
      await page.click('#u2LensBtn');
    };
    await page.click('#u2Lenses [data-u2grp="settle"]');
    await page.click('#u2Lenses [data-u2lens="land"]');
    await showing('land', 'land');
    await off('land');
    await page.click('#u2LensBtn');
    await page.click(`#u2Lenses [data-u2grp="${groupOf('wanted').k}"]`);
    await showing('wanted', 'the lens of a group of one');
    await off('wanted');
    // the key (page/ui2key, Kim 9 Dec 2026): a strip of the lens's colours over the corner, a tap unfolds the overlay's whole key
    assert(await page.locator('#u2KeyBtn').isHidden(), 'no key strip with no lens on');
    await page.click('#u2LensBtn');
    assert(await page.locator('#u2KeyBtn').isHidden(), 'no key strip with no lens on, the lenses unfolded');
    await page.click(`#u2Lenses [data-u2grp="${groupOf('fertility').k}"]`);
    await page.click(`#u2Lenses [data-u2lens="${tops.fertility}"]`);
    await page.click('#u2LensBtn');
    await page.waitForTimeout(200);
    await page.click('#u2KeyViews [data-u2view="fertility"]');
    await showing('fertility', 'the view chosen on the strip');
    const strip = await page.$$eval('#u2KeyBtn .u2-ksw', (s) => s.map((e) => e.textContent));
    assert(
      strip.length >= 2 && strip.length <= 7 && strip.some((t) => t === '1½' || t === '2+'),
      `the strip has fertility's few colours, by the people a field feeds: ${strip}`,
    );
    assert.strictEqual(strip[strip.length - 1], 'no field', 'the strip ends in the land no field can be made on');
    // the crop, chosen on the strip (Kim, 30 Dec 2026)
    const crops = await page.$$eval('#u2KeyPicks [data-u2pick]', (bs) => bs.map((b) => b.dataset.u2pick));
    assert.deepStrictEqual(crops, ['barley', 'rye', 'peas', 'wheat', 'oats'], 'the strip offers every sown crop');
    await page.click('#u2KeyPicks [data-u2pick="rye"]');
    await page.waitForTimeout(200);
    assert.match(
      await page.locator('#fertilityKey h2').textContent(),
      /field of rye/,
      'the key is for the crop chosen',
    );
    assert.deepStrictEqual(
      await page.$$eval('#u2KeyPicks [aria-pressed="true"]', (bs) => bs.map((b) => b.dataset.u2pick)),
      ['rye'],
      'the crop chosen is pressed',
    );
    await page.click('#u2KeyPicks [data-u2pick="barley"]');
    await page.click('#u2KeyBtn');
    await page.waitForTimeout(200);
    assert(await page.locator('#u2Keyp #fertilityKey').isVisible(), "a tap unfolds the overlay's own key");
    assert(await page.locator('#u2Keyp #groundKey').isHidden(), 'only the key of the lens on');
    await shot(page, 'key-open');
    await page.click('#u2KeyViews [data-u2view="edsoil"]');
    await showing('edsoil', 'the other view, the key open');
    assert(await page.locator('#u2Keyp #edsoilKey').isVisible(), 'the key stays open on the view chosen');
    await page.click('#u2KeyViews [data-u2view="fertility"]');
    await page.click('#u2KeyBtn');
    assert(await page.locator('#u2Keyp').isHidden(), 'a second tap folds the key');
    await off('fertility');
    await page.waitForTimeout(200);
    assert(await page.locator('#u2KeyBtn').isHidden(), 'no lens, no strip');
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
      const marks = await page.$$eval('#u2KeyBtn .u2-ksw', (s) => s.map((e) => e.textContent.trim()));
      assert(marks.every(Boolean), `every colour on the strip has its mark: ${ov[k % ov.length].id}: ${marks}`);
    }
    await page.keyboard.press('[');
    await showing(ov[ov.length - 1].id, '[ wraps');
    await page.keyboard.press('[');
    await showing(ov[ov.length - 2].id, '[');
    await page.keyboard.press('0');
    await showing(null, '0');
    // the paces keep their digits: the second of page/input PACES
    await page.keyboard.press('2');
    assert.strictEqual(await page.evaluate(() => window.__ov.speed()), 5, 'the digit 2 is the second pace, 5x');
    await setPace(page, 0);
    assert.deepStrictEqual(errors, [], 'no console error');
    await page.close();
    // a phone: the unfolded lenses fit the screen, rows 44px high
    const phone = await open(browser, {
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: shots ? 2 : 1,
    });
    await phone.page.click('#u2LensBtn');
    await phone.page.waitForTimeout(300);
    const box = await phone.page.locator('#u2Lenses').boundingBox(),
      row = await phone.page.locator(`#u2Lenses [data-u2grp="${groups[0].k}"]`).boundingBox();
    assert(box.x >= 0 && box.x + box.width <= 390 && box.y >= 0, `the lenses fit a phone: ${JSON.stringify(box)}`);
    assert(row.height >= 44, `a row is 44px high on a phone: ${row.height}`);
    await shot(phone.page, 'phone-open');
    // the group with the most lenses unfolded: its lenses and their names stay on the screen, level, clear of each other
    const most = groups.reduce((a, g) => (g.lenses.length > a.lenses.length ? g : a));
    await phone.page.click(`#u2Lenses [data-u2grp="${most.k}"]`);
    await phone.page.waitForTimeout(300);
    let under = 0;
    for (const k of most.lenses) {
      const b = await phone.page.locator(`#u2Lenses [data-u2lens="${k}"]`).boundingBox();
      assert(
        b.x >= 0 && b.x + b.width <= 390 && b.y >= under && b.height >= 44,
        `lens ${k} and its name fit a phone, under the one before: ${JSON.stringify(b)}`,
      );
      under = b.y + b.height;
    }
    const before = await phone.page.locator('#u2Lenses').boundingBox();
    for (const k of most.lenses) {
      await phone.page.click(`#u2Lenses [data-u2lens="${k}"]`);
      await phone.page.waitForTimeout(300);
      const list = await phone.page.locator('#u2Lenses').boundingBox();
      assert.deepStrictEqual(list, before, `the list stays put as ${k} is chosen`);
    }
    // every button of the corner is one size, however long its name
    for (const g of groups) {
      if (g.lenses.length < 2) continue;
      if (!(await phone.page.locator(`#u2Lenses [data-u2grp="${g.k}"][aria-expanded="true"]`).count()))
        await phone.page.click(`#u2Lenses [data-u2grp="${g.k}"]`);
      await phone.page.waitForTimeout(200);
      const sizes = await phone.page.$$eval('#u2Lenses b', (bs) => [
        ...new Set(bs.map((b) => `${b.offsetWidth}x${b.offsetHeight}`)),
      ]);
      assert.deepStrictEqual(sizes, ['48x48'], `the buttons with ${g.k} unfolded`);
    }
    await shot(phone.page, 'phone-group');
    await phone.page.click('#u2LensBtn');
    await shot(phone.page, 'phone-shut');
    // each overlay's key unfolded, in a phone browser's room (its bars leave some 700px): on the screen, over its strip, and clear of
    // every control (Kim, 30 Dec 2026: it lay under the ways' and the debug corners)
    await phone.page.setViewportSize({ width: 390, height: 698 });
    for (const o of ov) {
      await phone.page.evaluate((id) => (window.__ov.choose(null), window.__ov.choose(id)), o.id);
      await phone.page.waitForTimeout(400);
      if (await phone.page.locator('#u2Keyp').isHidden()) await phone.page.click('#u2KeyBtn');
      await phone.page.waitForTimeout(400);
      const at = await phone.page.evaluate(() => {
        const box = (id) => {
            const r = document.getElementById(id).getBoundingClientRect();
            return { id, x: r.left, y: r.top, r: r.right, b: r.bottom };
          },
          key = box('u2Keyp'),
          others = [
            'u2Face',
            'u2Ways',
            'u2Dbg',
            'u2Acol',
            'u2Menu',
            'u2KeyStrip',
            'u2LensBtn',
            'u2Wantgoods',
            'u2Isleviews',
          ].map(box);
        return {
          key,
          strip: box('u2KeyStrip'),
          over: others.filter((q) => q.x < key.r && q.r > key.x && q.y < key.b && q.b > key.y).map((q) => q.id),
        };
      });
      assert.deepStrictEqual(at.over, [], `the key of ${o.id} is clear of the controls: ${JSON.stringify(at)}`);
      for (const q of [at.key, at.strip])
        assert(q.x >= 0 && q.r <= 390 && q.y >= 0, `the key of ${o.id} is on the screen: ${JSON.stringify(q)}`);
      await shot(phone.page, `phone-key-${o.id}`);
    }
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
