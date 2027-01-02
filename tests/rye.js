// @suite fast
// Winter rye and fallow (VB-348; design.md, Crops and rotations, The first crops). A field forced through the courses fallow, rye and
// barley over three years on a tiny farm at seed 7, run by the simulation: fallow is tilled once in summer and rests the soil at
// the year's end; rye is sown in autumn days 1-6 from the household's rye, stands the frost and the winter, is ripe 39 days after sowing,
// in summer days 7-12, and is carried in as rye; barley follows in spring. Checked: the stages on their days, the harvest, the soil at
// each year's end, the invariants every day (across the year's turn under rye). Then on constructed states: sowing refused without a
// field's seed, with the reason; an untilled fallow rests half; a manured field keeps its soil; a ripe rye field left standing to autumn
// day 1 is lost, and a reaping that ends after it reaps nothing (VB-356); the frost spares rye; a fallow field reserves the seed sown on it next (VB-350: the rotation moves the field on; village and farm hold three courses).
const assert = require('assert'),
  VB = require('../src/load.js'),
  Sim = VB.sim;
const { DAY, SEASON_DAYS, YEAR_DAYS, cal } = VB['sim/rules'],
  { CROPS, ROTATIONS } = VB['sim/crops'];
const { KINDS } = VB['sim/kinds'],
  { sowWhy } = VB['sim/fieldwork'];
const { fieldsDay, fieldsFrost } = VB['sim/fields'];
const { seedNeed } = VB['sim/hunger'];
const Stores = VB['sim/stores'];
const { setClock } = require('./lib/clock.js');
const { tinyWorld, tinyState, setForesight } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const verbose = process.argv.includes('--verbose');
const near = (a, b) => Math.abs(a - b) < 1e-9;
const when = (day) => cal(day * DAY); // {year, season, sday} of a game day; sday 0 is the season's day 1

for (const C of Object.values(CROPS)) C.hours.plow /= 3; // as with oxen: the scene's hands till all its fields in the window
const w = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24)));
const st = tinyState(w, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 });
const f = st.farmsteads[0],
  hh = st.households[f.household],
  fd = f.fields[0];
setForesight(st, hh.holder, 0.55); // an ordinary head: the village's usual rotation (VB-351)
assert(fd, 'the farm has a field');
// the farm and its village in three courses (VB-350), the field followed at fallow and the others staggered after it: the rotation moves
// it on (fallow to rye on the autumn's first day, rye to barley once its crop is in)
st.villages[f.village].rotation = 'three';
f.fields.forEach((q, i) => Object.assign(q, { rotation: 'three', step: i % 3, crop: ROTATIONS.three.courses[i % 3] }));
fd.nutrients = 0.9;
Sim.advance(st, DAY - (st.t % DAY) - 0.1); // to the last step before a midnight: each step below is one day, its midnight and its work
const log = [],
  yearEnd = [],
  hours = {};
let rye = null,
  barley = null,
  ryeMax = 0,
  prev = null;
for (let d = 1; d < 3 * YEAR_DAYS; d++) {
  const c = when(d);
  // on the autumn's first day of year 1, a little over a field's seed of rye (grain spoils in store) for each field that sows it now (the
  // plan holds it back, VB-350)
  // the meadow world has no wood: the hearth is fed by hand, so the household is never cold and its year is the field's (VB-327's cold
  // is not what this test reads; the fire follows the temperature since 19 Dec 2026, and a cold spring now costs more)
  if (Stores.heldOf(hh, 'wood') < 5) Stores.put(st, hh, 'wood', 10, 'start');
  if (c.year === 1 && c.season === 2 && c.sday === 0) {
    const sow = f.fields.filter((q) => q.crop === 'rye').length;
    Stores.put(st, hh, Stores.grainGood('rye'), sow * CROPS.rye.seed + 5, 'start');
    Stores.put(st, hh, Stores.grainGood('barley'), 200, 'start'); // fed until the harvest is in: a hungry household eats its seed
  }
  for (let h = 0; h < DAY; h++) {
    Sim.advance(st, 1); // an hour at a time, to see the field's jobs while they are posted
    for (const j of st.jobs.values())
      if (j.field === fd) hours[fd.crop + '.' + j.kind] = j.hours ?? KINDS[j.kind].hours;
  }
  const now = `${fd.crop} ${fd.stage} rest ${fd.rest}`;
  if (now !== prev) {
    log.push({ d, ...c, now, sown: fd.sown, reaped: fd.reaped, held: fd.held, soil: +fd.nutrients.toFixed(3) });
    if (verbose) console.log(JSON.stringify(log[log.length - 1]));
    prev = now;
  }
  // the harvest: the most the field held in sheaves (VB-1951: a field further from the gate is carried in over more days, the sheaves on it
  // falling load by load)
  // the first rye crop only (barley ripe in 15 days is in by summer, so the field's next rye is sown in year 3's autumn: Kim, 8 Dec)
  if (fd.crop === 'rye' && fd.sown !== null && (!rye || rye.sown === fd.sown))
    rye = { sown: fd.sown, reaped: fd.reaped, held: Math.max(fd.held || 0, (rye && rye.held) || 0) };
  if (fd.crop === 'barley' && fd.sown !== null)
    barley = { sown: fd.sown, reaped: fd.reaped, held: Math.max(fd.held || 0, (barley && barley.held) || 0) };
  if (c.year === 2) ryeMax = Math.max(ryeMax, Stores.grainOf(hh, 'rye'));
  if (c.season === 3 && c.sday === SEASON_DAYS - 1) yearEnd.push(+fd.nutrients.toFixed(3));
  if (c.year === 1 && c.season >= 2 && c.sday === SEASON_DAYS - 1)
    assert.equal(fd.stage, 'growing', 'rye stands the frost and the winter');
  assert.deepStrictEqual(checkState(st), [], `invariants on day ${d}`);
}
const at = (s) => log.find((e) => e.now === s);
// fallow: no rest before the summer, tilled in summer by one job, never sown
const rested = log.find((e) => !e.now.endsWith('undefined')),
  tilled = at('fallow stubble rest 1');
assert(
  rested.season === 1 && tilled && tilled.year === 1 && tilled.season === 1,
  `fallow marked and tilled in summer: ${JSON.stringify(tilled)}`,
);
assert.equal(hours['fallow.plow'], CROPS.fallow.hours.plow, 'fallow is tilled in its hours');
// rye: sown in autumn days 1-6 of year 1, ripe 39 days on, reaped in summer days 4-12 of year 2, carried in as rye
const rs = when(rye.sown),
  rr = when(rye.reaped);
assert(rs.year === 1 && rs.season === 2 && rs.sday <= 5, `rye sown on ${JSON.stringify(rs)}`);
assert(
  rye.reaped - rye.sown >= CROPS.rye.ripe && rr.year === 2 && rr.season === 1,
  `rye reaped on ${JSON.stringify(rr)}`,
);
assert(rye.held > 0.6 * CROPS.rye.yield && rye.held < 1.3 * CROPS.rye.yield, `rye harvest ${rye.held}`);
assert(
  ryeMax >= rye.held - 1,
  `the rye brought in goes to the store as rye: at most ${ryeMax} held, ${rye.held} reaped`,
);
// barley follows in spring of year 3 and is reaped in summer (ripe in 15 days: Kim, 8 Dec)
const bs = when(barley.sown),
  br = when(barley.reaped);
assert(
  bs.year === 3 && bs.season === 0 && br.season === 1,
  `barley sown ${JSON.stringify(bs)}, reaped ${JSON.stringify(br)}`,
);
assert(barley.held > 0, 'barley harvest');
// the soil at each year's end: fallow +mend (tilled), rye -wear, barley -wear and its fallow course's rest after it +mend where that
// fallow was tilled before its window shut (barley in by summer, Kim, 8 Dec; reaped on summer day 10 to 12, so whether the tilling fits
// the summer's last day is the farm's day plan, not this test's: the rest is credited by the tilling, as in year 1)
const tilled3 = log.some((e) => e.year === 3 && e.now === 'fallow stubble rest 1'),
  r3 = (x) => +x.toFixed(3);
assert.deepStrictEqual(
  yearEnd,
  [
    r3(0.9 + CROPS.fallow.mend),
    r3(0.9 + CROPS.fallow.mend - CROPS.rye.wear),
    r3(0.9 + CROPS.fallow.mend - CROPS.rye.wear - CROPS.barley.wear + (tilled3 ? CROPS.fallow.mend : 0)),
  ],
  `soil at the years' ends ${yearEnd} (fallow tilled in year 3: ${tilled3})`,
);

// ---- constructed states ----
const st2 = tinyState(w, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 });
const f2 = st2.farmsteads[0],
  hh2 = st2.households[f2.household],
  g = f2.fields[0],
  j = { farm: f2, field: g, owner: { type: 'household', id: hh2.id } };
// sowing: the course, the window and the seed, each with its reason; sown from the rye in store
g.crop = 'rye';
const autumn = when(2 * SEASON_DAYS + 2),
  spring = when(2);
assert.match(sowWhy(st2, hh2, g, spring, f2), /not sown in this season/);
hh2.grain = { barley: 500, rye: 9 };
assert.match(sowWhy(st2, hh2, g, autumn, f2), /no seed for the field: it takes at least 10 rations of rye/);
hh2.grain = { barley: 500, rye: 0 };
KINDS.plow.done(st2, j, hh2, autumn);
assert.equal(g.stage, 'stubble', 'not sown without rye seed, whatever the barley');
hh2.grain = { barley: 500, rye: CROPS.rye.seed };
assert.equal(sowWhy(st2, hh2, g, autumn, f2), null);
KINDS.plow.done(st2, j, hh2, autumn);
assert(
  g.stage === 'sown' && near(Stores.grainOf(hh2, 'rye'), 0) && Stores.grainOf(hh2, 'barley') === 500,
  'rye is sown from the rye',
);
Object.assign(g, { crop: 'fallow', stage: 'stubble', sown: null });
assert.match(sowWhy(st2, hh2, g, when(SEASON_DAYS), f2), /fallow is not sown/);
// the frost takes a growing barley field and spares a growing rye field
const g2 = { ...g, id: f2.fields.length, crop: 'barley', stage: 'growing', sown: 0 };
f2.fields.push(g2);
Object.assign(g, { crop: 'rye', stage: 'growing', sown: 2 * SEASON_DAYS });
fieldsFrost(st2);
assert(g.stage === 'growing' && g2.stage === 'stubble', 'the frost spares rye, not barley');
f2.fields.pop();
// a ripe rye field still standing on autumn day 1 is lost
setClock(st2, (YEAR_DAYS + 2 * SEASON_DAYS) * DAY);
g.stage = 'ripe';
fieldsDay(st2, cal(st2.t));
assert(g.stage === 'stubble' && g.sown === null, 'a ripe rye field left standing to autumn day 1 is lost');
// a reaping that ends after the crop was lost reaps nothing (VB-356: populous small seed 7 reaped a lost crop, and its next course of
// fallow gave a NaN load at year 36)
const course = g.crop;
KINDS.reap.done(st2, { field: g }, hh2, cal(st2.t));
assert(
  g.stage === 'stubble' && !(g.held > 0) && g.crop === course,
  `a lost crop is not reaped: ${g.stage}, held ${g.held}, ${g.crop}`,
);
// fallow: untilled rests half, tilled the whole, to at most 1.0; a field manured above 1.0 keeps its soil
for (const [soil, tillIt, after] of [
  [0.8, false, 0.84],
  [0.8, true, 0.88],
  [0.97, true, 1],
  [1.1, true, 1.1],
]) {
  Object.assign(g, { crop: 'fallow', stage: 'stubble', sown: null, nutrients: soil });
  delete g.rest;
  setClock(st2, (2 * YEAR_DAYS + SEASON_DAYS) * DAY);
  fieldsDay(st2, cal(st2.t));
  if (tillIt) KINDS.plow.done(st2, j);
  assert.equal(g.stage, 'stubble', 'a fallow field tilled stays in stubble');
  setClock(st2, (3 * YEAR_DAYS - 1) * DAY);
  fieldsDay(st2, cal(st2.t));
  assert(
    near(g.nutrients, after) && g.rest === undefined,
    `fallow from ${soil}, tilled ${tillIt}: ${g.nutrients}, not ${after}`,
  );
}
// in two courses a fallow whose tilling is not done by the autumn goes on to barley: the tilling ends there, and sows no barley in autumn
{
  Object.assign(g, { rotation: 'two', step: 1, crop: 'fallow', stage: 'stubble', sown: null, rest: 0.5 });
  const key = 'plow:late';
  st2.jobs.set(key, { ...j, key, kind: 'plow', field: g, farm: f2, site: g.tile, claims: [], done: 12, hours: 20 });
  setClock(st2, (2 * YEAR_DAYS + 2 * SEASON_DAYS) * DAY);
  fieldsDay(st2, cal(st2.t));
  assert(g.crop === 'barley' && !st2.jobs.has(key), `a fallow's tilling is left on the ${g.crop} after it`);
  delete g.rest;
}
// a fallow field holds back the seed of the crop its rotation sows on it next (VB-350): in three courses rye, and no barley; fallow is no grain
Object.assign(g, { rotation: 'three', step: 0, crop: 'fallow', stage: 'stubble', sown: null });
const others = f2.fields.filter((q) => q !== g && q.stage === 'stubble').length;
assert.equal(
  seedNeed(st2, hh2, 'barley'),
  others * VB['sim/hunger'].seedPer(st2, hh2),
  'a fallow field holds back no barley',
);
assert.equal(
  seedNeed(st2, hh2, 'rye'),
  CROPS.rye.seed,
  'a fallow field in three courses holds back the rye sown on it next',
);
assert.deepStrictEqual(Stores.CROP_LIST, ['barley', 'rye', 'peas', 'wheat', 'oats'], 'fallow is no grain');
console.log(
  `rye: fallow tilled on summer day ${tilled.sday + 1}; rye sown autumn day ${rs.sday + 1}, reaped summer day ${rr.sday + 1} (${rye.held}); ` +
    `barley reaped summer day ${br.sday + 1} (${barley.held}); soil at the years' ends ${yearEnd.join(', ')}`,
);
