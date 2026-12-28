// @suite extended
// A church given from the build menu (Kim, 27 and 28 Dec 2026; page/ui2tray, page/ui2work): under Main building, a church at its big size marks the hexes that
// would take one, a tap on one says what it would be there, and Build puts it into the plan; the chapel that stands, and the mill, the same way.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__work = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__work'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
      errors = [];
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
    const at = (js) => page.evaluate((s) => window.__work(s), js),
      tap = (sel) => page.locator(sel).first().click(),
      part = (k) => tap(`.u2-tpart[data-k="${k}"]`),
      pick = (k) => tap(`.u2-ttile[data-k="${k}"]`),
      size = (k) => tap(`[data-hud="traysize"][data-k="${k}"]`),
      build = () => tap('[data-hud="traybuild"]'),
      given = (tile) =>
        at(`planNow().tasks.filter((t) => t.kind === 'publicwork' && t.site === ${tile}).map((t) => t.what).join()`),
      // the marked hex nearest the farm, tapped as the map's tap does
      choose = () =>
        at(`{ const { f } = playedHouse(), d = (a) => Math.hypot(w.hx[a] - w.hx[f.house], w.hy[a] - w.hy[f.house]),
          t = [...placeTiles(f)].sort((a, b) => d(a) - d(b))[0] ?? -1; trayTap(t); t; }`);
    // the map near the farm, in the build mode; the island's few people are enough for a church
    await at(`setSpeed(0); for (const k of VB['sim/works'].CHURCHES) VB['sim/works'].WORKS.flock[k] = 0; buildMode(); stopIntro(); cam.z = zt = 60 / w.HW;
      centreOn(playedHouse().f.house); redraw('all');`);
    await dismissLife(page);
    await part('main');
    await pick('churches');
    assert.strictEqual(await at('ui.place'), 'chapel', 'a new church opens at its smallest size');
    // how well each marked hex suits it: the walk to it, on every one of them, and on the card of one that is tapped
    assert.ok(
      await at(
        `[...placeTiles(playedHouse().f)].every((i) => suitOn.at.get(i) >= 0) && suitMarks().length === placeTiles(playedHouse().f).size`,
      ),
      'every hex has its suitability',
    );
    const small = await choose();
    assert.ok(await at(`traySite(trayNow()).facts.some((x) => x.k === 'swalk')`), 'the walk to it on the card');
    await size('church');
    assert.strictEqual(await at('ui.site'), small, 'another size keeps the hex');
    await at(`trayTap(${small}); redraw('tray');`);
    assert.strictEqual(await at('ui.place'), 'church', 'its place is being chosen');
    await page.locator('.u2-tgo[disabled]').waitFor(); // no Build before a hex is chosen; drawn on the next frame
    const tile = await choose();
    assert.ok(tile >= 0, 'a tile is marked');
    await build();
    assert.strictEqual(await given(tile), 'church', 'it is in the plan');
    // the village's chapel, set down by hand: the larger sizes are built up on its hex, and its walls in stone are under Outbuildings
    const chapel = await at(`{ const { f, hh } = playedHouse(), R = VB['sim/facilityrecords'], W = VB['sim/works'],
        t = [...Array(w.N).keys()].find((j) => j !== ${tile} && W.placeWhy(st, f, 'chapel', j) === null), c = R.make(st, 'chapel', t, { type: 'household', id: hh.id });
      Object.assign(c, { giver: hh.holder, from: f.id, stage: 5, built: st.t }); redraw('all'); t; }`);
    assert.deepStrictEqual(
      await at(`{ const V = trayVillage(playedHouse().f), k = (x) => x.k;
        [V.main[0].sizes.map((x) => [x.s, x.at ?? x.on]), V.out.map(k).filter((x) => /church/.test(x))]; }`),
      [
        [
          ['has', chapel],
          ['can', chapel],
          ['plan', chapel], // the big one asked for above
        ],
        ['stonechurch'],
      ],
      'with a chapel, a larger church is built up on its hex',
    );
    await pick('churches');
    assert.strictEqual(await at('ui.site'), chapel, 'its hex is known');
    assert.match(await page.locator('.u2-tgo').innerText(), /Build up/);
    await part('out');
    await pick('stonechurch');
    await build();
    assert.strictEqual(await given(chapel), 'stonechurch', 'its walls in stone are in the plan');
    await at(
      `{ const c = VB['sim/facilityrecords'].at(st, ${chapel}); c.walls = 'stone'; c.enlarged = undefined; redraw('all'); }`,
    );
    // a mill for the village: the one its land has a place for (Kim, 27 Dec 2026; sim/millgift)
    const mill = await at(`{ const { f } = playedHouse(), v = st.villages[f.village], M = VB['sim/mill'];
      M.siteFor(st, v) === null ? 'windmill' : 'mill'; }`);
    await part('small');
    await pick(mill);
    // it may be the goal, for the village to build (page/ui2goal): the way on the card, and who gives it still chosen beside the flag
    const flag = '.u2-tcard .u2-goalflag';
    await page.locator(flag).click();
    await page.locator('.u2-tcard .u2-goalway').waitFor();
    assert.match(await page.locator('.u2-tcard .u2-goalway').textContent(), /Farms in the village.*The village’s yes/);
    await page.locator(flag).click();
    await page.locator('.u2-tcard .u2-goalway').waitFor({ state: 'detached' });
    const site = await choose();
    assert.ok(site >= 0, `a tile is marked for the ${mill}`);
    await build();
    assert.strictEqual(await given(site), `${mill}/given`, 'the mill is in the plan');
    // a bridge, where a river runs near
    const river = await at(`{ const { f, hh } = playedHouse(), v = st.villages[f.village], { hexSteps } = VB['sim/hex'];
      const t = [...Array(w.N).keys()].find((j) => w.river[j] && hexSteps(w, j, v.center) <= 6 && VB['sim/works'].worksAt(st, hh, j)[0] === 'bridge') ?? -1;
      if (t >= 0) { centreOn(t); redraw('all'); trayOpen('bridge'); trayTap(t); } t; }`);
    if (river >= 0) {
      await build();
      assert.strictEqual(await given(river), 'bridge', 'the bridge is in the plan');
    }
    // the village's green, on a hex that takes it, and then its well: its alderman's, ordered from the tray
    await at(`{ const { f, id } = playedHouse(), v = st.villages[f.village]; v.alderman = id; v.green = false; v.well = null;
      centreOn(f.house); ui.tray = 'main'; trayPick(null); redraw('all'); }`);
    await pick('green');
    assert.ok((await choose()) >= 0, 'a hex is marked for the green');
    await build();
    const works = () =>
      at(`VB['sim/projects'].projectsOf(st, 'village', playedHouse().f.village).map((p) => p.what).join()`);
    assert.match(await works(), /green/, 'the green is laid out');
    assert.strictEqual(await at(`trayGreen(st.villages[playedHouse().f.village]).s`), 'build');
    // a hex tapped with nothing chosen: the tray holds what can be built there, and a building chosen from it has its hex
    const here = (i) =>
      at(
        `{ trayPick(null); ui.thex = -1; trayHex(${i}); traySections().flatMap((s) => s.items.map((x) => x.k)).join(); }`,
      );
    assert.match(await here('playedHouse().f.house'), /barn.*smithy/, 'the farm: its own buildings');
    assert.strictEqual(await here(chapel), 'churches', 'the chapel: its sizes, its walls being stone already');
    assert.strictEqual(await here('[...Array(w.N).keys()].find((j) => w.water[j])'), '', 'the sea: nothing');
    const land = await at(`[...torpPlaces(playedHouse().hh).places.keys()][0]`);
    assert.match(await here(land), /farm/, 'open land: a farmstead');
    await at(`trayPick('farm')`);
    assert.strictEqual(
      await at('JSON.stringify([ui.tpick, ui.site])'),
      JSON.stringify(['torp', land]),
      'a cottage, on it',
    );
    await at(`trayPick(null); trayHex(-1);`);
    // the alderman has the village raise a larger church where the chapel stands, by a choice on the card (Kim, 28 Dec 2026)
    await at(`VB['sim/parish'].PARISH.years = 99; ui.tray = 'main'; redraw('all');`);
    await pick('churches');
    await size('church/small');
    await tap('[data-hud="trayby"][data-k="village"]');
    assert.strictEqual(
      await at('JSON.stringify([ui.tpick, ui.site, trayNow().s])'),
      JSON.stringify(['church/small', chapel, 'can']),
    );
    await build();
    assert.strictEqual(
      await at(`{ const F = VB['sim/facilityrecords'].at(st, ${chapel}); F.kind + F.owner.type; }`),
      'church/smallvillage',
      'the village raises it',
    );
    assert.strictEqual(await at(`trayPick('churches'); trayNow().s`), 'build');
    await at(`trayPick(null); ui.tray = 'main'; redraw('all');`);
    // a mill standing in stone is drawn, of either kind, and its panel names its giver
    for (const kind of ['mill', 'windmill']) {
      await at(`{ const { hh, f } = playedHouse(), v = st.villages[f.village], R = VB['sim/facilityrecords'], M = VB['sim/mill'];
        const fac = R.at(st, ${site}) || R.make(st, '${kind}/given', ${site}, { type: 'household', id: hh.id });
        Object.assign(fac, { giver: hh.holder, from: f.id, built: st.t });
        M.receive(st, v, fac, '${kind}'); M.wallUp(st, fac); st.visualDirty = true; ui.place = null; ui.bmode = false; ui.at = ${site}; redraw('all'); }`);
      await page.waitForTimeout(500);
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-${kind}.png` });
      assert.ok(
        await at(
          `L.objects.children.some((x) => [stoneArt('${kind}', 0), art.snowOf.get(stoneArt('${kind}', 0))].includes(x.texture))`,
        ),
        `a stone ${kind} is drawn`,
      );
    }
    assert.ok(await page.locator('[data-k="giver"], :text("Given by")').count(), 'its panel names its giver');
    assert.deepStrictEqual(errors, []);
    console.log('browser-work ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
