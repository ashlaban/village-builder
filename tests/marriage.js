// @suite integration
// Marriage (VB-153, stability review): two holders may marry: the couple lives on one farm and the other passes on (to an heir who can keep
// it, a landless adult of its village, or it stands empty); a holder marries a spouse who is only first heir elsewhere, who leaves that line;
// and a couple marries only when the farm it will live on holds food above its seed for MARRIAGE.means years of its people and one more.
const holdWeddings = require('./lib/wed.js');
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  R = VB['sim/records'],
  H = VB['sim/heirs'],
  { killPawn } = VB['sim/lifecycle'],
  { askAll } = VB['sim/round'];
const { checkState } = require('./lib/invariants.js');
const assert = require('assert');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('MARRIAGE FAIL:', m);
  }
};
// the roomy island of tests/lib/probe.js, generated once a seed (VB-862: a 120 by 85 map took half a second each time)
const world = (seed) => require('./lib/probe.js').island(seed, require('./lib/probe.js').ROOMY);
const roll = (st, f) => {
  const rs = new Set(Object.values(st.rng));
  rs.forEach((r) => {
    r.fix = 0;
  });
  try {
    f();
  } finally {
    rs.forEach((r) => {
      delete r.fix;
    });
  }
}; // every chance comes up
// Populous tiny at seed 7, natural deaths off: the holders of the first two households of the first village with an unmarried pair of
// holders' sexes, each left alone (housemates die) and widowed; every other single adult is kept from marrying (hungry).
function setUp(grain) {
  const st = Sim.seed(world(7), 7, 'populous');
  st.naturalDeaths = false;
  const hhs = st.households.filter((h) => !h.dissolved);
  const a = hhs.find((h) => st.pawns[h.holder].sex === 'm'),
    b = hhs.find((h) => st.pawns[h.holder].sex === 'f' || (R.spouseOf(st, h.holder) !== null && h !== a));
  const woman = st.pawns[b.holder].sex === 'f' ? b.holder : R.spouseOf(st, b.holder);
  if (st.pawns[b.holder].sex !== 'f') {
    killPawn(st, b.holder, 'illness');
  } // the wife keeps the farm
  for (const hh of [a, b]) for (const id of [...hh.members]) if (id !== hh.holder) killPawn(st, id, 'illness');
  for (const p of st.pawns) if (p.alive && p.id !== a.holder && p.id !== b.holder) p.hunger = 0.9;
  for (const hh of [a, b]) {
    hh.grain = { barley: grain };
    hh.larder = [];
    hh.goods.meals = 0;
  }
  return { st, a, b, man: st.pawns[a.holder], woman: st.pawns[woman] };
}
// 1. Two holders, each alone, with food: they marry, live on one of the farms, and the other passes on; nobody holds two farms.
{
  const { st, a, b, man, woman } = setUp(1000);
  check(a.members.length === 1 && b.members.length === 1 && b.holder === woman.id, 'setup: two lone holders');
  roll(st, () => askAll(st));
  holdWeddings(st);
  const home = man.household;
  check(
    R.spouseOf(st, man.id) === woman.id && woman.household === home && [a.id, b.id].includes(home),
    'the two holders marry and live together',
  );
  const other = home === a.id ? b : a;
  check(
    other.dissolved || (other.holder !== man.id && other.holder !== woman.id),
    `the other farm passes on (holder ${other.holder}, dissolved ${other.dissolved})`,
  );
  check(
    st.households.filter((h) => !h.dissolved && (h.holder === man.id || h.holder === woman.id)).length === 1,
    'they hold one farm',
  );
  const bad = checkState(st);
  check(!bad.length, `invariants: ${bad.slice(0, 3).join('; ')}`);
}
// 2a. Two lone holders with no food in store still marry: a home with fewer than two adults needs the spouse's hands, not the means.
{
  const { st, man } = setUp(0);
  roll(st, () => askAll(st));
  holdWeddings(st);
  check(R.spouseOf(st, man.id) !== null, 'lone holders marry with an empty store');
}
// 2b. A first heir who lives with grown kin and an unmarried woman of his village: with no food in store they put it off, and the log says so;
// with food, they marry.
// (the first island of seeds 7, 3, 5, 1, 2, 4, 6, 8 that has such a pair: who lives where is drawn with the villages)
for (const grain of [0, 5000]) {
  let st = null,
    man = null,
    woman = null;
  for (const seed of [7, 3, 5, 1, 2, 4, 6, 8]) {
    if (man) break;
    st = Sim.seed(world(seed), seed, 'populous');
    st.naturalDeaths = false;
    for (const h of st.households) {
      const r = VB['sim/heirranking'].heirRanking(st, h)[0],
        p = r !== undefined ? st.pawns[r] : null;
      if (!p || p.sex !== 'm' || p.age < 20 || p.household !== h.id || R.spouseOf(st, p.id) !== null) continue;
      if (h.members.filter((id) => st.pawns[id].age >= 18).length < 2) continue;
      if (h.members.length >= VB['sim/house'].roomOf(st.farmsteads[h.farmstead])) continue; // room for his bride (sim/matching homeOk)
      const cu = R.practice(st, R.settlementIdOf(st, p));
      woman = st.pawns.find(
        (q) =>
          q.alive &&
          q.sex === 'f' &&
          q.age >= 18 &&
          R.spouseOf(st, q.id) === null &&
          !R.isHolder(st, q.id) &&
          H.placeIfMarried(st, q.id) === null &&
          R.settlementIdOf(st, q) === R.settlementIdOf(st, p) &&
          VB['sim/matching'].kinOk(st, p.id, q.id, cu),
      );
      if (woman) {
        man = p;
        break;
      }
    }
  }
  if (!man) {
    console.error('MARRIAGE FAIL: no first heir living with grown kin');
    process.exit(1);
  }
  for (const p of st.pawns) if (p.alive && p.id !== man.id && p.id !== woman.id) p.hunger = 0.9;
  const hh = st.households[man.household];
  hh.grain = { barley: grain };
  hh.larder = [];
  hh.goods.meals = 0;
  roll(st, () => askAll(st));
  holdWeddings(st);
  if (grain) check(R.spouseOf(st, man.id) === woman.id, 'with food in store the heir marries');
  else {
    check(R.spouseOf(st, man.id) === null, 'with an empty store the heir does not marry');
    check(
      Sim.villageLog(st, Infinity).some((e) => /put off marrying/.test(e.text)),
      'the log says they put it off',
    );
  }
}
// 3. A lone holder and the first heir of another farm of her village: they live on her farm, and he remains in line for his own if it is larger.
// At seed 1 (7 before the erosion ran down the steepest way, 17 Dec, and left no such heir there).
{
  const st = Sim.seed(world(1), 1, 'populous');
  st.naturalDeaths = false;
  const vOf = (p) => R.settlementIdOf(st, p);
  let b = null,
    man = null,
    c = null;
  for (const h of st.households) {
    const w =
      st.pawns[h.holder].sex === 'f'
        ? st.pawns[h.holder]
        : R.spouseOf(st, h.holder) !== null
          ? st.pawns[R.spouseOf(st, h.holder)]
          : null;
    if (!w) continue;
    const cu = R.practice(st, vOf(w));
    c = st.households.find((o) => {
      const r = VB['sim/heirranking'].heirRanking(st, o)[0],
        p = r !== undefined ? st.pawns[r] : null;
      return (
        o !== h &&
        p &&
        p.sex === 'm' &&
        p.age >= 20 &&
        p.household === o.id &&
        R.spouseOf(st, p.id) === null &&
        // the same village and within twelve years of each other, so the match scores above MARRIAGE.minScore (it loses
        // MARRIAGE.gapWeight a year off the preferred gap; the first such woman at this seed was 25 years the elder, VB-402)
        VB['sim/matching'].kinOk(st, p.id, w.id, cu) &&
        vOf(p) === vOf(w) &&
        Math.abs(p.age - w.age) <= 12
      );
    });
    if (c) {
      b = h;
      man = st.pawns[VB['sim/heirranking'].heirRanking(st, c)[0]];
      break;
    }
  }
  if (!c) {
    console.error('MARRIAGE FAIL: no unmarried first heir in a village with a married woman');
    process.exit(1);
  }
  if (st.pawns[b.holder].sex !== 'f') killPawn(st, b.holder, 'illness'); // the wife keeps the farm
  for (const id of [...b.members]) if (id !== b.holder) killPawn(st, id, 'illness');
  const woman = st.pawns[b.holder];
  for (const p of st.pawns) if (p.alive && p.id !== man.id && p.id !== woman.id) p.hunger = 0.9;
  b.grain = { barley: 1000 };
  roll(st, () => askAll(st));
  holdWeddings(st);
  check(
    R.spouseOf(st, man.id) === woman.id && man.household === b.id && b.holder === woman.id,
    `they live on her farm (${st.farmsteads[b.farmstead].name})`,
  );
  // each branch once, at field counts set by hand (as tests/handover.js does): his own family's farm larger than hers, then as large
  const bf = st.farmsteads[b.farmstead].fields,
    cf = st.farmsteads[c.farmstead].fields,
    m = Math.min(bf.length, cf.length);
  check(m >= 2, `both farms have two fields or more (${bf.length}, ${cf.length})`);
  for (const [nb, larger] of [
    [m - 1, true],
    [m, false],
  ]) {
    bf.length = nb;
    cf.length = m;
    check(
      (VB['sim/heirranking'].heirRanking(st, c)[0] === man.id) === larger,
      `he is first heir of his own family's farm only when it is larger (${m} fields to her ${nb})`,
    );
  }
}
// An empty family ranking needs no global direct-claim scan.
{
  const st = require('./scaling.js').villageWorld(2),
    hh = st.households[0];
  const cu = R.farmPractice(st, st.farmsteads[hh.farmstead]);
  // Leave the household's lineage with no eligible heirs without changing global kin indexes.
  for (const p of st.pawns)
    if (p.id !== hh.holder) {
      p.died = st.t;
      p.alive = false;
    }
  VB.resetCounts();
  assert.deepStrictEqual(VB['sim/heirranking'].heirRanking(st, hh, cu), []);
  assert.strictEqual(VB.count.heirRank, 1, 'empty ranks must not rank other households');
}
// 9. VB-1481: a home dissolved before the wedding (a trust ended at its head) is not moved to or handed a farm: the couple lives where one
// of them lives, and nobody holds two households
{
  const { st, a, b, man, woman } = setUp(1000);
  const gone = a.id;
  man.household === gone && VB['sim/heirs'].moveTo(st, man.id, b.id);
  a.members = [];
  a.dissolved = true; // as a household that ended with its last member
  let threw = null;
  try {
    VB['sim/marriage'].wed(st, man.id, woman.id, gone);
  } catch (e) {
    threw = e;
  }
  check(!threw, `wed does not throw: ${threw && threw.message}`);
  check(
    R.spouseOf(st, man.id) === woman.id && man.household === b.id && woman.household === b.id,
    'they marry and live on the live farm',
  );
  check(
    st.households.filter((h) => !h.dissolved && (h.holder === man.id || h.holder === woman.id)).length === 1,
    'they hold one farm',
  );
}
// 10. a betrothed pair left with no farm to live on when the trusts end is not wed, and stays betrothed
{
  const { st, a, b, man, woman } = setUp(1000),
    { VERBS } = VB['sim/commands'],
    run = VERBS.marry.run;
  const bond = { man: man.id, woman: woman.id, home: a.id, terms: {}, courted: true, since: st.t };
  st.betrothals = [bond];
  VERBS.marry.run = (s, c) => {
    a.dissolved = b.dissolved = true; // as the trusts' end may leave them
    return run(s, c);
  };
  const r = VB['sim/marriage'].wedBetrothed(st, bond);
  VERBS.marry.run = run;
  check(typeof r === 'string' && R.spouseOf(st, man.id) === null, `not wed, with a reason: ${r}`);
  check(st.betrothals.includes(bond), 'still betrothed');
}
if (failed) process.exit(1);
console.log('marriage ok');
