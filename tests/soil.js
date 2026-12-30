// @suite integration
// @suite soak --extended
// Manure and the soil (VB-137): a reaped crop yields in proportion to the field's soil and wears it by 0.08 to 0.75; fodder collects manure
// (0.2 loads a head of cattle, 0.04 a sheep, each stall day); the heap is carted to the fields now to be ploughed and sown, the poorest first, a
// load raising its soil by 0.04 to 1.15. On the small islands of tests/lib/probe.js (VB-855): the rules on populous at seed 7, and founders' first
// spring carting in a run. With --extended (at night), founders at seed 7 on the small map, 10 years: farms whose wintered cattle's dung covers
// their fields' wear keep their soil, the farm without declines (a balance of a decade's crops and dung, which a small state cannot show).
// The fields are set to SOIL.start after the first year: founders breaks fresh ground, above the cap dung reaches (VB-1361).
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  { scenario } = require('./lib/probe.js'),
  H = VB['sim/herds'],
  Y = VB['sim/byre'],
  F = VB['sim/fields'];
const { generated } = require('./lib/worlds.js');
const { HERD } = VB['sim/rules'],
  { CROPS, ROTATIONS } = VB['sim/crops'];
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('SOIL FAIL:', m);
  }
};
const world = (seed, size = [120, 85]) => {
  return generated(seed, { cols: size[0], rows: size[1] });
};
const cal = (doy, hour = 8) => ({ doy, day: doy, season: Math.floor(doy / 12), sday: doy % 12, hour });
const S = Sim.SOIL,
  near = (a, b) => Math.abs(a - b) < 1e-9;

// --- every field starts at 1; the crop yields by its soil and wears it, not below the floor
let st = scenario('populous', 7);
check(
  st.farmsteads.every((f) => f.fields.every((fd) => fd.nutrients === S.start)),
  'a field does not start at soil 1',
);
const f0 = st.farmsteads.find(
  (f) => f.household !== null && f.fields.length >= 3 && H.herdOf(st, st.households[f.household], 'cattle'),
);
const hh0 = st.households[f0.household],
  fd = f0.fields[0],
  reap = Sim.KINDS.reap.done;
const ratios = [];
for (const soil of [1, 0.8, 0.76]) {
  fd.nutrients = soil;
  fd.weedMiss = 0;
  fd.stage = 'ripe';
  delete fd.bore; // not on its own stubble (below)
  reap(st, { field: fd }, hh0, cal(30)); // a ripe field (VB-356: only one is reaped)
  ratios.push(fd.held / (CROPS.barley.yield * fd.inherent * soil * VB['sim/weather'].cropFactor(st, 'barley')));
  check(near(fd.nutrients, Math.max(S.floor, soil - CROPS.barley.wear)), `soil ${soil} after a crop: ${fd.nutrients}`);
}
check(
  ratios.every((x) => x > 0.88 && x < 1.12),
  `yield not in proportion to the soil: ${ratios.map((x) => x.toFixed(2))}`,
);

// --- a crop on its own stubble is reaped at SOIL.again less, as it stood, and lies in stooks at what was reaped
{
  st.rng.fields.fix = 0.5; // the reaping's draw at its middle: the crop as it stood
  const held = [undefined, 'barley'].map((bore) => {
    Object.assign(fd, { nutrients: 1, stage: 'ripe', bore });
    const stood = F.standing(st, fd);
    reap(st, { field: fd }, hh0, cal(30));
    check(fd.held === Math.round(stood), `${fd.held} reaped of a crop of ${stood} on the stubble of ${bore}`);
    return fd.held;
  });
  delete st.rng.fields.fix;
  check(
    Math.abs(held[1] - held[0] * (1 - S.again)) <= 1,
    `barley on its own stubble gave ${held[1]}, on other ground ${held[0]}`,
  );
}

// --- a stall day fed puts the day's dung on the heap, with no task of it (Kim, 28 Dec 2026); a day short of hay none
const animals = H.herdsOf(st, hh0),
  cattle = animals.filter((h) => h.species === 'cattle').reduce((s, h) => s + h.head.length, 0);
const sheep = animals.filter((h) => h.species === 'sheep').reduce((s, h) => s + h.ewes + h.rams + h.lambs, 0);
const rotted = Math.pow(1 - S.rot, 1 / 48); // the heap's own day
for (const [hay, fed] of [
  [1e4, 1],
  [0, 0],
]) {
  hh0.goods.hay = hay;
  hh0.manure = 1;
  Y.byreDay(st, cal(Sim.HERD.stall[0] + 1));
  check(
    near(hh0.manure, rotted + fed * (S.cattle * cattle + S.sheep * sheep)),
    `fed ${fed}: ${hh0.manure} loads for ${cattle} cattle and ${sheep} sheep`,
  );
}
// --- carting: a step of the ploughing (Kim, 30 Dec 2026): in the crop's sowing days only, a load or more on the heap, the poorest field not
// yet sown first, never a fallow or a field its head leaves without; a load raises it 0.04 to the cap
const dung = (doy) => VB['sim/soil'].dungWanted(st, f0, hh0, cal(doy)),
  sowEnd = VB['sim/crops'].CROPS.barley.sow[2];
for (const [k, q] of f0.fields.entries()) {
  q.stage = 'stubble';
  q.crop = 'barley';
  q.nutrients = [0.9, 0.8, 1.1][k] ?? 1.1;
}
hh0.manure = 3;
const w = dung(2)[0];
check(
  w && w[0] === f0.fields[1] && near(w[1], 3),
  `carting: wanted ${w && w[0].id}, ${w && w[1]} loads; wanted field 1, 3 loads`,
);
check(dung(2).length === 1, 'one heap of 3 loads for one field');
check(dung(sowEnd).length && !dung(sowEnd + 1).length && !dung(20).length, "carting outside the barley's sowing days");
hh0.manure = 9; // 8.75 to the poorest, and less than a load is not carted on
check(dung(2).length === 1, 'less than a load carted to a second field');
hh0.manure = 12;
check(dung(2)[1][0] === f0.fields[0] && near(dung(2)[1][1], 12 - (S.cap - 0.8) / S.perLoad), 'the rest to the next');
f0.fields[1].courses = ['barley', 'peas'];
f0.fields[1].step = 0;
f0.fields[1].bare = [true, false];
check(dung(2)[0][0] === f0.fields[0], 'dung on a field its head leaves without');
f0.fields[1].step = 1;
check(dung(2)[0][0] === f0.fields[1], 'the year after it takes dung again');
delete f0.fields[1].courses;
delete f0.fields[1].bare;
f0.fields[1].step = 0;
f0.fields[1].crop = 'fallow';
check(dung(2)[0][0] === f0.fields[0] && dung(14).length === 0, 'dung on a fallow');
f0.fields[1].crop = 'rye';
check(dung(2)[0][0] === f0.fields[0] && dung(26)[0][0] === f0.fields[1], "rye's dung goes with its autumn ploughing");
f0.fields[1].crop = 'barley';
hh0.manure = 3;
f0.fields[1].stage = 'sown';
check(dung(2)[0][0] === f0.fields[0], 'carting to a sown field');
check(
  VB['sim/soil'].dungDue(st, f0, hh0, f0.fields[0], cal(2)) &&
    !VB['sim/soil'].dungDue(st, f0, hh0, f0.fields[2], cal(2)),
  'a field waits for the loads meant for it only',
);
hh0.manure = 0.5;
check(!dung(2).length, 'carting with less than a load on the heap');
hh0.manure = 10;
f0.fields[0].nutrients = 1.1;
check(near(dung(2)[0][1], (S.cap - 1.1) / S.perLoad), 'carting more than the soil can take');
const toCap = (S.cap - 1.1) / S.perLoad;
VB['sim/soil'].manureDone(st, f0.fields[0], hh0, toCap);
check(
  near(f0.fields[0].nutrients, S.cap) && near(hh0.manure, 10 - toCap),
  `after ${toCap} loads: soil ${f0.fields[0].nutrients}, heap ${hh0.manure}`,
);
VB['sim/soil'].manureDone(st, f0.fields[2], hh0, 100);
check(near(hh0.manure, 0) && f0.fields[2].nutrients <= S.cap + 1e-9, 'spreading more than the heap holds');

// --- founders seed 2, a year on: the heap of a farm that wintered animals is carted onto its fields as they are ploughed, the poorest first
// (seed 2; 7 until the tools were separate, VB-2243, 3 until heads looked at their projects each season, 27 Dec 2026: over seeds 1-20 94 of
// 155 farms with a heap cart before, 83 of 155 after; no pastime a stroll, the same day: over seeds 1-8 31 and 34 of about 63 after, by
// the dice, 32 to 39 before)
st = scenario('founders', 2);
Sim.advance(st, Sim.YEAR);
// a farm without a heap to compare: since a cow is bought on credit (sim/credit, 13 Dec 2026) every farm of seed 7 keeps cattle by now,
// so the one with the least dung has its animals gone (as a farm that sold them) and its heap spread elsewhere
{
  const hs = st.households.filter(
    (h) => !h.dissolved && h.farmstead !== null && st.farmsteads[h.farmstead].household === h.id,
  );
  const least = hs.reduce((a, b) => (b.manure < a.manure ? b : a));
  for (const id of least.herds) {
    const hd = st.herds[id];
    if (hd.species === 'cattle') hd.head = [];
    else hd.ewes = hd.rams = hd.lambs = 0;
    hd.household = null;
  }
  least.herds = [];
  least.manure = 0;
}
// the carting test is of barley land in stubble (the scenarios' crops, VB-353, give fields other courses): every field is made so
for (const f of st.farmsteads)
  for (const [k, q] of f.fields.entries())
    Object.assign(q, {
      crop: 'barley',
      rotation: 'every',
      step: 0,
      stage: 'stubble',
      nutrients: S.start - 0.1 * (k % 3) - 0.01 * k,
    }); // below the cap, the poorest apart
for (const f of st.farmsteads)
  for (const q of f.fields) {
    delete q.turn; // a field the run had out of turn (VB-355) is back at its course
    delete q.part; // and one sown in part (Kim, 7 Dec) whole
  }
for (const f of st.farmsteads) delete f.failed; // a crop lost is kept only under a rotation of two crops (sim/courses clears it as this one is set)
const heaps = st.farmsteads
  .filter((f) => f.household !== null)
  .map((f) => ({
    f,
    h: st.households[f.household],
    heap: st.households[f.household].manure,
    soils: f.fields.map((q) => q.nutrients),
    // short of food (under FISH.secondDays days of spare food): its food work comes first (sim/hunger, VB-1549), the carting may wait
    lean: VB['sim/hunger'].spareDays(st, st.households[f.household]) < VB['sim/rules'].FISH.secondDays,
  }));
Sim.advance(st, (sowEnd + 1) * Sim.DAY);
const fed = heaps.filter((x) => x.heap >= 2),
  bare = heaps.filter((x) => !(x.heap > 0));
check(fed.length >= 2 && bare.length >= 1, `founders: ${fed.length} farms with a heap, ${bare.length} without`);
// the head's hands may be on a job begun before the test set the fields (a sowing claimed already): one farm in three may cart late
// carted: a load or more gone from its heap (a field's soil rises by a little from other causes, grazing beasts' dung, too)
const carted = (x) => x.h.manure < x.heap - 0.5 && x.f.fields.some((q, k) => q.nutrients - x.soils[k] > 1e-9);
check(
  // half at least: a village's own works (millstones hewn, stone quarried: VB-093) may hold its hands through the spring window; with
  // herring kept only salted (6 Dec) the run at seed 7 takes another course, and the second village's three farms cart after day 6
  fed.filter(carted).length >= Math.ceil(fed.filter((x) => !x.lean).length / 2),
  `carted: ${fed.map((x) => `${x.f.name}${x.lean ? ' (lean)' : ''} heap ${x.heap.toFixed(1)} -> ${x.h.manure.toFixed(1)}`).join('; ')}`,
);
let richer = 0;
for (const x of fed.filter(carted)) {
  const up = x.f.fields.map((q, k) => q.nutrients - x.soils[k]);
  const poorest = x.soils.indexOf(Math.min(...x.soils));
  // the poorest field not yet sown when the carting began: with five or six fields some are sown first (VB-353), so no manured field is
  // richer than an unsown one left bare
  const bareOpen = x.f.fields.filter((q, k) => up[k] <= 1e-9 && q.stage === 'stubble');
  if (!(
    up[poorest] > 1e-9 || bareOpen.every((q) => x.soils.every((v, k) => up[k] <= 1e-9 || v <= x.soils[q.id] + 1e-9))
  ))
    richer++;
}
// which field a head reaches first in a living spring is an outcome of the whole village, so a target, not a gate (docs/testing.md, rule 3)
require('./lib/targets.js').target('soil/poorest-field-first', {
  where: 'tests/soil.js: founders seed 7, spring of year 2, farms that carted but left their poorest open field bare',
  unit: 'farms',
  dir: 'max',
  target: 0,
  measured: richer,
});
// a reaping begun before the test set the fields may draw on a field (its harvest), but nothing manures it: no field is richer
for (const x of bare)
  check(
    x.f.fields.every((q, k) => k >= x.soils.length || q.nutrients <= x.soils[k] + 1e-9),
    `${x.f.name}: no heap, yet its soil rose`,
  );
{
  const bad = checkState(st);
  check(!bad.length, 'founders after the carting: ' + bad.slice(0, 3).join('; '));
}
console.log(
  `soil ok: founders 2, spring of year 2: ${fed.map((x) => `${x.f.name} heap ${x.heap.toFixed(1)} -> ${x.h.manure.toFixed(1)}`).join('; ')}`,
);

// --- at night: founders seed 7 (small map), 10 years: the soil of farms with and without cattle
if (process.argv.includes('--extended')) {
  st = Sim.seed(world(7, [180, 130]), 7, 'founders');
  const mean = (f) => f.fields.reduce((s, q) => s + q.nutrients, 0) / Math.max(1, f.fields.length);
  // VB-1361: founders' fields are broken on ground never farmed, at SOIL.fresh (1.4, VB-149), above the cap that dung can raise a field to:
  // over ten years every farm's soil wears down toward the cap, cattle or none (Vallen 1.39 -> 1.13, the fed farms 1.39 -> 1.10 to 1.13), and
  // the dung is not tested. So after the first year, when the fields are broken, each is set to SOIL.start, and judged by its loss from there.
  let start = [];
  const everCows = [],
    cattleOf = (h) =>
      H.herdsOf(st, h)
        .filter((x) => x.species === 'cattle')
        .reduce((s, x) => s + x.head.length, 0);
  for (let y = 0; y < 10; y++) {
    Sim.advance(st, Sim.YEAR);
    if (y === 0) {
      for (const f of st.farmsteads) for (const q of f.fields) q.nutrients = S.start;
      start = st.farmsteads.map(mean);
    }
    const bad = checkState(st);
    if (bad.length) {
      check(false, `year ${y + 1}: ${bad.slice(0, 3).join('; ')}`);
      break;
    }
    // a farm is "without cattle" only if it wintered none in any year, not by its herd at the end (VB-2088)
    for (const f of st.farmsteads)
      if (f.household !== null) everCows[f.id] = Math.max(everCows[f.id] || 0, cattleOf(st.households[f.household]));
  }
  const rows = st.farmsteads
    .filter((f) => f.household !== null)
    .map((f) => {
      const h = st.households[f.household],
        cows = cattleOf(h);
      const soil = mean(f);
      const wear = f.fields.reduce((s, q) => {
        const c = ROTATIONS[q.rotation || 'every'].courses;
        return s + c.reduce((w, k) => w + (CROPS[k] ? CROPS[k].wear || 0 : 0), 0) / c.length;
      }, 0);
      return {
        name: f.name,
        cattle: cows,
        ever: everCows[f.id] || 0,
        fields: f.fields.length,
        soil,
        start: start[f.id] ?? soil,
        // a farm founded, or its fields broken, after the first year has no start to be judged from (VB-2088, 11 Dec: Bortgården, founded
        // later, kept 1.2 -> 1.2 by the old fallback, its start its end)
        judged: start[f.id] !== undefined && start[f.id] > 0,
        wear,
      };
    });
  // VB-1224: a farm keeps its soil when its winter's dung covers its fields' wear, not by a count of cattle: a cow stalled HERD.stallDays
  // gives SOIL.cattle loads a day, of SOIL.perLoad soil each, less what rots on the heap until the spring carting (about a quarter of a
  // year), against what its fields' rotations wear a year (each course's crop wear, a fallow's mend not counted). Vallen (founders 7 before
  // VB-353: 2 cattle on 5 fields of barley every year, cover 0.7) fell to 0.90 by that balance, as it should; a farm between no cattle and a
  // full cover is reported, not judged.
  for (const r of rows)
    r.cover = (r.cattle * S.cattle * HERD.stallDays * S.perLoad * Math.pow(1 - S.rot, 0.25)) / Math.max(1e-9, r.wear);
  const withC = rows.filter((r) => r.cattle > 0 && r.cover >= 1);
  // a farm without cattle is judged only where its fields wear at least half of the least wear a fed farm's dung covers: one of two fields
  // (Andersgården, wear 0.08) has little to lose in ten years, and keeping its soil says nothing about the dung
  const minWear = Math.min(...withC.map((r) => r.wear)),
    without = rows.filter((r) => r.ever === 0 && r.judged && r.wear >= minWear / 2);
  check(
    withC.length && withC.every((r) => r.soil >= 0.95),
    `a farm whose dung covers its wear lost its soil: ${JSON.stringify(withC)}`,
  );
  // a field broken after the first year starts at SOIL.fresh: judged by what each farm lost from its start, not by its soil at the end
  const lost = (r) => r.start - r.soil;
  check(
    !without.length || without.every((r) => lost(r) > 0 && lost(r) > Math.max(...withC.map(lost))),
    `a farm without cattle kept its soil: ${JSON.stringify(rows)}`,
  );
  if (!without.length)
    console.log(
      'soil (extended): no farm without cattle since the first year to judge (each judged farm wintered some)',
    );
  console.log(
    `soil ok (extended): founders 7 after 10 years: ${rows.map((r) => `${r.name} ${r.cattle} cattle, ${r.fields} fields, cover ${r.cover.toFixed(1)}, soil ${r.start.toFixed(2)} -> ${r.soil.toFixed(2)}`).join('; ')}`,
  );
}
if (failed) process.exit(1);
