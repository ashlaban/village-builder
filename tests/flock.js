// @suite fast
// Sheep dealt at the door (VB-2236; Kim, 23 Dec 2026): one village of three farms. One household has more ewes than its hay will carry, its
// neighbour holds hay and no sheep. Between the end of summer and the stall the neighbour buys ewes, leads them home and pays; out of that
// season, or with no hay, nobody wants or spares any; an ewe marked for slaughter is the first to go.
const assert = require('assert');
const VB = require('./lib/load.js').loadModules(),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { HERD, YEAR, DAY, cal } = VB['sim/rules'];
const Stores = VB['sim/stores'],
  Sale = VB['sim/woodsale'],
  Flock = VB['sim/flock'],
  Droving = VB['sim/droving'],
  { ewesOf, herdOf, makeHerd, winterNeed } = VB['sim/herds'],
  { norm } = VB['sim/norms'];
const rows = Array.from({ length: 12 }, () => 'FFFF' + '.'.repeat(36));
const st = tinyState(tinyWorld(rows), [{ at: [8, 6], farms: 3 }], { seed: 4 });
const [seller, buyer, poor] = st.households;
const setHay = (hh, n) => {
  Stores.takeHay(st, hh, 'away');
  if (n > 0) Stores.put(st, hh, 'hay', n, 'away');
};
const ewe = HERD.hay.ewe * HERD.stallDays;
const flock = makeHerd(st, seller, 'sheep');
flock.ewes = 12;
flock.rams = 1;
setHay(buyer, 20 * ewe);
setHay(poor, 0);

// out of season a flock is what it is: nothing to spare, nothing wanted
while (Flock.weighed(st)) Sim.advance(st, DAY);
assert.strictEqual(
  Flock.ewesKept(st, seller, st.farmsteads[seller.farmstead]),
  ewesOf(st, seller),
  'out of season: what it has',
);
assert.strictEqual(Sale.goodShort(st, buyer, 'sheep'), 0, 'out of season nobody buys');

// the end of summer: the hay is in and the flock is weighed against it
while (!Flock.weighed(st)) Sim.advance(st, DAY);
flock.ewes = 12;
flock.rams = 1;
flock.lambs = 0;
flock.cull = [];
setHay(seller, 0);
assert.strictEqual(Flock.carries(st, seller), 0, 'no hay carries no ewe');
setHay(seller, 6 * ewe + 1);
const kept = Flock.ewesKept(st, seller, st.farmsteads[seller.farmstead]);
assert(kept > 0 && kept <= 6, `its hay carries some of the twelve: ${kept}`);
assert.strictEqual(Sale.spare(st, seller, 'sheep'), 12 - kept, 'the rest are for sale');
assert(Sale.takes(st, seller, 'sheep'), 'it takes an order');
// a cow the autumn count will send for her age takes no hay from the ewes
{
  const herds = VB['sim/herds'],
    cattle = makeHerd(st, seller, 'cattle'),
    cow = herds.addHead(st, cattle, 'f', st.t - (HERD.old.cow + 1) * YEAR, 'cow'),
    all = Flock.carries(st, seller);
  assert.strictEqual(all, kept, `an old cow: the hay still carries ${kept} ewes, not ${all}`);
  cow.born = st.t - 4 * YEAR;
  assert(Flock.carries(st, seller) < kept, 'a young cow is wintered, and takes her hay');
  cattle.head = [];
  seller.herds = seller.herds.filter((id) => id !== cattle.id);
  cattle.household = null;
}
setHay(buyer, 20 * ewe);
setHay(poor, 0);
const wants = Flock.dressEwes(st, buyer);
assert(wants >= 1 && wants <= 2 * buyer.members.length, `a few ewes dress it: ${wants}`);
assert.strictEqual(Sale.goodShort(st, buyer, 'sheep'), wants, 'with hay and hands it lacks the ewes that dress it');
assert.strictEqual(Sale.goodShort(st, poor, 'sheep'), 0, 'with no hay it wants none');

// the sale: the marked go first, and the lots hold only what is still there
flock.cull = [{ id: 0, sheep: 'ewe', lot: 3, lean: false }];
assert.strictEqual(Droving.sellEwes(st, seller, poor, 2), 2, 'two sold');
assert.deepStrictEqual([flock.ewes, flock.cull[0].lot, herdOf(st, poor, 'sheep').ewes], [10, 1, 2], 'the marked first');
Droving.sellEwes(st, poor, seller, 2);
flock.cull = [];

// played: the neighbour fetches them within the season and pays their custom's worth
// (the seller's hay held at what carries `kept`: hay it brings in meanwhile would carry the whole flock, and leave none for sale)
for (let h = 0; h < YEAR / 4 && !(st.woodSales && st.woodSales.sheep) && Flock.weighed(st); h++) {
  setHay(seller, 6 * ewe + 1);
  for (const p of st.pawns) p.health = p.level = 100; // at full strength: how they live is not what is tested (sim/living)
  Sim.advance(st, 1);
}
const S = st.woodSales && st.woodSales.sheep;
assert(S && S.sales === 1, `sheep were sold at the door: ${JSON.stringify(st.woodSales)}`);
assert.strictEqual(S.rations, S.units * norm('worth', 'sheep'), "at custom's worth");
assert(S.units <= Sale.BUY.quanta.sheep, 'at most a trip');
assert(ewesOf(st, buyer) + ewesOf(st, poor) >= S.units, 'they stand in the new flock');
assert(cal(st.t).doy < HERD.stall[0] && winterNeed(st, buyer) >= 0, 'before the stall');
console.log(`flock ok: ${JSON.stringify(S)}; hay carries ${kept} of 12, ${wants} ewes dress the buyer`);
