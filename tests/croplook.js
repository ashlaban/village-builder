// @suite fast
// What a farm's crops laid out by year would bring (sim/croplook; the crop planning mode, Kim, 30 Dec 2026), on a tiny farm at seed 7: the
// fields add up to the years, a worn soil, dung and a crop's own stubble tell, a fallow bears nothing, the work falls in its seasons, a
// field being made is reckoned from the year it can bear in, its crops kept until it is made; and reckoning changes nothing.
const assert = require('assert'),
  VB = require('../src/load.js');
const { DAY, SEASON_DAYS, YEAR_DAYS, FIELDS, cal } = VB['sim/rules'],
  { SOIL, CROPS } = VB['sim/crops'],
  { cropLook, newGround } = VB['sim/croplook'],
  { whoOffer } = VB['sim/whogoes'],
  F = VB['sim/fields'],
  Courses = VB['sim/courses'],
  { issue } = VB['sim/commands'],
  { projectsOf } = VB['sim/projects'];
const { setClock } = require('./lib/clock.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const w = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24)));
const st = tinyState(w, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 }),
  f = st.farmsteads[0],
  hh = st.households[f.household];
while (f.fields.length > 3) f.fields.pop();
setClock(st, ((YEAR_DAYS + 1) * DAY + 8) | 0); // spring, before the sowing
hh.manure = 5;
for (const fd of f.fields) Object.assign(fd, { stage: 'stubble', nutrients: 1, bore: undefined });
f.fields[2].nutrients = 0.8;
const lay = (lists) => f.fields.map((fd, i) => ({ tile: fd.tile, courses: lists[i], from: 0, taken: false })),
  lists = [
    ['barley', 'barley', 'fallow'],
    ['fallow', 'rye', 'barley'],
    ['peas', 'barley', 'barley'],
  ];
const before = JSON.stringify([st.farmsteads, st.households, [...(w.broken || [])]]);
const L = cropLook(st, f.id, lay(lists)),
  [A, B, C] = L.fields.map((q) => q.rows);
assert.strictEqual(L.years, 3);
for (let y = 0; y < 3; y++) {
  for (const R of [A, B, C]) assert.strictEqual(R[y].food, R[y].got - R[y].seed);
  assert.strictEqual(L.food[y], A[y].food + B[y].food + C[y].food, 'the fields add up');
  assert(L.dung[y] <= L.heap[y], 'no more dung than there is');
}
assert(B[0].got === 0 && B[0].seed === 0 && B[0].to >= B[0].soil, 'a fallow bears nothing and mends');
assert(C[0].dung > 0 && A[0].dung === 0, 'the poorest soil first');
assert(!A[0].again && A[1].again && !B[2].again, 'its own stubble');
// a field left without dung leaves it to the next poorest, and pays for it; a fallow takes none
const bare = cropLook(
  st,
  f.id,
  lay(lists).map((q, i) => (i === 2 ? { ...q, bare: [true, false, false] } : q)),
).fields.map((q) => q.rows);
assert(bare[2][0].dung === 0 && bare[0][0].dung > 0 && bare[2][0].got < C[0].got, 'left without dung');
assert(L.fields.every((q) => q.rows.every((r) => r.crop !== 'fallow' || r.dung === 0)));
const alone = cropLook(st, f.id, lay([['barley', 'peas', 'barley'], lists[1], lists[2]])).fields[0].rows;
assert(alone[2].got > 0 && Math.abs(A[1].got / A[0].got - (1 - SOIL.again) * (A[1].soil / A[0].soil)) < 0.02);
// spring's sowing, summer's fallow and rye, autumn's harvest and the rye for the year after
const jobs = (y, s) =>
  L.work[y][s].jobs
    .map((j) => `${j.what} ${j.crop}`)
    .sort()
    .join();
assert.deepStrictEqual(
  [0, 1, 2].map((s) => jobs(0, s)),
  ['sow barley,sow peas', 'plough fallow', 'reap barley,reap peas,sow rye'],
);
assert.strictEqual(jobs(1, 1), 'reap rye');
assert.strictEqual(
  JSON.stringify([st.farmsteads, st.households, [...(w.broken || [])]]),
  before,
  'reckoning changes nothing',
);
// what stands is reckoned as it stands
F.sown(f.fields[0], cal(st.t));
f.fields[0].part = 0.5;
assert(
  Math.abs(cropLook(st, f.id).fields[0].rows[0].got - Math.round(F.ordinary(st, f.fields[0]))) < 1,
  'less an ordinary year’s losses',
);
delete f.fields[0].part;
// a new field: begun, its crops laid out with the others', kept while it is made and borne when it is
const head = (verb, args) => issue(st, { actor: hh.holder, verb, target: hh.id, args, source: 'player' }),
  tile = VB['sim/fieldplans'].pickField(st, f, hh);
assert(newGround(st, f.id, tile, 'barley').food > 0);
// the same work has the same hours here as on the ring and in Who goes where (Kim, 2 Jan 2027): the head's estimate, its oxen in it
const same = () => {
  const [a, b] = [newGround(st, f.id, tile, 'barley').hours, whoOffer(st, hh.holder, 'plant', tile)];
  assert(a > 0 && Math.abs(a - b) < 1e-6, `a new field: ${a} h in crop planning, ${b} h in Who goes where`);
};
assert.strictEqual(head('project', { what: 'field', tile }), true);
same(); // on free ground: tests/plantcap.js
let P = Courses.cropPlan(st, f.id);
assert(P.fields.length === 4 && P.fields[3].tile === tile && P.fields[3].making);
const all = P.fields.map((q, i) => ({
  tile: q.tile,
  courses: [
    ['barley', 'barley'],
    ['barley', 'peas'],
    ['peas', 'barley'],
    ['peas', 'fallow'],
  ][i],
}));
assert.strictEqual(head('cropPlan', { fields: all }), true);
P = Courses.cropPlan(st, f.id);
assert.strictEqual(P.fields[3].courses.join(), 'peas,fallow');
assert(cropLook(st, f.id).work[0][0].jobs.some((j) => j.what === 'clear' && j.hours > 0));
// its clearing goes with the season its head chose
all[3].clear = { year: 0, season: 1 };
assert.strictEqual(head('cropPlan', { fields: all }), true);
const waits = cropLook(st, f.id);
assert(waits.now === null && waits.first === 0);
assert.deepStrictEqual(
  waits.work[0].map((s) => s.jobs.filter((j) => j.what === 'clear').length),
  [0, 1, 0, 0],
);
all[3].clear = null;
assert.strictEqual(head('cropPlan', { fields: all }), true);
assert.deepStrictEqual(checkState(st), []);
setClock(st, st.t + YEAR_DAYS * DAY); // a year on, still not made: its crops go on by the year
assert.strictEqual(Courses.cropPlan(st, f.id).fields[3].courses.join(), 'fallow,peas');
const plan = projectsOf(st, 'household', hh.id).find((q) => q.what === 'field');
while (plan.open < plan.steps.length - 1) plan.open++;
VB['sim/newground'].finishBreak(st, f, plan);
const made = f.fields.find((fd) => fd.tile === tile);
assert(made.courses.length === 2 && made.crop === 'fallow', `${made.courses} ${made.crop}`);
assert.strictEqual(
  Courses.cropPlan(st, f.id)
    .fields.find((q) => q.tile === tile)
    .courses.join(),
  'fallow,peas',
);
// over in autumn: the harvest is in, the round's years are those to come
for (const fd of f.fields) Object.assign(fd, { stage: 'stubble', sown: null });
setClock(st, (3 * YEAR_DAYS + 2 * SEASON_DAYS + 8) * DAY);
const late = cropLook(st, f.id);
assert(late.fields.every((q) => q.rows.length === 3 && q.rows[0].over && !q.rows[1].over && !q.rows[2].over));
// a sowing under way: the part of its field still to plough and sow stays this spring's work (Kim, 30 Dec 2026: it was gone from the list)
setClock(st, (4 * YEAR_DAYS + 1) * DAY + 8);
{
  const fd = f.fields[1],
    spring = () => cropLook(st, f.id).work[0][0].jobs.filter((j) => j.what === 'sow'),
    hours = () => spring().reduce((n, j) => n + j.hours, 0);
  hh.manure = 0;
  for (const x of f.fields) Object.assign(x, { crop: 'barley', rotation: 'every', step: 0, courses: undefined });
  const [n, all] = [spring().length, hours()];
  fd.patches = 10;
  assert.strictEqual(spring().length, n);
  const share = ((all - hours()) * n) / all; // of one field's work; the head's own miss of it is no even share (sim/estimate missOf)
  assert(Math.abs(share - 10 / 49) < 0.05, `${all} ${hours()}`);
  fd.patches = undefined;
}
console.log("croplook: ok (what a farm's crops by year would bring)");
