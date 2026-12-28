// @suite integration
// Where the people gather once a church stands (VB-2178; Kim, 6 and 27 Dec 2026; sim/venues commonPlace, riteSeat): the village evening at
// the village's own church of any size, the season's rite at the nearest church larger than a chapel within RITE.reach, by the days of the
// village it stands in, else in the chapel, else on the green. On a small constructed state: three villages in a row.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { DAY, RITE } = VB['sim/rules'],
  Venues = VB['sim/venues'],
  { hoursBetween } = VB['sim/villagehours'];
const rows = Array.from({ length: 20 }, () => '.'.repeat(60)),
  st = tinyState(
    tinyWorld(rows, { seed: 3 }),
    [10, 28, 46].map((x) => ({ at: [x, 10], farms: 3, sizes: [4, 4, 4] })),
    { seed: 5 },
  ),
  [a, b, c] = st.villages;
for (const v of st.villages) {
  v.green = true;
  v.riteDays = [v.id, v.id + 5, v.id + 6];
}
const table = (ab, bc, ac) => (st.villageHours = [[0, ab, ac], [ab, 0, bc], [ac, bc, 0]]); // prettier-ignore
table(1.5, 1.5, 3);
st.rng.occasions.fix = 0; // every draw won
const church = (v, kind) => {
  const tile = v.center + 2,
    fac = VB['sim/facilities'].found(st, kind, tile, { type: 'village', id: v.id });
  fac.built = st.t;
  return fac;
};
const called = (kind, call, day) => {
  st.t = day * DAY;
  st.tick = Math.round(st.t * VB['sim/rules'].TICKS);
  st.occasions.length = 0;
  call(st);
  return st.occasions.filter((o) => o.kind === kind);
};
const evenings = () => called('evening', Venues.callEvenings, 3),
  rites = (day) => called('rite', Venues.callRites, day);
const adults = (v) =>
  v.farmsteads
    .flatMap((f) => st.households[st.farmsteads[f].household].members)
    .filter((id) => VB['sim/ages'].ofAge(st, st.pawns[id]));
const asked = (o, v) => adults(v).filter((id) => o.asked.some((g) => g.id === id)).length;

// no church: each on its own green
assert.ok(evenings().every((o) => o.church === undefined && o.tile === st.villages[o.village].center));
assert.deepStrictEqual(
  rites(0).map((o) => o.village),
  [a.id],
);

// a chapel takes over its own village's evening, and its rite while no larger church is near; no other village's
const chapel = church(a, 'chapel');
let ev = evenings();
assert.strictEqual(ev.length, 3);
assert.deepStrictEqual([ev[0].tile, ev[0].church], [chapel.tile, 'chapel']);
assert.ok(ev[1].church === undefined && ev[2].church === undefined, 'the others stay on their greens');
assert.strictEqual(rites(0)[0].church, 'chapel');
assert.strictEqual(rites(1)[0].village, b.id, 'b keeps its own rite');

// one being raised gathers nobody
const small = church(b, 'church/small');
small.built = null;
assert.ok(rites(1)[0].church === undefined, 'on the green until it stands');
small.built = st.t;

// a small church in b: a and c, 1.5 hours away, keep their rites there on b's days, and all of their adults may come; a keeps its evening
assert.strictEqual(rites(0).length, 0, "a's own rite is no longer held");
assert.strictEqual(rites(2).length, 0, "nor c's");
const [r] = rites(1);
assert.deepStrictEqual([r.village, r.tile, r.church], [b.id, small.tile, 'church/small']);
for (const v of [a, b, c]) assert.strictEqual(asked(r, v), adults(v).length, `the adults of village ${v.id} are asked`);
ev = evenings();
assert.deepStrictEqual(
  ev.map((o) => o.church),
  ['chapel', 'church/small', undefined],
);
assert.ok(r.overrides && !ev[0].overrides, 'a holy day: work stops for the rite, not for the evening');
// their own rite wherever it is held: a pull as strong as at home, not the visitor's, which falls with the walk
st.rng.occasions.fix = RITE.come * 0.9;
assert.strictEqual(asked(rites(1)[0], c), adults(c).length);
st.rng.occasions.fix = 0;

// beyond the reach a village keeps its own
table(1.5, RITE.reach + 0.1, 3);
assert.strictEqual(rites(2)[0].village, c.id);
assert.strictEqual(asked(rites(1)[0], c), 0);
table(1.5, 1.5, 3);

// two large churches: each its own village's, and the one between by the nearest
church(c, 'church');
table(1.5, 1.2, 1.9);
assert.deepStrictEqual(
  rites(1).map((o) => o.village),
  [b.id],
);
assert.deepStrictEqual(
  rites(2).map((o) => o.village),
  [c.id],
);
assert.strictEqual(rites(0).length, 0, 'a goes to b, the nearer');

// lived through: they walk to the church, stand before it and are led there, and the log says where
delete st.rng.occasions.fix;
st.occasions.length = 0;
st.t = 0;
st.tick = 0;
let most = 0;
while (st.t < 4 * DAY - 1) {
  Sim.advance(st, 0.5);
  for (const o of st.occasions)
    if (o.kind === 'evening' && o.village === b.id)
      most = Math.max(most, VB['sim/encounters'].present(st, o.id).length);
}
Sim.advance(st, 2);
assert.ok(most >= 3, `${most} stood at the church of b`);
const told = st.record.find((e) => e && e.kind === 'greenEvening' && e.village === b.id);
assert.ok(told && told.text.includes(`at the church of ${b.name}`), told && told.text);
assert.ok(!st.occasions.some((o) => o.kind === 'evening'));
checkState(st);
const again = Sim.load(st.w, JSON.parse(JSON.stringify(Sim.save(st))));
Venues.callEvenings(again);
assert.ok(
  again.occasions.some((o) => o.church === 'chapel'),
  'a church is one after a load',
);
// holy days (VB-2402; sim/faith): by its parish's teaching work rests for the rites (as a rule), for the week's evening too, or for neither
{
  const rests = (x) => {
    for (const v of st.villages) v.teaching = [0.5, x];
    const o = [rites(1)[0], evenings()[0]];
    return o.map((o) => [((o.start % DAY) + DAY) % DAY, o.overrides]);
  };
  const { EVENING } = VB['sim/rules'];
  assert.deepStrictEqual(rests(0.5), [[RITE.hour, true], [EVENING.hour, false]]); // prettier-ignore
  assert.deepStrictEqual(rests(0), [[RITE.hour, false], [EVENING.hour, false]]); // prettier-ignore
  assert.deepStrictEqual(rests(1), [[RITE.hour, true], [EVENING.hour - EVENING.holy, true]]); // prettier-ignore
}
console.log('churchgoing ok');
