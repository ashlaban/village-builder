// @suite fast
// The playtest of 30 Nov: a field planted in winter (the run starts at winter II) was cleared before the spring, and its plant task
// left the plan as if the barley sowing were over, the field lying unsown. The year a sowing window is "this year's" in is the year the
// page shows (from winter II, sim/rules SHOWN_DOY): in the winter before it, the spring's sowing is still to come. On the tiny land of
// tests/camp.js, the played solo settler: the task stays through the winter and the field is sown in the spring.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld } = require('./lib/tiny.js');
const { bfs } = VB['sim/hex'];
const { farmable } = VB['sim/crops'];
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = Sim.seed(tinyWorld(rows), 7, 'solo', null, { hand: true });
st.naturalDeaths = false;
Sim.inhabit(st, st.households[0].holder);
Sim.setAuto(st, st.player.pawn, false);
const P = st.player.pawn,
  f = st.farmsteads[0],
  tasks = () => VB['sim/steps'].taskPlan(st, P).tasks;
assert.strictEqual(Sim.cal(st.t).season, 3, 'the run starts in winter');
assert.strictEqual(Sim.plan(st, P, 'add', { farmstead: f.house }), true);
let tile = -1;
for (const [j, d] of bfs(st.w, f.house, 3, () => true).dist)
  if (d >= 1 && farmable(st.w, j) && Sim.plan(st, P, 'add', { plant: j }) === true) {
    tile = j;
    break;
  }
assert(tile >= 0, 'a field planned');
// The ground is frozen, and no field is cleared in it (Kim, 30 Dec 2026: "winter and autumn should also be possible, but not frozen ground");
// from the winter's middle on the frost is taken away here, as in a winter that has none
const Climate = VB['sim/climate'];
assert(Climate.frozenAt(st, tile), 'the run starts in frozen ground');
Sim.advance(st, 2 * 24);
assert(!f.fields.length, 'not cleared in frozen ground');
st.climate.day = -1;
st.climate.year--;
let cleared = false;
while (Sim.cal(st.t).season === 3) {
  Sim.advance(st, 6);
  const fd = f.fields.find((x) => x.tile === tile);
  if (fd && Sim.cal(st.t).season === 3) {
    cleared = true;
    assert(
      tasks().some((t) => t.kind === 'plant' && t.site === tile),
      'the field cleared in winter keeps its plant task',
    );
  }
}
assert(cleared, 'the field was cleared before the spring');
assert.match(String(Sim.plan(st, P, 'add', { plant: tile })), /already planned/, 'not refused as over');
for (let d = 0; d < 12 && !['sown', 'growing'].includes(f.fields.find((x) => x.tile === tile).stage); d++)
  Sim.advance(st, 24);
assert(['sown', 'growing'].includes(f.fields.find((x) => x.tile === tile).stage), 'sown in the spring');
console.log('plantwinter ok: a field cleared in winter keeps its plant task and is sown in the spring');
