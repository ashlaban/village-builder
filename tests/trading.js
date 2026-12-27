// @suite integration
// The goods on the notice board (sim/trading, sim/board): a head sees what its neighbours sell and buys it by the offer the heads make each
// other; it sees what they want, and sells one of them what it has to spare, which that one orders and fetches. Played by hand or not, the
// same terms hold; a good nobody has is not for sale, and an order of a wish stands though the household lacks none.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { setAutoOff } = require('./lib/byhand.js')(VB);
const { YEAR, DAY, TICKS } = VB['sim/rules'];
const Board = VB['sim/board'],
  Food = VB['sim/foodbuy'],
  Woodsale = VB['sim/woodsale'],
  Stores = VB['sim/stores'];
// Two farms of a village in spring, the first's head played on a plan of its own; `poor`: the farm left with a fifth of its grain, the
// other given a store of it
const make = (poor) => {
  const st = tinyState(
    tinyWorld(Array.from({ length: 14 }, () => '.'.repeat(40))),
    [{ at: [6, 8], farms: 2, sizes: [5, 5] }],
    { seed: 4 },
  );
  st.t = YEAR + 5 * DAY + 10; // lint-allow: owner a test sets the clock
  st.tick = Math.round(st.t * TICKS); // lint-allow: owner a test sets the clock
  const [me, other] = st.households;
  for (const hh of [me, other])
    if (hh.id === poor) {
      Stores.take(st, hh, 'grain', Stores.grainOf(hh) * 0.8, 'away');
      Stores.put(st, hh, 'tar', 4, 'away');
    } else Stores.put(st, hh, 'grain', 1500, { kind: 'plot' }, { barley: 1500 });
  Board.countAll(st);
  Sim.inhabit(st, me.holder);
  setAutoOff(st, me.holder);
  return { st, me, other, id: me.holder };
};
const act = (st, id, verb, target, good) =>
  Sim.command(st, { actor: id, verb, target, args: { good }, source: 'player' });
const fetching = (st, hh) => st.away.find((j) => j.why === 'fetch' && j.gift && j.gift.to === hh.id);

// ---- grain bought: the terms a head on its own rule would name ----
{
  const { st, me, other, id } = make(0),
    x = Sim.forSale(st, id).find((r) => r.good === 'grain');
  assert(x, 'the rich neighbour sells grain');
  assert.deepStrictEqual([x.from, x.sellers], [other.id, 1]);
  const own = Food.dealWith(st, me, other, 1e9, () => Food.payRows(st, me));
  assert.deepStrictEqual([x.n, x.pays], [own.n, own.price]);
  assert.strictEqual(act(st, id, 'buyGood', other.id, 'grain'), true);
  assert(fetching(st, me), 'the neighbour said yes, and one of the household is out to fetch it');
  assert(!Sim.forSale(st, id).some((r) => r.good === 'grain'), 'one errand at a time');
  assert.match(String(act(st, id, 'buyGood', other.id, 'grain')), /none for sale/);
}
// ---- grain sold to a neighbour in want: it pays and fetches ----
{
  const { st, me, other, id } = make(1);
  assert(!Sim.forSale(st, id).some((r) => r.good === 'grain'), 'the poor one sells none');
  const w = Sim.wantedNear(st, id).find((r) => r.good === 'grain');
  assert(w && w.farms === 1 && w.sale && w.sale.to === other.id, 'it wants what the played household has');
  assert.match(String(act(st, id, 'sellWanted', other.id, 'salt')), /wants none|none to spare/);
  assert.strictEqual(act(st, id, 'sellWanted', other.id, 'grain'), true);
  assert(!st.offers.some((o) => o.basis === 'food'), 'the seller asked, so its yes is given');
  assert(fetching(st, other), 'the buyer sets out for it');
  assert.strictEqual(Sim.wantedNear(st, id).filter((r) => r.good === 'grain').length, 0, 'and wants no more now');
  assert(me.id !== other.id);
}
// ---- a good of the door: ordered for a wish, kept though the household lacks none, one order at a time ----
{
  const { st, me, other, id } = make(-1);
  Stores.put(st, other, 'salt', 200, 'away');
  Board.countAll(st);
  const x = Sim.forSale(st, id).find((r) => r.good === 'salt');
  assert(x && x.from === other.id && x.n > 0 && x.pays === null);
  assert.strictEqual(x.price, Woodsale.unitPrice(st, 'salt') * x.n);
  assert(Woodsale.goodShort(st, me, 'salt') <= 1e-9 || x.n > 0);
  assert.strictEqual(act(st, id, 'buyGood', other.id, 'salt'), true);
  const b = Woodsale.purchaseOf(st, me);
  assert(b && b.good === 'salt' && b.from === other.id && b.anyway, 'ordered');
  const plan = st.plans.households.get(me.id);
  Woodsale.reviewBuy(st, plan, me, 'day');
  assert(Woodsale.purchaseOf(st, me), 'its next review keeps the order');
  assert.match(String(act(st, id, 'buyGood', other.id, 'salt')), /not home yet/);
  // a child, or a member who heads nothing, trades for nobody
  const none = me.members.find((m) => m !== id);
  assert.deepStrictEqual([Sim.forSale(st, none), Sim.wantedNear(st, none)], [[], []]);
  assert.match(String(act(st, none, 'buyGood', other.id, 'salt')), /heads no household/);
}
// ---- a seller's yes is to the order it asked for: an older ask of the same buyer still waits for its own answer ----
{
  const { st, me, other, id } = make(1);
  Stores.put(st, me, 'wool', 200, 'away');
  Board.countAll(st);
  const deal = Food.dealWith(st, other, me, 60, () => Food.payRows(st, other));
  assert(Food.askFood(st, other, { ...deal, from: me }), 'setup: the buyer asked for grain of its own accord');
  assert.strictEqual(st.offers.filter((o) => o.basis === 'food').length, 1);
  const w = Sim.wantedNear(st, id).find((r) => r.good === 'wool');
  assert(w && w.sale, 'setup: it wants wool too');
  assert.strictEqual(act(st, id, 'sellWanted', other.id, 'wool'), true);
  assert.strictEqual(Woodsale.purchaseOf(st, other)?.good, 'wool', 'the wool is ordered');
  assert.strictEqual(st.offers.filter((o) => o.basis === 'food').length, 1, 'the ask for grain still waits');
}
// ---- one with wood of its own as near orders none, so none can be sold it; nor to a farm out of reach ----
{
  const { st, other, id } = make(-1);
  assert(!Sim.wantedNear(st, id).some((r) => r.good === 'wood' && r.sale?.to === other.id));
  assert.match(String(act(st, id, 'sellWanted', other.id, 'wood')), /wants none|order none/);
  assert.match(String(act(st, id, 'sellWanted', 9999, 'grain')), /within a day/);
}
console.log('trading: ok');
