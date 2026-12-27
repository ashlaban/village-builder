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
  // the spares it keeps (COOKPOT.spare: up to four pots, Kim 22 Dec 2026) beyond the one the round kept before
  for (const grade of [1, 3, ...Array(pots - 1 + KEEPS).fill(1)])
    Stores.put(st, maker, 'cookpot', 1, { kind: 'plot', grade });
  const open = buyers.map((b, i) => {
    P.potInUse(st, b);
    b.cookpot.end = lacks[i] === 2 ? st.t - 1 : st.t + 2 * YEAR; // lint-allow: owner a test breaks the pot
    P.potInUse(st, b);
    Stores.put(st, b, 'cookpot', KEEPS, { kind: 'plot', grade: 1 }); // the spares beyond the order's (up to four pots)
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
const KEEPS = P.COOKPOT.spare - 1; // the spares a head keeps beyond the one it kept before (up to four pots, Kim 22 Dec 2026)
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
{
  // the orders as the page shows them (VB-2267): what is ready of what is asked, its price, and what the making of more lacks
  const [g] = S.tradeView(st, maker);
  assert.deepStrictEqual([g.good, g.n, g.ready, g.lacks], ['cookpot', 4, 4, null], 'all ready');
  assert(
    g.pay > 0 && Math.abs(g.pay - g.orders.reduce((n, o) => n + o.pay, 0)) < 1e-9,
    'the price: the sum of the orders',
  );
  const ask = st.asks.open.cookpot[0];
  ask.price = 200;
  ask.made -= 10;
  const o = S.tradeView(st, maker)[0].orders.find((x) => x.household === near.id);
  assert.deepStrictEqual(
    [o.pay, o.waited, o.waited + o.left],
    [200, 10, YEAR],
    'at the price agreed, and how long it waited',
  );
  ask.n += 3;
  const more = S.tradeView(st, maker)[0];
  assert.deepStrictEqual([more.n, more.ready], [7, 4], 'three to make');
  assert(
    more.lacks.some((x) => x.good === 'clay' && x.have < x.need),
    'no clay at home: ' + JSON.stringify(more.lacks),
  );
  ask.n -= 3;
  ask.made += 10;
  delete ask.price;
}
const stops = [
  { household: near.id, pay: 'grain' },
  { household: mid.id, pay: 'debt' },
  { household: far.id, pay: 'gift' },
];
const T = S.saleTrip(st, maker, maker.holder, stops);
assert.deepStrictEqual(
  T.stops.map((s) => s.lots.map((x) => [x.n, x.grade])),
  [[[1, 3]], [[2, 1]], [[1, 1]]],
  'the first named gets the fine pot; the maker keeps its own and its spares',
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

{
  // the metal a buyer gives weighs on the seller's back: that much less grain
  const ask = st.asks.open.cookpot[0],
    { TRAVEL } = VB['sim/rules'];
  ask.price = 200;
  ask.metal = { good: 'metal/iron', n: 4, each: 1, brings: true };
  Stores.put(st, near, 'metal/iron', 4, 'plot');
  const [s] = S.saleTrip(st, maker, maker.holder, stops.slice(0, 1)).stops;
  assert.strictEqual(s.grain, TRAVEL.load - 4 * VB['sim/goods'].weightOf('metal/iron'), 'grain beside the four blooms');
  Stores.take(st, near, 'metal/iron', 4, 'plot');
  // and butter it pays with is in the forecast, that much less grain (sim/tender)
  const fed = maker.grain;
  maker.grain = { barley: 5000 };
  Stores.put(st, near, 'butter', 4, 'plot');
  delete ask.metal;
  ask.price = 20; // 40 for the fine pot
  const [p] = S.saleTrip(st, maker, maker.holder, stops.slice(0, 1)).stops;
  assert.deepStrictEqual(
    [p.ware, p.grain, p.debt, p.gift],
    [[{ good: 'butter', n: 4, worth: 6 }], 34, 0, 0],
    'butter, then grain',
  );
  Stores.take(st, near, 'butter', 4, 'plot');
  maker.grain = fed;
  delete ask.price;
  delete ask.metal;
}
assert.strictEqual(sell(st, maker, stops), true, 'the round is planned');
assert.strictEqual(S.salePlanOf(st, maker.id).due, Math.floor(st.t / DAY) * DAY + DAY + 6, 'for the next morning');
assert.strictEqual(P.potsHeld(st, maker), 6 + KEEPS, 'nothing leaves before the seller does');
assert.strictEqual(sell(st, maker, []), true, 'called off');
assert.strictEqual(S.salePlanOf(st, maker.id), undefined, 'no plan left');
assert.notStrictEqual(sell(st, maker, []), true, 'nothing to call off');
assert.strictEqual(sell(st, maker, stops), true, 'planned again');
attach(st, maker.holder).auto = attach(st, mid.holder).auto = true;
Asks.fetchOrders(st, mid);
assert.strictEqual(VB.count.ordersFetched || 0, 0, 'a buyer the maker is to see waits for it');
attach(st, maker.holder).auto = attach(st, mid.holder).auto = false;

for (let i = 0; i < 30 && !S.saleOutOf(st, maker.id); i++) Sim.advance(st, 1);
assert.strictEqual(P.potsHeld(st, maker), 2 + KEEPS - 1, "the ordered pots are out, and a spare in the seller's pack");
assert.ok(
  st.away.some((j) => j.pawn === maker.holder && j.pot && j.pot.good === 'cookpot'),
  'the seller cooks on the road in it',
);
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
  [2 + KEEPS, 2 + KEEPS, 2 + KEEPS],
  'every buyer has its pots',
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
VB['sim/lifecycle'].killPawn(few.st, who, 'illness');
const laid = few.st.lying.filter(
  (l) => l.kind === 'leftGoods' && l.of.good === 'cookpot' && l.owner.id === few.maker.id,
);
assert.strictEqual(
  laid.reduce((n, l) => n + l.n, 0),
  2,
  'what it carried lies on the road, its household’s',
);
// a hand of its household fetches the pots home, each of the grade it was (Kim, 25 Dec 2026)
const grades = laid.map((l) => l.of.grade).sort(),
  potsOf = (g) => Stores.gradeHeld(few.maker, 'cookpot', g),
  had = grades.map(potsOf);
assert(
  grades.every((g) => g !== undefined),
  'the pots lie with their grade',
);
attach(few.st, few.st.households[few.maker.id].holder).auto = true;
const lies = () => (few.st.lying || []).some((l) => l.kind === 'leftGoods' && l.owner.id === few.maker.id),
  borne = () => few.st.agents.some((a) => a.job?.kind === 'leftGoods' && a.hand);
for (let i = 0; i < 192 && (lies() || borne()); i++) Sim.advance(few.st, 0.5);
assert(!lies() && !borne(), 'the pots are fetched');
grades.forEach((g, i) => assert(potsOf(g) > had[i], `a pot of grade ${g} is home: ${had[i]} before, ${potsOf(g)} now`));
assert.deepStrictEqual(checkState(few.st), [], 'invariants, the pots home');
assert(
  Asks.ordersOf(few.st, few.maker).some((o) => o.ask.household === few.buyers[1].id),
  'the order it was bringing stands',
);

// a maker not played weighs a round of its own (Kim, 27 Nov 2026: whatever a player can do, a pawn can): the doors worth their walk are on
// it, one that is not is left out; none is planned by a head on its own commands, for less than the walk is worth, or while one is planned
const own = setting([1, 1, 1], 3),
  planned = () => (S.salePlanOf(own.st, own.maker.id) || { stops: [] }).stops.map((s) => s.household),
  asks = own.st.asks.open.cookpot;
for (const b of own.buyers) Stores.put(own.st, b, 'grain', 400, { kind: 'plot' }, { barley: 400 });
S.ownRound(own.st, own.maker);
assert.deepStrictEqual(planned(), [], 'a head on its own commands decides itself');
attach(own.st, own.maker.holder).auto = true;
for (const a of asks) a.price = 0.01;
S.ownRound(own.st, own.maker);
assert.deepStrictEqual(planned(), [], 'not for less than the walk is worth');
asks[0].price = asks[1].price = 12;
// orders still to be made that pay well keep it at its work
const plan = own.st.plans.households.get(own.maker.id),
  placed = plan.placed;
plan.placed = { year: 0, goods: { cookpot: 50 }, pay: { cookpot: 5000 }, heard: 3 }; // lint-allow: owner a test places orders
S.ownRound(own.st, own.maker);
assert.deepStrictEqual(planned(), [], 'not while its hours pay more at the kiln');
plan.placed = placed; // lint-allow: owner a test takes them back
S.ownRound(own.st, own.maker);
assert.deepStrictEqual([...planned()].sort(), [own.buyers[0].id, own.buyers[1].id].sort(), 'the doors worth the walk');
for (const a of asks) a.price = 100;
S.ownRound(own.st, own.maker);
assert.strictEqual(planned().length, 2, 'one round at a time');
assert.strictEqual(
  command(own.st, {
    actor: own.maker.holder,
    verb: 'sell',
    target: own.maker.holder,
    args: { stops: [] },
    source: 'player',
  }),
  true,
);
S.ownRound(own.st, own.maker);
assert.strictEqual(planned().length, 3, 'the far door too, where it pays');
steady(own.st);
// ---- the round as a journey of the plan (sim/journeyplan; Kim, 25 Dec 2026): a dated task with its goer named, which waits up to four days
// for a goer who is away, is told when it is called off, may be moved, given to another or removed like any task, and keeps its goer from
// other errands ----
const J = VB['sim/journeyplan'],
  Steps = VB['sim/steps'],
  { fetcherOf } = VB['sim/gifts'];
const today = (s) => Math.floor(s.t / DAY),
  offs = (s) => s.record.filter((e) => e.kind === 'journeyOff'),
  plans = (g, op, args) =>
    command(g.st, {
      actor: g.maker.holder,
      verb: 'plan',
      target: { type: 'household', id: g.maker.id },
      args: { op, ...args },
      source: 'player',
    });
// a round of its head's planned in a fresh setting, with `who` going
function plannedRound(pick = (m) => m.holder) {
  const g = setting([1], 2);
  g.who = pick(g.maker, g.st);
  assert.strictEqual(sell(g.st, g.maker, [{ household: g.buyers[0].id, pay: 'gift' }], g.who), true, 'planned');
  g.task = () => Steps.householdTasks(g.st, g.maker.id, false)?.steps.find((s) => s.what.goal.kind === 'sell');
  // the clock on to 5:00 of the day `n` days on, and past that morning
  g.pass = (n) => {
    const to = (today(g.st) + n) * DAY + 7;
    while (g.st.t < to) Sim.advance(g.st, 1);
  };
  return g;
}
{
  const g = plannedRound(),
    s = g.task();
  assert(s && s.from === today(g.st) + 1 && s.who[0] === g.who, 'a dated task of the plan, its goer named');
  assert.notStrictEqual(fetcherOf(g.st, g.maker), g.who, 'it goes on no other errand before it');
  assert.strictEqual(J.heldForJourney(g.st, g.who), true, 'held for it');
  const i = Steps.householdTasks(g.st, g.maker.id, false).steps.indexOf(s);
  assert.strictEqual(plans(g, 'date', { i, from: today(g.st) + 3 }), true, 'moved, as any task');
  assert.strictEqual(J.heldForJourney(g.st, g.who), false, 'and free until then');
  g.pass(1);
  assert(g.task() && !g.maker.sold, 'not on the first morning');
  g.pass(2);
  assert(
    !g.task() && g.maker.sold && g.maker.sold.out === today(g.st) * DAY + 6,
    'out at 6:00 of the day it was moved to',
  );
  steady(g.st);
}
{
  const g = plannedRound(),
    i = Steps.householdTasks(g.st, g.maker.id, false).steps.indexOf(g.task());
  assert.strictEqual(plans(g, 'remove', { i }), true, 'removed, as any task');
  assert.strictEqual(S.salePlanOf(g.st, g.maker.id), undefined, 'called off');
}
{
  const g = plannedRound(),
    a = g.st.agents[g.who];
  a.away = -1; // lint-allow: owner a test sends the goer away: only journeysDue is asked, nothing else runs
  for (let d = 1; d <= J.JOURNEY.wait; d++) {
    g.st.t = (today(g.st) + 1) * DAY + 6; // lint-allow: owner a test sets the clock
    J.journeysDue(g.st);
    assert(g.task() && !offs(g.st).length, `it waits on morning ${d}`);
  }
  g.st.t += DAY; // lint-allow: owner a test sets the clock
  J.journeysDue(g.st);
  assert(!g.task(), 'called off after four days');
  assert.match(offs(g.st)[0].text, /sold nothing: away from home for 4 days/, 'and told');
  assert.strictEqual(offs(g.st)[0].pawn, g.who, 'in its goer’s life');
}
{
  const g = plannedRound((m, st) => S.sellersOf(st, m).find((id) => id !== m.holder));
  g.st.pawns[g.who].household = g.buyers[0].id; // lint-allow: owner a test moves the goer out: only journeysDue is asked
  g.st.t = (today(g.st) + 1) * DAY + 6; // lint-allow: owner a test sets the clock
  J.journeysDue(g.st);
  assert(!g.task(), 'called off: its goer has moved');
  assert.strictEqual(offs(g.st)[0].pawn, g.maker.holder, 'told in the head’s life');
}
{
  // its day far off, the goer dies: called off within the hour, not on the day
  const g = plannedRound((m, st) => S.sellersOf(st, m).find((id) => id !== m.holder)),
    i = Steps.householdTasks(g.st, g.maker.id, false).steps.indexOf(g.task());
  assert.strictEqual(plans(g, 'date', { i, from: today(g.st) + 9 }), true, 'moved nine days on');
  VB['sim/lifecycle'].killPawn(g.st, g.who, 'illness');
  steady(g.st);
  Sim.advance(g.st, 1);
  assert(!g.task(), 'called off at once');
  assert.match(offs(g.st)[0].text, /has died/, 'and told why');
}
console.log('selling ok: three buyers on one round, paying in grain, debt and goodwill');
