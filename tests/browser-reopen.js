// @suite extended
// A phone's page thrown away while another app is open (page/saves reopen; Kim, 30 Dec 2026): loaded anew, it goes back into the game,
// at the same moment and place, paused; so too when a new build came out meanwhile. There is one auto
// slot, the last game's. Left on the main menu, or on a computer, it opens on
// the main menu; a save that is gone opens the main menu and says so. No page error.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '../node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
const html = browserHTML(
  builtPage().replace(
    HOOK,
    HOOK +
      ' window.__ro = { build: (seed = 7) => build(seed, "founders", "t", null, true), open: () => !!st && !demo && !building, menu: () => showLanding(), fresh: () => build(7, "founders", "t", null), ' +
      'look: () => { intro = null; vel.x = vel.y = 0; cam.x += 700; cam.z = zt = 0.9; }, autos: async () => (await listSaves()).filter((l) => l.slot === "auto").map((l) => `${l.scenario}-${l.seed}`), ' +
      'saved: async () => { const l = JSON.parse(localStorage.getItem("vb.left")); return !l || (await listSaves()).some((s) => s.key === l.key); }, ' +
      'opening: () => building && opened.steps.length > 0, kept: () => opened.kept, told: () => openedReport(), ' +
      'shut: () => closeChoose(), ' +
      'gone: async () => deleteSaves((await listSaves()).map((l) => l.key)), ' +
      'at: () => ({ t: st.t, pawn: st.player && st.player.pawn, speed, x: Math.round(cam.x), y: Math.round(cam.y), z: +cam.z.toFixed(3) }) };',
  ),
);
const id = /const BUILD = '([^']+)'/.exec(html)[1];
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  const errors = [];
  const run = async (phone) => {
    const page = await browser.newPage({ viewport: { width: 390, height: 699 }, isMobile: phone, hasTouch: phone });
    let body = html;
    page.setDefaultTimeout(60000);
    page.on('pageerror', (e) => errors.push(e.message));
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    const open = () => page.waitForFunction(() => window.__ro && window.__ro.open()),
      menu = () => page.waitForFunction(() => window.__ro && !document.getElementById('landing').hidden),
      at = () => page.evaluate(() => window.__ro.at());
    // the page hidden, its save written, and the page loaded anew as after it was thrown away
    const thrown = async (gone = false) => {
      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await page.waitForTimeout(700);
      while (!(await page.evaluate(() => window.__ro.saved()))) await page.waitForTimeout(100); // a busy machine takes longer
      if (gone) await page.evaluate(() => window.__ro.gone());
      await page.goto('about:blank');
      await page.goto('https://village.test/');
    };
    await page.goto('https://village.test/');
    await menu();
    await page.evaluate(() => window.__ro.build());
    await dismissLife(page);
    await page.evaluate(() => window.__ro.look());
    await page.waitForTimeout(300);
    const was = await at();
    await thrown();
    if (!phone) {
      await menu();
      return page.close();
    }
    await open();
    assert.deepStrictEqual(await at(), was, 'back at the same moment and place, paused');
    assert(await page.locator('#landing').isHidden(), 'the main menu is not shown');
    const told = await page.evaluate(() => [
      document.getElementById('loader').dataset.mode,
      document.getElementById('loadFacts').textContent,
    ]);
    assert.strictEqual(told[0], 'load', 'the loader says that a saved game is loaded');
    assert(/Saved inYear \d+.*Seed7/.test(told[1]), `and which: ${told[1]}`);
    const kept = () => page.evaluate(() => window.__ro.kept());
    assert.strictEqual(await kept(), true, 'its land was kept on the device, not raised again');
    const long = await page.evaluate(() => window.__ro.told());
    assert(/^[\d.]+ s behind .*read from the device: Reading the save .*The first line came/.test(long), long);
    assert(!/was left/.test(long), long);
    // left for another app while it opens: the time away is told apart
    await thrown();
    await page.waitForFunction(() => window.__ro && window.__ro.opening());
    await page.evaluate(async () => {
      const turn = (v) => {
        Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      };
      turn('hidden');
      await new Promise((r) => setTimeout(r, 200));
      turn('visible');
    });
    await open();
    const away = await page.evaluate(() => window.__ro.told());
    assert(/The game was left for 0\.[1-9] s meanwhile, which is not counted\.$/.test(away), away);
    body = html.split(id).join('0'.repeat(id.length)); // a new build came out meanwhile
    await thrown();
    await open();
    assert.deepStrictEqual(await at(), was, 'back in the game in a newer build');
    assert.strictEqual(await kept(), true, 'a newer build with the same generator reads the land kept');
    body = html.replace(/const LAND_CODE = '[^']+'/, "const LAND_CODE = 'another'");
    await thrown();
    await open();
    assert.deepStrictEqual(await at(), was, 'back in the game in a build with another generator');
    assert.strictEqual(await kept(), false, 'which raises the land itself');
    // a page that stopped while the game opened is not sent there again: nothing is kept until the page is left once more
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('vb.left')), null, 'the mark is taken away');
    await page.evaluate(() => window.__ro.menu());
    await thrown();
    await menu();
    assert.strictEqual(await page.evaluate(() => window.__ro.open()), false, 'left on the main menu, it opens there');
    // another game: its auto save takes the place of the first's, and with the saves deleted there is none to go back to
    const autos = () => page.evaluate(() => window.__ro.autos());
    assert.deepStrictEqual(await autos(), ['founders-7'], 'the first game has the auto slot');
    await page.evaluate(() => window.__ro.build(11));
    await dismissLife(page);
    await thrown();
    await open();
    assert.deepStrictEqual(await autos(), ['founders-11'], 'one auto slot, the last game played');
    // left while whom to play is asked, it is asked again, and the pawn taken just after is kept, though no time has passed since the
    // last save (Kim, 1 Jan 2027: a new game came back with nobody played, and most of the interface gone)
    const hide = (v) =>
      page.evaluate((v) => {
        Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      }, v);
    await page.evaluate(() => window.__ro.fresh());
    await thrown();
    await open();
    assert(await page.locator('#choose').isVisible(), 'whom to play is asked again');
    // a save with nobody played, not by Watch only, as an older build left one behind: it asks too (Kim, 1 Jan 2027)
    await page.evaluate(() => window.__ro.shut());
    await thrown();
    await open();
    assert(await page.locator('#choose').isVisible(), 'a game with nobody played asks whom to play');
    await page.locator('#chooseWatch').tap();
    await thrown();
    await open();
    assert(await page.locator('#choose').isHidden(), 'one only watched does not');
    await page.evaluate(() => window.__ro.fresh());
    await hide('hidden'); // another app, and back
    await page.waitForTimeout(700);
    await hide('visible');
    await page.locator('#choosePlay').tap();
    const taken = (await at()).pawn;
    assert(taken >= 0, 'a pawn is played');
    await thrown();
    await open();
    assert.strictEqual((await at()).pawn, taken, 'and is still played when the page comes back');
    assert(await page.locator('#choose').isHidden(), 'nothing is asked');
    await thrown(true);
    await page.waitForSelector('#savesBody [role=status]');
    assert(/gone/.test(await page.locator('#savesBody [role=status]').innerText()), 'a save that is gone is said');
    await page.close();
  };
  try {
    await Promise.all([run(true), run(false)]);
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log('browser-reopen: ok (back in the game, a newer build, the main menu, a save gone, a computer)');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
