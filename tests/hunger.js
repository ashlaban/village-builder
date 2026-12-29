// @suite integration
// Hunger: each rule on constructed households of the small islands (VB-854). The night's report of founders' first three years
// (hungry days, deaths of hunger, marriages) is taken on the shared runs (tests/runs.js).
const assert = require('assert');
const holdWeddings = require('./lib/wed.js');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Culture = VB.culture,
  Customs = VB['sim/customs'];
const { moveClock } = require('./lib/clock.js');
const { feedHousehold } = VB['sim/hunger'],
  { deathRoll } = VB['sim/deaths'],
  { HUNGER, YEAR, YEAR_DAYS } = VB['sim/rules'],
  { rateOf } = VB['sim/work'];
const { scenario } = require('./lib/probe.js');
const fresh = (name = 'founders') => {
  const st = scenario(name);
  for (const hh of st.households) hh.goods.meals = 0; // these checks run on grain alone (tests/meals.js covers meals)
  return st;
};

// each feedOrder shares out a short supply as described
for (const [order, check] of [
  ['equal', (e) => assert(Math.abs(e.kid - e.man) < 1e-9, 'equal shares: the same shortfall for all')],
  [
    'children',
    (e) => {
      assert.strictEqual(e.kid, 0, 'children first: the child is fed');
      assert(e.man > 0);
    },
  ],
  [
    'workers',
    (e) => {
      assert.strictEqual(e.man, 0, 'workers first: the worker is fed');
      assert(e.kid > 0);
    },
  ],
]) {
  const st = fresh(),
    hh = st.households[0],
    p = hh.members.map((id) => st.pawns[id]),
    man = p.find((q) => q.age >= 20 && !q.retired);
  const child = p.find((q) => q !== man);
  child.born = st.t - 5 * YEAR; // a five-year-old joins the household
  hh.members = [man.id, child.id];
  for (const q of [man, child]) ((q.hunger = 0), (q.hungerLog = []));
  const s = st.cenv.settlements[Sim.settlementIdOf(st, man)];
  s.practice[Customs.IDX.feedOrder] = Customs.optIndex('feedOrder', order);
  for (const fd of st.farmsteads[hh.farmstead].fields) fd.stage = 'growing'; // no seed to keep back
  hh.grain = { barley: 1.2 / st.ECON.uncooked }; // 1.2 rations, eaten uncooked (VB-119); a man needs 1 and a child 0.5
  feedHousehold(st, hh);
  check({ man: man.hungerLog[0], kid: child.hungerLog[0] });
  assert.strictEqual(Sim.grainOf(hh), 0);
  assert.strictEqual(hh.hungryDays, 1);
}

// seed corn is eaten only when the day would otherwise fall short (VB-282): 3 unsown fields keep 75 back
{
  const st = fresh('heirs'),
    hh = st.households[0],
    f = st.farmsteads[hh.farmstead],
    man = st.pawns[hh.members[0]];
  while (f.fields.length < 4) f.fields.push({ ...f.fields[0], id: f.fields.length });
  for (const fd of f.fields) Object.assign(fd, { crop: 'barley', rotation: 'every', step: 0 }); // barley land: three fields keep 75 (VB-353: heirs' village A has three courses)
  hh.members = [man.id];
  man.hunger = 0;
  man.hungerLog = [];
  // Kim 8 Dec: seed is eaten only when someone is starving; a fed day mends health, so each day here begins below the line
  const starving = () => (man.health = VB['sim/rules'].HEALTH.seedBelow - 1);
  f.fields.forEach((fd, k) => {
    fd.stage = k < 3 ? 'stubble' : 'growing';
  });
  assert.strictEqual(f.fields.filter((fd) => fd.stage === 'stubble').length, 3);
  const R = 1 / st.ECON.uncooked; // with no meals, a ration of need is R of grain, eaten uncooked (VB-119)
  hh.grain = { barley: 50 };
  const log0 = st.record.length;
  starving();
  feedHousehold(st, hh);
  assert(Math.abs(Sim.grainOf(hh) - (50 - R)) < 1e-9, 'the short day eats one ration of the seed, no more');
  assert(man.hungerLog[0] === 0 && hh.hungryDays === 0, 'and the household is not hungry');
  assert.strictEqual(
    st.record.slice(log0).filter((e) => e.kind === 'seedEaten').length,
    1,
    'the unsown fields are told',
  );
  starving();
  feedHousehold(st, hh);
  assert.strictEqual(st.record.slice(log0).filter((e) => e.kind === 'seedEaten').length, 1, 'once a season');
  hh.grain = { barley: 0 };
  starving();
  feedHousehold(st, hh);
  assert(man.hungerLog.pop() > 0 && hh.hungryDays === 1, 'nothing to eat is still hungry');
  hh.grain = { barley: 100 };
  starving();
  feedHousehold(st, hh);
  assert(Math.abs(Sim.grainOf(hh) - (100 - R)) < 1e-9, 'grain above the reserve is eaten (one ration)');
  hh.grain = { barley: 76 };
  hh.members = [man.id];
  starving();
  feedHousehold(st, hh);
  assert(
    Math.abs(Sim.grainOf(hh) - (76 - R)) < 1e-9,
    'the spare grain first, then the seed for the rest of the ration',
  );
  const days = hh.hungryDays;
  hh.grain = { barley: R / 2 }; // less seed than the day lacks: it is eaten, and the rest of the day is hungry
  starving();
  feedHousehold(st, hh);
  assert(Math.abs(man.hungerLog.pop() - 0.5) < 1e-9, 'half a ration of seed feeds half a day');
  assert(Sim.grainOf(hh) < 1e-9 && hh.hungryDays === days + 1, 'none of it is left, and the day was short');
}

// hunger level: mean shortfall over 12 days, and back to 0 after 12 fed days
{
  const st = fresh(),
    hh = st.households[0],
    p = st.pawns[hh.members[0]];
  hh.grain = { barley: 0 };
  for (let d = 0; d < 12; d++) feedHousehold(st, hh);
  assert(Math.abs(p.hunger - 1) < 1e-9 && Math.abs(hh.hunger - 1) < 1e-9, 'starved for 12 days: h = 1');
  hh.grain = { barley: 1e6 };
  for (let d = 0; d < 12; d++) feedHousehold(st, hh);
  assert.strictEqual(p.hunger, 0);
  assert.strictEqual(hh.hunger, 0);
}

// deaths: more at h = 1, by age group, and the added deaths are logged as hunger
{
  const trials = (a, h) => {
    const st = { t: 0, rng: { deaths: VB['sim/rng'].fromState(12345) } };
    let n = 0,
      hung = 0;
    for (let i = 0; i < 1500; i++)
      for (let d = 0; d < YEAR_DAYS * 40; d++) {
        const c = deathRoll(st, { born: -a * YEAR, hunger: h });
        if (c) {
          n++;
          if (c === 'hunger') hung++;
        }
      }
    return { n, hung };
  };
  for (const [a, lo, hi] of [
    [2, 2, 3.2],
    [30, 1.15, 1.45],
    [70, 2, 3.2],
  ]) {
    const fed = trials(a, 0),
      hungry = trials(a, 1),
      ratio = hungry.n / fed.n;
    assert(ratio > lo && ratio < hi, `age ${a}: deaths at h = 1 are ${ratio.toFixed(2)} times those when fed`);
    assert.strictEqual(fed.hung, 0);
    assert(hungry.hung > 0);
  }
}

// work: progress per hour is (1 - 0.4 h)
for (const h of [0, 1]) {
  const st = fresh();
  st.pawns[0].hunger = h;
  assert(Math.abs(rateOf(st, st.pawns[0]) - (1 - HUNGER.slow * h)) < 1e-9, `work at h = ${h}`);
}

// marriage: nobody with h >= 0.5 marries at the moving round
{
  const count = (h) => {
    const st = fresh('heirs');
    for (const p of st.pawns) p.hunger = h;
    for (const hh of st.households) hh.grain = { barley: 5000 }; // the means to marry (VB-153) are not what is tested here
    const before = st.unions.length;
    Sim.askAll(st);
    holdWeddings(st);
    return st.unions.length - before;
  };
  assert.strictEqual(count(0.5), 0, 'no marriage at h >= 0.5');
  assert(count(0) > 0, 'the control marries');
}

// births: no conception at h = 1
{
  const { dailyBirths } = VB['sim/births'],
    st = fresh();
  for (const p of st.pawns) p.hunger = 1;
  for (let d = 0; d < 400; d++) {
    moveClock(st, 24);
    dailyBirths(st);
  }
  assert(!st.pawns.some((p) => p.pregnantUntil !== null), 'no conception when starving');
}

// feedOrder: parents of young children lean towards children first
{
  const st = fresh('populous');
  Sim.refreshInterests(st);
  const k = Customs.IDX.feedOrder,
    o = Customs.OFF[k],
    j = Customs.optIndex('feedOrder', 'children');
  const parent = st.pawns.find(
    (p) => p.alive && p.interest && Sim.childrenOf(st, p.id).some((c) => st.pawns[c].age < 14),
  );
  assert(parent && parent.interest[o + j] === 1, 'a parent of a young child wants children first');
}

console.log('hunger ok');
