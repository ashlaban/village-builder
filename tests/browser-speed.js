// @suite extended
// VB-084: functional speed, clock, keyboard and focus checks; no presentation timing budget.
const { builtPage, setPace, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const rawHTML = builtPage().replace(
  'let st = null,\n  speed = 1,\n  selPawn = -1;',
  'let st = null,\n  speed = 1,\n  selPawn = -1; window.__speedTest = { get st() { return st; }, get speed() { return speed; }, ' +
    'get rigs() { return rigs; }, stepping: () => stepping(), between() { return { drawX, drawY }; }, village(z = 0.8) { app.ticker.maxFPS = 12; stopIntro(); const tile = st.villages[0].center; ' +
    'cam.x = w.hx[tile]; cam.y = w.hy[tile]; cam.z = zt = z; vel.x = vel.y = 0; } };',
);
const html = browserHTML(rawHTML);
assert(html.includes('window.__speedTest'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }),
      errors = [];
    page.setDefaultTimeout(60000);
    page.on('pageerror', (e) => errors.push(e.message));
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
    await page.goto('https://village.test/');
    await page.waitForFunction(() => !document.getElementById('landing').hidden);
    await page.click('#landNew');
    await page.click('[data-sc="populous"]');
    await page.selectOption('#genSize', 't');
    await page.selectOption('#genIsles', ''); // the seed's land as this test knows it
    await page.fill('#genSeed', '7');
    await page.locator('#genForm').evaluate((form) => form.dispatchEvent(new Event('submit', { cancelable: true })));
    await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, {
      timeout: 120000,
    });
    await page.click('#chooseWatch'); // whom to play (VB-339) opens on a new game; this test plays no one
    await setPace(page, 0);
    await page.evaluate(() => window.__speedTest.village());
    let positionsChecked = 0;
    // 30x from the pace corner, uncapped by its key (5; the new interface's corner offers 1x, 5x, 10x and 30x)
    for (const speed of ['30', 'Infinity']) {
      if (speed === 'Infinity') await page.keyboard.press('5');
      else {
        await setPace(page, 30);
        await page.waitForFunction(
          () => document.querySelector('#u2Paces [data-u2speed="30"]').getAttribute('aria-pressed') === 'true',
        ); // pressed as the next frame draws it
      }
      assert.strictEqual(await page.evaluate(() => String(window.__speedTest.speed)), speed);
      const before = await page.evaluate(() => window.__speedTest.st.t);
      await page.waitForFunction((t) => window.__speedTest.st.t > t, before);
      const sample = await page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('functional frame check timed out')), 30000),
              faults = [];
            let frames = 0,
              positions = 0;
            function frame() {
              // a step left half done is not to be read, and draws no frame: the picture stays (page/speed, page/animate)
              if (window.__speedTest.stepping()) return requestAnimationFrame(frame);
              try {
                const { st, rigs } = window.__speedTest;
                // the new interface's calendar (page/ui2cal) names the season, the game week and the year the simulation has reached; the
                // clock may lag the simulation by up to 5 minutes at a week's turn (VB-474), never run ahead of it
                const label = document.getElementById('u2Cal').getAttribute('aria-label') || '',
                  R0 = VB['sim/rules'],
                  says = (t) => {
                    const c = R0.cal(t);
                    return `The calendar: ${Sim.SEASONS[c.season]}, week ${['I', 'II', 'III'][Math.floor(c.doy / 4) % 3]}, year ${Sim.shownYearOf(c.year, c.doy)}`;
                  };
                if (!/^The calendar: (spring|summer|autumn|winter), week (I|II|III), year \d+$/.test(label))
                  faults.push('calendar format: ' + label);
                else if (label !== says(st.t) && label !== says(st.t - 1 / 12)) faults.push({ t: st.t, shown: label });
                // each visible pawn is drawn where it is or ahead along its leg, by less than a step (VB-474)
                const d = window.__speedTest.between(),
                  R = VB['sim/rules'],
                  far = ((R.SPEED * st.w.HW) / R.TICKS / VB['sim/routes'].ROUTE.minStep) * 1.01 + 1e-6;
                for (const a of st.agents) {
                  const rig = rigs[a.id],
                    i = a.id;
                  if (!rig || !rig.root.visible) continue;
                  positions++;
                  const x = rig.root.position.x,
                    y = rig.root.position.y;
                  if (x !== d.drawX[i] || y !== d.drawY[i]) faults.push('position not the drawn place');
                  // at work on a field it walks its rows (VB-472): drawn within the tile, from the tick its work began
                  if (a.leg && a.leg.kind === 'work' && a.job && Sim.KINDS[a.job.kind].field && !a.inside) {
                    if (!(Math.hypot(x - st.w.hx[a.job.site], y - st.w.hy[a.job.site]) <= 19))
                      faults.push('position off its rows');
                    continue;
                  }
                  const [ax, ay] = Sim.placeOf(st, a); // a walker's place from its leg (VB-473)
                  if (Math.hypot(x - ax, y - ay) > far) faults.push('position more than a step from the pawn');
                }
                if (++frames < 8) return requestAnimationFrame(frame);
                clearTimeout(timeout);
                resolve({ faults, positions });
              } catch (e) {
                clearTimeout(timeout);
                reject(e);
              }
            }
            requestAnimationFrame(frame);
          }),
      );
      assert.deepStrictEqual(sample.faults, [], 'calendar and visible pawn positions follow simulation');
      positionsChecked += sample.positions;
      await setPace(page, 0);
    }
    assert(positionsChecked > 0, 'the picture check covers visible pawns');
    // zoomed out no pawn is drawn, and zoomed in again they are back (page/talk PAWN_Z)
    // by day, when people are out: the run above ends at any hour, and at night all of a village are indoors
    await page.evaluate(() => {
      const { st } = window.__speedTest;
      Sim.advance(st, (34 - (st.t % 24)) % 24);
    });
    // (a frame that paints new ground may come late on a slow machine, so the picture is waited for, not a set time)
    const drawnAt = async (z, some) => {
      await page.evaluate((z) => window.__speedTest.village(z), z);
      await page
        .waitForFunction((some) => window.__speedTest.rigs.some((r) => r && r.root.visible) === some, some, {
          timeout: 15000,
        })
        .catch(() => null);
      return page.evaluate(() => window.__speedTest.rigs.filter((r) => r && r.root.visible).length);
    };
    assert.strictEqual(await drawnAt(0.6, false), 0, 'no pawn is drawn zoomed out');
    assert((await drawnAt(0.8, true)) > 0, 'pawns are drawn zoomed in again');
    // a pawn's rig is made as it comes into view (page/settlement pawnRig): one never seen has none
    const [held, people] = await page.evaluate(() => {
      const { rigs, st } = window.__speedTest;
      return [rigs.filter((r) => r).length, st.agents.length];
    });
    assert(held < people, `${held} rigs are held for ${people} people, though not all have been in view`);
    await page.locator('body').click({ position: { x: 700, y: 650 } });
    await page.keyboard.press('5');
    assert.strictEqual(await page.evaluate(() => window.__speedTest.speed === Infinity), true);
    await page.keyboard.press('Space');
    assert.strictEqual(await page.evaluate(() => window.__speedTest.speed), 0);
    await page.keyboard.press('Space');
    assert.strictEqual(await page.evaluate(() => window.__speedTest.speed === Infinity), true);
    await page.keyboard.press('4');
    assert.strictEqual(await page.evaluate(() => window.__speedTest.speed), 30);
    await setPace(page, 0);
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
      await page.evaluate(
        (modifier) => window.dispatchEvent(new KeyboardEvent('keydown', { key: '5', [modifier]: true })),
        modifier,
      );
      assert.strictEqual(await page.evaluate(() => window.__speedTest.speed), 0, 'modified keys belong to the browser');
    }
    // the background run has no control for now (VB-338): blur pauses the run, and focus resumes it
    await setPace(page, 30);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    const returning = await page.evaluate(() => window.__speedTest.st.t);
    await page.waitForTimeout(350);
    assert.strictEqual(await page.evaluate(() => window.__speedTest.st.t), returning, 'blur pauses the run');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction((t) => window.__speedTest.st.t > t, returning);
    await page.keyboard.press('5');
    await page.waitForTimeout(700);
    if (process.env.VB_SCREENSHOTS) {
      fs.mkdirSync(process.env.VB_SCREENSHOTS, { recursive: true });
      await page.screenshot({ path: path.join(process.env.VB_SCREENSHOTS, 'after-desktop.png') });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(700);
    assert(
      await page.locator('#u2Top').evaluate((el) => el.getBoundingClientRect().right <= innerWidth),
      'mobile controls fit',
    );
    if (process.env.VB_SCREENSHOTS)
      await page.screenshot({ path: path.join(process.env.VB_SCREENSHOTS, 'after-mobile.png') });
    assert.deepStrictEqual(errors, []);
    console.log(
      'browser-speed: clock, sprites, keyboard, pause, background, focus resume and mobile fit; rendering budget deferred',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
