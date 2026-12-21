// @suite integration
// More urgent work interrupts a job (VB-107; VB-466: when the head allots the day anew): a son hoeing leaves the field for the woods when the woodpile nearly runs out
// (the wood trip's worth, sim/value), and the field keeps its progress; the farmer keeps hoeing, or goes to the task heading his list;
// a job the pawn would finish within the hour is not left.
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim;
const { generated } = require('./lib/worlds.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('INTERRUPTS FAIL:', m);
  }
};
const island = generated(7);
const world = island;
// Heirs seed 7, Södergården (farmer, wife, a son of 29) on spring day 0. The scene starts at the first half hour at which the farmer and
// the son are both hoeing, so it does not depend on when they take their first jobs (that moves with every change to the random draws).
const hoeing = (a) => !!a.job && a.job.kind === 'plow' && a.leg && a.leg.kind === 'work';
function morning() {
  const st = Sim.seed(world, 7, 'heirs', null, { spring: true }),
    hh = st.households[0];
  for (const id of hh.members.slice(3)) {
    const p = st.pawns[id];
    p.died = st.t;
    p.alive = false;
  }
  hh.members = hh.members.slice(0, 3);
  // no manure to cart (VB-137), which outranks hoeing: whether the heap holds a load moves with the random draws
  for (const fd of st.farmsteads[hh.farmstead].fields) fd.nutrients = Sim.SOIL.cap;
  // no ox team (VB-476: the head reckons with the team's rate, and a farmer at the plough with it would cover the hoeing alone)
  for (const id of hh.herds) for (const h of st.herds[id].head || []) if (h.kind === 'ox') h.kind = 'steer';
  // a full woodpile: the seed's 16 sends the son to the woods first, now that its grain (ECON.startGrain 270) makes the field weigh less
  VB['sim/stores'].put(st, hh, 'wood', 100, 'cutting');
  const [farmer, , son] = hh.members.map((id) => st.agents[id]);
  Sim.advance(st, Math.floor(st.t) + 0.5 - st.t);
  while (!(hoeing(farmer) && hoeing(son)) && st.t < 15) Sim.advance(st, 1);
  return { st, hh, farmer, son };
}
{
  const { st, hh, farmer, son } = morning();
  check(
    son.job && son.job.kind === 'plow' && son.leg && son.leg.kind === 'work',
    `the son is not hoeing by 15:00 (${son.job && son.job.kind}, ${son.leg && son.leg.kind})`,
  );
  check(
    farmer.job && farmer.job.kind === 'plow' && farmer.leg && farmer.leg.kind === 'work',
    'the farmer is not hoeing by 15:00',
  );
  const field = son.job,
    done = field.done;
  // the woodpile out and the grain plenty: the trip's worth (sim/value) well above the hoeing's (food counts above warmth)
  VB['sim/stores'].put(st, hh, 'grain', 2000, { kind: 'harvest' }, { barley: 2000 });
  hh.goods.wood = 0;
  VB['sim/jobs'].refreshJobs(st, Sim.cal(st.t), true); // the household's tasks reviewed now, the wood's second trip posted (its own review comes when its due-queue says)
  Sim.advance(st, 0.6); // past the full hour, when working pawns look up, and a step after it (whole steps, VB-244)
  check(
    son.job && son.job.kind === 'wood',
    `the son did not leave the field for the woods (${son.job && son.job.kind})`,
  );
  check(
    st.jobs.get(field.key) === field && field.done >= done && !field.claims.includes(son.id),
    'the field job lost its place or progress',
  );
  // the farmer keeps hoeing, or goes to the task heading his list (the head's plan; since the plan counts a task's loads and the
  // household's cart, 14 Dec, the head may give the second wood trip to the farmer): never to work the plan did not give him
  const flist = st.plans.households.get(hh.id).day.lists[farmer.id] || [];
  check(
    farmer.job && (farmer.job.kind === 'plow' || farmer.job.key === flist[0]),
    `the farmer left hoeing for work his list does not head (${farmer.job && farmer.job.key}; list ${flist.join(',')})`,
  );
}
{
  const { st, hh, son } = morning(),
    field = son.job,
    hours = field.hours ?? Sim.KINDS.plow.hours;
  // under an hour of work left at the son's rate (1) when the head allots the day anew (VB-466: the test is made then, not at the hour)
  field.done = hours - 0.8;
  hh.goods.wood = 2; // nearly out: the trip's worth (sim/value) well above the hoeing's
  VB['sim/day'].allot(st, hh, Sim.cal(st.t));
  check(
    son.job === field && field.done < hours,
    `the son left a field he would finish within the hour (${son.job && son.job.kind}, ${field.done} of ${hours})`,
  );
}
console.log('interrupts ok');
if (failed) process.exit(1);
