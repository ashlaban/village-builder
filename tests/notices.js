// @suite integration
// The notice board (sim/notices): a pawn sees the paid work its neighbours would hire it for today, by their own rule (sim/daywork,
// sim/builders), takes a job, works it and is paid; it may leave it, paid for the hours done. A head that hires nobody offers nothing.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { tinyWorld, tinyState } = require('./lib/tiny.js');
const { setAutoOff } = require('./lib/byhand.js')(VB);
const Jobs = VB['sim/jobs'],
  Hands = VB['sim/hands'],
  Daywork = VB['sim/daywork'],
  Stores = VB['sim/stores'],
  { spare } = VB['sim/spare'],
  { yearlyRations } = VB['sim/fieldplans'];
const barley = Stores.grainGood('barley');
// Two farms of a village at ten in the morning: A, whose head is played on a plan of its own, and B, rich, with `tasks` tasks of
// grinding open that nobody of its own is called to. `kind`: the work there is.
const make = (tasks = 3, kind = 'grind') => {
  const st = tinyState(tinyWorld(Array(20).fill('.'.repeat(36))), [{ at: [8, 10], farms: 2, sizes: [7, 4] }], {
    seed: 1,
  });
  Sim.advance(st, 3);
  const [A, B] = st.households,
    { freeHands, dropJob } = VB['sim/agents'],
    me = A.holder;
  for (const key of [`household:${A.id}`, `household:${B.id}`])
    for (const j of [...(st.jobsBy.get(key) || [])]) {
      if (j.claims.length) freeHands(st, j, -1);
      dropJob(st, j);
    }
  st.handsToday = undefined;
  Stores.put(st, B, barley, 6 * yearlyRations(st, B), 'harvest');
  const site = st.farmsteads[B.farmstead].house;
  for (let i = 0; i < tasks; i++)
    Jobs.post(st, `${kind}:t${i}`, kind, { type: 'household', id: B.id }, site, {
      hours: 5,
      farm: st.farmsteads[B.farmstead],
    });
  Sim.inhabit(st, me);
  setAutoOff(st, me);
  return { st, A, B, me };
};
const take = (st, me, household, work = 'daily') =>
  Sim.command(st, { actor: me, verb: 'takeHire', target: household, args: { work }, source: 'player' });

// ---- what is offered: the hirer's own rule and wage ----
{
  const { st, A, B, me } = make();
  const [n, ...more] = Sim.notices(st, me);
  assert(n, 'the rich neighbour pays for work');
  assert.deepStrictEqual(more, [], 'one notice for its everyday work');
  assert.deepStrictEqual([n.household, n.work, n.kinds], [B.id, 'daily', ['grind']]);
  assert.strictEqual(n.rate, Hands.projectRate(st, B), 'at the wage it pays anyone');
  assert.strictEqual(n.wage, Hands.projectWage(n.hours, n.rate));
  assert(n.hours >= Hands.HANDS.least && n.hours <= 15);
  assert.deepStrictEqual(Sim.notices(st, B.holder), [], 'the poor farm offers nothing');
  Stores.take(st, B, barley, spare(st, B, 'ease') + 0.5, 'harvest');
  assert.deepStrictEqual(Sim.notices(st, me), [], 'nor does one without grain to spare');
  assert.match(String(take(st, me, B.id)), /no such work/);
  assert.strictEqual(A.id === B.id, false);
}
// ---- taken, worked, paid ----
{
  const { st, A, B, me } = make(),
    [n] = Sim.notices(st, me),
    paid0 = VB.count.wagesPaidHired;
  assert.match(String(take(st, me, B.id, 'project')), /no such work/, 'it builds nothing');
  assert.strictEqual(take(st, me, B.id), true);
  assert.deepStrictEqual(Sim.hireOf(st, me), { household: B.id, given: n.hours, worked: 0, wage: n.wage });
  assert.match(Sim.lookWhy(st, me), /already at work/);
  assert.deepStrictEqual(Sim.notices(st, me), [], 'one job a day');
  Sim.advance(st, 1);
  const j = st.agents[me].job;
  assert(j && j.owner.id === B.id && st.agents[me].basis === 'hired', 'it goes to the work, on a plan of its own');
  for (let i = 0; i < 40 && Hands.on(st, me) !== null; i++) Sim.advance(st, 0.5);
  const e = st.handsToday.by[me];
  assert(e.worked > 0, 'it worked');
  assert.strictEqual(VB.count.wagesPaidHired - paid0, Hands.projectWage(e.worked, e.rate), 'and was paid for it');
  assert.strictEqual(Sim.hireOf(st, me), null);
  assert(A.members.includes(me));
}
// ---- left before its hours are given ----
{
  const { st, B, me } = make();
  assert.match(
    String(Sim.command(st, { actor: me, verb: 'leaveHire', target: null, args: {}, source: 'player' })),
    /not hired/,
  );
  assert.strictEqual(take(st, me, B.id), true);
  for (let i = 0; i < 20 && !(Sim.hireOf(st, me)?.worked >= 1); i++) Sim.advance(st, 0.2);
  const { worked } = Sim.hireOf(st, me),
    paid0 = VB.count.wagesPaidHired,
    { rate } = st.handsToday.by[me];
  assert(worked >= 1);
  assert.strictEqual(Sim.command(st, { actor: me, verb: 'leaveHire', target: null, args: {}, source: 'player' }), true);
  assert.strictEqual(VB.count.wagesPaidHired - paid0, Hands.projectWage(worked, rate), 'paid for the hours done');
  assert.strictEqual(st.agents[me].job, null, 'and off the work');
  assert.match(Sim.lookWhy(st, me), /has worked/);
  assert.match(
    String(take(st, me, B.id)),
    /has worked/,
    'one job a day: a wage is not earned anew by leaving and coming back',
  );
  assert.strictEqual(Daywork.offer(st, B)?.most ?? 1, 1, 'and it counts among the hands hired today');
}
// ---- what the hands hired already will do, and their wages, are not offered again ----
{
  const { st, A, B, me } = make(1),
    other = A.members.find((id) => id !== me && VB['sim/ages'].atLeast(st, st.pawns[id], 'youth'));
  assert.strictEqual(Sim.notices(st, me).length, 1);
  Hands.hireFor(st, B, 'daily', other, 4, Hands.CUSTOM);
  assert.deepStrictEqual(Sim.notices(st, me), [], 'an hour is left of the work');
  for (let i = 0; i < 6; i++)
    Jobs.post(st, `grind:more${i}`, 'grind', { type: 'household', id: B.id }, st.farmsteads[B.farmstead].house, {
      hours: 5,
      farm: st.farmsteads[B.farmstead],
    });
  const left = Daywork.offer(st, B);
  assert.strictEqual(left.most, Daywork.DAYWORK.most - 1);
  assert.strictEqual(left.spare, spare(st, B, 'ease') - Hands.projectWage(4, Hands.CUSTOM));
  st.handsToday.by[other].work = 'project';
  const both = Daywork.offer(st, B);
  assert.strictEqual(both.spare, left.spare, 'a wage promised for its building comes from the same purse');
  assert.strictEqual(both.most, Daywork.DAYWORK.most, 'the hands for each are counted apart');
}
// ---- a played head offers work only while it hires; and when nobody can take any ----
{
  const { st, B, me } = make();
  Sim.uninhabit(st);
  Sim.inhabit(st, B.holder);
  setAutoOff(st, B.holder);
  assert.deepStrictEqual(Sim.notices(st, me), []);
  Sim.head(st, B.holder, 'hireDaywork', { on: true });
  assert.strictEqual(Sim.notices(st, me).length, 1);
  while (st.t % 24 < 19) Sim.advance(st, 0.5);
  assert.deepStrictEqual(Sim.notices(st, me), []);
  assert.match(Sim.lookWhy(st, me), /nearly over/);
}
console.log('notices: ok');
