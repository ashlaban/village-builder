// @suite fast
// The iron cow (sim/placed; Kim, 26 Dec 2026): a cow her farm cannot winter goes to a farm with hay and a byre place instead of to the
// slaughter; the keeper owes a cow and her yearly rent; the owner has one back when it has none; one lost is owed as a loan of her worth.
const assert = require('assert');
const VB = require('../src/load.js');
const { state } = require('./lib/probe.js');
const { DAY, YEAR, YEAR_DAYS, HERD } = VB['sim/rules'];
const { PLACED, placeBeasts, layCowRents } = VB['sim/placed'];
const Obligations = VB['sim/obligations'],
  Stores = VB['sim/stores'],
  Herds = VB['sim/herds'];

function world() {
  const st = state(7);
  st.t = PLACED.day * DAY;
  st.tick = st.t * VB['sim/rules'].TICKS;
  for (const hh of st.households) {
    Stores.take(st, hh, 'hay', Stores.heldOf(hh, 'hay'), 'fodder');
    for (const id of hh.herds) {
      const hd = st.herds[id];
      if (hd.species === 'cattle') hd.head = [];
      else hd.ewes = hd.rams = hd.lambs = 0;
    }
  }
  const [owner, keeper] = st.villages[0].farmsteads.map((f) => st.households[st.farmsteads[f].household]);
  const herd = Herds.herdOf(st, owner, 'cattle') || Herds.makeHerd(st, owner, 'cattle');
  const cow = Herds.addHead(st, herd, 'f', st.t - 5 * YEAR, 'cow');
  Stores.put(st, keeper, 'hay', 80, 'mow');
  return { st, owner, keeper, herd, cow };
}
const of = (st, hh, as, kind) => Obligations.due(st, { type: 'household', id: hh.id }, as, kind);
const at = (st, t) => {
  st.t = t;
  st.tick = t * VB['sim/rules'].TICKS;
};
const byKeeper = (st, keeper) =>
  (st.herdsAway || []).map((id) => st.herds[id]).filter((h) => h.household === keeper.id);

// placed: hers the claim, his the cow, waiting at the owner's farm to be led home
{
  const { st, owner, keeper, herd, cow } = world();
  placeBeasts(st);
  const [o] = of(st, keeper, 'debtor', 'cow');
  assert(o && o.creditor.id === owner.id && o.each === 40, 'the keeper owes the owner a cow of 40 rations');
  assert(!herd.head.length && byKeeper(st, keeper)[0].head[0] === cow, 'the cow is the keeper’s, still to be led home');
  // no rent the autumn she comes; a tenth of her worth the next
  layCowRents(st);
  assert.equal(of(st, keeper, 'debtor', 'rent').length, 0);
  at(st, st.t + YEAR);
  layCowRents(st);
  assert.equal(of(st, keeper, 'debtor', 'rent')[0].owes.rations, 4);
  // back to an owner with hay, a place and no cow, after the term
  const away = byKeeper(st, keeper)[0];
  if (away) {
    const home = Herds.herdOf(st, keeper, 'cattle') || Herds.makeHerd(st, keeper, 'cattle');
    home.head.push(...away.head.splice(0));
  }
  Stores.put(st, owner, 'hay', 80, 'mow');
  Stores.put(st, keeper, 'hay', 80, 'mow');
  placeBeasts(st);
  assert.equal(of(st, keeper, 'debtor', 'cow').length, 1, 'not before the term');
  at(st, st.t + PLACED.term * YEAR);
  cow.born = st.t - 6 * YEAR;
  placeBeasts(st);
  assert.equal(of(st, keeper, 'debtor', 'cow').length, 0, 'given back');
  assert(
    byKeeper(st, owner).some((h) => h.head.includes(cow)),
    'the owner’s again',
  );
}
// lost: her worth is owed as a loan
{
  const { st, keeper } = world();
  placeBeasts(st);
  byKeeper(st, keeper)[0].head = [];
  placeBeasts(st);
  assert.equal(of(st, keeper, 'debtor', 'cow').length, 0);
  assert.equal(of(st, keeper, 'debtor', 'loan')[0].owes.rations, 40);
}
// nobody with hay for her: she is not placed
{
  const { st, owner, keeper } = world();
  Stores.take(st, keeper, 'hay', 70, 'fodder');
  placeBeasts(st);
  assert.equal(of(st, owner, 'creditor', 'cow').length, 0);
}
assert(YEAR_DAYS > PLACED.day && PLACED.day < HERD.countDay);
console.log('placed: ok');
