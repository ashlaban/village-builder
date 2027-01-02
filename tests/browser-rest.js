// @suite extended
// A phone's page left for another app (page/chunks restPictures): the pictures out of sight and the land kept to paint on from are let go,
// what is in sight stays shown, and the map paints again after the return. An area's canvas is emptied once the graphics card has it
// (emptyShown), and the area painted again when the card's copy goes too. No page error.
const { builtPage, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const pixi = fs.readFileSync(path.join(__dirname, '../node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
// every frame drawn, as the page does: when a picture reaches the card is what is tested (not lib/browser's one frame a second)
const html = builtPage().replace(
  HOOK,
  HOOK +
    ' window.__rs = { open: () => !!st && !demo && !building, left: () => pending + (job ? 1 : 0), ' +
    'go: (dx) => { stopIntro(); cam.x += dx; cam.z = zt = 1.5; vel.x = vel.y = 0; }, ' +
    'all: () => [...chunks].map(([k, c]) => ({ k, l: c.l, shown: c.spr.visible, land: !!c.land, width: c.canvas.width })), ' +
    'canvas: () => app.canvas, away: () => awayReport(), screen: () => ({ canvas: [app.canvas.width, app.canvas.height], view: [app.screen.width, app.screen.height] }), ' +
    'giveUp: () => { redecorate(); for (let n = 0; n < 30; n++) { if (!job) schedule(0.01); if (!job) return false; const k = job.k; ' +
    'while (!job.out.whole && !job.gen.next().done); const on = !!(job.out.whole && job.out.whole.width); dropJob(); if (on) return true; chunks.get(k).stale = false; } }, ' +
    'own: () => new Set([...chunks.values()].flatMap((c) => [c.spr, c.way]).filter(Boolean).map((s) => s.texture.source.resource)), ' +
    'unload: (k) => chunks.get(k).spr.texture.source.unload(), far: () => { for (const c of chunks.values()) if (!c.spr.visible) c.seen = -1e9; }, ' +
    // the pictures that never change (page/setup texKept): the page's own widths, and a sum of what the card holds of each
    'kept: () => { const t = app.renderer.texture, gl = app.renderer.gl; return t.managedTextures.filter((s) => drawnAgain.has(s)).map((s) => { ' +
    'const px = new Uint8Array(4 * s.pixelWidth * s.pixelHeight), fb = gl.createFramebuffer(), was = gl.getParameter(gl.FRAMEBUFFER_BINDING); ' +
    'gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.getGlSource(s).texture, 0); ' +
    'gl.readPixels(0, 0, s.pixelWidth, s.pixelHeight, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.bindFramebuffer(gl.FRAMEBUFFER, was); gl.deleteFramebuffer(fb); ' +
    'let h = 0, full = 0; for (const v of px) { h = (Math.imul(h, 31) + v) | 0; if (v) full++; } return { uid: s.uid, own: s.resource.width, h, full }; }); }, ' +
    'card: (on) => { const x = (window.__rs.ext ??= app.renderer.gl.getExtension("WEBGL_lose_context")); on ? x.restoreContext() : x.loseContext(); } };',
);
assert(html.includes('window.__rs'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 699 }, isMobile: true, hasTouch: true }),
      errors = [];
    page.setDefaultTimeout(60000);
    // every canvas the page makes, held here, as a browser that has not collected its garbage holds it
    await page.addInitScript(() => {
      const make = document.createElement.bind(document);
      window.__made = [];
      document.createElement = (tag, o) => {
        const e = make(tag, o);
        if (tag === 'canvas') window.__made.push(e);
        return e;
      };
    });
    page.on('pageerror', (e) => errors.push(e.message));
    // the browser's own word that an emptied canvas was put on the card: the area is then blank
    page.on('console', (m) => /no canvas/.test(m.text()) && errors.push(m.text()));
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    await page.goto('https://village.test/#pt7');
    await page.waitForFunction(() => window.__rs && window.__rs.open());
    const painted = async () => {
      await page.waitForTimeout(200);
      // all painted, and the frame after each was first drawn has emptied it (page/chunks emptyShown)
      await page.waitForFunction(
        () => window.__rs.left() === 0 && !window.__rs.all().some((c) => c.l < 2 && c.shown && c.width),
        null,
        { polling: 100 },
      );
    };
    for (const dx of [0, 900, 900]) {
      await page.evaluate((d) => window.__rs.go(d), dx);
      await painted();
    }
    // hidden, and what is left read in the same turn, before a frame paints again
    const r = await page.evaluate(() => {
      const was = window.__rs.all();
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      const now = window.__rs.all();
      return { was, now };
    });
    // the screen's own picture is let go meanwhile, and on return drawn whole at once, before a frame, at the size of then
    const size = () => page.evaluate(() => window.__rs.screen());
    assert.deepStrictEqual((await size()).canvas, [1, 1], 'the canvas is let go while the page is hidden');
    await page.setViewportSize({ width: 699, height: 390 });
    const back = await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      const c = document.createElement('canvas');
      [c.width, c.height] = [60, 40];
      const g = c.getContext('2d');
      g.drawImage(window.__rs.canvas(), 0, 0, 60, 40);
      const px = new Uint32Array(g.getImageData(0, 0, 60, 40).data.buffer);
      return { ...window.__rs.screen(), colours: new Set(px).size, empty: px.filter((v) => v >>> 24 === 0).length };
    });
    assert.match(
      await page.evaluate(() => window.__rs.away()),
      /out of sight, the latest first: \d+ s, back \d+ s ago\.$/,
      'the performance report tells of it',
    );
    assert.deepStrictEqual(back.canvas, [699, 390], 'the canvas is as large as the turned screen');
    assert(back.colours > 100 && !back.empty, `the map is drawn at once: ${JSON.stringify(back)}`);
    await page.setViewportSize({ width: 390, height: 699 });
    await page.waitForFunction(() => window.__rs.screen().canvas[0] === 390);
    assert(
      r.was.some((c) => c.land),
      'the land is kept while the game is looked at',
    );
    assert(
      r.was.some((c) => c.l < 2 && !c.shown),
      'some close pictures are out of sight before',
    );
    assert(!r.now.some((c) => c.land), 'no land is kept once the page is left');
    assert(!r.now.some((c) => c.l < 2 && !c.shown), 'no close picture out of sight is kept');
    assert.deepStrictEqual(
      r.now.map((c) => c.k),
      r.was.filter((c) => c.l === 2 || c.shown).map((c) => c.k),
      'the overview and what is in sight stay',
    );
    assert(
      r.now.every((c) => (c.l === 2 ? c.width > 0 : c.width === 0)),
      'a close picture in sight is emptied, as the card has it, and the overview is not',
    );
    await page.evaluate(() => window.__rs.go(-900));
    await painted();
    assert(
      (await page.evaluate(() => window.__rs.all())).some((c) => c.l < 2 && c.shown),
      'painted again on return',
    );
    // an area painted again leaves no canvas behind that is not emptied, whether the browser collects it or not
    await page.evaluate(() => window.__rs.go(-900)); // the village, with roads over its fields
    await painted();
    // one painting given up half way too, its ways already begun
    assert(await page.evaluate(() => window.__rs.giveUp()), 'a painting is given up with its ways begun');
    await painted();
    const left = await page.evaluate(() => {
      const own = window.__rs.own();
      return window.__made.filter((c) => c.width === 512 && c.height === 512 && !own.has(c)).length;
    });
    assert.strictEqual(left, 0, 'no picture of an area is left behind');
    await page.evaluate(() => window.__rs.go(900));
    // a picture out of sight that the card lets go of: its area is dropped, not shown empty
    await page.evaluate(() => window.__rs.go(900));
    await painted();
    const out = (await page.evaluate(() => window.__rs.all())).find((c) => c.l === 0 && !c.shown && c.width === 0);
    assert(out, 'an emptied picture is out of sight');
    await page.evaluate((k) => {
      window.__rs.unload(k);
      window.__rs.far();
    }, out.k);
    await painted();
    const after = await page.evaluate(() => window.__rs.all());
    assert(!after.some((c) => c.k === out.k && c.width === 0), 'an area whose picture is gone is not kept empty');
    assert(!after.some((c) => !c.shown && c.land), 'the land of areas long out of view is let go');
    // the browser takes the card away and gives it back: what is in sight is painted again, and the pictures that never change, which the
    // page keeps no copy of, drawn again the same
    const kept = await page.evaluate(() => window.__rs.kept());
    assert(
      kept.length > 20 && kept.every((s) => s.own === 0 && s.full),
      `held on the card alone: ${JSON.stringify(kept)}`,
    );
    await page.evaluate(() => window.__rs.card(false));
    await page.waitForTimeout(200);
    // painted meanwhile, with no card to hold it
    await page.waitForFunction(
      () => window.__rs.left() === 0 && window.__rs.all().some((c) => c.l === 0 && c.shown),
      null,
      { polling: 100 },
    );
    assert(
      !(await page.evaluate(() => window.__rs.all())).some((c) => c.l < 2 && c.width === 0),
      'no empty area is left',
    );
    await page.evaluate(() => window.__rs.card(true));
    await painted();
    await page.screenshot({ path: process.env.REST_SHOT || undefined });
    assert(
      (await page.evaluate(() => window.__rs.all())).some((c) => c.l === 0 && c.shown),
      'painted again once the card is back',
    );
    assert.deepStrictEqual(await page.evaluate(() => window.__rs.kept()), kept, 'each drawn again as it was');
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log(`browser-rest: ok (${r.was.length} pictures, ${r.now.length} once the page is left)`);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
