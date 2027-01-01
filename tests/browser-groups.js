// @suite extended
// Zoomed out, the map told by groups of seven tiles (Kim, 23 Dec 2026; world/groups), on a phone's screen: an overlay's numbers (page/edmaps
// tileLabels) and the land's notifications (page/ui2notes), a tap on a group's pin, and a line of its list that goes to the tile.
// VB_SHOTS=folder keeps the pictures.
const { builtPage, dismissLife, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const shots = process.env.VB_SHOTS || '';
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__groups = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__groups'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: shots ? 2 : 1,
      }),
      errors = [];
    page.setDefaultTimeout(30000);
    page.on('pageerror', (e) => errors.push(e.message));
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    const run = (s) => page.evaluate((x) => window.__groups(x), s),
      until = (s) => page.waitForFunction((x) => window.__groups(x), s);
    let step = 0;
    const shot = async (name) => {
      if (!shots) return;
      await page.waitForTimeout(1500); // the picture is drawn once a second (lib/browser)
      await page.screenshot({ path: path.join(shots, `${++step}-${name}.png`) });
    };
    await page.goto('https://village.test/#pt7');
    await page.waitForSelector('#choose:not([hidden])');
    // a game starts planned by hand (Kim, 28 Dec 2026), and here the head's own rules plan: no one is chosen, then the suggested pawn is
    // taken over, on automatic as any pawn is
    await page.click('#chooseWatch');
    await run('Sim.inhabit(st, suggestedPawn()); 0');
    await page.waitForFunction(() => !document.getElementById('u2').hidden);
    await run(`setSpeed(0); stopIntro(); 0`);
    await dismissLife(page);
    const zoom = (z) =>
      run(
        `{ const h = playedHouse().f.house; cam.x = w.hx[h]; cam.y = w.hy[h]; cam.z = zt = ${z}; redraw('marks'); 0 }`,
      );
    const notes = async () =>
      JSON.parse(await run('JSON.stringify([...notesNow].map(([id, l]) => [id, l.map((n) => n.tile)]))'));

    // a day on, the head has made a plan: its tasks stand on the land
    await run(`Sim.advance(st, Sim.DAY); u2Epoch++; redraw('all'); 0`);
    await dismissLife(page);

    // a few of its things on the ground round the house (page/ui2lying)
    await run(`{ const { hh, f } = playedHouse(), w = st.w, far = (i) => Math.hypot(w.hx[i] - w.hx[f.house], w.hy[i] - w.hy[f.house]),
      used = new Set(st.farmsteads.flatMap((x) => [x.house, ...x.fields.map((q) => q.tile)])),
      near = [...Array(w.N).keys()].filter((i) => !w.water[i] && !used.has(i)).sort((a, b) => far(a) - far(b));
      for (const k of [2, 5, 9]) VB['sim/lying'].leave(st, 'hay', 10, near[k], { type: 'household', id: hh.id });
      u2Epoch++; redraw('all'); 0 }`);

    // near: a pin a tile, no groups
    await zoom(1.3);
    await until(`u2Anchor.size > 0 && groupLevel() === 0 && !notesNow.size`);
    await shot('near');
    // the tiles that hold something, read from the marks near
    const all = new Set();
    for (const [z, level] of [
      [0.6, 1],
      [0.25, 2],
    ]) {
      await zoom(z);
      await until(`notesLevel === ${level} && notesNow.size > 0 && groupLevel() === ${level}`);
      await until(`u2.pins.classList.contains('far')`);
      const now = await notes(),
        tiles = now.flatMap(([, l]) => l);
      assert.strictEqual(new Set(tiles).size, tiles.length, 'a tile counts once');
      const groups = []; // by the whole map's groups, whatever the pins are named
      for (const [, l] of now) {
        const of = await run(`JSON.stringify([${l}].map((t) => VB['world/groups'].tileGroups(w, ${level}).of[t]))`);
        const own = new Set(JSON.parse(of));
        assert.strictEqual(own.size, 1, 'a note in the pin of its own group');
        groups.push(...own);
      }
      assert.strictEqual(new Set(groups).size, now.length, 'one pin a group');
      if (all.size) assert.deepStrictEqual(new Set(tiles), all, 'the same tiles told at every zoom');
      else for (const t of tiles) all.add(t);
      const shown = await run(
        `[...u2.pins.querySelectorAll('.u2-round.note')].filter((x) => x.getBoundingClientRect().width > 0).length`,
      );
      assert.strictEqual(shown, now.length, 'every group shows its pin');
      assert.strictEqual(await run('noteLays.filter((g) => g.visible).length'), now.length, 'and its outline');
      await shot(`pins-${level}`);
    }
    // a tap on a pin with several: the list, the map where it was; a line of it goes to its tile
    const several = (await notes()).sort((a, b) => b[1].length - a[1].length)[0],
      at = JSON.parse(
        await run(`{ const r = u2Anchor.get('${several[0]}').el.getBoundingClientRect();
          JSON.stringify([r.left + r.width / 2, r.top + r.height / 2]) }`),
      ),
      cam = () => run('[cam.x, cam.y, cam.z].join()'),
      before = await cam();
    assert(several[1].length > 1, 'the farm has several things to see to in one group of 49');
    await page.touchscreen.tap(...at);
    const lines = page.locator('.u2-notes button');
    await lines.first().waitFor();
    assert.strictEqual(await lines.count(), several[1].length, 'a line a tile');
    assert.strictEqual(await cam(), before, 'the map stays where it is');
    const box = await page.locator('.u2-anch.note .u2-abody').boundingBox();
    assert(box.x >= 0 && box.x + box.width <= 390, `the list on the screen: ${JSON.stringify(box)}`);
    await shot('list');
    const to = +(await lines.first().getAttribute('data-tile'));
    await page.waitForTimeout(500); // a tap within 450 ms of the one that opened a panel presses nothing in it (page/ui2hud tapAt)
    await lines.first().tap();
    await until(`ui.at === ${to} && groupLevel() === 0`);
    await page.locator('.u2-notes').waitFor({ state: 'detached' });
    await shot('went');
    await run('closePlace(); 0');

    // the overlays' numbers: a label a group, over the houses, on a tile of it that has a value (its middle, or where the middle is open sea
    // or off the map the nearest to the middle of those that have; moved up or down only to clear a name), its value from its tiles
    const labels = (layer) => run(`JSON.stringify(mapWordsOf(overText(L.${layer})))`).then(JSON.parse);
    for (const [id, layer] of [
      ['yields', 'yields'],
      ['edheight', 'edheight'],
      ['edwarmth', 'edwarmth'],
      ['edwinter', 'edwinter'],
      ['edtemp', 'edtemp'],
      ['edrain', 'edrain'],
      ['sitescore', 'sitescore'],
    ]) {
      if (!(await run(`OVERLAYS.some((o) => o.id === '${id}')`))) throw new Error(`no overlay ${id}`);
      await run(`chooseOverlay('${id}'); 0`);
      for (const [z, level] of [
        [0.6, 1],
        [0.25, 2],
      ]) {
        await zoom(z);
        // laid on the next frame, then still
        let seen = [],
          was = '';
        for (let k = 0; k < 60; k++) {
          await page.waitForTimeout(150);
          seen = await labels(layer);
          if (seen.length > 1 && was === JSON.stringify(seen)) break;
          was = JSON.stringify(seen);
        }
        assert(seen.length > 1, `${id}: groups labelled`);
        const bad = JSON.parse(
          await run(`{
            const far = w.R * 7 ** (${level} / 2), dry = !['edheight', 'edwinter'].includes('${id}'), names = nameBoxes([]);
            const on = (l) => { for (let i = 0; i < w.N; i++)
              if (!(dry && w.water[i]) && Math.abs(w.hx[i] - l.x) < 0.1 && Math.abs(w.hy[i] - l.y) <= far) return true; return false; };
            JSON.stringify(${JSON.stringify(seen)}.filter((l) => !on(l) ||
              names.some(([x0, y0, x1, y1]) => l.x > x0 && l.x < x1 && l.y > y0 && l.y < y1)))
          }`),
        );
        assert.deepStrictEqual(bad, [], `${id}: a label stands on a tile with a value, clear of the places' names`);
        assert(
          await run(`world.getChildIndex(L.overtext) > world.getChildIndex(L.objects) && overText(L.${layer}).visible`),
          `${id}: the labels over the houses`,
        );
        // the number on a House sites label is the one its colour is read from (Kim, 23 Dec 2026)
        if (id === 'sitescore') {
          const costs = new Set(
            JSON.parse(await run('JSON.stringify([...hsSiteWorths.values()].map((s) => `${Math.round(s.cost)}h`))')),
          );
          for (const l of seen)
            if (/^\d/.test(l.s)) assert(costs.has(l.s.match(/^\d+h/)[0]), `${id}: ${l.s} is a coloured number`);
        }
        await shot(`${id}-${level}`);
      }
    }
    // the places' names: far out a name that would lie over one that matters more is left out, the played village's always there; near
    // enough all are back (Kim, 1 Jan 2027)
    await run('chooseOverlay(null); 0');
    const names = async (z) => {
      await run(`cam.z = zt = ${z}; 0`);
      await until(
        `Math.abs(cam.z - ${z}) < 1e-3 && namesFor.key.startsWith(Math.round(6 * Math.log2(${z})) + '|') && labels.every((l) => l.t.visible === !l.hidden)`,
      );
      return JSON.parse(
        await run(`{
          const shown = labels.filter((l) => l.t.visible),
            B = shown.map((l) => nameBox(l, cam.z)).map(([x0, y0, x1, y1]) => [x0, y0 + (y1 - y0) * NAME_TRIM, x1, y1 - (y1 - y0) * NAME_TRIM]);
          JSON.stringify({ all: labels.length, shown: shown.length,
            over: B.some((p, i) => B.slice(i + 1).some((q) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3])),
            home: shown.some((l) => l.village === isleHome() || (l.farm !== undefined && st.farmsteads[l.farm].village === isleHome())) })
        }`),
      );
    };
    const out = await names(await run('zMin()'));
    assert(!out.over && out.home && out.shown < out.all, `far out no name over another: ${JSON.stringify(out)}`);
    await shot('names-far');
    const near = await names(0.9);
    assert(near.shown > out.shown, `names are back as there is room: ${JSON.stringify(near)}`);
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log('browser-groups ok: numbers and notifications by group, the list of one, and to a tile of it');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
