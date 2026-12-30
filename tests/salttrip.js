// @suite integration
// Salt fetched from a far spring (sim/salttrip; Kim, 30 Dec 2026) is a journey of the household's plan. On founders seed 11, whose spring is
// a day's walk off: a head who plans by hand sees nobody leave for it unasked; one it sends sets out the next morning, boils at the spring,
// which nobody else of the household may, and brings the salt home; one called off, or sent in winter, does not go. The other heads
// send theirs by their plans, and nobody comes home empty.
const assert = require('assert'),
  VB = require('../src/load.js');
const Sim = VB.sim,
  Steps = VB['sim/steps'],
  { saltView } = VB['sim/salttrip'],
  { SALT, tripOf } = VB['sim/saltpan'],
  { journeyOf } = VB['sim/journeyplan'],
  { command } = VB['sim/controller'],
  { suits } = VB['sim/eligibility'],
  { DAY, cal } = VB['sim/rules'];
const { generated } = require('./lib/worlds.js'),
  { checkState } = require('./lib/invariants.js');
const st = Sim.seed(generated(11, { cols: 120, rows: 85 }), 11, 'founders');
st.naturalDeaths = false;
Sim.advance(st, 13 * DAY);
const hh = st.households.find((h) => !h.dissolved && h.farmstead !== null),
  id = hh.holder,
  salt = () => VB['sim/stores'].heldOf(hh, 'salt'),
  send = (target) => command(st, { actor: id, verb: 'toSalt', target, source: 'player' });
Sim.setAuto(st, id, false);
while (cal(st.t).season !== 1) Sim.advance(st, 1);
// three days of summer: the others' people set out by their plans, as they do; nobody of this household
const out = new Map(),
  planned = new Map(); // household: when its plan last held a trip
const watch = (hours) => {
  for (let i = 0; i < Math.round(hours * 10); i++) {
    for (const x of st.liveHouseholds) if (journeyOf(st, x, 'salttrip')) planned.set(x, st.t);
    Sim.advance(st, 0.1);
    for (const s of st.away)
      if (s.why === 'salt' && !out.has(s.id)) {
        // one out at work at the hour goes home first to pack
        assert(st.t - planned.get(st.pawns[s.pawn].household) < 6, 'by its household’s plan');
        out.set(s.id, { hh: st.households[st.pawns[s.pawn].household], had: 0 });
      }
    for (const [k, o] of out) {
      const s = st.away.find((x) => x.id === k);
      if (s) o.had = (s.carry && s.carry.salt) || 0;
      else assert(o.had >= SALT.yield, 'home with salt');
    }
  }
};
watch(3 * DAY);
assert(out.size > 0, 'other farms send for salt');
assert(![...out.values()].some((o) => o.hh === hh), 'nobody leaves unasked');
// the head sees who may go, for what, and sends one
const V = saltView(st, hh.id);
assert(V && V.why === null && V.goers.length > 1 && V.salt === SALT.yield && V.walk > 0, JSON.stringify(V));
const [who, other] = V.goers;
assert.strictEqual(send(who), true);
assert(saltView(st, hh.id).planned, 'in the plan');
assert.strictEqual(typeof send(other), 'string', 'one trip at a time');
assert.deepStrictEqual(journeyOf(st, hh.id, 'salttrip').who, [who]);
// taken out of the plan, nobody goes; planned again, the one named does
const i = Steps.taskPlan(st, id).tasks.findIndex((t) => t.kind === 'salttrip');
assert.strictEqual(Sim.plan(st, id, 'remove', { i }), true);
watch(DAY);
assert(!tripOf(st, hh), 'called off');
// planned again, and moved in the plan to another day, hour and hand: so it goes
assert.strictEqual(send(other), true);
const k = Steps.taskPlan(st, id).tasks.findIndex((t) => t.kind === 'salttrip'),
  start = (Math.floor(st.t / DAY) + 2) * DAY + 8;
assert.strictEqual(Sim.plan(st, id, 'start', { i: k, start }), true);
assert.strictEqual(Sim.plan(st, id, 'hand', { i: k, hand: [who] }), true);
watch(start - st.t);
assert(!tripOf(st, hh), 'not before its hour');
watch(6);
assert.strictEqual(tripOf(st, hh)?.pawn, who, 'out from its hour, the one named');
assert(!journeyOf(st, hh.id, 'salttrip'), 'and out of the plan');
watch(DAY);
const boil = st.jobs.get(`boilaway:h${hh.id}`);
assert(boil && !boil.suggested, 'the boiling is part of the trip, no suggestion');
assert(suits(st, boil, st.pawns[who]) && !suits(st, boil, st.pawns[other]), 'its boiler’s alone');
watch(6 * DAY);
assert(!tripOf(st, hh) && salt() >= SALT.yield - 1, `home with salt: ${salt()}`);
assert.deepStrictEqual(checkState(st).slice(0, 3), []);
while (cal(st.t).season !== 3) Sim.advance(st, 6);
assert.match(String(send(who)), /winter/);
console.log(`salttrip ok: ${out.size} trips planned, none home empty`);
