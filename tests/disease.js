// @suite fast
// Sicknesses that spread (sim/disease; Kim, 2 Jan 2027): one sick person gives it to the house, to a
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
// One of the sick by hand: caught a day ago, so that it goes to bed at the next day's pass.
const sicken = (st, id, kind, dies = false) => {
  const end = st.t + DISEASE[kind].bed * DAY;
  st.disease.cases.push({ pawn: id, kind, bed: st.t, end, dies, laid: false });
  st.pawns[id].immune = { ...st.pawns[id].immune, [kind]: st.t + YEAR };
};
const { DISEASE } = Disease;
const draws = (st, fix) => (st.rng.disease.fix = fix);
const sick = (st, kind) => st.disease.cases.filter((c) => c.kind === kind).map((c) => c.pawn);

// 1. nobody sick at the start, and a gathering of the well reads nobody
const st = made(),
  p = st.pawns.find((x) => x.alive && x.age >= 20 && x.age < 50 && st.households[x.household].members.length > 1),
  hh = st.households[p.household];
assert.deepStrictEqual(st.disease, { cases: [] });
VB.count.diseaseRead = 0;
emit(st, 'gathered', { present: st.living.slice() });
assert.strictEqual(VB.count.diseaseRead, 0, 'a gathering with nobody sick');
Sim.advance(st, 2 * DAY);
st.disease.cases = [];
for (const q of st.pawns) q.immune = q.ill = undefined;

// 2. poor health: an illness of its own comes more easily (sim/deaths), and so does another's
{
  const rate = (health) => ((p.health = health), Rules.value(st, 'illness.incidence', p));
  const well = rate(100);
  assert(Math.abs(rate(50) / well - (1 + ILLNESS.weak / 2)) < 1e-9, 'at half health');
  assert(Math.abs(rate(0) / well - (1 + ILLNESS.weak)) < 1e-9, 'at none');
  p.health = 100;
}

// 3. the house: every draw comes up, and the sick one goes to bed while its house-mates catch it, one neighbour at most
for (const k in DISEASE) DISEASE[k].comes = 0; // nothing from away in this test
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

// 5b. the same draw: the one in poor health catches it, the one in full health does not
{
  st.disease.cases = [];
  for (const q of st.pawns) q.immune = undefined;
  const [from, weak, strong] = guests;
  st.pawns[weak].health = 20;
  st.pawns[strong].health = 100;
  draws(st, DISEASE.smallpox.meet * 1.5);
  sicken(st, from, 'smallpox');
  emit(st, 'gathered', { present: [from, weak, strong] });
  assert.deepStrictEqual(sick(st, 'smallpox').sort(), [from, weak].sort(), 'the weak one alone');
}
// 5c. a fever that the day's roll brings spreads too; old age's failing does not
{
  const [young, old] = guests.map((id) => st.pawns[id]);
  st.disease.cases = [];
  for (const [q, cause] of [
    [young, 'illness'],
    [old, 'oldAge'],
  ]) {
    q.immune = undefined;
    q.ill = { cause, from: st.t, until: st.t + 3 * DAY, passes: true };
    emit(st, 'fellIll', { pawn: q.id, cause, until: q.ill.until });
  }
  assert.deepStrictEqual(sick(st, 'fever'), [young.id]);
  young.ill = old.ill = undefined;
  st.disease.cases = [];
}
// 6. one that kills: the death is told by its name, at the end of its days in bed
{
  const s = made();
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
console.log(
  'disease: it spreads, the weak catch it more easily, it lays in bed, kills by name, immunises and is saved',
);
