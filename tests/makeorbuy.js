// @suite integration
// Make or buy (VB-2219; Kim, 21 Dec 2026): a household with clay weighs the hours its own pots take, at its own worth of an hour and its
// own hand's skill, against the most skilled maker's price; where buying saves it enough it orders its spare and fires only when it has no
// pot at all. The price lies between the two households' costs, custom's worth the opening ask. Populous at seed 8 on the small island.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js');
const A = VB['sim/asks'],
  T = VB['sim/targets'],
  P = VB['sim/pottery'],
  Levies = VB['sim/levies'],
  Hands = VB['sim/hands'],
  Norms = VB['sim/norms'],
  Stores = VB['sim/stores'],
  { COOKPOT } = P,
  { YEAR, DAY, SEASON_DAYS, TICKS } = VB['sim/rules'];

// the price: custom's worth inside the range, moved into it outside, none where buying saves too little; one who cannot make pays custom
const ask = Norms.norm('worth', 'cookpot');
assert.strictEqual(A.priceOf('cookpot', 0, Infinity), ask, 'who cannot make it pays custom');
assert.strictEqual(A.priceOf('cookpot', ask + 1, Infinity), ask + 1, "but never less than the maker's cost");
assert.strictEqual(A.priceOf('cookpot', ask / 2, ask * 4), ask, "custom's worth between the two costs stands");
assert.strictEqual(A.priceOf('cookpot', 1, 2), 1.5, 'above the range it comes down to halfway');
assert.strictEqual(A.priceOf('cookpot', ask + 1, ask + 9), ask + 1, "below it, up to the maker's cost");
assert.strictEqual(A.priceOf('cookpot', 1, 1.05), null, 'a saving under the least gain: it makes its own');

const st = Sim.seed(island(8), 8, 'populous');
const v = st.villages.reduce((x, y) => (y.farmsteads.length > x.farmsteads.length ? y : x)),
  homes = v.farmsteads.map((id) => st.farmsteads[id]).filter((f) => f.household !== null),
  hh = st.households[homes[0].household],
  master = st.households[homes[1].household];
for (const id of st.liveHouseholds) {
  const h = st.households[id];
  if (h.farmstead === null) continue;
  const clay = h === hh || h === master ? st.farmsteads[h.farmstead].house : -1; // lint-allow: owner a test lays the clay
  h.digAt = {
    house: st.farmsteads[h.farmstead].house,
    year: 0,
    clay,
    'ore/bog': -1,
    'ore/iron': -1,
    peat: -1,
    far: false,
  };
}
const plan = st.plans.households.get(hh.id);
const skill = (h, n) => {
  for (const id of h.members) (st.pawns[id].skills ||= {}).pottery = { level: n, at: st.t }; // lint-allow: owner a test sets the skill
};
const at = (day) => {
  st.t = day * DAY + 10; // lint-allow: owner a test sets the clock
  st.tick = Math.round(st.t * TICKS); // lint-allow: owner a test sets the clock
};
const fresh = (day) => {
  at(day);
  st.asks = { open: {}, tally: {} };
  plan.bought = null;
  P.potInUse(st, hh);
  hh.cookpot = { kind: 'clay', grade: 1, end: st.t + 4 * YEAR };
  Stores.take(st, hh, 'cookpot', Stores.heldOf(hh, 'cookpot'), 'plot');
};
// an hour is worth the land's yield to a household short of hands this season, the customary wage to one that is not
plan.fit = { at: 'x', short: 0, week: 0 };
const idle = Levies.hourWorth(st, hh);
plan.fit.short = 10;
assert(
  Levies.hourWorth(st, hh) > idle && Levies.hourWorth(st, hh) === Hands.landRate(),
  'short of hands, an hour is worth more',
);
plan.fit.short = 0;

// alike in skill and hours: it fires its own
skill(hh, 0);
skill(master, 0);
fresh(5 + SEASON_DAYS);
A.review(st, hh);
assert(
  !A.buys(st, hh, 'cookpot') && !A.openOf(st, 'cookpot').length,
  'no better maker: it makes its own and asks nobody',
);
assert.strictEqual(T.target(st, hh, 'cookpot'), 1 + COOKPOT.spare, 'up to its need');

// a skilled neighbour: it orders its spare of it, though it has clay, and fires only for want of any pot
skill(master, 1);
fresh(5 + 4 * SEASON_DAYS);
A.review(st, hh);
assert(!A.buys(st, hh, 'cookpot'), 'in spring, most of a year before the gathering, it makes its own');
fresh(5 + 5 * SEASON_DAYS);
const own = A.costOf(st, hh, 'cookpot'),
  cost = A.costOf(st, master, 'cookpot');
assert(cost < own, "a skilled hand's pot costs less for what it lasts");
A.review(st, hh);
const [a] = A.openOf(st, 'cookpot');
assert(
  A.buys(st, hh, 'cookpot') && a && a.maker === master.id && a.n === COOKPOT.spare,
  'clay at its door, it buys its spare',
);
assert(a.price > cost && a.price < own, `a price between the two costs (${cost} < ${a.price} < ${own})`);
assert.strictEqual(T.target(st, hh, 'cookpot'), 1, 'and fires only what it cannot wait for');
assert.strictEqual(P.potsToFire(st, hh), 0, 'none while a pot is in use');
hh.cookpot = null;
assert.strictEqual(P.potsToFire(st, hh), 1, 'one when it has none');

// the maker of an order makes its own; it weighs once a season
A.review(st, master);
assert(!A.buys(st, master, 'cookpot'), 'the maker buys none');
const weighed = VB.count.makeOrBuy;
A.review(st, hh);
assert.strictEqual(VB.count.makeOrBuy, weighed, 'weighed once a season');
// an order unmet by the spring is withdrawn: it makes its own again
hh.cookpot = { kind: 'clay', grade: 1, end: st.t + 4 * YEAR };
at(5 + 8 * SEASON_DAYS);
A.review(st, hh);
assert(!A.openOf(st, 'cookpot').some((x) => x.household === hh.id), 'the order is withdrawn');
assert.strictEqual(T.target(st, hh, 'cookpot'), 1 + COOKPOT.spare, 'and it fires its spare');
// a head on its own commands decides itself
fresh(5 + 9 * SEASON_DAYS);
st.pawns[hh.holder].control = { auto: false, queue: [] }; // lint-allow: owner a test plays the head
A.review(st, hh);
assert(!A.buys(st, hh, 'cookpot'), 'a played head is not decided for');
console.log(
  `makeorbuy ok: own ${own.toFixed(2)}, maker ${cost.toFixed(2)}, agreed ${a.price.toFixed(2)} rations a sound pot`,
);
