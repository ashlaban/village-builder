// @suite extended
// Browser smoke test on the new interface (page/ui2): loads index.html in real Chromium (Playwright), PixiJS served from node_modules in
// place of the CDN. Generates a Tiny Populous Villages map; checks whole steps drawn between, whom to play, a year skipped, the drawings
// freed and redrawn alone, and the camera on the played pawn's farm; fails on any console or page error.
const { builtPage, routeAssets } = require('./lib/page');
const { chromium } = require('playwright'),
  fs = require('fs'),
  path = require('path');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..'),
  pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const errors = [],
  fail = (m) => {
    errors.push(m);
    console.error('BROWSER FAIL:', m);
  };
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined }),
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(60000);
  page.on('console', (m) => {
    if (m.type() === 'error') fail('console.error: ' + m.text());
  });
  page.on('pageerror', (e) => fail('page error: ' + (e.stack || e.message)));
  await page.route(/^https?:\/\//, (r) =>
    /pixi(\.min)?\.js/.test(r.request().url())
      ? r.fulfill({ contentType: 'application/javascript', body: pixi })
      : r.fulfill({
          contentType: 'text/css',
          body: '',
        }),
  );
  await routeAssets(page);
  await page.route('https://village.test/', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: browserHTML(
        builtPage()
          .replace('app.ticker.add((tk) => {', 'app.ticker.maxFPS = 12; app.ticker.add((tk) => {')
          .replace(
            'let st = null,\n  speed = 1,\n  selPawn = -1;',
            'let st = null,\n  speed = 1,\n  selPawn = -1; window.__play = { get st() { return st; }, Sim, focusPawn, ' +
              'get speed() { return speed; }, get choose() { return choose; }, ' +
              'look: (i) => { stopIntro(); followPlayed = false; cam.x = w.hx[i]; cam.y = w.hy[i]; cam.z = zt = 1.5; vel.x = vel.y = 0; }, ' +
              'tool: () => tool && { kind: tool.kind, sites: tool.sites.slice() }, cam: () => ({ x: cam.x, y: cam.y }), gliding: () => !!intro, ' +
              'drawn: () => ({ farms: farmDrawn.map((a) => a.slice()), villages: villageDrawn.map((a) => a.slice()), rigs: rigs.slice() }), ' +
              'drawings: () => { const h = app.renderer.graphicsContext._gpuContextHash; let n = 0; for (const k in h) if (h[k]) n++; return n; }, render: () => app.render(), ' +
              'set st(v) { st = v; }, world: () => w, ticker: () => app.ticker, setSpeed: (v) => { speed = v; }, advance: (dt) => advanceSimulation(dt), ' +
              'rebuilding: () => rebuild.size, stepping: () => stepping(), standing: (a) => standing(a), place: () => { placePawns(); return { drawX, drawY, stepShare }; }, ' +
              'unplay: () => { Sim.uninhabit(st); followPlayed = false; }, ' +
              'skip: (days) => { for (let d = 0; d < days; d++) Sim.command(st, { actor: null, verb: "skip", args: { hours: Sim.DAY }, source: "debug" }); st.visualDirty = true; } };',
          ),
      ),
    }),
  );
  await page.goto('https://village.test/');
  await page.waitForFunction(() => !document.getElementById('landing').hidden, null, { timeout: 60000 });
  await page.evaluate(() => {
    document.getElementById('genScenario').value = 'populous';
    document.getElementById('genSize').value = 't';
    document.getElementById('genIsles').value = ''; // the seed's land as this test knows it
    document.getElementById('genSeed').value = '7';
    document.getElementById('genForm').dispatchEvent(new Event('submit', { cancelable: true }));
  });
  await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, {
    timeout: 90000,
  });
  await page.waitForTimeout(1000);
  // Whole steps, drawn between (VB-244): from the new game's state, a game day run by the page's own pacing (advanceSimulation) at two frame
  // rates ends in the state Sim.advance gives headless, here in node; and each frame draws every pawn on the segment between its two
  // last places (or where it is, indoors, come out or placed). The ticker is stopped meanwhile, so only the frames given here run.
  {
    const data = await page.evaluate(() => {
      window.__play.ticker().stop();
      return JSON.stringify(window.__play.Sim.save(window.__play.st));
    });
    const runs = [];
    for (const [fps, speed] of [
      [60, 30],
      [24, 10],
    ]) {
      runs.push(
        await page.evaluate(
          ([fps, speed, data]) => {
            const P = window.__play,
              { Sim } = P,
              home = P.st,
              R = VB['sim/rules'],
              w = P.world();
            // each load on a world of its own, freshly generated, as Sim.load asks and the page's loader gives (VB-1654): the game's world
            // carries the fields its run made since (w.shut, made at the first day's sweep), which a save made before them does not reset
            const fresh = () => {
              const it = VB.gen.generate(w.seed, { cols: w.COLS, rows: w.ROWS, lat: w.lat });
              let r;
              while (!(r = it.next()).done);
              return r.value;
            };
            const st = Sim.load(fresh(), JSON.parse(data)),
              tick0 = st.tick,
              faults = [],
              last = [];
            // the furthest pawn a walks in a step: over the cheapest ground there is, or the cheapest point of its way, which over the small
            // hexes is longer than from tile to tile and yet takes the same hours (sim/smallhex smallWay)
            const least = VB['sim/routes'].ROUTE.minStep,
              farOf = (a) =>
                ((R.SPEED * w.HW) / R.TICKS / (a.path || []).reduce((m, p) => Math.min(m, p[2] ?? 1), least)) * 1.01 +
                1e-6;
            P.st = st;
            P.setSpeed(speed);
            let frames = 0,
              between = 0;
            try {
              while (st.tick < tick0 + Sim.DAY * R.TICKS || P.stepping()) {
                P.advance(1 / fps);
                frames++;
                if (P.stepping()) continue; // a step left half done draws no frame: the picture stays (page/speed, page/animate)
                const d = P.place();
                for (const a of st.agents) {
                  if (st.pawns[a.id].died !== null) continue;
                  const x = d.drawX[a.id],
                    y = d.drawY[a.id],
                    i = a.id;
                  // at work on a field it walks its rows (VB-472): drawn within the tile, from the tick its work began
                  if (a.leg && a.leg.kind === 'work' && a.job && Sim.KINDS[a.job.kind].field && !a.inside) {
                    if (!(Math.hypot(x - st.w.hx[a.job.site], y - st.w.hy[a.job.site]) <= 19))
                      faults.push(`frame ${frames}: pawn ${i} off its field's rows`);
                    continue;
                  }
                  // at a craft with a place of its own it stands there, about its site's tile (page/workart standPlace)
                  if (P.standing(a)) {
                    if (!(Math.hypot(x - st.w.hx[a.job.site], y - st.w.hy[a.job.site]) <= 2 * st.w.R))
                      faults.push(`frame ${frames}: pawn ${i} off the place of its work`);
                    continue;
                  }
                  const [ax, ay] = Sim.placeOf(st, a); // a walker's place from its leg (VB-473)
                  // drawn where it is, or ahead along its leg by less than a step, and from one frame to the next never further than a step
                  const own = farOf(a),
                    far = Math.max(own, last[i] ? last[i][3] : 0), // of the way it ended since the last frame, too
                    dev = Math.hypot(x - ax, y - ay),
                    jump = last[i] ? Math.hypot(x - last[i][0], y - last[i][1]) - far * (st.tick - last[i][2]) : 0;
                  if (dev > own) faults.push(`frame ${frames}: pawn ${i} more than a step from where it is`);
                  else if (jump > far) faults.push(`frame ${frames}: pawn ${i} jumped`);
                  else if (dev > 0 && d.stepShare > 0) between++;
                  last[i] = [x, y, st.tick, own];
                }
              }
            } finally {
              P.st = home;
              P.setSpeed(0);
            }
            const hs = Sim.load(fresh(), JSON.parse(data));
            Sim.advance(hs, (st.tick - tick0) / R.TICKS); // headless, as many whole steps
            return {
              fps,
              speed,
              frames,
              steps: st.tick - tick0,
              between,
              faults: faults.slice(0, 5),
              save: JSON.stringify(Sim.save(st)),
              headless: JSON.stringify(Sim.save(hs)),
            };
          },
          [fps, speed, data],
        ),
      );
    }
    await page.evaluate(() => window.__play.ticker().start());
    // Headless in node too: the same but for a pawn's stride, whose last bits differ between node's V8 and Chromium's (a float of a Math
    // function; reported, not failed: the engines' arithmetic is not this task's, VB-244).
    const VB = require('../src/load.js'),
      { sha } = require('./lib/canon.js'),
      d0 = JSON.parse(data);
    const fresh = () => {
      const it = VB.gen.generate(d0.seed, { cols: d0.cols, rows: d0.rows, lat: d0.lat });
      let r;
      while (!(r = it.next()).done);
      return r.value;
    };
    const lines = [];
    for (const run of runs) {
      const same = run.save === run.headless;
      if (!same)
        fail(
          `the page at ${run.fps} frames a second, ${run.speed}x, ends ${run.steps} steps on in another state than Sim.advance headless`,
        );
      if (run.faults.length) fail(`drawn between steps at ${run.fps} fps: ${run.faults.join('; ')}`);
      if (!run.between) fail(`at ${run.fps} fps no pawn was drawn between two places`);
      const st = VB.sim.load(fresh(), JSON.parse(data)); // a world of its own for each run, as in the page
      VB.sim.advance(st, run.steps / VB['sim/rules'].TICKS);
      const want = VB.sim.save(st),
        got = JSON.parse(run.save),
        fields = new Set();
      for (const k of Object.keys(want.state))
        if (JSON.stringify(want.state[k]) !== JSON.stringify(got.state[k])) fields.add(k);
      if (fields.has('agents')) {
        want.state.agents.forEach((x, i) => {
          for (const f of Object.keys(x || {}))
            if (JSON.stringify(x[f]) !== JSON.stringify((got.state.agents[i] || {})[f])) fields.add('agents.' + f);
        });
      }
      lines.push(
        `${run.fps} fps ${run.speed}x: ${run.frames} frames, ${run.steps} steps, ${same ? 'the' : 'not the'} headless state (${sha(run.save)}), ` +
          `${run.between} pawn-frames drawn between; node: ${fields.size ? 'differs in ' + [...fields].join(', ') : 'the same'}`,
      );
    }
    console.log(`browser: whole steps: ${lines.join('; ')}`);
  }
  // Whom to play (VB-339): a new game opens the choosing mode, paused, on the scenario's suggestion, a holder (VB-210). A click on another
  // farm's house on the map chooses its household, a click on one of its grown people chooses them, and Play as plays that pawn, shows the new
  // interface's dock and leaves the game paused.
  await page.waitForSelector('#choose:not([hidden])');
  const opened = await page.evaluate(() => {
    const { st, Sim, choose } = window.__play;
    return {
      sug: choose.sug,
      pawn: choose.pawn,
      played: st.player,
      holder: choose.sug >= 0 && Sim.isHolder(st, choose.sug),
      stories: document.querySelectorAll('#chooseStories .story').length,
    };
  });
  if (opened.played !== null) fail('a pawn is played before one is chosen');
  if (!opened.holder || opened.pawn !== opened.sug)
    fail(`the mode does not open on the suggestion, a holder: ${JSON.stringify(opened)}`);
  if (!opened.stories) fail('no story archetype is offered');
  const farm = await page.evaluate(() => {
    const { st, choose } = window.__play,
      sug = st.farmsteads[st.households[st.pawns[choose.sug].household].farmstead];
    const f = st.farmsteads.find(
      (g) =>
        g !== sug &&
        g.household !== null &&
        !st.households[g.household].dissolved &&
        st.households[g.household].members.filter((m) => st.pawns[m].age >= 18).length >= 2,
    );
    window.__play.look(f.house);
    return f.id;
  });
  await page.waitForTimeout(400);
  const view = await page.locator('canvas').first().boundingBox();
  await page.mouse.click(view.x + view.width / 2, view.y + view.height / 2);
  await page.waitForTimeout(200);
  if ((await page.evaluate(() => window.__play.choose.farm)) !== farm)
    fail("a click on a farm's house does not choose that farm");
  const people = await page.locator('#chooseCard .person:not([disabled])').count();
  if (people < 2) fail(`the chosen farm shows ${people} people who may be played`);
  const person = page.locator('#chooseCard .person:not([disabled])').nth(1),
    chosen = +(await person.getAttribute('data-p'));
  await person.click();
  if ((await page.evaluate(() => window.__play.choose.pawn)) !== chosen)
    fail('a click on a person does not choose them');
  if (!/Play as/.test(await page.locator('#choosePlay').textContent()))
    fail('the bar does not offer to play the chosen person');
  for (const part of ['Can', 'Ahead'])
    if (!(await page.locator('#chooseCard h3', { hasText: part }).count()))
      fail(`the person's details have no ${part}`);
  await page.click('#choosePlay');
  await page.waitForSelector('#u2PlanBtn:visible'); // the plan itself is put away in a new game
  const left = await page.evaluate(() => ({
    pawn: window.__play.st.player && window.__play.st.player.pawn,
    speed: window.__play.speed,
    auto: window.__play.Sim.controlOf(window.__play.st, window.__play.st.player.pawn).auto,
    open: !document.getElementById('choose').hidden,
  }));
  if (left.pawn !== chosen) fail(`Play as played ${left.pawn}, not the chosen ${chosen}`);
  if (left.open) fail('the mode stays open after Play as');
  // Kim, 28 Dec 2026: a new game starts paused, and the pawn chosen is planned by hand
  if (left.speed !== 0) fail(`a new game starts at speed ${left.speed}, not paused`);
  if (left.auto) fail('a new game starts with automatic planning on');
  // VB-1145: a glide lasts 1.1 s of frame time, and a frame counts for at most 50 ms (page/frame), so under 20 frames a second it
  // outlasts any wait by the clock: the camera is read once the glide has ended, not after a time
  const glided = () => page.waitForFunction(() => !window.__play.gliding(), null, { timeout: 60000 });
  // VB-1027: Play as leaves the camera on the played pawn's farm, wherever the pawn is
  await page.waitForTimeout(300);
  await glided();
  const off = await page.evaluate(() => {
    const { st } = window.__play,
      w = window.__play.world(),
      c = window.__play.cam(),
      f = st.farmsteads[st.households[st.pawns[st.player.pawn].household].farmstead];
    return Math.hypot(c.x - w.hx[f.house], c.y - w.hy[f.house]) / w.R;
  });
  if (!(off < 1)) fail(`Play as left the camera ${off.toFixed(1)} tiles from the played pawn's farm`);
  // the debug corner under the main menu (Kim, 7 Dec): its drawer unfolds under it, and closes again
  await page.click('#u2Dbg');
  if (!(await page.locator('#drawer [data-act="skip1"]').isVisible()))
    fail("the main menu's Debug does not show the debug drawer");
  await page.click('#drawerClose');
  if (await page.locator('#drawer').isVisible()) fail('the debug drawer stays open after its close');
  // a year skipped, as the debug drawer's Skip a year does, with no pawn played
  await page.evaluate(() => {
    window.__play.unplay();
    window.__play.skip(window.__play.Sim.YEAR_DAYS);
  });
  // A rebuilt farm's drawings are freed (VB-441): after eight more rebuilds of the farms, each one drawn, the renderer holds about as many
  // Graphics contexts as after the first. Destroyed without their contexts, every fence and house of every rebuild stayed in its cache.
  {
    const rebuilt = async () => {
      await page.evaluate(() => {
        window.__play.st.visualDirty = true;
      });
      await page.waitForFunction(() => !window.__play.st.visualDirty);
      return page.evaluate(() => {
        window.__play.render();
        return window.__play.drawings();
      });
    };
    const first = await rebuilt();
    let last = first;
    for (let k = 0; k < 8; k++) last = await rebuilt();
    if (!(first > 10)) fail(`the renderer holds ${first} Graphics contexts after a rebuild: the check counts nothing`);
    if (last > first * 1.5 + 10)
      fail(
        `the renderer holds ${last} Graphics contexts after nine rebuilds of the farms, ${first} after one: the old ones are kept`,
      );
  }
  // One farm, one village and one rig redrawn alone (VB-442): what they drew is taken down and drawn anew, and every other farm's, village's
  // and pawn's drawing is the very object it was.
  {
    // the game stands still meanwhile: a step of it may change another farm
    await page.evaluate(() => {
      const P = window.__play;
      P.was = P.speed;
      P.setSpeed(0);
    });
    // what the rebuilds above asked for is drawn over several frames (page/settlement rebuildRound): all of it first
    await page.waitForFunction(() => !window.__play.st.visualDirty && !window.__play.rebuilding());
    await page.evaluate(() => {
      const P = window.__play,
        st = P.st;
      P.kept = P.drawn();
      P.shown = P.kept.rigs.findIndex((r) => r && r.root.visible); // a rig is held only while its pawn is near the view
      st.farmDirty.add(1);
      st.villageDirty.add(0);
      if (P.shown >= 0) st.rigDirty.add(P.shown);
    });
    await page.waitForFunction(() => {
      const st = window.__play.st;
      return !st.farmDirty.size && !st.villageDirty.size && !st.rigDirty.size;
    });
    const bad = await page.evaluate(() => {
      const P = window.__play,
        was = P.kept,
        now = P.drawn(),
        out = [];
      const same = (a, b) => a.length === b.length && a.every((o, k) => o === b[k]);
      if (!was.farms[1].length || !was.farms[1].every((o) => o.destroyed))
        out.push("farm 1's old drawings were not taken down");
      if (!now.farms[1].length || now.farms[1].some((o) => o.destroyed || !o.parent))
        out.push('farm 1 was not drawn again');
      if (!was.villages[0].every((o) => o.destroyed) || now.villages[0].some((o) => o.destroyed))
        out.push('village 0 was not redrawn');
      now.farms.forEach((a, id) => {
        if (id !== 1 && !same(a, was.farms[id])) out.push(`farm ${id} was redrawn with farm 1`);
      });
      now.villages.forEach((a, id) => {
        if (id !== 0 && !same(a, was.villages[id])) out.push(`village ${id} was redrawn with village 0`);
      });
      if (P.shown < 0) out.push('no pawn is in view: the check of its rig checks nothing');
      else if (now.rigs[P.shown] === was.rigs[P.shown] || !was.rigs[P.shown].root.destroyed)
        out.push('the rig of the pawn shown was not remade');
      now.rigs.forEach((r, id) => {
        if (id !== P.shown && was.rigs[id] && r !== was.rigs[id])
          out.push(`the rig of pawn ${id} was remade with pawn ${P.shown}'s`);
      });
      P.setSpeed(P.was);
      delete P.was;
      delete P.kept;
      return out.slice(0, 5);
    });
    for (const m of bad) fail(m);
  }
  // A farmer out at a fair with the ox cart whose ox was sold there is drawn: every frame threw until they were home (1 Jan 2027).
  const carter = await page.evaluate(() => {
    const P = window.__play,
      { st, Sim } = P;
    P.setSpeed(0);
    const a = st.agents.find((q) => {
      const p = st.pawns[q.id],
        hh = p.died === null && p.household !== null && st.households[p.household];
      return hh && hh.farmstead !== null && !Sim.team(st, hh);
    });
    if (!a) return false;
    a.inside = false;
    st.households[st.pawns[a.id].household].carts = [
      { kind: 'ox', cond: 1, structure: 1, built: 0, by: a.id, fair: true },
    ];
    P.look(st.farmsteads[st.households[st.pawns[a.id].household].farmstead].house);
    return true;
  });
  if (!carter) fail('no farmer without a team to send to the fair');
  await page.waitForTimeout(1000);
  await browser.close();
  if (errors.length) {
    console.log(`browser: ${errors.length} error(s)`);
    process.exit(1);
  }
  console.log(
    'browser: no console or page errors (generate, whole steps drawn between, whom to play, the debug corner, skip a year, drawings freed and redrawn alone, the camera on the played farm)',
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
