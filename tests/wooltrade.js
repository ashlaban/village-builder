// @suite fast
// Wool dealt at the door and at the fair (VB-1976; Kim, 21 Dec 2026): one village of three farms and no sheep. One household holds forty
// fleeces, more than its own dress takes; its neighbours, whose dress is worn out and who hold no wool, lack it as they lack tar or salt,
// ask for it and fetch it at the door, up to a trip's load, and the seller keeps the wool its own dress takes. A dealer packs only that spare.
const assert = require('assert');
const VB = require('./lib/load.js').loadModules(),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { YEAR } = VB['sim/rules'];
const Stores = VB['sim/stores'],
  Sale = VB['sim/woodsale'],
  Asks = VB['sim/asks'],
  Fair = VB['sim/fair'],
  Targets = VB['sim/targets'],
  { DRESS, due } = VB['sim/dress'],
  { TEXTILE, woolNeed } = VB['sim/textile'];
const rows = Array.from({ length: 12 }, () => 'FFFF' + '.'.repeat(36));
const st = tinyState(tinyWorld(rows), [{ at: [8, 6], farms: 3 }], { seed: 4 });
const [seller, ...buyers] = st.households;
const clear = (hh) => {
  for (const g of ['wool', 'yarn', 'cloth']) Stores.take(st, hh, g, Stores.heldOf(hh, g), 'away');
};
const dressed = (hh, worth) => {
  for (const id of hh.members) Object.assign(st.pawns[id].dress, { worth, at: st.t });
};
const perHead = TEXTILE.perLength / TEXTILE.hanks;

// the need: a length's fleeces for each member whose dress is due within the year, less the yarn and cloth held; none for the well dressed
const b = buyers[0];
for (const hh of st.households) clear(hh);
dressed(b, 1);
assert.strictEqual(woolNeed(st, b), 0, 'the well dressed need no wool');
dressed(b, 0);
assert(b.members.every((id) => due(st, st.pawns[id], 0)) && DRESS.mend > 0, 'dress worn out is due');
const full = b.members.length * perHead;
assert.strictEqual(woolNeed(st, b), full, 'two fleeces a length, a length a member in rags');
Stores.put(st, b, 'cloth', 1, 'away');
assert.strictEqual(woolNeed(st, b), full - perHead, 'a length held is a length less to spin');
clear(b);

// short of it and with none, it seeks wool as it seeks tar: short at the door, asked for, and worth its customary worth by need
for (const hh of buyers) dressed(hh, 0);
dressed(seller, 0);
Stores.put(st, seller, 'wool', 40, 'away');
assert(Sale.goodShort(st, b, 'wool') > 0, 'a household in rags without wool lacks it');
assert.strictEqual(Sale.goodShort(st, seller, 'wool'), 0, 'the one with fleeces lacks none');
assert(Targets.bounds(st, seller, 'wool')[1] > woolNeed(st, seller), 'and may serve the asks');
Asks.review(st, b);
assert(
  Asks.openOf(st, 'wool').some((a) => a.household === b.id),
  'it asks for wool',
);
const need = Targets.lackWorth('wool', (hh) => Stores.heldOf(hh, 'wool'));
const good = VB['sim/goods'].goodOf('wool');
assert.strictEqual(
  need(st, { good, hh: b, n: 2 }),
  VB['sim/norms'].norm('worth', 'wool'),
  'two fleeces it lacks: the custom',
);
assert.strictEqual(need(st, { good, hh: seller, n: 2 }), 0, 'two more to a full store: nothing');

// the fair: a dealer packs what its household's dress leaves, no more
const fairSpare = Stores.heldOf(seller, 'wool') - woolNeed(st, seller);
assert(Fair.FAIR.goods.includes('wool') && fairSpare > 0, 'wool is carried to the fair');
assert.strictEqual(Fair.spare(st, seller, 'wool'), fairSpare, 'beyond the wool its own dress takes');
assert.strictEqual(Fair.spare(st, b, 'wool'), 0, 'a household short of wool packs none');

// the door: each neighbour fetches what it lacks, up to a trip, and pays; the seller keeps its own need
const trip = Sale.BUY.quanta.wool * good.quantum;
const largest = () => {
  let n = 0;
  for (const hh of buyers) {
    const o = st.plans.households.get(hh.id)?.buy;
    if (o && o.good === 'wool') n = Math.max(n, o.n);
  }
  return n;
};
// (or the seller brings it on a round of its own: sim/selling, VB-2224)
const brought = new Set();
let most = 0;
for (let d = 0; d < 48 && !((st.woodSales?.wool?.sales || 0) + brought.size >= 2); d++) {
  Sim.advance(st, YEAR / 48);
  most = Math.max(most, largest());
  for (const x of seller.sold?.done || []) if (x.lots.some((l) => l.good === 'wool' && l.n > 0)) brought.add(x);
}
const S = st.woodSales?.wool || { sales: 0, units: 0, rations: 0 };
assert(S.sales >= 1, `wool was fetched at the door: ${JSON.stringify(st.woodSales)}`);
assert(S.sales + brought.size >= 2, `wool was sold to the neighbours: ${S.sales} fetched, ${brought.size} brought`);
assert(S.rations > 0, 'a sale moves its price');
assert(S.units % good.quantum === 0 && most <= trip, `whole quanta, at most a trip (${most} of ${trip})`);
assert(
  Stores.heldOf(seller, 'wool') + Stores.heldOf(seller, 'yarn') / TEXTILE.hanks > 0,
  'the seller is not bought empty',
);
console.log(`wooltrade ok: ${JSON.stringify(S)}, the largest order ${most} fleeces, ${brought.size} brought`);
