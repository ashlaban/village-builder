// @suite integration
// VB-2224: an order fetched on any day (sim/asks fetchOrders; Kim, 22 Dec 2026). On a tiny world of two villages a day's walk and more
// apart: a household with no cooking pot fetches the pots it ordered as soon as its maker has them, when what they save until the
// gathering is worth the hours of the walk; the pots leave the maker at once, are paid for by grade, and come home in a member's hands
// with their grade kept; a household that lacks only its spare, or with the gathering near, stays at home; nor is a played household's
// order fetched for it. Invariants hold.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { YEAR, DAY, TICKS } = VB['sim/rules'];
const Asks = VB['sim/asks'],
  P = VB['sim/pottery'],
  Stores = VB['sim/stores'];

// The world anew at an hour of the year: a maker with a pot in use, its spare and two pots made to order (one fine, one shoddy), and an
// asker in village `v` with `lacks` pots, its order made of the maker
function setting(v, lacks, hour) {
  const st = tinyState(
    tinyWorld(Array.from({ length: 14 }, () => '.'.repeat(70))),
    [
      { at: [6, 8], farms: 2, sizes: [6, 5] },
      { at: [62, 8], farms: 2, sizes: [6, 5] },
    ],
    { seed: 4 },
  );
  st.t = hour; // lint-allow: owner a test sets the clock
  st.tick = Math.round(hour * TICKS); // lint-allow: owner a test sets the clock
  const of = (i) => st.households.filter((h) => st.farmsteads[h.farmstead].village === st.villages[i].id);
  const maker = of(0)[0],
    asker = of(v).find((h) => h !== maker);
  P.potInUse(st, maker);
  // its spares (up to four pots, Kim 22 Dec 2026) and the two made to order
  for (const grade of [...Array(P.COOKPOT.spare).fill(1), 3, 0])
    Stores.put(st, maker, 'cookpot', 1, { kind: 'plot', grade });
  P.potInUse(st, asker);
  asker.cookpot.end = lacks === 2 ? st.t - 1 : st.t + 2 * YEAR; // lint-allow: owner a test breaks the pot
  P.potInUse(st, asker);
  const ask = { household: asker.id, n: lacks, made: st.t, basis: 'swap', maker: maker.id, sought: 0 };
  st.asks = { open: { cookpot: [ask] }, tally: { cookpot: { asked: 1, met: 0, lapsed: 0 } } }; // lint-allow: owner a test places the order
  VB.resetCounts();
  return { st, maker, asker, ask };
}
const spring = YEAR + 5 * DAY + 10; // the gathering most of a year off

// a household with no pot: fetched, across the road between the villages
const { st, maker, asker, ask } = setting(1, 2, spring);
assert(P.improvised(st, asker), 'the asker cooks improvised');
assert(Asks.fetchGain(st, asker, maker, [['cookpot', ask, 2]]) > 0, 'the pots are worth the walk');
Asks.fetchOrders(st, asker);
assert.strictEqual(VB.count.ordersFetched, 1, 'the order is fetched');
// one hold from the order's hand-over until it is bought (Kim, 23 Dec 2026): the two lie in the maker's store, held for the asker
assert.strictEqual(
  P.potsHeld(st, maker),
  3 + P.COOKPOT.spare,
  "the ordered pots stay in the maker's store until taken up",
);
assert.strictEqual(VB['sim/targets'].heldFor(st, maker, 'cookpot'), 2, 'held for the asker');
assert.strictEqual(Stores.heldOf(asker, 'cookpot'), 0, 'nothing teleports: the pots are not home yet');
assert.deepStrictEqual([st.asks.open.cookpot.length, st.asks.tally.cookpot.met], [0, 1], 'the order is met');
const stay = st.away.find((j) => j.why === 'fetch' && j.gift && j.gift.to === asker.id);
assert(stay, 'a member of the asker is on its way');
assert.deepStrictEqual(
  stay.gift.stops.map((s) => [s.good, s.as, s.grade]),
  [
    ['cookpot', 'sale', 3],
    ['cookpot', 'sale', 1],
  ],
  'the best pieces first, each with its grade',
);
for (let i = 0; i < 10 && P.potsHeld(st, asker) < 2; i++) Sim.advance(st, DAY);
assert.strictEqual(P.potsHeld(st, asker), 2, 'both pots are home');
assert.strictEqual(P.potsHeld(st, maker), 1 + P.COOKPOT.spare, 'bought: the maker keeps its own and its spares');
assert.strictEqual(VB['sim/targets'].heldFor(st, maker, 'cookpot'), 0, 'the hold let go');
assert.strictEqual(asker.cookpot.grade, 3, "the fine pot in use, its potter's grade kept");
Sim.refreshRoles(st);
assert.deepStrictEqual(checkState(st).slice(0, 3), [], 'invariants');

// both sold meanwhile: the fetcher finds nothing, and walks home once with the fetch over, not once for each piece with empty hands (a
// founders run, seed 7, year 28: three tools ordered of one smith, a walk home and out again for each)
{
  const { st, maker, asker } = setting(1, 2, spring);
  Asks.fetchOrders(st, asker);
  const trip = st.away.find((j) => j.why === 'fetch' && j.gift && j.gift.to === asker.id),
    from = st.farmsteads[maker.farmstead].house;
  assert.strictEqual(trip.gift.stops.length, 2, 'two lots to fetch at one house');
  for (const [grade, n] of [
    [3, 1],
    [1, P.COOKPOT.spare],
  ])
    Stores.take(st, maker, 'cookpot', n, { kind: 'plot', grade });
  for (let i = 0; i < 20 * TICKS * 10 && trip.gift; i++) {
    assert(trip.to === from, 'on to the maker, and not home with stops left');
    Sim.advance(st, 1 / TICKS);
  }
  assert(trip.gift === null && trip.back, 'the fetch is over at the house, and it turns for home');
  Sim.refreshRoles(st);
  assert.deepStrictEqual(checkState(st).slice(0, 3), [], 'invariants with nothing to fetch');
}

// not worth the walk: only the spare lacks; or the gathering is days off
const fetches = (s) => {
  Asks.fetchOrders(s.st, s.asker);
  return VB.count.ordersFetched || 0;
};
assert.strictEqual(fetches(setting(1, 1, spring)), 0, 'a spare is not worth a long walk');
const [start] = VB['sim/gathering'].whenHeld(st, st.villages[0].id, 2);
assert.strictEqual(fetches(setting(1, 2, start - DAY + 10)), 0, 'with the gathering a day off it waits');
// a household played by hand fetches for itself
const own = setting(1, 2, spring);
own.st.pawns[own.asker.holder].control = { auto: false, queue: [] }; // lint-allow: owner a test plays the asker by hand
assert.strictEqual(fetches(own), 0, 'the played deals for itself');
// what is owed follows the price agreed when it was ordered (VB-2219), not custom's
const paid = (price) => {
  const s = setting(1, 2, spring);
  s.ask.price = price;
  Stores.put(s.st, s.asker, Stores.grainGood('barley'), 5000, 'harvest');
  const had = Stores.grainOf(s.asker);
  Asks.fetchOrders(s.st, s.asker);
  const j = s.st.away.find((x) => x.why === 'fetch'),
    pack = j.food / VB['sim/roadpots'].packRate(s.st, j); // the fetcher's food (cooked on the road), no part of the price
  return had - Stores.grainOf(s.asker) - pack;
};
const [cheap, dear] = [paid(1), paid(3)];
assert(cheap > 0 && Math.abs(dear - 3 * cheap) < 1e-6, `the price agreed is paid at the door (${cheap}, ${dear})`);
// a pot held at a maker's house whose household is no more: held, it never left the maker's store (one hold until bought, Kim, 23 Dec 2026),
// so the fetcher finds none to take up and nothing lies there
const gone = setting(1, 2, spring);
Asks.fetchOrders(gone.st, gone.asker);
const trip = gone.st.away.find((j) => j.why === 'fetch' && j.gift);
for (const x of trip.gift.stops) Object.assign(x, { from: null, village: 0 }); // as the stop of a household that is gone
for (let i = 0; i < 240 && trip.gift; i++) {
  gone.st.pawns[trip.pawn].health = 60; // lint-allow: owner a test tires the fetcher
  Sim.advance(gone.st, 1);
}
assert.deepStrictEqual(
  (gone.st.lying || []).filter((l) => l.kind === 'cookpot').map((l) => [l.n, l.owner.type]),
  [],
  'nothing is left lying: the held pot never left the store',
);
console.log('orderfetch ok: two pots fetched home with their grades');
