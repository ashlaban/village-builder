// @suite integration
// Iron ordered of a neighbour who can make it (sim/commission): who would take it on and at what price; the bloomery it takes begun once its
// loads are home; the iron kept for the buyer, fetched and paid for; an order that runs out; and a head not played that
// orders for its smithy, of a played one that may say no.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { moved } = require('./lib/moved.js');
const { setAutoOff } = require('./lib/byhand.js')(VB);
const C = VB['sim/commission'],
  Stores = VB['sim/stores'],
  Records = VB['sim/facilityrecords'],
  Projects = VB['sim/projects'],
  Targets = VB['sim/targets'],
  G = VB['sim/goalpath'],
  { YEAR } = VB['sim/rules'],
  { DEPOSIT } = VB['world/geology'],
  { hexSteps } = VB['sim/hex'];
const IRON = 'metal/iron',
  BLOOMERY = 'furnace/bloomery';
// Two farms of a village, the first's head played on a plan of its own; `ground`: clay and bog ore near them both, or none
function make(ground) {
  const w = tinyWorld(
    Array.from({ length: 16 }, () => '.'.repeat(44)),
    { stones: 200 },
  );
  w.deposit = new Uint8Array(w.biome.length);
  w.depositLeft = new Uint16Array(w.biome.length);
  const st = tinyState(w, [{ at: [8, 8], farms: 2, sizes: [5, 6] }], { seed: 4 }),
    [me, other] = st.liveHouseholds.map((id) => st.households[id]),
    at = st.farmsteads[other.farmstead].house;
  if (ground)
    for (const [kind, steps] of [
      ['CLAY', 6],
      ['BOG_IRON', 7],
    ]) {
      const t = [...w.biome.keys()].find((i) => hexSteps(w, at, i) === steps && !st.used.has(i) && !w.water[i]);
      w.deposit[t] = DEPOSIT[kind];
      w.depositLeft[t] = 200;
    }
  Sim.inhabit(st, me.holder);
  setAutoOff(st, me.holder);
  return { st, me, other };
}
const hold = (st, hh, good, n) => {
  Stores.take(st, hh, good, Stores.heldOf(hh, good), 'plot');
  if (n > 0) Stores.put(st, hh, good === 'stone' ? 'stone/granite' : good, n, 'plot');
};
const order = (st, me, to, n) =>
  Sim.command(st, { actor: me.holder, verb: 'orderMade', target: to.id, args: { n }, source: 'player' });

// ---- no ground, no maker ----
{
  const { st, me, other } = make(false);
  assert.strictEqual(C.makerFor(st, me, 1), null);
  assert.match(String(order(st, me, other, 1)), /would not take it on/);
}
// ---- who would, and at what price ----
const { st, me, other } = make(true);
{
  const one = C.makerFor(st, me, 0.4),
    two = C.makerFor(st, me, 1.2);
  assert.deepStrictEqual([one.from, one.n, one.builds, two.n], [other.id, 1, true, 2]);
  assert(one.price > two.price / 2, 'one bloom alone pays for the bloomery it takes');
  assert.match(String(order(st, me, me, 1)), /no such farm/);
  assert.match(String(order(st, me, other, 0.5)), /whole bloom/);
}
// ---- the way to a goal has it, where nobody sells iron ----
const path = () => G.goalPath(st, me.id, 'smithy').needs.find((p) => p.k === IRON).ways;
{
  const [act] = path()
    .filter((s) => s.act.do === 'order' && s.state === 'now')
    .map((s) => s.act);
  assert.deepStrictEqual([act.from, act.good, act.builds], [other.id, IRON, true]);
}
// ---- ordered: the neighbour means to build, begins once its loads are home, and keeps its clay from the potter ----
assert.strictEqual(order(st, me, other, 2), true);
assert.match(String(order(st, me, other, 1)), /not done yet/);
{
  const way = path().find((s) => s.act.do === 'order');
  assert.deepStrictEqual([way.state, way.why], ['held', 'gathering for a bloomery']);
  assert.strictEqual(VB['sim/dig'].clayKept(st, other), VB['sim/ironwork'].BLOOM.clay);
}
hold(st, other, 'stone', 20);
hold(st, other, 'clay', 4);
Sim.advance(st, 25);
assert(Projects.underWay(st, other.id, BLOOMERY), 'the bloomery begun');
for (let d = 0; d < 20 && !Records.standing(st, st.farmsteads[other.farmstead], BLOOMERY); d++) Sim.advance(st, 24);
assert(Records.standing(st, st.farmsteads[other.farmstead], BLOOMERY), 'and built');
Sim.advance(st, 24);
assert.strictEqual(other.commission.what, null, 'no second is gathered for');
// ---- the iron is the buyer's from the first bloom: neither used nor sold ----
hold(st, other, IRON, 1);
assert.strictEqual(Targets.heldFor(st, other, IRON), 1);
Sim.advance(st, 25);
assert(Stores.heldOf(other, IRON) >= 1, 'it is not used');
assert(other.commission, 'and waits for the second');
// ---- all of it there: fetched by the buyer's household, played or not, and paid ----
hold(st, other, IRON, 2);
hold(st, me, IRON, 0);
Stores.put(st, me, 'grain', 1500, { kind: 'plot' }, { barley: 1500 });
const price = other.commission.price,
  had = moved(other, 'sale', 'grain');
let home = 0;
for (let h = 0; h < 4 * 24 && home < 2 - 1e-9; h++) {
  Sim.advance(st, 1);
  home = Math.max(home, Stores.heldOf(me, IRON));
}
assert.strictEqual(other.commission, undefined, 'the order is done');
assert(home >= 2 - 1e-9, `both blooms home: ${home}`);
assert(Math.abs(moved(other, 'sale', 'grain') - had - price) < 1e-6, "and paid at the maker's door");
assert.deepStrictEqual(checkState(st), []);
// ---- one not done in its years lapses ----
{
  const { st, me, other } = make(true);
  assert.strictEqual(order(st, me, other, 1), true);
  other.commission.made -= C.COMMISSION.years * YEAR; // lint-allow: owner a test ages the order
  Sim.advance(st, 25);
  assert.strictEqual(other.commission, undefined);
}
// ---- a head not played that means to build a smithy orders its iron, of a played one too, which answers itself ----
const asks = () => {
  const { st, me: maker, other: buyer } = make(true); // both farms lie by the ground
  hold(st, buyer, 'stone', 4);
  hold(st, buyer, IRON, 0);
  buyer.workshops = { smithy: 100 }; // lint-allow: owner a test has the head reckon on a smithy
  const at = st.t;
  while (!st.offers.some((o) => o.basis === 'orderMade') && st.t < at + 9 * 24) {
    Sim.advance(st, 24);
    buyer.workshops = { smithy: 100 }; // lint-allow: owner a test has the head reckon on a smithy
  }
  const o = st.offers.find((x) => x.basis === 'orderMade');
  assert(o, 'it asks within a week or two');
  assert.deepStrictEqual([o.from, o.to, o.wants.good, o.gives.builds], [buyer.holder, maker.holder, IRON, true]);
  assert.strictEqual(maker.commission, undefined, 'nothing is promised yet');
  assert.strictEqual(C.makingFor(st, buyer).stands, 'not answered yet');
  assert.deepStrictEqual(checkState(st), []);
  const says = (yes) =>
    Sim.command(st, { actor: maker.holder, verb: 'answer', target: o.id, args: { yes }, source: 'player' });
  return { st, maker, buyer, o, says };
};
{
  const { st, maker, buyer, o, says } = asks();
  assert.strictEqual(says(true), true);
  assert.deepStrictEqual(
    [maker.commission.to, maker.commission.n, maker.commission.price],
    [buyer.id, o.wants.n, o.gives.n],
  );
  assert(!(st.asks?.open[IRON] ?? []).some((a) => a.household === buyer.id), 'it asks no other for the same iron');
  const way = G.orderPath(st, maker.id);
  assert.deepStrictEqual([way.act.kind, way.act.n], ['smelt', o.wants.n], 'the way to it is shown the maker');
  assert(way.needs.some((p) => p.k === BLOOMERY && !p.met));
}
{
  const { st, maker, buyer, says } = asks();
  assert.strictEqual(says(false), true);
  assert.strictEqual(maker.commission, undefined);
  assert.strictEqual(C.makerFor(st, buyer, 1), null, 'one who said no is not asked again at once');
}
console.log('commission ok');
