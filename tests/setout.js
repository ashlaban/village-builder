// @suite integration
// Setting out (Kim, 30 Dec 2026; sim/plandays setOutStep): the households set out to work over the first SETOUT.steps steps of the working
// day, each at its own turn and none before it, a household with a member its player moves at 6:00.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { scenario } = require('./lib/probe.js');
const { SETOUT, setOutStep } = VB['sim/plandays'],
  { TICKS, DAY, WORK } = VB['sim/rules'];
const st = scenario('populous', 7),
  D = 3;
while (st.tick < (D * DAY + WORK[0]) * TICKS - 1) Sim.advance(st, 1 / TICKS);
const live = st.liveHouseholds,
  late = live.find((id) => setOutStep(st, id) > 0);
assert(late !== undefined, 'a household sets out after 6:00');
const Control = VB['sim/controller'],
  moved = st.households[late].members.find((id) => st.pawns[id].alive);
Control.attach(st, moved).auto = false;
assert.strictEqual(setOutStep(st, late), 0, 'a household with a member its player moves sets out at 6:00');
Control.detach(st, moved);
assert(setOutStep(st, late) > 0, 'and at its turn again once the player lets go');
// at work or on the way there from home: who began since the step before 6:00
const idle = live.flatMap((id) => st.households[id].members).filter((id) => st.pawns[id].alive && !st.agents[id].job);
const began = new Map(); // pawn -> the step of its first task
for (let k = 0; k < SETOUT.steps; k++) {
  Sim.advance(st, 1 / TICKS);
  for (const id of idle) {
    const j = st.agents[id].job;
    // a cold house's firewood is called for by the hour's review, at 6:00 whoever's turn it is
    if (j && j.kind !== 'firewood' && !began.has(id)) began.set(id, k);
  }
}
const used = new Set(began.values());
for (const [id, k] of began)
  assert(k >= setOutStep(st, st.pawns[id].household), `pawn ${id} set out at step ${k}, before its household's turn`);
assert(began.size > 0 && used.size > 1, `they set out on more than one step (${[...used]})`);
// the turns go round: over SETOUT.steps days each household has each turn once
const turns = [...Array(SETOUT.steps).keys()];
for (const id of live) {
  const had = turns.map((d) => setOutStep({ ...st, tick: st.tick + d * DAY * TICKS }, id));
  assert.deepStrictEqual(had.sort(), turns, `household ${id} has every turn in ${SETOUT.steps} days`);
}
console.log(`setout ok: ${began.size} pawns of ${live.length} households set out over ${used.size} steps`);
