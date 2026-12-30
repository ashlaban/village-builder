// @suite integration
// The goods of the Projects panel (sim/projectgoods; Kim, 28 Dec 2026, thread "Make the plan panel intuitive on mobile"): the firewood and the
// timber at home over the year with what the plan brings and takes, in the order of its bars. The firewood's deadline is the store
// running out; more trees make a longer cutting and a store that lasts; a building takes the timber that is home as it begins, so felling
// done before it saves its people theirs; a step's amount and a step taken off are undone exactly.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { DAY, cal } = VB['sim/rules'];
const Steps = VB['sim/steps'];
const { tinyWorld } = require('./lib/tiny.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = Sim.seed(tinyWorld(rows), 7, 'founders');
st.naturalDeaths = false;
while (cal(st.t).season !== 2) Sim.advance(st, DAY);
const hh = st.households.find((h) => h && !h.dissolved && h.farmstead !== null),
  id = hh.holder,
  f = st.farmsteads[hh.farmstead];
Sim.inhabit(st, id);
Sim.setAuto(st, id, false);
for (let i = Steps.householdTasks(st, hh.id)?.tasks.length ?? 0; i--;) Sim.plan(st, id, 'remove', { i });
hh.goods.wood = 9; // a store for some of the winter
hh.goods.timber = 0;
const view = () => Sim.projectsView(st, id),
  steps = () =>
    new Map(
      view()
        .projects.flatMap((P) => P.steps)
        .map((s) => [s.id, s]),
    ),
  plan = () => JSON.stringify(Steps.householdTasks(st, hh.id)?.steps.map((s) => [s.what.goal, s.start ?? null, s.who])),
  lay = (step, to) => {
    const L = Sim.layStep(st, id, step, to);
    assert.ok(L, `${step} can be laid`);
    assert.strictEqual(Sim.plan(st, id, 'lay', L.lay), true);
    return L.undo;
  };
// nothing planned: the store falls and is empty within the winter
{
  const { goods } = view();
  assert.ok(
    goods.fuel.levels.every((n, i, all) => n >= 0 && (!i || n <= all[i - 1])),
    'it only burns',
  );
  assert.ok(goods.fuel.out !== null && goods.fuel.short, 'and runs out before the winter is over');
  assert.strictEqual(cal(goods.winter - 1).season, 3, 'the winter ends');
}
// felled and cut: the cutting's hours are the trees', its deadline the day the store would be empty without it
const wood = [...Array(st.w.N).keys()].find((i) => Sim.plan(st, id, 'add', { wood: i, n: 3, hand: id }) === true),
  fell = `wood:${wood}`,
  cut = `firewood:${f.house}`;
assert.strictEqual(view().goods.timber.cut, 0, 'timber is no firewood until it is cut');
assert.strictEqual(Sim.plan(st, id, 'add', { firewood: f.house, hand: id }), true);
lay(fell, { start: Math.ceil(st.t / DAY) * DAY });
const c3 = steps().get(cut),
  out3 = view().goods.fuel.out;
assert.strictEqual(c3.cuts, 9, 'three trees, nine firewood');
assert.strictEqual(c3.win.what, 'fuel');
assert.ok(c3.win.close < out3, 'its deadline is the store without it');
assert.ok(c3.start >= steps().get(fell).end - 1e-6, 'cut once it is felled');
const three = plan(),
  undo = lay(fell, { n: 15 }),
  c15 = steps().get(cut);
assert.strictEqual(c15.cuts, 45);
assert.ok(c15.hours > 4 * c3.hours, 'five times the trees, a longer cutting');
assert.ok(view().goods.fuel.out === null || view().goods.fuel.out > out3, 'the store lasts longer');
assert.ok(!view().goods.fuel.short, 'past the winter');
assert.strictEqual(Sim.plan(st, id, 'lay', undo), true);
assert.strictEqual(plan(), three, 'undone');
assert.ok(typeof Sim.plan(st, id, 'lay', { tasks: [{ task: { wood }, n: 0 }] }) === 'string', 'no felling of nothing');
// a building: what is home as it begins is its; the felling before it brings that, the felling after does not
assert.strictEqual(Sim.plan(st, id, 'add', { upgrade: f.house, what: 'timber', hand: id }), true);
const build = `upgrade:${f.house}/timber`,
  day = (n) => (Math.ceil(st.t / DAY) + n) * DAY;
lay(cut, { start: day(20) });
lay(build, { start: day(10) });
const { need, home } = steps().get(build).takes;
assert.ok(need > 9 && home === 9, `needs ${need}, finds the nine felled before it`);
assert.strictEqual(steps().get(cut).cuts, 0, 'none is left to cut');
lay(fell, { start: day(12) });
assert.strictEqual(steps().get(build).takes.home, 0, 'felled after it began: its people fell their own');
assert.strictEqual(steps().get(cut).cuts, 9, 'and the cutting has it');
// the cutting's amount set: reserved, so the building that begins first leaves it (Kim, 30 Dec 2026)
{
  const was = plan();
  Sim.plan(st, id, 'remove', { i: Steps.householdTasks(st, hh.id).tasks.findIndex((t) => t.kind === 'firewood') });
  assert.strictEqual(Sim.plan(st, id, 'add', { firewood: f.house, n: 5, hand: id }), true);
  lay(cut, { start: day(20) });
  lay(fell, { start: day(1) });
  assert.strictEqual(steps().get(build).takes.home, 4, 'nine felled, five of them reserved');
  assert.strictEqual(steps().get(cut).cuts, 5);
  assert.deepStrictEqual(steps().get(cut).count, { n: 5, most: 9 });
  const back = lay(cut, { n: 8 });
  assert.strictEqual(steps().get(build).takes.home, 1, 'more reserved, less for the building');
  assert.strictEqual(Sim.plan(st, id, 'lay', back), true);
  assert.strictEqual(steps().get(cut).cuts, 5, 'undone');
  Sim.plan(st, id, 'remove', { i: Steps.householdTasks(st, hh.id).tasks.findIndex((t) => t.kind === 'firewood') });
  assert.strictEqual(Sim.plan(st, id, 'add', { firewood: f.house, hand: id }), true);
  lay(cut, { start: day(20) });
  lay(fell, { start: day(12) });
  assert.strictEqual(JSON.parse(plan()).length, JSON.parse(was).length);
}
// never more trees than stand, whatever the task asks for
{
  const had = st.w.trees[wood];
  st.w.trees[wood] = 2;
  assert.deepStrictEqual(steps().get(fell).count, { n: 2, most: 2 });
  assert.strictEqual(steps().get(cut).cuts, 6, 'the firewood of the trees that stand');
  st.w.trees[wood] = had;
}
// the player's keep and days are the plan's too
const ix = () => Steps.householdTasks(st, hh.id).tasks.findIndex((t) => t.kind === 'wood');
assert.strictEqual(Sim.plan(st, id, 'keep', { i: ix() }), true);
assert.strictEqual(Sim.plan(st, id, 'date', { i: ix(), from: day(1) / DAY, by: day(30) / DAY }), true);
const dated = () => {
  const s = Steps.householdTasks(st, hh.id).steps[ix()];
  return [s.kept, s.from, s.by, s.start];
};
const dates = dated();
// taken off the plan, all of a project at once, and laid back as it was
const all = plan(),
  back = lay([fell, cut], { out: true });
assert.ok(!steps().has(fell) && !steps().has(cut), 'off the plan');
assert.strictEqual(Sim.plan(st, id, 'lay', back), true);
assert.strictEqual(plan(), all, 'laid back');
assert.deepStrictEqual(dated(), dates, 'kept, and dated, as it was');
// a workshop in the plan takes its timber as its stage begins, as a building does; before it is there, it is only held back
for (const good of ['stone/granite', 'clay']) VB['sim/stores'].put(st, hh, good, 4, 'start');
assert.strictEqual(
  Sim.command(st, { actor: id, verb: 'project', target: hh.id, args: { what: 'pottery' }, source: 'player' }),
  true,
);
const shop = () => view().projects.find((P) => P.kind === 'shop');
assert.strictEqual(shop().steps[0].takes, null, 'not in the plan');
Sim.advance(st, 24); // its work is posted
assert.strictEqual(Sim.plan(st, id, 'add', { key: shop().todo }), true);
assert.strictEqual(shop().steps[0].takes, null, 'its two loads were brought to it at once');
VB['sim/projects'].projectsOf(st, 'household', hh.id).find((p) => p.what === 'pottery').steps[0].wood = 0;
assert.strictEqual(shop().steps[0].takes.need, VB['sim/pottery'].POTTERY.timber, 'not brought yet');
console.log('projectgoods: ok');
