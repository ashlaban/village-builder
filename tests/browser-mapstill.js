// @suite extended
// No panel moves the map (Kim, 30 Dec 2026): each panel of the land is opened by a tap where it does not fit on a phone's screen, each of
// its chips is tapped, and the map stands where the player put it. (A Show or a Jump button still takes the map to its place.)
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..'),
  shots = process.env.VB_SHOTS, // a folder for pictures, when named
  pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__still = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__still'), 'page hook exists');
const WAIT = 700; // ms: longer than a panel takes to be laid and measured (page/ui2sell sellFit)
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 700 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
      }),
      errors = [],
      run = (s) => page.evaluate((x) => window.__still(x), s);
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
    await dismissLife(page);
    await run('setSpeed(0)');
    const cam = () => run('[cam.x, cam.y, cam.z, stage.scrollLeft, stage.scrollTop, scrollX, scrollY].join()'),
      // the map with `tile` at (x, y) of the screen, nothing open
      look = async (tile, x, y, z = 1.3) => {
        await run(`{ stopIntro(); followPlayed = false; vel.x = vel.y = 0; closePlace(); u2Fold(null); ui.panel = null;
          ui.yinfo = ui.ainfo = ui.cinfo = null; cam.z = zt = ${z}; const r = stage.getBoundingClientRect();
          cam.x = w.hx[${tile}] - (${x} - r.left - r.width / 2) / cam.z;
          cam.y = w.hy[${tile}] - (${y} - r.top - r.height / 2) / cam.z; redraw('all'); }`);
        await page.waitForTimeout(WAIT);
      },
      tapAt = async (tile) => {
        const [x, y] = await run(`{ const r = stage.getBoundingClientRect();
          [r.left + r.width / 2 + (w.hx[${tile}] - cam.x) * cam.z, r.top + r.height / 2 + (w.hy[${tile}] - cam.y) * cam.z] }`);
        await page.touchscreen.tap(x, y);
      },
      tapMark = async (id) => {
        await page.waitForFunction((k) => window.__still(`u2Anchor.has('${k}')`), id);
        const b = await run(`{ const q = u2Anchor.get('${id}').el.getBoundingClientRect();
          [q.left + q.width / 2, q.top + q.height / 2] }`);
        await page.touchscreen.tap(...b);
      };
    let k = 0;
    // `open` opens the panel `sel`; then each of its chips is tapped
    const still = async (name, sel, open) => {
      const was = await cam();
      await open();
      await page.waitForSelector(sel);
      await page.waitForTimeout(WAIT);
      if (shots) await page.screenshot({ path: path.join(shots, `${++k}-${name}.png`) });
      assert.strictEqual(await cam(), was, `${name}: opened, the map stands still`);
      const chips = await page.locator(`${sel} [data-hud="pinfo"]`).evaluateAll((L) => L.map((b) => b.dataset.k));
      for (const c of new Set(chips)) {
        await page.evaluate(
          ([s, key]) => {
            const b = [...document.querySelectorAll(`${s} [data-hud="pinfo"]`)].find((x) => x.dataset.k === key);
            if (b) b.click();
          },
          [sel, c],
        );
        await page.waitForTimeout(300);
        assert.strictEqual(await cam(), was, `${name}: its ${c} unfolded, the map stands still`);
      }
      console.log(`  ${name}: still, ${new Set(chips).size} chips`);
      return was;
    };
    const house = await run('playedHouse().f.house'),
      green = await run('st.villages.find((v) => v.green && v.center >= 0).center'),
      // the gathering's place is chosen in the first autumn, and its mark stands until it begins
      host =
        await run(`{ for (let i = 0; i < 48 && !marketsAll().some((x) => st.t < x.start); i++) Sim.advance(st, Sim.DAY);
        redraw('all'); const g = marketsAll().find((x) => st.t < x.start); g ? g.host : -1 }`);
    await dismissLife(page);
    // the stores, low on the screen, from their gauges and from the Social mode
    await look(house, 330, 480);
    await still('stores', '.u2-anch.stores', () => tapMark('house'));
    await look(house, 60, 560);
    await still('stores-mode', '.u2-anch.stores', () => run(`panelTab('stores')`));
    // the farmstead and a green, high on the screen
    await look(house, 230, 230);
    await still('farm', '.u2-anch.place', () => tapAt(house));
    await look(green, 230, 230);
    await still('green', '.u2-anch.green', () => tapAt(green));
    if (await page.locator('[data-hud="boardtab"]').count()) {
      const was = await cam();
      await run(`UI_CLICKS.boardtab({ k: 'buy' }); redraw('marks')`);
      await page.waitForTimeout(WAIT);
      assert.strictEqual(await cam(), was, 'another tab of the notice board: the map stands still');
    }
    // near an edge a panel unfolds to the side with more room, and keeps it as the map is dragged; elsewhere to its usual side
    const side = () =>
      page.evaluate(() => {
        const e = document.querySelector('.u2-anch:is(.stores, .green)'),
          b = e.getBoundingClientRect();
        return { down: e.classList.contains('down'), top: b.top, foot: b.bottom };
      });
    await look(green, 195, 330);
    await tapAt(green);
    await page.waitForTimeout(WAIT);
    assert.strictEqual((await side()).down, false, 'a green with room above: upward');
    await look(green, 195, 130);
    await tapAt(green);
    await page.waitForTimeout(WAIT);
    const under = await side();
    assert(
      under.down && under.top > 130 && under.foot < 640,
      `a green under the top bar: downward, whole ${JSON.stringify(under)}`,
    );
    await run('{ cam.y -= 200 / cam.z; }');
    await page.waitForTimeout(WAIT);
    assert.strictEqual((await side()).down, true, 'dragged, it keeps its side');
    await look(house, 195, 560);
    await tapMark('house');
    await page.waitForTimeout(WAIT);
    const over = await side();
    if (shots) await page.screenshot({ path: path.join(shots, 'stores-up.png') });
    assert(!over.down && over.top >= 0, `the stores low on the screen: upward ${JSON.stringify(over)}`);
    // an alert's bubble: a tap on the land shuts it and opens nothing else; the next opens the tile
    await look(green, 195, 330);
    await page.locator('#u2Acol .u2-yalert[data-hud="pinfo"]').last().tap();
    await page.waitForSelector('#u2Acol .u2-ypanel');
    await page.waitForTimeout(WAIT);
    if (shots) await page.screenshot({ path: path.join(shots, 'bubble.png') });
    const bubbleFoot = await page.evaluate(
      () => document.querySelector('#u2Acol .u2-ypanel').getBoundingClientRect().bottom,
    );
    await page.touchscreen.tap(300, bubbleFoot + 40); // the land below the bubble
    await page.waitForFunction(() => !document.querySelector('#u2Acol .u2-ypanel:not(.u2-oslip)'));
    assert(await run('ui.at < 0 && !ui.panel'), 'the tap that shut the bubble opened nothing');
    // an open panel lies in front of the left column, the whole of it, and an alert's own bubble in front of the panel (Kim, 2 Jan 2027)
    await look(house, 195, 330);
    await tapAt(house);
    await page.waitForSelector('.u2-anch.place .u2-abody h2');
    await page.waitForTimeout(WAIT);
    const lies = await page.evaluate(() => {
      const P = document.querySelector('.u2-anch.place .u2-abody'),
        b = P.getBoundingClientRect(),
        over = [...document.querySelectorAll('#u2Acol .u2-yalert, #u2Face, #u2Ways')].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
        }).length;
      let covered = 0;
      for (let x = b.left + 14; x < b.right - 8; x += 12)
        for (let y = b.top + 14; y < b.bottom - 8; y += 12) if (!P.contains(document.elementFromPoint(x, y))) covered++;
      return { over, covered };
    });
    assert(lies.over > 0, 'the panel reaches the left column');
    assert.strictEqual(lies.covered, 0, 'nothing lies over the open panel');
    await page.evaluate(() => [...document.querySelectorAll('#u2Acol .u2-yalert[data-hud="pinfo"]')].at(-1).click());
    await page.waitForSelector('#u2Acol .u2-ypanel');
    await page.waitForTimeout(WAIT);
    if (shots) await page.screenshot({ path: path.join(shots, 'bubble-over-panel.png') });
    assert(
      await page.evaluate(() => {
        const e = document.querySelector('#u2Acol .u2-ypanel'),
          b = e.getBoundingClientRect();
        return e.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
      }),
      "an alert's bubble lies over the panel",
    );
    // the market of a gathering
    assert(host >= 0, 'a gathering to come');
    await look(await run(`st.villages[${host}].center`), 300, 230, 0.6);
    await still('market', '.u2-anch.market', () => tapMark(`mkt${host}`));
    // the portrait's panel
    await look(house, 195, 350);
    await still('portrait', '#u2Facep', () => page.locator('#u2Face').tap());
    // the status icon: the farm in sight stays where it is, and one out of sight is gone to
    await look(house, 60, 300);
    await still('trade', '.u2-anch.place', () => run(`UI_CLICKS.selljob({ k: 'orders' }); redraw('all')`));
    for (const [what, go] of [
      ['the round', `UI_CLICKS.selljob({ k: 'orders' }); redraw('all')`],
      ['the stores', `panelTab('stores')`],
    ]) {
      await look(house, -900, 300);
      await run(go);
      assert(await run('Math.abs(cam.x - w.hx[playedHouse().f.house]) < 1'), `${what}: a farm out of sight is gone to`);
    }
    // the marks on the map stand still too, also that of a sowing not in the plan (Kim, 1 Jan 2027: "These wobble")
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await run('for (let i = 0; i < 48 && !planGapsShown().length; i++) Sim.advance(st, Sim.DAY)');
    await look(await run('planGapsShown()[0].tile'), 195, 350);
    assert(await page.locator('.u2-round.gap').count(), 'the mark of a sowing not in the plan');
    const moving = await page.evaluate(() =>
      document
        .getAnimations()
        .map((a) => a.effect.target)
        .filter((e) => e.closest('.u2-mark.u2-round'))
        .map((e) => e.className),
    );
    assert.deepStrictEqual(moving, [], 'no mark on the map is animated');
    assert.deepStrictEqual(errors, []);
    console.log('browser-mapstill ok: no panel moves the map');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
