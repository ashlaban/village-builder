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
  Builders = VB['sim/builders'],
  Hiring = VB['sim/hiring'],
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
  Hiring.hireAll(st, [B.id]);
  const hired = Object.entries(st.handsToday.by).filter(([, e]) => e.hired && e.work === 'field');
  assert.ok(hired.length >= 1 && hired.length <= Hands.HANDS.hires, `hired ${hired.length}`);
  const [id, e] = [+hired[0][0], hired[0][1]];
  assert.ok(
    st.demand.includes(id) && e.household === B.id && e.given >= Hands.HANDS.least && e.given <= 6,
    JSON.stringify(e),
  );
  assert.strictEqual(eligible(st, j, st.pawns[id]), 'hired', 'the hand takes the field work as hired');
  assert.strictEqual(eligible(st, { ...j, kind: 'grind' }, st.pawns[id]), null, 'and no grinding');
  const { tieOf } = VB['sim/ties'],
    tie0 = tieOf(st, id, B.holder),
    op0 = VB['sim/relations'].opinionOf(st, id, B.holder),
    ev0 = st.record.length;
  const t0 = st.t;
  while (Hands.on(st, id) !== null && st.t < t0 + 12) {
    Sim.advance(st, 0.1);
    dropAll(`household:${A.id}`);
  }
  const worked = e.worked,
    want = Hands.projectWage(worked, e.rate);
  assert(e.rate >= Hands.CUSTOM, 'the customary wage at least');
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
  Hiring.hireAll(st, [B.id]);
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
  // a second hand is hired only for what the first leaves to do
  {
    const { st, A, B } = make();
    const day = st.plans.households.get(A.id).day,
      tile = st.farmsteads[B.farmstead].house;
    st.plans.projects.household.delete(B.id);
    VB['sim/events'].emit(st, 'projectBegun', {
      type: 'household',
      id: B.id,
      project: { what: 'barn', steps: [{ kind: 'booth', place: tile, hours: 40 }] },
    });
    for (const id of A.members) day.free[id] = 8;
    Stores.put(st, B, Stores.grainGood('barley'), 3000, 'harvest');
    const j = Jobs.post(st, 'booth:few', 'booth', { type: 'household', id: B.id }, tile, { hours: 4 });
    assert(Builders.handsFor(st, B, undefined, 4).length >= 2, 'setup: two hands to be had');
    st.handsToday = undefined;
    Hiring.hireAll(st, [B.id]);
    const by = Object.values(st.handsToday?.by || {}).filter((e) => e.work === 'project');
    assert.strictEqual(
      by.reduce((n, e) => n + e.given, 0),
      j.hours,
      'no more hours hired than there are to do',
    );
  }
  // a project of its own under way (as sim/projectplans makes one on projectBegun): one step of building work at the farm
  st.plans.projects.household.delete(B.id); // its meadow, begun first
  emit(st, 'projectBegun', {
    type: 'household',
    id: B.id,
    project: { what: 'barn', steps: [{ kind: 'booth', place: tile, hours: 40 }] },
  });
  const plan = Projects.ownOf(st, B.id),
    step = plan.steps[plan.open];
  st.handsToday = undefined;
  Stores.put(st, B, Stores.grainGood('barley'), 3000, 'harvest');
  Hiring.hireAll(st, [B.id]);
  assert.ok(
    !st.handsToday || !Object.values(st.handsToday.by).some((e) => e.work === 'project'),
    'nothing to do yet, no hire',
  );
  const pj = Jobs.post(st, `${step.kind}:test`, step.kind, { type: 'household', id: B.id }, step.place, {});
  // a season of grain beyond the floor is what a head keeps before it hires (Kim, 22 Dec 2026)
  const hires = () => !!st.handsToday && Object.values(st.handsToday.by).some((e) => e.work === 'project'),
    keeps = floorOf(st, B) + VB['sim/fieldplans'].yearlyRations(st, B) / 4;
  Stores.take(st, B, 'grain', Stores.grainOf(B) - keeps, 'spoilage');
  Hiring.hireAll(st, [B.id]);
  assert.ok(!hires(), 'no hire from the season it keeps');
  Stores.put(st, B, Stores.grainGood('barley'), 40, 'harvest');
  Hiring.hireAll(st, [B.id]);
  assert.ok(hires(), 'a few days of wages beyond it, and it hires');
  const hired = Object.entries(st.handsToday.by).filter(([, e]) => e.work === 'project');
  assert.ok(hired.length >= 1 && hired.length <= Hands.HIRE.most, `hired for the project ${hired.length}`);
  const id = +hired[0][0];
  assert.ok(Hands.workOf(st, id) === 'project' && st.pawns[id].household === A.id);
  assert.strictEqual(eligible(st, pj, st.pawns[id]), 'hired', 'the hand works the project step');
  const fB = st.farmsteads[B.farmstead],
    fd = fB.fields[0],
    trip = { owner: { type: 'household', id: B.id }, kind: 'timber', site: tile, key: `timber:b${fB.id}.${plan.id}` };
  assert.strictEqual(eligible(st, trip, st.pawns[id]), 'hired', 'and fetches the timber the project waits for');
  assert.strictEqual(eligible(st, { ...trip, key: 'timber:o1' }, st.pawns[id]), null, "not another building's");
  assert.strictEqual(
    eligible(st, { owner: { type: 'household', id: B.id }, kind: 'plow', site: fd.tile }, st.pawns[id]),
    null,
    'and not the field work',
  );
  // the wage at the day's end, between the customary 3 rations a day and an hour of land work
  const before = Stores.grainOf(B),
    e = st.handsToday.by[id];
  e.worked = 8;
  Hands.release(st, id);
  const paid = before - Stores.grainOf(B);
  assert.ok(paid > 3 && paid < 8, `a day's project wage ${paid}`);
}
// ---- the best builder in reach is hired, for what it gets done an hour (VB-2225) ----
{
  const { st, A, B } = make();
  const { landRate } = VB['sim/crops'],
    Skills = VB['sim/skills'],
    tile = st.farmsteads[B.farmstead].house;
  st.plans.projects.household.delete(B.id); // its meadow, begun first
  VB['sim/events'].emit(st, 'projectBegun', {
    type: 'household',
    id: B.id,
    project: { what: 'house', steps: [{ kind: 'timberframe', place: tile, hours: 40 }] },
  });
  Jobs.post(st, 'timberframe:test', 'timberframe', { type: 'household', id: B.id }, tile, { hours: 40 });
  Stores.put(st, B, Stores.grainGood('barley'), 3000, 'harvest');
  for (const p of st.pawns) delete p.skills;
  st.handsToday = undefined;
  const barley = Stores.grainGood('barley'),
    [x, y] = st.demand;
  // a household neither landless nor poor, with a day's free hours for two: x the whole day, y a shorter one
  const rich = (id) => {
    st.demand = [];
    Stores.put(st, A, barley, 2 * VB['sim/fieldplans'].yearlyRations(st, A), 'harvest');
    st.pawns[id].age = 45; // past a saver's age: it works for a wage only where that beats its other work
  };
  rich(x);
  rich(y);
  const day = st.plans.households.get(A.id).day,
    whole = VB['sim/roles'].MATCH.day.horizon * 12;
  day.made = st.t;
  day.free = { [x]: whole, [y]: whole / 2 };
  assert.deepStrictEqual(
    Hands.spareOf(st, A).map((h) => h[0]),
    [x, y],
    'both are free, x the longer',
  );
  assert.deepStrictEqual(
    Builders.handsFor(st, B, 'building'),
    [],
    'no better than its own hands: not asked away from home',
  );
  st.pawns[y].skills = { building: { level: 0.8, at: st.t } };
  const sought = Builders.handsFor(st, B, 'building');
  assert.deepStrictEqual(
    sought.map((h) => h.id),
    [y],
    'the skilled builder is asked, though its household wants for nothing',
  );
  assert(sought[0].rate > Hands.CUSTOM, 'for a wage that beats its other work');
  assert.deepStrictEqual(Builders.handsFor(st, B, undefined), [], 'its skill is nothing to work of no craft');
  st.demand = [x];
  assert.deepStrictEqual(
    Builders.handsFor(st, B, 'building').map((h) => h.id),
    [y, x],
    'the better builder before the one with more free hours',
  );
  st.pawns[B.holder].skills = { building: { level: 1, at: st.t } };
  assert(
    Builders.handsFor(st, B, 'building').every((h) => h.id !== y),
    'nor by one who builds better itself',
  );
  delete st.pawns[B.holder].skills;
  // a day full of work at home is left for it by the better builder alone (Kim, 22 Dec 2026)
  day.free = { [x]: 0, [y]: 0 };
  const torn = Builders.handsFor(st, B, 'building');
  assert.deepStrictEqual(
    torn.map((h) => h.id),
    [y],
    'a builder worth more elsewhere leaves its work at home',
  );
  const fit = st.plans.households.get(A.id).fit;
  st.plans.households.get(A.id).fit = { ...fit, short: 0 };
  const slack = Builders.handsFor(st, B, 'building')[0].rate;
  st.plans.households.get(A.id).fit = { ...fit, short: 10 };
  assert(Builders.handsFor(st, B, 'building')[0].rate > slack, 'for more where its household is short of hands');
  st.plans.households.get(A.id).fit = fit;
  day.free = { [x]: whole, [y]: whole / 2 };
  assert(
    Builders.handsFor(st, B, 'building', 3).every((h) => h.hours === 3),
    'for no more hours than there is work',
  );
  Hiring.hireAll(st, [B.id]);
  assert(Hands.workOf(st, y) === 'project', 'it is hired');
  const before = Stores.grainOf(B),
    e = st.handsToday.by[y];
  e.worked = 4;
  Hands.release(st, y);
  assert.strictEqual(before - Stores.grainOf(B), Math.ceil(4 * sought[0].rate), 'and paid the wage agreed');
  assert(sought[0].rate < landRate() * (Skills.craftRate(0.8) / Skills.craftRate(0)), 'below what its work is worth');
}
// ---- a member called home for the day is not hired out, whatever is asked for (the verb call) ----
{
  const { st, A } = make();
  const id = Hands.spareOf(st, A, true)
    .map((x) => x[0])
    .find((x) => x !== A.holder);
  assert.ok(id !== undefined, 'the scene: a member with hours to lend');
  const r = VB['sim/commands'].issue(st, {
    actor: A.holder,
    verb: 'call',
    target: A.id,
    args: { member: id },
    source: 'player',
  });
  assert.strictEqual(r, true, `called home: ${r}`);
  assert.ok(!Hands.spareOf(st, A, true).some((x) => x[0] === id), 'its hours are its own');
}
console.log(
  'hired ok: hands hired after the asks, the wage paid at the day end, a project hand works the project for grain',
);
