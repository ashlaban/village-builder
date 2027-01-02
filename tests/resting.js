// @suite integration
// Days of rest on a settled island (sim/resting, sim/worn; Kim, 2 Jan 2027): heads that plan for themselves rest their worn people, and nobody
// does an hour's work on a day of rest, a village's day owed among it (the day owed is another's, or the rest is called off); and a rest
// begun at once with a load in hand has the load brought in first, never laid on the road (design.md section 7, A load in hand).
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { DAY } = VB['sim/rules'],
  { restsToday } = VB['sim/worn'],
  Hand = VB['sim/hand'];
const { island } = require('./lib/probe.js');
const st = Sim.seed(island(1), 1, 'founders');
let rests = 0,
  loads = 0;
for (let d = 0; d < 110; d++) {
  Sim.advance(st, DAY - 1);
  for (const id of st.living)
    if (restsToday(st, id)) {
      rests++;
      assert.strictEqual(st.pawns[id].worn.today, 0, `pawn ${id} worked on its day of rest, day ${d}`);
    }
  Sim.advance(st, 1);
}
assert(rests > 20, `days of rest given: ${rests}`);
// a load in hand
for (let i = 0; i < 4 * DAY * 10 && loads < 3; i++) {
  Sim.advance(st, 0.1);
  const id = st.living.find((x) => {
      const a = st.agents[x],
        p = st.pawns[x];
      return (
        a && a.job && a.path && a.away === undefined && a.occasion === null && Hand.held(a) > 0 && p.household !== null
      );
    }),
    day = Math.floor(st.t / DAY);
  if (id === undefined || restsToday(st, id)) continue;
  const lying = JSON.stringify(st.lying ?? []),
    a = st.agents[id];
  if (Sim.command(st, { actor: id, verb: 'rest', target: id, args: { day }, source: 'player' }) !== true) continue;
  loads++;
  assert(Hand.held(a) > 0 && a.job, 'the load is still in hand');
  assert.strictEqual(JSON.stringify(st.lying ?? []), lying, 'and nothing laid on the road');
  for (let k = 0; k < 120 && Hand.held(a) > 0; k++) Sim.advance(st, 0.1);
  assert.strictEqual(Hand.held(a), 0, 'it is brought in');
  for (let k = 0; k < 20 && a.job; k++) Sim.advance(st, 0.1); // what is done with it where it is set down, as dung is spread
  assert.strictEqual(a.job, null, 'and then the rest begins');
}
assert(loads > 0, 'a load was met');
console.log(`resting: ${rests} days of rest without an hour's work, ${loads} begun with a load in hand`);
