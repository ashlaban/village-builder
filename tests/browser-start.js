// @suite extended
// The start (VB-340) in real Chromium: New archipelago opens it in place of the form; each built scenario is chosen from its card and shown on
// the showcase island, its largest village inside the picture; what it starts with follows the map size; each
// scenario is raised from the start into whom to play; a game that is open is kept aside and comes back with Back; the picture stays clear
// of the panel on every screen, and nothing scrolls sideways. Runs in verify only.
const { builtPage, mainMenu, routeAssets } = require('./lib/page');
const { chromium } = require('playwright'),
  fs = require('fs'),
  path = require('path');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..'),
  pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js')),
  // the interface's own face, as players have it: whether the words of a choice fit is asked of it, not of whatever face the machine has
  font = (weight) =>
    fs
      .readFileSync(
        path.join(root, `node_modules/@fontsource/alegreya-sans/files/alegreya-sans-latin-${weight}-normal.woff2`),
      )
      .toString('base64'),
  faces = [400, 500, 700]
    .map(
      (weight) =>
        `@font-face { font-family: 'Alegreya Sans'; font-weight: ${weight}; src: url(data:font/woff2;base64,${font(weight)}) format('woff2'); }`,
    )
    .join('\n');
const errors = [],
  fail = (m) => {
    errors.push(m);
    console.error('START FAIL:', m);
  };
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined }),
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(60000);
  page.on('console', (m) => {
    if (m.type() === 'error') fail('console.error: ' + m.text());
  });
  page.on('pageerror', (e) => fail('page error: ' + (e.stack || e.message)));
  await page.route(/^https?:\/\//, (r) =>
    /pixi(\.min)?\.js/.test(r.request().url())
      ? r.fulfill({ contentType: 'application/javascript', body: pixi })
      : r.fulfill({ contentType: 'text/css', body: /fonts\.googleapis/.test(r.request().url()) ? faces : '' }),
  );
  const html = builtPage();
  if (!html.includes(HOOK)) throw new Error('hook not found');
  await routeAssets(page);
  await page.route('https://village.test/', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: browserHTML(
        html.replace(
          HOOK,
          HOOK +
            ' window.__start = { get st() { return st; }, get demo() { return demo; }, get choosing() { return !!choose; }, get site() { return site; }, get w() { return w; }, get cam() { return cam; }, get Sim() { return Sim; }, render() { renderChoose(); } };',
        ),
      ),
    }),
  );
  await page.goto('https://village.test/');
  await page.waitForFunction(() => !document.getElementById('landing').hidden);
  const own = await page.evaluate(async () => {
    const got = await Promise.all([400, 500, 700].map((k) => document.fonts.load(`${k} 16px 'Alegreya Sans'`)));
    return got.every((f) => f.length === 1);
  });
  if (!own) fail("the interface's own face is not loaded");
  await page.click('#landNew');
  if (await page.locator('#genScreen').isHidden()) fail('New archipelago does not open the start');
  const cards = await page.$$eval('#startCards [data-sc]', (bs) => bs.map((b) => b.dataset.sc));
  if (cards.join() !== 'founders,hamlets,solo,heirs,populous')
    fail(`the start offers ${cards}, not the five built scenarios`);
  const pics = await page.$$eval('#startCards .spic', async (is) => {
    await Promise.all(is.map((i) => i.decode().catch(() => {})));
    return is.filter((i) => i.naturalWidth === 520).length;
  });
  if (pics !== 5) fail(`${pics} of the five scenario cards show their picture`);
  const shown = (sc) =>
    page.waitForFunction(
      (sc) => {
        const s = window.__start.st;
        return (
          s &&
          s.scenario === sc &&
          window.__start.demo &&
          document.querySelector('#startInfo .u2-aseg') &&
          document.querySelector(`[data-sc="${sc}"][aria-pressed="true"]`)
        );
      },
      sc,
      { timeout: 60000 },
    );
  const tab = (k) => page.click(`#startTabs [data-tab="${k}"]`);
  for (const sc of ['founders', 'hamlets', 'solo', 'heirs', 'populous']) {
    await page.click(`[data-sc="${sc}"]`);
    await shown(sc);
    // the tabs' rows: the counts (an empty farm only where there is one), a farm's stores and beasts, the four seasons, the people by age
    const rows = {};
    for (const k of ['land', 'stores', 'year', 'people']) {
      await tab(k);
      rows[k] = await page.$$eval('#startInfo .u2-aseg:first-of-type li', (ls) => ls.map((l) => l.innerText));
    }
    if (rows.land.length !== (sc === 'heirs' ? 6 : 5) || rows.stores.length !== 5 || rows.year.length !== 4)
      fail(`${sc}: the start's rows are ${JSON.stringify(rows)}`);
    if (rows.stores.some((x) => !/[1-9]/.test(x))) fail(`${sc}: a farm holds ${JSON.stringify(rows.stores)}`);
    await page.waitForTimeout(1500);
    const seen = await page.evaluate(() => {
      const { st, w, cam } = window.__start,
        r = document.getElementById('startView').getBoundingClientRect(),
        g = document.getElementById('stage').getBoundingClientRect(),
        v = st.villages.reduce((a, b) => (b.farmsteads.length > a.farmsteads.length ? b : a));
      return {
        outside: v.farmsteads.filter((id) => {
          const h = st.farmsteads[id].house,
            x = g.left + g.width / 2 + (w.hx[h] - cam.x) * cam.z,
            y = g.top + g.height / 2 + (w.hy[h] - cam.y) * cam.z;
          return x < r.left || x > r.right || y < r.top || y > r.bottom;
        }).length,
        bands: document.querySelectorAll('#startInfo .pb').length,
        titles: document.querySelectorAll('#genScreen [title]').length,
      };
    });
    if (seen.outside) fail(`${sc}: ${seen.outside} houses of the largest village are outside the picture`);
    if (seen.bands !== 12) fail(`${sc}: the start's numbers are ${JSON.stringify(seen)}`);
    if (seen.titles) fail(`${sc}: ${seen.titles} elements of the start keep words in a title`);
    if (await page.evaluate(() => window.__start.choosing)) fail(`${sc}: the start chose someone`);
  }
  // the numbers follow the map size
  await tab('land');
  const people = () => page.locator('#startInfo li .u2-anum').first().innerText();
  const medium = await people();
  await page.selectOption('#genSize', 't');
  if ((await people()) === medium) fail(`the populous start's people do not follow the map size: ${medium}`);
  await page.selectOption('#genSize', 'm');
  // the picture is what the panel leaves of the screen: beside it, or over it on an upright phone; nothing scrolls sideways
  for (const [width, height] of [
    [820, 900],
    [844, 390],
    [400, 844],
    [360, 640],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(400);
    // every tab of every scenario fits the panel's width
    for (const sc of cards) {
      await page.click(`[data-sc="${sc}"]`);
      for (const k of ['land', 'people', 'stores', 'year']) {
        await tab(k);
        if (await page.$eval('.start-body', (e) => e.scrollWidth > e.clientWidth))
          fail(`${sc}: the tab ${k} is too wide at ${width} by ${height}`);
      }
    }
    const at = await page.evaluate(() => {
      const box = (q) => document.querySelector(q).getBoundingClientRect(),
        v = box('#startView'),
        p = box('#genForm'),
        go = box('#genGo');
      return {
        apart: p.right <= v.left + 1 || v.bottom <= p.top + 1,
        room: Math.min(v.width, v.height) > 150,
        // the settings' fields share both edges
        ragged: new Set(
          [...document.querySelectorAll('.start .ed-row:not([hidden]) > :last-child')].map((e) => {
            const r = e.getBoundingClientRect();
            return `${Math.round(r.left)} ${Math.round(r.right)}`;
          }),
        ).size,
        // every choice's words fit beside the arrow
        cut: [...document.querySelectorAll('.start .ed-row select')].flatMap((e) => {
          const c = document.createElement('canvas').getContext('2d'),
            css = getComputedStyle(e);
          c.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
          return [...e.options].map((o) => o.textContent).filter((x) => c.measureText(x).width > e.clientWidth - 44);
        }),
        go: go.bottom <= innerHeight && go.right <= innerWidth,
        wide: ['.start-body', '#genScreen'].some((q) => {
          const e = document.querySelector(q);
          return e.scrollWidth > e.clientWidth;
        }),
      };
    });
    if (!at.apart || !at.room || !at.go || at.wide || at.ragged !== 1 || at.cut.length)
      fail(`the start at ${width} by ${height}: ${JSON.stringify(at)}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  // each scenario raised from the start: whom to play follows; the main menu leads back to the start, the game kept aside
  await page.selectOption('#genSize', 't');
  await page.fill('#genSeed', '7');
  for (const sc of ['founders', 'hamlets', 'solo', 'heirs', 'populous']) {
    if (await page.locator('#genScreen').isHidden()) {
      if (await page.evaluate(() => !!window.__start.site)) await mainMenu(page);
      else await page.click('#chooseMenu');
      await page.click('#landNew');
    } // by the main menu
    const lat = sc === 'populous' ? 62 : 59; // VB-807: the climate offered beside size, seed and scenario
    await page.click(`[data-sc="${sc}"]`);
    await page.selectOption('#genClimate', String(lat));
    // the islands planned, as the start offers them (Kim, 25 Dec 2026); the heirs' as one relief leaves them
    if (sc === 'founders' && (await page.locator('#genIsles').inputValue()) !== '0')
      fail('the start does not offer planned islands first');
    const gap = sc === 'founders' ? 2 : 0;
    await page.selectOption('#genIsles', sc === 'heirs' ? '' : String(gap));
    const coast = sc === 'heirs' || sc === 'solo' ? 'fine' : ''; // the finer coast's trial, with the islands as they fall and planned
    await page.selectOption('#genCoast', coast);
    const goods = sc === 'founders' ? 'own' : ''; // each island rich in a good of its own (gen/geology RICH)
    await page.selectOption('#genGoods', goods);
    await page.click('#genGo');
    // the new interface's solo start (page/ui2site): the land is shown with nobody on it, to choose where to land; the others whom to play
    const solo = sc === 'solo';
    await page.waitForFunction(
      ([sc, solo]) =>
        document.getElementById('loader').classList.contains('done') &&
        !window.__start.demo &&
        (solo
          ? !!window.__start.site && !window.__start.st
          : !!window.__start.st && window.__start.st.scenario === sc && !document.getElementById('choose').hidden),
      [sc, solo],
      { timeout: 120000 },
    );
    const game = await page.evaluate(() => {
      window.__game = window.__start.st;
      const w = window.__start.w;
      return {
        cols: w.COLS,
        asked: w.asked,
        isles: !!(w.made && w.made.isles),
        gap: (w.made && w.made.isles && w.made.isles.gap) || 0,
        coast: (w.made && w.made.coast) || '',
        goods: (w.made && w.made.goods) || '',
      };
    });
    if (sc === 'heirs' ? game.cols !== 120 || game.isles : game.asked !== 120 * 85 || !game.isles)
      fail(`${sc} raised on ${JSON.stringify(game)}, not the tiny map asked for`);
    if (game.coast !== coast) fail(`${sc}: the coast is "${game.coast}", not "${coast}" as asked for`);
    if (game.gap !== gap) fail(`${sc}: the islands lie ${game.gap} apart, not ${gap} as asked for`);
    if (game.goods !== goods) fail(`${sc}: the goods are "${game.goods}", not "${goods}" as asked for`);
    // the loader said that it generates, and which archipelago (Kim, 1 Jan 2027)
    const told = await page.evaluate(() => [
      document.getElementById('loader').dataset.mode,
      document.getElementById('loadName').textContent === window.__start.w.name,
      document.getElementById('loadFacts').textContent,
    ]);
    if (
      told[0] !== 'generate' ||
      !told[1] ||
      !told[2].includes('Tiny (') ||
      !told[2].includes(`Seed${await page.evaluate(() => window.__start.w.seed)}`)
    )
      fail(`${sc}: the loader told ${JSON.stringify(told)}`);
    const made = await page.evaluate(() => [window.__start.w.lat, document.getElementById('meta').textContent]);
    if (!/ tiny map/.test(made[1])) fail(`${sc}: the map is not called tiny: ${made[1]}`);
    if (made[0] !== lat || (lat === 62) !== made[1].includes('northern climate'))
      fail(`${sc}: the world is at ${made[0]}, not ${lat} (${made[1]})`);
    if (solo) await mainMenu(page);
    else await page.click('#chooseMenu');
    await page.click('#landNew');
    await page.waitForFunction(
      () =>
        !document.getElementById('genScreen').hidden &&
        window.__start.demo &&
        document.querySelector('#startInfo .u2-aseg'),
    );
    await page.click('#genMenu');
    await page.waitForFunction(() => !document.getElementById('landing').hidden);
    if (!(await page.evaluate(() => window.__start.st === window.__game && !window.__start.demo)))
      fail(`${sc}: the start's Main menu did not bring the game back`);
    await page.click('#landBack');
    if (solo ? !(await page.evaluate(() => !!window.__start.site)) : await page.locator('#choose').isHidden())
      fail(`${sc}: Resume does not return to ${solo ? 'the choice of a site' : 'whom to play'}`);
  }
  // one label rule (VB-1105): a 16-year-old servant is her role ("Maid (piga), 16"), not "a child"
  const lab = await page.evaluate(() => {
    const { st, Sim } = window.__start,
      hh = st.households.find((h) => !h.dissolved && h.members.length > 1);
    const p = st.pawns[hh.members.find((m) => m !== hh.holder)];
    p.born = st.t - 16 * Sim.YEAR;
    p.age = 16;
    p.role = 'maid';
    p.servant = true;
    p.sex = 'f';
    window.__start.render();
    const b = [...document.querySelectorAll('#choose .person')].find((x) => +x.dataset.p === p.id);
    return b ? b.textContent : null;
  });
  if (lab !== null && (/a child/.test(lab) || !/16, Maid \(piga\)/.test(lab)))
    fail(`the 16-year-old servant is labelled ${lab}`);
  // a game that is open is kept aside while the start shows its island, and Resume returns to it
  await page.click('#chooseWatch');
  await mainMenu(page);
  await page.click('#landNew');
  await page.waitForFunction(
    () => window.__start.demo && window.__start.st !== window.__game && document.querySelector('#startInfo .u2-aseg'),
  );
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('landing').hidden);
  await page.click('#landBack');
  if (
    !(await page.evaluate(
      () => window.__start.st === window.__game && !window.__start.demo && document.getElementById('landing').hidden,
    ))
  ) {
    fail('the open game did not come back from the start');
  }
  // Quick start, from the main menu: a tiny populous island, played at once as the scenario's suggested pawn, with nothing to choose
  await mainMenu(page);
  await page.click('#landQuick');
  await page.waitForFunction(
    () =>
      !window.__start.demo &&
      window.__start.st !== window.__game &&
      document.getElementById('loader').classList.contains('done') &&
      !document.getElementById('u2Dock').hidden,
    null,
    { timeout: 180000 },
  );
  const quick = await page.evaluate(() => {
    const s = window.__start.st;
    return {
      scenario: s.scenario,
      played: !!s.player,
      auto: !!s.player && s.pawns[s.player.pawn].control?.auto !== false, // planned by hand (Kim, 28 Dec 2026)
      paused: document.querySelector('#u2Paces [data-u2speed="0"]').getAttribute('aria-pressed') === 'true',
      asked: s.w.asked,
      choose: !document.getElementById('choose').hidden,
      start: !document.getElementById('genScreen').hidden,
      bar: !document.getElementById('u2Dock').hidden, // the played pawn's dock (page/ui2)
    };
  });
  if (
    quick.scenario !== 'populous' ||
    quick.asked !== 120 * 85 ||
    !quick.played ||
    quick.auto ||
    !quick.paused ||
    quick.choose ||
    quick.start ||
    !quick.bar
  )
    fail(`quick start: ${JSON.stringify(quick)}`);
  await browser.close();
  if (errors.length) {
    console.log(`browser-start: ${errors.length} failure(s)`);
    process.exit(1);
  }
  console.log(
    'browser-start: the five scenarios shown with their largest village inside the picture, each raised, ' +
      'the open game kept aside and brought back',
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
