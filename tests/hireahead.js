// @suite integration
// A hand of a farm planned by hand is hired only with its head's yes, a day ahead (sim/hireahead): nobody goes the same morning; the head is
// asked for the next day; a no holds and nobody goes; a yes stands in the plan and the hand goes that day, at the wage agreed; the work a
// player gave the hand waits for it.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { setAutoOff } = require('./lib/byhand.js')(VB);
const Jobs = VB['sim/jobs'],
  Hands = VB['sim/hands'],
  Hiring = VB['sim/hiring'],
  Ahead = VB['sim/hireahead'],
  Offers = VB['sim/offers'],
  Steps = VB['sim/steps'],
  Stores = VB['sim/stores'],
  { yearlyRations } = VB['sim/fieldplans'],
  { DAY } = VB['sim/rules'];
// Two farms: B, rich, pays for grinding; A, poor, its day all free, is planned by hand (with `byHand`)
const make = (byHand = true) => {
  const st = tinyState(tinyWorld(Array(20).fill('.'.repeat(36))), [{ at: [8, 10], farms: 2, sizes: [7, 4] }], {
    seed: 1,
  });
  Sim.advance(st, 3);
  const [A, B] = st.households,
    { freeHands, dropJob } = VB['sim/agents'];
  for (const { id } of [A, B])
    for (const j of [...(st.jobsBy.get(`household:${id}`) || [])]) {
      if (j.claims.length) freeHands(st, j, -1);
      dropJob(st, j);
    }
  st.handsToday = undefined;
  Stores.take(st, A, 'grain', Stores.grainOf(A) * 0.8, 'away');
  Stores.put(st, B, Stores.grainGood('barley'), 6 * yearlyRations(st, B), 'harvest');
  const work = () => {
    const f = st.farmsteads[B.farmstead];
    Jobs.post(st, `grind:t${st.t}`, 'grind', { type: 'household', id: B.id }, f.house, { hours: 6, farm: f });
  };
  work();
  VB['sim/day'].allot(st, A, Sim.cal(st.t));
  if (byHand) {
    st.pawns[A.holder].played = true;
    setAutoOff(st, A.holder);
  }
  return { st, A, B, work };
};
const lentOf = (st, hh) => hh.members.filter((id) => Hands.lentToday(st, id));
const asks = (st) => st.offers.filter((o) => o.basis === 'hire');
const answer = (st, o, yes) => Offers.answer(st, o.to, o.id, yes);
{
  const { st, A } = make(false);
  Hiring.hireAll(st);
  assert(lentOf(st, A).length > 0, 'setup: a farm that plans itself lends a hand the same morning');
  assert.strictEqual(asks(st).length, 0);
}
// ---- asked a day ahead; a no holds ----
{
  const { st, A, B } = make();
  assert(Steps.byHand(st, A.id));
  Hiring.hireAll(st);
  assert.strictEqual(lentOf(st, A).length, 0, 'nobody goes the same morning');
  const [o, ...more] = asks(st);
  assert(o && !more.length, 'one ask');
  assert.deepStrictEqual([o.from, o.to], [B.holder, A.holder]);
  assert.strictEqual(o.wants.day, Math.floor(st.t / DAY) + Ahead.HIREAHEAD.notice);
  assert(o.due > st.t && o.due <= o.wants.day * DAY, 'it stands till the day begins');
  Hiring.hireAll(st);
  assert.strictEqual(asks(st).length, 1, 'one ask at a time');
  answer(st, o, false);
  assert.strictEqual(Ahead.promisedOf(st, o.wants.pawn).length, 0);
  Hiring.hireAll(st);
  assert(!asks(st).some((x) => x.wants.pawn === o.wants.pawn && x.from === o.from), 'a no holds');
}
// ---- no answer by the day: nobody goes ----
{
  const { st, A } = make();
  Hiring.hireAll(st);
  const [o] = asks(st);
  st.t = o.wants.day * DAY + 0.5;
  Offers.dueOffers(st);
  assert(!asks(st).includes(o) && A.hiredOut === undefined, 'it lapses');
}
// ---- a yes stands in the plan, and the hand goes that day ----
for (const still of [true, false]) {
  const { st, A, B, work } = make();
  Hiring.hireAll(st);
  const [o] = asks(st),
    id = o.wants.pawn;
  answer(st, o, true);
  assert.strictEqual(Ahead.promisedOf(st, id).length, 1);
  const row = () => VB['sim/ahead'].hiredDays(st, id);
  assert.strictEqual(row().length, 1, 'the day stands in the plan');
  assert.strictEqual(Math.floor(row()[0].from / DAY), o.wants.day);
  // the morning of the day, as the hiring of it finds them
  st.t = o.wants.day * DAY + VB['sim/rules'].WORK[0];
  st.handsToday = undefined;
  if (still) work();
  else for (const j of [...(st.jobsBy.get(`household:${B.id}`) || [])]) VB['sim/agents'].dropJob(st, j);
  Hiring.hireAll(st);
  assert.strictEqual(!!Hands.lentToday(st, id), still, still ? 'it goes' : 'no work there: it stays');
  if (still) {
    const e = st.handsToday.by[id];
    assert.strictEqual(e.household, B.id);
    assert.strictEqual(e.rate, o.gives.rate, 'the wage agreed');
  } else assert(st.record.some((e) => e.kind === 'hireOff' && e.pawn === id));
  assert.strictEqual(A.hiredOut, undefined, 'and the promise is spent');
}
console.log('hireahead: ok');
