// @suite integration
// A church a village raises together (Kim, 27 Dec 2026; sim/parish): the vote, the plan its alderman lays, its timber and days of work, and the
// standing shared by those who raised it. On a small constructed state.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState, aldermen } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { YEAR, DAY } = VB['sim/rules'],
  Parish = VB['sim/parish'],
  Works = VB['sim/works'],
  Records = VB['sim/facilityrecords'],
  { due } = VB['sim/obligations'],
  { statusOf } = VB['sim/society'];
const rows = Array.from({ length: 20 }, (_, y) => (y < 5 ? 'F'.repeat(24) : '.'.repeat(24))),
  st = tinyState(tinyWorld(rows, { seed: 3 }), [{ at: [11, 10], farms: 4, sizes: [6, 6, 5, 6] }], { seed: 5 }),
  v = st.villages[0],
  houses = v.farmsteads.map((id) => st.households[st.farmsteads[id].household]),
  PIETY = VB['sim/traits'].IDX.piety,
  piety = (x) => houses.forEach((hh) => (st.pawns[hh.holder].traits[PIETY] = x));
st.w.metres ??= 300;
aldermen(st);
Works.WORKS.on.church = Works.WORKS.on.bridge = false; // no farm gives one alone here
for (const k of Works.CHURCHES) Works.WORKS.flock[k] = 5;

// the size put to the vote: what four farms' days raise in PARISH.years
assert.strictEqual(Parish.sizeFor(st, v), 'chapel', 'four farms raise a chapel');
const years = Parish.PARISH.years;
Parish.PARISH.years = 9;
assert.strictEqual(Parish.sizeFor(st, v), 'church', 'the more hands the larger');
Parish.PARISH.years = years;

// the vote: the pious with grain to spare speak for it
for (const hh of houses) hh.grain.barley += 3000;
piety(0);
Parish.meeting(st, v);
assert.strictEqual(v.parish, undefined, 'the impious raise none');
piety(1);
Parish.meeting(st, v);
assert.strictEqual(v.parish.kind, 'chapel');

// raised: its timber fetched, its days owed, its churchyard taken
const start = st.t,
  owed = new Set();
let timber = 0;
while (st.t < start + 2 * YEAR && !Works.churchOf(st, v.id)?.built) {
  Sim.advance(st, DAY / 4);
  for (const j of st.jobs.values()) if (j.kind === 'timber' && j.owner.type === 'village') timber++;
  for (const o of due(st, { type: 'village', id: v.id }, 'creditor', 'days'))
    if (o.source === 'routine') owed.add(o.debtor.id);
}
const fac = Works.churchOf(st, v.id);
assert.ok(fac && fac.built, 'it stands within two years');
assert.deepStrictEqual(fac.owner, { type: 'village', id: v.id });
assert.ok(timber > 0, 'its timber was felled for it');
assert.ok(owed.size >= 3, 'its farms owed days');
assert.strictEqual(v.parish, undefined);
checkState(st);

// its name is shared by those who raised it, by their hours
const share = (id) => statusOf(st, id).from.find((x) => x.k === 'works')?.v ?? 0,
  hands = Object.keys(fac.hands).filter((id) => st.pawns[id].alive),
  sum = Object.keys(fac.hands).reduce((n, id) => n + share(+id), 0);
assert.ok(hands.length > 4, 'many worked on it');
assert.ok(sum > 0 && sum <= Works.WORKS.term.chapel + 1e-9, 'together no more than its giver alone would have');

// it can grow: the next question is of a larger one, on the same tile
Parish.PARISH.years = 9;
houses.forEach((hh) => (hh.grain.barley += 3000));
Parish.meeting(st, v);
assert.strictEqual(v.parish.kind, 'church');
const again = Sim.load(st.w, JSON.parse(JSON.stringify(Sim.save(st))));
assert.deepStrictEqual(again.villages[0].parish, v.parish, 'saved and loaded');
while (st.t < start + 3 * YEAR && v.parish) Sim.advance(st, DAY / 4);
assert.strictEqual(Records.at(st, fac.tile).kind, 'church', 'raised in the same churchyard');
assert.ok(fac.built, 'while the chapel stands');
Parish.PARISH.years = years;

// no churchyard on the one way between two lands: nobody crosses it, as a house
{
  const land = Array.from({ length: 12 }, (_, y) => (y === 5 ? '~~~~~~.~~~~~~~~~' : '.'.repeat(16))),
    s2 = tinyState(tinyWorld(land, { seed: 3 }), [{ at: [6, 9], farms: 3, sizes: [4, 4, 4] }], { seed: 5 }),
    f = s2.farmsteads[s2.villages[0].farmsteads[0]];
  s2.w.metres ??= 300;
  Works.WORKS.beside = 40;
  assert.match(String(Works.placeWhy(s2, f, 'chapel', 5 * 16 + 6)), /close a way/);
  Works.WORKS.beside = 8;
}
console.log(
  `parish ok: a vote, ${owed.size} farms owed days, ${hands.length} people raised a chapel in ${((fac.built - start) / DAY).toFixed(0)} days`,
);
