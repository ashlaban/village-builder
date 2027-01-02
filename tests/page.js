// @suite integration
// The page in verify (VB-409): the built page in jsdom on a 36 by 26 island (a size added to the page's own here, which start at 120 by
// 85), a founders game started from the address's hash, some days run through the speed buttons, and each panel opened once: whom to
// play, the overlays, the People sheet, a farm's card and its tabs, a pawn's card and its History tab, a village's Customs tab, the
// Debug and the family tree. A quick check that the page loads, runs and draws its panels without an
// error, in about 3 seconds; tests/smoke.js (the tiny map, a year skipped, regenerating, the goodwill rows, the tree's
// paths) and the Chromium scripts hold the rest at night.
const { openPage } = require('./lib/dompage');
const SEED = 18; // its island of this size holds the founders' two villages
const t0 = Date.now();
let patched = 0;
const P = openPage({
  label: 'PAGE',
  painted: [1, 0, 0], // one chunk of the nearest level painted in full, the rest left blank (tests/lib/dompage)
  url: `https://x.test/#sx${SEED}`,
  patch: (html) =>
    html
      .replace(/const SIZES = \{ t:/, () => {
        patched++;
        return 'const SIZES = { x: [36, 26], t:';
      })
      .replace('function meter(o) {', () => {
        patched++;
        return 'window.__meter = (o) => meter(o); function meter(o) {';
      })
      .replace('function setSpeed(v) {', () => {
        patched++;
        return 'window.__speed = (v) => setSpeed(v); function setSpeed(v) {';
      })
      .replace('function selectPawn(', () => {
        patched++;
        return 'window.__selectPawn = (id) => selectPawn(id); function selectPawn(';
      })
      .replace('/^#([svohp]?)([tsml]?)(\\d{1,9})$/', () => {
        patched++;
        return '/^#([svohp]?)([tsmlx]?)(\\d{1,9})$/';
      })
      .replace('function fieldReckoning(fd) {', () => {
        patched++;
        return 'window.__reckon = (fd) => ({ ...fieldReckoning(fd), icons: YIELD_PARTS }); function fieldReckoning(fd) {';
      })
      .replace('function closeTop() {', () => {
        patched++;
        return 'window.__ui = { ui, u2Folds, u2Fold, buildMode }; function closeTop() {';
      })
      .replace('const chunks = new Map();', () => {
        patched++;
        return 'const chunks = new Map(); window.__lod = { chunks, w: () => w, st: () => st, T: () => T, size: (l) => LV[l].size, zoom(z) { cam.z = zt = z; }, zMin: () => zMin(), intro: () => !!intro, pending: () => pending, over: () => stagePainted.over };';
      })
      .replace(/const t0 = performance\.now\(\);\s*while \(performance\.now\(\) - t0 < budget\) \{/, () => {
        patched++;
        return 'const t0 = performance.now(); let __n = 0; while (window.__lodSteps ? __n++ < window.__lodSteps : performance.now() - t0 < budget) {';
      }),
});
const { doc, win, fail, tick, q, qa, $ } = P;
if (patched !== 9) {
  fail(
    `the page's sizes, its hash, its chunks or the painter's budget were not found to patch (${patched} of 9 patched)`,
  );
  process.exit(1);
}
const shown = (id) => !$(id).hidden;
const ckey2 = (o) => 2e6 + o.cy * 1000 + o.cx; // page/chunks' key of an overview chunk
const click = (el, what) => {
  if (!el) {
    fail(`no ${what} to click`);
    return false;
  }
  el.click();
  tick(2);
  return true;
};

async function main() {
  await P.until(() => $('loader').classList.contains('done'), 30000, 'the game'); // a bound for a stuck page, not a budget
  const built = Date.now() - t0;
  console.log('built', built, 'ms |', $('meta').textContent);
  if (!/36 by 26 tiles/.test($('meta').textContent))
    fail(`the game is not on the small island: ${$('meta').textContent}`);
  // whom to play opens on a new game, paused; Watch only closes it
  if (!shown('choose') || !q('#chooseCard .person')) fail('a new game does not open whom to play with a household');
  $('chooseWatch').click();
  tick(5);
  if (shown('choose')) fail('Watch only leaves whom to play open');
  // some days as fast as it goes (a frame at 30x costs as much to draw and runs a fiftieth of the hours), then at 30x
  const st = () => P.seeded,
    day0 = Math.floor(st().t / 24);
  win.__speed(Infinity);
  for (let k = 0; k < 400 && st().t / 24 < day0 + 2.5; k++) tick(1); // as fast as it goes is as much as a frame's time allows
  win.__speed(30);
  tick(10);
  const days = Math.floor(st().t / 24) - day0;
  if (days < 2) fail(`the game ran ${days} days`);
  console.log('ran', days, 'days');
  win.__speed(1);
  tick(2);
  // The field's panel lays out the yield the simulation itself reckons (sim/fields yieldParts, ordinary), never a copy of the rule: on a
  // field with every factor at work, each has its row, the year's losses too, and the rows' product is its count
  {
    // the first fields are made once the ground has thawed
    while (!st().farmsteads.some((f) => f.fields.length)) win.VB.sim.advance(st(), 24);
    const F = win.VB['sim/fields'],
      own = st().farmsteads.flatMap((f) => f.fields)[0],
      fd = { ...own, crop: 'wheat', bore: 'wheat', stage: 'growing', nutrients: 0.8, inherent: 0.7, part: 0.5 };
    Object.assign(fd, { tilth: 0.1, tilthAt: st().t, trampled: 1, browsed: 1 });
    const R = win.__reckon(fd),
      parts = F.yieldParts(st(), fd),
      nameless = parts.filter(([k]) => !R.icons[k]).map(([k]) => k),
      shown = parts.filter(([, x]) => Math.abs(x - 1) > 0.005);
    if (nameless.length) fail(`factors of a field's yield the panel has no name for: ${nameless.join(' ')}`);
    if (R.total !== Math.round(F.ordinary(st(), fd))) fail(`the field's panel says ${R.total}, not its one count`);
    if (
      R.lines.length !== shown.length + 3 ||
      !['Same crop again', 'Part sown'].every((n) => R.lines.some((l) => l[1] === n))
    )
      fail(`the field's reckoning leaves a factor out: ${R.lines.map((l) => l[1]).join()}`);
  }
  // Esc closes the one thing open over the map; the main menu opens only over a bare map
  {
    const U = win.__ui,
      esc = () => doc.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
      folds = () => U.u2Folds().filter(([, f]) => !f.hidden);
    const things = [
      ...U.u2Folds().map(([k]) => [`the fold ${k}`, () => U.u2Fold(k), () => folds().length > 0]),
      ["a tile's panel", () => (U.ui.at = st().farmsteads[0].house), () => U.ui.at >= 0],
      ['build mode', () => U.buildMode(), () => U.ui.bmode],
    ];
    for (const [what, open, isOpen] of things) {
      open();
      if (!isOpen()) fail(`${what} did not open`);
      esc();
      if (isOpen()) fail(`Esc left ${what} open`);
      if (shown('landing')) fail(`Esc opened the main menu over ${what}`);
      $('landing').hidden = true;
    }
    esc();
    if (!shown('landing')) fail('Esc over a bare map does not open the main menu');
    esc();
    if (shown('landing')) fail('Esc on the main menu does not go back to the game');
  }
  // VB-1492: the close chunks over a tile whose trees changed stay on screen, every frame, until their replacements are painted; dropped
  // at once, they showed the blurry overview through their holes for the frames the repaints took
  {
    const lod = win.__lod;
    win.__speed(0);
    lod.zoom(1);
    for (let k = 0; k < 300 && (lod.T() !== 0 || lod.pending()); k++) tick(1);
    const T = lod.T(),
      s = lod.size(T),
      wd = lod.w();
    const shownAt = () => [...lod.chunks.entries()].filter(([, c]) => c.l === T && c.spr.visible);
    const before = shownAt(),
      mid = before[Math.floor(before.length / 2)];
    const tile =
      mid &&
      [...wd.hx.keys()].find((i) => Math.floor(wd.hx[i] / s) === mid[1].cx && Math.floor(wd.hy[i] / s) === mid[1].cy);
    if (T !== 0 || lod.pending() || tile === undefined)
      fail(`no close view painted in full to repaint (level ${T}, ${lod.pending()} areas left)`);
    else {
      lod.st().treeDirty.add(tile);
      let frames = 0,
        holes = 0,
        left = 1,
        swapped = 0;
      for (; frames < 100 && left; frames++) {
        tick(1);
        left = swapped = 0;
        for (const [k, c] of before) {
          const now = lod.chunks.get(k);
          if (!now || !now.spr.visible || now.spr.destroyed) holes++;
          else if (now.stale) left++;
          else if (now !== c) swapped++;
        }
      }
      if (holes || left || !swapped)
        fail(
          `a repaint left ${holes} holes in the close view over ${frames} frames, ${swapped} of ${before.length} chunks replaced, ${left} not yet`,
        );
      console.log(`repainted ${swapped} of ${before.length} close chunks over ${frames} frames, ${holes} holes`);
    }
    win.__speed(1);
    tick(2);
  }
  // VB-1491: the overview is repainted by the budgeted painter, as the close levels are: every one of its chunks stays resident and on
  // screen through the repaint, the old picture until its replacement is done. Painted one step a frame here, the repaint takes frames;
  // painted whole in the frame of the change, as before, no chunk was ever stale or replaced.
  {
    const lod = win.__lod,
      screen = P.APP.screen,
      was = { ...screen };
    Object.assign(screen, { width: 120, height: 80 }); // a window small enough that the whole island is seen at the overview's level
    win.__speed(0);
    for (let k = 0; k < 400 && lod.intro(); k++) tick(1); // the opening glide sets the zoom while it lasts
    lod.zoom(lod.zMin());
    for (let k = 0; k < 100 && lod.T() !== 2; k++) tick(1);
    const s = lod.size(2),
      wd = lod.w();
    const before = [...lod.chunks.entries()].filter(([, c]) => c.l === 2);
    const tiles = before.map(([, c]) =>
      [...wd.hx.keys()].find((i) => Math.floor(wd.hx[i] / s) === c.cx && Math.floor(wd.hy[i] / s) === c.cy),
    );
    if (lod.T() !== 2 || !before.length || tiles.some((t) => t === undefined))
      fail(`no overview to repaint (level ${lod.T()}, ${before.length} chunks)`);
    else {
      win.__lodSteps = 1;
      for (const t of tiles) {
        lod.st().treeDirty.add(t);
        lod.st().biomeDirty.add(t);
      }
      let frames = 0,
        holes = 0,
        hidden = 0,
        staleFrames = 0,
        left = 1;
      for (; frames < 200 && left; frames++) {
        tick(1);
        left = 0;
        let stale = 0;
        for (const [k] of before) {
          const now = lod.chunks.get(k);
          if (!now || now.spr.destroyed) holes++;
          else if (!now.spr.visible) hidden++;
          else if (now.stale) stale++;
        }
        if (stale) staleFrames++;
        left = stale;
      }
      win.__lodSteps = 0;
      const swapped = before.filter(([k, c]) => lod.chunks.get(k) && lod.chunks.get(k) !== c).length;
      const kept = before.filter(([k]) => {
        const o = lod.over().find((x) => ckey2(x) === k);
        return o && !o.stale && o.canvas === lod.chunks.get(k).canvas;
      }).length;
      if (holes || hidden || left || swapped !== before.length || staleFrames < 2 || kept !== before.length)
        fail(
          `an overview repaint: ${holes} frames missing a chunk, ${hidden} hidden, ${swapped} of ${before.length} replaced over ${frames} frames (${staleFrames} showing the old picture, ${left} not done), ${kept} kept for a world set aside`,
        );
      console.log(
        `repainted ${swapped} of ${before.length} overview chunks over ${frames} frames, the old picture shown for ${staleFrames}, ${holes} holes`,
      );
      // VB-1490: a tile whose ground changed with no tree stage changed (only st.biomeDirty) is repainted too, and the set cleared
      const t = tiles[0],
        k0 = before[0][0],
        was0 = lod.chunks.get(k0);
      lod.st().biomeDirty.add(t);
      let f = 0;
      for (; f < 200 && (lod.st().biomeDirty.size || lod.chunks.get(k0) === was0 || lod.chunks.get(k0).stale); f++)
        tick(1);
      if (lod.st().biomeDirty.size || lod.chunks.get(k0) === was0)
        fail(
          `a tile in biomeDirty alone: ${lod.st().biomeDirty.size} left, its overview chunk not repainted after ${f} frames`,
        );
      else console.log(`a tile in biomeDirty alone repainted its overview chunk in ${f} frames`);
    }
    Object.assign(screen, was);
    lod.zoom(1);
    tick(2);
    win.__speed(1);
    tick(2);
  }
  // the overlays on and off, by their keys (page/overlays: L, O, J), the old map bar's list being gone
  const press = (k) => win.dispatchEvent(new win.KeyboardEvent('keydown', { key: k, bubbles: true }));
  for (const [b, key, want] of [['l'], ['o', 'groundKey', /Bedrock/], ['j', 'reachKey', /Walking time/]]) {
    press(b);
    tick(3);
    if (key && (!shown(key) || !want.test($(key).textContent))) fail(`the overlay of ${b} shows no key`);
    press(b);
    tick(2);
    if (key && shown(key)) fail(`the overlay of ${b} keeps its key when off`);
  }
  // Debug: a moving round runs; a selected pawn is killed
  $('u2Dbg').click();
  tick(3);
  if (!$('dbgWhen').textContent) fail('the Debug panel says nothing of when');
  // the performance report (page/perf): with no clipboard here it stands in a box to copy by hand
  q('[data-act="perf"]').click();
  await new Promise((r) => setTimeout(r, 0));
  const report = $('dbgReport').value;
  for (const part of ['seed', '## Frames while running', '## Simulation', 'ms a game day', 'Work counters'])
    if (!report.includes(part)) fail(`the performance report lacks "${part}": ${report.slice(0, 600)}`);
  if (/undefined|NaN/.test(report))
    fail(`the performance report holds an unknown: ${/.{40}(undefined|NaN).{0,20}/s.exec(report)[0]}`);
  q('[data-act="move"]').click();
  if (!/^Everyone asked/.test($('dbgMsg').textContent)) fail(`everyone asks now: ${$('dbgMsg').textContent}`);
  const S = win.__lod.st(),
    victim = S.pawns.find((p) => p.died === null && !(S.player && p.id === S.player.pawn)); // by the hook: the old People sheet went
  if (victim) {
    win.__selectPawn(victim.id); // Debug stays open
    tick(3);
    q('[data-act="kill"]').click();
    if (!/has died/.test($('dbgMsg').textContent)) fail(`the debug kill: ${$('dbgMsg').textContent}`);
    tick(10);
  }
  // the family tree draws, and each of its views shows its person
  press('t');
  tick(2);
  const nodes = qa('#treeSvg g.tn').length;
  if (!nodes) fail('the family tree is empty');
  else {
    q('#treeSvg g.tn:not(.dead)').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    for (const mode of ['line', 'desc']) {
      q(`#treeModes [data-mode="${mode}"]`).click();
      if (!q('#treeSvg g.tn.focus')) fail(`the ${mode} view does not show its person`);
    }
  }
  $('treeClose').click();
  tick(2);
  // Options (VB-1161): the main menu opens it, and a choice is kept
  click($('u2Menu'), 'main menu');
  if (!shown('landing')) fail('the main menu did not open');
  click($('landOptions'), 'Options');
  if (!shown('optionsScreen')) fail('Options did not open');
  else {
    const kept = (key) => {
      try {
        return win.localStorage.getItem(key);
      } catch (e) {
        return undefined;
      }
    };
    // the map's decorations and the natural landmarks: each choice taken and kept, and back to the first
    for (const [list, key, ks] of [
      ['decorList', 'vb.decor', ['half', 'few', 'full']],
      ['marksList', 'vb.landmarks', ['off', 'on']],
    ])
      for (const k of ks) {
        click(q(`#${list} [data-choice="${k}"]`), `${k} of ${list}`);
        const on = qa(`#${list} [aria-checked="true"]`).map((b) => b.dataset.choice);
        if (on.join() !== k) fail(`${k} of ${list} was not chosen`);
        if (kept(key) !== undefined && kept(key) !== k) fail(`${k} of ${list} was not kept`);
      }
    click($('optionsClose'), 'Close');
    if (shown('optionsScreen') || !shown('landing')) fail('Options did not close back to the main menu');
  }
  // The guide (VB-1124): the main menu opens it; a row a kind of work, read from sim/kinds, so a kind added appears with no change to the
  // page; a thing a row names leads to what makes and uses it; Escape closes it back to the menu; plan mode's links open it at a row.
  click($('landGuide'), 'Guide');
  const KINDS = win.VB['sim/kinds'].KINDS,
    names = new Set(Object.values(KINDS).map((K) => K.name));
  if (!shown('guideScreen')) fail('the guide did not open from the main menu');
  else if (qa('#guideBody [data-kind]').length !== names.size)
    fail(`the guide lists ${qa('#guideBody [data-kind]').length} kinds of work, not the ${names.size} sim/kinds names`);
  else {
    const brew = q('#guideBody [data-kind="brew"]');
    if (!brew || !brew.querySelector('[data-guide-thing="firewood"]'))
      fail("the guide's Brew row does not name the firewood it needs");
    click(brew.querySelector('[data-guide-thing="firewood"]'), 'firewood, in the Brew row');
    const fw = q('#guideBody [data-thing="firewood"]');
    if (
      !fw ||
      !fw.open ||
      !fw.querySelector('[data-guide-kind="firewood"]') ||
      !fw.querySelector('[data-guide-kind="brew"]')
    )
      fail(
        'firewood in the guide does not say it is made by cutting firewood (VB-1653: at the house, from timber) and used by brewing',
      );
    // the Deeds chapter (VB-1537): a row for each verb of sim/commands, by the name and line it registers with
    click(q('#guideTabs [data-guide-tab="deeds"]'), 'the Deeds chapter');
    const VERBS = win.VB['sim/commands'].VERBS;
    if (qa('#guideBody [data-deed]').length !== Object.keys(VERBS).length)
      fail(
        `the guide lists ${qa('#guideBody [data-deed]').length} deeds, not the ${Object.keys(VERBS).length} verbs of sim/commands`,
      );
    else if (
      !/Give/.test((q('#guideBody [data-deed="give"]') || {}).textContent || '') ||
      !/gift/.test((q('#guideBody [data-deed="give"]') || {}).textContent || '')
    )
      fail("the guide's Give row does not say it offers a gift");
    click(q('#guideTabs [data-guide-tab="crops"]'), 'the Crops chapter');
    if (!q('#guideBody [data-crop="rye"]')) fail("the guide's crops do not list rye");
    $('guideScreen').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    tick(2);
    if (shown('guideScreen') || !shown('landing')) fail('the guide did not close back to the main menu on Escape');
    // a plan-mode link (the Plan tab's key, the plan tool's banner) opens it at its row
    const link = doc.createElement('a');
    link.dataset.guide = 'work:break';
    doc.body.appendChild(link);
    click(link, 'a link to the guide');
    if (!shown('guideScreen') || !(q('#guideBody [data-kind="break"]') || {}).open)
      fail('a link marked data-guide="work:break" did not open the guide at Break new ground');
    link.remove();
    click($('guideClose'), 'Close the guide');
  }
  click($('landBack'), 'Resume');
  tick(30);
  console.log('chunks asked for by level:', P.baked.join(', '), '| left blank', P.blank);
  console.log(`page ok: ${days} days run, ${nodes} in the tree; built in ${built} ms, ${Date.now() - t0} ms in all`);
}
main()
  .catch((e) => fail(e.stack || e.message))
  .then(() => process.exit(P.failed ? 1 : 0));
