// @suite integration
// Roof tiles (VB-368, VB-369; sim/tilery, sim/roof): a well-off head orders tiles for its roof, a potter whose neighbours ask for them builds
// a tile kiln and fires them, and the roof laid wears slower and gives the couple standing. Populous at seed 8 on the small island.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { island } = require('./lib/probe.js'),
  Roof = VB['sim/roof'],
  Tilery = VB['sim/tilery'],
  S = VB['sim/workshops'],
  T = VB['sim/targets'],
  Asks = VB['sim/asks'],
  Stores = VB['sim/stores'],
  Records = VB['sim/facilityrecords'],
  { KINDS } = VB['sim/kinds'],
  { HOUSE, houseTerm, houseCondition } = VB['sim/house'],
  { YEAR } = VB['sim/rules'],
  { setAutoOff } = require('./lib/byhand.js')(VB),
  { checkState } = require('./lib/invariants.js');
const { ROOF, GOOD } = Roof,
  { TILERY } = Tilery;
const near = (a, b, m) => assert(Math.abs(a - b) < 1e-6, `${m}: ${a}, ${b}`);
const st = Sim.seed(island(8), 8, 'populous'),
  farmOf = (h) => st.farmsteads[h.farmstead],
  live = st.liveHouseholds.map((id) => st.households[id]).filter((h) => h.farmstead !== null && h.holder !== null);
const hold = (h, good, n) => {
  if (Stores.heldOf(h, good) > 0) Stores.take(st, h, good, Stores.heldOf(h, good), 'tilefire');
  if (n > 0) Stores.put(st, h, good, n, 'tilefire');
};
const grain = (h, n) => (h.grain = { ...h.grain, barley: n });
const posted = (kind, h, c) => {
  const out = [];
  KINDS[kind].available(st, h, farmOf(h), c, (key, site, extra) => out.push({ key, site, ...extra }));
  return out;
};
const spring = { season: 0, sday: 1 },
  winter = { season: 3, sday: 1 };

// ---- who wants a tile roof: a head well off beside its neighbours, for whom its standing is worth more than it costs ----
const hh = live.find((h) => st.villages[farmOf(h).village].farmsteads.length > 2),
  f = farmOf(hh);
for (const h of live) grain(h, 300);
assert(!Roof.wants(st, hh), 'one no richer than its neighbours does not');
grain(hh, 20000);
assert(Roof.worth(st, hh) > Roof.cost(st, f) && Roof.wants(st, hh), 'a well-off one does');
assert.strictEqual(T.need(st, hh, GOOD), ROOF.tiles, 'it needs the tiles of a roof');

// ---- it asks; with no tile kiln about nobody takes the order, and a potter near clay reckons one worth building ----
Asks.review(st, hh);
const ask = Asks.openOf(st, GOOD).find((a) => a.household === hh.id);
assert(ask && ask.maker === null && ask.n === TILERY.lot, `a back load asked, of nobody yet (${JSON.stringify(ask)})`);
const potter = live.find((h) => h !== hh && farmOf(h).village === f.village),
  g = farmOf(potter);
potter.digAt = { house: g.house, year: 0, clay: g.house, 'ore/bog': -1, 'ore/iron': -1, peat: -1, far: false };
const gain = () => S.gainOf(st, potter, g, S.SHOPS.get('tilekiln'));
assert.strictEqual(gain(), 0, 'no pottery, no tile kiln');
Records.seedOn(st, g, 'pottery');
assert(gain() > 0, 'a potter gains by the orders nobody serves');
const shop = S.SHOPS.get('tilekiln');
assert(gain() * S.WORKSHOP.repay >= S.costOf(shop), 'one roof asked for repays a kiln: all its loads count');
assert(
  shop.craft === 'pottery' && shop.rival(st, potter) && !shop.rival(st, hh),
  'only the best potters about think of one',
);
assert.strictEqual(T.MADE.get(GOOD).most(st, potter, g, 200), 0, 'but fires no tiles in the pots’ kiln');
assert.strictEqual(posted('tilefire', potter, spring).length, 0);
Records.seedOn(st, g, 'tilekiln');

// ---- the kiln standing it is ordered of the potter, who hears of it at once and fires it ----
ask.sought = -1;
Asks.review(st, hh);
assert.strictEqual(ask.maker, potter.id, 'ordered of the potter');
assert.strictEqual(T.target(st, potter, GOOD), 2, 'the order is in its target');
VB['sim/pottery'].potInUse(st, potter);
hold(potter, 'clay', 3);
hold(potter, 'wood', 60);
const [job] = posted('tilefire', potter, spring);
assert(job && job.hours === Tilery.hoursOf(2), 'two loads to fire');
const wood = Stores.heldOf(potter, 'wood');
assert.strictEqual(Tilery.fired(st, potter, job), 2);
near(wood - Stores.heldOf(potter, 'wood'), 2 * TILERY.wood, 'its wood');
assert.strictEqual(Stores.heldOf(potter, 'clay'), 0, 'its clay');
assert.strictEqual(Stores.heldOf(potter, GOOD), 2);
assert.strictEqual(VB['sim/fair'].spare(st, potter, GOOD), 2, 'its tiles go to the gathering');
assert.strictEqual(posted('tilefire', potter, spring).length, 0, 'the order made: no more');

// ---- the roof laid: all its tiles home, in the slack of the year; it wears slower and gives standing, kept with the house ----
hold(hh, GOOD, ROOF.tiles - 1);
assert.strictEqual(posted('laytiles', hh, winter).length, 0, 'a load short');
hold(hh, GOOD, ROOF.tiles);
assert.strictEqual(posted('laytiles', hh, spring).length, 0, 'not at the sowing');
assert.strictEqual(posted('laytiles', hh, winter).length, 1, 'in winter');
const term = houseTerm(st, f) / houseCondition(st, f),
  parts = () => VB['sim/society'].standingParts(st, st.pawns[hh.holder]).map((x) => x[0]);
KINDS.laytiles.done(st, { kind: 'laytiles', farm: f }, hh);
assert(f.roof === 'tile' && Stores.heldOf(hh, GOOD) === 0, 'laid');
near(houseTerm(st, f) / houseCondition(st, f), term + HOUSE.gain.tile, 'its standing');
assert(parts().includes('A well-kept house under tiles'), `the standing's words (${parts()})`);
const c0 = houseCondition(st, f);
st.t += YEAR / 4;
near((c0 - houseCondition(st, f)) * 4, HOUSE.wear - HOUSE.wearTile, 'what it wears a year');
st.t -= YEAR / 4;
assert(!Roof.wants(st, hh) && T.need(st, hh, GOOD) === 0, 'one roof a house');
const V = Sim.farmView(st, f.id).roof;
assert(V.kind === 'tile' && !V.ok && /has a tile roof/.test(V.why), 'as the page reads it');
VB['sim/house'].newHouse(st, f);
assert.strictEqual(f.roof, 'tile', 'kept when the house is built up');
delete potter.digAt;
assert.deepStrictEqual(checkState(st).slice(0, 3), [], 'the state holds');

// ---- as a task of the plan: the head orders the tiles whatever its grain, and lays them outside the slack ----
{
  const st = Sim.seed(island(8), 8, 'populous'),
    h = st.liveHouseholds.map((id) => st.households[id]).find((x) => x.farmstead !== null && x.holder !== null),
    f = st.farmsteads[h.farmstead];
  Sim.inhabit(st, h.holder);
  setAutoOff(st, h.holder);
  assert(!Roof.wants(st, h));
  assert.strictEqual(Sim.plan(st, h.holder, 'add', { tileroof: f.house }), true);
  assert(Roof.wants(st, h), 'planned, it is wanted');
  assert.match(String(Sim.plan(st, h.holder, 'add', { tileroof: f.house })), /planned already/);
  Sim.advance(st, 24);
  assert(
    Asks.openOf(st, GOOD).some((a) => a.household === h.id),
    'its tiles are asked for within the day',
  );
  st.plans.households.get(h.id).dirty = false;
  assert.strictEqual(VB['sim/kinds'].GOALS.tileroof.ask(st, h.id), false, 'asked for once: no more reviews for it');
  Stores.put(st, h, GOOD, ROOF.tiles, 'tilefire');
  for (let d = 0; d < 20 && f.roof !== 'tile'; d++) Sim.advance(st, 24);
  assert.strictEqual(f.roof, 'tile', 'laid in spring, by the plan');
  assert.deepStrictEqual(checkState(st).slice(0, 3), [], 'the state holds');
}
console.log('tileroof ok: ordered by a well-off head, fired at a tile kiln, laid for its standing');
