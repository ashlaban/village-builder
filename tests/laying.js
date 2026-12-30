// @suite integration
// A project's step laid on the plan (sim/laying; Kim, 28 Dec 2026, thread "Make the plan panel intuitive on mobile"): the player moves a bar
// of the Projects panel and the plan is what the bars show. The step moved begins at the hour given and its tasks stand in the plan by their
// hours; work not in the plan is added with the crew shown; every other step stays where it was shown, so that a clash is seen, and is
// solved by moving a bar to free days; the undoing lays the plan back exactly; what cannot be planned is refused.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { DAY, cal } = VB['sim/rules'];
const Steps = VB['sim/steps'];
const { tinyWorld } = require('./lib/tiny.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = Sim.seed(tinyWorld(rows), 7, 'founders');
st.naturalDeaths = false;
while (cal(st.t).season !== 2) Sim.advance(st, DAY); // autumn: the barley stands ripe
// a farm with every field ripe: one not sown this year has its next harvest counted with this one's
const hh = st.households.find(
    (h) =>
      h && !h.dissolved && h.farmstead !== null && st.farmsteads[h.farmstead].fields.every((f) => f.stage === 'ripe'),
  ),
  id = hh.holder;
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
for (let i = Steps.householdTasks(st, hh.id)?.tasks.length ?? 0; i--;) Sim.plan(st, id, 'remove', { i });
const view = (move) => Sim.projectsView(st, id, move),
  steps = (v) => new Map(v.projects.flatMap((P) => P.steps).map((s) => [s.id, s])),
  plan = () =>
    JSON.stringify(
      (Steps.householdTasks(st, hh.id)?.steps ?? []).map((s) => [s.what.goal, s.start ?? null, s.who || []]),
    ),
  order = () => (Steps.householdTasks(st, hh.id)?.tasks ?? []).map((t) => t.kind),
  move = (step, to) => {
    const L = Sim.layStep(st, id, step, to);
    assert.ok(L, `${step} can be laid`);
    assert.strictEqual(Sim.plan(st, id, 'lay', L.lay), true, `${step} is laid`);
    return L.undo;
  };
// the harvest, by hand and not in the plan: open, and laid with the crew shown
const crop = [...steps(view()).keys()].find((k) => k.endsWith('/harvest')),
  h0 = steps(view()).get(crop);
assert.ok(h0.open, 'the harvest is not in the plan yet');
const empty = plan(),
  day = Math.floor(st.t / DAY) + 1,
  undo0 = move(crop, { start: day * DAY });
{
  const s = steps(view()).get(crop);
  assert.ok(!s.open && !s.planned && s.tasks.every((x) => x.i !== null), 'in the plan, at the hour of the player');
  assert.ok(Math.abs(s.start - day * DAY) < 1e-6, `begins on day ${day}, ${s.start / DAY}`);
  assert.deepStrictEqual(s.crew, h0.crew, 'the crew shown works it');
}
assert.strictEqual(Sim.plan(st, id, 'lay', undo0), true);
assert.strictEqual(plan(), empty, 'undone, it has left the plan');
// other work laid by the agenda, then the harvest onto its days: the other stays, the two meet; moved past it, they no longer do
move(crop, { start: day * DAY });
const wood = [...Array(st.w.N).keys()].find((i) => Sim.plan(st, id, 'add', { wood: i, n: 20 }) === true);
assert.ok(wood !== undefined, 'a wood to fell in');
assert.strictEqual(Sim.plan(st, id, 'hand', { i: order().indexOf('wood'), hand: [id] }), true);
const other = () => [...steps(view()).values()].find((s) => s.label === 'wood'),
  o0 = other();
assert.ok(o0 && o0.planned, 'the felling, laid by the agenda');
const kept = plan(),
  undo1 = move(crop, { start: o0.start });
{
  const s = steps(view()).get(crop),
    o = other();
  assert.ok(Math.abs(o.start - o0.start) < 1e-6 && Math.abs(o.end - o0.end) < 1e-6, 'no bar moves but the one moved');
  assert.ok(s.clash && o.clash && s.meets[0].who.includes(id), 'the two meet on its head');
}
// a bar held shows what it would come to, and the plan stands
const before = plan(),
  held = steps(view({ id: crop, start: o0.end })).get(crop);
assert.ok(!held.clash && Math.abs(held.start - o0.end) < 1e-6, 'held past the felling, it meets nothing');
assert.strictEqual(plan(), before, 'the plan is not touched by a bar held');
move(crop, { start: o0.end });
assert.ok(!steps(view()).get(crop).clash && !other().clash, 'solved');
assert.deepStrictEqual([order()[0], order().at(-1)], ['wood', 'harvest'], "the plan's order is the bars'");
// fewer hands take longer; none may stand before the crop is ripe or before now
const whole = steps(view()).get(crop);
if (whole.crew.length > 1) {
  const alone = steps(view({ id: crop, crew: [id] })).get(crop);
  assert.ok(alone.end - alone.start > (whole.end - whole.start) * 1.5, 'one hand takes longer');
}
assert.ok(steps(view({ id: crop, start: 0 })).get(crop).start >= st.t, 'never before now');
// the fields of a crop follow one another in the plan's order: the first alone has an hour, and a move keeps the order the player gave them
// (Kim, 29 Dec 2026: one line per crop; page/ui2crop)
{
  const kept2 = plan(),
    fields = () =>
      (Steps.householdTasks(st, hh.id)?.steps ?? []).flatMap((s) =>
        s.what.goal.kind === 'harvest' ? [[s.what.goal.site, s.start ?? null]] : [],
      ),
    was = fields(),
    [i, j] = ['indexOf', 'lastIndexOf'].map((f) => order()[f]('harvest'));
  assert.ok(was.length > 1 && was.slice(1).every((x) => x[1] === null), 'the first alone has an hour');
  assert.strictEqual(Sim.plan(st, id, 'move', { from: j, to: i }), true);
  const last = [was.at(-1)[0], ...was.slice(0, -1).map((x) => x[0])],
    at = o0.end + DAY,
    undo = move(crop, { start: at });
  assert.deepStrictEqual(
    fields(),
    last.map((tile, k) => [tile, k ? null : at]),
    'in the order the player gave them, from the new hour',
  );
  assert.ok(Math.abs(steps(view()).get(crop).start - at) < 1e-6, 'shown from the hour of the first');
  assert.strictEqual(Sim.plan(st, id, 'lay', undo), true);
  assert.strictEqual(Sim.plan(st, id, 'move', { from: i, to: j }), true);
  assert.strictEqual(plan(), kept2, 'and back');
}
// undone step by step from the clash
{
  const L = Sim.layStep(st, id, crop, { start: o0.start });
  assert.strictEqual(Sim.plan(st, id, 'lay', L.lay), true);
  assert.strictEqual(Sim.plan(st, id, 'lay', L.undo), true);
  assert.ok(!steps(view()).get(crop).clash, 'back past the felling');
  assert.strictEqual(Sim.plan(st, id, 'lay', undo1), true);
  assert.strictEqual(plan(), kept, 'the plan is what it was before both moves');
}
// a step with an hour given to one of its tasks alone keeps its place too, and no two bars left where they are come to clash, whichever
// other bar is moved (review of VB-2416)
{
  const [a, b] = steps(view()).get(crop).tasks,
    all = () =>
      [...steps(view()).values()]
        .filter((s) => s.id !== other().id)
        .map((s) => [s.id, Math.round(s.start * 100) / 100]);
  assert.ok(a && b, 'two fields to reap');
  for (const x of [a, b]) Sim.plan(st, id, 'lay', { tasks: [{ task: x.task, start: null }] });
  Sim.plan(st, id, 'lay', { tasks: [{ task: b.task, start: o0.end + 3 * DAY }] });
  const was = all(),
    met = (v) =>
      [...steps(v).values()]
        .filter((s) => s.id !== other().id)
        .flatMap((s) => s.meets.filter((m) => m.key !== 'wood').map((m) => `${s.id}>${m.key}`));
  const clashes = met(view());
  move(other().id, { start: st.t + 20 * DAY });
  assert.deepStrictEqual(all(), was, 'no other bar moves');
  assert.deepStrictEqual(met(view()), clashes, 'nor comes to clash');
  assert.strictEqual(Sim.plan(st, id, 'lay', { tasks: [{ task: a.task, out: true }] }), true);
}
const last = plan();
// refused: nothing named, a stranger's hand, work there is none of
assert.match(Sim.plan(st, id, 'lay', { tasks: [] }), /no task/);
assert.match(Sim.plan(st, id, 'lay', { tasks: [{ task: { wood }, hand: [99999] }] }), /no living member/);
assert.notStrictEqual(Sim.plan(st, id, 'lay', { tasks: [{ task: { harvest: wood } }] }), true);
assert.strictEqual(plan(), last, 'a refusal changes nothing');
assert.strictEqual(Sim.layStep(st, id, 'no such step', {}), null);
// a felling given to nobody, taken up by another of the household until it has no room left, is still in the plan's days and in the view
{
  for (let i = order().length; i--;) Sim.plan(st, id, 'remove', { i });
  const tile = [...Array(st.w.N).keys()].find((i) => Sim.plan(st, id, 'add', { wood: i, n: 3 }) === true);
  const { job } = VB['sim/kinds'].goalSteps(st, hh.id, 'wood', tile, { kind: 'wood', site: tile, n: 3 }).steps[0],
    mate = hh.members.find((m) => m !== id && st.pawns[m].died === null && st.pawns[m].age >= 16);
  assert.ok(job && mate !== undefined, 'the felling is posted, and there is another to do it');
  if (!job.claims.includes(mate))
    VB['sim/commands'].issue(st, { actor: mate, verb: 'work', target: job.key, source: 'player' });
  assert.deepStrictEqual([...job.claims], [mate], 'the other has it in hand');
  assert.ok(
    [...steps(view()).values()].some((s) => s.label === 'wood'),
    'the felling another took up is still shown',
  );
}
// one field of a crop given to other hands on a later day: the step begins where the agenda has the others, by hand as in an automatic household
{
  const sites = st.farmsteads[hh.farmstead].fields.map((f) => f.tile),
    later = (Math.floor(st.t / DAY) + 5) * DAY + 6,
    mate = hh.members.find((m) => m !== id && st.pawns[m].age >= 16);
  assert.ok(sites.length > 1);
  for (const harvest of sites) assert.strictEqual(Sim.plan(st, id, 'add', { harvest }), true);
  for (const auto of [false, true]) {
    Sim.setAuto(st, id, auto);
    assert.strictEqual(Steps.byHand(st, hh.id), !auto);
    const tasks = sites.map((harvest, k) => ({ task: { harvest }, start: k ? null : later, hand: [k ? id : mate] }));
    assert.strictEqual(Sim.plan(st, id, 'lay', { tasks }), true);
    const s = steps(view()).get(crop),
      rest = Sim.agenda(st, id).plan.filter((e) => e.kind === 'harvest' && e.site !== sites[0]),
      first = Math.min(...rest.map((e) => e.starts));
    assert.ok(Math.abs(s.start - first) < 1e-6 && s.start < later - DAY, `it begins with them (auto: ${auto})`);
  }
  // an automatic household's timetable lays each field at an hour of its own: the last ends where the bar does
  const at = st.t + DAY,
    held = steps(view({ id: crop, start: at })).get(crop),
    end = Sim.layStep(st, id, crop, { start: at })
      .lay.tasks.filter((x) => x.task.harvest !== undefined)
      .at(-1),
    { hours } = held.tasks.find((x) => x.task.harvest === end.task.harvest),
    [a, b] = Sim.WORK;
  assert.ok(Math.abs(end.start + (hours / held.crew.length / (b - a)) * DAY - held.end) < 1e-6, "to the bar's end");
}
console.log('laying: ok');
