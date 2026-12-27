// @suite integration
// Everyday work for pay (sim/daywork): a head with more than SPARE.easeYears of grain hires neighbours who hold less by the day, for its
// spinning, grinding and field work and not for a trade's work, and pays their household in grain; a played head does so only while it has
// said so (the verb hireDaywork). And a household whose other sources feed it sows fewer fields than its hands can till (sim/fieldplans).
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { tinyWorld, tinyState } = require('./lib/tiny.js');
const { setAutoOff } = require('./lib/byhand.js')(VB);
const { eligible, everyday } = VB['sim/eligibility'],
  Jobs = VB['sim/jobs'],
  Hands = VB['sim/hands'],
  Daywork = VB['sim/daywork'],
  Hiring = VB['sim/hiring'],
  Stores = VB['sim/stores'],
  { SPARE, spare } = VB['sim/spare'],
  { yearlyRations, fieldsWanted, fieldsSown } = VB['sim/fieldplans'];
const barley = Stores.grainGood('barley');
// A rich farm (B) and a poor one (A) in one village, the grown hands of A free today, and B's one task to spin wool for `hours`
const make = (hours = 6) => {
  const st = tinyState(tinyWorld(Array(20).fill('.'.repeat(36))), [{ at: [8, 10], farms: 2, sizes: [7, 4] }], {
    seed: 1,
  });
  Sim.advance(st, 3);
  const [A, B] = st.households,
    { freeHands, dropJob } = VB['sim/agents'];
  for (const key of [`household:${A.id}`, `household:${B.id}`])
    for (const j of [...(st.jobsBy.get(key) || [])]) {
      if (j.claims.length) freeHands(st, j, -1);
      dropJob(st, j);
    }
  st.handsToday = undefined;
  Stores.take(st, A, barley, Stores.grainOf(A) - 0.5 * yearlyRations(st, A), 'harvest');
  Stores.put(st, B, barley, 6 * yearlyRations(st, B), 'harvest');
  const day = st.plans.households.get(A.id).day;
  for (const id of A.members) day.free[id] = 8;
  const j = Jobs.post(st, 'spin:rich', 'spin', { type: 'household', id: B.id }, st.farmsteads[B.farmstead].house, {
    hours,
  });
  return { st, A, B, j };
};
const lent = (st) => Object.entries((st.handsToday || { by: {} }).by).map(([id, e]) => ({ id: +id, ...e }));

// ---- which work it is ----
for (const k of ['spin', 'grind', 'plow', 'reap', 'thresh', 'herd', 'wood'])
  assert(everyday(k), `${k} is everyday work`);
for (const k of ['weave', 'forge', 'timber', 'halldecor', 'decoration'])
  if (VB['sim/kinds'].KINDS[k]) assert(!everyday(k), `${k} is a trade's work`);

// ---- the hire, the work, the wage to the household ----
{
  const { st, A, B, j } = make();
  Hiring.hireAll(st, [B.id]);
  const [h, ...more] = lent(st);
  assert(h && A.members.includes(h.id), 'a hand of the poor farm is hired');
  assert.deepStrictEqual([h.work, h.household, h.hired], ['daily', B.id, true]);
  assert.strictEqual(
    [h, ...more].reduce((n, e) => n + e.given, 0),
    6,
    'for no more hours than there are to do',
  );
  assert(VB['sim/fit'].does(st, st.pawns[h.id], j), 'one whose work it is');
  assert(h.rate >= Hands.CUSTOM, 'at the customary wage or more');
  assert.strictEqual(eligible(st, j, st.pawns[h.id]), 'hired');
  assert.strictEqual(eligible(st, { ...j, kind: 'weave' }, st.pawns[h.id]), null, 'no weaving');
  // more of it than the rich farm's own hands take
  for (let i = 0; i < 6; i++)
    Jobs.post(st, `spin:more${i}`, 'spin', j.owner, st.farmsteads[B.farmstead].house, { hours: 6 });
  const paid0 = VB.count.wagesPaidHired,
    own0 = st.pawns[h.id].goods?.grain ?? 0;
  for (let i = 0; i < 24 && Hands.on(st, h.id) !== null; i++) Sim.advance(st, 0.5);
  const e = st.handsToday.by[h.id];
  assert(e.worked > 0, 'it worked');
  assert(VB.count.wagesPaidHired - paid0 >= Hands.projectWage(e.worked, e.rate), 'and was paid');
  assert.strictEqual(st.pawns[h.id].goods?.grain ?? 0, own0, 'into the store of its household, not its own');
  Hiring.hireAll(st, [A.id]);
  assert(!lent(st).some((x) => x.household === A.id), 'the poor farm hires nobody');
}
// ---- who does not hire, and who is not hired ----
{
  const { st, A, B } = make();
  Stores.take(st, B, barley, spare(st, B, 'ease') + 0.5, 'harvest');
  Hiring.hireAll(st, [B.id]);
  assert.deepStrictEqual(lent(st), [], `nobody is hired from less than ${SPARE.easeYears} years of grain`);
  Stores.put(st, B, barley, 2000, 'harvest');
  Stores.put(st, A, barley, 5 * yearlyRations(st, A), 'harvest');
  Hiring.hireAll(st, [B.id]);
  assert.deepStrictEqual(lent(st), [], 'a neighbour as well off does not hire out');
}
{
  const { st, B } = make(1);
  Hiring.hireAll(st, [B.id]);
  assert.deepStrictEqual(lent(st), [], 'nobody is called for an hour of work');
}
// a household keeps the hands its own work with a last day needs (its haymaking here), and hires out the rest
{
  const { st, A, B } = make(),
    hands = Hands.spareOf(st, A, true).length,
    own = Jobs.post(st, 'mow:own', 'mow', { type: 'household', id: A.id }, st.farmsteads[A.farmstead].house, {
      hours: 4,
    });
  assert.strictEqual(Daywork.heldBack(st, A, Sim.cal(st.t)), 1, 'a little hay keeps one hand at home');
  own.hours = 1e4;
  assert(Daywork.heldBack(st, A, Sim.cal(st.t)) >= hands, 'much of it keeps them all');
  Hiring.hireAll(st, [B.id]);
  assert.deepStrictEqual(lent(st), [], 'and none of them is hired');
}
// a task a member begins its day with is not there for a hired hand
{
  const { st, B, j } = make(),
    day = st.plans.households.get(B.id).day;
  assert.strictEqual(Daywork.openWork(st, B).get(j), 6);
  day.lists[B.holder] = [j.key];
  day.hours[B.holder] = [6];
  assert.strictEqual(Daywork.openWork(st, B).get(j), undefined);
}
// ---- a played head hires while it has said so ----
{
  const { st, B } = make(),
    me = B.holder;
  Sim.inhabit(st, me);
  setAutoOff(st, me);
  Hiring.hireAll(st, [B.id]);
  assert.deepStrictEqual(lent(st), [], 'nobody is hired unasked');
  assert.match(String(Sim.head(st, me, 'hireDaywork', {})), /say whether/);
  const other = B.members.find((id) => id !== me);
  assert.match(
    String(Sim.command(st, { actor: other, verb: 'hireDaywork', target: B.id, args: { on: true }, source: 'player' })),
    /head/,
  );
  assert.strictEqual(Sim.head(st, me, 'hireDaywork', { on: true }), true);
  assert.strictEqual(B.daywork, true);
  Hiring.hireAll(st, [B.id]);
  assert(lent(st).length > 0, 'hired once it has said so');
  assert.strictEqual(Sim.head(st, me, 'hireDaywork', { on: false }), true);
  assert(!('daywork' in JSON.parse(JSON.stringify(B))), 'and the choice leaves no trace');
}
// ---- fewer fields for a household fed otherwise ----
{
  const { st, B } = make(),
    f = st.farmsteads[B.farmstead],
    T = VB['sim/steps'].targetOf(st.plans.households.get(B.id), 'fields'),
    bias = st.plans.households.get(B.id).head?.bias.fields ?? 1,
    all = fieldsWanted(st, B, T.workable, bias, false);
  while (f.fields.length < 4) f.fields.push({ ...f.fields[0], id: 90 + f.fields.length });
  T.workable = 4;
  T.level = fieldsWanted(st, B, 4, bias, false);
  assert.strictEqual(fieldsSown(st, B), 4, 'fed by its fields alone it sows what its hands can till');
  T.level = Math.max(0, T.level - 1);
  assert.strictEqual(fieldsSown(st, B), 3, "a field's food from elsewhere leaves a field unsown");
  T.level = 0;
  assert(fieldsSown(st, B) >= 1, 'and one is always sown');
  // in two courses half its fields lie fallow in their turn: of eight it sows four, and three when a field's food comes from elsewhere
  while (f.fields.length < 8) f.fields.push({ ...f.fields[0], id: 90 + f.fields.length });
  for (const fd of f.fields) fd.rotation = 'two';
  T.level = fieldsWanted(st, B, 4, bias, false);
  assert.strictEqual(fieldsSown(st, B), 4, 'two courses, fed by its fields alone');
  T.level -= 2;
  assert.strictEqual(fieldsSown(st, B), 3, 'two courses, a sown field and its fallow fewer');
  assert(all >= 1);
}
console.log('daywork: ok');
