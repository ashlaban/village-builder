// @suite fast
// Proposals wait for the played pawn (Kim, 26 Dec 2026; sim/offers PROPOSAL): a neighbour's order at the door of a played household, on
// automatic, stands its days for the player to answer, where the same household unplayed answers at once. Unanswered it lapses: nothing is
// ordered, and the same is not asked again for a while. One whose proposer dies lapses at the day's end. (A match: tests/offers.js,
// tests/wishes.js.)
const assert = require('assert');
const VB = require('./lib/load.js').loadModules(),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { DAY } = VB['sim/rules'],
  Offers = VB['sim/offers'],
  Stores = VB['sim/stores'],
  { opinionOf } = VB['sim/relations'],
  { issue } = VB['sim/commands'];
const rows = Array.from({ length: 12 }, () => 'FFFF' + '.'.repeat(36));
const scene = (play) => {
  const st = tinyState(tinyWorld(rows), [{ at: [8, 6], farms: 3 }], { seed: 4 }),
    [seller, buyer] = st.households;
  Stores.put(st, seller, 'tar', 4, 'away');
  if (play) assert.strictEqual(Sim.inhabit(st, seller.holder), true);
  const order = (source = 'planner') =>
    issue(st, {
      actor: buyer.holder,
      verb: 'offer',
      target: seller.holder,
      args: { basis: 'sale', wants: { good: 'tar', n: 1 }, gives: { good: 'grain', n: 200 } },
      source,
    });
  const bought = () => st.plans.households.get(buyer.id).buy;
  return { st, seller, buyer, order, bought };
};
// 1. Unplayed: answered at once. Played, on automatic: it stands PROPOSAL.days for the player, and yes orders it
{
  const u = scene(false);
  assert.strictEqual(u.order(), true);
  assert.ok(!u.st.offers.length && u.bought(), 'unplayed: agreed at once');
  const { st, seller, order, bought } = scene(true);
  assert.strictEqual(order(), true);
  const [o] = Sim.offersTo(st, seller.holder);
  assert.ok(o && !bought(), 'played on automatic: it waits');
  assert.strictEqual(o.due - o.made, Offers.PROPOSAL.days * DAY, 'its days');
  assert.strictEqual(Sim.answer(st, seller.holder, o.id, true), true);
  assert.ok(bought() && !st.offers.length, 'yes: ordered');
}
// one at a time: while it thinks of one neighbour's order, neither that one nor another asks the same
{
  const { st, seller, order } = scene(true),
    third = st.households[2];
  order();
  assert.ok(/another asks/.test(order()), 'not twice by one');
  const args = { basis: 'sale', wants: { good: 'tar', n: 1 }, gives: { good: 'grain', n: 200 } };
  const by = { actor: third.holder, verb: 'offer', target: seller.holder, args, source: 'planner' };
  assert.ok(/another asks/.test(issue(st, by)), 'nor by another');
  assert.strictEqual(Sim.answer(st, seller.holder, st.offers[0].id, true), true);
  assert.strictEqual(issue(st, by), true, 'once answered, the next may ask');
}
// 2. Unanswered: nothing ordered, nobody's memory, and not asked again for PROPOSAL.again days, unless a player asks it
{
  const { st, seller, buyer, order, bought } = scene(true);
  order();
  st.t = st.offers[0].due;
  const thinks = opinionOf(st, buyer.holder, seller.holder);
  Offers.dueOffers(st);
  assert.ok(!st.offers.length && !bought(), 'lapsed, nothing ordered');
  assert.strictEqual(opinionOf(st, buyer.holder, seller.holder), thinks, 'no hard feelings');
  assert.ok(/turned down/.test(order()), 'not asked again at once');
  st.t += Offers.PROPOSAL.again * DAY;
  assert.strictEqual(order(), true, 'asked again after a while');
  const [o] = Sim.offersTo(st, seller.holder);
  assert.strictEqual(Sim.answer(st, seller.holder, o.id, false), true);
  assert.ok(/turned down/.test(order()), 'a no holds as long');
  assert.strictEqual(order('player'), true, 'another player may still ask');
}
// 3. One whose proposer has died goes at the day's end, not at the end of its days
{
  const { st, buyer, order } = scene(true);
  order();
  const id = st.offers[0].id;
  Sim.killPawn(st, buyer.holder ?? st.offers[0].from, 'illness');
  Sim.advance(st, DAY);
  assert.ok(!st.offers.some((o) => o.id === id), 'lapsed with its proposer');
}
console.log(
  'proposals ok: a played household answers itself, on automatic too; silence lapses it, no memory, not asked again for a while',
);
