// @suite extended
// The notice of a new version (page/update; Kim, 1 Jan 2027), on a phone and on a computer, from a server that lets the browser keep the
// page for ten minutes, as the site does: nothing is said of the build that is open; of a newer one a notice, which a tap answers by
// saving the game and going on in it, in the new build, at the same moment and place, paused. Closed, it is quiet. With no save, or with
// no new page, nothing is left. From the main menu the game open behind it is kept too. No page error.
const { builtPage, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  http = require('http'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '../node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const SHOTS = process.env.VB_SHOTS;
// Playwright's routes switch the browser's cache off, so everything comes from the server here.
const html = browserHTML(builtPage().replace(HOOK, 'window.__run = (code) => eval(code);\n' + HOOK))
  .replace(/https:\/\/cdn\.jsdelivr\.net[^"']*/g, 'pixi.js')
  .replace(/<link[^>]*fonts\.[^>]*>/g, '');
assert(html.includes('window.__run') && html.includes('"pixi.js"'), 'the page hook and the local Pixi');
const id = /const BUILD = '([^']+)'/.exec(html)[1],
  NEW = '0'.repeat(id.length);

(async () => {
  const site = { build: id, reads: [VBformat()], down: false };
  const server = http.createServer((q, r) => {
    const p = new URL(q.url, 'http://x').pathname;
    if (p === '/game/version.json') return r.end(JSON.stringify({ build: site.build, reads: site.reads }));
    if (p === '/game/pixi.js') return r.end(pixi);
    if (p !== '/game/') {
      const f = path.join(__dirname, '..', p.replace('/game/', ''));
      return p.startsWith('/game/assets/') && fs.existsSync(f) ? r.end(fs.readFileSync(f)) : r.writeHead(404).end();
    }
    if (site.down) return r.writeHead(503).end();
    r.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'max-age=600' });
    r.end(html.split(id).join(site.build));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/game/`;
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  const errors = [];
  const run = async (phone) => {
    Object.assign(site, { build: id, reads: [VBformat()], down: false });
    const context = await browser.newContext({
      viewport: phone ? { width: 390, height: 664 } : { width: 1200, height: 800 },
      deviceScaleFactor: SHOTS ? 2 : 1,
      isMobile: phone,
      hasTouch: phone,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    page.on('pageerror', (e) => errors.push(e.message));
    const ev = (code) => page.evaluate((c) => window.__run(c), code),
      until = (code) => page.waitForFunction((c) => window.__run && window.__run(c), code),
      note = page.locator('#updateNote'),
      shot = async (name) =>
        SHOTS && page.screenshot({ path: path.join(SHOTS, `${name}-${phone ? 'phone' : 'wide'}.png`) }),
      at = () =>
        ev(
          '({ build: BUILD, t: st.t, seed: st.w.seed, speed, x: Math.round(cam.x), y: Math.round(cam.y), z: +cam.z.toFixed(3) })',
        );
    await page.goto(url + '#t7'); // a hash raises a game of its own, which the update must not do again
    await until('!building && !!st && !demo');
    await dismissLife(page);
    await page.locator('button', { hasText: 'Play as' }).first().click();
    await page.waitForSelector('#choose', { state: 'hidden' });
    await dismissLife(page);
    await ev('lookForUpdate()');
    assert(await note.isHidden(), 'nothing is said of the build that is open');

    site.build = NEW;
    await ev('lookForUpdate()');
    await note.waitFor();
    assert.strictEqual(await page.locator('#updateTitle').innerText(), 'New version, tap to update');
    await page.waitForTimeout(SHOTS ? 2500 : 0);
    await shot('1-notice');
    await ev('u2.planbtn.getAttribute("aria-pressed") === "true" || u2.planbtn.click(), 0');
    await page.waitForTimeout(500);
    const clear = await ev(
      '["u2Dock", "u2Bottom"].every((k) => { const b = $(k).getBoundingClientRect(); return !b.height || $("updateNote").getBoundingClientRect().bottom <= b.top; })',
    );
    assert(clear, 'the notice covers neither the plan nor the buttons at the foot');
    await shot('3-plan');
    await page.click('#updateClose');
    await ev('lookForUpdate()');
    assert(await note.isHidden(), 'closed, it is quiet');

    // neither a page that does not come nor a save that fails leaves the game
    await ev('updateQuiet = 0, lookForUpdate()');
    await note.waitFor();
    site.down = true;
    await ev('setSpeed(1)');
    await page.click('#updateGo');
    await until('!updating');
    assert(/could not be fetched/.test(await page.locator('#updateWords').innerText()), 'a page that does not come');
    assert.strictEqual(await ev('speed'), 1, 'the game goes on');
    site.down = false;
    await ev('saveDb = Promise.reject(new Error("full")), saveDb.catch(() => {}), 0');
    await page.click('#updateGo');
    await until('!updating');
    assert(/could not be saved/.test(await page.locator('#updateWords').innerText()), 'a save that fails');
    assert.strictEqual(await ev('speed'), 1, 'the game goes on at its pace');
    await ev('saveDb = null');

    // the tap: saved, and on in the new build
    await ev('setSpeed(0), settleStep(), intro = null, vel.x = vel.y = 0, cam.x += 300, cam.z = zt = 0.9, 0');
    await page.waitForTimeout(300);
    const was = await at();
    await page.click('#updateGo');
    await until(`BUILD === '${NEW}' && !building && !!st && !demo`);
    assert.deepStrictEqual(await at(), { ...was, build: NEW }, 'in the new build at the same moment and place, paused');
    assert(await page.locator('#landing').isHidden(), 'in the game, not on the menu');

    // from the main menu, to a build that cannot read the game: said before the tap
    site.build = id;
    site.reads = [];
    await ev('showLanding(), lookForUpdate()');
    await note.waitFor();
    assert(/cannot go on/.test(await page.locator('#updateWords').innerText()), 'a game the new build cannot read');
    await shot('2-menu');
    await page.click('#updateGo');
    await until(`BUILD === '${id}' && !building && !!st && !demo`);
    assert.strictEqual((await at()).t, was.t, 'the game behind the menu is kept');
    await context.close();
  };
  try {
    await run(true);
    await run(false);
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log(
      'browser-update: ok (the notice, quiet once closed, no page, no save, on in the new build, from the menu)',
    );
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
function VBformat() {
  return +/const FORMAT = (\d+)/.exec(fs.readFileSync(path.join(__dirname, '../src/sim/saves.ts'), 'utf8'))[1];
}
