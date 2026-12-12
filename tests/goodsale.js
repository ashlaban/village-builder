// @suite fast
// Made goods bought at a neighbour's door (sim/woodsale BUY.goods; thread "Investigate how future ideas work together", 12 Dec 2026):
// one village of three farms with no tar pit, so no household can make tar, and each keeps a barrel for its house. One household holds
// four barrels, two beyond its own and one for tarring its house; its two neighbours, who lack the barrel they keep and cannot burn one, each fetch one from it and
// pay at the door (and may tar its house with it). The seller keeps the barrel it needs.
const assert = require('assert');
const VB = require('./lib/load.js').loadModules(),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { YEAR } = VB['sim/rules'];
const Stores = VB['sim/stores'],
  Sale = VB['sim/woodsale'];
const rows = Array.from({ length: 12 }, () => 'FFFF' + '.'.repeat(36));
const st = tinyState(tinyWorld(rows), [{ at: [8, 6], farms: 3 }], { seed: 4 });
const [seller, ...buyers] = st.households;
Stores.put(st, seller, 'tar', 4, 'away'); // one more than it spares: its own house may be tarred in the year
assert.strictEqual(Sale.goodShort(st, seller, 'tar'), 0, 'the seller lacks no tar');
for (const hh of buyers)
  assert(Sale.goodShort(st, hh, 'tar') > 0, `household ${hh.id} lacks the barrel it keeps and cannot burn one`);
assert(Sale.spare(st, seller, 'tar') >= 2, 'the seller spares two barrels');
for (let d = 0; d < 48 && !(st.woodSales && st.woodSales.tar && st.woodSales.tar.sales >= 2); d++)
  Sim.advance(st, YEAR / 48);
const S = (st.woodSales && st.woodSales.tar) || { sales: 0, units: 0, rations: 0 };
assert(S.sales >= 2, `tar was sold to both neighbours: ${JSON.stringify(st.woodSales)}`);
assert(S.rations > 0, 'a sale moves its price');
assert(Stores.heldOf(seller, 'tar') >= 1 - 1e-9, 'the seller keeps the barrel it needs');
console.log(`goodsale ok: ${JSON.stringify(st.woodSales)}`);
