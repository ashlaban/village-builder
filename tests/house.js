// @suite integration
// A well-kept house (VB-306): the condition wears 0.1 a year by closed form (0.067 tarred), 4 hours of upkeep raise it 0.1, offered under 0.8;
// standing gains 0.15 times the condition for a holder and a holder's spouse (0.18 tarred); the pawn panel's parts name the term; the
// structure, the house's long life, wears slower the better it is kept (VB-2137).
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim;
const { generated } = require('./lib/worlds.js');
const { KINDS } = VB['sim/kinds'],
  { YEAR } = VB['sim/rules'],
  { houseCondition, houseTerm } = VB['sim/house'];
const { refreshStanding, standingParts } = VB['sim/society'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('HOUSE FAIL:', m);
  }
};
const near = (a, b) => Math.abs(a - b) < 1e-6;
const island = generated(7, { cols: 180, rows: 130 });
const st = Sim.seed(island, 7, 'founders');
const f = st.farmsteads.find((x) => x.household !== null),
  hh = st.households[f.household];
const holder = st.pawns[hh.holder],
  sp = Sim.spouseOf(st, holder.id);
f.condition = 1;
f.condAt = 0;
st.t = 2 * YEAR;
check(near(houseCondition(st, f), 0.8), `two years of wear: ${houseCondition(st, f)}`);
f.tarredUntil = YEAR; // tarred for the first year only
check(near(houseCondition(st, f), 1 - 1 / 15 - 0.1), `a year tarred, a year not: ${houseCondition(st, f)}`);
f.tarredUntil = 0;
f.condition = 1;
f.condAt = st.t;
st.t += 20 * YEAR;
check(houseCondition(st, f) === 0, 'never below 0');
// standing: the base and the deeds that are not the house's (VB-705: a farm held), + 0.15 * condition; the spouse the same
f.condition = 0.8;
f.condAt = st.t;
refreshStanding(st);
const base = (p) =>
  standingParts(st, p)
    .filter(([l]) => !/house/.test(l))
    .reduce((s, x) => s + x[1], 0);
check(near(holder.standing, base(holder) + 0.12), `holder standing ${holder.standing}`);
if (sp !== null && st.pawns[sp].alive)
  check(near(st.pawns[sp].standing, base(st.pawns[sp]) + 0.12), `spouse standing ${st.pawns[sp].standing}`);
f.tarredUntil = st.t + 6 * YEAR;
refreshStanding(st);
check(near(holder.standing, base(holder) + 0.144), `tarred holder standing ${holder.standing}`);
check(near(houseTerm(st, f), 0.144), 'tarred term 0.18 x 0.8');
check(
  standingParts(st, holder).some(([l]) => /house/.test(l)),
  'the parts name the house',
);
f.tarredUntil = 0;
// the work: offered under 0.8, 4 hours, raises 0.1
const K = KINDS.repair,
  posted = [];
check(K.type === 'upkeep' && K.hours === 4, 'repair is upkeep of 4 hours');
const post = (key) => posted.push(key);
f.condition = 0.85;
f.condAt = st.t;
K.available(st, hh, f, null, post);
check(posted.length === 0, 'not offered at 0.85');
f.condition = 0.79;
K.available(st, hh, f, null, post);
check(posted.length === 1, 'offered at 0.79');
K.done(st, { farm: f });
check(near(f.condition, 0.89) && f.condAt === st.t, `raised to ${f.condition}`);
// the structure (VB-2137 part 2): 30 years kept whole on the ground, worn 1 + 2 (1 - upkeep) times as fast; carried by keepHouse
{
  const { houseStructure, keepHouse } = VB['sim/house'];
  Object.assign(f, { condition: 1, condAt: st.t, structure: 1, tarredUntil: 0, grade: 'ground' });
  const t0 = st.t;
  st.t = t0 + YEAR; // the upkeep wears 1 to 0.9 in the year, its mean 0.95: the structure loses (1 + 2 * 0.05) / 30
  check(near(houseStructure(st, f), 1 - 1.1 / 30), `a year kept from whole: ${houseStructure(st, f)}`);
  const s1 = houseStructure(st, f);
  keepHouse(st, f);
  check(near(houseStructure(st, f), s1) && f.structure === s1 && f.condAt === st.t, 'carried to now unchanged');
  Object.assign(f, { condition: 0, condAt: st.t, structure: 1 });
  st.t += YEAR;
  check(near(houseStructure(st, f), 1 - 3 / 30), `a year never kept, three times as fast: ${houseStructure(st, f)}`);
  f.grade = 'stone';
  check(near(houseStructure(st, f), 1 - 3 / 100), `on stone, 100 years: ${houseStructure(st, f)}`);
  f.grade = 'ground';
  st.t += 40 * YEAR;
  check(houseStructure(st, f) === 0, 'never below 0');
}
if (failed) process.exit(1);
console.log('house: ok');
