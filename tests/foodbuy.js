// @suite integration
// Grain bought by a household short of the year ahead (sim/foodbuy; Kim, 13 Dec 2026, "Buying food against working the land"). On a
// tiny world of one village and a farm a short walk off: a short head asks a neighbour that holds more than two years' food, pays with
// goods it can spare and with days of work, and one of its household carries the goods out and the grain home; the days are owed from
// the taking up of the grain, called in as an outer levy. A seller without two years' food sells nothing; the terms offered are checked;
// a trip that never takes the grain up owes nothing; a head played by hand is not made to buy. Invariants hold.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { YEAR, DAY, TICKS } = VB['sim/rules'],
  { OUTER } = VB['sim/days'];
const Food = VB['sim/foodbuy'],
  Stores = VB['sim/stores'],
  Obligations = VB['sim/obligations'],
  { issue } = VB['sim/commands'];

// The world anew in spring: household `short` with a fifth of its grain and `tar` barrels of tar, its neighbour with `more` grain
function setting({ tar = 4, more = 1500 } = {}) {
  const st = tinyState(
    tinyWorld(Array.from({ length: 14 }, () => '.'.repeat(40))),
    [{ at: [6, 8], farms: 2, sizes: [5, 5] }],
    { seed: 4 },
  );
  st.t = YEAR + 5 * DAY + 10; // lint-allow: owner a test sets the clock
  st.tick = Math.round(st.t * TICKS); // lint-allow: owner a test sets the clock
  const [buyer, seller] = st.households;
  Stores.take(st, buyer, 'grain', Stores.grainOf(buyer) * 0.8, 'away');
  if (more) Stores.put(st, seller, 'grain', more, { kind: 'plot' }, { barley: more });
  if (tar) Stores.put(st, buyer, 'tar', tar, 'away');
  VB['sim/forsale'].countAll(st); // what each has to spare, as the night's planning begins
  VB.resetCounts();
  return { st, buyer, seller };
}
const daysOwed = (st, hh) =>
  Obligations.due(st, { type: 'household', id: hh.id }, 'debtor', 'days').filter((o) => o.source === 'debt');
const fetching = (st, hh) => st.away.find((j) => j.why === 'fetch' && j.gift && j.gift.to === hh.id);
const offer = (s, n, lots, days) =>
  issue(s.st, {
    actor: s.buyer.holder,
    verb: 'offer',
    target: s.seller.holder,
    args: { basis: 'food', wants: { good: 'grain', n }, gives: { lots, days } },
    source: 'player',
  });
const sound = (st, when) => {
  Sim.refreshRoles(st);
  assert.deepStrictEqual(checkState(st).slice(0, 3), [], `invariants ${when}`);
};

// ---- a short household buys, with goods first and then days ----
const { st, buyer, seller } = setting(),
  g0 = [Stores.grainOf(buyer), Stores.grainOf(seller)],
  t0 = [Stores.heldOf(buyer, 'tar'), Stores.heldOf(seller, 'tar')],
  short = Food.shortOf(st, buyer);
assert(short > Food.FOODBUY.least, `setup: the buyer is short (${short})`);
assert.strictEqual(Food.shortOf(st, seller), 0, 'the seller is not');
const buy = Food.bestBuy(st, buyer, short);
assert.strictEqual(buy.from, seller);
const tar = buy.price.lots.find((x) => x.good === 'tar').n;
assert(tar > 0 && buy.price.days > 0, `goods, and days of work for the rest (${JSON.stringify(buy.price)})`);
assert(Math.abs(buy.n - Food.priceOf(buy.price)) < 1e-9, 'as much grain as custom gives for the price');
assert.strictEqual(Food.buyFood(st, buyer), true, 'the head asks, and the seller sells');
assert.strictEqual(Stores.heldOf(buyer, 'tar'), t0[0] - tar, 'the tar is on its way');
assert.strictEqual(Stores.heldOf(seller, 'tar'), t0[1], 'nothing teleports: not at the seller yet');
assert.strictEqual(Stores.grainOf(buyer), g0[0], 'nor the grain at the buyer');
assert.strictEqual(daysOwed(st, buyer).length, 0, 'no day is owed before the grain is taken up');
assert(fetching(st, buyer), 'one of the household is on its way');
assert.match(
  offer({ st, buyer, seller }, 12, [], 4),
  /out to fetch/,
  'one trip at a time: goods agreed now cannot reach one already on his way',
);
for (let i = 0; i < 48 && fetching(st, buyer); i++) Sim.advance(st, 0.5);
assert.strictEqual(VB.count.foodBought, 1);
const sold = (hh, good) => hh.ledger.filter((e) => e.kind === 'sale' && e.good === good).reduce((n, e) => n + e.n, 0);
assert(Math.abs(sold(buyer, 'grain') - buy.n) < 1e-6, `the grain is home (${sold(buyer, 'grain')})`);
assert(Math.abs(sold(seller, 'grain') + buy.n) < 1e-6, `and gone from the seller (${sold(seller, 'grain')})`);
assert.strictEqual(Stores.heldOf(seller, 'tar'), t0[1] + tar, 'the tar is at the seller');
const [levy] = daysOwed(st, buyer);
assert.deepStrictEqual(
  [levy.creditor, levy.owes.days, levy.debt],
  [{ type: 'household', id: seller.id }, buy.price.days, undefined],
  'the days are owed to the seller',
);
sound(st, 'after the purchase');

// ---- the days are worked as their creditor has work for them, and what is left at the year's end is still owed ----
const known = new Set(daysOwed(st, buyer).map((o) => o.id));
for (let i = 0; i < 60 && Obligations.isLive(levy); i++) Sim.advance(st, DAY);
assert(levy.delivered > 0, 'days are worked at the seller');
const left = buy.price.days - levy.delivered;
if (left > 1e-6)
  assert(
    daysOwed(st, buyer).some((o) => !known.has(o.id) && Math.abs(o.owes.days - left) < 1e-6),
    `the ${left} days unworked are laid again`,
  );

// ---- who sells: only what lies beyond two years' food ----
const poor = setting({ more: 0 });
assert.strictEqual(
  VB['sim/spare'].spare(poor.st, poor.seller, 'sell'),
  0,
  'the neighbour holds under two years of food',
);
assert.strictEqual(Food.bestBuy(poor.st, poor.buyer, 60), null, 'so nobody sells');

// ---- the terms offered are checked, and a good offer from a player is weighed like any other ----
const s = setting();
assert.match(offer(s, 60, [{ good: 'tar', n: 1 }], 0), /custom/, 'grain for less than custom asks');
assert.match(offer(s, 30, [{ good: 'tar', n: 40 }], 0), /holds no/, 'goods the buyer does not hold');
assert.match(offer(s, 10, [{ good: 'butter', n: 10 }], 0), /buys no food/, 'food is not paid for with food');
assert.match(offer(s, 60, [], 20 * OUTER.worth), /too many days/, 'more days than its grown members may owe');
assert.strictEqual(offer(s, 4 * OUTER.worth, [], 4), true, 'four days of work for twelve rations');
assert(fetching(s.st, s.buyer), 'and it is fetched');

// ---- a trip cut off before the grain is taken up: the goods are the buyer's again, the grain the seller's, no day owed ----
const cut = setting(),
  before = [Stores.heldOf(cut.buyer, 'tar'), Stores.grainOf(cut.seller)];
assert.strictEqual(Food.buyFood(cut.st, cut.buyer), true);
assert(Stores.heldOf(cut.buyer, 'tar') < before[0] && Stores.grainOf(cut.seller) < before[1], 'both on their way');
VB['sim/lifecycle'].killPawn(cut.st, fetching(cut.st, cut.buyer).pawn);
for (let i = 0; i < 4; i++) Sim.advance(cut.st, 0.5);
assert.strictEqual(Stores.heldOf(cut.buyer, 'tar'), before[0], 'the tar is back');
assert(
  Math.abs(Stores.grainOf(cut.seller) - before[1]) < 5,
  `the grain too, but for a meal (${Stores.grainOf(cut.seller)})`,
);
assert.deepStrictEqual([VB.count.foodBought || 0, daysOwed(cut.st, cut.buyer).length], [0, 0], 'nothing is owed');
sound(cut.st, 'after the trip cut off');

// ---- a head played by hand buys for itself, by the offer above ----
const own = setting();
own.st.pawns[own.buyer.holder].control = { auto: false, queue: [] }; // lint-allow: owner a test plays the buyer by hand
assert.strictEqual(Food.buyFood(own.st, own.buyer), false, 'a played head is not made to buy');
console.log('foodbuy: ok');
