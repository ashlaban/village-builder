// @suite extended
// The archipelago editor in real Chromium: Archipelago editor on the main menu opens a world alone on the stage (no run, none of the game's
// interface); the tools at the top left open their panels in the one scene, Play and Main menu are at the top right and there is no Back; a
// changed form is said to be changed, and Regenerate raises the world it asks for; Main menu goes back, and a game that was open comes back
// with it; the terrain brush lays ground cover and deposits on the land, and Regenerate asks before it clears them; Play starts a game on
// the world shown, with what was painted, settled as chosen, which cannot be saved yet; placed by hand, a village (kept as its houses and green) and a household are shown as
// ghosts first, laid by Place or a tap, and stand still, Undo and Redo take back and lay again one step at a time, Esc puts a tool down before it opens the main menu, Erosion wears the land a pass at a time, Play waits for something placed and begins on what is placed. Runs in verify only.
const { builtPage, mainMenu, routeAssets } = require('./lib/page');
const { chromium } = require('playwright'),
  fs = require('fs'),
  path = require('path');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..'),
  pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const errors = [],
  fail = (m) => {
    errors.push(m);
    console.error('EDITOR FAIL:', m);
  };
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined }),
    page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(60000);
  page.on('console', (m) => {
    if (m.type() === 'error') fail('console.error: ' + m.text());
  });
  page.on('pageerror', (e) => fail('page error: ' + (e.stack || e.message)));
  await page.route(/^https?:\/\//, (r) =>
    /pixi(\.min)?\.js/.test(r.request().url())
      ? r.fulfill({ contentType: 'application/javascript', body: pixi })
      : r.fulfill({ contentType: 'text/css', body: '' }),
  );
  const html = builtPage();
  if (!html.includes(HOOK)) throw new Error('hook not found');
  await routeAssets(page);
  await page.route('https://village.test/', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: browserHTML(
        html.replace(
          HOOK,
          HOOK +
            ' window.__ed = { get st() { return st; }, get w() { return w; }, get demo() { return demo; }, get unsaved() { return unsaved; }, get cam() { return cam; }, ghost: () => edGhost, places: () => edit.places, paintOf, walk: () => { const x = { ...w, freshWalk: null, fresh: w.fresh.map((c) => (c === 6 ? 0 : c)) }; Sim.landing.lay(x); return !!w.freshWalk && x.freshWalk.every((h, i) => h === w.freshWalk[i]); }, groups: () => U2_LENS_GROUPS.map((g) => ({ k: g.k, lenses: u2GroupLenses(g).map((l) => l.k) })) }; window.__paintOf = paintOf;',
        ),
      ),
    }),
  );
  await page.goto('https://village.test/');
  // placing folds the open panel to its head (Kim, 19 Dec 2026); a tap on the head unfolds it to choose again
  const unfold = () =>
    page.evaluate(() => {
      const h = document.querySelector('#editor.folded .editor-side:not([hidden]) .ed-head');
      if (h) h.click();
    });
  const landing = () => page.waitForFunction(() => !document.getElementById('landing').hidden);
  const raised = () =>
    page.waitForFunction(
      () =>
        !document.getElementById('edGo').disabled &&
        !document.getElementById('edFacts').hidden &&
        document.getElementById('edBar').hidden,
      null,
      { timeout: 180000 },
    );
  const world = () =>
    page.evaluate(() => {
      const w = window.__ed.w;
      let land = 0,
        above = 0;
      for (let i = 0; i < w.N; i++) {
        land += !w.water[i];
        above += !w.water[i] || w.level[i] > 0;
      }
      return {
        seed: w.seed,
        cols: w.COLS,
        rows: w.ROWS,
        rr: w.RR,
        lat: w.lat,
        land: land / w.N,
        above: above / w.N, // the land and the lakes, which stand above the sea
        // a game running: the editor's own still picture of who settles the land is no run
        run: !!window.__ed.st && (window.__ed.st === window.__game || !window.__ed.demo),
        demo: window.__ed.demo,
      };
    });
  // VB-1504: the paint the page keeps for the world on the stage is the paint built anew from it (each colour, the light, the coast distance,
  // the brush texture), but for the tiles of st.biomeDirty not yet repainted; the names of the arrays that differ
  const fresh = (what) =>
    page
      .evaluate(() => {
        const w = window.__ed.w,
          P = window.__paintOf(w),
          Q = VB['draw/paint'].paint(w),
          st = window.__ed.st,
          dirty = st ? st.biomeDirty : new Set();
        return Object.keys(Q).filter((k) =>
          P[k].some((v, i) => !Object.is(v, Q[k][i]) && !(k[0] === 't' && k.length === 2 && dirty.has(i))),
        );
      })
      .then((d) => {
        if (d.length) fail(`the paint ${what} is not as built anew: ${d.join(', ')}`);
      });
  await landing();

  // From the main menu: the default world, alone on the stage, with the editor's own interface
  // until its own world is shown, the editor covers the stage with the plain sea, not the main menu's island (Kim, 19 Dec 2026); the page
  // is busy while it raises the land, so what was shown is read from its frames afterwards
  await page.evaluate(() => {
    const seen = (window.__sea = []),
      t0 = performance.now(),
      look = () => {
        seen.push(!document.getElementById('editor').hidden && !document.getElementById('edSea').hidden);
        if (performance.now() - t0 < 60000) requestAnimationFrame(look);
      };
    requestAnimationFrame(look);
  });
  await page.click('#landEdit');
  await raised();
  const sea = await page.evaluate(() => [window.__sea.some(Boolean), !document.getElementById('edSea').hidden]);
  if (!sea[0]) fail("the main menu's island shows while the editor raises its first world");
  if (sea[1]) fail("the plain sea still covers the editor's world once it is shown");
  const a = await world();
  if (
    a.run ||
    !a.demo ||
    a.cols !== 180 ||
    a.rows !== 130 ||
    a.rr !== 7 ||
    a.lat !== 59 ||
    // the slider's 36% less the lakes in it (0.328 to 0.352 at 49 seeds): the first world's seed is drawn by chance, and the lakes under the
    // sea's level (as below) bring the land with its lakes to 0.38 or more at one seed in eight, 0.45 at the most
    !(a.land > 0.31 && a.land <= 0.36)
  )
    fail(`the first world: ${JSON.stringify(a)}`);
  // the Water overlay draws the walk to fresh water, which a game lays as it begins: the editor lays it on its own world, with no run
  if (!(await page.evaluate(() => !!window.__ed.w.freshWalk))) fail("the editor's world has no walk to fresh water");
  for (const sel of ['#u2Top', '#u2Dock', '#u2Mode', '#u2PlanBtn']) {
    if (await page.locator(sel).first().isVisible()) fail(`${sel} of the game shows in the editor`);
  }
  // the game's lens corner alone shows (Kim, 16 Dec 2026): the overlays that need no run, and the editor's own Biomes
  // shown by the game's next frame (page/ui2 u2Frame), which comes late on a slow machine (Extended checks, 19 Dec 2026)
  const lensShown = await page
    .locator('#u2LensBtn')
    .waitFor({ state: 'visible', timeout: 10000 })
    .then(
      () => true,
      () => false,
    );
  if (!lensShown) fail('the lens corner does not show in the editor');
  await page.click('#u2LensBtn');
  // the lenses by group (Kim, 20 Dec 2026): each group unfolded in turn; a group of one lens shows it at once and has none to unfold
  const edLenses = [];
  for (const g of await page.evaluate(() => window.__ed.groups())) {
    if (!g.lenses.length) continue; // all its lenses need a run: no row (Trade)
    if (g.lenses.length === 1) {
      edLenses.push(g.lenses[0]);
      continue;
    }
    if (!(await page.locator(`#u2Lenses [data-u2grp="${g.k}"][aria-expanded="true"]`).count()))
      await page.click(`#u2Lenses [data-u2grp="${g.k}"]`);
    await page.locator(`#u2Lenses [data-u2grp="${g.k}"][aria-expanded="true"]`).waitFor({ timeout: 10000 });
    edLenses.push(...(await page.$$eval('#u2Lenses .u2-sub[data-u2lens]', (bs) => bs.map((b) => b.dataset.u2lens))));
  }
  for (const k of ['biomemap', 'edheight', 'edbasins', 'edwind', 'edrain', 'edtemp', 'reach', 'sitescore'])
    if (!edLenses.includes(k)) fail(`the editor's lenses lack ${k}: ${edLenses}`);
  for (const k of ['land', 'yields', 'wear'])
    if (edLenses.includes(k)) fail(`the editor offers ${k}, which needs a run`);
  if (!(await page.locator('#u2Lenses [data-u2lens="biomemap"]').count()))
    await page.click('#u2Lenses [data-u2grp="lie"]');
  await page.click('#u2Lenses [data-u2lens="biomemap"]');
  await page.click('#u2LensBtn'); // the list stays open while lenses are tried
  await page.waitForTimeout(1200);
  if (!(await page.locator('#u2KeyBtn').isVisible())) fail('the Biomes overlay shows no key');
  await page.click('#u2LensBtn');
  await page.click('#u2Lenses [data-u2lens="biomemap"]'); // tapped again: put away
  await page.click('#u2LensBtn');
  const menu = await page.locator('#edMenu').boundingBox(),
    side = await page.locator('#edGen').boundingBox();
  if (!menu || menu.x + menu.width < 1280 - 40 || menu.y > 40)
    fail(`Main menu is not in the top right corner: ${JSON.stringify(menu)}`);
  if (!side || side.x > 40) fail('the open tool has no panel at the left');
  if (await page.locator('#editor button', { hasText: /^Back$/ }).count()) fail('the editor has a Back button');
  // the tools: one panel at a time in the one scene; the open tool's button puts its panel away
  await page.click('#edTools [data-tool="settle"]');
  if ((await page.locator('#edGen').isVisible()) || !(await page.locator('#edSettle').isVisible()))
    fail('Settlement does not take the place of Generation');
  await page.click('#edTools [data-tool="settle"]');
  if (await page.locator('#edSettle').isVisible()) fail("the open tool's button does not put its panel away");
  await page.click('#edTools [data-tool="gen"]');
  // the facts are written as the panel opens: waited for, by the clock (an Extended run on a loaded machine read them before). The share
  // is near the 36% asked: the provinces' erosion and water table take a little of the noise's coast (35% at this seed, 17 Dec)
  const share = /3[1-6]%/; // the dry land of the 36% asked (as above)
  await page
    .waitForFunction((re) => new RegExp(re).test(document.getElementById('edFactList').innerText), share.source, {
      timeout: 15000,
      polling: 250,
    })
    .catch(() => null);
  const facts = await page.locator('#edFactList').innerText();
  if (!share.test(facts)) fail(`This world does not report the share of land: ${facts}`);

  // A changed form says so; Generate archipelago generates what it asks for
  await page.fill('#edSeed', '42');
  await page.selectOption('#edSize', 't');
  await page.locator('#edLand').fill('55');
  await page.locator('#edRegion').fill('10');
  await page.locator('#edLat').fill('63'); // the centre latitude (Kim, 19 Dec 2026)
  if (!/63\.0° N/.test(await page.locator('#edLatOut').innerText()))
    fail('the centre latitude is not shown beside its slider');
  if (!/Changed/.test(await page.locator('#edState').innerText())) fail('a changed form is not said to be changed');
  if ((await page.inputValue('#edCols')) !== '120' || (await page.inputValue('#edRows')) !== '85')
    fail('a size chosen does not set columns and rows');
  await page.fill('#edCols', '100');
  if ((await page.inputValue('#edSize')) !== 'c') fail('columns typed do not make the size Custom');
  await page.click('#edGo');
  await page.waitForFunction(() => window.__ed.w.seed === 42, null, { timeout: 180000 });
  await raised();
  const b = await world();
  // The Land slider sets the sea's level, so it is the share above the sea that answers it: lakes stand in the hollows of that land at their
  // own level (20 Dec 2026), and leave 50% dry here. Hollows under the sea's level that it does not reach add a few percent (59% here; 56 to
  // 60% at seeds 1 to 5)
  if (b.run || b.cols !== 100 || b.rows !== 85 || b.rr !== 10 || b.lat !== 63 || Math.abs(b.above - 0.55) > 0.05)
    fail(`the world raised: ${JSON.stringify(b)}`);
  if (/Changed/.test(await page.locator('#edState').innerText())) fail('the raised world is still said to be changed');
  // Regenerate closes the Generation panel, so the new land shows (Kim, 19 Dec 2026)
  if (await page.locator('#edGen').isVisible()) fail('Regenerate did not close its panel');
  await page.click('#edTools [data-tool="gen"]');
  // White cliffs (Kim, 21 Dec 2026): No raises the land without them, Yes with them, and the map's own chance does as it did at first
  const seaCliffs = () =>
    page.evaluate(() => {
      const { w } = window.__ed;
      let n = 0;
      for (let k = 0; k < w.N * 6; k++) {
        const i = (k / 6) | 0,
          j = w.nb[k];
        if (j >= 0 && (w.cliff[i] >> (k % 6)) & 1 && !w.water[i] && w.water[j] && w.he[j] <= 0) n++;
      }
      return n;
    });
  const white = { first: await seaCliffs() };
  for (const v of ['no', 'yes', '']) {
    await page.selectOption('#edDowns', v);
    if (!/Changed/.test(await page.locator('#edState').innerText()))
      fail(`White cliffs "${v}" is not said to be a change`);
    await page.click('#edGo');
    await page.locator('#edGen').waitFor({ state: 'hidden', timeout: 180000 });
    await raised();
    white[v || 'again'] = await seaCliffs();
    await page.click('#edTools [data-tool="gen"]');
  }
  if (white.yes < white.no + 10 || white.again !== white.first) fail(`White cliffs: ${JSON.stringify(white)}`);
  await page.fill('#edCols', '5');
  await page.click('#edGo');
  await page.waitForTimeout(300);
  if ((await world()).cols !== 100 || (await page.locator('#edGo').isDisabled()))
    fail('a size out of range was raised');
  await page.fill('#edCols', '100');

  // Main menu (Esc): no game to go back to; the editor keeps its world for the next visit
  await page.mouse.click(400, 400);
  await page.keyboard.press('Escape');
  await landing();
  if (!(await page.locator('#landBack').isHidden())) fail("the editor's world is offered as a game to go back to");
  await page.click('#landEdit');
  await page.waitForTimeout(500);
  if ((await world()).seed !== 42 || (await page.inputValue('#edSeed')) !== '42')
    fail('the editor did not keep its world');
  await page.click('#edMenu');
  await landing();

  // With a game open: it is kept aside, and comes back from the editor
  await page.click('#landQuick');
  await page.waitForFunction(
    () => window.__ed.st && !window.__ed.demo && document.getElementById('loader').classList.contains('done'),
    null,
    { timeout: 180000 },
  );
  await page.evaluate(() => {
    window.__game = window.__ed.st;
  });
  await mainMenu(page);
  await page.click('#landEdit');
  await raised();
  if ((await world()).run) fail('the game runs under the editor');
  if ((await page.inputValue('#edSeed')) !== '42') fail('the settings of the earlier visit were lost');
  await page.click('#edMenu');
  await landing();
  await page.waitForFunction(() => window.__ed.st === window.__game && !window.__ed.demo);
  if (await page.locator('#landBack').isHidden()) fail('the open game is not offered to go back to');
  await page.click('#landBack');
  if (!(await page.locator('#u2Top').isVisible())) fail("the game's interface did not come back");

  // The terrain brush: a land tile on the open map, away from the panels; a cover dragged over it, a deposit laid on it
  const spot = (not) =>
    page.evaluate((not) => {
      const w = window.__ed.w,
        c = window.__ed.cam,
        r = document.getElementById('stage').getBoundingClientRect();
      for (let i = 0; i < w.N; i++) {
        const x = r.left + r.width / 2 + (w.hx[i] - c.x) * c.z,
          y = r.top + r.height / 2 + (w.hy[i] - c.y) * c.z;
        if (w.water[i] || w.biome[i] === not || x < 420 || x > 1180 || y < 120 || y > 740) continue;
        if (
          [0, 1, 2, 3, 4, 5].every(
            (d) => w.nb[i * 6 + d] >= 0 && !w.water[w.nb[i * 6 + d]] && !w.river[w.nb[i * 6 + d]],
          )
        )
          return { i, x, y, step: w.HW * c.z };
      }
      return null;
    }, not);
  await mainMenu(page);
  await page.click('#landEdit');
  await raised();
  await page.click('#edTools [data-tool="terrain"]');
  // marsh: a cover any land tile takes (tundra, once the brush here, follows the climate since the terrain layers, #983: on a
  // temperate island it comes out heath)
  const MARSH = 9,
    IRON = 3,
    at = await spot(MARSH);
  if (!at) throw new Error('no land tile to paint on');
  await unfold();
  await page.click(`#edBrushes [data-cover="${MARSH}"]`);
  const folded = await page.evaluate(() => ({
    folded: document.getElementById('editor').classList.contains('folded'),
    grid: !!document.getElementById('edBrushes').offsetParent,
    size: !!document.getElementById('edBrushSize').offsetParent,
  }));
  if (!folded.folded || folded.grid || folded.size)
    fail(`a brush chosen should fold the panel to its head alone: ${JSON.stringify(folded)}`);
  await unfold();
  await page.locator('#edBrushSize').fill('1');
  const camWas = await page.evaluate(() => ({ ...window.__ed.cam }));
  const was = await page.evaluate((i) => ({ b: window.__ed.w.biome[i], d: window.__ed.w.deposit[i] }), at.i);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + at.step * 3, at.y, { steps: 3 });
  await page.mouse.up();
  const painted = await page.evaluate(
    ([i, b]) => {
      const w = window.__ed.w,
        c = window.__ed.cam;
      return {
        here: w.biome[i],
        east: w.biome[i + 3],
        ring: [0, 1, 2, 3, 4, 5].filter((d) => w.biome[w.nb[i * 6 + d]] === b).length,
        x: c.x,
        y: c.y,
      };
    },
    [at.i, MARSH],
  );
  if (painted.here !== MARSH || painted.east !== MARSH || painted.ring !== 6)
    fail(`the cover brush: ${JSON.stringify(painted)}`);
  if (painted.x !== camWas.x || painted.y !== camWas.y) fail('a drag with a brush moved the map');
  await fresh('after a stroke of the brush');
  if (!(await page.evaluate(() => window.__ed.walk())))
    fail('after a stroke the walk to water is not that of the land');
  await unfold();
  await page.click('#edBrushes [data-deposit="' + IRON + '"]');
  await unfold();
  await page.locator('#edBrushSize').fill('0');
  await page.mouse.click(at.x, at.y);
  const ore = await page.evaluate((i) => {
    const w = window.__ed.w;
    return {
      d: w.deposit[i],
      left: w.depositLeft[i],
      vein: w.veinKind[w.vein[i]],
    };
  }, at.i);
  if (ore.d !== IRON || !(ore.left > 0) || ore.vein !== IRON) fail(`the deposit brush: ${JSON.stringify(ore)}`);
  if (!/Ground cover on \d+ tiles, deposits on 1 tile\./.test(await page.locator('#edPainted').innerText()))
    fail(`painted: ${await page.locator('#edPainted').innerText()}`);
  // Undo takes back one step at a time, the deposit laid and then the whole stroke; Redo lays them again (Kim, 16 Dec 2026)
  const tileIs = (b, d) =>
    page
      .waitForFunction(([i, b, d]) => window.__ed.w.biome[i] === b && window.__ed.w.deposit[i] === d, [at.i, b, d], {
        timeout: 30000,
      })
      .then(
        () => true,
        () => false,
      );
  await page.keyboard.press('Control+z');
  if (!(await tileIs(MARSH, was.d))) fail('Undo did not take back the deposit laid');
  await page.click('#edUndo');
  if (!(await tileIs(was.b, was.d))) fail('Undo did not take back the stroke of the brush');
  if ((await page.evaluate((i) => window.__ed.w.biome[i + 3], at.i)) === MARSH) fail('Undo left part of the stroke');
  await fresh('after Undo');
  // the walk is that of the land as it now lies, the wells of what is settled on it (6) left out
  if (!(await page.evaluate(() => window.__ed.walk())))
    fail('after Undo the walk to fresh water is not that of the land');
  await page.click('#edRedo');
  await page.keyboard.press('Control+Shift+z');
  if (!(await tileIs(MARSH, IRON))) fail('Redo did not lay the stroke and the deposit again');
  if (!(await page.locator('#edRedo').isDisabled())) fail('Redo is offered with nothing undone');
  // the Cliff brush (Kim, 21 Dec 2026): a drag along three sides of a tile lays a cliff on each, one tile the top of all three; a tap on
  // it turns the whole run round, No cliff takes a side away, and Undo each of them back; it stays laid, for the checks below
  const cliffs = () =>
    page.evaluate((i) => {
      const { cliff, brow } = window.__ed.w,
        n = (v) => [0, 1, 2, 3, 4, 5].filter((d) => (v[i] >> d) & 1).length;
      return `${n(cliff)} sides, top of ${n(brow)}`;
    }, at.i);
  const corner = (c) => {
    const a = ((60 * c + 30) * Math.PI) / 180,
      r = at.step / Math.sqrt(3);
    return [at.x + r * Math.cos(a), at.y - r * Math.sin(a)];
  };
  const between = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  await unfold();
  await page.click('#edBrushes [data-cliff="1"]');
  await page.mouse.move(...corner(2));
  await page.mouse.down();
  for (const c of [3, 4, 5]) await page.mouse.move(...corner(c), { steps: 4 });
  await page.mouse.up();
  const ridge = await cliffs();
  if (!/^3 sides, top of [03]$/.test(ridge)) fail(`the Cliff brush round three sides of a tile: ${ridge}`);
  await page.mouse.click(...between(corner(3), corner(4)));
  const turned = await cliffs();
  if (!/^3 sides, top of [03]$/.test(turned) || turned === ridge) fail(`a tap turns the cliff round: ${turned}`);
  await unfold();
  await page.click('#edBrushes [data-cliff="0"]');
  await page.mouse.click(...between(corner(3), corner(4)));
  if (!/^2 sides/.test(await cliffs())) fail(`No cliff takes one side away: ${await cliffs()}`);
  await page.click('#edUndo');
  if ((await cliffs()) !== turned) fail(`Undo lays the side again: ${await cliffs()}`);
  await page.click('#edUndo');
  if ((await cliffs()) !== ridge) fail(`Undo turns the cliff back: ${await cliffs()}`);
  // Erosion: a pass of water, one of wind and one of the rivers wear the land, raised again with what is painted on it; Undo takes a pass back
  const heWas = await page.evaluate(() => Array.from(window.__ed.w.he));
  await unfold();
  await page.click('#edWater');
  await raised();
  await page.click('#edWind');
  await raised();
  await page.click('#edRiver');
  await raised();
  if (!/Water: 1 pass, Wind: 1 pass, River: 1 pass/.test(await page.locator('#edErosion').innerText()))
    fail(`erosion: ${await page.locator('#edErosion').innerText()}`);
  const worn = await page.evaluate(
    ([was, i]) => ({
      moved: window.__ed.w.he.filter((v, k) => !window.__ed.w.water[k] && Math.abs(v - was[k]) > 1e-4).length,
      d: window.__ed.w.deposit[i],
    }),
    [heWas, at.i],
  );
  if (worn.moved < 50) fail(`erosion did not wear the land: ${JSON.stringify(worn)}`);
  await page.click('#edUndo');
  await raised();
  await page.waitForFunction(() =>
    /Water: 1 pass, Wind: 1 pass\./.test(document.getElementById('edErosion').innerText),
  );
  await page.click('#edUndo');
  await raised();
  await page.waitForFunction(() => /Water: 1 pass\./.test(document.getElementById('edErosion').innerText));
  await page.click('#edUndo');
  await raised();
  await page.waitForFunction(() => !/pass/.test(document.getElementById('edErosion').innerText));
  if (!(await tileIs(MARSH, IRON))) fail('the land raised again after erosion lost what was painted');
  // the landmark brushes (world/landmarks): a never-freezing spring laid on a tile warms the tiles round it (springWarmth)
  await unfold();
  for (const k of [1, 2, 3, 4, 5, 6])
    if (!(await page.locator(`#edBrushes [data-landmark="${k}"]`).count())) fail(`no brush for landmark ${k}`);
  await page.click('#edBrushes [data-landmark="4"]');
  await unfold();
  await page.mouse.click(at.x, at.y);
  const spring = await page.evaluate((i) => ({ k: window.__ed.w.landmark[i], jan: window.__ed.w.tJan[i] }), at.i);
  if (spring.k !== 4 || !(spring.jan >= 4.5)) fail(`the spring brush: ${JSON.stringify(spring)}`);
  // Esc, one rule for the editor's tools: it puts down the brush held; with none, Esc is the main menu, and Esc there comes back
  await page.keyboard.press('Escape');
  if ((await page.getAttribute('#edBrushes [data-brush="none"]', 'aria-pressed')) !== 'true')
    fail('Esc did not put the brush down');
  if (await page.evaluate(() => document.getElementById('editor').classList.contains('folded')))
    fail('the panel stays folded with nothing held');
  if (await page.locator('#editor').isHidden()) fail('Esc with a brush held left the editor');
  await page.keyboard.press('Escape');
  await landing();
  if (await page.locator('#landEdBack').isHidden())
    fail('the main menu opened from the editor offers no Back to editor');
  await page.keyboard.press('Escape');
  await page.waitForFunction(
    () => !document.getElementById('editor').hidden && document.getElementById('landing').hidden,
  );
  // with no brush the map is dragged again; Regenerate asks once before it clears what is painted
  await unfold();
  await page.click('#edBrushes [data-brush="none"]');
  await page.mouse.move(700, 400);
  await page.mouse.wheel(0, -600);
  await page.waitForTimeout(600);
  await page.mouse.move(700, 400);
  await page.mouse.down();
  await page.mouse.move(600, 400, { steps: 4 });
  await page.mouse.up();
  if ((await page.evaluate(() => window.__ed.cam.x)) === camWas.x) fail('without a brush a drag does not move the map');
  await page.click('#edTools [data-tool="gen"]');
  await page.click('#edGo');
  await page.waitForTimeout(300);
  if (!/clear what is painted/.test(await page.locator('#edGo').innerText()) || (await world()).seed !== 42)
    fail('Regenerate did not ask before clearing what is painted');
  await page.click('#edMenu');
  await landing();
  await page.click('#landBack');

  // Play: a game on the world shown (not on a form changed since), with what was painted, settled as the scenario generated, not saved
  await mainMenu(page);
  await page.click('#landEdit');
  await raised();
  // a scenario is generated from Settlement's place grid, beside a village and a household, and laid on the land at once (Kim, 20 Dec 2026)
  await page.click('#edTools [data-tool="settle"]');
  await unfold();
  await page.click('#edPlaces [data-place="scenario"]');
  if (await page.evaluate(() => document.getElementById('editor').classList.contains('folded')))
    fail('the scenario tool folds its panel, which holds Generate');
  await page.selectOption('#edSettled', 'populous');
  await page.click('#edScenGo');
  await page.waitForFunction(() => /Settled as Populous/.test(document.getElementById('edPlaced').textContent));
  const popLaid = await page.evaluate(() => (window.__ed.st ? window.__ed.st.households.length : 0));
  if (popLaid < 10) fail(`Generate did not lay the Populous households on the land: ${popLaid}`);
  await page.click('#edTools [data-tool="gen"]');
  await page.fill('#edSeed', '7');
  // the start week is under Start, not Generation: it leaves the land as it is, so the form is not changed by it (Kim, 19 Dec 2026)
  await page.click('#edTools [data-tool="start"]');
  if ((await page.locator('#edGen').isVisible()) || !(await page.locator('#edStartP').isVisible()))
    fail('Start does not take the place of Generation');
  if (await page.locator('#edGen #edStart').count()) fail('the start week is still in Generation');
  await page.selectOption('#edStart', '6'); // autumn I: the game starts in that week (Kim, 16 Dec 2026)
  await page.click('#edPlay');
  await page.waitForFunction(
    () =>
      window.__ed.st &&
      window.__ed.st !== window.__game &&
      !window.__ed.demo &&
      document.getElementById('loader').classList.contains('done'),
    null,
    { timeout: 180000 },
  );
  const g = await page.evaluate(() => {
    const s = window.__ed.st;
    return {
      scenario: s.scenario,
      doy: Math.floor(s.t / 24) % 48,
      seed: s.w.seed,
      cols: s.w.COLS,
      rr: s.w.RR,
      lat: s.w.lat,
      unsaved: window.__ed.unsaved,
      editor: !document.getElementById('editor').hidden,
      choose: !document.getElementById('choose').hidden,
    };
  });
  if (
    g.scenario !== 'populous' ||
    g.seed !== 42 ||
    g.cols !== 100 ||
    g.rr !== 10 ||
    g.lat !== 63 ||
    !g.unsaved ||
    g.editor ||
    !g.choose
  )
    fail(`Play: ${JSON.stringify(g)}`);
  if (g.doy !== 24) fail(`Play does not start at the Start date chosen (autumn I, day 24 of the year): day ${g.doy}`);
  const laid = await page.evaluate(
    ([i, b]) => {
      const w = window.__ed.st.w;
      return { d: w.deposit[i], vein: w.veinKind[w.vein[i]], east: w.biome[i + 3] === b };
    },
    [at.i, MARSH],
  );
  if ((await cliffs()) !== ridge) fail(`the game begins without the cliff laid by hand: ${await cliffs()}`);
  if (laid.d !== IRON || laid.vein !== IRON || !laid.east)
    fail(`the game does not begin on the land as painted: ${JSON.stringify(laid)}`);
  await page.click('#chooseWatch');
  // a wood cleared to meadow and a month of the game advanced at once, and the page's frame repaints what changed: the tiles of
  // st.biomeDirty, recoloured first
  if (
    !(await page.evaluate(() => {
      const st = window.__ed.st,
        B = VB['world/biomes'].B,
        // a wood of either kind: at 63 degrees all the land is north of the oak line, its woods pine
        t = st.w.biome.findIndex((b, i) => (b === B.FOREST || b === B.PINE) && !st.w.dev[i]);
      if (t < 0) return false;
      VB['sim/forest'].clearTile(st, t);
      VB.sim.advance(st, 24 * 30);
      return st.biomeDirty.has(t);
    }))
  )
    fail('no wood was cleared');
  await page.waitForFunction(() => window.__ed.st.biomeDirty.size === 0, null, { timeout: 60000 });
  await fresh('of a game, its biomeDirty repainted');
  await mainMenu(page);
  await landing();
  await page.click('#landLoad');
  await page.waitForSelector('#savesBody .save-files');
  if (!/cannot be saved yet/.test(await page.locator('#savesBody').innerText()))
    fail('the Saves screen does not say an editor game is not saved');
  if (await page.locator('#savesBody button', { hasText: 'Save to file' }).count())
    fail('an editor game is offered to be saved');
  await page.click('#savesClose');
  // and the editor still holds the world that game began on
  await page.click('#landEdit');
  await raised();
  const c = await world();
  if (c.run || c.seed !== 42 || c.cols !== 100 || c.rr !== 10) fail(`the editor after Play: ${JSON.stringify(c)}`);
  if ((await page.evaluate((i) => window.__ed.w.deposit[i], at.i)) !== IRON)
    fail('the editor lost what was painted when a game was played');
  await page.click('#edTools [data-tool="terrain"]');
  await unfold();
  await page.click('#edUnpaint');
  await page.waitForTimeout(200);
  await raised();
  if (
    (await page.evaluate((i) => window.__ed.w.deposit[i], at.i)) === IRON ||
    !/Nothing yet/.test(await page.locator('#edPainted').innerText())
  ) {
    fail('Clear what is painted left the deposit');
  }

  // Placed by hand: Play waits for something placed; a village is laid at once about a tile, and a household near it joins it
  // the land stands settled by a scenario (Founders when the editor first opens); Remove all leaves it empty, to place by hand
  await page.click('#edTools [data-tool="settle"]');
  await unfold();
  if (!/Settled as/.test(await page.locator('#edPlaced').innerText())) fail('the land is not settled by a scenario');
  await page.click('#edUnplace');
  await page.waitForFunction(() => !/Settled as/.test(document.getElementById('edPlaced').textContent));
  if (!(await page.locator('#edPlay').isDisabled())) fail('Play is offered with nothing placed by hand');
  if (!(await page.evaluate(() => window.__ed.walk()))) fail('land emptied of its run has no walk to fresh water');
  const placed = () =>
    page.evaluate(() => {
      const s = window.__ed.st;
      return s
        ? {
            farms: s.farmsteads.length,
            villages: s.villages.length,
            t: s.t,
            centre: s.villages[0].center,
            sizes: s.villages.map((v) => v.farmsteads.length),
          }
        : { farms: 0, villages: 0 };
    });
  // land tiles on the open map, the best meadows first (or those 4 to `far` steps from a tile, at most `n`), to press on until one takes
  const tries = (near, far = 8, n = 40) =>
    page.evaluate(
      ([near, far, n]) => {
        const w = window.__ed.w,
          c = window.__ed.cam,
          r = document.getElementById('stage').getBoundingClientRect(),
          out = [];
        const ax = (i) => {
          const row = (i / w.COLS) | 0,
            col = i % w.COLS;
          return [col - ((row - (row & 1)) >> 1), row];
        };
        const steps = (a, b) => {
          const [q1, r1] = ax(a),
            [q2, r2] = ax(b);
          return (Math.abs(q1 - q2) + Math.abs(r1 - r2) + Math.abs(q1 + r1 - q2 - r2)) / 2;
        };
        for (let i = 0; i < w.N; i++) {
          const x = r.left + r.width / 2 + (w.hx[i] - c.x) * c.z,
            y = r.top + r.height / 2 + (w.hy[i] - c.y) * c.z;
          if (w.water[i] || w.biome[i] !== 5 || w.river[i] || x < 420 || x > 1180 || y < 120 || y > 740) continue;
          if (
            near >= 0
              ? steps(i, near) < 4 || steps(i, near) > far
              : ![0, 1, 2, 3, 4, 5].every((d) => w.nb[i * 6 + d] >= 0 && w.biome[w.nb[i * 6 + d]] === 5)
          )
            continue;
          out.push({ x, y });
        }
        return out.slice(0, n);
      },
      [near, far, n],
    );
  // a press shows a ghost and lays nothing; Place lays it (Kim, 16 Dec)
  const ghosted = async () => {
    await page.waitForTimeout(250);
    if (await page.locator('#edGhostRow').isHidden()) return false;
    const t0 = await page.evaluate(() =>
      JSON.stringify(window.__ed.st && window.__ed.st.farmsteads.map((f) => f.fields.length)),
    );
    if (!(await page.evaluate(() => window.__ed.ghost()))) fail('a ghost row with no ghost');
    if (
      t0 !==
      (await page.evaluate(() =>
        JSON.stringify(window.__ed.st && window.__ed.st.farmsteads.map((f) => f.fields.length)),
      ))
    )
      fail('a ghost laid what it shows');
    await page.click('#edGhostPlace');
    await page.waitForTimeout(250);
    if (await page.evaluate(() => window.__ed.ghost())) fail('Place left the ghost standing');
    return true;
  };
  const pressUntil = async (list, more) => {
    for (const p of list) {
      await page.mouse.click(p.x, p.y);
      if ((await ghosted()) && (await more())) return true;
    }
    return false;
  };
  await unfold();
  await page.click('#edPlaces [data-place="village"]');
  await unfold();
  await page.locator('#edFarms').fill('4');
  // a drag with the village tool draws a row (Kim, 21 Dec 2026): a ghost of farms along the line with their fields; Spacing lays it anew,
  // Place keeps it as one step, and Undo takes it all back
  const rowGhost = () =>
    page.evaluate(() => {
      const g = window.__ed.ghost(),
        n = (kind) => [...g.kinds.values()].filter((k) => k === kind).length;
      return g && g.place.row ? { row: g.place.row, houses: n('house'), fields: n('field'), greens: n('green') } : null;
    });
  const drawn = async (p, dx, dy) => {
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x + dx, p.y + dy, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(400); // the ghost, or why there is none
    return (await page.evaluate(() => !!window.__ed.ghost())) ? rowGhost() : null;
  };
  const tilePx = await page.evaluate(() => window.__ed.w.HW * window.__ed.cam.z);
  let row = null;
  for (const p of await tries(-1)) {
    row = await drawn(p, 7 * tilePx, 0);
    if (row && row.houses >= 3 && row.greens === 1) break;
    await page.waitForTimeout(200);
    if (await page.evaluate(() => !!window.__ed.ghost())) await page.click('#edGhostCancel');
    row = null;
  }
  if (!row || row.fields < row.houses) fail(`a drag with the village tool drew no row: ${JSON.stringify(row)}`);
  else {
    await unfold();
    await page.selectOption('#edGap', '1');
    await page.waitForFunction(
      (n) => [...window.__ed.ghost().kinds.values()].filter((k) => k === 'house').length > n,
      row.houses,
    );
    const tight = await rowGhost();
    await page.click('#edGhostPlace');
    await page.waitForFunction((n) => window.__ed.st && window.__ed.st.farmsteads.length === n, tight.houses);
    const laid = await page.evaluate(() => window.__ed.places());
    if (laid.filter((p) => p.field !== undefined && p.of !== undefined).length !== tight.fields)
      fail(`a row is not kept with its fields: ${JSON.stringify(laid)}`);
    await page.click('#edUndo');
    await page.waitForFunction(() => !window.__ed.places().length && !window.__ed.st);
    await page.selectOption('#edGap', '2');
  }
  // Form: a tap lays a ring (Kim, 21 Dec 2026): a ghost with its green on the tile tapped, changed to a cluster and back by Form; kept
  // with its fields, one step to undo
  await unfold();
  await page.selectOption('#edForm', 'ring');
  let ring = null;
  for (const p of await tries(-1)) {
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(400); // the ghost, or why there is none
    ring = await page.evaluate(() => {
      const g = window.__ed.ghost();
      return (
        g && {
          at: g.place.ring,
          green: g.kinds.get(g.place.ring),
          houses: [...g.kinds.values()].filter((k) => k === 'house').length,
        }
      );
    });
    if (ring && ring.houses === 4) break;
    if (ring) await page.click('#edGhostCancel');
    ring = null;
  }
  if (!ring || ring.green !== 'green') fail(`a tap with Form at Ring laid no ring: ${JSON.stringify(ring)}`);
  else {
    await unfold();
    await page.selectOption('#edForm', 'cluster');
    await page.waitForFunction((t) => window.__ed.ghost() && window.__ed.ghost().place.village === t, ring.at);
    await page.selectOption('#edForm', 'ring');
    await page.waitForFunction((t) => window.__ed.ghost() && window.__ed.ghost().place.ring === t, ring.at);
    await page.click('#edGhostPlace');
    await page.waitForFunction(() => window.__ed.st && window.__ed.st.farmsteads.length === 4);
    if (!(await page.evaluate(() => window.__ed.st.farmsteads.every((f) => f.fields.length > 0))))
      fail('a ring is kept without its fields');
    await page.click('#edUndo');
    await page.waitForFunction(() => !window.__ed.places().length && !window.__ed.st);
  }
  await unfold();
  await page.selectOption('#edForm', 'cluster');
  if (!(await pressUntil(await tries(-1), async () => (await placed()).farms > 0)))
    fail('no village could be placed on the meadows');
  const v1 = await placed();
  if (v1.villages !== 1 || v1.farms < 2 || v1.farms > 4 || (await page.locator('#edPlay').isDisabled()))
    fail(`a village placed: ${JSON.stringify(v1)}`);
  // laid things stay put (Kim, 20 Dec 2026): the village is kept as its houses and green, not laid again about its tile
  const kept = await page.evaluate(() => window.__ed.places());
  if (kept.some((p) => p.village !== undefined) || kept.filter((p) => p.farm !== undefined).length !== v1.farms)
    fail(`a village is not kept as its houses: ${JSON.stringify(kept)}`);
  // and each of its farms has its fields (Kim, 21 Dec 2026), as a row's do
  if (kept.some((p) => p.farm !== undefined && !kept.some((q) => q.field !== undefined && q.of === p.farm)))
    fail(`a cluster's farm is kept without a field: ${JSON.stringify(kept)}`);
  // with no tool held, a tap on a house opens its panel and Remove on the ring (Kim, 20 Dec 2026); each change is one step to undo
  await page.keyboard.press('Escape');
  const home = kept.find((p) => p.farm !== undefined).farm,
    homeAt = await page.evaluate((i) => {
      const w = window.__ed.w,
        c = window.__ed.cam,
        r = document.getElementById('stage').getBoundingClientRect();
      return [r.left + r.width / 2 + (w.hx[i] - c.x) * c.z, r.top + r.height / 2 + (w.hy[i] - c.y) * c.z];
    }, home);
  await page.mouse.click(homeAt[0], homeAt[1]);
  // its household in its panel (Kim, 20 Dec 2026): a person's age changed sets the household out person by person, kin and names kept
  await page.fill('.ed-hp[data-j="0"] .ed-hage', '61');
  await page.press('.ed-hp[data-j="0"] .ed-hage', 'Enter');
  await page.waitForFunction(
    (i) => window.__ed.places().some((p) => p.farm === i && p.people && p.people[0].age === 61 && p.people[0].given),
    home,
  );
  // Paint fields (Kim, 20 Dec 2026): a drag beside the house gives its farm fields, laid as one step when the pointer lifts
  const farmFields = () =>
    page.evaluate((i) => window.__ed.st.farmsteads.find((f) => f.house === i).fields.length, home);
  const before = await farmFields();
  await page.click('[data-edhh="paint"][data-kind="field"]');
  const step = await page.evaluate(() => window.__ed.w.HW * 2 * window.__ed.cam.z);
  await page.mouse.move(homeAt[0] - 2 * step, homeAt[1] + 1.5 * step);
  await page.mouse.down();
  await page.mouse.move(homeAt[0] + 2 * step, homeAt[1] + 1.5 * step, { steps: 10 });
  await page.mouse.up();
  await page.waitForFunction(
    ([i, n]) => window.__ed.st.farmsteads.find((f) => f.house === i).fields.length > n,
    [home, before],
  );
  await page.click('#edUndo');
  await page.keyboard.press('Escape');
  if ((await farmFields()) !== before) fail('Undo left fields painted');
  await page.mouse.click(homeAt[0], homeAt[1]);
  await page.click('[data-edhh="fill"][data-fill="couple"]');
  await page.waitForFunction((i) => window.__ed.places().some((p) => p.farm === i && p.fill === 'couple'), home);
  await page.click('#edUndo');
  await page.click('#edUndo');
  await page.waitForFunction((i) => window.__ed.places().some((p) => p.farm === i && p.fill === 'full'), home);
  // a house dragged (Kim, 21 Dec 2026: B step 4) goes where the pointer lifts; its fields stay where they lie, its own; the map stays
  await page.click('[data-edhh="paint"][data-kind="field"]');
  await page.mouse.move(homeAt[0] - 2 * step, homeAt[1] + 1.5 * step);
  await page.mouse.down();
  await page.mouse.move(homeAt[0] + 2 * step, homeAt[1] + 1.5 * step, { steps: 10 });
  await page.mouse.up();
  await page.waitForFunction(
    ([i, n]) => window.__ed.st.farmsteads.find((f) => f.house === i).fields.length > n,
    [home, before],
  );
  await page.keyboard.press('Escape');
  const fieldsOf = (i) =>
    page.evaluate((i) => {
      const f = window.__ed.st.farmsteads.find((g) => g.house === i);
      return f ? f.fields.map((x) => x.tile).sort((a, b) => a - b) : null;
    }, i);
  const fieldsWere = await fieldsOf(home);
  const spots = await page.evaluate((i) => {
    const w = window.__ed.w,
      s = window.__ed.st,
      c = window.__ed.cam,
      r = document.getElementById('stage').getBoundingClientRect(),
      out = [];
    for (let t = 0; t < w.N; t++) {
      const d = Math.hypot(w.hx[t] - w.hx[i], w.hy[t] - w.hy[i]) / (w.HW * 2);
      if (d < 2.5 || d > 5 || w.water[t] || w.river[t] || s.used.has(t)) continue;
      out.push({
        t,
        d,
        x: r.left + r.width / 2 + (w.hx[t] - c.x) * c.z,
        y: r.top + r.height / 2 + (w.hy[t] - c.y) * c.z,
      });
    }
    return out.sort((a, b) => a.d - b.d).slice(0, 12);
  }, home);
  const camAt = await page.evaluate(() => [window.__ed.cam.x, window.__ed.cam.y]);
  let movedTo = -1;
  for (const sp of spots) {
    await page.mouse.move(homeAt[0], homeAt[1]);
    await page.mouse.down();
    await page.mouse.move(sp.x, sp.y, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    if (await page.evaluate((t) => window.__ed.places().some((p) => p.farm === t), sp.t)) {
      movedTo = sp.t;
      break;
    }
  }
  if (movedTo < 0) fail('Move found no free tile for the house');
  else {
    const now = await fieldsOf(movedTo);
    if ((await page.evaluate(() => [window.__ed.cam.x, window.__ed.cam.y])).join() !== camAt.join())
      fail('a house dragged moved the map');
    if (JSON.stringify(now) !== JSON.stringify(fieldsWere))
      fail(`a house moved did not keep its fields in place: ${JSON.stringify({ fieldsWere, now })}`);
    if ((await page.evaluate(() => window.__ed.places())).some((p) => p.farm === home))
      fail('Move left the house where it was');
    await page.click('#edUndo');
    await page.waitForFunction((i) => window.__ed.places().some((p) => p.farm === i), home);
  }
  await page.click('#edUndo');
  if ((await farmFields()) !== before) fail('Undo left fields painted before the move');
  await unfold();
  await page.click('#edPlaces [data-place="farm"]');
  if (!(await pressUntil(await tries(v1.centre), async () => (await placed()).farms > v1.farms)))
    fail('no household could be placed near the village');
  const v2 = await placed();
  if (v2.villages !== 1 || v2.farms !== v1.farms + 1)
    fail(`a household placed near a village is not of it: ${JSON.stringify(v2)}`);
  // a place is one step: Undo takes the household away, Redo lays it again
  const farmsAre = (n) =>
    page
      .waitForFunction((n) => window.__ed.st && window.__ed.st.farmsteads.length === n, n, { timeout: 30000 })
      .then(
        () => true,
        () => false,
      );
  await page.click('#edUndo');
  if (!(await farmsAre(v1.farms))) fail('Undo did not take back the household placed');
  await page.click('#edRedo');
  if (!(await farmsAre(v2.farms))) fail('Redo did not lay the household again');
  await fresh('after the places are laid again on the world restored');
  // a field by the household; a road found from the green to the house, worn as a lane where nothing is built; each button has its icon
  const extra = () =>
    page.evaluate(() => {
      const s = window.__ed.st,
        w = s.w;
      let lane = 0;
      for (let i = 0; i < w.N; i++) lane += w.worn[i] === 3;
      return {
        fields: s.farmsteads.reduce((n, f) => n + f.fields.length, 0),
        lane,
        house: s.farmsteads[s.farmsteads.length - 1].house,
      };
    });
  const e0 = await extra();
  await unfold();
  await page.click('#edPlaces [data-place="field"]');
  if (!(await pressUntil(await tries(e0.house), async () => (await extra()).fields > e0.fields)))
    fail('no field could be placed by the household');
  const xy = (i) =>
    page.evaluate((i) => {
      const w = window.__ed.w,
        c = window.__ed.cam,
        r = document.getElementById('stage').getBoundingClientRect();
      return { x: r.left + r.width / 2 + (w.hx[i] - c.x) * c.z, y: r.top + r.height / 2 + (w.hy[i] - c.y) * c.z };
    }, i);
  await unfold();
  await page.click('#edPlaces [data-place="route"]');
  const from = await xy(v1.centre),
    to = await xy(e0.house);
  await page.mouse.click(from.x, from.y);
  await page.mouse.click(to.x, to.y);
  if (!(await ghosted())) fail('a road found shows no ghost');
  await page.waitForTimeout(400);
  const e1 = await extra();
  if (!(e1.lane > e0.lane) || !/1 road/.test(await page.locator('#edPlaced').innerText()))
    fail(`a road found: ${JSON.stringify([e0, e1])}`);
  // every place button is an icon (Look around too, since the editor took the game's buttons, 18 Dec 2026)
  if ((await page.locator('#edPlaces button svg').count()) !== (await page.locator('#edPlaces button').count()))
    fail('a place button has no icon');
  // an empty farm by the village, and a person placed in it, who founds its household and holds it
  const folk = () =>
    page.evaluate(() => {
      const s = window.__ed.st;
      return {
        n: s.pawns.length,
        hh: s.households.length,
        bare: s.farmsteads.filter((f) => f.household === null).length,
        last: s.farmsteads[s.farmsteads.length - 1].house,
        holder: s.households.length ? s.pawns[s.households[s.households.length - 1].holder].age : -1,
      };
    });
  const f0 = await folk();
  await unfold();
  await page.click('#edPlaces [data-place="empty"]');
  // on the forested island (VB-780) the meadow by the green is taken by the household and its field: the farm is sought further out, still
  // within SETTLE.centreApart (12 steps) of the centre, so that it is of the village
  if (!(await pressUntil(await tries(v1.centre, 11, 120), async () => (await folk()).bare > f0.bare)))
    fail('no empty farm could be placed near the village');
  const f1 = await folk();
  if (f1.n !== f0.n || f1.hh !== f0.hh || !/1 empty farm/.test(await page.locator('#edPlaced').innerText()))
    fail(`an empty farm: ${JSON.stringify([f0, f1])}`);
  await unfold();
  await page.click('#edPlaces [data-place="pawn"]');
  await unfold();
  await page.fill('#edPawnAge', '41');
  await page.selectOption('#edPawnSex', 'f');
  const door = await xy(f1.last);
  await page.mouse.click(door.x, door.y);
  await page.waitForTimeout(400);
  const f2 = await folk();
  if (f2.n !== f1.n + 1 || f2.hh !== f1.hh + 1 || f2.bare !== f0.bare || f2.holder !== 41)
    fail(`a person placed in an empty farm: ${JSON.stringify([f1, f2])}`);
  Object.assign(v2, { farms: v2.farms + 1 });
  Object.assign(e1, await extra()); // the game is held to all that is placed now
  await page.waitForTimeout(1500);
  if ((await placed()).t !== v2.t) fail('the picture of what is placed does not stand still');
  if (!/households in 1 village/.test(await page.locator('#edPlaced').innerText()))
    fail(`placed: ${await page.locator('#edPlaced').innerText()}`);
  // Play begins on what is placed
  await page.click('#edPlay');
  await page.waitForFunction(
    () =>
      window.__ed.st &&
      !window.__ed.demo &&
      window.__ed.st.scenario === 'manual' &&
      document.getElementById('loader').classList.contains('done'),
    null,
    { timeout: 180000 },
  );
  const g2 = await page.evaluate(() => {
    const s = window.__ed.st;
    return {
      farms: s.farmsteads.length,
      villages: s.villages.length,
      centre: s.villages[0].center,
      unsaved: window.__ed.unsaved,
      choose: !document.getElementById('choose').hidden,
    };
  });
  const e2 = await extra();
  if (e2.fields !== e1.fields || e2.lane !== e1.lane)
    fail(`the game's fields and roads are not those placed: ${JSON.stringify([e1, e2])}`);
  if (g2.farms !== v2.farms || g2.villages !== 1 || g2.centre !== v2.centre || g2.unsaved || !g2.choose)
    fail(`Play, placed by hand: ${JSON.stringify(g2)} for ${JSON.stringify(v2)}`);
  // only land painted by hand keeps a game from being saved: one with its people placed by hand comes back the same, and plays on the same
  const resumed = await page.evaluate(() => {
    const { st, w } = window.__ed,
      Sim = VB.sim,
      save = () => JSON.stringify(Sim.save(st));
    Sim.advance(st, 1); // before their first step the pawns stand idle, and a load has them wait
    const was = save(),
      land = VB.gen.generate(w.seed, { ...w.made });
    let r = land.next();
    while (r.done !== true) r = land.next();
    r.value.made = w.made;
    const again = Sim.load(r.value, JSON.parse(was)),
      same = JSON.stringify(Sim.save(again)) === was;
    Sim.advance(st, 24);
    Sim.advance(again, 24);
    return { same, played: JSON.stringify(Sim.save(again)) === save() };
  });
  if (!resumed.same || !resumed.played) fail(`a game placed by hand, saved and loaded: ${JSON.stringify(resumed)}`);
  // back in the editor what was placed stands again; one taken away, then all
  await page.click('#chooseWatch');
  await mainMenu(page);
  await landing();
  await page.click('#landEdit');
  await raised();
  if ((await placed()).farms !== v2.farms) fail('the editor lost what was placed when a game was played');
  await unfold();
  await page.click('#edUnplace');
  await page.waitForTimeout(400);
  if ((await placed()).farms !== 0 || !(await page.locator('#edPlay').isDisabled()))
    fail('Remove all left something placed, or Play offered');

  await browser.close();
  if (errors.length) {
    console.log(`browser-editor: ${errors.length} failure(s)`);
    process.exit(1);
  }
  console.log(
    'browser-editor: a world alone on the stage, its tools in one scene, raised again as the parameters ask; the open game kept aside and ' +
      'brought back; the brush lays cover and deposits; a village, a household, a field, a road, an empty farm and a person placed by hand; Play starts a game on the world as made',
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
