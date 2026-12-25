// @suite integration
// VB-631: the means to marry is a rule of the registry (marriage.means) and one formula, Sim.meansOf, serves the gate (affords), matchBar's
// reason and the pawn panel's words (marryBar): a home just under and just over, the exempt home, the explanation.
const aged = require('./lib/aged.js');
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  R = VB['sim/records'],
  Rules = VB['sim/registry'];
const { generated } = require('./lib/worlds.js');
const { matchRules, matchBar, kinOk } = VB['sim/matching'],
  { MARRIAGE, YEAR_DAYS } = VB['sim/rules'];
const { dailyNeed } = VB['sim/hunger'];
const assert = require('assert');
const world = (seed) => {
  return generated(seed, { cols: 120, rows: 85 });
};
// the first seed whose villages hold the home part 3 asks for (7 before house sites were scored by what they carry)
let st;
for (const seed of [7, 3, 5, 1, 2, 4, 6, 8]) {
  st = Sim.seed(world(seed), seed, 'populous');
  if (homeOf()) break;
}
st.naturalDeaths = false;
function adults(x) {
  return x.members.filter((i) => st.pawns[i].alive && st.pawns[i].age >= 18).length;
}
// 1. the rule: MARRIAGE.means as autumn starts, a year less just before the next, evenly between (Kim, 25 Dec 2026); no parts
const { yearToHarvest } = VB['sim/foodneed'],
  { DAY, SEASON_DAYS } = VB['sim/rules'];
for (const [day, left] of [
  [2 * SEASON_DAYS, 1],
  [3 * SEASON_DAYS, 0.75],
  [0, 0.5],
  [SEASON_DAYS, 0.25],
])
  assert(Math.abs(yearToHarvest((YEAR_DAYS + day) * DAY) - left) < 1e-9, `day ${day}`);
assert(yearToHarvest((2 * SEASON_DAYS - 0.01) * DAY) < 0.001, 'none left just before the harvest');
const asks = Sim.meansOf(st, st.households.find((x) => !x.dissolved).id).asked;
const hh0 = st.households.find((x) => !x.dissolved);
const e = Rules.explain(st, 'marriage.means', hh0);
assert.strictEqual(e.base, MARRIAGE.means - 1 + yearToHarvest(st.t));
assert.strictEqual(e.value, asks);
assert.deepStrictEqual(e.parts, []);
// 2. meansOf and affords agree over every household
let n = 0;
for (const x of st.households) {
  if (x.dissolved) continue;
  const m = Sim.meansOf(st, x.id);
  assert.strictEqual(matchRules(st).affords(x.id), m.exempt || m.held >= m.asked, `household ${x.id}`);
  n++;
}
// 3. just under and just over, in a home of two adults
// a single man of 20 or more who would live on his own home's land when married: its holder or its heir (matching's place)
function single(i) {
  return (
    st.pawns[i].sex === 'm' &&
    st.pawns[i].age >= 20 &&
    !st.pawns[i].servant &&
    R.spouseOf(st, i) === null &&
    matchRules(st).place(i) !== null
  );
}
function homeOf() {
  return st.households.find(
    (x) =>
      !x.dissolved &&
      adults(x) >= 2 &&
      x.members.some(single) &&
      x.members.length < VB['sim/house'].roomOf(st.farmsteads[x.farmstead]), // room for a bride (sim/matching homeOk)
  );
}
const h = homeOf();
const set = (years) => {
  // meals so that the home holds `years` of food
  h.goods.meals = 0;
  h.goods.meals = (years - Sim.meansOf(st, h.id).held) * YEAR_DAYS * (dailyNeed(st, h) + st.ECON.ration.adult);
  return Sim.meansOf(st, h.id);
};
let m = set(asks - 0.05);
assert(!m.exempt && m.held < m.asked && Math.abs(m.held - (asks - 0.05)) < 1e-9);
assert(!matchRules(st).affords(h.id), 'just under: no');
m = set(asks + 0.05);
assert(matchRules(st).affords(h.id), 'just over: yes');
// the words: a man of that home and a woman of his village; the reason names the numbers
const mm = st.pawns[h.members.find(single)];
const v = R.settlementIdOf(st, mm);
const ff = st.pawns.find(
  (p) =>
    p.alive &&
    p.sex === 'f' &&
    p.age >= 18 &&
    R.spouseOf(st, p.id) === null &&
    p.household !== null &&
    R.settlementIdOf(st, p) === v &&
    kinOk(st, mm.id, p.id, R.practice(st, v)),
);
R.practice(st, v).residence = 'husband';
set(asks - 0.3);
const s = Sim.marryBar(st, mm.id);
assert(s && s.kind === 'short' && Math.abs(s.held - (asks - 0.3)) < 1e-9 && s.asked === asks, JSON.stringify(s));
if (ff) {
  const bar = matchBar(st, mm.id, ff.id, matchRules(st));
  assert(/their home holds [\d.]+ of the [\d.]+ years of food it needs/.test(bar.why || ''), bar.why);
}
set(2.1);
assert.strictEqual(Sim.marryBar(st, mm.id).kind, 'means');
// with nothing to grind it by, grain feeds less, the seed held back too: what it holds is its grain above the seed at that worth
{
  const { grainWorth, foodSum, FOOD, FOOD_LASTING } = VB['sim/foodneed'],
    { reserved, grainOf, sheavesOf } = VB['sim/stores'],
    { quern } = h;
  h.quern = null;
  const seed = reserved(st, h, 'grain'),
    w = 1 / st.ECON.unground;
  assert(seed > 0 && grainWorth(st, h) === w, `${seed} held back, ${grainWorth(st, h)} a unit`);
  const food = (grainOf(h) + sheavesOf(h) - seed) * w + foodSum(st, h, FOOD_LASTING & ~(FOOD.grain | FOOD.sheaves)),
    held = Sim.meansOf(st, h.id).held;
  assert(Math.abs(held * YEAR_DAYS * (dailyNeed(st, h) + st.ECON.ration.adult) - food) < 1e-6, `unground: ${held}`);
  h.quern = quern;
}
// 4. the exempt home: fewer than two adults
const solo = st.households.find((x) => !x.dissolved && adults(x) < 2);
if (solo) {
  solo.goods.meals = 0;
  assert(Sim.meansOf(st, solo.id).exempt);
  assert(matchRules(st).affords(solo.id));
}
console.log(
  `means ok: ${n} households agree` + (ff ? '' : ' (no woman for the reason)') + (solo ? '' : ' (no exempt home)'),
);
// the exempt home, made: all but one of a home's adults are children now
for (const i of h.members.slice(1)) aged(st, st.pawns[i], 5);
aged(st, st.pawns[h.members[0]], 30);
assert(Sim.meansOf(st, h.id).exempt && matchRules(st).affords(h.id), 'exempt');
