// @suite integration
// Who goes where (sim/whogoes; Kim, 30 Dec 2026): the plan laid on its people in half days by the rule they go by: nobody at two places, two
// at a place share its work, work that waits lets the next go first, the plan's order is each one's list; work in nobody's plan stands on
// nobody's row; each change is one act, and its undo lays the plan back whole; and looking changes nothing.
const assert = require('assert'),
  VB = require('../src/load.js');
const Sim = VB.sim,
  { whoGoes, whoLay, whoOffer, HIRED, AWAY } = VB['sim/whogoes'],
  Steps = VB['sim/steps'],
  { DAY, YEAR_DAYS } = VB['sim/rules'];
const { generated } = require('./lib/worlds.js');
const st = Sim.seed(generated(11, { cols: 120, rows: 85 }), 11, 'founders');
st.naturalDeaths = false;
Sim.advance(st, (YEAR_DAYS + 14) * DAY); // the second year's early summer (in the first the frost leaves few fields): hay to mow within days, the barley ripe in week 3
const hh = st.households.find((h) => !h.dissolved && h.farmstead !== null),
  id = hh.holder,
  men = hh.members.filter((m) => VB['sim/ages'].isHand(st, st.pawns[m])),
  [a, b] = men;
for (const m of men) assert.strictEqual(st.agents[m].away, undefined, 'all are at home');
Sim.setAuto(st, id, false);
for (const m of men)
  for (const day of VB['sim/worn'].restDays(st, m))
    assert.strictEqual(
      Sim.command(st, { actor: id, verb: 'rest', target: m, args: { day, off: true }, source: 'player' }),
      true,
      'a rest its own rule gave is called off',
    );
const tasks = () => Steps.taskPlan(st, id)?.tasks ?? [];
for (let i = tasks().length - 1; i >= 0; i--) assert.strictEqual(Sim.plan(st, id, 'remove', { i }), true);
const go = () => whoGoes(st, id, men),
  find = (task) => go().works.find((x) => JSON.stringify(x.task) === JSON.stringify(task)),
  act = (task, to) => {
    const L = whoLay(st, id, task, to);
    assert.strictEqual(Sim.plan(st, id, 'lay', L.lay), true);
    return () => assert.strictEqual(Sim.plan(st, id, 'lay', L.undo), true);
  },
  list = (m) => [...new Set(go().lanes[m].flatMap((c) => c.on))].map((j) => go().works[j].task);
// nothing planned: the fields and meadows wait, and everybody is free
const was = JSON.stringify([st.plans.households.get(hh.id), st.households[hh.id], [...st.jobs.keys()]]);
const N = go();
assert.strictEqual(
  JSON.stringify([st.plans.households.get(hh.id), st.households[hh.id], [...st.jobs.keys()]]),
  was,
  'only looks',
);
const hay = N.works.filter((x) => x.kind === 'hay').map((x) => x.task),
  corn = N.works.filter((x) => x.kind === 'harvest').map((x) => x.task);
assert(hay.length >= 2 && corn.length >= 2, 'hay and barley');
assert(N.works.every((x) => x.i === null && !x.who.length && x.starts === null && x.hours > 0));
assert(men.every((m) => N.lanes[m].length === N.halves && N.lanes[m].every((c) => !c.on.length)));
// the barley first on the list, the hay after it: the hay is mown while the barley ripens
act(corn[0], { hand: [a] });
act(hay[0], { hand: [a] });
const [c0, h0] = [find(corn[0]), find(hay[0])];
assert(c0.i < h0.i && h0.starts < c0.starts, 'what waits lets the next go first');
assert(c0.starts >= c0.from && h0.starts >= h0.from, 'nothing before its time');
assert.deepStrictEqual(list(a), [hay[0], corn[0]]);
// the mown hay dries before it is carried home: its mower is free, or at other work, meanwhile
const at = go().lanes[a].map((c) => c.on.some((j) => go().works[j].task.hay === hay[0].hay));
assert(at.slice(at.indexOf(true), at.lastIndexOf(true)).includes(false), 'days to dry');
assert.deepStrictEqual(list(b), [], 'named for one, on one row');
// two at a place share it and are done sooner; a half day never holds more hours than it has
const alone = c0.ends;
act(corn[0], { hand: [a, b] });
assert(alone === null || find(corn[0]).ends < alone, 'two are done sooner');
for (const m of men) for (const c of go().lanes[m]) assert(c.free >= 0 && c.free <= go().half);
// each one's hours: in order, at one work at a time, those of the half days
for (const m of men) {
  const { hours, lanes, from, works } = go();
  hours[m].forEach((x, k) => assert(x.to > x.from && (!k || x.from >= hours[m][k - 1].to - 1e-6), 'one after another'));
  for (const x of hours[m])
    assert(works[x.j].who.includes(m) && x.from >= works[x.j].starts && x.to <= (works[x.j].ends ?? Infinity) + 0.5);
  assert.deepStrictEqual(
    [...new Set(hours[m].map((x) => x.j))].sort(),
    [...new Set(lanes[m].flatMap((c) => c.on))].sort(),
    'the same works',
  );
  assert(hours[m].every((x) => x.from >= from));
}
// a list's order is the plan's
act(hay[1], { hand: [a] });
assert(find(hay[0]).starts < find(hay[1]).starts);
const back = act(hay[1], { at: find(hay[0]).i });
assert(find(hay[1]).starts < find(hay[0]).starts, 'first now');
back();
assert(find(hay[0]).starts < find(hay[1]).starts, 'and as it was');
// an act undone leaves the plan as it was: a hand taken off, work taken off the plan, work put in it
const plan = () => JSON.stringify(Steps.taskSteps(st, hh.id).map((s) => [s.what, s.who, s.start]));
for (const [task, to] of [
  [hay[1], { hand: [b], at: 0 }],
  [corn[0], { hand: [] }],
  [corn[0], { out: true }],
  [corn[1], { hand: [b], at: 1 }],
]) {
  const p = plan(),
    undo = act(task, to);
  assert.notStrictEqual(plan(), p);
  undo();
  assert.strictEqual(plan(), p, JSON.stringify(to));
}
// work in the plan named for nobody is whoever's is free: on the rows, first come
act(hay[1], { hand: [] });
assert(men.some((m) => list(m).some((t) => JSON.stringify(t) === JSON.stringify(hay[1]))));
// one away on a journey does nothing here till home
const { homeBy } = VB['sim/journeys'];
let gone = -1;
for (let d = 0; d < 40 && gone < 0; d++) {
  Sim.advance(st, DAY);
  gone = st.pawns.findIndex((p) => p.died === null && p.household !== null && homeBy(st, p.id) !== null);
}
assert(gone >= 0, 'someone goes on a journey');
const L = whoGoes(st, gone, [gone]);
assert(L.lanes[gone].some((c) => c.on.includes(AWAY)) && HIRED !== AWAY);
assert.strictEqual(whoGoes(st, -1), null);
// work that is counted: what a place would be, asked before it is planned; more of it and the undo of that
const f = st.farmsteads[hh.farmstead],
  wood = [...VB['sim/hex'].bfs(st.w, f.house, 8, () => true).dist.keys()].find(
    (i) => st.w.trees[i] >= 6 && VB['sim/kinds'].goalWhy(st, id, 'wood', i) === null,
  ),
  asked = whoOffer(st, id, 'wood', wood, 3);
assert(asked > 0);
assert.strictEqual(Sim.plan(st, id, 'lay', { tasks: [{ task: { wood, n: 3 }, start: null, hand: [a] }] }), true);
const fell = () => find({ wood });
assert.deepStrictEqual([fell().n, fell().who], [3, [a]]);
assert(Math.abs(fell().hours - asked) < fell().hours / 3, 'about what it was said to be');
const three = fell().hours,
  less = act({ wood }, { n: 5 });
assert.strictEqual(fell().n, 5);
assert(fell().hours > three);
less();
assert.deepStrictEqual([fell().n, fell().who], [3, [a]]);
// an automatic household's days are laid already: its people's hours are those of its timetable
Sim.setAuto(st, id, true);
Sim.advance(st, 2 * DAY);
const T = Sim.agenda(st, id).lanes,
  G = go();
assert(T && men.some((m) => T[m].length), 'a timetable');
for (const m of men)
  for (const x of T[m].filter((y) => y.i !== null && y.to - y.from >= 1 && y.from < st.t + DAY))
    assert(
      G.hours[m].some((y) => y.j !== null && y.j >= 0 && G.works[y.j].i === x.i && y.from < x.to && y.to > x.from),
      `${x.kind} at its hours`,
    );
console.log('whogoes: ok (who goes where, half day by half day)');
