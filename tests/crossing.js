// @suite integration
// A boat between islands (Kim, 25 Dec 2026; sim/sea, sim/boating): one of a household takes its boat over the open sea with grain for kin, or
// to fetch what kin give, and home again; the boat is out meanwhile and not fished from; none goes while the sea is shut by its ice, nor
// is anyone out on it at night; a boat whose rower dies on the other island is lost.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const { passage } = VB['sim/boating'],
  { BOATS, landingOf, seaWay, rowHours, islandOf } = VB['sim/sea'],
  { fishingPlace } = VB['sim/drying'],
  { tileAt, placeOf } = VB['sim/pose'],
  { killPawn } = VB['sim/lifecycle'],
  Stores = VB['sim/stores'];
const { DAY, SPEED } = VB['sim/rules'];
const LAND = 14;
// two villages on islands `sea` tiles of water apart, the first one's household with a boat (`owner`: whose)
function islands(sea, owner = 0) {
  const row = '~~~' + '.'.repeat(LAND) + '~'.repeat(sea) + '.'.repeat(LAND) + '~~~',
    open = Array(3).fill('~'.repeat(row.length)),
    w = tinyWorld([...open, ...Array(9).fill(row), ...open], { seed: 7 }),
    st = tinyState(
      w,
      [
        { at: [4 + LAND / 2, 7], farms: 1, sizes: [5] },
        { at: [2 + LAND + sea + LAND / 2, 7], farms: 1, sizes: [5] },
      ],
      { seed: 7 },
    ),
    [a, b] = st.households;
  for (const hh of [a, b]) VB['sim/projectplans'].dropAll(st, 'household', hh.id);
  const hh = st.households[owner],
    f = st.farmsteads[hh.farmstead],
    tile = landingOf(w, st.villages[f.village].center),
    water = [0, 1, 2, 3, 4, 5].map((k) => w.nb[tile * 6 + k]).find((j) => j >= 0 && w.ocean[j]);
  hh.boat = { tile, water, house: f.house, built: st.t, tarred: st.t };
  return { st, w, a, b };
}
const to = (st, h) => Sim.advance(st, (((h - (st.t % DAY)) % DAY) + DAY) % DAY || DAY); // to the next h:00
const summer = (st) => {
  while (VB['sim/rules'].cal(st.t).season !== 1) Sim.advance(st, DAY);
  to(st, 7);
};
const give = (st, a, b, n) => {
  Stores.put(st, a, 'grain', 2000, 'harvest', { barley: 2000 });
  const carrier = VB['sim/exchange'].carrierOf(st, a);
  assert(carrier >= 0, 'one of the household is free to go');
  const r = VB['sim/commands'].issue(st, {
    actor: a.holder,
    verb: 'give',
    target: b.id,
    args: { good: 'grain', n, carrier },
    source: 'help',
  });
  assert.strictEqual(r, true, 'the gift is given: ' + r);
  return carrier;
};

// ---- the way: shore to shore over the sea, straight, bounded by a day's rowing ----
{
  const { st, w, a, b } = islands(20),
    [u, v] = st.villages.map((x) => landingOf(w, x.center)),
    p = seaWay(w, u, v);
  assert(p && p[0] === u && p[p.length - 1] === v, 'a way from landing to landing');
  assert(
    p.slice(1, -1).every((t) => w.ocean[t]),
    'over the sea alone',
  );
  assert(islandOf(w, u) !== islandOf(w, v), 'on two islands');
  assert.deepStrictEqual(seaWay(w, v, u), p.slice().reverse(), 'the same way back');
  assert.strictEqual(rowHours(p), (BOATS.put + BOATS.pace * (p.length - 1)) / SPEED);
  summer(st);
  const go = passage(st, a, b.farmstead);
  assert(
    go && go.hours > rowHours(p) && go.hours < rowHours(p) + 4,
    `the walks and the rowing: ${go && go.hours} hours`,
  );
  assert.strictEqual(passage(st, b, a.farmstead), null, 'none for a household with no boat');
  const wide = islands(170);
  summer(wide.st);
  assert.strictEqual(passage(wide.st, wide.a, wide.b.farmstead), null, 'none over a sea wider than a day at the oars');
}

// ---- there and back with a gift ----
{
  const { st, w, a, b } = islands(20);
  summer(st);
  const f = st.farmsteads[a.farmstead],
    id = give(st, a, b, 40),
    j = st.away.find((x) => x.pawn === id),
    home = a.boat.tile;
  assert(j && j.why === 'carry' && j.boat && j.boat.hh === a.id && j.boat.home === home, 'he goes by the boat');
  const place = fishingPlace(st, a, f);
  assert(!place || !place.boat, 'nobody fishes from a boat that is out');
  assert.strictEqual(passage(st, a, b.farmstead), null, 'nor does another go by it');
  let rowed = 0,
    landed = false;
  const t0 = st.t;
  while (st.away.includes(j) && st.t < t0 + 3 * DAY) {
    Sim.advance(st, 0.2);
    const at = tileAt(st, ...placeOf(st, st.agents[id]));
    if (w.ocean[at]) rowed++;
    if (islandOf(w, at) === islandOf(w, st.farmsteads[b.farmstead].house)) landed = true;
    assert.deepStrictEqual(checkState(st), [], 'invariants on the way');
  }
  assert(landed && rowed > 2, `he rows over and lands (${rowed} looks, five an hour)`);
  assert(!st.away.includes(j), 'and is home again');
  assert(a.boat && a.boat.tile === home, 'the boat with him, at its shore');
  assert.strictEqual(st.routeFallbacks, 0, 'no walk was a line drawn over the sea');
}

// ---- asked of kin over the sea: the asker's household fetches it by its own boat ----
{
  const { st, a, b } = islands(20);
  summer(st);
  const { farOf } = VB['sim/exchange'];
  assert.strictEqual(farOf(st, b, a), false, 'fetched by the asker, whose boat it is');
  assert.strictEqual(farOf(st, a, b), true, 'carried by the giver, whose boat it is');
  a.boat = null;
  assert.strictEqual(farOf(st, a, b), null, 'with no boat, beyond reach');
}

// ---- grain bought over the sea: the buyer's own boat takes the goods out and the grain home ----
{
  const { st, w, a, b } = islands(20),
    Food = VB['sim/foodbuy'];
  summer(st);
  Stores.take(st, a, 'grain', Stores.grainOf(a) * 0.9, 'away');
  Stores.put(st, a, 'tar', 6, 'away');
  Stores.put(st, b, 'grain', 5000, 'harvest', { barley: 5000 });
  const buy = Food.bestBuy(st, a, Food.shortOf(st, a));
  assert(buy && buy.from === b, 'the other island sells');
  assert.strictEqual(buy.price.days, 0, 'for goods alone: too far to work there');
  const had = [Stores.grainOf(a), Stores.heldOf(b, 'tar')],
    args = { basis: 'food', wants: { good: 'grain', n: buy.n }, gives: buy.price };
  Food.buyFood(st, a);
  if (!st.away.some((j) => j.boat))
    VB['sim/commands'].issue(st, { actor: a.holder, verb: 'offer', target: b.holder, args, source: 'player' });
  const j = st.away.find((x) => x.boat);
  assert(j && j.why === 'fetch', 'one of the buyer sets out by the boat');
  for (let k = 0; k < 3 * DAY && st.away.includes(j); k++) Sim.advance(st, 1);
  assert(!st.away.includes(j) && a.boat, 'home, and the boat');
  assert(Stores.heldOf(b, 'tar') > had[1], "the tar is the seller's");
  assert(Stores.grainOf(a) > had[0], "the grain the buyer's");
  a.boat = null;
  assert.strictEqual(Food.bestBuy(st, a, 500), null, 'without a boat nobody there is asked');
  assert.deepStrictEqual(checkState(st), [], 'invariants after it');
  assert(!w.ocean[tileAt(st, ...placeOf(st, st.agents[j.pawn]))]);
}

// ---- nobody is out at sea at night: too late in the day, he waits by the boat ----
{
  const { st, w, a, b } = islands(60);
  summer(st);
  to(st, 14);
  const id = give(st, a, b, 40);
  for (let k = 0; k < 4 * DAY; k++) {
    Sim.advance(st, 1);
    const h = st.t % DAY;
    if (h >= 19 || h < 6) assert(!w.ocean[tileAt(st, ...placeOf(st, st.agents[id]))], `at ${h}:00 he is on land`);
  }
  assert.strictEqual(st.agents[id].away, undefined, 'home within four days');
}

// ---- given in the evening, he rows over from 6:00; the sea shut or the boat gone by then, he stays and what he was to bring goes back ----
for (const lost of [false, true]) {
  const { st, w, a, b } = islands(20);
  summer(st);
  to(st, 18);
  const id = give(st, a, b, 40),
    e = st.consignments[0];
  assert(e && e.pawn === id && e.sea, 'the gift waits for the morning');
  if (lost) a.boat = null;
  while (st.t % DAY > 7 || st.t % DAY < 5.85) {
    Sim.advance(st, 0.1);
    assert.strictEqual(st.agents[id].away, undefined, 'at home until 6:00');
  }
  Sim.advance(st, 0.1);
  const j = st.away.find((x) => x.gift === e.gift);
  assert.strictEqual(!!j, !lost, 'sets out by the boat, if there is one');
  if (j) assert(j.boat && j.boat.hh === a.id, 'the boat goes with him');
  let back = 0;
  for (let k = 0; k < 6 * DAY; k++) {
    const waits = st.consignments.length,
      had = Stores.grainOf(a);
    Sim.advance(st, 1);
    if (waits && !st.consignments.length) back = Stores.grainOf(a) - had;
    assert.deepStrictEqual(checkState(st), [], 'invariants all along');
  }
  assert(st.consignments.length === 0 && !st.away.some((x) => x.gift === e.gift), 'over and home, or let go');
  const got = b.ledger.some((x) => x.kind === 'gift' && x.n > 0);
  assert.strictEqual(got, !lost, `the grain ${lost ? 'never came' : 'came'}`);
  if (lost) assert(back > 30, `and is in its own store again (${back})`);
  assert(!w.ocean[tileAt(st, ...placeOf(st, st.agents[id]))]);
}

// ---- shut by its ice the sea is not crossed ----
{
  const { st, w, a, b } = islands(20);
  summer(st);
  const td = VB['sim/climate'].tileDates(w, st.climate.warmth),
    p = seaWay(w, a.boat.tile, landingOf(w, st.villages[1].center)),
    was = td.dates.slice(),
    D = VB['sim/climate'].DATES;
  assert(passage(st, a, b.farmstead), 'open in summer');
  td.dates[6 * p[5] + D.indexOf('soundShut')] = 0;
  td.dates[6 * p[5] + D.indexOf('open')] = 1000;
  assert.strictEqual(passage(st, a, b.farmstead), null, 'shut by one tile of ice on the way');
  td.dates.set(was);
}

// ---- a rower who dies on the other island leaves the boat there ----
{
  const { st, w, a, b } = islands(20);
  summer(st);
  const id = give(st, a, b, 40),
    over = islandOf(w, st.farmsteads[b.farmstead].house);
  for (let k = 0; k < 60 && islandOf(w, tileAt(st, ...placeOf(st, st.agents[id]))) !== over; k++) Sim.advance(st, 0.2);
  killPawn(st, id, 'illness');
  assert.strictEqual(a.boat, null, 'the boat is lost');
  assert.deepStrictEqual(checkState(st), [], 'invariants after it');
}
console.log('crossing ok');
