// @suite fast
// Sicknesses that spread (sim/disease; Kim, 2 Jan 2027): off, nothing is drawn or looked at; on, one sick person gives it to the house, to a
// neighbour and to the guests of a gathering, goes to bed, is over it and immune; the work is for the sick alone; a save keeps it all.
// On a constructed state (tests/lib/tiny.js).
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Disease = VB['sim/disease'],
  { emit } = VB['sim/events'],
  { DAY, YEAR, ILLNESS } = VB['sim/rules'],
  Rules = VB['sim/registry'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const made = () => {
  const st = tinyState(tinyWorld(rows), [{ at: [7, 7], farms: 3 }], { seed: 4 });
  for (const h of st.households) h.grain.barley += 2000;
  return st;
};
const turn = (st, on) => Sim.command(st, { verb: 'sicknesses', args: { on }, source: 'debug' });
// One of the sick by hand: caught a day ago, so that it goes to bed at the next day's pass.
const sicken = (st, id, kind, dies = false) => {
  const end = st.t + DISEASE[kind].bed * DAY;
  st.disease.cases.push({ pawn: id, kind, bed: st.t, end, dies, laid: false });
  st.pawns[id].immune = { ...st.pawns[id].immune, [kind]: st.t + YEAR };
};
const { DISEASE } = Disease;
const draws = (st, fix) => (st.rng.disease.fix = fix);
const sick = (st, kind) => st.disease.cases.filter((c) => c.kind === kind).map((c) => c.pawn);

// 1. off: no draw, nobody looked at, the hazard whole
const st = made(),
  was = st.rng.disease.s,
  p = st.pawns.find((x) => x.alive && x.age >= 20 && x.age < 50 && st.households[x.household].members.length > 1),
  hh = st.households[p.household],
  whole = Rules.value(st, 'death.hazard', p);
VB.count.diseaseRead = 0;
Sim.advance(st, 2 * DAY);
assert.strictEqual(st.disease, undefined, 'off unless turned on');
assert.strictEqual(st.rng.disease.s, was, 'no draw');
emit(st, 'gathered', { present: st.living.slice() });
assert.strictEqual(VB.count.diseaseRead, 0, 'nobody looked at');

// 2. turned on: the hazard by age gives up the sicknesses' share; with nobody sick a gathering reads nobody
assert.strictEqual(turn(st, true), true);
const on = Rules.value(st, 'death.hazard', p);
turn(st, false);
assert(Math.abs(on / Rules.value(st, 'death.hazard', p) - (1 - ILLNESS.spread)) < 1e-9, 'their share of the deaths');
assert(whole > 0);
turn(st, true);
for (const q of st.pawns) q.immune = undefined;
VB.count.diseaseRead = 0;
emit(st, 'gathered', { present: st.living.slice() });
assert.strictEqual(VB.count.diseaseRead, 0, 'a gathering with nobody sick');

// 3. the house: every draw comes up, and the sick one goes to bed while its house-mates catch it, one neighbour at most
DISEASE.influenza.comes = DISEASE.dysentery.comes = DISEASE.smallpox.comes = 0; // nothing from away in this test
sicken(st, p.id, 'influenza');
draws(st, 0);
VB.count.diseaseRead = 0;
Disease.diseaseDay(st);
assert(p.ill && p.ill.cause === 'influenza' && p.ill.passes, `in bed: ${JSON.stringify(p.ill)}`);
for (const id of hh.members) assert(sick(st, 'influenza').includes(id), `house-mate ${id} caught it`);
const others = sick(st, 'influenza').filter((id) => !hh.members.includes(id));
assert(others.length <= 1, 'at most one neighbour');
assert(VB.count.diseaseRead <= hh.members.length, `only the house and one neighbour: ${VB.count.diseaseRead}`);
const mate = hh.members.find((id) => id !== p.id);
assert(!st.pawns[mate].ill, 'up and about before it goes to bed');

// 4. no draw comes up: they are over it, and immune
draws(st, 0.999);
for (let d = 0; d < 4; d++) {
  st.t += DAY;
  Disease.diseaseDay(st);
}
assert.strictEqual(st.disease.cases.length, 0, 'over');
draws(st, 0);
sicken(st, p.id, 'influenza');
st.pawns[mate].immune.influenza = st.t + 1;
st.pawns[mate].ill = undefined;
Disease.diseaseDay(st);
assert(!sick(st, 'influenza').includes(mate), 'immune still');

// 5. a gathering: the guests catch it, the one immune does not
st.disease.cases = [];
for (const q of st.pawns) q.immune = undefined;
const guests = st.living.slice(0, 6);
sicken(st, guests[0], 'smallpox');
st.pawns[guests[1]].immune = { smallpox: st.t + YEAR };
emit(st, 'gathered', { present: guests });
assert.deepStrictEqual(sick(st, 'smallpox').sort(), [guests[0], ...guests.slice(2)].sort(), 'the guests');

// 6. one that kills: the death is told by its name, at the end of its days in bed
{
  const s = made();
  turn(s, true);
  const q = s.pawns.find((x) => x.alive && x.age >= 20 && x.age < 50);
  s.rng.deaths.fix = 0.999; // no other death
  s.rng.disease.fix = 0.999; // and it is not given on
  sicken(s, q.id, 'dysentery', true);
  Sim.advance(s, DAY);
  assert(q.alive && q.ill && !q.ill.passes, JSON.stringify(q.ill));
  Sim.advance(s, (DISEASE.dysentery.bed + 1) * DAY);
  assert(!q.alive, 'dead of it');
  const e = Sim.recordOf(s, { pawn: q.id, life: true }).find((x) => x.kind === 'died');
  assert.strictEqual(e.cause, 'dysentery', JSON.stringify(e));
  s.rng.deaths.fix = s.rng.disease.fix = undefined;
  delete s.rng.deaths.fix;
  delete s.rng.disease.fix;
  assert.deepStrictEqual(checkState(s), []);
  // 7. a save keeps the sick and the immune, and goes on alike
  sicken(s, s.living[0], 'influenza');
  const t = Sim.load(tinyWorld(rows), JSON.parse(JSON.stringify(Sim.save(s))));
  for (const x of [s, t]) Sim.advance(x, 3 * DAY);
  assert.deepStrictEqual(t.disease, s.disease);
  assert.deepStrictEqual(
    t.pawns.map((x) => x.immune),
    s.pawns.map((x) => x.immune),
  );
}
console.log('disease: off it does nothing; on it spreads, lays in bed, kills by name, immunises and is saved');
