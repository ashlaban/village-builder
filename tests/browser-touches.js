// @suite extended
// A tap on a phone is not missed while the game runs (Kim, 29 Dec 2026): a finger that trembles in place taps the map and does not drag it,
// what lies under a finger on the interface stands still until the tap is told, the open calendar is not made anew by time alone,
// and an open tile's ring of acts goes with the map in every frame.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '../node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__run = (code) => eval(code);\n' + HOOK));
assert(html.includes('window.__run'), 'page hook exists');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 664 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
      }),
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
    const run = (code) => page.evaluate((c) => window.__run(c), code);
    await page.goto('https://village.test/#pt7');
    await page.waitForSelector('#choose:not([hidden])');
    await page.locator('button', { hasText: 'Play as' }).first().click();
    await page.waitForFunction(() => !document.getElementById('u2').hidden);
    await dismissLife(page);
    await run('setSpeed(0); stopIntro(); cam.z = zt = 1.3; vel.x = vel.y = 0; centreOn(playedHouse().f.house)');
    await page.waitForTimeout(500);
    const cdp = await page.context().newCDPSession(page),
      touch = (type, x, y) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });

    // a finger trembling by 2 px, 20 times: 40 px along the way, never 3 px from where it came down
    await touch('touchStart', 250, 420);
    for (let k = 0; k < 20; k++) await touch('touchMove', 250 + (k % 2 ? 0 : 2), 420);
    await touch('touchEnd');
    await page.waitForTimeout(200);
    assert(await run('ui.at >= 0'), 'a finger trembling in place taps the tile under it');
    // a finger that goes 40 px drags the map, and taps nothing
    await run('closePlace()');
    const x0 = await run('cam.x');
    await touch('touchStart', 250, 420);
    for (let k = 1; k <= 10; k++) await touch('touchMove', 250 - 4 * k, 420);
    await touch('touchEnd');
    await page.waitForTimeout(200);
    assert((await run('cam.x')) > x0 + 20 && !(await run('ui.at >= 0')), 'a finger that goes on drags the map');

    // what the interface writes while the game runs at 10x: elements made or taken away, and words changed
    await page.evaluate(() => {
      window.__made = [];
      new MutationObserver((list) => {
        for (const m of list)
          window.__made.push((m.target.closest ? m.target : m.target.parentElement).closest('[id]')?.id);
      }).observe(document.getElementById('u2'), { childList: true, characterData: true, subtree: true });
    });
    // the open calendar: a day later its bars are the same elements
    await page.evaluate(() => {
      document.getElementById('u2Cal').click();
      window.__bar = document.querySelector('#u2Calp .u2-seg');
    });
    const day = await run('Math.floor(st.t / 24)');
    await run('setSpeed(10)');
    await page.waitForFunction((d) => window.__run('Math.floor(st.t / 24)') > d, day);
    await page.waitForTimeout(300);
    assert(
      await page.evaluate(() => !!window.__bar && window.__bar === document.querySelector('#u2Calp .u2-seg')),
      "the calendar's bars stay the same as the days pass",
    );
    // a finger held on one of its bars for more than a second: nothing on the interface is written meanwhile, and the tap arrives
    const at = await page.evaluate(() => {
      const r = [...document.querySelectorAll('#u2Calp .u2-seg')]
        .map((e) => e.getBoundingClientRect())
        .find((q) => q.width > 24);
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await touch('touchStart', at.x, at.y);
    await page.evaluate(() => (window.__made.length = 0));
    const h0 = await run('st.t');
    await page.waitForFunction((h) => window.__run('st.t') > h + 4, h0);
    const held = await page.evaluate(() => window.__made.filter((id) => id !== 'u2Cal'));
    await touch('touchEnd');
    await page.waitForSelector('#u2Calp .u2-cpop');
    assert.deepStrictEqual([...new Set(held)], [], 'nothing is redrawn under the finger');
    // a tile's ring of acts goes with the map in every frame, also while a step of the game is under way (Kim, 31 Dec 2026), and it is
    // the same elements after an act of the player's
    await run(`u2Fold(null); closePlace(); setSpeed(0); centreOn(playedHouse().f.house);
      ui.at = loc(w.hx[playedHouse().f.house] + 150, w.hy[playedHouse().f.house] + 60, [0, 0]); redraw('marks')`);
    await page.waitForSelector('.u2-ring .u2-ract');
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await run('setSpeed(10)');
    const ring = await page.evaluate(async () => {
      const act = document.querySelector('.u2-ring .u2-ract'),
        until = performance.now() + 20000,
        seen = { under: 0, most: 0, same: true };
      while (seen.under < 12 && performance.now() < until) {
        window.__run('cam.x += 3');
        await new Promise((q) => requestAnimationFrame(q));
        await new Promise((q) => setTimeout(q)); // the page's own drawing of this frame is done
        const [under, off] = window.__run(`(() => {
          const x = +/translate\\(([-\\d.]+)px/.exec(u2Anchor.get('ring-' + ui.at).el.style.transform)[1], r = stageBox();
          return [stepping(), r.left + world.position.x + w.hx[ui.at] * cam.z - x];
        })()`);
        if (under) seen.under++;
        seen.most = Math.max(seen.most, Math.abs(off));
      }
      window.__run("setSpeed(0); u2Epoch++; u2Anchor.get('ring-' + ui.at).html = ''; redraw('marks')");
      await new Promise((q) => setTimeout(q, 500));
      seen.same = act === document.querySelector('.u2-ring .u2-ract');
      return seen;
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    assert(ring.under > 0, 'frames were drawn with a step under way');
    assert(ring.most <= 1, `the ring stays at its tile while the map moves, ${ring.most.toFixed(1)} px off at most`);
    assert(ring.same, "the ring's acts are the same elements after an act of the player's");
    // a life event's card opened from its badge while the game runs: its button answers though other events are told meanwhile
    await run(`u2Fold(null); closePlace(); setSpeed(0); lifeClose(false);
      life.recent = [{ kind: 'news', title: 'A test', faces: [playedHouse().id], chips: [], words: ['x'], ev: { t: st.t, kind: 'test' } }];
      life.open = { day: -1, rows: [life.recent[0]], view: 0 }; lifeDraw()`);
    const dismiss = await page.evaluate(() => {
      window.__dismiss = document.querySelector('#u2Life [data-life-dismiss]');
      const r = window.__dismiss.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await touch('touchStart', dismiss.x, dismiss.y);
    await run("st.record.push({ t: st.t, kind: 'test' })"); // news of no one's, as the islands tell all day
    await page.waitForTimeout(100);
    // Chromium taps whatever lies there when the finger is lifted; an iPhone asks for the button the finger came down on
    assert(await page.evaluate(() => window.__dismiss.isConnected), 'the button under the finger stays the same one');
    await touch('touchEnd');
    await page.waitForTimeout(600);
    assert(await run('!life.open'), 'a card is dismissed by one tap though something is told meanwhile');
    // with the debug panel open the map is dragged from beside its button, and the faith's button there answers; from its house again, as on
    // a slow machine the frames above have moved the map to its edge, where no drag moves it
    await run("u2Fold(null); closePlace(); openDrawer('debug'); vel.x = vel.y = 0; centreOn(playedHouse().f.house)");
    await page.waitForTimeout(400);
    const x1 = await run('cam.x');
    await touch('touchStart', 250, 92);
    for (let k = 1; k <= 10; k++) await touch('touchMove', 250 - 4 * k, 92);
    await touch('touchEnd');
    assert((await run('cam.x')) > x1 + 20, 'the map is dragged from beside the open debug button');
    const ways = await page.evaluate(() => {
      const r = document.getElementById('u2Ways').getBoundingClientRect(),
        at = document.elementFromPoint(r.right - 6, r.top + r.height / 2);
      return at && at.closest('button') && at.closest('button').id;
    });
    assert.strictEqual(ways, 'u2Ways', "nothing lies over the faith's button");
    await run('openPanel(null)');
    // a tap while a long step is under way does not force it through: the step goes on over the frames, and the tap is answered after it
    await run('setSpeed(10)');
    await page.waitForTimeout(300);
    const pace = await run(`(() => {
      const step = { left: 30, forced: 0, answered: -1 };
      window.__step = step;
      owed = 1;
      const real = { stepUnderWay: Sim.stepUnderWay, advanceWithin: Sim.advanceWithin, finishStep: Sim.finishStep };
      window.__real = () => Object.assign(Sim, real);
      Sim.stepUnderWay = () => step.left > 0;
      Sim.advanceWithin = (st, spent) => { while (!spent()); return (step.left = Math.max(0, step.left - 1)) === 0; };
      Sim.finishStep = () => { if (step.left > 0) step.forced++; step.left = 0; };
      const b = u2.pace, r = b.getBoundingClientRect();
      b.addEventListener('click', () => (step.answered = step.left), { once: true });
      return [r.left + r.width / 2, r.top + r.height / 2];
    })()`);
    await touch('touchStart', ...pace);
    await touch('touchEnd');
    await page.waitForFunction(() => window.__step.answered >= 0);
    const step = await page.evaluate(() => (window.__real(), window.__step));
    assert.deepStrictEqual(
      [step.forced, step.answered],
      [0, 0],
      'the tap waited for the step, which was not forced through',
    );
    await run('setSpeed(0); u2Fold(null)');
    // a tap the browser makes a click of presses once; one it makes none of (touchend refused stands for it) presses once all the same
    await run('u2Fold(null); setSpeed(0)');
    await page.evaluate(() => {
      window.__clicks = 0;
      document.getElementById('u2Cal').addEventListener('click', () => window.__clicks++);
    });
    const cal = await page.evaluate(() => {
      const r = document.getElementById('u2Cal').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    const pressed = async () => {
      const n = await page.evaluate(() => window.__clicks);
      await touch('touchStart', cal.x, cal.y);
      await touch('touchEnd');
      await page.waitForTimeout(800);
      return (await page.evaluate(() => window.__clicks)) - n;
    };
    const told = await pressed();
    await page.evaluate(() =>
      document.addEventListener('touchend', (e) => e.preventDefault(), { passive: false, capture: true }),
    );
    const untold = await pressed();
    assert.deepStrictEqual({ told, untold }, { told: 1, untold: 1 }, 'a tap presses its button once');
    const report = await run('perfReport()');
    assert(/## The latest taps/.test(report) && /made by the page/.test(report), 'the report tells the latest taps');
    // the memory the page counts (page/memory): each part of it has something, the parts add up, and the report has its table
    const mem = await run('memoryNow()');
    const empty = Object.keys(mem.parts).filter((k) => !(mem.parts[k] >= 0));
    assert(
      !empty.length && mem.parts.pictures > 5 && mem.parts.land > 1,
      `the parts of memory: ${JSON.stringify(mem)}`,
    );
    const sum = Object.values(mem.parts).reduce((x, y) => x + y, 0);
    assert(Math.abs(mem.total - sum) <= 4, `the parts of memory add up: ${JSON.stringify(mem)}`);
    assert(/## Memory\n[\s\S]*\| all \| \d+ \|/.test(report), 'the report has the memory');
    // a finger that slides 10 px on a plain button presses it, though the browser makes no click of it (page/taps)
    const slid = await run(`(async () => {
      let n = 0;
      const b = u2.pace, r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      b.addEventListener('click', (e) => { n++; e.stopPropagation(); }, { once: true });
      for (const [type, dx] of [['pointerdown', -5], ['pointermove', 5], ['pointerup', 5]])
        b.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: x + dx, clientY: y }));
      await new Promise((ok) => setTimeout(ok, 600));
      return n;
    })()`);
    assert.strictEqual(slid, 1, 'a finger sliding 10 px on a button presses it');
    // a game opened is worked out behind the loader: its season and its alerts stand when the map comes into sight (page/loader warmUp)
    const opened = await run(`(async () => {
      const was = st, seen = [];
      new MutationObserver(() => loader.classList.contains('done') &&
        seen.push([st !== was, seasonFor === w && seasonKey === seasonOf(null), alertMemo.st === st]))
        .observe(loader, { attributes: true, attributeFilter: ['class'] });
      await loadBlob((await packSave(st)).blob);
      return seen;
    })()`);
    assert.deepStrictEqual(
      opened,
      [[true, true, true]],
      'another game open, its season and its alerts worked out before it is seen',
    );
    assert.deepStrictEqual(errors, []);
    console.log('browser-touches: a trembling finger taps, and nothing is redrawn under a finger on the interface');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
