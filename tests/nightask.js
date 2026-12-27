// @suite fast
// What is agreed outside a day's walking is fetched in it (Kim, 25 Dec 2026: "asking for a loan is fine at any time as long as the physical
// travel is done within the plan and within working hours"): grain given in the evening or at night is set aside at once, the one who
// goes stays at home, and the trip stands in the household's plan until the next 6:00. Another goes for one who cannot; taken out of the
// plan, what was given goes back. On the probe's small state.
const assert = require('assert'),
  VB = require('../src/load.js'),
  Sim = VB.sim;
const probe = require('./lib/probe.js'),
  { checkState } = require('./lib/invariants.js'),
  { canon, kept } = require('./lib/canon.js');
const Stores = VB['sim/stores'],
  { issue } = VB['sim/commands'],
  { killPawn } = VB['sim/lifecycle'],
  { journeyOf, callOff } = VB['sim/journeyplan'];
const { DAY, YEAR, WORK } = VB['sim/rules'];
const hourOf = (st) => st.t - Math.floor(st.t / DAY) * DAY;
const to = (st, h) => Sim.advance(st, (((h - hourOf(st)) % DAY) + DAY) % DAY || DAY); // to the next h:00
const near = (a, b) => Math.abs(a - b) < 1e-6;
// The probe at hour h, `giver` with grain to spare and `rec` who is given n of it
function given(h, n = 40) {
  const st = probe.state();
  to(st, h);
  const [giver, rec] = st.households.filter((x) => st.farmsteads[x.farmstead].village === 0);
  Stores.put(st, giver, 'grain', 400, 'harvest', { barley: 400 });
  const had = Stores.grainOf(giver),
    give = () =>
      issue(st, { actor: giver.holder, verb: 'give', target: rec.id, args: { good: 'grain', n }, source: 'help' });
  return { st, giver, rec, had, give, n };
}
// ---- 1. given in the evening and in the night: set aside, in the plan, and nobody leaves before 6:00 ----
for (const h of [17, 2]) {
  const { st, giver, rec, had, give, n } = given(h);
  assert.strictEqual(give(), true, `a gift is agreed at ${h}:00`);
  assert(near(Stores.grainOf(giver), had - n), 'the grain is set aside at once');
  assert.strictEqual(st.consignments.length, 1, 'and waits to be fetched');
  const c = st.consignments[0],
    s = journeyOf(st, rec.id, 'errand');
  assert(s && s.who[0] === c.pawn && st.pawns[c.pawn].household === rec.id, "the trip is in the receiver's plan");
  assert.strictEqual(st.agents[c.pawn].away, undefined, 'the one who goes is at home');
  assert.strictEqual(give(), true, 'a second gift');
  assert(st.consignments.length === 1 && c.gift.stops.length === 2, 'is one more stop of the same trip');
  assert.deepStrictEqual(checkState(st), [], `invariants while it waits, agreed at ${h}:00`);
  // saved while it waits, the loaded run goes on as the run never saved
  const data = JSON.parse(JSON.stringify(Sim.save(st))),
    b = Sim.load(probe.world(data), data);
  while (hourOf(st) >= WORK[0] || hourOf(st) < WORK[0] - 0.15) {
    Sim.advance(st, 0.1);
    Sim.advance(b, 0.1);
    assert(!st.away.some((j) => j.gift === c.gift), `nobody sets out at ${hourOf(st).toFixed(1)}`);
  }
  for (const run of [st, b]) Sim.advance(run, 0.1);
  const j = st.away.find((x) => x.gift === c.gift);
  assert(j && j.pawn === c.pawn && st.consignments.length === 0, 'at 6:00 the one named sets out');
  assert.strictEqual(journeyOf(st, rec.id, 'errand'), null, 'and the trip leaves the plan');
  const bad = Object.keys(kept(st)).filter((k) => k !== 'w' && canon(st[k]) !== canon(b[k]));
  assert.deepStrictEqual(bad, [], 'the loaded run is the same');
  Sim.advance(st, 2 * DAY);
  const came = rec.ledger.filter((e) => e.kind === 'gift' && e.from !== undefined).reduce((k, e) => k + e.n, 0);
  assert(near(came, 2 * n), `both gifts come in (${came})`);
  assert.deepStrictEqual(checkState(st), [], 'invariants after');
}
// ---- 2. agreed in the day, it sets out at once ----
{
  const { st, give } = given(10);
  assert.strictEqual(give(), true);
  assert(st.consignments.length === 0 && st.away.some((j) => j.why === 'fetch'), 'fetched at once by day');
}
// ---- 3. the one named dies in the night: another of the household goes ----
{
  const { st, give, rec } = given(20);
  give();
  const c = st.consignments[0];
  for (const id of rec.members)
    // a test's write: nobody small is left alone by the one who goes instead
    if (id !== c.pawn) st.pawns[id].born = Math.min(st.pawns[id].born, st.t - 20 * YEAR);
  killPawn(st, c.pawn, 'illness');
  to(st, WORK[0]);
  const j = st.away.find((x) => x.gift === c.gift);
  assert(j && j.pawn !== c.pawn && st.pawns[j.pawn].household === rec.id, 'another goes for it');
}
// ---- 3b. the one named moves to another household in the night: what it then fetches for its new home is a trip of its own (a crash of a
// populous medium map, seed 7: grain bought was put on the trip for the household left) ----
{
  const { st, give, giver, rec } = given(20);
  give();
  const c = st.consignments[0],
    p = st.pawns[c.pawn];
  for (const id of rec.members) if (id !== p.id) st.pawns[id].born = Math.min(st.pawns[id].born, st.t - 20 * YEAR); // a test's write
  VB['sim/heirs'].moveTo(st, p.id, giver.id);
  const { addFetchStop } = VB['sim/journeys'];
  assert.strictEqual(
    addFetchStop(st, p.id, { ...c.gift.stops[0] }),
    false,
    'no stop is added to the trip of the home it left',
  );
  to(st, WORK[0]);
  const j = st.away.find((x) => x.gift === c.gift);
  assert(j && st.pawns[j.pawn].household === rec.id, 'one of the household goes for it');
}
// ---- 3c. the one named is off to the smithy when 6:00 comes: more grain given meanwhile joins the fetch that waits for it at home, and its
// way to the smithy goes on (a crash of heirs, seed 42: the fetch took the smith's trip over, and the plough never came home) ----
{
  const { st, give, rec } = given(20);
  give();
  const c = st.consignments[0],
    a = st.agents[c.pawn],
    trip = { household: rec.id, forge: 0, fetch: false, iron: 0, to: null, grain: 0, parts: {} };
  VB['sim/journeys'].smithTrip(st, a, trip, st.farmsteads[0].house, 4);
  const { addFetchStop } = VB['sim/journeys'],
    away = st.away.find((x) => x.pawn === c.pawn);
  assert(addFetchStop(st, c.pawn, { ...c.gift.stops[0] }), 'the stop is taken');
  assert(c.gift.stops.length === 2 && st.consignments[0] === c, 'by the fetch that waits');
  assert(away.why === 'smith' && away.smith === trip && !away.gift, 'and the way to the smithy is as it was');
}
// ---- 4. taken out of the plan: the gift goes back to its giver's store ----
{
  const { st, give, giver, rec, n } = given(20);
  give();
  const g0 = Stores.grainOf(giver);
  assert(callOff(st, rec.id, 'errand'), 'the trip is taken out of the plan');
  let back = false;
  while (hourOf(st) !== WORK[0] && !back) {
    Sim.advance(st, 0.1);
    back = st.consignments.length === 0;
  }
  assert(back && giver.ledger.some((e) => e.kind === 'gift' && near(e.n, n)), `the grain goes back (${g0})`);
  assert.deepStrictEqual(checkState(st), [], 'invariants after');
}
console.log('nightask ok: agreed at any hour, set aside at once, fetched from 6:00 by the plan');
