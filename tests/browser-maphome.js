// @suite extended
// A torp granted at the torp itself and a new home moved into at that home (Kim, 2 Jan 2027; page/ui2torp torpGrants, homeView): each has its
// button on the map's own tile, its alert leads there, and the act is done where it is pressed.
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
    const page = await browser.newPage({
        viewport: { width: 390, height: 664 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: process.env.SHOTS ? 2 : 1,
      }),
      errors = [];
    page.setDefaultTimeout(15000);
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
      tap = (sel) => page.locator(sel).first().click();
    await at('setSpeed(0)');
    const shot = async (name) => {
        if (!process.env.SHOTS) return;
        await page.waitForTimeout(600);
        await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
      },
      // the first farm head or other pawn with a ready Decision of kind `key`, played from then on: [pawn, tile, args]
      find = async (key) => {
        for (let q = 0; q < 40; q++) {
          const r = await at(`(() => {
            for (let n = 0; n < 6; n++) {
              for (const p of st.pawns) {
                if (!p.alive || p.household === null) continue;
                const d = Sim.decisions(st, p.id).find((x) => x.key === '${key}' && x.band === 'ready');
                if (!d) continue;
                playAs(p.id); stopIntro(); redraw('all');
                const go = decGo(d);
                return JSON.stringify([p.id, go.tile ?? null, d.args]);
              }
              Sim.advance(st, 48);
            }
            return 'null';
          })()`);
          if (r !== 'null') return JSON.parse(r);
        }
        return null;
      },
      open = async (tile) => {
        await at(
          `u2Fold(null); cam.z = zt = 60 / w.HW; ui.kidAct = null; UI_CLICKS.jumpToAlert({ tile: ${tile}, low: 1 }); redraw('all'); 0`,
        );
        await page.waitForTimeout(600); // a panel just drawn takes no tap (page/ui2hud)
      };
    // ---- the grant, at the torp ----
    const grant = await find('grant');
    assert.ok(grant, 'a torp to grant');
    assert.ok(Number.isInteger(grant[1]), 'its alert leads to the torp');
    await dismissLife(page);
    await open(grant[1]);
    await shot('1-torp');
    await tap('[data-hud="kidact"][data-k="torp"]');
    await page.locator('.u2-kidask [data-hud="kidgrant"]').first().waitFor();
    await shot('2-grant-whom');
    await page.locator(`.u2-kidask:has([data-pawn="${grant[2].to}"]) [data-hud="kidgrant"]`).click();
    // one not played moves in as soon as it may (sim/moving)
    assert.ok(
      await at(`st.farmsteads[st.households[st.pawns[${grant[2].to}].household].farmstead].house === ${grant[1]}`),
      'granted, and moved in',
    );
    await shot('3-granted');
    // ---- the move, at the new home ----
    // a second farm, granted by a head not played to the one who is played: a played pawn moves by its own word
    const next = await find('grant');
    assert.ok(next, 'a second torp to grant');
    const move = JSON.parse(
      await at(`(() => {
        playAs(${next[2].to}); stopIntro();
        const r = Sim.command(st, { actor: ${next[0]}, verb: 'choose', args: { key: 'grant', args: ${JSON.stringify(next[2])} }, source: 'pawn' });
        if (r !== true) return JSON.stringify(String(r));
        u2Epoch++; redraw('all');
        const d = Sim.decisions(st, ${next[2].to}).find((x) => x.key === 'move');
        return JSON.stringify(d ? [${next[2].to}, decGo(d).tile ?? null, d.band, d.prereqs.filter((p) => !p.met)] : null);
      })()`),
    );
    assert.ok(Array.isArray(move) && move[2] === 'ready', `a home to move to: ${JSON.stringify(move)}`);
    assert.ok(Number.isInteger(move[1]), 'its alert leads to the home');
    await dismissLife(page);
    await open(move[1]);
    await page.locator('[data-hud="movein"]').waitFor();
    await shot('4-move-in');
    await tap('[data-hud="movein"]');
    assert.ok(
      await at(`st.farmsteads[st.households[st.pawns[${move[0]}].household].farmstead].house === ${move[1]}`),
      'moved in',
    );
    await dismissLife(page);
    await shot('5-moved');
    assert.deepStrictEqual(errors, []);
    console.log('browser-maphome ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
