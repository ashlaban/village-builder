// @suite extended
// The old interface's panels (Kim, 4 Dec: the classic interface goes): the browser smoke test as it was before tests/browser.js moved
// to the new interface, kept so each old panel stays checked until it is removed or brought to the new interface; a check goes with its
// panel. Loads index.html in real Chromium (Playwright), PixiJS served from node_modules in place of the CDN; generates a Tiny Populous
// Villages map, skips a year, opens each panel, and fails on any console or page error.
const { classicPage } = require('./lib/page');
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
  // Play as and Stop playing are the Debug panel's (VB-221): the played pawn is fixed but for it and for a death
  const playSelected = async () => {
    await page.evaluate(() => window.__play.drawer('debug'));
    await page.click('[data-act="play"]');
    await page.waitForSelector('#playBox [data-play="auto"]');
  };
  const stopPlaying = async () => {
    await page.evaluate(() => window.__play.drawer('debug'));
    await page.click('[data-act="unplay"]');
    await page.click('#drawerClose');
  };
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
  await page.route('https://village.test/', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: browserHTML(
        classicPage()
          .replace('app.ticker.add((tk) => {', 'app.ticker.maxFPS = 12; app.ticker.add((tk) => {')
          .replace(
            'let st = null,\n  speed = 1,\n  selPawn = -1;',
            'let st = null,\n  speed = 1,\n  selPawn = -1; window.__play = { get st() { return st; }, Sim, focusPawn, ' +
              'get speed() { return speed; }, get choose() { return choose; }, ' +
              'look: (i) => { stopIntro(); followPlayed = false; cam.x = w.hx[i]; cam.y = w.hy[i]; cam.z = zt = 1.5; vel.x = vel.y = 0; }, ' +
              'selectFarm, cam: () => ({ x: cam.x, y: cam.y }), gliding: () => !!intro, ' +
              'drawn: () => ({ farms: farmDrawn.map((a) => a.slice()), villages: villageDrawn.map((a) => a.slice()), rigs: rigs.slice() }), ' +
              'drawings: () => { const h = app.renderer.graphicsContext._gpuContextHash; let n = 0; for (const k in h) if (h[k]) n++; return n; }, render: () => app.render(), ' +
              'set st(v) { st = v; }, world: () => w, ticker: () => app.ticker, setSpeed: (v) => { speed = v; }, advance: (dt) => advanceSimulation(dt), ' +
              'place: () => { placePawns(); return { drawX, drawY, stepShare }; }, drawer: (t) => openDrawer(t), ' +
              "actions: () => { openPanel('actions'); renderActions(); } };",
          ),
      ),
    }),
  );
  await page.goto('https://village.test/');
  await page.waitForFunction(() => !document.getElementById('landing').hidden, null, { timeout: 60000 });
  await page.evaluate(() => {
    document.getElementById('genScenario').value = 'populous';
    document.getElementById('genSize').value = 't';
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
            const far = ((R.SPEED * w.HW) / R.TICKS / VB['sim/routes'].ROUTE.minStep) * 1.01 + 1e-6;
            P.st = st;
            P.setSpeed(speed);
            let frames = 0,
              between = 0;
            try {
              while (st.tick < tick0 + Sim.DAY * R.TICKS) {
                P.advance(1 / fps);
                frames++;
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
                  const [ax, ay] = Sim.placeOf(st, a); // a walker's place from its leg (VB-473)
                  // drawn where it is, or ahead along its leg by less than a step, and from one frame to the next never further than a step
                  const dev = Math.hypot(x - ax, y - ay),
                    jump = last[i] ? Math.hypot(x - last[i][0], y - last[i][1]) - far * (st.tick - last[i][2]) : 0;
                  if (dev > far) faults.push(`frame ${frames}: pawn ${i} more than a step from where it is`);
                  else if (jump > far) faults.push(`frame ${frames}: pawn ${i} jumped`);
                  else if (dev > 0 && d.stepShare > 0) between++;
                  last[i] = [x, y, st.tick];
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
  // farm's house on the map chooses its household, a click on one of its grown people chooses them, and Play as plays that pawn, opens its
  // actions and gives the game back its speed.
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
  await page.waitForSelector('#playBox [data-play="auto"]');
  const left = await page.evaluate(() => ({
    pawn: window.__play.st.player && window.__play.st.player.pawn,
    speed: window.__play.speed,
    open: !document.getElementById('choose').hidden,
  }));
  if (left.pawn !== chosen) fail(`Play as played ${left.pawn}, not the chosen ${chosen}`);
  if (left.open) fail('the mode stays open after Play as');
  if (left.speed !== 1) fail(`the game goes on at ${left.speed}, not the speed it had before (1)`);
  await stopPlaying();
  await page.evaluate(() => window.__play.drawer('debug'));
  await page.click('[data-act="skip1"]');
  await page.waitForFunction(() => document.getElementById('dbgMsg').textContent.startsWith('Skipped'), null, {
    timeout: 90000,
  });
  await page.click('#drawerClose');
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
    await page.evaluate(() => {
      const P = window.__play,
        st = P.st;
      P.kept = P.drawn();
      st.farmDirty.add(1);
      st.villageDirty.add(0);
      st.rigDirty.add(2);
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
      if (now.rigs[2] === was.rigs[2]) out.push('the rig of pawn 2 was not remade');
      now.rigs.forEach((r, id) => {
        if (id !== 2 && id < was.rigs.length && r !== was.rigs[id])
          out.push(`the rig of pawn ${id} was remade with pawn 2's`);
      });
      delete P.kept;
      return out.slice(0, 5);
    });
    for (const m of bad) fail(m);
  }
  const landOverlay = () => page.keyboard.press('l'); // by its key: the old map bar's list is gone
  // the old dock went (Kim, 9 Dec 2026): People and the family tree by their keys; Debug and Actions by the page's own
  // functions (window.__play), as the new interface's corner and the cards open them
  for (const k of ['l', 'p', 't', 'l']) {
    if (k === 'l') await landOverlay();
    else await page.keyboard.press(k);
    await page.waitForTimeout(500);
    if (k === 't') await page.click('#treeClose');
  }
  // the History tab (VB-099) of a village, a farm and a pawn, with each filter by kind
  await page.keyboard.press('p');
  await page.click('#settlers .village-block > summary');
  await page.click('#settlers [data-village]');
  // the village's own card went (Kim, 10 Dec 2026): its green's card keeps the History tab; the farm and the pawn come from the People sheet
  for (const next of [null, '#settlers [data-farm]', '#tileList [data-pawn]']) {
    if (next) {
      await page.click('#tabFacts');
      if (next.startsWith('#settlers')) await page.keyboard.press('p');
      await page.click(next);
    }
    await page.click('#tabHistory');
    await page.waitForSelector('#historyList time');
    for (const kind of await page.$$('#historyKinds button')) await kind.click();
    await page.click('#historyKinds [data-history=""]');
  }
  // VB-1145: a glide lasts 1.1 s of frame time, and a frame counts for at most 50 ms (page/frame), so under 20 frames a second it
  // outlasts any wait by the clock: the camera is read once the glide has ended, not after a time
  const glided = () => page.waitForFunction(() => !window.__play.gliding(), null, { timeout: 60000 });
  // Playing a pawn (VB-210): play as a holder of age with a farm.
  await page.click('[data-speed="0"]');
  const played = await page.evaluate(() => {
    // a holder of age whose farm has free land within a field's reach, for the plan panel's tile below (the first farms of a packed
    // village have none: VB-1027)
    const { st } = window.__play,
      F = VB['sim/fieldplans'],
      walk = VB['sim/walking'].walkable(st.w);
    const room = (h) => {
      const f = st.farmsteads[h.farmstead];
      let n = 0;
      for (const t of VB['sim/hex'].bfs(st.w, f.house, 4, walk).dist.keys()) if (F.fieldWhy(st, f, h, t) === null) n++;
      return n >= 3;
    };
    const hh = st.households.find(
      (h) =>
        !h.dissolved &&
        h.holder !== null &&
        st.pawns[h.holder].age >= 18 &&
        h.farmstead !== null &&
        st.farmsteads[h.farmstead].household === h.id &&
        room(h),
    );
    window.__play.focusPawn(hh.holder);
    return hh.holder;
  });
  await playSelected();
  if ((await page.evaluate(() => window.__play.st.player && window.__play.st.player.pawn)) !== played)
    fail('Play as did not inhabit the pawn');
  // VB-1027: Play as leaves the camera on the played pawn's farm, wherever the pawn is; and opening the People sheet does not move it
  {
    await page.waitForTimeout(300);
    await glided();
    const at = () =>
      page.evaluate(() => {
        const { st } = window.__play,
          w = window.__play.world(),
          c = window.__play.cam(),
          f = st.farmsteads[st.households[st.pawns[st.player.pawn].household].farmstead];
        return { off: Math.hypot(c.x - w.hx[f.house], c.y - w.hy[f.house]) / w.R, x: c.x, y: c.y };
      });
    const a = await at(); // the glide's last frame may still settle: a move is more than a world unit
    if (!(a.off < 1)) fail(`Play as left the camera ${a.off.toFixed(1)} tiles from the played pawn's farm`);
    await page.keyboard.press('p');
    await page.waitForTimeout(1500);
    await glided();
    const b = await at();
    if (Math.hypot(b.x - a.x, b.y - a.y) > 1)
      fail(`opening the People sheet moved the camera: ${JSON.stringify(a)} to ${JSON.stringify(b)}`);
    await page.evaluate(() => window.__play.drawer('debug'));
    await page.click('[data-act="play"]');
    await page.waitForSelector('#playBox [data-play="auto"]'); // the sheet as Play as left it
    await page.waitForTimeout(1500);
    await glided();
  }
  if (!(await page.locator('#actionSheet').isVisible())) fail("the played pawn's sheet is not shown");
  // the automatic behaviour off, the queue emptied: in working hours the pawn takes no work once its job in hand is done
  await page.click('#playBox [data-play="auto"]');
  while (await page.locator('#playBox [data-play="unqueue"]').count())
    await page.locator('#playBox [data-play="unqueue"]').first().click();
  const idle = await page.evaluate(() => {
    const { st, Sim } = window.__play,
      id = st.player.pawn,
      a = st.agents[id],
      working = () => {
        const h = Sim.cal(st.t).hour;
        return h >= 7 && h < 17;
      };
    // start early in the day, so the 40 steps below (4 hours) end before the work hours do, whatever the hour the run began at
    const early = () => {
      const h = Sim.cal(st.t).hour;
      return h >= 7 && h < 11;
    };
    for (let n = 0; n < 4800 && (a.job || !early()); n++) Sim.advance(st, 0.1);
    let free = 0;
    for (let n = 0; n < 40 && working(); n++) {
      Sim.advance(st, 0.1);
      if (a.job) return `took ${a.job.kind} at ${Sim.cal(st.t).hour.toFixed(1)}`;
      free++;
    }
    return Sim.controlOf(st, st.player.pawn).auto
      ? 'the switch is still on'
      : free >= 10
        ? null
        : `only ${free} steps seen in working hours`;
  });
  if (idle) fail(`automatic behaviour off: ${idle}`);
  await page.waitForTimeout(600);
  if (!/off/.test(await page.locator('#playBox [data-play="auto"]').textContent()))
    fail('the switch does not show off');
  await stopPlaying();
  if (await page.evaluate(() => window.__play.st.player !== null)) fail('Stop playing left a pawn played');
  // skip to the next event (VB-234): offered while a pawn is played; the run goes ahead and the page pauses at a named stop
  // the button follows the page's next refresh, not the click
  await page
    .locator('#skipBtn')
    .waitFor({ state: 'hidden', timeout: 5000 })
    .catch(() => fail('Skip is offered with no pawn played'));
  await playSelected();
  const skipT = await page.evaluate(() => window.__play.st.t);
  await page.click('#skipBtn');
  await page.waitForSelector('#skipNote', { timeout: 240000 });
  const skipped = await page.evaluate(() => {
    const { st, Sim } = window.__play,
      note = document.getElementById('skipNote');
    return {
      t: st.t,
      why: note.dataset.why,
      known: !!Sim.SKIP[note.dataset.why],
      text: note.textContent,
      paused: document.querySelector('[data-speed="0"]').getAttribute('aria-pressed'),
      pressed: document.getElementById('skipBtn').getAttribute('aria-pressed'),
    };
  });
  if (!skipped.known || !/^Skip stopped, .+: .+/.test(skipped.text))
    fail(`the skip did not stop at a named event: ${JSON.stringify(skipped)}`);
  if (skipped.paused !== 'true' || skipped.pressed !== 'false')
    fail(`the page is not paused after the skip: ${JSON.stringify(skipped)}`);
  if (!(skipped.t > skipT) || skipped.t - skipT > 1153) fail(`the skip ran from ${skipT} to ${skipped.t}`);
  await page.click('#skipNote');
  // until my task ends (VB-477): the same skip, stopped at the end of the pawn's leg or task, or what concerns its household
  {
    await page
      .locator('#taskBtn')
      .waitFor({ state: 'visible', timeout: 5000 })
      .catch(() => fail('Until my task ends is not offered'));
    const t0 = await page.evaluate(() => window.__play.st.t);
    // an event at the very hour the last skip stopped (two at once: the frost on a farm's crop beside the skip's own stop) is told first,
    // with no time run: the note is read and the run asked again, as a player would (at most 15 times: a frost tells each crop and load it takes)
    let r = null;
    for (let k = 0; k < 15 && !(r && r.t > t0); k++) {
      if (r) await page.click('#skipNote');
      await page.click('#taskBtn');
      await page.waitForSelector('#skipNote', { timeout: 240000 });
      r = await page.evaluate(() => ({
        t: window.__play.st.t,
        text: document.getElementById('skipNote').textContent,
        paused: document.querySelector('[data-speed="0"]').getAttribute('aria-pressed'),
        pressed: document.getElementById('taskBtn').getAttribute('aria-pressed'),
      }));
    }
    if (!/^Stopped, .+: .+/.test(r.text) || r.paused !== 'true' || r.pressed !== 'false' || !(r.t > t0))
      fail(`until my task ends: ${JSON.stringify(r)}`);
    console.log(`browser: until my task ends ran ${(r.t - t0).toFixed(1)} h: ${r.text}`);
    await page.click('#skipNote');
  }
  await stopPlaying();
  // succession (VB-213, VB-1121): the played holder is killed from the debug drawer; the page pauses and shows its successor by the customs
  await playSelected();
  await page.click('[data-speed="1"]');
  await page.evaluate(() => window.__play.drawer('debug'));
  const heir = await page.evaluate((dead) => window.__play.Sim.successor(window.__play.st, dead), played);
  await page.click('[data-act="kill"]');
  // Kim, 4 Dec: no choice and no pause, only a notification: the player goes on as the successor at once, and the box says so with an OK
  await page.waitForSelector('#succession:not([hidden]) button[data-news]');
  // the death's news may have closed the drawer itself (since 8 Dec); else it is closed here
  if (await page.locator('#drawerClose').isVisible())
    await page.click('#drawerClose', { timeout: 5000 }).catch(() => {});
  const after = await page.evaluate((dead) => {
    const { st, Sim } = window.__play;
    return {
      pawn: st.player.pawn,
      events: Sim.recordOf(st, { pawn: dead, life: true })
        .filter((e) => e.kind === 'player')
        .map((e) => e.text),
      text: document.getElementById('succession').textContent,
      paused: document.querySelector('[data-speed="0"]').getAttribute('aria-pressed'),
    };
  }, played);
  if (!heir || after.pawn !== heir.id || !/went on as its /.test(after.events[after.events.length - 1]))
    fail(`the successor was not gone on as: ${JSON.stringify({ heir, after })}`);
  if (!/has died\. You now play /.test(after.text)) fail(`the change is not told: ${JSON.stringify(after)}`);
  if (after.paused === 'true') fail("the page paused at the played pawn's death");
  await page.click('#succession button[data-news]');
  await page.waitForFunction(() => document.getElementById('succession').hidden);
  await stopPlaying();
  // a marriage offer in the page (VB-273): the played pawn's match waits from its asking; the panel asks, the answer No leaves both unmarried
  // and the refusal is in the pawn's History tab. The state is the same island at the round, made in the page as tests/offers.js makes it.
  {
    await page.evaluate(() => window.__play.setSpeed(0));
    const ids = await page.evaluate(() => {
      const P = window.__play,
        { Sim } = P,
        w0 = P.world();
      // each state on a world fresh from the generator, as tests/offers.js makes them: a run writes its world (stones picked, trees felled)
      const fresh = () => {
        const it = VB.gen.generate(7, { cols: w0.COLS, rows: w0.ROWS });
        let r;
        while (!(r = it.next()).done);
        return r.value;
      };
      let people = 7; // the seed of the island's people: the first at which a man of the round, when played, is asked (VB-342)
      const make = () => {
        const s = Sim.seed(fresh(), people, 'populous');
        s.naturalDeaths = false;
        for (const h of s.households) h.grain.barley += 5000;
        return s;
      };
      const round = (s) => {
        const rs = new Set(Object.values(s.rng));
        rs.forEach((r) => {
          r.fix = 0;
        });
        try {
          Sim.movingRound(s);
        } finally {
          rs.forEach((r) => {
            delete r.fix;
          });
        }
      };
      // the year's askings, each on its pawn's word (VB-693: a match is asked by a spokesman and answered at the round, so the offer
      // waits for the played pawn from its asking); `waits`: the open offers the pawn has an answer to give in
      const ask = (s) => {
        const rs = new Set(Object.values(s.rng));
        rs.forEach((r) => {
          r.fix = 0;
        });
        try {
          for (const e of [...s.asking]) if (s.pawns[e.pawn].alive) VB['sim/asking'].askFor(s, e.pawn);
        } finally {
          rs.forEach((r) => {
            delete r.fix;
          });
        }
      };
      const waits = (s, id) => s.offers.filter((o) => o.answers.some((x) => x.by === id && x.yes === null));
      window.__waits = (id) => waits(window.__play.st, id).length;
      let wed;
      for (; !wed && people < 40; wed || people++) {
        const a = make(),
          mark = a.record.length;
        round(a);
        wed = a.record
          .slice(mark)
          .filter((e) => typeof e === 'object' && !e.self && e.kind === 'married')
          .find((e) => {
            const probe = make();
            Sim.inhabit(probe, e.pawn);
            ask(probe);
            const w = waits(probe, e.pawn);
            return w.length === 1 && w[0].basis === 'match' && w[0].gives.man === e.pawn;
          });
      }
      const s = make();
      Sim.inhabit(s, wed.pawn);
      P.st = s;
      P.focusPawn(wed.pawn);
      window.__round = () => ask(s);
      const o = (() => {
        const probe = make();
        Sim.inhabit(probe, wed.pawn);
        ask(probe);
        return waits(probe, wed.pawn)[0];
      })();
      return { man: wed.pawn, woman: o.wants.woman };
    });
    await page.waitForTimeout(500); // a frame sees the world, then the askings are held and the page is told of its offer
    ids.open = await page.evaluate((id) => {
      window.__round();
      return window.__waits(id);
    }, ids.man);
    if (ids.open !== 1) fail(`no offer waits for the played pawn: ${JSON.stringify(ids)}`);
    await page.evaluate(() => window.__play.actions());
    await page.waitForSelector('#playBox .offer [data-play="answer"][data-yes="false"]', { timeout: 5000 });
    const asked = await page.evaluate(() => ({
      text: document.querySelector('#playBox .offer').textContent,
      before: document
        .querySelector('#playBox .offer')
        .compareDocumentPosition(document.querySelector('#playBox .queue, #playBox .hint')),
    }));
    if (!/would marry/.test(asked.text) || (!(asked.before & 4) && !(asked.before & 2)))
      fail(`the question is not asked: ${JSON.stringify(asked)}`);
    await page.locator('#playBox .offer').scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      document.querySelector('#playBox .offer').scrollIntoView({ block: 'start' });
    });
    if (process.argv.includes('--shot')) await page.screenshot({ path: path.join(root, 'docs/img/vb273-offer.png') }); // re-take the committed picture
    await page.click('#playBox .offer [data-play="answer"][data-yes="false"]');
    await page.waitForFunction(() => !document.querySelector('#playBox .offer'), null, { timeout: 5000 });
    const done = await page.evaluate((ids) => {
      const { st, Sim } = window.__play,
        R = VB['sim/records'];
      return {
        open: window.__waits(ids.man),
        spouses: [R.spouseOf(st, ids.man), R.spouseOf(st, ids.woman)],
        ask: !!document.querySelector('#playBox .offer'),
      };
    }, ids);
    if (done.open || done.ask || done.spouses.some((x) => x !== null)) fail(`the answer No: ${JSON.stringify(done)}`);
    await page.evaluate(() => window.__play.drawer('debug'));
    await page.click('[data-act="unplay"]');
    await page.click('#drawerClose');
    await page.evaluate((id) => window.__play.focusPawn(id), ids.man);
    await page.click('#tabHistory');
    await page.waitForSelector('#historyList time');
    if (!/refused/.test(await page.locator('#historyList').textContent()))
      fail('the refusal is not in the History tab');
  }
  await page.waitForTimeout(1000);
  await browser.close();
  if (errors.length) {
    console.log(`browser: ${errors.length} error(s)`);
    process.exit(1);
  }
  console.log(
    'browser: no console or page errors (generate, skip a year, land on, settlers, culture, tree, land off, the History tab of a village, a farm and a pawn; play a pawn: the automatic behaviour off and the pawn idle in working hours, a skip to the next event, its death and going on as its heir, a marriage offer answered No)',
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
