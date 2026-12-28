// @suite integration
// VB-2244: a household orders the finished tool of a smith, cheaper if it brings the iron (sim/asks, sim/ironwork; Kim, 24 Dec 2026: "the
// client should order the finished product. If they have the iron, maybe they can get it cheaper"). On a tiny world of one village: a
// household with a worn-out axe and no iron orders the finished tool of the smith; the price is the smith's hours and the metal; the smith
// makes it of its own free iron, wants iron for it where it has none, and leaves what it holds for a buyer alone; a member of the client
// walks to the smithy with the grain (and the iron, for that much less), and the tool comes home and into use. On the smith's round and at
// the gathering it changes hands the same way, grade kept. An iron pot and a kettle go the same way; a mending takes the smith's iron, paid
// for, where the client has none. Invariants hold.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { fitHomes, setTools, layTools } = require('./lib/tools.js');
const { YEAR, DAY, TICKS, cal } = VB['sim/rules'];
const Asks = VB['sim/asks'],
  I = VB['sim/ironwork'],
  T = VB['sim/toolset'],
  S = VB['sim/selling'],
  Fair = VB['sim/fair'],
  Targets = VB['sim/targets'],
  Stores = VB['sim/stores'],
  Norms = VB['sim/norms'],
  { KINDS } = VB['sim/kinds'],
  { attach } = VB['sim/controller'];
const near = (a, b) => Math.abs(a - b) < 1e-6,
  IRON = 'metal/iron',
  AXE = 'tool/axe';

// The world anew in spring: a smith's household, a client with an axe worn to a wooden one and `iron` blooms, and a third household
function setting(iron = 0) {
  const st = tinyState(
    tinyWorld(Array.from({ length: 14 }, () => '.'.repeat(70))),
    [{ at: [16, 8], farms: 3, sizes: [6, 5, 5] }],
    { seed: 4 },
  );
  st.t = YEAR + 5 * DAY + 10; // lint-allow: owner a test sets the clock
  st.tick = Math.round(st.t * TICKS); // lint-allow: owner a test sets the clock
  const [smith, client, other] = st.households;
  VB['sim/facilityrecords'].seedOn(st, st.farmsteads[smith.farmstead], 'smithy');
  Stores.put(st, smith, 'charcoal', 10, 'charburn');
  for (const h of st.households) {
    setTools(h, 1, 1);
    Stores.take(st, h, IRON, Stores.heldOf(h, IRON), 'plot');
    Stores.put(st, h, 'grain', 400, { kind: 'plot' }, { barley: 400 });
  }
  fitHomes(st);
  T.setCondition(client, 'axe', 0.3);
  if (iron) Stores.put(st, client, IRON, iron, 'plot');
  VB.resetCounts();
  return { st, smith, client, other };
}
const steady = (st) => {
  Sim.refreshRoles(st);
  assert.deepStrictEqual(checkState(st).slice(0, 3), [], 'invariants');
};
const posted = (st, hh) => {
  const out = [];
  KINDS.forge.available(st, hh, st.farmsteads[hh.farmstead], cal(st.t), (key, site, x) => out.push([key, x.tool]));
  return out;
};
const make = (st, smith) => KINDS.forge.done(st, { tool: 'axe' }, smith, cal(st.t), smith.holder);
const work = I.forgeHoursOf('axe') * I.smithRate(),
  metal = I.takesOf('axe') * Norms.norm('worth', IRON);

// ordered with no iron of its own, at the price of the hours and the metal, and heard at once; made of the smith's iron alone
{
  const { st, smith, client, other } = setting();
  const own = Targets.need(st, smith, IRON);
  Asks.review(st, client);
  const [a] = Asks.openOf(st, AXE);
  assert.deepStrictEqual([a.household, a.n, a.maker], [client.id, 1, smith.id], 'the axe ordered of the smith');
  assert(near(a.price, work + metal), `priced by the hours and the metal: ${a.price}`);
  const fee = I.SMITHY.fee / I.SMITHY.visit,
    land = VB['sim/crops'].landRate();
  assert(
    I.smithRate() >= Math.min(fee, land) - 1e-9 && I.smithRate() <= Math.max(fee, land) + 1e-9,
    "the hour's price between the two sides' worths",
  );
  assert(!a.metal.brings, 'it brings no iron');
  for (const t of T.KIT)
    if (t !== 'axe') assert.strictEqual(Asks.openOf(st, 'tool/' + t).length, 0, `no ${t} ordered: it is sound`);
  assert.strictEqual(Targets.target(st, smith, AXE), 1, 'the smith hears of it at once, in spring');
  assert(near(Targets.need(st, smith, IRON) - own, I.takesOf('axe')), 'with too little iron it wants more');
  assert.deepStrictEqual(posted(st, smith), [], 'and the order waits');
  // iron held for a buyer is not used
  Stores.put(st, smith, IRON, 1, 'plot');
  VB['sim/gifts'].setAside(st, smith, other, 1, { kind: 'sale', good: IRON, hold: true });
  assert(near(Targets.heldFor(st, smith, IRON), 1), 'a bloom sold and not yet fetched');
  assert.deepStrictEqual(posted(st, smith), [], 'is no iron for the axe');
  Stores.put(st, smith, IRON, 1, 'plot');
  assert.deepStrictEqual(posted(st, smith), [[`forge:h${smith.id}:axe:1`, 'axe']], 'iron of its own is');
  make(st, smith);
  assert.strictEqual(Stores.heldOf(smith, AXE), 1, "the axe lies in the smith's store, to be fetched");
  assert.deepStrictEqual(posted(st, smith), [], 'no second one');

  // a member walks there with the grain; the axe comes home by its grade and into use
  const grade = Stores.bestGrade(smith, AXE),
    due = a.price * Targets.MADE.get(AXE).gradeWorth(grade),
    grain = Stores.grainOf(client),
    his = Stores.grainOf(smith);
  Asks.fetchOrders(st, client);
  const stay = st.away.find((j) => j.why === 'fetch' && j.gift.to === client.id);
  assert(stay, 'one of the client is on the way to the smithy');
  assert(near(stay.gift.stops[0].pay.n, due), `the price is carried there: ${due}`);
  assert(near(grain - Stores.grainOf(client), due) || Stores.grainOf(client) < grain - due, 'out of its store');
  assert.strictEqual(Stores.grainOf(smith), his, 'and not yet in the smith’s');
  steady(st);
  const paid = [];
  for (let i = 0; i < 48 && T.condition(client, 'axe') < 0.9; i++) {
    Sim.advance(st, 1);
    if (!stay.gift?.stops.some((s) => s.pay)) paid.push(st.t);
  }
  assert(paid.length, 'handed over at the smithy');
  assert(
    T.condition(client, 'axe') > 0.9 && T.gradeOf(client, 'axe') === grade,
    'the axe home, in use, its grade kept',
  );
  assert.strictEqual(Stores.heldOf(client, AXE), 0, 'no spare left of it');
  assert.strictEqual(Asks.openOf(st, AXE).length, 0, 'the order met');
  steady(st);
}

// a client with iron is told the lower price as it orders, and its iron goes to the smithy with the one who fetches the axe
{
  const { st, smith, client } = setting(1);
  Stores.put(st, smith, IRON, 1, 'plot');
  Asks.review(st, client);
  const [a] = Asks.openOf(st, AXE);
  assert(a.metal.brings && near(a.metal.n * a.metal.each, metal), 'it brings the iron, for that much less');
  make(st, smith);
  const grade = Stores.bestGrade(smith, AXE),
    due = a.price * Targets.MADE.get(AXE).gradeWorth(grade) - metal,
    iron = Stores.heldOf(client, IRON),
    left = Stores.heldOf(smith, IRON);
  Asks.fetchOrders(st, client);
  const { pay } = st.away.find((j) => j.why === 'fetch' && j.gift.to === client.id).gift.stops[0];
  assert(near(pay.n, due) && near(pay.ware[0].n, I.takesOf('axe')), 'grain and iron carried out');
  assert(near(iron - Stores.heldOf(client, IRON), I.takesOf('axe')), "out of the client's store");
  assert(near(Stores.heldOf(smith, IRON), left), "and not yet in the smith's");
  steady(st);
  for (const h of st.households) attach(st, h.holder).auto = false; // no other use of the iron meanwhile
  for (let i = 0; i < 12 && near(Stores.heldOf(smith, IRON), left); i++) Sim.advance(st, 1);
  assert(near(Stores.heldOf(smith, IRON) - left, I.takesOf('axe')), 'handed over at the smithy');
  steady(st);
}

// on the smith's round: the axe at the client's door, the iron and the grain home with the seller
{
  const { st, smith, client } = setting(1);
  Stores.put(st, smith, IRON, 1, 'plot');
  Asks.review(st, client);
  make(st, smith);
  for (const h of st.households) attach(st, h.holder).auto = false;
  const stops = [{ household: client.id, pay: 'grain' }],
    [a] = Asks.openOf(st, AXE),
    grade = Stores.bestGrade(smith, AXE),
    due = a.price * Targets.MADE.get(AXE).gradeWorth(grade) - metal,
    left = Stores.heldOf(smith, IRON);
  assert(near(S.saleTrip(st, smith, smith.holder, stops).grain, due), 'the round reckons the lower price');
  VB['sim/controller'].command(st, {
    actor: smith.holder,
    verb: 'sell',
    target: smith.holder,
    args: { stops },
    source: 'player',
  });
  for (let i = 0; i < 60 && !smith.sold; i++) Sim.advance(st, 1);
  assert(smith.sold && near(smith.sold.done[0].grain, due), 'paid at the door, the metal off');
  assert(near(Stores.heldOf(smith, IRON) - left, I.takesOf('axe')), 'the iron came home with the seller');
  assert(T.gradeOf(client, 'axe') === grade || Stores.gradeHeld(client, AXE, grade) === 1, 'its grade kept');
  steady(st);
}

// at the gathering, the client's load full: the axe stays with the smith, and ordered (founders seed 42, year 26: a load of 248)
{
  const { st, smith, client } = setting();
  Asks.review(st, client);
  const full = VB['sim/goods'].weightOf(AXE) / 2;
  for (const [h, good, cap] of [
    [smith, AXE, 40],
    [client, 'grain', full],
  ]) {
    const lots = good === AXE ? [{ good, n: 1, grade: 3 }] : [];
    st.pawns[h.holder].load = { household: h.id, until: st.t + DAY, cap, lots }; // lint-allow: owner a test packs a load
    (st.fair ??= { loads: [], round: 0 }).loads.push(h.holder); // lint-allow: owner a test packs a load
    st.agents[h.holder].occasion = 99; // lint-allow: owner a test stands them at a gathering
  }
  VB['sim/events'].emit(st, 'fairMeets', { dealers: [smith.holder] });
  assert.strictEqual(Fair.inHand(st, client.holder, AXE), 0, 'no room for the axe');
  assert.strictEqual(Fair.inHand(st, smith.holder, AXE), 1, 'the smith keeps it');
  assert.strictEqual(Asks.openOf(st, AXE).length, 1, 'and it is ordered still');
}

// at the gathering: out of the smith's load into the client's hands, the iron the other way, and paid in full by grain, debt and goodwill
for (const poor of [false, true]) {
  const { st, smith, client } = setting(1);
  if (poor) Stores.take(st, client, 'grain', Stores.grainOf(client), { kind: 'plot' });
  Asks.review(st, client);
  const [a] = Asks.openOf(st, AXE);
  assert(a.metal.brings, 'the client means to bring its iron');
  const due = new Map();
  VB['sim/events'].emit(st, 'fairPacks', { household: client.id, due });
  assert(near(due.get(IRON), I.takesOf('axe')), 'the iron is packed for the gathering');
  const load = (h, good, n, more) => {
    st.pawns[h.holder].load = { household: h.id, until: st.t + DAY, cap: 40, lots: [{ good, n, ...more }] }; // lint-allow: owner a test packs a load
    (st.fair ??= { loads: [], round: 0 }).loads.push(h.holder); // lint-allow: owner a test packs a load
    st.agents[h.holder].occasion = 99; // lint-allow: owner a test stands them at a gathering
  };
  load(smith, AXE, 1, { grade: 3 });
  load(client, IRON, 1);
  const grain = Stores.grainOf(client),
    price = a.price * Targets.MADE.get(AXE).gradeWorth(3) - metal;
  VB['sim/events'].emit(st, 'fairMeets', { dealers: [smith.holder] });
  assert.strictEqual(Fair.inHand(st, client.holder, AXE), 1, 'the axe in the client’s hands');
  assert.strictEqual(st.pawns[client.holder].load.lots.find((x) => x.good === AXE).grade, 3, 'with its grade');
  assert(near(Fair.inHand(st, smith.holder, IRON), I.takesOf('axe')), 'the iron in the smith’s');
  assert.strictEqual(Asks.openOf(st, AXE).length, 0, 'the order met');
  assert.strictEqual(Targets.target(st, smith, AXE), 0, 'and out of the smith’s target: no second axe is made');
  if (!poor) assert(near(grain - Stores.grainOf(client), price), 'paid in grain, the metal off');
  else {
    const lent = VB['sim/obligations']
        .due(st, { type: 'household', id: client.id }, 'debtor', 'loan')
        .reduce((n, o) => n + o.lent, 0),
      goodwill = VB['sim/relations'].goodwillOf(st, smith.holder).reduce((n, x) => n + x.balance, 0);
    assert(near(lent + goodwill, price), `a poor one owes it all: ${lent} lent, ${goodwill} goodwill of ${price}`);
  }
}

// an iron pot and a kettle: ordered the same way, made of the smith's metal, the client's taken off the price
for (const [good, bar, n, hours, kind] of [
  ['cookpot/iron', IRON, VB['sim/ironpot'].IRONPOT.iron, VB['sim/ironpot'].IRONPOT.hours, 'ironpot'],
  ['kettle', 'metal/copper', VB['sim/copper'].KETTLE.copper, VB['sim/copper'].KETTLE.hours, 'kettle'],
]) {
  const { st, smith, client } = setting();
  const M = Targets.MADE.get(good);
  Targets.MADE.set(good, { ...M, need: (s, h) => (h === client ? 1 : 0) }); // the wish itself is tests/ironpot.js's and tests/copper.js's
  Stores.put(st, client, bar, n + 1, 'plot');
  Asks.review(st, client);
  const [a] = Asks.openOf(st, good);
  assert(a && a.maker === smith.id, `${good}: ordered of the smith, though it holds the metal`);
  const Q = M.quote();
  assert(near(Q.work, hours * I.smithRate()) && near(Q.metal.n, n), `${good}: the hours and the metal`);
  assert(near(a.price, Q.work + n * Norms.norm('worth', bar)) && a.metal.brings, `${good}: its price, the metal off`);
  Stores.put(st, smith, bar, n + 1, 'plot');
  const keys = [];
  KINDS[kind].available(st, smith, st.farmsteads[smith.farmstead], cal(st.t), (key) => keys.push(key));
  assert.deepStrictEqual(keys, [`${kind}:h${smith.id}`], `${good}: made by the smith, of its own`);
  KINDS[kind].done(st, {}, smith, cal(st.t), smith.holder);
  assert(near(Stores.heldOf(smith, bar), 1) && Stores.heldOf(smith, good) === 1, `${good}: made`);
  Asks.fetchOrders(st, client);
  for (const h of st.households) attach(st, h.holder).auto = false;
  for (let i = 0; i < 24 && !Stores.heldOf(client, good); i++) Sim.advance(st, 1);
  assert(Stores.heldOf(client, good) === 1 && near(Stores.heldOf(smith, bar), 1 + n), `${good}: home, the metal given`);
  Targets.MADE.set(good, M);
  steady(st);
}

// an order stands though its client would do without by now; and a smith takes on no more than the hours a hand can give it
{
  const { st, client, other } = setting();
  Asks.review(st, client);
  T.setCondition(client, 'axe', 1);
  assert.strictEqual(Targets.need(st, client, AXE), 0, 'the client has a sound axe by now');
  Asks.review(st, client);
  assert.strictEqual(Asks.openOf(st, AXE).length, 1, 'the order stands');
  const [a] = Asks.openOf(st, AXE);
  a.n = Targets.TARGET.spareHours / I.forgeHoursOf('axe'); // lint-allow: owner a test fills the smith's year
  T.setCondition(other, 'spade', 0.3);
  Asks.review(st, other);
  assert.strictEqual(Asks.openOf(st, 'tool/spade')[0].maker, null, 'no hours left: another smith, or none');
}

// a bloom in the store that is sold and waits for its buyer leaves the seller as short of iron as if it were gone
{
  const { st, smith, other } = setting(),
    { needValue, KEEPING } = VB['sim/deal'],
    worth = () => {
      VB['sim/seasonal'].goodTargets(st, st.plans.households.get(smith.id), smith);
      return needValue(st, smith, IRON, 1, KEEPING.cap);
    };
  T.setCondition(smith, 'axe', 0.4);
  const bare = worth();
  assert(bare > 0, 'a smith with a worn axe and no iron wants a bloom');
  Stores.put(st, smith, IRON, 1, 'plot');
  VB['sim/gifts'].setAside(st, smith, other, 1, { kind: 'sale', good: IRON, hold: true });
  assert(near(Targets.heldFor(st, smith, IRON), 1), 'its one bloom is sold and not yet fetched');
  assert(near(worth(), bare), `the next is worth as much to it: ${worth()} of ${bare}`);
}

// an order that finds its maker in a later season stands behind those of households gone: the smith closes them as it hears of it, and the
// client's review goes on
{
  const { st, smith, client, other } = setting();
  Asks.review(st, client);
  const [a] = st.asks.open[AXE];
  Object.assign(a, { maker: null, sought: -1 }); // lint-allow: owner a test has the order find nobody last season
  st.asks.open[AXE] = [{ ...a, household: other.id }, { ...a, household: other.id }, a]; // lint-allow: owner a test leaves the orders of a household gone
  other.dissolved = true; // lint-allow: owner a test ends a household
  Asks.review(st, client);
  assert.deepStrictEqual(st.asks.open[AXE], [a], 'the orders of the household gone are closed');
  assert.strictEqual(a.maker, smith.id, 'its own is taken');
  assert.strictEqual(Targets.target(st, smith, AXE), 1, 'and heard by the smith');
}

// a village that gathers with none, whose tools go to the smithy of another: it orders of that smith too
{
  const st = tinyState(
    tinyWorld(Array.from({ length: 14 }, () => '.'.repeat(70))),
    [
      { at: [16, 8], farms: 1, sizes: [6] },
      { at: [30, 8], farms: 1, sizes: [6] },
    ],
    { seed: 4 },
  );
  const [smith, client] = st.households;
  VB['sim/facilityrecords'].seedOn(st, st.farmsteads[smith.farmstead], 'smithy');
  setTools(client, 1, 1);
  T.setCondition(client, 'axe', 0.3);
  assert(!Asks.dealsWith(st, client).includes(st.farmsteads[smith.farmstead].village), 'they do not gather together');
  assert.strictEqual(I.forgeOf(st, client).household, smith.id, 'but its tools go there');
  Asks.review(st, client);
  assert.strictEqual(Asks.openOf(st, AXE)[0].maker, smith.id, 'and so does its order');
}

// a mending at the forge: the iron the client brought while there is any, else the smith's, owed for besides the work (the way there and
// home, and the paying: tests/mending.js)
for (const iron of [1, 0]) {
  const { st, smith, client } = setting(iron);
  T.setCondition(client, 'axe', 0.6);
  Stores.put(st, smith, IRON, 1, 'plot');
  const took = I.TOOLS.mendIron * T.TOOLSET.axe.part,
    grain = Stores.grainOf(client);
  layTools(st, client, st.farmsteads[smith.farmstead], ['axe'], iron ? took : 0);
  const had = Stores.heldOf(smith, IRON);
  KINDS.mendtools.done(st, { client: client.id, tool: 'axe' }, smith);
  assert(T.condition(client, 'axe') > 0.6, 'mended');
  assert(near(had - Stores.heldOf(smith, IRON), took), 'of the iron at the forge');
  assert(near(client.mending.iron, 0), 'what the client brought first');
  const price = I.mendPrice('axe') + (iron ? 0 : took * Norms.norm('worth', IRON));
  assert(near(client.mending.due, price) && Stores.grainOf(client) === grain, `owed until it is fetched: ${price}`);
  steady(st);
}
console.log('toolorder ok: finished tools, pots and kettles to order, cheaper with the metal brought');
