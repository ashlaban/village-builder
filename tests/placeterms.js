// @suite integration
// A place in service offered by a played head, its terms bargained over (sim/placeterms, sim/service, sim/placetable; Kim, 30 Dec 2026): the
// list of who would come and for what; enough is a yes, too little brings terms of their own, to answer; goods given go to the home it
// leaves; the wage agreed is what a year is owed. An unplayed head's offer has no terms and is weighed as before.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const Offers = VB['sim/offers'],
  Service = VB['sim/service'],
  P = VB['sim/placeterms'],
  Stores = VB['sim/stores'],
  { DAY, YEAR } = VB['sim/rules'];
const make = () => {
  const st = tinyState(tinyWorld(Array(20).fill('.'.repeat(36))), [{ at: [8, 10], farms: 3, sizes: [4, 7, 5] }], {
    seed: 1,
  });
  Sim.advance(st, 3);
  const [A, B] = st.households,
    kid = B.members.map((id) => st.pawns[id]).find((p) => p.father === B.holder || p.mother === B.holder);
  kid.born = st.t - 20.5 * YEAR;
  kid.age = 20;
  Sim.inhabit(st, A.holder);
  Stores.put(st, A, Stores.grainGood('barley'), 3000, 'harvest');
  return { st, A, me: A.holder };
};
const offer = (st, me, hh, to, terms) =>
  Sim.command(st, {
    actor: me,
    verb: 'offer',
    target: to,
    args: { basis: 'place', gives: { household: hh.id }, terms, due: st.t + P.PLACE.reply * DAY },
    source: 'player',
  });
const conclude = (st) => {
  const o = st.offers.find((x) => x.basis === 'place');
  return [o, Offers.conclude(st, o)];
};
const first = (st, me) => {
  const list = Sim.comers(st, me);
  assert(list.length, 'setup: somebody unmarried lives near');
  const c = list.find((x) => x.no === null);
  assert(c, `setup: somebody would come (${JSON.stringify(list)})`);
  return c;
};
// ---- the list, and a yes to enough ----
{
  const { st, A, me } = make(),
    c = first(st, me),
    T = Sim.placeTable(st, me, c.id, null, { wage: c.asks, lots: {} });
  assert(T.yes && T.asked === c.asks && T.no === null, 'the table agrees with the list');
  assert(!Sim.placeTable(st, me, c.id, null, { wage: c.asks - 1, lots: {} }).yes);
  assert.strictEqual(typeof offer(st, me, A, c.id, { wage: P.PLACE.most + 1, lots: {} }), 'string', 'a wage has a top');
  assert.strictEqual(typeof offer(st, me, A, c.id, { wage: 5, lots: { grain: 1e6 } }), 'string', 'only what there is');
  assert.strictEqual(offer(st, me, A, c.id, { wage: c.asks, lots: { grain: 20 } }), true);
  assert.strictEqual(typeof offer(st, me, A, c.id, { wage: c.asks, lots: {} }), 'string', 'one offer to each');
  assert.strictEqual(Sim.comers(st, me).find((x) => x.id === c.id).offer, st.offers[0].id);
  assert.strictEqual(Sim.offersTo(st, me).length, 0, 'its own offer asks the head nothing');
  checkState(st);
  const had = Stores.grainOf(A);
  assert.strictEqual(conclude(st)[1], 'yes');
  assert(Math.abs(Stores.grainOf(A) - (had - 20)) < 1e-6, 'the goods given leave the store, for its old home to fetch');
  assert(A.members.includes(c.id) && st.pawns[c.id].servant, 'it lives and works there');
  assert.deepStrictEqual(st.pawns[c.id].wage, { household: A.id, n: c.asks });
  st.pawns[c.id].servedSince = st.t - YEAR;
  Service.oweWages(st);
  assert.strictEqual(Service.wagesOwed(st, c.id, A.id), c.asks, 'a year is owed what was agreed');
  checkState(st);
}
// ---- too little: it names its own terms, and the head answers ----
for (const say of ['yes', 'no', 'other']) {
  const { st, A, me } = make(),
    c = first(st, me);
  assert.strictEqual(offer(st, me, A, c.id, { wage: 0, lots: {} }), true);
  const [o, r] = conclude(st);
  assert.strictEqual(r, 'open', 'it is not a no');
  assert.deepStrictEqual(o.terms, { wage: c.asks, lots: {} });
  assert.strictEqual(Sim.offersTo(st, me)[0].rounds, 1, 'the head is asked');
  assert(Sim.placeTable(st, me, c.id, o.id).answer);
  checkState(st);
  if (say === 'other') {
    const bargain = (terms) =>
      Sim.command(st, { actor: me, verb: 'bargain', target: o.id, args: { terms }, source: 'player' });
    assert.strictEqual(bargain({ wage: 1, lots: {} }), true);
    assert.strictEqual(conclude(st)[1], 'open', 'a second time');
    assert.strictEqual(bargain({ wage: 1, lots: {} }), true);
    assert.strictEqual(conclude(st)[1], 'no', 'and then it is a no');
  } else Sim.answer(st, me, o.id, say === 'yes');
  assert.strictEqual(A.members.includes(c.id), say === 'yes');
  assert.strictEqual(st.offers.filter((x) => x.basis === 'place').length, 0);
  checkState(st);
}
// ---- one whose home needs it asks for more, where an unplayed head's offer is a no ----
{
  const { st, me, A } = make(),
    c = Sim.comers(st, me).find((x) => Service.placeRead(st, st.pawns[x.id], A).home && x.no === null);
  if (c) assert(c.asks >= P.PLACE.home, 'the home counts');
  assert.strictEqual(P.asked({ home: true, hunger: false, liking: 0 }), P.PLACE.custom + P.PLACE.home);
  assert.strictEqual(P.asked({ home: false, hunger: false, liking: 1 }), P.PLACE.least);
}
console.log('placeterms: ok');
