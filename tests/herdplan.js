// @suite fast
// The head's plan of its animals by year (sim/herdplan, sim/herdlook; the animal planning mode, Kim, 30 Dec 2026), on a tiny farm at seed 7: a
// year's hay adds up and what is left lies in the barn the spring after; a cull tells in the years that follow; the autumn count takes the
// animals picked and no others; the meadows picked are mown whole and the others not, by a head left to itself and by one that plans by
// hand; the plan goes on to its next year with the same cattle picked; what cannot be planned is refused; and reckoning changes nothing.
const assert = require('assert'),
  VB = require('../src/load.js');
const { DAY, YEAR_DAYS, HERD, SHOWN_DOY, cal } = VB['sim/rules'],
  { herdLook, herdLists, newMeadows } = VB['sim/herdlook'],
  { herdPlansTurn } = VB['sim/herdplan'],
  H = VB['sim/herds'],
  Stores = VB['sim/stores'],
  Steps = VB['sim/steps'],
  { addMeadow, chooseMeadow } = VB['sim/meadows'],
  { issue } = VB['sim/commands'];
const Sim = VB.sim;
const { setClock } = require('./lib/clock.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const at = (year, doy, h = 8) => ((year * YEAR_DAYS + doy) * DAY + h) | 0;
function farmed(t) {
  const w = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24))),
    st = tinyState(w, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 }),
    f = st.farmsteads[0],
    hh = st.households[f.household];
  while (hh.herds.length) hh.herds.pop();
  st.herds.length = 0;
  setClock(st, t);
  const cattle = H.makeHerd(st, hh, 'cattle'),
    sheep = H.makeHerd(st, hh, 'sheep');
  const born = (age) =>
    (Math.floor(st.t / (YEAR_DAYS * DAY)) * YEAR_DAYS + HERD.springDay) * DAY - age * YEAR_DAYS * DAY;
  for (const [sex, age, kind] of [
    ['f', 8, 'cow'],
    ['f', 5, 'cow'],
    ['f', 4, 'cow'],
    ['m', 4, 'bull'],
    ['f', 1, 'heifer'],
  ])
    H.addHead(st, cattle, sex, born(age), kind);
  Object.assign(sheep, { ewes: 6, rams: 1, lambs: 4 });
  while (f.meadows.length < 4) addMeadow(st, f, hh, chooseMeadow(st, f));
  for (const m of f.meadows) m.stage = 'grass';
  Stores.take(st, hh, 'hay', Stores.heldOf(hh, 'hay'), 'spoilage');
  Stores.put(st, hh, 'hay', 30, 'start');
  return { st, f, hh, cattle, sheep };
}
const lay = (st, hh, years) =>
  issue(st, { actor: hh.holder, verb: 'herdPlan', target: hh.id, args: { years }, source: 'player' });
const row = (L, y, k) => L.look[y].rows.find((r) => r.k === k);

// ---- the reckoning ----
{
  const { st, f, hh } = farmed(at(1, 14)),
    before = JSON.stringify([st.farmsteads, st.households, st.herds, [...st.jobs.keys()], st.rng]);
  const L = herdLook(st, hh.id);
  assert.strictEqual(L.years, 3);
  assert(L.open && !L.counted && !L.spring);
  L.look.forEach((q, y) => {
    assert.strictEqual(q.barn + q.mown - q.spoils - q.eaten, q.left, 'a year adds up');
    if (y) assert.strictEqual(q.barn, Math.max(0, L.look[y - 1].left), 'what is left lies in the barn');
    assert.strictEqual(q.eaten, Math.round(q.rows.reduce((n, r) => n + (r.n - r.goes.length) * r.each, 0)));
  });
  assert.strictEqual(L.look[0].barn, 30);
  assert.strictEqual(row(L, 0, 'cow').n, 3);
  assert.strictEqual(row(L, 0, 'young').each, HERD.stallDays / 2);
  assert.strictEqual(row(L, 0, 'lamb').goes.length, 2, 'half the lambs go');
  assert(row(L, 1, 'young').n > 1, 'calves are born');
  assert.strictEqual(L.meadows.length, 4);
  assert.strictEqual(newMeadows(st, hh.id, 8).length, 8);
  assert(newMeadows(st, hh.id, 8).every((m) => m.hay > 0 && m.hours > 0 && !f.meadows.some((q) => q.tile === m.tile)));
  assert.strictEqual(JSON.stringify([st.farmsteads, st.households, st.herds, [...st.jobs.keys()], st.rng]), before);

  // a plan: two cows go next year, one meadow is mown this year, all four the next
  const P = herdLists(L);
  P[0].mow = [f.meadows[1].tile];
  P[1].mow = f.meadows.map((m) => m.tile);
  P[1].cull.cow = [0, 2];
  assert.strictEqual(lay(st, hh, P), true);
  const N = herdLook(st, hh.id);
  assert.deepStrictEqual(
    N.look.map((q) => row(N, N.look.indexOf(q), 'cow').goes),
    [[], [0, 2], []],
  );
  assert.strictEqual(row(N, 2, 'cow').n, row(N, 1, 'cow').n - 2 + 1, 'they are gone the year after, the heifer grown');
  assert.strictEqual(N.look[0].mown, N.meadows[1].hay);
  assert.strictEqual(
    N.look[1].mown,
    N.meadows.reduce((n, m) => n + m.hay, 0),
  );
  assert.deepStrictEqual(herdLists(N), P, 'the plan reads back as it was laid');
  // refused
  const no = (years) => assert.strictEqual(typeof lay(st, hh, years), 'string');
  no([]);
  no(Array(6).fill(P[0]));
  no([{ mow: [f.house], cull: {} }]);
  no([{ mow: [P[0].mow[0], P[0].mow[0]], cull: {} }]);
  no([{ mow: [], cull: { goat: [0] } }]);
  no([{ mow: [], cull: { cow: [0, 0] } }]);
  assert.deepStrictEqual(checkState(st), []);
}
// ---- a head left to itself mows and culls as it has planned ----
for (const hand of [false, true]) {
  const { st, f, hh, cattle, sheep } = farmed(at(1, 6, 0)),
    [c0, c1] = cattle.head;
  if (hand) Sim.setAuto(st, hh.holder, false);
  const P = herdLists(herdLook(st, hh.id)),
    picked = [f.meadows[0].tile, f.meadows[2].tile];
  P[0] = { mow: picked, cull: { cow: [1], lamb: [0, 1, 2], ewe: [], young: [], bull: [], ram: [] } };
  assert.strictEqual(lay(st, hh, P), true);
  const tasks = () => (Steps.householdTasks(st, hh.id)?.tasks ?? []).filter((t) => t.kind === 'hay').map((t) => t.site);
  if (hand) {
    assert.deepStrictEqual(tasks().sort(), [...picked].sort(), 'the haymaking is on the plan');
    P[0].mow = [picked[0]];
    assert.strictEqual(lay(st, hh, P), true);
    assert.deepStrictEqual(tasks(), [picked[0]], 'and off it');
    P[0].mow = picked;
    assert.strictEqual(lay(st, hh, P), true);
  }
  const mown = new Set();
  let cut = 0;
  while (cal(st.t).doy < HERD.countDay - 1) {
    Sim.advance(st, 6);
    for (const m of f.meadows) if (m.stage !== 'grass') mown.add(m.tile);
    cut = Math.max(cut, Stores.heldOf(hh, 'hay'));
  }
  assert.deepStrictEqual([...mown].sort(), [...picked].sort(), `the meadows picked are mown${hand ? ' by hand' : ''}`);
  assert(!(f.wild ?? []).length, 'and no other grass');
  Stores.put(st, hh, 'hay', 200, 'start'); // enough for all that are kept
  while (cal(st.t).doy < HERD.countDay) Sim.advance(st, 1);
  assert.deepStrictEqual(
    cattle.cull.map((e) => [e.head, e.lean]),
    [[c1.id, false]],
    'the cow picked goes',
  );
  assert.deepStrictEqual(
    sheep.cull.map((e) => [e.sheep, e.lot]),
    [['lamb', 3]],
    'and three lambs, no ewe',
  );
  const plan = Steps.householdTasks(st, hh.id)?.tasks ?? [];
  if (hand)
    assert(
      plan.some((t) => t.kind === 'cull'),
      'the slaughter is on the plan',
    );
  assert(herdLook(st, hh.id).counted);
  // after the count a pick is a cull at once
  const L = herdLook(st, hh.id),
    Q = herdLists(L);
  const r = row(L, 0, 'cow'),
    keep = r.who.findIndex((x) => x.id === c0.id);
  Q[0].cull = { cow: [keep] };
  assert.strictEqual(lay(st, hh, Q), true);
  assert(cattle.cull.some((e) => e.head === c0.id) && !cattle.cull.some((e) => e.head === c1.id && !e.lean));
  assert.deepStrictEqual(checkState(st), []);
}
// ---- the year turns: the cattle picked are the same animals ----
{
  const { st, hh, cattle } = farmed(at(1, SHOWN_DOY - 1)),
    P = herdLists(herdLook(st, hh.id)),
    L = herdLook(st, hh.id),
    second = row(L, 1, 'cow').who[1].id;
  P[1].cull = { cow: [1], young: [row(L, 1, 'young').n - 1] };
  assert.strictEqual(lay(st, hh, P), true);
  setClock(st, at(1, SHOWN_DOY));
  herdPlansTurn(st);
  const N = herdLook(st, hh.id);
  assert.strictEqual(hh.herdPlan.years.length, 3);
  assert.deepStrictEqual(hh.herdPlan.years[0].cull.cow, [second]);
  assert.deepStrictEqual(row(N, 0, 'cow').goes, [row(N, 0, 'cow').who.findIndex((x) => x.id === second)]);
  assert.strictEqual(row(N, 0, 'young').goes.length, 1, 'a calf not born yet');
  // an older cow dies: the pick stays on its own animal
  cattle.head.splice(
    cattle.head.findIndex((h) => h.id !== second && h.kind === 'cow'),
    1,
  );
  const M = herdLook(st, hh.id);
  assert.strictEqual(row(M, 0, 'cow').who[row(M, 0, 'cow').goes[0]].id, second);
  assert.deepStrictEqual(checkState(st), []);
}
// ---- the pastures, drawn by the head ----
{
  const { pastureLook } = VB['sim/herdland'],
    G = VB['sim/grazing'],
    w = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(30))),
    st = tinyState(w, [{ at: [8, 10], farms: 2, sizes: [5, 5] }], { seed: 7 }),
    [me, other] = st.farmsteads.map((f) => st.households[f.household]);
  setClock(st, at(1, 8, 4));
  for (const hh of [me, other]) {
    if (!H.herdOf(st, hh, 'cattle')) H.makeHerd(st, hh, 'cattle');
    H.addHead(st, H.herdOf(st, hh, 'cattle'), 'f', st.t - 5 * YEAR_DAYS * DAY, 'cow');
    G.todaysPasture(st, hh, cal(st.t));
  }
  const P = pastureLook(st, me.id),
    ruled = [...P.look[0].tiles];
  assert(!P.over && !P.look[0].drawn && P.look[0].feeds >= P.look[0].herd - 1e-6, 'the rule feeds the herd');
  assert.deepStrictEqual(P.look[0].shared, [], "no tile in two farms' pastures");
  assert.strictEqual(P.others.length, 1);
  const theirs = P.others[0].tiles.find((t) => P.cows.has(t)),
    free = [...P.cows.keys()].filter((t) => !ruled.includes(t) && !P.by.has(t)).slice(0, 2),
    mine = [...free, theirs],
    plan = herdLists(herdLook(st, me.id));
  assert(!('land' in plan[0]));
  assert.match(String(lay(st, me, [{ ...plan[0], land: [-1] }])), /graze/);
  assert.match(String(lay(st, me, [{ ...plan[0], land: [free[0], free[0]] }])), /once/);
  assert.strictEqual(lay(st, me, [plan[0], { ...plan[1], land: mine }]), true, 'from next year on');
  assert.deepStrictEqual(pastureLook(st, me.id).look[0].tiles, ruled, 'this year as the rule laid it');
  assert.strictEqual(
    lay(
      st,
      me,
      plan.map((y) => ({ ...y, land: mine })),
    ),
    true,
  );
  const D = pastureLook(st, me.id).look[0];
  assert(D.drawn && D.shared.length === 1 && D.shared[0] === theirs);
  const alone = mine.reduce((s, t) => s + P.cows.get(t), 0);
  assert(Math.abs(D.feeds - (alone - P.cows.get(theirs) / 2)) < 1e-6, 'a shared hex feeds each half');
  assert(mine.includes(G.todaysPasture(st, me, cal(st.t))), 'the herder takes them there');
  // the herds already out stand where they were left until a herder comes, who leads them home and to the drawn pasture the next day
  {
    const { KINDS } = VB['sim/kinds'],
      old = ruled.find((t) => !mine.includes(t)),
      herds = me.herds.map((id) => st.herds[id]),
      job = { kind: 'herd', key: `herd:h${me.id}`, owner: { type: 'household', id: me.id }, site: old },
      by = me.members[0];
    me.pasture = { tile: old, since: 0, fed: null }; // lint-allow: owner a test's herds on the old pasture
    for (const hd of herds) Object.assign(hd, { afield: true, herded: Math.floor(st.t / DAY) });
    let posted = 0;
    KINDS.herd.available(st, me, st.farmsteads[me.farmstead], { ...cal(st.t), hour: 8 }, () => posted++);
    assert.strictEqual(posted, 1, 'due at once, though tended today');
    assert.strictEqual(KINDS.herd.draw(st, job), old, 'the herder goes to where they stand');
    assert.strictEqual(me.pasture.tile, old, 'and they stand there still');
    KINDS.herd.done(st, job, me, cal(st.t), by);
    assert(
      herds.every((hd) => !hd.afield && hd.herder === by),
      'led off it by the herder',
    );
    G.driveHome(st, me, by, true);
    assert(mine.includes(G.todaysPasture(st, me, cal(st.t))), 'and then to the drawn pasture');
  }
  setClock(st, at(1, 20, 6));
  G.grazingLand(st, me, cal(st.t));
  assert.deepStrictEqual(pastureLook(st, me.id).look[0].tiles, mine, 'it stays as drawn, short or not');
  checkState(st);
  herdPlansTurn(st);
  assert.deepStrictEqual(
    herdLook(st, me.id).look.map((y) => y.land),
    [mine, mine, mine],
    'the last year again',
  );
  st.used.add(mine[0]); // lint-allow: owner a test's new field on the pasture
  assert.deepStrictEqual(
    pastureLook(st, me.id).look[0].tiles,
    mine.slice(1),
    'a new field is out of the pasture at once',
  );
  st.used.delete(mine[0]); // lint-allow: owner a test's new field on the pasture
  assert.strictEqual(lay(st, me, plan), true);
  assert.deepStrictEqual(pastureLook(st, me.id).look[0].tiles, ruled, "taken back, the rule's own");
}
console.log('herdplan: the head plans its animals and their hay by year, and its work follows');
