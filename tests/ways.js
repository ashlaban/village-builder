// @suite fast
// The needs graph (sim/ways; Kim, 17 Dec 2026: design 07, The needs graph): its ways are read from the kinds' own records (no table
// beside them), a kind may only give an amount of what it lists, and a household's mix for warmth takes what it holds first: timber at
// home is cut before any tree is felled, and nothing is planned once the season's goal is met.
const assert = require('assert');
const VB = require('../src/load.js'),
  W = VB['sim/ways'],
  K = VB['sim/kinds'].KINDS,
  Stores = VB['sim/stores'];
const { generated } = require('./lib/worlds.js');
const kinds = (g, st) => W.waysTo(st, g).map((w) => w.kind);
const island = generated(7, { cols: 120, rows: 85 });
const st = VB.sim.seed(island, 7, 'founders');
VB.sim.advance(st, 24);
// the ways come from the kinds' records
for (const [g, w] of W.waysTo(st, 'firewood')
  .concat(W.waysTo(st, 'timber'))
  .map((w) => [w.good, w]))
  assert.ok(K[w.kind].gives.includes(g), `${w.kind} gives ${g} on its own record`);
assert.ok(kinds('firewood', st).includes('firewood') && kinds('timber', st).includes('wood'), 'cut and fell are ways');
assert.deepStrictEqual(
  W.servesOf('warmth').map((s) => s.good),
  ['firewood', 'peat'],
  'firewood and peat fill warmth (sim/ends)',
);
// stock first: a household short of fuel with free timber at home cuts it before it fells (timber a building keeps is not free)
const hh = st.households[[...st.liveHouseholds][0]];
Stores.take(st, hh, 'wood', hh.goods.wood, 'gift');
if (hh.goods.peat) Stores.take(st, hh, 'peat', hh.goods.peat, 'gift');
const Wood = VB['sim/wood'];
Stores.put(st, hh, 'timber', 6, 'gift');
Stores.put(st, hh, 'timber', Wood.timberOf(hh) - Wood.timberFree(st, hh), 'gift'); // what a building keeps is not free: 6 free
const m = W.mix(st, hh);
assert.ok(m && m.short > 0, 'short of fuel with none held');
assert.ok(m.tasks[0].kind === 'firewood' && m.tasks[0].fromStock.timber > 0, 'the timber held is cut first');
assert.ok(
  m.tasks.slice(0, 2).every((t) => t.fromStock.timber > 0),
  'two loads of timber held: two cuttings from stock before any felling',
);
assert.ok(m.left <= 1e-9 || m.tasks.length === W.WAYS.tasks, 'the shortfall is met');
// a goal met: nothing planned
Stores.put(st, hh, 'wood', m.goal + 10, 'gift');
assert.strictEqual(W.mix(st, hh).tasks.length, 0, 'a goal met plans nothing');
// the head plans it (Kim, 17 Dec 2026): at its review an automatic head writes the mix's tasks into the household's plan, its own; what
// the plan already brings counts as coming, so a second review plans nothing more; a cutting planned holds back the timber it will cut
{
  const Steps = VB['sim/steps'];
  Stores.take(st, hh, 'wood', hh.goods.wood, 'gift');
  const stage = VB.REVIEW_STAGES.find((x) => x.owner === 'sim/ways');
  const fill = () => stage.run(st, { plan: st.plans.households.get(hh.id), c: null, why: 'day' });
  const own = () => (Steps.householdTasks(st, hh.id, false)?.tasks || []).map((t) => t.kind).sort();
  const before = W.mix(st, hh, 'warmth', W.coming(st, hh));
  assert.ok(before.tasks.length > 0, 'short: a mix to plan');
  fill();
  assert.ok(own().includes('firewood'), `the cutting planned: ${own()}`);
  assert.ok(W.coming(st, hh) > 0 || Wood.timberFree(st, hh) > 0, 'what the plan brings counts');
  const n = own().length;
  fill();
  assert.strictEqual(own().length, n, 'planned once: a second review adds nothing');
  assert.ok(
    Stores.reserved(st, hh, 'timber') >= Wood.timberFree(st, hh) - 1e-9,
    'the timber to be cut is reserved: no sale takes it',
  );
  assert.ok(VB['sim/woodsale'].spare(st, hh, 'timber') <= 1e-9, 'none of it spare');
}
// a wood that cannot be walked to is no way: no felling is reckoned with
{
  Stores.take(st, hh, 'wood', hh.goods.wood, 'gift');
  Stores.take(st, hh, 'timber', Wood.timberOf(hh), 'gift');
  const fells = () => W.mix(st, hh).tasks.some((t) => t.via.timber === 'wood'),
    house = st.farmsteads[hh.farmstead].house,
    R = VB['sim/routes'];
  assert.ok(fells(), 'setup: short with no timber, it reckons with felling');
  for (let d = 0; d < 6; d++) {
    const t = st.w.nb[house * 6 + d];
    st.w.water[t] = 1;
    st.w.ocean[t] = 1;
    R.costChanged(st, t);
  }
  R.refreshRoutes(st);
  assert.ok(!fells(), 'cut off from the wood, it does not');
}
console.log('ways: ok');
