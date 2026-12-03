// @suite fast
// Orders by need (Kim, 3 Dec: an order names a need, not a good; firewood serves warmth, hay fodder): every target store a household
// keeps orders a need or is a means; the head's view gives the targets as orders by need, each need in its tier.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const T = VB['sim/targets'];
const { tinyWorld } = require('./lib/tiny.js');

// 1. Every made good orders a need; the needs' tiers are of the closed list; a store orders one need only.
for (const g of T.madeGoods()) assert(T.needOf(g), `the made good ${g} orders a need`);
for (const [n, N] of Object.entries(T.NEEDS)) assert(T.TIERS[N.tier], `${n}: a tier of the list`);
const all = Object.values(T.NEEDS).flatMap((N) => N.stores);
assert.strictEqual(new Set(all).size, all.length, 'a store orders one need');
assert.strictEqual(T.needOf('wood'), 'warmth', 'firewood serves warmth');
assert.strictEqual(T.needOf('hay'), 'fodder', 'hay serves fodder');
assert.strictEqual(T.needOf('fields'), null, 'fields are a means');

// 2. The head's view: the woodpile's target an order on warmth, the hay's on fodder, the ale's on drink (comfort); the same numbers as
// its targets.
{
  const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
  const st = Sim.seed(tinyWorld(rows), 7, 'founders');
  Sim.advance(st, 30);
  const v = VB['sim/plans'].headView(st, st.households[0].holder);
  assert(v && v.needs, 'the view has the orders by need');
  assert.strictEqual(v.needs.warmth.tier, 'survival');
  const wood = v.needs.warmth.orders.find((o) => o.store === 'wood');
  assert(wood && wood.now === v.targets.wood.now, 'the woodpile an order on warmth, at its target');
  assert(
    v.needs.fodder.orders.some((o) => o.store === 'hay' && o.now === v.targets.hay.now),
    'the hay on fodder',
  );
  assert.strictEqual(v.needs.drink.tier, 'comfort');
  assert(
    v.needs.drink.orders.some((o) => o.store === 'ale'),
    'ale on drink',
  );
  assert(
    !Object.values(v.needs).some((n) => n.orders.some((o) => o.store === 'fields' || o.store === 'cow')),
    'means are no orders',
  );
  assert.deepStrictEqual(JSON.parse(JSON.stringify(v.needs)), v.needs, 'plain data');
  for (const n of Object.values(v.needs))
    for (const o of n.orders)
      assert.strictEqual(
        o.wanted,
        o.now === null ? null : o.now + o.reserved,
        `${o.store}: wanted is its order and what is reserved`,
      );
  // a reservation on the hay (as a roof's would be) adds to what the head plans to hold: fodder X and roofing Y, Z = X + Y (Kim)
  const N = T.ordersView(v.targets, v.goods, (store) => (store === 'hay' ? 0.5 : 0)),
    hay = N.fodder.orders.find((o) => o.store === 'hay');
  assert.strictEqual(hay.wanted, v.targets.hay.now + 0.5, 'the hay order and the reservation summed');
}
console.log('needs ok');
