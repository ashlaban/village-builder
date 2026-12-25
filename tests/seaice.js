// @suite fast
// The sea's ice (Kim, 19 Dec 2026: the temperature and the wind model the sea's freezing; sim/climate SEA_ICE, seaIce): on a generated
// world, shallow water freezes on fewer degree-days of frost than deep, and sheltered water than water open to a long fetch; no sea tile
// shuts before the lakes bear, nor bears before it shuts; in a hard winter of a northern world sea ice bears further out than the 3 tiles
// from land the old rule held it to. Lake ice by depth (Kim, 20 Dec 2026): a lake tile bears on its own depth's degree-days, with no
// waves, a shallow lake sooner than a deep one, and its lake ice bears no later than it shuts and bears as sound.
const assert = require('assert'),
  VB = require('../src/load.js');
const { generated } = require('./lib/worlds.js');
const Climate = VB['sim/climate'],
  { CLIMATE, SEA_ICE } = Climate;
const island = generated(3, { cols: 120, rows: 85, lat: 62 });
const w = island,
  { shut, bears } = Climate.seaIce(w);
const depth = (i) => -Math.min(0, w.he[i]) * w.metres,
  mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sea = [];
for (let i = 0; i < w.N; i++) if (w.ocean[i]) sea.push(i);
// the degree-days to bear without the waves', from the depth alone
const still = (i) => SEA_ICE.perMetre * Math.min(SEA_ICE.mix, depth(i)) + SEA_ICE.grow;
const shallow = sea.filter((i) => depth(i) < 5),
  deep = sea.filter((i) => depth(i) > 30);
assert(shallow.length > 20 && deep.length > 20, `shallow ${shallow.length}, deep ${deep.length}`);
const mShallow = mean(shallow.map((i) => bears[i])),
  mDeep = mean(deep.map((i) => bears[i]));
assert(mShallow < mDeep, `shallow water bears sooner: ${mShallow.toFixed(0)} against ${mDeep.toFixed(0)}`);
// the waves: the tiles whose need is most above their depth's are those with the longest fetch and the strongest wind (no tile below it)
let below = 0,
  open = 0;
for (const i of sea) {
  if (bears[i] < Math.max(CLIMATE.lake, still(i)) - 1e-3) below++;
  if (bears[i] > 2 * still(i)) open++;
}
assert.strictEqual(below, 0, 'no sea tile bears sooner than its depth allows');
assert(open > 0, 'some open water takes more than twice its depth to bear');
for (const i of sea) {
  assert(shut[i] >= CLIMATE.lake, `tile ${i}: shuts before the lakes bear`);
  assert(bears[i] >= shut[i], `tile ${i}: bears before it shuts`);
}
// the open water towards the six neighbours, read off each neighbour's own, is what six straight lines over the map count
const around = Climate.fetchAround(w),
  apart = Math.sqrt(3) * w.R;
for (let n = 0; n < sea.length; n += 7) {
  let lines = 0;
  for (let a = 0; a < 6; a++)
    lines += Climate.fetchRay(w, sea[n], Math.cos((a * Math.PI) / 3), Math.sin((a * Math.PI) / 3), apart);
  assert.strictEqual(around[sea[n]], lines, `tile ${sea[n]}: the open water round it`);
}
// lake ice by depth
const { lake } = Climate.seaIce(w),
  lakes = [];
for (let i = 0; i < w.N; i++) if (w.water[i] && !w.ocean[i] && w.level[i] > 0) lakes.push(i);
const lakeDepth = (i) => Math.max(0, w.level[i] - w.he[i]) * w.metres;
assert(lakes.length > 10, `lake tiles ${lakes.length}`);
for (const i of lakes) {
  const want = SEA_ICE.perMetre * Math.min(SEA_ICE.mix, lakeDepth(i)) + SEA_ICE.grow;
  assert(Math.abs(lake[i] - want) < 1e-3, `lake tile ${i}: bears on ${lake[i]}, not its depth's ${want}`);
  assert(
    shut[i] >= lake[i] && bears[i] >= lake[i],
    `lake tile ${i}: shuts or bears as sound before its lake ice bears`,
  );
}
for (let i = 0; i < w.N; i++)
  if (!w.water[i]) assert.strictEqual(lake[i], CLIMATE.lake, `land tile ${i}: its lakes bear on ${lake[i]}`);
const byDepth = lakes.slice().sort((a, b) => lakeDepth(a) - lakeDepth(b)),
  lakeDays = (xs) => mean(xs.map((i) => lake[i])).toFixed(0);
assert(
  lake[byDepth[0]] < lake[byDepth[byDepth.length - 1]],
  `a shallow lake bears sooner: ${lake[byDepth[0]]} against ${lake[byDepth[byDepth.length - 1]]}`,
);
// a hard winter: sea ice bears further than 3 tiles from land
const td = Climate.tileDates(w, -1),
  S = Climate.DATES.indexOf('soundBears');
const dist = new Int16Array(w.N).fill(-1),
  q = [];
for (let i = 0; i < w.N; i++) if (!w.water[i]) ((dist[i] = 0), q.push(i));
for (let h = 0; h < q.length; h++)
  for (let k = 0; k < 6; k++) {
    const j = w.nb[q[h] * 6 + k];
    if (j >= 0 && dist[j] < 0) ((dist[j] = dist[q[h]] + 1), q.push(j));
  }
const far = sea.filter((i) => td.dates[6 * i + S] !== 255 && dist[i] > 3).length,
  bearing = sea.filter((i) => td.dates[6 * i + S] !== 255).length;
assert(far > 0, 'sea ice bears beyond 3 tiles of land in a hard northern winter');
// a current keeps the water open: the fastest sea (the top 1% of its speeds) needs more frost to shut than it would in still water, by
// 1 + (speed / SEA_ICE.current)^2
const calm = Climate.seaIce({ ...w, current: undefined }),
  speed = (i) => Math.hypot(w.current[2 * i], w.current[2 * i + 1]),
  bySpeed = sea.filter((i) => calm.shut[i] > CLIMATE.lake).sort((a, b) => speed(b) - speed(a)),
  fast = bySpeed.slice(0, Math.ceil(bySpeed.length / 100));
assert(fast.length > 0 && speed(fast[0]) > 0.1, 'some sea runs fast');
for (const i of fast) {
  const more = 1 + (speed(i) / SEA_ICE.current) ** 2;
  assert(shut[i] >= more * calm.shut[i] - 1e-3, `tile ${i} at ${speed(i).toFixed(2)} m/s shuts as if still`);
}
console.log(
  `seaice ok: ${sea.length} sea tiles; bears on ${mShallow.toFixed(0)} degree-days under 5 m, ${mDeep.toFixed(0)} over 30 m; ` +
    `${open} take over twice their depth's (the wind); hard winter at ${w.lat}N: ${bearing} bear, ${far} beyond 3 tiles of land; ` +
    `lake ice bears on ${lakeDays(byDepth.slice(0, byDepth.length >> 1))} degree-days in the shallower half, ` +
    `${lakeDays(byDepth.slice(byDepth.length >> 1))} in the deeper`,
);
