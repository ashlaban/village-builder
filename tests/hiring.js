// @suite integration
// The morning's hiring off the notice board (sim/hiring): of two farms that pay for work, a hand goes to the one whose wage leaves it more;
// the other gets the next, or nobody. A head whose field work is short after its asks has it on the board too, at the wage of other work.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { tinyWorld, tinyState } = require('./lib/tiny.js');
const Jobs = VB['sim/jobs'],
  Hands = VB['sim/hands'],
  Hiring = VB['sim/hiring'],
  Board = VB['sim/board'],
  Traits = VB['sim/traits'],
  Stores = VB['sim/stores'],
  { yearlyRations } = VB['sim/fieldplans'];
const barley = Stores.grainGood('barley');
// Three farms: two rich ones with grinding for one hand each, and the first, poor, its day all free
const make = () => {
  const st = tinyState(tinyWorld(Array(20).fill('.'.repeat(36))), [{ at: [8, 10], farms: 3, sizes: [7, 4, 4] }], {
    seed: 1,
  });
  Sim.advance(st, 3);
  const [A, B, C] = st.households,
    { freeHands, dropJob } = VB['sim/agents'];
  for (const { id } of [A, B, C])
    for (const j of [...(st.jobsBy.get(`household:${id}`) || [])]) {
      if (j.claims.length) freeHands(st, j, -1);
      dropJob(st, j);
    }
  st.handsToday = undefined;
  Stores.take(st, A, 'grain', Stores.grainOf(A) * 0.8, 'away');
  for (const hh of [B, C]) {
    Stores.put(st, hh, barley, 6 * yearlyRations(st, hh), 'harvest');
    const f = st.farmsteads[hh.farmstead];
    Jobs.post(st, `grind:t${hh.id}`, 'grind', { type: 'household', id: hh.id }, f.house, { hours: 6, farm: f });
  }
  VB['sim/day'].allot(st, A, Sim.cal(st.t));
  return { st, A, B, C };
};
const lent = (st) => Object.entries(st.handsToday?.by ?? {}).map(([id, e]) => ({ id: +id, ...e }));
const ambition = (st, hh, v) => {
  st.pawns[hh.holder].traits[Traits.IDX.ambition] = v;
  return Hands.projectRate(st, hh);
};
for (const rich of [1, 2]) {
  const { st, A } = make(),
    hirers = [st.households[1], st.households[2]],
    well = st.households[rich],
    ill = hirers.find((h) => h !== well);
  assert(ambition(st, well, 1) > ambition(st, ill, 0), 'setup: one pays better');
  // one hand to be had: the others of the poor farm are lent already
  const [[hand], ...others] = Hands.spareOf(st, A, true);
  for (const [id] of others) Hands.hireFor(st, A, 'daily', id, 2, 0);
  Hiring.hireAll(st);
  const took = lent(st).filter((x) => x.id === hand);
  assert.strictEqual(took.length, 1, 'hired once');
  assert.strictEqual(took[0].household, well.id, 'by the farm that pays it best, whichever is asked first');
  assert(!lent(st).some((x) => x.household === ill.id && A.members.includes(x.id)), 'the other gets nobody');
}
// ---- field work short of hands is a notice like any other ----
{
  const { st, B } = make(),
    f = st.farmsteads[B.farmstead],
    asks = Hands.HANDS.asks,
    kinds = () => Board.work(st, B).map((x) => x.kind);
  assert.deepStrictEqual(kinds(), ['daily']);
  Hands.HANDS.asks = 0; // nobody is asked for a gift of hands
  Hands.askFor(st, B, 7, Sim.cal(st.t));
  Hands.HANDS.asks = asks;
  assert.deepStrictEqual(kinds().sort(), ['daily', 'field']);
  assert.strictEqual(Hands.unmet(st, B), 7);
  Hiring.hireAll(st);
  const field = lent(st).filter((x) => x.work === 'field');
  assert(field.length >= 1 && field.every((x) => x.household === B.id && x.rate === Hands.projectRate(st, B)));
  assert(Hands.unmet(st, B) < 7, 'what they give is off the board');
  assert(f);
}
console.log('hiring: ok');
