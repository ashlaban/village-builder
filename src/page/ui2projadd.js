// @sys page/ui2projadd: work added to the plan from the Projects panel: the row that offers it, its place tapped on the
// map, its bar on the first free days; and taken off
// Kim, 28 Dec 2026 (thread "Make the plan panel intuitive on mobile"): "How do you add new projects?" A row under the work opens what can be
// added; work with a place folds the panel away and marks the hexes that take it in gold; a tap on one lays it on the first days its
// hand is free, where the player moves it on from. What is built has a menu of its own (page/ui2tray), opened from here.
const PROJ_NEAR = 8; // steps from the house a place is offered within
const projTrips = (of) => ({
  name: TRIPS[of].noun,
  icon: () => actIcon(TRIPS[of].icon),
  goal: TRIPS[of].goal,
  n: 3,
  takes: (i, f) => TRIPS[of].place(i, f) && !tripTask(of, i),
});
const PROJ_ADD = {
  fire: { name: 'Firewood', icon: () => goodIcon('wood'), says: '3 a tree', goal: 'wood', n: 3, cut: true },
  timber: { name: 'Timber', icon: () => goodIcon('timber'), says: '3 a tree', goal: 'wood', n: 3 },
  field: {
    name: 'New field',
    icon: () => actIcon('hoe'),
    goal: 'plant',
    takes: (i, f) => !f.fields.some((x) => x.tile === i),
  },
  hay: {
    name: 'Haymaking',
    icon: () => goodIcon('hay'),
    goal: 'hay',
    // the year turns in spring: until then its haymaking is over, and the next cannot be planned
    wait: () => (VB['sim/windows'].hayOver(Sim.cal(st.t)) ? 'from spring day 1' : ''),
    takes: (i) => !!VB['sim/kinds'].GOALS.hay.at(st, playedHouse().hh.id, i) && !alertPlanned('hay', i),
  },
  build: { name: 'Building', icon: () => actIcon('build'), says: 'the build menu', goal: null },
  fish: projTrips('fish'),
  hunt: projTrips('hunt'),
  dig: projTrips('dig'),
};
for (const k of ['fire', 'timber'])
  PROJ_ADD[k].takes = (i, f) => w.trees[i] >= 1 && !fellTask(i) && woodWhy(i, f) === null;

function projAdder() {
  const on = ui.proj.adding,
    one = ([k, A]) => {
      const wait = A.wait ? A.wait() : '',
        says = wait || A.says;
      return (
        `<button type="button" data-hud="projadd" data-k="${k}"${wait ? ' disabled' : ''}>${A.icon()}<span><b>${A.name}</b>` +
        `${says ? `<small>${says}</small>` : ''}</span></button>`
      );
    };
  return (
    `<button type="button" class="u2-jplus" data-hud="projplus" aria-expanded="${on}">${actIcon('plus')}<b>Add a project</b></button>` +
    (on
      ? `<div class="u2-jmore add"><div class="u2-jpick">${Object.entries(PROJ_ADD).map(one).join('')}</div></div>`
      : '')
  );
}
UI_CLICKS.projplus = () => Object.assign(ui.proj, { adding: !ui.proj.adding, sel: null, to: 'row' });
UI_CLICKS.projadd = (d) => {
  if (PROJ_ADD[d.k].goal === null) {
    projOpen(false);
    return buildMode();
  }
  const tiles = projPlaces(d.k),
    [x0, y0, x1, y1] = viewRect(0),
    seen = [...tiles].some((i) => w.hx[i] > x0 && w.hx[i] < x1 && w.hy[i] > y0 && w.hy[i] < y1);
  ui.proj.pick = { k: d.k, tiles };
  if (!tiles.size || (seen && cam.z >= U2_PIN_Z)) return;
  // no place in sight, or the map too far out to tap one: to the nearest, as near as the map's marks are read
  cam.z = zt = Math.max(cam.z, U2_PIN_Z);
  centreOn(tiles.values().next().value);
};
// Cut firewood at a house without timber (page/ui2wood houseWood): the trees picked as the panel's Firewood has them; Cancel goes back to
// the map, where the player came from
UI_CLICKS.cutpick = () => {
  closePlace();
  projOpen(true);
  UI_CLICKS.projadd({ k: 'fire' });
  ui.proj.pick.map = true;
};
// ---- the place ----
// The tiles near the house that take work `k`, the nearest first
function projPlaces(k) {
  const { f } = playedHouse(),
    A = PROJ_ADD[k],
    why = VB['sim/kinds'].goalWhy,
    out = new Set();
  for (const [i] of VB['sim/hex'].bfs(w, f.house, PROJ_NEAR, () => true).dist)
    if (i !== f.house && A.takes(i, f) && why(st, played(), A.goal, i) === null) out.add(i);
  return out;
}
const projPicking = () => ui.proj.on && ui.proj.pick;
const projPickBar = ({ k, tiles }) =>
  `<button type="button" class="u2-jback" data-hud="projback">${PROJ_ADD[k].icon()}<b>${PROJ_ADD[k].name}: ` +
  `${tiles.size ? 'tap a gold hex' : 'no place near the farm'}</b><span>Cancel</span></button>`;
function projPickMark(G, tiles) {
  const lay = () => {
    for (const i of tiles) G.poly(hexPoly(i, 0.86));
    return G;
  };
  lay().fill({ color: 0xf2c14e, alpha: 0.38 });
  lay().stroke({ width: 7 / cam.z, color: 0x2c201c, alpha: 0.75 });
  lay().stroke({ width: 4 / cam.z, color: 0xf2c14e });
}
// A tap on the map while a place is chosen (page/ui2land mapTap): a gold hex takes the work, any other tap changes nothing
function projTap(i) {
  const { k, tiles } = ui.proj.pick;
  if (tiles.has(i)) {
    projPut(k, i);
    ui.proj.let = true;
  }
  return true;
}

// ---- laid on the plan ----
// The first hour from `at` on from which hands `crew` are all free for `long` hours among the other steps
function projFree(v, own, crew, long, at) {
  const busy = projSteps(v).filter((s) => !own.includes(s.id) && s.crew.some((m) => crew.includes(m))),
    from = [at, ...busy.map((s) => s.end)].filter((t) => t >= at).sort((a, b) => a - b);
  return from.find((t) => !busy.some((s) => s.start < t + long - 0.5 && s.end > t + 0.5)) ?? at;
}
// The cutting planned at the house, or undefined; and what it has left to cut with `by` more timber
const cutPlan = () =>
  (planNow() || { tasks: [] }).tasks.find(
    (t) => ofTile(t) && t.kind === 'firewood' && t.site === playedHouse().f.house,
  );
const cutTo = (t, by) => Math.max(1, Math.ceil(t.n - t.got) + by);
// Work A (as a row of PROJ_ADD) new at tile i, as the tasks laid for it (`tasks`) and what takes them off again (`undo`): firewood is the
// trees and their cutting
function projWork(A, i) {
  const { f } = playedHouse(),
    task = { [A.goal]: i, ...(A.n ? { n: A.n } : {}) },
    old = cutPlan(),
    u = A.cut ? A.n * Sim.ECON.woodPerTrip : 0; // the timber felled is reserved for the cutting (Kim, 30 Dec 2026)
  const cut =
      u && (!old || old.n !== undefined)
        ? [{ task: { firewood: f.house, n: u }, ...(old && { n: cutTo(old, u) }) }]
        : [],
    tasks = [{ task }, ...cut],
    undo = tasks.map(({ task: t }) =>
      old && 'firewood' in t ? { task: t, n: cutTo(old, 0) } : { task: t, out: true },
    );
  return { tasks, undo };
}
function projPut(k, i) {
  const A = PROJ_ADD[k],
    before = projTroubles(Sim.projectsView(st, played())),
    { tasks, undo } = projWork(A, i);
  Object.assign(ui.proj, { pick: null, adding: false });
  const r = playerPlan('lay', { tasks });
  if (r !== true) projSay({ text: cap(plainWords(String(r))), tone: 'new', undo: null, rows: [] });
  else {
    const rest = projLand(A.goal, i);
    projDid(before, `✓ ${A.name} is in the plan`, { tasks: [...undo, ...rest] });
  }
  const P = Sim.projectsView(st, played()).projects.find(
    (x) => x.tiles.includes(i) && x.steps.some((s) => s.tasks.some((y) => y.task[A.goal] === i)),
  );
  ui.proj.sel = P ? P.key : null;
  ui.proj.to = 'row';
}
// The task of goal `goal` at tile i, new on the plan, laid on the first free days: of the hand free first (the player's own of two alike); a
// field's of all who sow it, once its ground can be sown, after the crop's other fields in the plan. Returns what lays the others back
const SEASONAL = new Set(['plant', 'hay']); // work of a window, by all who do its project
function projLand(goal, i) {
  const v = Sim.projectsView(st, played()),
    mine = (x) => x.task[goal] === i,
    s = projSteps(v).find((x) => x.tasks.some(mine));
  if (!s) return [];
  const task = s.tasks.find(mine),
    beside = s.tasks.filter((x) => x !== task),
    long = (n) => (task.hours / (n * v.free)) * Sim.DAY,
    own = [s.id, `firewood:${playedHouse().f.house}`],
    after = beside.some((x) => x.i !== null) ? s.end - long(s.crew.length) : s.start,
    crews = SEASONAL.has(goal) ? [s.crew] : v.hands.map((m) => [m]),
    free = crews
      .map((crew) => ({ crew, t: projFree(v, own, crew, long(crew.length), SEASONAL.has(goal) ? after : st.t) }))
      .sort((a, b) => a.t - b.t || (b.crew[0] === played() ? 1 : 0) - (a.crew[0] === played() ? 1 : 0))[0],
    L = Sim.layStep(st, played(), s.id, { start: free.t, crew: free.crew }),
    named = (x, list) => list.some((y) => JSON.stringify(y.task) === JSON.stringify(x.task)),
    tasks = L ? L.lay.tasks.filter((x) => !named(x, beside)) : [];
  for (const x of tasks) if (named(x, [task])) x.start = free.t;
  if (!L || playerPlan('lay', { tasks }) !== true) return [];
  return L.undo.tasks.filter((x) => !named(x, s.tasks));
}
// The work of a project taken off the plan
const projOff = (v, P) =>
  v.byHand && P.steps.some((s) => s.tasks.some((x) => x.i !== null))
    ? `<button type="button" class="u2-joff" data-hud="projoff" data-k="${esc(P.key)}">Take it off the plan</button>`
    : '';
UI_CLICKS.projoff = (d) => {
  const v = Sim.projectsView(st, played()),
    P = v && v.projects.find((x) => x.key === d.k),
    before = v && projTroubles(v),
    L =
      P &&
      Sim.layStep(
        st,
        played(),
        P.steps.map((s) => s.id),
        { out: true },
      );
  if (!L || playerPlan('lay', L.lay) !== true) return;
  projDid(before, `${projName(P)} is off the plan`, L.undo);
};
