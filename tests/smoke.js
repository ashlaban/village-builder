// @suite extended
// The page in jsdom, at night (docs/testing.md): the tiny map, its panels, a year skipped and regenerating, in the new interface (since
// 11 Dec 2026; the old one is going).
// Its quick sibling in verify is tests/page.js; the harness both load the page with is tests/lib/dompage.js.
const fs = require('fs'),
  path = require('path');
const P = require('./lib/dompage').openPage({
  label: 'SMOKE',
  spring: true,
  // a jump of the camera, as a player's on the map (the page keeps its camera in its closure)
  patch: (h) =>
    h.replace(
      'const cam = { x: 0, y: 0, z: 0.2 };',
      'const cam = { x: 0, y: 0, z: 0.2 }; window.__zoom = (z) => { const was = cam.z; cam.z = z; return was; }; window.__look = (x, y) => { stopIntro(); vel.x = vel.y = 0; cam.x = x; cam.y = y; }; window.__overlay = (id) => chooseOverlay(id); ' +
        'window.__drawer = (t) => openDrawer(t); window.__select = (id) => selectPawn(id); window.__speed = (v) => setSpeed(v); window.__tree = () => openTree();',
    ),
}); // a spring start (VB-2120): the herds out and the carts at work by the checks
const { win, doc, fail, tick } = P;
// the old dock went (Kim, 9 Dec 2026): its panels are opened by the page's own functions, as the keys and cards do
// an overlay on or off, as its row in the old map bar's list did (page/overlays; the list went with the bar)
const overlay = (id) => win.__overlay(id);
const names = [
  'water',
  'waves',
  'lod2',
  'lod1',
  'lod0',
  'fields',
  'fences',
  'grid',
  'regions',
  'objects',
  'overtext',
  'labels',
  'hover',
  'shadows',
  'clouds',
];
const state = () => {
  const lay = P.APP.stage.children[0].children;
  return names
    .map((n, k) => `${n}:${lay[k].children.length}/${lay[k].children.filter((c) => c.visible).length}`)
    .join(' ');
};
// the objects layer, found by its name's place in the page's own list of layers (page/setup), so that a layer added there moves no check
const layerNames = [
  ...fs
    .readFileSync(path.join(__dirname, '../src/page/setup.js'), 'utf8')
    .match(/for \(const k of \[([\s\S]*?)\n\]\)/)[1]
    .matchAll(/^  '(\w+)'/gm),
].map((m) => m[1]);
const layer = (name) => P.APP.stage.children[0].children[layerNames.indexOf(name)],
  objectsLayer = () => layer('objects'),
  fieldsLayer = () => layer('fields');
const start = Date.now();
const generate = (scenario, size, seed) => {
  doc.getElementById('genScenario').value = scenario;
  doc.getElementById('genSize').value = size;
  doc.getElementById('genIsles').value = ''; // the seed's land as this test knows it
  doc.getElementById('genSeed').value = seed;
  doc.getElementById('genForm').dispatchEvent(new win.Event('submit', { cancelable: true }));
};
let started = false;
const iv = setInterval(async () => {
  if (!started) {
    if (Date.now() - start > 90000) {
      fail('the generation screen never appeared');
      process.exit(1);
    }
    if (doc.getElementById('landing').hidden) return;
    const docs = [...doc.querySelectorAll('#landing #genDocs a')].map((a) => a.getAttribute('href')).join(' ');
    if (
      docs !==
      'docs/roadmap.html docs/usage.html docs/agents.html BACKLOG.html QUESTIONS.html docs/future/index.html docs/stats/index.html docs/icons.html'
    )
      fail(
        `the main menu links "${docs}", not the roadmap, token use, skills and agents, backlog, open questions, future ideas, stats and icons`,
      );
    started = true;
    generate('heirs', 't', '7');
    return;
  }
  if (!doc.getElementById('loader').classList.contains('done')) {
    if (Date.now() - start > 90000) {
      fail('loader timeout');
      process.exit(1);
    }
    return;
  }
  clearInterval(iv);
  if (globalThis.__ran) return;
  globalThis.__ran = 1;
  console.log('built', Date.now() - start, 'ms |', doc.getElementById('meta').textContent);
  // whom to play (VB-339): a new game opens the choosing mode, paused, on a farm and a person; Watch only closes it with no one played
  if (doc.getElementById('choose').hidden) fail('a new game does not open whom to play');
  if (!doc.querySelector('#chooseCard .person') || !doc.querySelector('#chooseStories .story'))
    fail('whom to play shows no household or no archetype');
  doc.getElementById('chooseWatch').click();
  if (!doc.getElementById('choose').hidden || doc.body.classList.contains('choosing'))
    fail('Watch only leaves whom to play open');
  win.__speed(1); // a new game starts paused (Kim, 28 Dec 2026): the player starts it
  let t = Date.now();
  tick(300);
  console.log(
    'after intro (300 frames,',
    Date.now() - t,
    'ms):',
    state(),
    '| lod:',
    doc.getElementById('lod').hidden ? 'idle' : doc.getElementById('lod').textContent,
  );
  t = Date.now();
  let n = 0;
  while (!doc.getElementById('lod').hidden && n < 2000) {
    tick(1);
    n++;
  }
  console.log('settled after', n, 'more frames', Date.now() - t, 'ms:', state());
  const q = (s) => doc.querySelector(s),
    qa = (s) => [...doc.querySelectorAll(s)];
  // a farm with a cart draws one (VB-410): a hand cart given to a household adds one visible sprite to the objects layer (objectsLayer; `names` above is older)
  const zoomed = win.__zoom(1); // close enough for people and their carts to be drawn (page/talk PAWN_Z), whatever the view the map opened at
  {
    // the carts in sight, by their anchor (page/animate cartSprite; the wells share it, and stay): people come and go indoors meanwhile
    const vis = () => objectsLayer().children.filter((c) => c.visible && c.anchor && c.anchor.y === 0.85).length;
    const hh = P.st.households.find((h) => !h.dissolved && h.farmstead !== null),
      before = vis();
    hh.carts.push({ kind: 'hand', cond: 0.3, built: P.st.t, by: null });
    tick(3);
    if (vis() !== before + 1) fail(`a farm given a hand cart draws ${vis() - before} more sprites, not 1`);
    hh.carts.pop();
    tick(3);
    if (vis() !== before) fail('a cart taken away is still drawn');
    // a cart out with a pawn (VB-410), taken as the simulation takes it (sim/carts take): drawn at the pawn, not below the house, with the
    // team ahead of an ox cart; home again, it stands below the house
    {
      const C = win.VB['sim/carts'],
        // at home, idle: one away on a journey is not drawn
        free = (m) => {
          const x = P.st.agents[m];
          return x && !x.inside && !x.job && x.away === undefined;
        },
        hh2 = P.st.households.find((h) => !h.dissolved && h.farmstead !== null && h.members.some(free));
      const a = P.st.agents[hh2.members.find(free)];
      hh2.carts.length = 0;
      hh2.carts.push({ kind: 'hand', cond: 1, built: P.st.t, by: null });
      tick(3);
      const objs = objectsLayer().children;
      const saved = { job: a.job, hand: a.hand, path: a.path, leg: a.leg, x: a.x, y: a.y };
      // it stands still, the clock stopped, well away from its house and the cart's place there: a walker is drawn along its leg (sim
      // poseOf), not at its x and y
      win.__speed(0);
      a.path = a.leg = null;
      a.x = P.st.w.hx[P.st.farmsteads[hh2.farmstead].house] + 60;
      a.y = P.st.w.hy[P.st.farmsteads[hh2.farmstead].house];
      // a pawn with no job: one at the plough has its team drawn with it, and the team would leave with the phase (not the cart's doing)
      a.job = a.job || { kind: 'haul', farm: P.st.farmsteads[hh2.farmstead] };
      a.hand = { good: 'hay', n: 60, look: 'hay', from: null };
      tick(3);
      const home = vis();
      C.take(P.st, hh2, a.id, false);
      tick(3);
      const near = objs.filter(
        (o) => o.visible && o.anchor.y === 0.85 && Math.hypot(o.position.x - a.x, o.position.y - a.y) < 14,
      );
      if (!C.out(P.st, hh2.carts[0])) fail('the cart given to a pawn is not out');
      if (near.length !== 1) fail(`a cart out with its pawn is drawn ${near.length} times at the pawn`);
      if (vis() !== home)
        fail(`a cart out leaves ${vis() - home} more sprites visible than at home: it is drawn twice`);
      C.leave(P.st, hh2, a.id);
      Object.assign(a, saved);
      tick(3);
      if (objs.some((o) => o.visible && o.anchor.y === 0.85 && Math.hypot(o.position.x - a.x, o.position.y - a.y) < 1))
        fail('a cart home is still drawn at its pawn');
      if (vis() !== home) fail('a cart home is not drawn below the house again');
      win.__speed(1);
    }
    // a pawn leading a cow home (VB-429), as sim/exchange's `lead` job has it (a load drawn as a cow): the animal is drawn beside it, and
    // not once the pawn has delivered it
    {
      const hh3 = P.st.households.find(
        (h) =>
          !h.dissolved &&
          h.farmstead !== null &&
          h.members.some((m) => P.st.agents[m] && !P.st.agents[m].inside && !P.st.agents[m].job),
      );
      const a = P.st.agents[hh3.members.find((m) => !P.st.agents[m].inside && !P.st.agents[m].job)],
        objs = objectsLayer().children;
      const saved = { job: a.job, hand: a.hand, x: a.x, y: a.y, path: a.path };
      const cows = () => objs.filter((o) => o.visible && o.anchor.y === 0.92).length;
      const base = cows();
      a.job = { kind: 'lead', farm: P.st.farmsteads[hh3.farmstead] };
      a.hand = { good: 'cow', n: 1, look: 'cow', from: null };
      tick(3);
      if (cows() !== base + 1) fail(`a pawn leading a cow is drawn with ${cows() - base} animals beside it, not 1`);
      // with the household's want naming a giver that has a cow, the animal is the giver's: its herd does not draw it as well (VB-616)
      const givers = P.st.households.filter(
        (h) =>
          !h.dissolved &&
          h.herds.some((id) => P.st.herds[id].head && P.st.herds[id].head.some((x) => x.kind === 'cow')),
      );
      const plan = P.st.plans.households.get(hh3.id),
        want = plan.want;
      // the camera moved to each farm, as a jump on the map would (the minimap that did it went with the old interface)
      const look = (x, y) => win.__look(x, y);
      let best = 0;
      // herds are drawn only by day and out of the stall (animate, drawHerds): the page is shown a calendar ten days on while the check looks;
      // the simulation's own time is left alone
      const cal = win.Sim.cal;
      win.Sim.cal = (t) => cal(t + 10 * 24);
      for (const giver of givers) {
        const hd =
          P.st.herds[
            giver.herds.find((id) => P.st.herds[id].head && P.st.herds[id].head.some((x) => x.kind === 'cow'))
          ];
        look(P.st.w.hx[hd.home], P.st.w.hy[hd.home]);
        a.path = null;
        a.x = P.st.w.hx[hd.home];
        a.y = P.st.w.hy[hd.home];
        plan.want = null;
        tick(2); // the giver's farm in view, and the leader with it (a pawn out of view is not drawn)
        const alone = cows();
        plan.want = { what: 'cow', from: giver.id, kind: 'cow', by: 'deal' };
        tick(2);
        const hidden = alone - cows();
        if (hidden !== 0 && hidden !== 1)
          fail(`a cow being led is drawn ${hidden} fewer sprites in its giver's herd, not 0 or 1`);
        best = Math.max(best, hidden);
      }
      if (givers.length && !best)
        fail('a cow being led is drawn in the giver herd as well: no giver in view loses a sprite');
      plan.want = want;
      win.Sim.cal = cal;
      // a flock led home is drawn as its sheep (one sheep a head, ten at most), not as a cow; the herds are in the byres now
      const flock = P.st.herds.find((h) => h.household !== null && h.ewes + h.rams + h.lambs > 1);
      if (!flock) fail('no flock of sheep to lead');
      else {
        const farm = P.st.farmsteads[hh3.farmstead];
        a.job = { kind: 'drove', farm, herd: flock.id };
        look(P.st.w.hx[farm.house], P.st.w.hy[farm.house]);
        a.hand = null;
        a.path = null;
        a.x = P.st.w.hx[farm.house];
        a.y = P.st.w.hy[farm.house];
        tick(2);
        const alone = cows(),
          n = Math.min(10, flock.ewes + flock.rams + flock.lambs);
        a.hand = { good: 'cow', n: 1, look: 'cow', from: null };
        tick(2);
        if (cows() !== alone + n) fail(`a flock of ${n} led home is drawn as ${cows() - alone} animals`);
      }
      Object.assign(a, saved);
      tick(3);
      if (cows() !== base) fail(`a cow delivered is still drawn at its leader (${cows()} cows drawn, ${base} before)`);
    }
  }
  win.__zoom(zoomed);
  // every load the simulation has carried (a method's `look`), and every good bought at a door, has a drawing of its own
  {
    const read = (dir) => fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')),
      src = path.join(__dirname, '..', 'src'),
      page = read(path.join(src, 'page')).join('\n'),
      loads = page.match(/const LOADS = \{([\s\S]*?)\n\};/)[1],
      bought = page.match(/const BOUGHT_LOOK = \{([\s\S]*?)\};/)[1],
      looks = new Set(read(path.join(src, 'sim')).flatMap((t) => [...t.matchAll(/\blook: '(\w+)'/g)].map((m) => m[1])));
    if (looks.size < 5) fail('the looks of the loads are not found in src/sim');
    for (const k of looks)
      if (!new RegExp(`\\n  ${k}: `).test(loads) && !new RegExp(`(carry|look) === '${k}'`).test(page))
        fail(`a load of look ${k} is not drawn`);
    // and every pile left on the ground (page/stillart PILE_LOOK) one among PILES
    const piles = page.match(/const PILES = \{([\s\S]*?)\};/)[1],
      lies = [...page.match(/const PILE_LOOK = \{([\s\S]*?)\};/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
    if (lies.length < 5) fail('the looks of the piles are not found in page/stillart');
    for (const k of [...lies, 'basket'])
      if (!new RegExp(`\\b${k}: `).test(piles)) fail(`a pile of look ${k} is not drawn`);
    for (const g of win.VB['sim/woodsale'].BUY.goods)
      if (!bought.includes(`${/\W/.test(g) ? `'${g}'` : g}: `)) fail(`${g} bought at a door has no look`);
  }
  // every kind's work animation has a pose (page/rigs pose, page/workart WORK_POSE), so that nobody stands idle at a work that names one;
  // and the tools of the poses are parts of the rigs' atlas
  {
    const dir = path.join(__dirname, '..', 'src', 'page'),
      page = fs
        .readdirSync(dir)
        .map((f) => fs.readFileSync(path.join(dir, f), 'utf8'))
        .join('\n'),
      own =
        page.match(/const WORK_POSE = \{([\s\S]*?)\n\};/)[1] + page.match(/const BUILD_POSE = \{([\s\S]*?)\n\};/)[1],
      posed = (anim) => page.includes(`case '${anim}':`) || new RegExp(`\\n  ${anim}(\\(|: )`).test(own);
    for (const [kind, K] of Object.entries(win.Sim.KINDS))
      if (K.anim && K.anim !== 'idle' && !posed(K.anim)) fail(`the work of ${kind} (${K.anim}) has no pose`);
    // what a pose holds and stands by is drawn among the parts (page/workart WORK_TOOLS, page/buildart BUILD_TOOLS)
    const parts = ['WORK_TOOLS', 'BUILD_TOOLS']
        .map((n) => page.match(new RegExp(`const ${n} = \\{([\\s\\S]*?)\\n\\};`))[1])
        .join('\n'),
      held = [...own.matchAll(/(?:tool|prop): [^,]*?'(\w+)'/g)].map((m) => m[1]);
    if (held.length < 8) fail(`only ${held.length} tools and props are found in the poses`);
    for (const k of held)
      if (!new RegExp(`\\n  ${k}: `).test(parts)) fail(`the tool or prop ${k} of a pose is not drawn`);
  }
  // two at a tar pit stand one on each side of it, facing it, and the salt pan is over a spring only while salt is boiled there
  {
    const { w, agents, farmsteads } = P.st,
      tile = farmsteads.find((x) => x.household !== null).house,
      two = agents.filter((a) => P.st.pawns[a.id].died === null && P.st.pawns[a.id].age > 14).slice(0, 2),
      was = two.map((a) => ({ ...a })),
      springs = w.saltSprings,
      // the pans in sight, by the scale only they are drawn at (page/workart drawSaltPans)
      pans = () =>
        objectsLayer().children.filter((c) => !c.destroyed && c.texture && c.scale.x === 0.19 && c.visible).length,
      // the ways those drawn at (x, y) face: a rig is mirrored to face left
      faces = (x, y) =>
        objectsLayer()
          .children.filter((c) => !c.destroyed && c.visible && c.position.x === x && c.position.y === y)
          .map((c) => Math.sign(c.scale.x)),
      set = (kind) => {
        for (const a of two) {
          const at = { x: w.hx[tile], y: w.hy[tile] };
          const job = kind && { kind, site: tile, claims: two.map((q) => q.id), owner: {} };
          Object.assign(a, { ...at, path: null, inside: false, hand: null, job });
          a.leg = kind && { kind: 'work', ...at, t: P.st.tick, due: P.st.tick + 1e6 };
          a.anim = kind ? win.Sim.KINDS[kind].anim : 'idle';
        }
        tick(1);
      };
    win.__speed(0);
    const zoom = win.__zoom(2);
    win.__look(w.hx[tile], w.hy[tile]);
    w.saltSprings = [tile];
    P.st.visualDirty = true;
    set(null);
    if (pans()) fail('a salt pan is drawn where nobody boils salt');
    for (const [kind, x, y] of [
      ['burntar', 8, 3.5],
      ['burncharcoal', 8, 3.5],
      ['boilsalt', 5, 2.5],
    ]) {
      const dx = kind === 'boilsalt' ? 11 : 12;
      set(kind);
      for (const side of [1, -1]) {
        const seen = faces(w.hx[tile] + x - side * dx, w.hy[tile] + y);
        if (!seen.includes(side))
          fail(`nobody at ${kind} stands ${side > 0 ? 'left' : 'right'} of it, facing it (${seen})`);
      }
      if (pans() !== (kind === 'boilsalt' ? 1 : 0)) fail(`${pans()} salt pans are drawn at ${kind}`);
    }
    set(null);
    if (pans()) fail('the salt pan stays when the boiling is over');
    two.forEach((a, k) => Object.assign(a, was[k]));
    w.saltSprings = springs;
    win.__zoom(zoom);
    P.st.visualDirty = true;
    win.__speed(1);
    tick(2);
  }
  // a boat on its shore, the loads left on the ground (a cart is drawn by itself) and a field's ditches are drawn while they are there
  {
    // a boat's sprite is anchored at 0.49 of its width, a pile's at 0.47 (page/stillart), as nothing else is
    const sprites = () =>
        objectsLayer().children.filter((c) => !c.destroyed && c.anchor && [0.49, 0.47].includes(c.anchor.x)).length,
      f = P.st.farmsteads.find((x) => x.household !== null && x.fields.length),
      hh = P.st.households[f.household],
      [x, y] = [P.st.w.hx[f.house], P.st.w.hy[f.house]],
      was = { boat: hh.boat, lying: P.st.lying },
      drawn = (what, n) => {
        const before = sprites();
        what();
        tick(1);
        if (sprites() - before !== n) fail(`${sprites() - before} sprites more are drawn, not ${n}: ${what}`);
      };
    tick(2);
    drawn(() => (hh.boat = null), was.boat ? -1 : 0);
    const boat = { tile: f.house, water: f.house, house: f.house, built: P.st.t, tarred: P.st.t, structure: 1 };
    drawn(() => (hh.boat = boat), 1);
    drawn(() => (hh.boat = null), -1);
    drawn(() => (P.st.lying = undefined), -(was.lying || []).filter((q) => q.kind !== 'leftCart').length);
    const kinds = ['wood', 'hay', 'haul', 'leftGrain', 'fish', 'game', 'earth', 'leftCart'];
    drawn(
      () =>
        (P.st.lying = kinds.map((kind, id) => ({
          id,
          kind,
          n: 70,
          tile: f.house,
          x: x + id,
          y,
          t: P.st.t,
          owner: {},
          of: {},
        }))),
      kinds.length - 1,
    );
    drawn(() => (P.st.lying = undefined), 1 - kinds.length);
    hh.boat = was.boat;
    if (was.lying) P.st.lying = was.lying;
    else delete P.st.lying;
    tick(1);
  }
  // a farm's outbuildings are drawn by their own art in the yard: no block of a facility without art over it, and one half built is a plot
  // of stakes where it will stand, gone when it stands
  {
    const R = win.VB['sim/facilityrecords'],
      f = P.st.farmsteads.find((x) => x.household !== null && R.standing(P.st, x, 'barn')),
      y = P.st.w.hy[f.house],
      // the plain shapes of the objects layer at depth z of this farm's yard
      shapes = (z) =>
        objectsLayer().children.filter(
          (c) => !c.destroyed && c.visible && c.zIndex === z && typeof c.poly === 'function', // a hidden one waits in a pool
        ),
      block = () => shapes(y + 6).length,
      barn = R.standing(P.st, f, 'barn'),
      whole = { ...barn };
    // the whole layer asked for: every field and yard drawn anew where it stood, over a few frames (page/settlement rebuildRound)
    const ground = () => fieldsLayer().children.filter((c) => !c.destroyed),
      had = ground();
    P.st.visualDirty = true;
    tick(1);
    if (ground().length !== had.length)
      fail(`${ground().length} things lie on the ground during a redraw, not ${had.length}`);
    for (let k = 0; k < 200 && ground().some((c) => had.includes(c)); k++) tick(1);
    if (ground().some((c) => had.includes(c))) fail('a whole redraw leaves some of the ground as it was drawn');
    if (ground().length !== had.length)
      fail(`${ground().length} things lie on the ground after a redraw, not ${had.length}`);
    const clean = block();
    if (clean) fail(`${clean} plain blocks are drawn over the yard of a farm with a barn`);
    const foot = y + win.VB['world/yards'].placeIn(P.st.w, f.house, 'barn')[1], // where the barn's foot is drawn
      none = shapes(foot).length;
    Object.assign(barn, { built: null, stage: 1 });
    P.st.farmDirty.add(f.id);
    tick(3);
    if (shapes(foot).length !== none + 1) fail('a half-built barn is not drawn as one plot of stakes in its place');
    Object.assign(barn, { stage: 2 }); // its roof being laid: the walls stand, and a ladder can lean on them (page/buildart)
    P.st.farmDirty.add(f.id);
    tick(3);
    if (shapes(foot).length !== none) fail('a barn whose roof is being laid is still a plot of stakes');
    Object.assign(barn, whole);
    P.st.farmDirty.add(f.id);
    tick(3);
    if (shapes(foot).length !== none) fail('the stakes of a barn that stands are still drawn');
    // a tar pit just dug is drawn once with its farm's redraw
    {
      const hh = P.st.households[f.household],
        kept = hh.tarPit,
        flat = () => shapes(y + 2).length; // where the pit lies (page/workart PIT_AT, page/settlement drawTarPit)
      hh.tarPit = { tile: f.house, village: f.village, built: P.st.t };
      const before = flat();
      P.st.farmDirty.add(f.id);
      tick(3);
      if (flat() !== before + 1) fail(`a tar pit just dug is drawn ${flat() - before} times`);
      P.st.farmDirty.add(f.id);
      tick(3);
      if (flat() !== before + 1) fail('a tar pit is drawn again each time its farm is');
      hh.tarPit = kept;
      P.st.visualDirty = true;
      tick(3);
      if (flat() !== before) fail('a tar pit taken away is still drawn');
    }
    // every other kind of a farm's is drawn as a building when it stands (the barn, read as each in turn; a village's stand on their own tile)
    const sprites = () => objectsLayer().children.filter((c) => !c.destroyed && c.texture && c.visible).length,
      redrawn = (kind) => {
        barn.kind = kind;
        P.st.farmDirty.add(f.id);
        tick(3);
        return sprites();
      };
    const FAC = R.FACILITY,
      kinds = Object.keys(FAC).filter(
        (k) => FAC[k].farm && !FAC[k].unseen && !['barn', 'byre', 'storehouse'].includes(k),
      ),
      bare = redrawn('none');
    if (!kinds.length) fail('no kind of a farm facility with art of its own is found');
    for (const k of kinds) if (redrawn(k) <= bare) fail(`a farm's ${k} that stands is not drawn`);
    redrawn('barn');
  }
  console.log('scenario', doc.getElementById('genScenario').value);
  // each speed runs (the old top bar's clock, checked here against the simulation, went in Dec 2026)
  for (const sp of [1, 3, 10, 30, Infinity]) {
    win.__speed(sp);
    for (let k = 0; k < (sp === Infinity ? 10 : 400); k++) tick(1);
  }
  win.__speed(1);
  overlay('land');
  tick(5);
  overlay('land');
  tick(2); // the Land overlay on and off (VB-004)
  {
    // its filter (VB-044): each level and dimension, all and the selected one alone, the overlay on and off; then a farm selected, outlined
    const setF = (id, v) => {
      const e = doc.getElementById(id);
      if (e.type === 'checkbox') e.checked = v;
      else e.value = v;
      e.dispatchEvent(new win.Event('change'));
    };
    const keyText = () => doc.getElementById('landKey').textContent;
    for (const level of ['household', 'village', 'all'])
      for (const dim of ['owns', 'works'])
        for (const only of [false, true]) {
          setF('landLevel', level);
          setF('landDim', dim);
          setF('landOnly', only);
          overlay('land');
          tick(3);
          if (doc.getElementById('landKey').hidden || !/Claims/.test(keyText()))
            fail(`the Land overlay shows no key at ${level}, ${dim}`);
          if (level !== 'all' && !new RegExp(`Select a ${level}`).test(keyText()))
            fail(`the Land key does not ask for a ${level} to be selected`);
          overlay('land');
          tick(2);
        }
    setF('landLevel', 'all');
    setF('landDim', 'owns');
    setF('landOnly', false);
  }
  overlay('ground');
  tick(5);
  if (doc.getElementById('groundKey').hidden || !/Bedrock/.test(doc.getElementById('groundKey').textContent))
    fail('the Ground overlay shows no key');
  overlay('ground');
  tick(2); // the Ground overlay on and off
  overlay('freshwater');
  tick(2); // the Fresh water overlay (VB-1581): its key names the walk's bands and the wells'
  if (
    doc.getElementById('freshwaterKey').hidden ||
    !/Within a quarter of an hour.*A shallow well: 20 to 32 hours/.test(doc.getElementById('freshwaterKey').textContent)
  )
    fail('the Fresh water overlay shows no key');
  overlay('freshwater');
  tick(2);
  overlay('reach');
  tick(5); // the Reach overlay (VB-437): its key names the origin, or asks for one
  if (doc.getElementById('reachKey').hidden || !/Walking time/.test(doc.getElementById('reachKey').textContent))
    fail('the Reach overlay shows no key');
  {
    // two taps on land: the bands from the second alone, one source (Kim, 19 Dec 2026: no way drawn between the two taps)
    win.HTMLElement.prototype.setPointerCapture = win.HTMLElement.prototype.setPointerCapture || (() => {});
    const tapAt = (x, type) => {
      const e = new win.MouseEvent(type, { bubbles: true, clientX: x, clientY: 0 });
      Object.defineProperty(e, 'pointerId', { value: 1 });
      return e;
    };
    for (const x of [0, 60]) {
      doc.getElementById('stage').dispatchEvent(tapAt(x, 'pointerdown'));
      doc.getElementById('stage').dispatchEvent(tapAt(x, 'pointerup'));
      tick(3);
    }
    const key = doc.getElementById('reachKey').textContent;
    console.log('Reach overlay, two taps:', key.replace(/Within.*Further, by land|Within.*?\./, '…'));
    if (/Walking time from tile/.test(key) && !/the way a walker chooses/.test(key))
      fail('the Reach overlay does not say it measures by the way a walker chooses');
    if (/The white line|Click another tile/.test(key)) fail('the Reach overlay still tells of a way between two taps');
  }
  overlay('reach');
  tick(2);
  if (!doc.getElementById('reachKey').hidden) fail('the Reach overlay keeps its key when off');
  win.__drawer('debug');
  tick(5);
  console.log(
    'debug when:',
    doc.getElementById('dbgWhen').textContent,
    '| out:',
    doc.getElementById('dbgOut').textContent,
  );
  q('[data-act="meet"]').click();
  console.log('meet:', doc.getElementById('dbgMsg').textContent);
  q('[data-act="move"]').click();
  console.log('move:', doc.getElementById('dbgMsg').textContent);
  // select a settler, then kill them from the debug panel (a debug command, VB-170); by the hook since the old People sheet went
  const sb = P.st.pawns.find((p) => p.died === null);
  if (!sb) fail('no settler to select');
  else win.__select(sb.id);
  win.__drawer('debug');
  tick(3);
  console.log('selected:', doc.getElementById('dbgSel').textContent);
  q('[data-act="kill"]').click();
  const killed = doc.getElementById('dbgMsg').textContent;
  console.log('kill:', killed);
  if (!/has died/.test(killed)) fail(`the debug kill did not report a death: ${killed}`);
  tick(30);
  win.__tree();
  tick(2);
  console.log(
    'tree:',
    doc.getElementById('treeSub').textContent,
    '| nodes',
    qa('#treeSvg g.tn').length,
    'dead',
    qa('#treeSvg g.tn.dead').length,
    'heir dots',
    qa('#treeSvg .heir').length,
  );
  if (!qa('#treeSvg g.tn').length) fail('family tree is empty');
  // the line view: a living person's line shows fewer people than the records hold, each mode draws, and a chip opens in place
  const everyone = () => {
    q('#treeModes [data-mode="all"]').click();
    return qa('#treeSvg g.tn').length;
  };
  const all = everyone(),
    parent = +q('#treeSvg g.tn:not(.dead)').dataset.pawn;
  q(`#treeSvg g.tn[data-pawn="${parent}"]`).dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  const shown = {};
  for (const mode of ['line', 'father', 'mother', 'desc']) {
    q(`#treeModes [data-mode="${mode}"]`).click();
    shown[mode] = qa('#treeSvg g.tn').length;
    if (!q('#treeSvg g.tn.focus')) fail(`the ${mode} view does not show the person it is of`);
    if (shown[mode] > all) fail(`the ${mode} view shows more people than the records hold`);
    if (q(`#treeModes [data-mode="${mode}"]`).getAttribute('aria-selected') !== 'true')
      fail(`the ${mode} tab is not selected`);
    const chip = q('#treeSvg g.chip');
    if (chip) {
      chip.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
      if (qa('#treeSvg g.tn').length < shown[mode]) fail(`a chip of the ${mode} view hid people`);
    }
  }
  // the scopes (VB-095): each draws its person among their household's, village's or culture's people, and a "+ n more" chip opens in place
  let opened = 0;
  for (const mode of ['household', 'village', 'culture']) {
    q(`#treeModes [data-mode="${mode}"]`).click();
    shown[mode] = qa('#treeSvg g.tn').length;
    if (!q('#treeSvg g.tn.focus')) fail(`the ${mode} view does not show the person it is of`);
    if (mode === 'household') {
      // every living member of the person's household is drawn, and the count names the living only
      const S = P.st,
        hh = S.households[S.pawns[parent].household],
        live = hh.members.filter((m) => S.pawns[m].died === null);
      const missing = live.filter((m) => !q(`#treeSvg g.tn[data-pawn="${m}"]`));
      if (missing.length) fail(`the household view leaves out its living members ${missing.join(', ')}`);
      if (!doc.getElementById('treeSub').textContent.includes(`${live.length} living in the household`))
        fail(`the household view miscounts its living: ${doc.getElementById('treeSub').textContent}`);
    }
    if (shown[mode] > all) fail(`the ${mode} view shows more people than the records hold`);
    if (q(`#treeModes [data-mode="${mode}"]`).getAttribute('aria-selected') !== 'true')
      fail(`the ${mode} tab is not selected`);
    if (!new RegExp(`living in the ${mode}`).test(doc.getElementById('treeSub').textContent))
      fail(`the ${mode} view does not say its scope`);
    const chip = q('#treeSvg g.chip[data-chip^="kids:"]');
    if (chip) {
      opened++;
      chip.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
      if (qa('#treeSvg g.tn').length <= shown[mode]) fail(`a "+ n more" chip of the ${mode} view opened nobody`);
    }
  }
  if (!opened) fail('no scope view folds anyone behind a "+ n more" chip');
  if (shown.household > shown.culture) fail('the household shows more people than the culture');
  // a dead person chosen: shown in their village's view, never counted among its living
  {
    const S = P.st,
      dead = S.pawns.find((p) => p.died !== null && p.household !== null && !S.households[p.household].dissolved);
    if (dead) {
      q('#treeModes [data-mode="village"]').click();
      const v = S.farmsteads[S.households[dead.household].farmstead].village;
      const living = S.households
        .filter((h) => !h.dissolved && S.farmsteads[h.farmstead].village === v)
        .reduce((n, h) => n + h.members.filter((m) => S.pawns[m].died === null).length, 0);
      // chosen as from the info panel's names, which the tree's click handler reads
      const e = doc.createElement('button');
      e.dataset.pawn = dead.id;
      doc.getElementById('treeInfo').appendChild(e);
      e.click();
      doc.getElementById('treeInfo').appendChild(e);
      e.click(); // twice: the second makes the selected person the one the view is of
      if (!q(`#treeSvg g.tn.focus[data-pawn="${dead.id}"]`))
        fail('the village view of a dead person does not show them');
      if (!doc.getElementById('treeSub').textContent.includes(`${living} living in the village`))
        fail(
          `the village view of a dead person miscounts its living (${living}): ${doc.getElementById('treeSub').textContent}`,
        );
    }
  }
  // the tree's layouts read sim/records' indexes, never a pass over the unions (VB-095)
  if (/S\.unions/.test(require('../tools/lib/source.js').readSource('src/page/treelayout.js')))
    fail('src/page/treelayout.js scans S.unions');
  // only what is in view, with a margin, is drawn (VB-095): a narrow window on everyone draws fewer, and panning changes which
  {
    const box = doc.getElementById('treeSvg').parentNode;
    Object.defineProperty(box, 'clientWidth', { configurable: true, value: 100 });
    Object.defineProperty(box, 'clientHeight', { configurable: true, value: 100 });
    box.scrollLeft = 0;
    box.scrollTop = 0;
    const few = everyone(),
      at0 = qa('#treeSvg g.tn')
        .map((g) => g.dataset.pawn)
        .join();
    box.scrollLeft = 100000;
    box.dispatchEvent(new win.Event('scroll'));
    const far = qa('#treeSvg g.tn')
      .map((g) => g.dataset.pawn)
      .join();
    console.log('tree window:', few, 'of', all, 'drawn at the left edge');
    if (all > 20 && (few >= all || far === at0))
      fail(
        `the tree draws ${few} of ${all} in a narrow window, and panning ${far === at0 ? 'changes nothing' : 'redraws'}`,
      );
    delete box.clientWidth;
    delete box.clientHeight;
    everyone();
  }
  // the path: to a spouse or a child of the first living person who has one, and it names the relation
  q(`#treeModes [data-mode="line"]`).click();
  if (q('#treeSvg g.tn:not(.focus)')) {
    q('#treeModes [data-mode="path"]').click();
    if (!/second person/.test(q('#treeCaption').textContent)) fail('Path does not ask for the second person');
    q('#treeSvg g.tn:not(.focus)').dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    const cap = q('#treeCaption').textContent;
    console.log('tree path:', qa('#treeSvg g.tn').length, 'shown |', cap);
    if (qa('#treeSvg g.tn.focus').length !== 2 || !/ is .*'s /.test(cap))
      fail(`the path view does not show both people and their relation: ${cap}`);
  }
  console.log('tree lines:', JSON.stringify(shown), 'of', all);
  everyone();
  const dn = q('#treeSvg g.tn.dead');
  dn.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
  console.log('dead info:', doc.getElementById('treeInfo').textContent.replace(/\s+/g, ' ').slice(0, 200));
  doc.getElementById('treeClose').click();
  win.__drawer('debug');
  win.__drawer('debug');
  tick(2);
  if (!q('[data-act="skip1"]')) fail('"Skip a year" button missing');
  q('[data-act="skip1"]').click();
  let n2 = 0;
  while (n2 < 4000 && !doc.getElementById('dbgMsg').textContent.startsWith('Skipped')) {
    await new Promise((r) => setTimeout(r, 5));
    n2++;
  }
  console.log('skip:', doc.getElementById('dbgMsg').textContent, '|', doc.getElementById('dbgWhen').textContent);
  if (!doc.getElementById('dbgMsg').textContent.startsWith('Skipped')) fail('"Skip a year" did not finish');
  tick(10);
  // back to the generation screen with the last choices filled in, then a Tiny Populous Villages map
  doc.getElementById('u2Menu').click();
  doc.getElementById('landNew').click();
  if (
    doc.getElementById('genScreen').hidden ||
    doc.getElementById('genSeed').value !== '7' ||
    doc.getElementById('genScenario').value !== 'heirs'
  )
    fail('the generation screen did not keep the last choices');
  generate('populous', 't', '7');
  const iv2 = setInterval(() => {
    if (doc.getElementById('loader').classList.contains('done')) tick(20);
    if (doc.getElementById('loader').classList.contains('done')) {
      clearInterval(iv2);
      doc.getElementById('chooseWatch').click();
      let ok = true;
      try {
        tick(10);
      } catch (e) {
        ok = false;
      }
      const deadAttached = [];
      const walk = (n, path) => {
        for (const c of n.children || []) {
          if (c._dead) deadAttached.push(path);
          walk(c, path + '>' + c.constructor.name);
        }
      };
      walk(P.APP.stage, 'stage');
      if (!ok) fail('frame error after regenerating');
      // VB-303 (review F1): the green's loads at a gathering draw on the rebuilt layer, not on a Graphics the rebuild destroyed
      {
        const st2 = P.seeded,
          id = st2.pawns.findIndex(
            (p) => p.alive && p.household !== null && st2.agents[p.id] && !st2.agents[p.id].path,
          ),
          ag = st2.agents[id];
        const was = {
            fair: st2.fair,
            load: st2.pawns[id].load,
            occ: ag.occasion,
            path: ag.path,
            n: st2.occasions.length,
          },
          drawn = P.calls.ellipse || 0;
        st2.fair = { loads: [id], fairs: [], goods: {} };
        st2.pawns[id].load = {
          household: st2.pawns[id].household,
          until: st2.t + 9,
          lots: [
            { good: 'grain', n: 10 },
            { good: 'tar', n: 1 },
          ],
        };
        st2.occasions.push({
          id: 1e6,
          kind: 'gathering',
          for: [],
          village: 0,
          farm: null,
          tile: 0,
          x: 10,
          y: 10,
          start: st2.t - 1,
          end: st2.t + 9,
          asked: [],
          come: [],
        });
        ag.occasion = 1e6; // a pawn standing still, so no walk of its is touched
        doc
          .getElementById('stage')
          .dispatchEvent(new win.WheelEvent('wheel', { deltaY: -4000, bubbles: true, cancelable: true })); // near enough to draw it
        tick(20);
        try {
          tick(2);
        } finally {
          st2.occasions.length = was.n;
          st2.fair = was.fair;
          st2.pawns[id].load = was.load;
          ag.occasion = was.occ;
        }
        if ((P.calls.ellipse || 0) <= drawn) fail('no load drawn on the green of a gathering');
        if (/went wrong in a frame/.test(doc.getElementById('lod').textContent))
          fail(`a frame failed with loads on the green: ${doc.getElementById('lod').textContent}`);
        tick(1);
      }
      console.log('destroyed objects still in the scene:', deadAttached.length);
      console.log('regen frames ran:', ok, '|', doc.getElementById('name').textContent);
      process.exit(P.failed ? 1 : 0);
    }
  }, 50);
}, 50);
