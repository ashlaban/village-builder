// @suite integration
// Hired hands (VB-319): a head still short of hands after its asks hires a landless adult of its village (st.demand) whose own day has the
// hours, for a wage of 3 rations a day of 8 work hours (whole rations, rounded up) paid at the day's end from its grain as an obligation of
// the kind `wage` through sim/stores; the hand takes the field work of the hirer on the basis `hired`. A household below its floor does
// not hire; one that cannot pay owes the wage, overdue like a loan.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { tinyWorld, tinyState } = require('./lib/tiny.js');
const { eligible } = VB['sim/eligibility'],
  Jobs = VB['sim/jobs'],
  Hands = VB['sim/hands'],
  Obligations = VB['sim/obligations'];
const { age } = VB['sim/records'],
  { MATCH } = VB['sim/roles'],
  Stores = VB['sim/stores'],
  { floorOf } = VB['sim/hunger'];
const make = () => {
  const st = tinyState(
    tinyWorld(Array(20).fill('.'.repeat(36))),
    [
      { at: [8, 10], farms: 2, sizes: [7, 4] },
      { at: [28, 10], farms: 1, sizes: [4] },
    ],
    { seed: 1 },
  );
  Sim.advance(st, 3);
  const [A, B] = [st.households[0], st.households[1]],
    fB = st.farmsteads[B.farmstead];
  const { freeHands, dropJob } = VB['sim/agents'];
  const dropAll = (key) => {
    for (const j of [...(st.jobsBy.get(key) || [])]) {
      if (j.claims.length) freeHands(st, j, -1);
      dropJob(st, j);
    }
  };
  dropAll(`household:${A.id}`);
  dropAll(`village:${fB.village}`);
  dropAll(`household:${B.id}`);
  const fd = fB.fields[0];
  fd.stage = 'stubble';
  const j = Jobs.post(st, `plow:f${fB.id}.${fd.id}`, 'plow', { type: 'household', id: B.id }, fd.tile, {
    field: fd,
    farm: fB,
  });
  VB['sim/day'].allot(st, A, Sim.cal(st.t));
  Hands.HANDS.asks = 0; // no ask goes first: the hire is what is left
  // no household short of a year's grain, whose adults would hire out besides the landless (Kim, 8 Dec)
  for (const h of st.households)
    if (h !== B) Stores.put(st, h, Stores.grainGood('barley'), VB['sim/fieldplans'].yearlyRations(st, h), 'harvest');
  const adults = A.members.filter(
    (id) => st.pawns[id].alive && age(st, st.pawns[id]) >= VB['sim/ages'].AGES.youth && id !== A.holder,
  );
  st.demand = adults;
  return { st, A, B, j, dropAll };
};
// ---- the hire, the work, the wage ----
{
  const { st, A, B, j, dropAll } = make();
  const grain = (h) => Stores.grainOf(h);
  Stores.put(st, B, Stores.grainGood('barley'), 300, 'harvest');
  Hands.askFor(st, B, 6, Sim.cal(st.t));
  const hired = Object.entries(st.handsToday.by).filter(([, e]) => e[4]);
  assert.ok(hired.length >= 1 && hired.length <= Hands.HANDS.hires, `hired ${hired.length}`);
  const [id, e] = [+hired[0][0], hired[0][1]];
  assert.ok(st.demand.includes(id) && e[0] === B.id && e[1] >= Hands.HANDS.least && e[1] <= 6, JSON.stringify(e));
  assert.strictEqual(eligible(st, j, st.pawns[id]), 'hired', 'the hand takes the field work as hired');
  assert.strictEqual(eligible(st, { ...j, kind: 'cook' }, st.pawns[id]), null, 'and no cooking');
  const { tieOf } = VB['sim/ties'],
    tie0 = tieOf(st, id, B.holder),
    op0 = VB['sim/relations'].opinionOf(st, id, B.holder),
    ev0 = st.record.length;
  const t0 = st.t;
  while (Hands.on(st, id) !== null && st.t < t0 + 12) {
    Sim.advance(st, 0.1);
    dropAll(`household:${A.id}`);
    A.waterDay = B.waterDay = Sim.cal(st.t).day;
  }
  const worked = e[2],
    want = Math.ceil((worked * 3) / 8 - 1e-9);
  assert.ok(worked > 0, 'the hand worked');
  assert.strictEqual(VB.count.wagesPaidHired, want, 'the wage is paid whole');
  assert.strictEqual(tieOf(st, id, B.holder), tie0, 'a hired hand books no tie: the wage is the payment');
  assert.strictEqual(VB['sim/relations'].opinionOf(st, id, B.holder), op0, 'nor goodwill');
  assert.ok(!st.record.slice(ev0).some((x) => x.kind === 'helped' && x.pawn === id), 'nor a Helped life event');
  assert.ok(Obligations.due(st, { type: 'pawn', id }, 'creditor', 'wage').length === 0, 'paid, nothing owed');
}
// ---- below the floor: no hire ----
{
  const { st, B } = make();
  Stores.take(st, B, Stores.grainGood('barley'), Stores.grainOf(B), 'harvest');
  assert.ok(Stores.grainOf(B) < floorOf(st, B));
  const n = VB.count.handsHired;
  Hands.askFor(st, B, 6, Sim.cal(st.t));
  assert.strictEqual(VB.count.handsHired, n, 'a household below its floor does not hire');
}
// ---- a hirer short of grain pays what it has; the rest stays owed ----
{
  const { st, B } = make();
  const p = st.demand[0];
  Stores.take(st, B, Stores.grainGood('barley'), Stores.grainOf(B) - 1, 'harvest');
  const before = VB.count.wagesPaidHired;
  const oid = Obligations.create(st, {
    kind: 'wage',
    debtor: { type: 'household', id: B.id },
    creditor: { type: 'pawn', id: p },
    owes: { rations: 3 },
    due: st.t,
    every: null,
  });
  Obligations.fulfil(st, oid, 1, { kind: 'wage', pawn: p }, { from: B, to: st.pawns[p], good: 'grain' });
  assert.strictEqual(Obligations.owed(st, { type: 'pawn', id: p }, 'creditor', 'wage'), 2, 'two rations stay owed');
  Obligations.step(st);
  assert.strictEqual(st.obligations[oid].status, 'overdue', 'overdue like a loan');
  void before;
}
// ---- hands hired for a project, paid in grain (Kim, 13 Dec 2026: grain buys hours) ----
{
  const { st, A, B } = make();
  Hands.HANDS.asks = 3;
  const Projects = VB['sim/projects'],
    { emit } = VB['sim/events'],
    tile = st.farmsteads[B.farmstead].house;
  // a project of its own under way (as sim/projectplans makes one on projectBegun): one step of building work at the farm
  emit(st, 'projectBegun', {
    type: 'household',
    id: B.id,
    project: { what: 'barn', steps: [{ kind: 'booth', place: tile, hours: 40 }] },
  });
  const plan = Projects.ownOf(st, B.id),
    step = plan.steps[plan.open];
  st.handsToday = undefined;
  Hands.hireForProject(st, B); // grain at a year's need: nothing to spare beyond the means
  assert.ok(!st.handsToday || !Object.values(st.handsToday.by).some((e) => e[5]), 'no surplus, no hire');
  Stores.put(st, B, Stores.grainGood('barley'), 3000, 'harvest');
  Hands.hireForProject(st, B);
  const hired = Object.entries(st.handsToday.by).filter(([, e]) => e[5]);
  assert.ok(hired.length >= 1 && hired.length <= Hands.HIRE.most, `hired for the project ${hired.length}`);
  const id = +hired[0][0];
  assert.ok(Hands.forProject(st, id) && st.pawns[id].household === A.id);
  const pj = Jobs.post(st, `${step.kind}:test`, step.kind, { type: 'household', id: B.id }, step.place, {});
  assert.strictEqual(eligible(st, pj, st.pawns[id]), 'hired', 'the hand works the project step');
  const fB = st.farmsteads[B.farmstead],
    fd = fB.fields[0];
  assert.strictEqual(
    eligible(st, { owner: { type: 'household', id: B.id }, kind: 'plow', site: fd.tile }, st.pawns[id]),
    null,
    'and not the field work',
  );
  // the wage at the day's end, between the customary 3 rations a day and an hour of land work
  const before = Stores.grainOf(B),
    e = st.handsToday.by[id];
  e[2] = 8;
  Hands.release(st, id);
  const paid = before - Stores.grainOf(B);
  assert.ok(paid > 3 && paid < 8, `a day's project wage ${paid}`);
}
console.log(
  'hired ok: hands hired after the asks, the wage paid at the day end, a project hand works the project for grain',
);
