// @suite integration
// Rowing to the rite of a church over the sea (Kim, 29 Dec 2026: up to 6 hours, a day's outing; VB-2394; sim/venues rowers, sim/journeys outing): a
// household with a boat, whose own village has no church larger than a chapel, goes to the nearest within RITE.row hours and is home the same
// evening. On a small constructed state: two islands with a sound between.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { DAY, RITE, TICKS } = VB['sim/rules'],
  Venues = VB['sim/venues'],
  { ofAge } = VB['sim/ages'],
  { islandOf, landingOf } = VB['sim/sea'],
  { tileAt } = VB['sim/pose'];
const D = 13; // summer, the second day: no ice, and no meeting
function made(sound = 6) {
  const st = tinyState(
      tinyWorld(Array(20).fill('.'.repeat(14) + '~'.repeat(sound) + '.'.repeat(14)), { seed: 3 }),
      [
        { at: [8, 10], farms: 2, sizes: [6, 6] },
        { at: [20 + sound, 10], farms: 2, sizes: [5, 5] },
      ],
      { seed: 5 },
    ),
    [a, b] = st.villages,
    w = st.w;
  for (const v of st.villages) v.green = true;
  a.riteDays = [5, 10, 11];
  b.riteDays = [5, 1, 11];
  for (const hh of st.households) hh.grain.barley += 2000;
  const fac = VB['sim/facilities'].found(st, 'church', b.center + 2, { type: 'village', id: b.id });
  fac.built = st.t;
  // a boat for the first farm of the west alone
  const hh = st.households[st.farmsteads[a.farmsteads[0]].household],
    tile = landingOf(w, a.center),
    water = [0, 1, 2, 3, 4, 5].map((k) => w.nb[tile * 6 + k]).find((j) => j >= 0 && w.ocean[j]);
  hh.boat = { tile, water, house: st.farmsteads[hh.farmstead].house, built: st.t, tarred: st.t, structure: 1 };
  st.t = D * DAY;
  st.tick = Math.round(st.t * TICKS);
  for (const x of st.households) for (const m of x.members) st.pawns[m].traits[VB['sim/traits'].IDX.piety] = 1;
  return { st, a, b, hh, fac };
}
const at = (st, id) => islandOf(st.w, tileAt(st, ...Sim.placeOf(st, st.agents[id])));
const call = (st) => {
  st.occasions.length = 0;
  Venues.callRites(st);
  return st.occasions.find((o) => o.kind === 'rite');
};

const { st, a, b, hh, fac } = made();
st.rng.occasions.fix = 0; // every draw won
const o = call(st),
  grown = hh.members.filter((m) => ofAge(st, st.pawns[m])),
  crew = o.asked.filter((g) => g.boat);
assert.strictEqual(o.village, b.id);
assert.strictEqual(crew.length, Math.min(RITE.boat, grown.length - 1), 'a boatful, one left to keep the house');
assert.ok(crew.length >= 1 && crew.every((g) => hh.members.includes(g.id)), 'none of the farm with no boat');
assert.ok(crew[0].hours > 0 && crew[0].hours <= RITE.row);
delete st.rng.occasions.fix;

// there by noon, home by night
const ids = crew.map((g) => g.id),
  west = islandOf(st.w, a.center),
  east = islandOf(st.w, b.center);
let words = '';
while (st.t < o.start + 1) {
  Sim.advance(st, 0.5);
  checkState(st);
  if (st.t < o.start && st.agents[ids[0]].journey === 'walk') words = Sim.describe(st, ids[0]);
}
assert.match(words, /Rowing to the rite/);
assert.ok(
  ids.every((id) => at(st, id) === east && st.agents[id].occasion === o.id),
  'at the church over the sea',
);
assert.ok(VB['sim/encounters'].present(st, o.id).length >= ids.length, 'and among those present');
assert.strictEqual(st.away.filter((s) => s.boat).length, 1, 'one of them has the boat');
while (st.t < (D + 1) * DAY - 1) {
  Sim.advance(st, 0.5);
  checkState(st);
}
assert.ok(
  ids.every((id) => at(st, id) === west && st.agents[id].away === undefined),
  'home the same evening',
);
assert.ok(hh.boat && hh.boat.tile === landingOf(st.w, a.center), 'and the boat on its shore');
const told = st.record.find((e) => e && e.kind === 'rite' && e.n >= ids.length);
assert.match(told.text, /from other villages/);
assert.ok(
  b.lastRite.came.length === told.n && ids.every((id) => b.lastRite.came.includes(id)),
  'kept for the card of the rite',
);

// not beyond RITE.row hours, not to a chapel, nor where its own village has a church as large
const none = (x, why) => {
  x.st.rng.occasions.fix = 0;
  assert.ok(!(call(x.st)?.asked ?? []).some((g) => g.boat), why);
};
const row = RITE.row;
RITE.row = 2;
none(made(), 'too far');
RITE.row = row;
{
  const x = made();
  x.fac.kind = 'chapel';
  none(x, 'a chapel');
  const y = made(),
    own = VB['sim/facilities'].found(y.st, 'church/small', y.a.center - 2, { type: 'village', id: y.a.id });
  own.built = y.st.t;
  none(y, 'its own church');
}
console.log(
  `churchrow ok: ${ids.length} rowed ${crew[0].hours.toFixed(1)} hours to the ${fac.kind} of ${b.name} and were home that evening`,
);
