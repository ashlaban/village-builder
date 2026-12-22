// @suite integration
// VB-2224: a maker's round with ordered goods (sim/selling; Kim, 22 Dec 2026). On a tiny world of two villages: a head plans a round to
// three buyers, one paying in grain, one on credit, one with goodwill for a gift; it sets out the next morning with what is ready, those
// named first served first; at each door the pots change hands and are paid for; the grain comes home in the seller's hands and the round
// is told. A plan is refused where nothing is ready, and called off by naming no buyers. Goods out on a round are not made or fetched
// again. A seller who dies on the way leaves what it carries where it fell. Invariants hold.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { YEAR, DAY, TICKS } = VB['sim/rules'];
const S = VB['sim/selling'],
  P = VB['sim/pottery'],
  Asks = VB['sim/asks'],
  { command, attach } = VB['sim/controller'],
  Stores = VB['sim/stores'],
  Obligations = VB['sim/obligations'];

// A maker with a pot in use, its spare and `pots` made to order (one fine), and an order of `lacks[i]` pots from each of the others
function setting(lacks, pots) {
  const st = tinyState(
    tinyWorld(Array.from({ length: 14 }, () => '.'.repeat(70))),
    [
      { at: [6, 8], farms: 3, sizes: [6, 5, 5] },
      { at: [40, 8], farms: 2, sizes: [6, 5] },
    ],
    { seed: 4 },
  );
  st.t = YEAR + 5 * DAY + 10; // lint-allow: owner a test sets the clock
  st.tick = Math.round(st.t * TICKS); // lint-allow: owner a test sets the clock
  const maker = st.households[0],
    buyers = st.households.slice(1, 1 + lacks.length);
  Stores.put(st, maker, 'grain', 400, { kind: 'plot' }, { barley: 400 });
  P.potInUse(st, maker);
  for (const grade of [1, 3, ...Array(pots - 1).fill(1)]) Stores.put(st, maker, 'cookpot', 1, { kind: 'plot', grade });
  const open = buyers.map((b, i) => {
    P.potInUse(st, b);
    b.cookpot.end = lacks[i] === 2 ? st.t - 1 : st.t + 2 * YEAR; // lint-allow: owner a test breaks the pot
    P.potInUse(st, b);
    return {
      household: b.id,
      n: lacks[i],
      made: st.t,
      basis: 'swap',
      maker: maker.id,
      sought: Math.floor(st.t / (YEAR / 4)),
    };
  });
  st.asks = { open: { cookpot: open }, tally: { cookpot: { asked: open.length, met: 0, lapsed: 0 } } }; // lint-allow: owner a test places the orders
  for (const h of [maker, ...buyers]) attach(st, h.holder).auto = false;
  VB.resetCounts();
  return { st, maker, buyers };
}
const sell = (st, maker, stops, who = maker.holder) =>
  command(st, { actor: maker.holder, verb: 'sell', target: who, args: { stops }, source: 'player' });
const steady = (st) => {
  Sim.refreshRoles(st);
  assert.deepStrictEqual(checkState(st).slice(0, 3), [], 'invariants');
};

const { st, maker, buyers } = setting([1, 2, 1], 4),
  [near, mid, far] = buyers;
Stores.put(st, near, 'grain', 400, { kind: 'plot' }, { barley: 400 });
Stores.put(st, far, 'grain', 400, { kind: 'plot' }, { barley: 400 });
assert.deepStrictEqual([...S.buyersOf(st, maker)].sort(), [near.id, mid.id, far.id].sort(), 'its buyers');
const stops = [
  { household: near.id, pay: 'grain' },
  { household: mid.id, pay: 'debt' },
  { household: far.id, pay: 'gift' },
];
const T = S.saleTrip(st, maker, maker.holder, stops);
assert.deepStrictEqual(
  T.stops.map((s) => s.lots.map((x) => [x.n, x.grade])),
  [[[1, 3]], [[2, 1]], [[1, 1]]],
  'the first named gets the fine pot; the maker keeps two',
);
assert(
  T.hours > 0 && T.days >= 1 && T.load === 12,
  'hours, days and load: ' + JSON.stringify([T.hours, T.days, T.load]),
);
assert(T.grain > 0 && T.debt > 0 && T.gift > 0, 'what it brings, each way');
const agreed = st.asks.open.cookpot[2];
agreed.price = 20;
assert.strictEqual(S.saleTrip(st, maker, maker.holder, stops).gift, 20, 'at the price agreed as it was ordered');
delete agreed.price;

assert.strictEqual(sell(st, maker, stops), true, 'the round is planned');
assert.strictEqual(S.salePlanOf(st, maker.id).due, Math.floor(st.t / DAY) * DAY + DAY + 6, 'for the next morning');
assert.strictEqual(P.potsHeld(st, maker), 6, 'nothing leaves before the seller does');
assert.strictEqual(sell(st, maker, []), true, 'called off');
assert.strictEqual(S.salePlanOf(st, maker.id), undefined, 'no plan left');
assert.notStrictEqual(sell(st, maker, []), true, 'nothing to call off');
assert.strictEqual(sell(st, maker, stops), true, 'planned again');
attach(st, maker.holder).auto = attach(st, mid.holder).auto = true;
Asks.fetchOrders(st, mid);
assert.strictEqual(VB.count.ordersFetched || 0, 0, 'a buyer the maker is to see waits for it');
attach(st, maker.holder).auto = attach(st, mid.holder).auto = false;

for (let i = 0; i < 30 && !S.saleOutOf(st, maker.id); i++) Sim.advance(st, 1);
assert.strictEqual(P.potsHeld(st, maker), 2, 'the ordered pots are out');
assert.strictEqual(S.salePlanOf(st, maker.id), undefined, 'the plan is under way');
assert.strictEqual(Asks.ordersOf(st, maker).length, 3, 'nothing is handed over before the seller is there');
steady(st);
assert.notStrictEqual(sell(st, maker, stops), true, 'one round at a time');
let hands = 0;
for (let i = 0; i < 24 * 12 && S.saleOutOf(st, maker.id); i++) {
  Sim.advance(st, 1);
  const j = S.saleOutOf(st, maker.id);
  if (j) hands = Math.max(hands, j.sell.grain);
}
steady(st);
const got = maker.sold;
assert(got && got.done.length === 3 && !got.unsold.length, 'home, all sold: ' + JSON.stringify(got));
assert(hands > 0 && Math.abs(hands - got.done[0].grain) < 1e-6, 'the grain is in the seller’s hands on the way');
assert(got.done[0].grain > 0 && !got.done[0].debt && !got.done[0].gift, 'the first paid in grain');
assert(got.done[1].debt > 0 && !got.done[1].grain, 'the second owes');
assert(got.done[2].gift > 0 && !got.done[2].debt && !got.done[2].grain, 'the third was given it');
assert.strictEqual(
  Obligations.due(st, { type: 'household', id: mid.id }, 'debtor', 'loan').length,
  1,
  'the debt is a loan',
);
assert.deepStrictEqual([Asks.ordersOf(st, maker).length, st.asks.tally.cookpot.met], [0, 3], 'the orders are met');
assert.deepStrictEqual(
  buyers.map((b) => P.potsHeld(st, b)),
  [2, 2, 2],
  'every buyer has its two pots',
);
assert.strictEqual(
  near.cookpots ? near.cookpots[3] + (near.cookpot.grade === 3) : 0,
  1,
  'the fine pot keeps its grade',
);
assert(VB.count.saleRounds === 1 && VB.count.saleStops === 3, 'counted');

// too few pots: the first named is served; the other's stop is refused; and none at all is no round
const few = setting([2, 2], 2);
const both = few.buyers.map((b) => ({ household: b.id, pay: 'grain' }));
assert.match(String(sell(few.st, few.maker, both)), /nothing ordered is ready/, 'nothing left for the second');
assert.strictEqual(sell(few.st, few.maker, both.slice(1)), true, 'the maker chooses whom to serve');
assert.notStrictEqual(
  sell(few.st, few.maker, both.slice(1), few.buyers[0].holder),
  true,
  'nobody of another house is sent',
);

// a seller who dies on the way: the pots lie where it fell, its household's
for (let i = 0; i < 30 && !S.saleOutOf(few.st, few.maker.id); i++) Sim.advance(few.st, 1);
const who = S.saleOutOf(few.st, few.maker.id).pawn;
VB['sim/events'].emit(few.st, 'stillAway', few.st.agents[who]);
const laid = few.st.lying.filter((l) => l.kind === 'cookpot' && l.owner.id === few.maker.id);
assert.strictEqual(
  laid.reduce((n, l) => n + l.n, 0),
  2,
  'what it carried lies on the road, its household’s',
);
assert(
  Asks.ordersOf(few.st, few.maker).some((o) => o.ask.household === few.buyers[1].id),
  'the order it was bringing stands',
);
console.log('selling ok: three buyers on one round, paying in grain, debt and goodwill');
