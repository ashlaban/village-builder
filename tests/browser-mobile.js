// @suite extended
// Mobile interaction regression in real Chromium, on the new interface (page/ui2, built for a phone's thumb first): whom to play on a
// phone, map gestures, and the corners (the calendar, the pace, the menu, the modes, the plan and the lenses) inside the screen at
// sizes from a small phone to a desk, with targets of 44 px, the main menu at the top right. The old interface's dock, sheets, action
// bar and map bar are gone from it, and are not checked.
const { builtPage, setPace, mainMenu, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..'),
  pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const rawHTML = builtPage().replace(
  'let st = null,\n  speed = 1,\n  selPawn = -1;',
  'let st = null,\n  speed = 1,\n  selPawn = -1; window.__mobile = { get st() { return st; }, get speed() { return speed; }, ' +
    'get cam() { return { ...cam }; }, ' +
    'get shown() { return !!(start && start.shown); }, ' +
    'play: (id) => Sim.inhabit(st, id), lines: () => { drawLens(); return lens.getLocalBounds().width > 0; }, ' +
    'houseRow: () => { const h = playedHouse().f.house; return [...u2Anchor].filter(([k, a]) => a.tile === h && !a.anchor).map(([k, a]) => [k, a.off]); }, ' +
    'later: (d) => { Sim.advance(st, d * Sim.DAY); }, ' +
    'faceNow: () => faceOf(st.player.pawn) === document.querySelector("#u2Face img").src, ' +
    'village() { app.ticker.maxFPS = 12; stopIntro(); const i = st.villages[0].center; cam.x = w.hx[i]; cam.y = w.hy[i]; cam.z = zt = 0.8; vel.x = vel.y = 0; } };',
);
const html = browserHTML(rawHTML);
assert(html.includes('window.__mobile'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(60000);
    const errors = [];
    page.on('console', (m) => {
      if (m.type() === 'error') console.error('PAGE:', m.text());
    });
    page.on('pageerror', (e) => errors.push(e.stack));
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
    await page.goto('https://village.test/', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => !document.getElementById('landing').hidden);
    // Saves, Options and the guide look as the menu that opens them does (Kim, 22 Dec 2026): paper, over the start screen and over a game
    const looks = async () => {
      const seen = [];
      for (const [open, screen] of [
        ['landLoad', 'saves'],
        ['landOptions', 'options'],
        ['landGuide', 'guide'],
      ]) {
        await page.click(`#${open}`);
        await page.waitForSelector(`#${screen}Screen:not([hidden])`);
        seen.push(
          await page.evaluate((k) => {
            const panel = document.querySelector(`#${k}Screen > .panel`),
              r = panel.getBoundingClientRect();
            return {
              k,
              paper: getComputedStyle(panel).backgroundColor === 'rgb(247, 240, 223)',
              fits: r.left >= 0 && r.right <= innerWidth && panel.scrollWidth <= panel.clientWidth,
            };
          }, screen),
        );
        await page.click(`#${screen}Close`);
      }
      return seen;
    };
    const first = await looks();
    assert(
      first.every((x) => x.paper && x.fits),
      `paper over the start screen: ${JSON.stringify(first)}`,
    );
    // the main menu as it is drawn, from the top: what leads to a game above the line, the rest under it (Kim, 22 Dec 2026)
    const menu = () =>
      page.evaluate(() => {
        const css = ['color', 'background-color', 'border', 'border-radius', 'font', 'padding', 'width', 'height'];
        const look = (e) => css.map((k) => getComputedStyle(e).getPropertyValue(k)).join(' | ');
        return [...document.querySelectorAll('#landCard > :is(h1, button, hr)')]
          .map((e) => ({ id: e.id || 'logo', r: e.getBoundingClientRect(), look: `${e.id} ${look(e)}` }))
          .filter((x) => x.r.width > 0)
          .sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left)
          .map((x) => ({ id: x.id, top: Math.round(x.r.top), look: x.look }));
      });
    const firstMenu = await menu(),
      top = (id) => firstMenu.find((x) => x.id === id).top;
    assert.deepStrictEqual(
      firstMenu.map((x) => x.id),
      ['logo', 'landNew', 'landQuick', 'landEdit', 'landLoad', 'landRule', 'landGuide', 'landOptions'],
      "the first menu's order",
    );
    assert(top('landQuick') === top('landEdit') && top('landGuide') === top('landOptions'), 'two pairs share a row');
    const card = await page.evaluate(() => getComputedStyle(document.getElementById('landCard')).backgroundColor);
    assert.strictEqual(card, 'rgb(247, 240, 223)', 'the first menu is paper');
    await page.click('#landNew');
    // the start scrolls under a finger, from its cards, its picture and the room between its panels; Safari on iOS scrolls it only while it
    // takes the pointer itself (WebKit bug 183870), which Chromium does not show
    const finger = await page.context().newCDPSession(page),
      touch = (type, points) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    for (const [from, at] of [
      ['.scard', 0.5],
      ['#startView', 0.3],
      ['.start-top', 1],
    ]) {
      const y0 = await page.evaluate(
        ([q, k]) => {
          document.getElementById('genScreen').scrollTop = 0;
          const r = document.querySelector(q).getBoundingClientRect();
          return Math.min(r.top + r.height * k + (k === 1 ? 6 : 0), innerHeight - 110); // over the bar at the foot
        },
        [from, at],
      );
      await touch('touchStart', [{ x: 195, y: y0 }]);
      for (let k = 1; k <= 10; k++) await touch('touchMove', [{ x: 195, y: y0 - 15 * k }]);
      await touch('touchEnd', []);
      await page.waitForFunction(() => document.getElementById('genScreen').scrollTop > 50, null, { timeout: 5000 });
    }
    // the picture is carried by the page: the map behind stands still while it scrolls (Kim, 25 Dec 2026: a map that follows lags)
    await page.waitForFunction(() => window.__mobile.shown, null, { timeout: 60000 });
    const carried = () =>
      page.evaluate(async () => {
        const c = document.getElementById('startPic'),
          v = document.getElementById('startView').getBoundingClientRect(),
          r = c.getBoundingClientRect(),
          px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data,
          seen = new Set();
        for (let k = 0; k < px.length; k += 4 * 97) seen.add((px[k] << 16) | (px[k + 1] << 8) | px[k + 2]);
        const { x, y, z } = window.__mobile.cam;
        return { cam: [x, y, z].join(), fits: r.top === v.top && r.width === v.width, colours: seen.size };
      });
    await page.evaluate(() => (document.getElementById('genScreen').scrollTop = 0));
    await page.waitForTimeout(2500);
    const shownTop = await carried();
    await page.evaluate(() => (document.getElementById('genScreen').scrollTop = 250));
    await page.waitForTimeout(300);
    const down = await carried();
    assert(
      shownTop.colours > 50 && shownTop.fits && down.fits,
      `the picture on a phone: ${JSON.stringify([shownTop, down])}`,
    );
    assert.strictEqual(down.cam, shownTop.cam, 'the map moves as the start scrolls');
    assert.strictEqual(
      await page.evaluate(() => getComputedStyle(document.getElementById('genScreen')).pointerEvents),
      'auto',
      'the start takes the finger itself',
    );
    await page.selectOption('#genSize', 't');
    await page.selectOption('#genIsles', ''); // the seed's land as this test knows it
    await page.click('[data-sc="founders"]');
    await page.fill('#genSeed', '7');
    await page.click('#genGo');
    await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, {
      timeout: 120000,
    });
    // Whom to play on a phone (VB-339): the map's strip first, the household under it, the archetypes last, the bar at the bottom of the
    // screen; no sideways scroll; paused, the new interface put away. Watch only closes it with no one played and the game still paused
    await page.waitForSelector('#choose:not([hidden])');
    const tops = await page.evaluate(() =>
      ['chooseMap', 'chooseCard', 'chooseTitle'].map((id) => document.getElementById(id).getBoundingClientRect().top),
    );
    assert(
      tops[0] < tops[1] && tops[1] < tops[2],
      `on a phone the map, the household and the archetypes come in that order: ${tops}`,
    );
    assert(
      /\d/.test(await page.locator('#chooseCard .u2-astore').innerText()),
      "the household's food, as in the game's stores panel",
    );
    // the screens before a game are paper as the game is, on a phone in dark mode too (Kim, 25 Dec 2026)
    for (const colorScheme of ['dark', 'light']) {
      await page.emulateMedia({ colorScheme });
      const grounds = await page.evaluate(() =>
        ['#chooseCard', '.choose-list', '.choose-bar', '.start-top', '.start-side', '.start-bar', '#landCard'].map(
          (q) => getComputedStyle(document.querySelector(q)).backgroundColor,
        ),
      );
      assert(
        grounds.every((c) => c === 'rgb(247, 240, 223)'),
        `paper before a game in ${colorScheme} mode: ${grounds}`,
      );
    }
    const bar = await page.locator('.choose-bar').boundingBox(),
      vp = page.viewportSize();
    assert(
      bar && bar.y + bar.height <= vp.height + 1 && bar.y + bar.height > vp.height - 60,
      `the bar stays at the bottom of the screen: ${JSON.stringify(bar)}`,
    );
    assert(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.getElementById('choose').scrollWidth <= innerWidth,
      ),
      'whom to play scrolls sideways on a phone',
    );
    assert.strictEqual(await page.evaluate(() => window.__mobile.speed), 0, 'whom to play pauses the game');
    assert(await page.locator('#u2Top').isHidden(), 'the top bar is put away while choosing');
    await page.click('#chooseWatch');
    assert(await page.locator('#choose').isHidden(), 'Watch only leaves whom to play open');
    assert.strictEqual(await page.evaluate(() => window.__mobile.st.player), null, 'Watch only plays a pawn');
    assert.strictEqual(
      await page.evaluate(() => window.__mobile.speed),
      0,
      'Watch only starts the game: a new game waits, paused (Kim, 28 Dec 2026)',
    );
    await setPace(page, 0);
    await page.evaluate(() => window.__mobile.village());
    const fits = async (selector) => {
      const rect = await page.locator(selector).boundingBox(),
        size = page.viewportSize();
      assert(
        rect &&
          rect.x >= 0 &&
          rect.y >= 0 &&
          rect.x + rect.width <= size.width + 1 &&
          rect.y + rect.height <= size.height + 1,
        `${selector} fits ${size.width}×${size.height}: ${JSON.stringify(rect)}`,
      );
    };
    // every corner button shown is a target of 44 px at least
    const targets = async (where) => {
      const small = await page.$$eval(`${where} .u2-corner`, (bs) =>
        bs
          .filter((b) => !b.closest('[hidden]') && b.getBoundingClientRect().width > 0)
          .map((b) => [b.id, b.getBoundingClientRect().width, b.getBoundingClientRect().height])
          .filter(([, w, h]) => w < 44 || h < 44),
      );
      assert.deepStrictEqual(small, [], `${where}: corner targets of 44 px`);
    };
    const capture = async (name) => {
      if (!process.env.VB_SCREENSHOTS) return;
      fs.mkdirSync(process.env.VB_SCREENSHOTS, { recursive: true });
      await page.screenshot({ path: path.join(process.env.VB_SCREENSHOTS, name + '.png') });
    };
    await page.waitForSelector('#u2Top:visible');
    await fits('#u2Top');
    await targets('#u2Top');
    await capture('mobile-watch');
    // Real pointer events keep map dragging and pinch zoom independent of the UI.
    const before = await page.evaluate(() => window.__mobile.cam);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 170, y: 240 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 230, y: 280 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.notStrictEqual((await page.evaluate(() => window.__mobile.cam)).x, before.x, 'drag pans the map');
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: 150, y: 260, id: 1 },
        { x: 230, y: 260, id: 2 },
      ],
    });
    const zoom = await page.evaluate(() => window.__mobile.cam.z);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: 120, y: 260, id: 1 },
        { x: 260, y: 260, id: 2 },
      ],
    });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert((await page.evaluate(() => window.__mobile.cam.z)) > zoom, 'pinch zooms the map');
    // a tap does not move the map (Kim, 2 Dec): only a drag or a pinch does
    const still = await page.evaluate(() => window.__mobile.cam);
    await page.touchscreen.tap(200, 400);
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => window.__mobile.cam);
    assert(after.x === still.x && after.y === still.y && after.z === still.z, 'a tap leaves the map where it is');
    console.log('mobile: gestures passed');
    // a pawn played from the main menu's game: the dock and the bottom corners
    await mainMenu(page);
    // one menu (Kim, 25 Dec 2026): over an open game it is the first menu with Resume added, every other button the same
    const over = await menu();
    assert.strictEqual(over[1].id, 'landBack', 'the open game comes first');
    assert.deepStrictEqual(
      over.filter((x) => x.id !== 'landBack').map((x) => x.look),
      firstMenu.map((x) => x.look),
      'the menu over a game and the first menu are the same',
    );
    const paper = await looks();
    assert(
      paper.every((x) => x.paper && x.fits),
      `paper over an open game: ${JSON.stringify(paper)}`,
    );
    await page.click('#landBack');
    await page.evaluate(() => {
      const st = window.__mobile.st,
        hh = st.households.find((h) => !h.dissolved && h.holder !== null && h.farmstead !== null);
      return window.__mobile.play(hh.holder); // on automatic planning, so that the strip has bars
    });
    await setPace(page, 0);
    await page.waitForSelector('#u2Bottom:visible');
    await capture('mobile-played');
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [844, 390],
      [768, 1024],
      [1024, 768],
      [1440, 900],
    ]) {
      console.log(`mobile: viewport ${width}×${height}`);
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300); // the corners are laid out in the frame after a resize
      await fits('#u2Top');
      await fits('#u2Bottom');
      await targets('#u2Top');
      await targets('#u2Bottom');
      // the main menu ends the top bar, in the top-right corner
      const mb = await page.locator('#u2Menu').boundingBox();
      assert(
        mb.x + mb.width >= width - 24 && mb.y < 80,
        `Main menu in the top-right corner at ${width}: ${JSON.stringify(mb)}`,
      );
      // the lenses and the modes unfold inside the screen
      for (const [btn, fold] of [
        ['#u2LensBtn', '#u2Lenses'],
        ['#u2Mode', '#u2Modes'],
      ]) {
        await page.click(btn);
        await fits(fold);
        await page.click(btn);
      }
    }
    // build mode's settings leave the lens corner on a phone's screen, and the debug corner keeps off the year unfolded
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click('#u2Mode');
    await page.click('#u2Modes [data-mode="build"]');
    await page.waitForSelector('#u2Msets:visible');
    for (const width of [390, 360]) {
      await page.setViewportSize({ width, height: 844 });
      await page.waitForTimeout(300);
      await fits('#u2Bottom');
      await fits('#u2LensBtn');
      await targets('#u2Bottom');
    }
    await page.click('#u2Cal');
    assert(!(await page.locator('#u2Dbg').isVisible()), 'the debug corner steps aside for the year');
    await page.click('#u2Cal');
    // a quiet map (Kim, 22 Dec 2026): the farm's marks in one row under its house, and the lines to the people the pawn knows only while
    // its panel is open on its relations
    const row = await page.evaluate(() => window.__mobile.houseRow());
    assert(
      row.some(([k]) => k === 'house') && row.every(([k, off]) => k === 'house' || (off && off[1] === 27)),
      `the marks at the house in a row: ${JSON.stringify(row)}`,
    );
    assert(!(await page.evaluate(() => window.__mobile.lines())), 'no lines between people on the plain map');
    await page.click('#u2Face');
    await page.click('.u2-ftab[data-k="rel"]');
    await page.waitForFunction(() => window.__mobile.lines(), null, { timeout: 10000 });
    await page.click('#u2Facep .u2-fpt');
    await page.waitForFunction(() => !window.__mobile.lines(), null, { timeout: 10000 });
    // the portrait's corner is the pawn's picture of today: it takes the winter hood off with the season
    await page.evaluate(() => window.__mobile.later(31));
    await page.waitForFunction(() => window.__mobile.faceNow(), null, { timeout: 10000 });
    // a month on, somebody may have wed, borne or died: its card is read and put away
    while (await page.locator('#u2Life [data-life-ok]').isVisible()) await page.click('#u2Life [data-life-ok]');
    await page.setViewportSize({ width: 390, height: 844 });
    // the plan strip (Kim, 22 Dec 2026): bars tall enough for a finger, and a clash's "!" small, on the bar's upper edge, off the middle
    // of the icon under it
    await page.click('#u2Mode');
    await page.click('#u2Modes [data-mode="plan"]');
    await page.click('#u2Modes .u2-moderow:has([data-mode="plan"]) [data-sub]');
    await page.click('#u2PlanBtn'); // a new game starts with it put away
    await page.waitForSelector('.u2-ahead .u2-lbar:not(.side) svg');
    await fits('.u2-ahead');
    const strip = await page.evaluate(() => {
      const bar = [...document.querySelectorAll('.u2-ahead .u2-lbar:not(.side)')].find((b) => b.querySelector('svg')),
        mark = document.createElement('button');
      mark.className = 'u2-lrisk';
      mark.style.left = bar.style.left;
      bar.parentElement.append(mark);
      const [b, m, i] = [bar, mark, bar.querySelector('svg')].map((e) => e.getBoundingClientRect());
      mark.remove();
      return { bar: b.height, mark: m.width, clear: i.top + i.height / 2 - m.bottom };
    });
    assert(
      strip.bar >= 28 && strip.mark <= 14 && strip.clear >= 0,
      `bars of 28 px, the mark off the icon: ${JSON.stringify(strip)}`,
    );
    assert.deepStrictEqual(errors, [], 'no console or page errors');
    console.log(
      'browser-mobile: whom to play on a phone, drag/pinch and a tap that keeps the map still, the corners at six sizes with 44 px targets',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
