// @suite extended
// The smith's workshops on the page (page/ui2smith, VB-2242): the four workshops stand in the build menu's tray (page/ui2tray),
// dimmed while something is lacking, which their card says, and begun from there; one begun or built is marked so. And the forge's panel
// (page/ui2forge, VB-2414), with its order put in the plan.
const { builtPage, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '..', 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(
  builtPage().replace(
    HOOK,
    'window.__smithTest = { get st() { return st; }, get Sim() { return Sim; }, pause: () => setSpeed(0), stale: () => alertsStale(), ' +
      'settled: () => !intro && performance.now() - (ui.tapAt || 0) > 450, farm: () => playedHouse().f, hh: () => playedHouse().hh, open: () => { ui.at = -1; buildMode(); redraw("all"); }, ' +
      'forge: (house) => { u2Open(null); jumpToAlert({ tile: house }); UI_CLICKS.forge(); redraw("all"); }, VB };\n' +
      HOOK,
  ),
);
assert(html.includes('window.__smithTest'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true }),
      errors = [];
    page.setDefaultTimeout(60000);
    page.on('pageerror', (e) => errors.push(e.stack));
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
    await page.waitForFunction(() => !document.getElementById('u2').hidden && window.__smithTest.st?.player);
    // the stores emptied of a workshop's makings but one load of stone: both acts stand, dimmed, and a tap says what is lacking
    const farm = await page.evaluate(() => {
      const T = window.__smithTest,
        { VB, st } = T,
        hh = T.hh(),
        Stores = VB['sim/stores'];
      T.pause();
      T.farm().camp = false;
      for (const good of ['stone/granite', 'clay', 'metal/iron'])
        Stores.take(st, hh, good, Stores.heldOf(hh, good), 'use');
      Stores.put(st, hh, 'stone/granite', 1, 'plot');
      hh.tools = undefined; // sound
      T.open(T.farm().house);
      return T.farm().house;
    });
    await page.waitForTimeout(600);
    await page.evaluate(() => document.querySelector('.u2-tpart[data-k="out"]').click());
    // a workshop's tile in the tray, and its card opened, with the words it then says
    const at = (what) => `.u2-ttile[data-k="${what}"]`,
      stands = (what) => page.evaluate((q) => document.querySelector(q).className.split(' ').pop(), at(what)),
      press = async (q) => {
        await page.evaluate((x) => document.querySelector(x).click(), q);
        await page.waitForTimeout(400);
      },
      pick = async (what) => {
        await press(at(what));
        return page.evaluate(() => document.querySelector('.u2-tcard')?.textContent || '');
      };
    const underWay = (what) =>
      page.evaluate((x) => {
        const T = window.__smithTest;
        return T.VB['sim/projects'].underWay(T.st, T.hh().id, x);
      }, what);
    const LACKS = {
      smithy: /smithy needs 3 more loads of stone and 1 more bloom of iron/,
      'furnace/bloomery': /bloomery needs 3 more loads of stone and 2 more loads of clay/,
      'furnace/copper': /copper furnace needs 2 more loads of stone and 2 more loads of clay/,
      pottery: /pottery needs 1 more load of stone and 2 more loads of clay/,
    };
    for (const [what, words] of Object.entries(LACKS)) {
      assert.strictEqual(await stands(what), 'no', `${what}: dimmed while something is lacking`);
      assert.match(await pick(what), words, `${what}: its card says what is lacking and how much`);
      assert.strictEqual(await page.locator('[data-hud="traybuild"]').count(), 0, `${what}: no Build`);
      await press(at(what)); // its card shut
    }
    if (process.env.VB_SHOT) await page.screenshot({ path: `${process.env.VB_SHOT}-lacks.png` });
    // the goal (page/ui2goal): the flag on the card sets it and shows the way there; its entry in the alert column opens with the act to do
    // next and the same way, whose act goes into the plan at a tap, and the same flag there drops it
    const goal = () => page.evaluate(() => window.__smithTest.hh().goal ?? null),
      entry = '#u2 [data-k="alert-goal"]';
    await pick('smithy');
    assert.strictEqual(await page.locator('.u2-tcard .u2-goalway').count(), 0, 'no way before it is the goal');
    await press('.u2-tcard .u2-goalflag');
    assert.strictEqual(await goal(), 'smithy');
    await page.waitForSelector('.u2-tcard .u2-goalway li.short');
    if (process.env.VB_SHOT) await page.screenshot({ path: `${process.env.VB_SHOT}-goalcard.png` });
    await press(at('smithy')); // its card shut
    assert.match(await page.locator(entry).first().getAttribute('aria-label'), /Goal: smithy/);
    await press(`${entry}`);
    await page.waitForSelector('.u2-goal .u2-goalway li.short');
    const way = '.u2-goal .u2-goalway button[data-of="stone"]';
    assert.ok(await page.locator(way).count(), 'the stone can be ordered at once');
    if (process.env.VB_SHOT) await page.screenshot({ path: `${process.env.VB_SHOT}-goal.png` });
    await press(way);
    await page.waitForFunction((x) => !document.querySelector(x), way, { timeout: 10000 }).catch(() => {});
    assert.strictEqual(await page.locator(way).count(), 0, 'in the plan, no longer a button');
    // a neighbour's iron on the way too, on a line of its own with its price: bought there, it is on order and no button more
    await page.evaluate(() => {
      const T = window.__smithTest,
        { VB, st } = T,
        near = VB['sim/farmways'].neighbours(st, T.farm(), 27);
      for (const [o] of near) if (o.holder !== null) VB['sim/stores'].put(st, o, 'metal/iron', 14, 'plot');
      VB['sim/board'].countAll(st);
      T.stale();
    });
    const buy = '.u2-goal .u2-goalway li.deal button[data-hud="buygood"]';
    await page.waitForSelector(buy);
    assert.match(await page.locator('.u2-goal li.deal .u2-anum').first().textContent(), /[1-9]/, 'its price');
    await press(buy);
    await page.waitForFunction((x) => !document.querySelector(x), buy);
    assert.match(await page.locator('.u2-goal .u2-goalway').textContent(), /ordered, and not home yet/);
    await press('.u2-goal .u2-goalflag');
    assert.strictEqual(await goal(), null, 'dropped');
    assert.strictEqual(await page.locator(entry).count(), 0, 'and its entry gone');
    // a building of the yard as the goal: the house's walls of stone wait for its foundation, whose card its entry opens
    await page.evaluate(() => {
      const T = window.__smithTest;
      [T.farm().rung, T.farm().grade] = ['cottage', 'ground']; // lint-allow: owner a house set on the ground for the test
      T.open();
    });
    assert.match(await pick('walls'), /stand on stone/);
    await press('.u2-tcard .u2-goalflag');
    assert.strictEqual(await goal(), 'home/walls');
    assert.strictEqual(await page.locator('.u2-tcard .u2-goalway li.short').count(), 1);
    await press(entry);
    await press('.u2-goalnext [data-hud="goalbuild"]');
    assert.match(await page.locator('.u2-tcard header').textContent(), /Stone foundation/);
    assert.ok(await page.locator('[data-hud="traybuild"]').count(), 'which can be built');
    await press(at('walls'));
    await press('.u2-tcard .u2-goalflag');
    assert.strictEqual(await goal(), null);
    await press(at('walls')); // its card shut
    // the makings at home: its card has Build, which begins it, and its tile is marked as being built
    await page.evaluate((house) => {
      const T = window.__smithTest,
        put = (good, n) => T.VB['sim/stores'].put(T.st, T.hh(), good, n, 'plot');
      put('stone/granite', 13);
      put('clay', 8);
      put('metal/iron', 4);
      T.open(house);
    }, farm);
    await page.waitForTimeout(600);
    for (const what of Object.keys(LACKS)) {
      assert.strictEqual(await stands(what), 'can', `${what}: not dimmed with its makings at home`);
      await pick(what);
      if (process.env.VB_SHOT && what === 'smithy') await page.screenshot({ path: `${process.env.VB_SHOT}-open.png` });
      await press('[data-hud="traybuild"]');
      assert(await underWay(what), `${what}: begun from its card`);
      assert.strictEqual(await stands(what), 'build', `${what}: marked as being built`);
    }
    // built, none is left to begin
    const left = await page.evaluate(() => {
      const T = window.__smithTest,
        R = T.VB['sim/facilityrecords'];
      for (const what of ['smithy', 'furnace/bloomery', 'furnace/copper', 'pottery', 'tilekiln'])
        R.seedOn(T.st, T.farm(), what);
      return T.Sim.workshopsView(T.st, T.hh().id).length;
    });
    assert.strictEqual(left, 0, 'with all built, none to begin');
    // the forge (page/ui2forge): from the house's ring, what and how many, put in the plan for the smith picked
    await page.evaluate((house) => {
      const T = window.__smithTest,
        R = T.VB['sim/facilityrecords'];
      R.raze(T.st, T.farm(), 'smithy'); // the one under way
      R.seedOn(T.st, T.farm(), 'smithy');
      T.VB['sim/stores'].put(T.st, T.hh(), 'charcoal', 6, 'plot');
      T.forge(house);
    }, farm);
    await page.waitForSelector('.u2-forge', { timeout: 15000 });
    await page.waitForFunction(() => window.__smithTest.settled()); // a tap on a panel just opened, or while the camera flies there, presses nothing
    await page.waitForTimeout(400);
    await press('.u2-forge [data-what="sickle"]');
    await page.waitForSelector('.u2-forge [data-what="sickle"][aria-expanded="true"]', { timeout: 5000 });
    await page.locator('.u2-forge .u2-pull').press('ArrowUp'); // the number, one up from three
    if (process.env.VB_SHOT) await page.screenshot({ path: `${process.env.VB_SHOT}-forge.png` });
    await press('.u2-forge [data-hud="forgeplan"]');
    const order = await page.evaluate(() => {
      const T = window.__smithTest,
        t = T.Sim.planView(T.st, T.st.player.pawn).tasks.find((x) => x.kind === 'forging');
      return t && [t.what, t.n, t.got];
    });
    assert.deepStrictEqual(order, ['sickle', 4, 0], 'four sickles in the plan');
    assert.match(await page.locator('.u2-forge').textContent(), /0\/4/, 'and the panel says so');
    // the same panel melting down what is spare (page/ui2melt), its tab at the panel's foot
    await page.evaluate(() => {
      const T = window.__smithTest;
      T.VB['sim/stores'].put(T.st, T.hh(), 'tool/axe', 30, { kind: 'plot', grade: 1 });
    });
    await press('.u2-anch.place [data-hud="forgemode"][data-k="melt"]');
    await press('.u2-forge [data-what="axe"]');
    await page.waitForSelector('.u2-forge [data-hud="meltplan"]', { timeout: 5000 });
    await page.locator('.u2-forge .u2-pull').press('ArrowUp');
    if (process.env.VB_SHOT) await page.screenshot({ path: `${process.env.VB_SHOT}-melt.png` });
    await press('.u2-forge [data-hud="meltplan"]');
    const melt = await page.evaluate(() => {
      const T = window.__smithTest,
        t = T.Sim.planView(T.st, T.st.player.pawn).tasks.find((x) => x.kind === 'melting');
      return t && [t.what, t.n, t.got];
    });
    assert.deepStrictEqual(melt, ['axe', 11, 0], 'eleven axes to melt down in the plan');
    assert.deepStrictEqual(errors, [], 'no page error');
    console.log('browser-smith ok: the four workshops begun from the build menu, dimmed with what is lacking');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
