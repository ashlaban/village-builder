// @suite extended
// The crash report (page/crash; Kim, 31 Dec 2026), on a phone: a page killed in front of the player is told of at the next opening, with
// the tap before it, the game and the speed; one thrown away behind another app, left by its player, or open in a second tab is not; an
// error in a frame is told of once, the game goes on, and its report names it.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '../node_modules/pixi.js/dist/pixi.min.js'));
const pixiFails = pixi + ';PIXI.__fail = () => { throw new Error("inside pixi"); };';
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__run = (code) => eval(code);\n' + HOOK));
assert(html.includes('window.__run'), 'page hook exists');
const CORS = { 'access-control-allow-origin': '*' }; // as jsDelivr answers
const SHOTS = process.env.VB_SHOTS;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 664 },
      deviceScaleFactor: SHOTS ? 2 : 1,
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce',
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    await routeAssets(context);
    await context.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await context.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', headers: CORS, body: pixiFails })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    const errors = [];
    const open = async (hash = '') => {
      const page = await context.newPage();
      page.setDefaultTimeout(60000);
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto('https://village.test/' + hash);
      await page.waitForFunction(() => window.__run && window.__run('!building && (!!st || !$("landing").hidden)'));
      return page;
    };
    const run = (page, code) => page.evaluate((c) => window.__run(c), code);
    const card = (page) => page.locator('#crashCard');
    const copied = async (page) => {
      await page.click('#crashCopy');
      await page.waitForFunction(() => document.getElementById('crashCopy').textContent === 'Copied');
      return page.evaluate(() => navigator.clipboard.readText());
    };
    const shot = async (page, name) => SHOTS && page.screenshot({ path: path.join(SHOTS, name) });
    // the browser kills the page: nothing of the page runs any more
    const kill = async (page) => {
      const cdp = await context.newCDPSession(page),
        dead = new Promise((r) => page.once('crash', r));
      cdp.send('Page.crash').catch(() => {});
      await dead;
      await page.close();
    };

    // killed in front of the player, right after a tap
    let page = await open('#t7');
    assert(await card(page).isHidden(), 'a first opening tells of nothing');
    await page.locator('button', { hasText: 'Play as' }).first().click();
    await dismissLife(page);
    await run(page, 'setSpeed(10)');
    await page.waitForTimeout(1200);
    await page.evaluate(() => {
      const b = document.createElement('button');
      b.id = 'fatal';
      b.textContent = 'Fatal tap';
      b.style.cssText = 'position:fixed;top:300px;left:100px;z-index:9999;width:120px;height:60px';
      document.body.append(b);
    });
    await page.tap('#fatal');
    await kill(page);
    page = await open();
    await card(page).waitFor();
    const words = await page.locator('#crashWords').innerText();
    assert(/Year 1, .*, 10x: it stopped within a second of a tap on “Fatal tap”/.test(words), words);
    await shot(page, '1-after-a-kill.png');
    const report = await copied(page);
    for (const re of [/Fatal tap/, /founders, seed 7/, /Speed: 10x/, /Longest time between two frames/])
      assert(re.test(report), `the report lacks ${re}: ${report}`);
    await page.click('#crashClose');
    assert(await card(page).isHidden(), 'Close puts it away');

    // a second tab: the first lives on; both left by the player: nothing is told
    const two = await open();
    await two.waitForTimeout(4500); // the second look, for a lock not yet free
    assert(await card(two).isHidden(), 'a page still open in another tab is no crash');
    await two.goto('about:blank');
    await two.close();
    await page.goto('about:blank');
    await page.close();
    page = await open();
    await page.waitForTimeout(500);
    assert(await card(page).isHidden(), 'a page its player left is no crash');

    // thrown away behind another app: listed, not told
    await page.waitForFunction(() => window.__run('!!st && !building'));
    await run(page, 'memCounted() && beatRun()'); // counted over some frames, else
    const screenMB = await run(page, 'memMB(memScreen())');
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await kill(page);
    page = await open('#t7');
    await page.waitForFunction(() => window.__run('pastEnds().length') === 2);
    assert(await card(page).isHidden(), 'a page thrown away behind another app is not told of');
    assert.deepStrictEqual(await run(page, 'pastEnds().map((e) => e.how)'), ['in front', 'in the background']);
    const left = await run(page, 'pastEnds()[1]');
    assert(
      left.code === (await run(page, 'run.code')) && left.app === false && left.found >= left.t,
      'which page it was',
    );
    assert(screenMB > 0 && left.away <= left.memory - screenMB + 1, `held once left: ${JSON.stringify(left)}`);
    assert(/threw away, the latest last/.test(await run(page, 'perfReport()')), 'the performance report lists them');

    // an error in every frame: told once, and the frames go on
    await run(
      page,
      '{ const was = updateGrid; let n = 0; updateGrid = () => { if (n++ < 9) throw new Error("no such grid"); was(); }; }',
    );
    await card(page).waitFor();
    await page.waitForFunction(() => window.__run('run.errors[0].n') === 9);
    await shot(page, '2-an-error.png');
    const told = await copied(page);
    assert(/9 times: no such grid/.test(told) && /updateGrid/.test(told), told);
    await page.click('#crashClose');
    const f = await run(page, 'frameNo');
    await page.waitForFunction((n) => window.__run('frameNo') > n + 5, f);
    assert(await card(page).isHidden(), 'the same error is not told of again');
    assert(/no such grid/.test(await run(page, 'lastCrash()')), 'the last report is kept to copy later');
    assert.deepStrictEqual(errors, [], 'no page errors');

    // an error in PixiJS, which comes from another site, is told whole; one in a stranger's script, of which the browser says nothing,
    // shows no card and stands in the report
    await context.route('https://cdn.jsdelivr.net/stranger.js', (r) =>
      r.fulfill({ contentType: 'application/javascript', body: 'setTimeout(() => { throw new Error("secret"); });' }),
    );
    await page.evaluate(() => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/stranger.js';
      document.body.append(s);
    });
    await page.waitForFunction(() => window.__run('run.errors.length') === 2);
    assert(await card(page).isHidden(), "a stranger's error shows no card");
    assert(/not the game's/.test(await run(page, 'crashReport(run, true)')), "a stranger's error stands in the report");
    await page.evaluate(() => setTimeout(window.PIXI.__fail));
    await card(page).waitFor();
    assert(/inside pixi/.test(await page.locator('#crashWords').innerText()), 'an error in PixiJS is told whole');
    console.log(
      'browser-crash: ok (a kill told of, a second tab, a page left, one behind another app, an error told once)',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
