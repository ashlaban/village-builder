// @suite integration
// The cooking pot (VB-2216, sim/pottery; design.md, The cooking pot, A pot's grade and worth): a household cooks in one pot at a time,
// which breaks at an age drawn when it is put to use (a gamma about its grade's life); a spare takes its place; with none the household
// cooks improvised, 1.5 times the hours and the meals 0.9 as far, its variety counting for nothing; a firing makes the cooking pots the
// household lacks before crocks. Populous at seed 8 on the small island.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  P = VB['sim/pottery'];
const { KINDS } = VB['sim/kinds'],
  Stores = VB['sim/stores'],
  { YEAR } = VB['sim/rules'];
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('COOKPOT FAIL:', m);
  }
};
const { COOKPOT, POTS } = P;
const st = Sim.seed(island(8), 8, 'populous');
const hh = st.liveHouseholds.map((id) => st.households[id]).find((h) => h.farmstead !== null);
const f = st.farmsteads[hh.farmstead];

// a household starts with a sound clay pot in use
const p0 = P.potInUse(st, hh);
check(p0 && p0.kind === 'clay' && p0.grade === 1 && p0.end > st.t, 'a sound clay pot in use at the start');
check(!P.improvised(st, hh) && P.potsLacking(st, hh) === COOKPOT.spare, 'it lacks only its spare');

// lives: a gamma about the grade's mean, not memoryless (few break in the first tenth of their mean life)
for (const g of [0, 1, 4]) {
  let s = 0,
    early = 0;
  const n = 4000;
  for (let i = 0; i < n; i++) {
    const l = P.lifeOf(st, g);
    s += l;
    if (l < 0.1 * COOKPOT.life * COOKPOT.grades[g]) early++;
  }
  const mean = s / n / (COOKPOT.life * COOKPOT.grades[g]);
  check(Math.abs(mean - 1) < 0.05, `grade ${g}: mean life ${mean.toFixed(3)} of its grade's`);
  check(early / n < 0.01, `grade ${g}: ${early} of ${n} break in the first tenth (memoryless would be ~10%)`);
}

// a pot past its end breaks; a spare (the best fired first) takes its place
for (const grade of [0, 3]) Stores.put(st, hh, 'cookpot', 1, { kind: 'plot', grade });
hh.cookpot.end = st.t - 1;
const p1 = P.potInUse(st, hh);
check(
  p1 && p1.grade === 3 && Stores.heldOf(hh, 'cookpot') === 1 && hh.cookpots.join() === '1,0,0,0,0',
  'the fine spare put to use',
);
check(p1.end > st.t - 1, 'its life runs from the old pot’s break');
// no spare left: improvised
Stores.take(st, hh, 'cookpot', 1, 'plot');
hh.cookpot.end = st.t - 1;
check(P.improvised(st, hh) && P.potInUse(st, hh) === null && hh.cookpot === null, 'no pot and no spare: improvised');
check(P.potsLacking(st, hh) === 1 + COOKPOT.spare, 'it lacks a pot and its spare');

// a pot got while improvised (bought, given) is put to use at the next cooking
Stores.put(st, hh, 'cookpot', 1, 'plot');
check(!P.improvised(st, hh) && P.potInUse(st, hh) && Stores.heldOf(hh, 'cookpot') === 0, 'a bought pot is put to use');
hh.cookpot.end = st.t - 1;
check(P.potInUse(st, hh) === null, 'and broken again');
// improvised cooking: the longer, and the meals 0.9 as far with no variety
const K = KINDS.cook;
let job = null;
hh.cookDay = -1;
hh.waterDay = 3;
for (const k of Object.keys(hh.grain)) hh.grain[k] = 0;
hh.grain.barley = 400;
Stores.put(st, hh, 'wood', 4, 'plot');
hh.goods.meals = 0;
K.available(st, hh, f, { season: 1, hour: 15, day: 3 }, (key, site, extra) => (job = extra));
check(job && job.hours === 2 * COOKPOT.hours, `improvised cooking posted at ${job && job.hours} hours`);
const need = VB['sim/hunger'].dailyNeed(st, hh);
VB['sim/pot'].cookMeal(st, hh, need, COOKPOT.waste);
const improvisedMeals = hh.goods.meals;
check(
  Math.abs(improvisedMeals - need) < 1e-6,
  `improvised: the meals still come to the need (${improvisedMeals} of ${need})`,
);
const grainUsedImp = 400 - hh.grain.barley;
hh.goods.meals = 0;
hh.grain.barley = 400;
VB['sim/pot'].cookMeal(st, hh, need, 0);
const grainUsed = 400 - hh.grain.barley;
check(
  grainUsedImp > grainUsed * 1.1 - 1e-9,
  `improvised takes more grain (${grainUsedImp.toFixed(2)} vs ${grainUsed.toFixed(2)})`,
);

// a household with no pot weighs the firing, and the first load of clay for it, above a side craft (VB-2227)
{
  const j = { farm: f, good: 'clay' },
    fire = () => KINDS.fire.urgency(st, j),
    dig = () => KINDS.dig.urgency(st, j);
  hh.goods.clay = 0;
  const bare = [fire(), dig()];
  hh.goods.clay = 1;
  check(dig() < bare[1], 'with a load of clay at home the next is a side craft again');
  Stores.put(st, hh, 'cookpot', 1, 'plot');
  hh.goods.clay = 0;
  check(fire() < bare[0] && dig() < bare[1], 'a pot at home: both are side crafts');
  Stores.take(st, hh, 'cookpot', 1, 'plot');
}

// a firing makes the lacking cooking pots first: one into use, a spare, then crocks
hh.goods.clay = 1;
const pots0 = Stores.heldOf(hh, 'pot');
check(P.fired(st, hh) === POTS.load, 'a firing gives its four pieces');
check(
  hh.cookpot &&
    Stores.heldOf(hh, 'cookpot') === COOKPOT.spare &&
    Stores.heldOf(hh, 'pot') === pots0 + POTS.load - 1 - COOKPOT.spare,
  'one cooking pot put to use, one spare, the rest crocks',
);
check(!P.improvised(st, hh), 'it cooks in a pot again');

// an iron pot cooks too (VB-2229): with one in use the household has a pot, and wants no more clay ones
{
  const T = VB['sim/targets'],
    was = hh.cookpot,
    spare = Stores.heldOf(hh, 'cookpot');
  Stores.take(st, hh, 'cookpot', spare, 'plot');
  hh.cookpot = null;
  check(P.improvised(st, hh), 'no pot of clay or iron: improvised');
  Stores.put(st, hh, 'kettle', 1, { kind: 'plot', grade: 1 });
  check(P.improvised(st, hh), 'a copper kettle is no cooking pot (Kim, 22 Dec 2026)');
  Stores.take(st, hh, 'kettle', 1, { kind: 'plot', grade: 1 });
  Stores.put(st, hh, 'cookpot/iron', 1, { kind: 'plot', grade: 1 });
  check(P.cooking(st, hh) && hh.ironpot && !P.improvised(st, hh), 'with an iron pot it has a pot, put to use');
  check(P.potsLacking(st, hh) === 0 && T.need(st, hh, 'cookpot') === 0, 'and needs no clay pot');
  check(Sim.cookpotView(st, hh.id).lasting && Sim.cookpotView(st, hh.id).lacking === 0, 'the page reads it');
  hh.cookpot = was;
  check(T.need(st, hh, 'cookpot') === 1, 'the clay pot in use is kept, not sold');
  hh.ironpot.end = st.t - 1;
  P.cooking(st, hh);
  check(!hh.ironpot && Stores.heldOf(hh, 'cookpot/iron') === 0, 'rusted through, it is taken out');
  Stores.put(st, hh, 'cookpot', spare, 'plot');
}

// worth by what it saves: a household with no pot takes one at far above custom's worth; with a pot and a spare, for nothing
{
  const Deal = VB['sim/deal'],
    worth = VB['sim/norms'].norm('worth', 'cookpot');
  const full = Deal.needValue(st, hh, 'cookpot', 1);
  check(full === 0, `with a pot and its spare another is worth nothing, no money to pass on (got ${full})`);
  Stores.take(st, hh, 'cookpot', Stores.heldOf(hh, 'cookpot'), 'plot');
  check(Math.abs(Deal.needValue(st, hh, 'cookpot', 1) - worth) < 1e-9, 'the spare lacking: custom’s worth');
  hh.cookpot.end = st.t - 1;
  const lacking = Deal.needValue(st, hh, 'cookpot', 1);
  check(lacking > 5 * worth, `no pot: one is worth what it saves (${lacking.toFixed(1)} rations, custom’s ${worth})`);
  check(Deal.needValue(st, hh, 'cookpot', -1) <= 0, 'giving one up costs nothing below zero');
  check(Sim.cookpotView(st, hh.id).lacking === 1 + COOKPOT.spare, 'the page reads the lack');
}
// a made good (sim/targets): its need a pot in use and a spare; a household with clay may fire beyond it, one with none asks (sim/asks)
{
  const T = VB['sim/targets'],
    A = VB['sim/asks'];
  check(
    T.isMade('cookpot') && T.need(st, hh, 'cookpot') === 1 + COOKPOT.spare,
    'the cooking pot is a made good, its need 1 + a spare',
  );
  check(VB['sim/fair'].FAIR.goods.includes('cookpot'), 'carried to the fair');
  hh.digAt = { house: f.house, year: 0, clay: -1, bogOre: -1, peat: -1, far: false };
  check(T.bounds(st, hh, 'cookpot')[1] === 1 + COOKPOT.spare, 'no clay: nothing beyond its need');
  Stores.take(st, hh, 'cookpot', Stores.heldOf(hh, 'cookpot'), 'plot');
  A.review(st, hh);
  check(
    A.openOf(st, 'cookpot').some((a) => a.household === hh.id),
    'no clay and short of pots: it asks for them',
  );
  hh.digAt.clay = f.house;
  check(T.bounds(st, hh, 'cookpot')[1] > 1 + COOKPOT.spare, 'clay in its ground: it may fire beyond its need');
  delete hh.digAt;
}
// makers work to order (Kim, 21 Dec): an ask goes to the most skilled maker with room, the next best once it is full
{
  const A = VB['sim/asks'],
    T = VB['sim/targets'],
    skilled = T.MADE.get('cookpot').skilled,
    // a household of the largest village
    v = st.villages.reduce((x, y) => (y.farmsteads.length > x.farmsteads.length ? y : x)).id,
    asker = st.households[st.farmsteads[st.villages[v].farmsteads[0]].household],
    near = st.villages[v].farmsteads
      .map((id) => st.farmsteads[id].household)
      .filter((id) => id !== null && id !== asker.id)
      .map((id) => st.households[id]);
  const dig = (h, clay) =>
    (h.digAt = { house: st.farmsteads[h.farmstead].house, year: 0, clay, bogOre: -1, peat: -1, far: false });
  for (const h of st.liveHouseholds.map((id) => st.households[id])) if (h.farmstead !== null) dig(h, -1);
  for (const h of near) dig(h, 0);
  st.asks = { open: {}, tally: {} };
  dig(asker, -1);
  Stores.take(st, asker, 'cookpot', Stores.heldOf(asker, 'cookpot'), 'plot');
  A.review(st, asker);
  const a = st.asks.open.cookpot[0],
    able = near.filter((h) => A.roomOf(st, h, 'cookpot') > 0),
    rank = able.sort((x, y) => skilled(st, y) - skilled(st, x));
  check(able.length >= 2, 'the village has two makers or more');
  check(
    skilled(st, st.households[a.maker]) === skilled(st, rank[0]),
    'the order goes to the most skilled maker with room',
  );
  // that maker full: the next best (another household's order fills its room)
  const top = st.households[a.maker],
    left = rank.filter((h) => h !== top);
  st.asks.open.cookpot = [{ ...a, household: left[0].id, n: A.roomOf(st, top, 'cookpot') }];
  A.review(st, asker);
  const b = st.asks.open.cookpot.find((x) => x.household === asker.id);
  check(b && b.maker !== top.id, 'a full maker takes no more orders');
  check(
    b && b.maker !== null && skilled(st, st.households[b.maker]) === skilled(st, left[0]),
    'the next best takes the order',
  );
  st.asks = { open: {}, tally: {} };
  for (const h of st.liveHouseholds) delete st.households[h].digAt;
}
// a pot keeps its potter's grade from hand to hand, and its price follows it (VB-2223): a dealer packs its best, the taker brings it home
{
  const Fair = VB['sim/fair'],
    M = VB['sim/targets'].MADE.get('cookpot'),
    [a, b] = st.liveHouseholds.map((id) => st.households[id]).filter((h) => h.farmstead !== null),
    grown = (h) => h.members.find((id) => st.pawns[id].alive && VB['sim/ages'].ofAge(st, st.pawns[id])),
    p = grown(a),
    q = grown(b);
  a.cookpots = [1, 1, 0, 1, 0];
  b.cookpots = [0, 0, 0, 0, 0];
  const x = Fair.packLot(st, a, 'cookpot');
  check(x.grade === 3 && a.cookpots.join() === '1,1,0,0,0', 'the best is packed, with its grade');
  st.fair = st.fair || { loads: [], fairs: [], goods: {} };
  st.pawns[p].load = { household: a.id, until: st.t, lots: [x, { good: 'cookpot', n: 1, grade: 0 }], cap: 70 };
  st.pawns[q].load = null;
  const got = Fair.handTo(st, p, q, 'cookpot', 1);
  check(got.length === 1 && got[0].grade === 3, 'the best is handed over first');
  for (const l of st.pawns[q].load.lots) Fair.unpackLot(st, b, l);
  check(b.cookpots.join() === '0,0,0,1,0', 'it comes home of the grade it was made');
  b.cookpot = null;
  check(P.potInUse(st, b).grade === 3 && Stores.heldOf(b, 'cookpot') === 0, 'and is cooked in as such');
  check(M.gradeWorth(3) === COOKPOT.grades[3] && M.gradeWorth(1) === 1, 'its price follows how long it lasts');
  st.pawns[p].load = st.pawns[q].load = null;
  st.fair.loads = st.fair.loads.filter((id) => id !== q);
  st.fair.goods = {}; // the test's pots were packed by hand: the fair's count starts anew
}
// over a game year a household's pot breaks about once (its life is a game year on average)
check(Math.abs(COOKPOT.life - YEAR) < 1e-9, 'a clay pot lasts a game year on average');
check(checkState(st).length === 0, 'the state holds: ' + checkState(st).slice(0, 3).join('; '));
if (failed) {
  console.error(`cookpot: ${failed} failed`);
  process.exit(1);
}
console.log('cookpot ok: pot in use, gamma lives by grade, spares, improvised cooking, firing shares');
