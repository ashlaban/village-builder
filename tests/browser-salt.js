// @suite extended
// Salt fetched from a far spring, by touch on a phone's screen (page/ui2salt; Kim, 30 Dec 2026): the Stores list shows the faces of those who
// may go, a tap puts the trip in the plan with that one named; taken out again, the spring's own tile offers the same.
// VB_SHOT=PATH leaves PATH-stores.png, PATH-planned.png and PATH-spring.png.
const { builtPage, routeAssets, setPace } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '..', 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
const html = browserHTML(builtPage().replace(HOOK, `${HOOK} window.__salt = (s) => eval(s);`));
assert(html.includes('window.__salt'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const shots = process.env.VB_SHOT,
      page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: shots ? 2 : 1,
      }),
      errors = [],
      at = (s) => page.evaluate((x) => window.__salt(x), s),
      shot = (n) => shots && page.screenshot({ path: `${shots}-${n}.png` });
    page.setDefaultTimeout(60000);
    page.on('pageerror', (e) => errors.push(e.stack));
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    await page.goto('https://village.test/');
    await page.waitForFunction(() => !document.getElementById('landing').hidden);
    await page.evaluate(() => {
      const set = (id, v) => {
        const e = document.getElementById(id);
        e.value = v;
        e.dispatchEvent(new Event('change', { bubbles: true }));
      };
      document.getElementById('landNew').click();
      document.querySelector('[data-sc="founders"]').click();
      set('genSize', 't');
      set('genIsles', '');
      set('genSeed', '11');
      document.getElementById('genForm').dispatchEvent(new Event('submit', { cancelable: true }));
    });
    await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'));
    await page.evaluate(() => document.getElementById('choosePlay').click());
    await setPace(page, 0);
    await page.waitForFunction(() => !document.getElementById('u2').hidden);
    // a mild day, the head's own look at the ways made
    await at(
      '{ stopIntro(); while (Sim.cal(st.t).season === 3) Sim.advance(st, 24); Sim.advance(st, 24); redraw("all"); }',
    );
    const V = await at('Sim.saltView(st, playedHouse().hh.id)');
    assert(V && V.why === null && V.goers.length > 1, JSON.stringify(V));
    const planned = () => at('VB["sim/journeyplan"].journeyOf(st, playedHouse().hh.id, "salttrip")?.who ?? null');
    // Social, then Household
    await page.tap('#u2Mode');
    await page.tap('#u2Modes [data-mode="social"]');
    await page.tap('#u2Modes [data-sub="household"]');
    await page.waitForSelector('.u2-saltway');
    await at('{ cam.z = zt = 0.75; cam.y += 330; redraw("all"); }'); // near enough to read and tap
    await page.waitForTimeout(600);
    await page.waitForTimeout(700);
    await shot('stores');
    const chips = page.locator('.u2-saltway [data-hud="tosalt"]');
    assert.strictEqual(await chips.count(), V.goers.length, 'a face for each who may go');
    await chips.nth(1).tap();
    await page.waitForFunction(() => /In the plan/.test(document.querySelector('.u2-saltway')?.textContent ?? ''));
    assert.deepStrictEqual(await planned(), [V.goers[1]], 'the one tapped is named');
    await shot('planned');
    // taken out of the plan, the spring's own tile offers it
    await at(
      '{ const t = VB["sim/steps"].taskPlan(st, played()).tasks; Sim.plan(st, played(), "remove", { i: t.findIndex((x) => x.kind === "salttrip") }); u2Open(null); ui.panel = null; }',
    );
    assert.strictEqual(await planned(), null);
    await at(`{ cam.z = zt = 0.9; jumpToAlert({ tile: ${V.site} }); redraw("all"); }`);
    await page.waitForTimeout(700);
    await page.tap('[data-hud="ringgrp"][data-slot="land"]'); // its acts on the land unfold
    await page.waitForSelector(`[data-hud="tosalt"][data-pawn="${V.goers[0]}"]`);
    await page.waitForTimeout(700);
    await shot('spring');
    assert.deepStrictEqual(errors, []);
    console.log('browser-salt ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
