// @suite fast
// An animal placed out (sim/placed; Kim, 26 and 27 Dec 2026), a trade for a term of years: a cow or ewes a farm cannot winter go to one
// with hay (and a byre place) instead of to the slaughter; the keeper pays a rent a year and owes their worth as a loan at the term's end.
// Either farm proposes it, a third may buy the animals to place them, and a played head answers for itself.
const assert = require('assert');
const VB = require('../src/load.js');
const { state } = require('./lib/probe.js');
const { DAY, YEAR, HERD } = VB['sim/rules'];
const { PLACED, placeAnimals, layPlacedRents, placingLots, placingAsked } = VB['sim/placed'];
const Sim = VB.sim,
  { issue } = VB['sim/commands'];
const Obligations = VB['sim/obligations'],
  Stores = VB['sim/stores'],
  Herds = VB['sim/herds'],
  Fodder = VB['sim/fodder'];

const at = (st, t) => {
  st.t = t;
  st.tick = t * VB['sim/rules'].TICKS;
};
// Every barn and byre empty, nobody with grain to buy with; a cow at the first farm, hay at the second
function world({ hay = 80, day = PLACED.day } = {}) {
  const st = state(7);
  at(st, day * DAY);
  for (const hh of st.households) {
    Stores.take(st, hh, 'hay', Stores.heldOf(hh, 'hay'), 'fodder');
    Stores.take(st, hh, 'grain', Stores.grainOf(hh), { kind: 'sale', to: 'x' });
    for (const id of hh.herds) {
      const hd = st.herds[id];
      if (hd.species === 'cattle') hd.head = [];
      else hd.ewes = hd.rams = hd.lambs = 0;
    }
  }
  const [owner, keeper] = st.villages[0].farmsteads.map((f) => st.households[st.farmsteads[f].household]);
  const third = st.households.find((hh) => hh !== owner && hh !== keeper && hh.farmstead !== null);
  const herd = Herds.herdOf(st, owner, 'cattle') || Herds.makeHerd(st, owner, 'cattle');
  const cow = Herds.addHead(st, herd, 'f', st.t - 4 * YEAR, 'cow');
  if (hay) Stores.put(st, keeper, 'hay', hay, 'mow');
  return { st, owner, keeper, third, herd, cow };
}
const of = (st, hh, as, kind) => Obligations.due(st, { type: 'household', id: hh.id }, as, kind);
const away = (st, hh) => (st.herdsAway || []).map((id) => st.herds[id]).filter((h) => h.household === hh.id);
const play = (st, hh) => assert.equal(Sim.inhabit(st, hh.holder), true);

// the owner's head proposes it: the cow is the keeper's to lead home; ten rents, then her worth is a debt
{
  const { st, owner, keeper, herd, cow } = world();
  placeAnimals(st);
  const [o] = of(st, keeper, 'debtor', 'placed');
  assert(o && o.creditor.id === owner.id && o.each === 40, 'the keeper owes the owner a cow of 40 rations');
  assert(!herd.head.length && away(st, keeper)[0].head[0] === cow, 'the cow is the keeper’s, still to be led home');
  assert.equal(Fodder.kept(st, keeper, 'cow'), 1, 'the keeper does not sell or give her');
  layPlacedRents(st);
  assert.equal(of(st, keeper, 'debtor', 'rent').length, 0, 'no rent the autumn she comes');
  for (let y = 1; y <= 10; y++) {
    assert.equal(of(st, keeper, 'debtor', 'loan').length, 0, `no debt before the term is over (year ${y})`);
    at(st, st.t + YEAR);
    layPlacedRents(st);
  }
  const rents = of(st, keeper, 'debtor', 'rent');
  assert.equal(rents.length, 10);
  assert.equal(rents[0].owes.rations, 4);
  assert.equal(of(st, keeper, 'debtor', 'placed').length, 0, 'the term is over');
  assert.equal(of(st, keeper, 'debtor', 'loan')[0].owes.rations, 40, 'her worth is owed');
}
// nobody with hay for her: she is not placed
{
  const { st, owner } = world({ hay: 0 });
  placeAnimals(st);
  assert.equal(of(st, owner, 'creditor', 'placed').length, 0);
}
// ewes, in one lot
{
  const { st, owner, keeper, herd } = world();
  herd.head = [];
  const flock = Herds.herdOf(st, owner, 'sheep') || Herds.makeHerd(st, owner, 'sheep');
  flock.ewes = 3;
  placeAnimals(st, true);
  const [o] = of(st, keeper, 'debtor', 'placed');
  assert(o && o.good === 'sheep' && o.owes.goods === 3, 'three ewes placed');
  assert.equal(flock.ewes, 0);
  assert.equal(away(st, keeper)[0].ewes, 3);
  at(st, st.t + YEAR);
  layPlacedRents(st);
  assert(Math.abs(of(st, keeper, 'debtor', 'rent')[0].owes.rations - 1.8) < 1e-9);
}
// a third farm with grain to spare buys her and places her: the claim is its own, the seller has the price
{
  const { st, owner, keeper, third } = world();
  st.farmsteads[third.farmstead].village = st.farmsteads[owner.farmstead].village; // a neighbour
  Stores.put(st, third, 'grain', 2000, { kind: 'sale', from: 'x' }, { barley: 2000 });
  placeAnimals(st);
  const [o] = of(st, keeper, 'debtor', 'placed');
  assert.equal(o.creditor.id, third.id);
  assert.equal(Stores.grainOf(third), 1960);
  assert.equal(of(st, owner, 'creditor', 'placed').length, 0);
}
// a played keeper is asked and answers; unanswered it lapses, and the cow stays
{
  const { st, owner, keeper, herd } = world();
  play(st, keeper);
  placeAnimals(st);
  const o = st.offers.find((x) => x.basis === 'placing');
  assert(o && o.to === keeper.holder && herd.head.length === 1, 'it waits for the played head');
  assert.equal(VB['sim/opportunities'].offersTo(st, keeper.holder)[0].advice, true);
  assert.equal(Sim.answer(st, keeper.holder, o.id, true), true);
  assert.equal(of(st, owner, 'creditor', 'placed').length, 1);
  assert.equal(herd.head.length, 0);
}
// the played owner proposes it, on its own terms: a fair rent is taken, a hard one refused; so asks a played keeper
{
  const { st, owner, keeper } = world();
  play(st, owner);
  const [x] = placingLots(st, owner, keeper).place;
  const ask = (rent, years) => placingAsked(st, owner.holder, keeper.holder, x.lot, { rent, years });
  assert.equal(ask(0.1, 8)[0].yes, true);
  assert.equal(ask(0.25, 15)[0].yes, false);
  assert.equal(typeof ask(0.1, 40), 'string');
  const offer = (rent, years) =>
    issue(st, {
      actor: owner.holder,
      verb: 'offer',
      target: keeper.holder,
      args: { basis: 'placing', gives: x.lot, wants: { rent, years } },
      source: 'player',
    });
  offer(0.25, 15);
  assert.equal(of(st, owner, 'creditor', 'placed').length, 0);
  offer(0.1, 8);
  assert.equal(of(st, owner, 'creditor', 'placed').length, 1);
}
{
  const { st, owner, keeper } = world();
  play(st, keeper);
  const [x] = placingLots(st, keeper, owner).keep;
  assert.equal(placingAsked(st, keeper.holder, owner.holder, { rent: 0.1, years: 5 }, x.lot)[0].yes, true);
}
// a second cow is refused by a keeper with hay for one, the first still to be led home; so are ewes on their day
{
  const { st, owner, keeper, herd } = world({ hay: 30 });
  Herds.addHead(st, herd, 'f', st.t - 4 * YEAR, 'cow');
  const flock = Herds.herdOf(st, owner, 'sheep') || Herds.makeHerd(st, owner, 'sheep');
  flock.ewes = 4;
  const T = { rent: 0.1, years: 10 },
    lots = placingLots(st, owner, keeper).place;
  placeAnimals(st);
  assert.equal(away(st, keeper)[0].head.length, 1);
  const left = lots.find((x) => x.lot.head === herd.head[0].id);
  assert.equal(placingAsked(st, owner.holder, keeper.holder, left.lot, T)[0].yes, false, 'no hay for two');
  at(st, PLACED.ewesDay * DAY);
  placeAnimals(st, true);
  assert.equal(flock.ewes, 4, 'nor for the ewes');
}
// an owner who can winter its cows lets one go only for what she would bring it; one short of hay gladly
{
  const { st, owner, keeper, herd } = world();
  Herds.addHead(st, herd, 'f', st.t - 4 * YEAR, 'cow');
  const [x] = placingLots(st, keeper, owner).keep,
    asked = (rent, years) => placingAsked(st, keeper.holder, owner.holder, { rent, years }, x.lot)[0].yes;
  assert.equal(asked(0.05, 8), true);
  Stores.put(st, owner, 'hay', 500, 'mow');
  assert.equal(asked(0.05, 8), false);
  assert.equal(asked(0.25, 15), true);
  Stores.take(st, owner, 'hay', 500, 'fodder');
  at(st, 8 * DAY);
  assert.equal(asked(0.05, 8), false, 'an empty barn in spring says nothing of the winter to come');
}
// a term of n years is n rents, whatever hour it began
for (const day of [8, 10.5, 26, 33.9, 34.4, 40]) {
  const { st, owner, keeper, herd, cow } = world({ day });
  issue(st, {
    actor: owner.holder,
    verb: 'offer',
    target: keeper.holder,
    args: {
      basis: 'placing',
      gives: { good: 'cattle/cow', n: 1, herd: herd.id, head: cow.id },
      wants: { rent: 0.1, years: 3 },
    },
    source: 'player',
  });
  assert.equal(of(st, keeper, 'debtor', 'placed').length, 1, `placed on day ${day}`);
  for (let y = 0; y < 6; y++) {
    const t = (y * 48 + 33.5) * DAY;
    if (t < st.t) continue;
    at(st, t);
    layPlacedRents(st);
  }
  assert.equal(of(st, keeper, 'debtor', 'rent').length, 3, `three rents from day ${day}`);
  assert.equal(of(st, keeper, 'debtor', 'loan').length, 1);
}
// a claim is its owner's wealth and the keeper's debt; a heifer kept for another is not given away
{
  const { st, owner, keeper, cow } = world();
  cow.kind = 'heifer';
  cow.born = st.t - 2 * YEAR;
  const { wealthOf } = VB['sim/wealth'],
    before = wealthOf(st, owner.holder).total;
  placeAnimals(st);
  assert(Math.abs(wealthOf(st, owner.holder).total - before) < 1e-6, 'the owner is no poorer');
  const home = Herds.herdOf(st, keeper, 'cattle') || Herds.makeHerd(st, keeper, 'cattle');
  home.head.push(...away(st, keeper)[0].head.splice(0));
  assert.equal(Fodder.canSpare(st, keeper, 'heifer'), false);
}
// the keeper asks an owner who is on its own commands
{
  const { st, owner, keeper } = world();
  play(st, owner);
  Sim.setAuto(st, owner.holder, false);
  placeAnimals(st);
  const o = st.offers.find((x) => x.basis === 'placing');
  assert(o && o.from === keeper.holder && o.to === owner.holder);
}
assert(PLACED.ewesDay < HERD.countDay);
console.log('placed: ok');
