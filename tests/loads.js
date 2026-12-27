// @suite fast
// One unit of weight (VB-684): every good weighs in the goods registry, what a carrier bears of it is read from that, and a trip whose
// good is dug or broken out takes a hand cart for several loads (sim/carts loadsFor, cartOut), as many as the day has room for.
const assert = require('assert');
const VB = require('../src/load.js'),
  { tinyWorld, tinyState } = require('./lib/tiny.js');
const Goods = VB['sim/goods'],
  Carts = VB['sim/carts'],
  Doing = VB['sim/doing'],
  Hand = VB['sim/hand'],
  Lying = VB['sim/lying'],
  { TRAVEL, DAY } = VB['sim/rules'];

// every good has a weight; only an animal, which walks, weighs nothing
for (const [id, g] of Goods.GOODS)
  assert(g.weight > 0 || (g.weight === 0 && g.unit === 'head'), `${id} weighs ${g.weight}`);
assert.strictEqual(Goods.bears('grain'), TRAVEL.load, 'a back load is 70 of grain');
assert.strictEqual(Goods.bears('stone'), 1, 'and one load of stone');
assert.strictEqual(Goods.bears('stone', TRAVEL.hand), 3, 'a hand cart three');
assert.strictEqual(Goods.bears('peat'), 3);
assert.strictEqual(Goods.bears('timber'), 3, 'a tree');

const st = tinyState(
  tinyWorld(Array(24).fill('.'.repeat(30))),
  [{ at: [8, 12], farms: 2, sizes: [4, 4], titled: true }],
  { seed: 1 },
);
const hh = st.households[0],
  f = st.farmsteads[hh.farmstead],
  a = st.agents[hh.members[0]];
const cart = () => ({ kind: 'hand', cond: 1, built: st.t, by: null });
// posted for one with no cart; with one, for what is wanted, the cart bears and a day's hours leave
hh.carts = [];
assert.strictEqual(Carts.loadsFor(hh, 'clay', 3, 4), 1);
hh.carts = [cart()];
assert.strictEqual(Carts.loadsFor(hh, 'clay', 3, 4), 3, 'three on the cart');
assert.strictEqual(Carts.loadsFor(hh, 'clay', 3, 1.5), 2, 'no more than wanted');
assert.strictEqual(Carts.loadsFor(hh, 'stone', 4, 9), 2, 'no more than the day');
// setting out: from its house in the morning with the cart; late in the day, or with no cart free, for one load on the back
const site = f.house + 3,
  out = (hour, carts) => {
    hh.carts = carts;
    st.t = Math.floor(st.t / DAY) * DAY + hour;
    VB['sim/agents'].release(st, a);
    VB['sim/agents'].placeAtHome(st, a);
    const j = {
      key: `t${hour}`,
      kind: 'dig',
      site,
      owner: { type: 'household', id: hh.id },
      loads: 3,
      hours: 9,
      claims: [],
    };
    a.job = j;
    Carts.cartOut(st, a, j);
    const by = hh.carts.some((c) => c.by === a.id);
    a.job = null;
    return [j.loads, j.hours, by];
  };
assert.deepStrictEqual(out(6, [cart()]), [3, 9, true]);
assert.deepStrictEqual(out(10, [cart()]), [2, 6, true], 'what the rest of the day has room for');
assert.deepStrictEqual(out(14, [cart()]), [1, 3, false], 'one load on the back');
const miss = hh.cartMiss;
assert.deepStrictEqual(out(6, []), [1, 3, false]);
assert.strictEqual(hh.cartMiss, miss + 1, 'a cart missed');
// a pile heavier than a back is taken up a back load at a time
{
  const own = { type: 'household', id: hh.id };
  Lying.leaveGoods(st, { good: 'tar' }, 6, f.house, own);
  a.job = { key: 'home', kind: 'leftGoods', site: f.house, owner: own, claims: [a.id], good: 'tar' };
  Doing.load(st, a, { good: 'leftGoods' });
  assert.strictEqual(Hand.held(a), Math.floor(TRAVEL.load / Goods.weightOf('tar')), 'four barrels');
  assert.strictEqual(Lying.amountAt(st, f.house, 'leftGoods', own), 2, 'two still lie');
}
console.log('loads ok');
