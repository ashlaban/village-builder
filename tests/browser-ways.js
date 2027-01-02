// @suite extended
// The faith's panel and the culture's (Kim, 28 Dec 2026; page/ui2ways): one button beside the portrait opens them, the header turns from one
// to the other, and each tab shows what the played pawn's parish and village hold.
const { builtPage, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__ways = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__ways'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
      errors = [],
      at = (s) => page.evaluate((x) => window.__ways(x), s),
      text = (sel) => page.locator(`#u2Waysp ${sel}`).first().innerText();
    page.setDefaultTimeout(90000);
    page.on('pageerror', (e) => errors.push(e.message));
    await routeAssets(page);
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
    // a parish that keeps its holy days strictly, and one custom of the village's own that nobody there would choose
    const want = await at(`{
      setSpeed(0); stopIntro();
      const v = Sim.settlementIdOf(st, st.pawns[played()]), C = VB['sim/customs'], F = VB['sim/faith'];
      F.season(st, VB['sim/venues'].parishes(st));
      st.villages[v].teaching = [0.3, 0.7];
      const k = C.IDX.stocking, s = st.cenv.settlements[v];
      s.practice[k] = 1;
      for (const p of VB['sim/records'].membersOf(st, v)) if (p.att) { p.att[C.OFF[k]] = 1; p.att[C.OFF[k] + 1] = 0; }
      redraw('all');
      ({ village: st.villages[v].name, customs: C.DIMS.length, first: C.DIMS[k].opts[1][1],
        villages: st.villages.length, words: F.BELIEFS.map((b, i) => b.words[i ? 2 : 0]) }) }`);
    await page.click('#u2Ways');
    assert.ok(await page.locator('#u2Face').isHidden(), 'the panel stands in the portrait’s place');
    const beliefs = await text('.u2-fbody');
    for (const w of want.words) assert.ok(beliefs.includes(w), `${w} in: ${beliefs}`);
    await page.click('#u2Waysp [data-k="way-holydays"]');
    assert.match(await text('.u2-arecp'), /Your parish\s*70%[\s\S]*You\s*\d+%[\s\S]*All parishes/);
    await page.click('#u2Waysp [data-hud="wtab"][data-k="meet"]');
    assert.match(await text('.u2-fbody'), /The village evening[\s\S]*work rests/);
    // the played head puts a duty to go to the yearly meeting, once
    await at("(st.plans.villages.get(Sim.settlementIdOf(st, st.pawns[played()])).churchRule = 'free', redraw('all'))");
    assert.match(await text('.u2-fbody'), /Going is free/);
    await page.click('#u2Waysp [data-hud="waysask"]');
    await page.waitForFunction(() => /proposed/.test(document.querySelector('#u2Waysp .u2-fbody').textContent));
    assert.strictEqual(await page.locator('#u2Waysp [data-hud="waysask"]').count(), 0);
    await page.click('#u2Waysp [data-hud="wtab"][data-k="parishes"]');
    assert.ok((await text('td')).includes(want.village), 'your own parish is the first');
    // your parish has parted: the panel bears its faith's name, tells what it parted from, and names each parish's faith
    await at(`{
      const v = Sim.settlementIdOf(st, st.pawns[played()]);
      st.faiths.push({ id: 1, name: 'The way of ' + st.villages[v].name, from: 0, since: st.t });
      st.villages[v].faith = 1;
      for (const p of VB['sim/records'].membersOf(st, v)) p.faith = 1;
      redraw('all'); }`);
    await page.waitForFunction(
      (n) => document.querySelector('#u2Waysp h2').textContent === `The way of ${n}`,
      want.village,
    );
    assert.match(await text('.u2-fbody'), /Parted from the common faith in year \d+/);
    assert.ok((await text('td')).includes(`The way of ${want.village}`));
    if (process.env.VB_SHOT) await page.screenshot({ path: process.env.VB_SHOT });
    await page.click('#u2Waysp [data-hud="waysof"][data-k="culture"]');
    assert.strictEqual(await page.locator('#u2Waysp .u2-fpawn > li').count(), want.customs);
    const first = await page.locator('#u2Waysp .u2-fpawn > li').first().innerText();
    assert.ok(
      first.includes(want.first) && first.includes('own') && first.includes('0%'),
      `the least wanted first: ${first}`,
    );
    await page.click('#u2Waysp [data-hud="wtab"][data-k="villages"]');
    assert.strictEqual(await page.locator('#u2Waysp tr').count(), 1 + want.villages);
    await page.click('#u2Waysp .u2-wface');
    assert.ok(await page.locator('#u2Waysp').isHidden(), 'the emblem folds it');
    await page.click('#u2Face');
    assert.ok((await page.locator('#u2Facep').isVisible()) && (await page.locator('#u2Waysp').isHidden()));
    await page.click('#u2Facep [aria-label="Fold"]');
    // the modes' list (page/ui2modes): every button in it opens something. Culture opens this panel, turned to the culture; Village the panel
    // of the played pawn's village at its centre, the map still where it is in sight and gone to where it is not, and a second tap shuts it
    const sub = async (mode, k) => {
      await page.click('#u2Mode');
      await page.click(`#u2Modes [data-mode="${mode}"]`);
      await page.click(`#u2Modes [data-sub="${k}"]`);
      await page.waitForTimeout(700); // a tap that soon after one that opened a panel presses nothing in it (page/ui2hud)
    };
    await at("(ui.ways = 'faith')");
    await sub('isles', 'culture');
    assert.ok(await page.locator('#u2Waysp').isVisible(), 'Culture opens its panel');
    assert.match(await text('h2'), / culture$/);
    if (process.env.VB_SHOTS) await page.screenshot({ path: path.join(process.env.VB_SHOTS, 'culture.png') });
    await page.click('#u2Waysp .u2-wface');
    const centre = 'st.villages[playedHouse().f.village].center',
      away = () => at(`Math.hypot(cam.x - w.hx[${centre}], cam.y - w.hy[${centre}])`);
    await at(`(cam.z = zt = 1.3, cam.x = w.hx[${centre}] + 30, cam.y = w.hy[${centre}] - 30, redraw('all'))`);
    const was = await away();
    await sub('social', 'village');
    assert.strictEqual(await page.locator('.u2-anch.green h2').innerText(), want.village);
    assert.ok(Math.abs((await away()) - was) < 0.01, 'in sight: the map stands still');
    if (process.env.VB_SHOTS) await page.screenshot({ path: path.join(process.env.VB_SHOTS, 'village.png') });
    await sub('social', 'village');
    assert.strictEqual(await page.locator('.u2-anch.green').count(), 0, 'a second tap shuts it');
    await at('(cam.x += 3000 / cam.z)');
    await sub('social', 'village');
    assert.ok(
      (await away()) < was + 100 && (await page.locator('.u2-anch.green').count()) === 1,
      'out of sight: gone to',
    );
    await page.click('#u2Mode');
    const names = await page.locator('#u2Modes [data-mode]').evaluateAll((L) => L.map((b) => b.dataset.mode));
    assert.deepStrictEqual(names, ['plan', 'build', 'social', 'isles'], 'no button for what is not built');
    await page.click('#u2Modes [data-mode="isles"]');
    assert.strictEqual(await page.locator('#u2Modes [data-sub]').count(), 1, 'the archipelago: its culture');
    if (process.env.VB_SHOTS) await page.screenshot({ path: path.join(process.env.VB_SHOTS, 'modes.png') });
    assert.deepStrictEqual(errors, []);
    console.log('browser-ways ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
