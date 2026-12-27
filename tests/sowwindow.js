// @suite fast
// The plant job (hoeing and sowing, patch by patch) and its window (VB-2121; Kim, 2 and 27 Dec 2026). On a tiny farm at seed 7, at the end of
// barley's spring window: the patches worked are sown, with their seed, and stay sown whoever goes on; a field begun is worked to the
// window's end, and what is sown then is its crop; threshing waits meanwhile; and a field not begun is offered for hoeing only while the
// household's hands can hoe and sow it before the window closes.
const assert = require('assert'),
  VB = require('../src/load.js');
const { DAY, SEASON_DAYS, cal } = VB['sim/rules'],
  { CROPS } = VB['sim/crops'],
  { KINDS } = VB['sim/kinds'],
  Sim = VB.sim;
const { setClock } = require('./lib/clock.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const w = tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24)));
const [season, , last] = CROPS.barley.sow;
const at = (sday, hour) => (season * SEASON_DAYS + sday) * DAY + hour; // year 1
const st = tinyState(w, [{ at: [8, 8], farms: 1, sizes: [6] }], { seed: 7 });
const f = st.farmsteads[0],
  hh = st.households[f.household];
hh.grain = { barley: 400 };
for (const fd of f.fields) Object.assign(fd, { rotation: 'every', crop: 'barley', stage: 'sown', sown: 0 });
const [begun, stubble] = f.fields;
// ---- a field is sown patch by patch: what is sown stays sown, and at the window's end it is the crop (Kim, 27 Dec 2026) ----
const { PATCHES } = VB['sim/landyear'],
  { workedPatches, reapedPatches } = VB['sim/fieldwork'],
  { fieldsDay } = VB['sim/fields'],
  Stores = VB['sim/stores'];
const near = (a, b) => Math.abs(a - b) < 1e-6;
const whole = CROPS.barley.hours.plow + CROPS.barley.hours.sow,
  key = `plow:f${f.id}.${begun.id}`;
setClock(st, at(last - 1, 9));
Object.assign(begun, { stage: 'stubble', sown: null });
const need = () => VB['sim/hunger'].seedNeed(st, hh, 'barley'),
  need0 = need();
const post = () => {
  let extra = null;
  KINDS.plow.available(st, hh, begun, cal(st.t), (k, site, x) => (extra = x), f);
  return extra && { kind: 'plow', key, owner: { type: 'household', id: hh.id }, claims: [], done: 0, ...extra };
};
const j = post(),
  held = Stores.grainOf(hh, 'barley'),
  seed = CROPS.barley.seed / PATCHES;
assert.ok(j && near(j.hours, whole) && j.patches === PATCHES, `the whole field: ${j && j.hours} hours`);
j.done = 10; // ten hours worked, as sim/work reckons them
KINDS.plow.worked(st, j);
KINDS.plow.worked(st, j); // a second hand's call of the same reckoning sows no more
const n = Math.floor((10 / whole) * PATCHES);
assert.strictEqual(begun.patches, n, 'the patches of ten hours are sown');
assert.ok(near(held - Stores.grainOf(hh, 'barley'), n * seed), 'each with its seed');
assert.strictEqual(workedPatches(st, f, begun), n, 'and the page reads them');
assert.ok(near(need() / need0, 1 - n / PATCHES), 'the seed held back is that of the patches left');
assert.deepStrictEqual(checkState(st), [], 'invariants of a field begun');
// the task taken down and posted anew asks only for the patches left, on the last day's last hours too
setClock(st, at(last, 16));
const rest = post();
assert.ok(
  rest && near(rest.hours, Math.round((whole * (PATCHES - n) * 10) / PATCHES) / 10),
  `${rest && rest.hours} h left`,
);
// threshing beyond the food wanted waits while a field is still to sow
{
  const thresh = { kind: 'thresh', owner: { type: 'household', id: hh.id }, hours: 30 };
  hh.unthreshed = [100];
  hh.sheafCrops = ['barley'];
  const worth = () => KINDS.thresh.worth(st, thresh).days,
    mine =
      st.jobsBy.get(`household:${hh.id}`) || st.jobsBy.set(`household:${hh.id}`, new Set()).get(`household:${hh.id}`),
    kept = [...mine];
  mine.clear();
  const free = worth();
  mine.add({ ...rest, live: true });
  assert.ok(free > 0 && worth() < free, `the threshing waits for the sowing: ${worth()} of ${free} days`);
  mine.clear();
  mine.add({ ...rest, field: { crop: 'fallow' }, live: true });
  assert.strictEqual(worth(), free, "but not for a fallow's tilling");
  mine.clear();
  for (const x of kept) mine.add(x);
  hh.unthreshed = [];
  hh.sheafCrops = [];
}
// the window shuts: the patches sown are the crop, in their part, and the field untouched goes on to its next course
Object.assign(stubble, { stage: 'stubble', sown: null });
setClock(st, at(last + 1, 1));
fieldsDay(st, cal(st.t));
assert.ok(
  begun.stage === 'sown' && begun.patches === undefined && near(begun.part, n / PATCHES),
  JSON.stringify(begun),
);
assert.strictEqual(workedPatches(st, f, begun), n, 'the page still reads them');
assert.strictEqual(stubble.stage, 'stubble', 'a field not begun is not sown');
{
  // reaped again, half of what was sown is off the ground at half the hours, and none of a field not being reaped
  const reap = { kind: 'reap', key: `reap:f${f.id}.${begun.id}`, field: begun, claims: [], done: 6, hours: 12 };
  assert.strictEqual(reapedPatches(st, f, begun), 0);
  begun.stage = 'ripe';
  st.jobs.set(reap.key, reap);
  assert.strictEqual(reapedPatches(st, f, begun), Math.floor(n / 2), 'the patches reaped');
  st.jobs.delete(reap.key);
  assert.strictEqual(reapedPatches(st, f, begun), 0);
  begun.stage = 'sown';
}
assert.deepStrictEqual(checkState(st), [], 'invariants');
// a field in stubble: offered for hoeing while its plant job fits the work hours left in the window by the household's hands
const hands = VB['sim/fieldplans'].fieldsWorkable(st, hh, 1),
  job = (CROPS.barley.hours.plow + CROPS.barley.hours.sow) / hands;
const offered = (t) => {
  setClock(st, t);
  Object.assign(stubble, { stage: 'stubble', sown: null });
  let n = 0;
  KINDS.plow.available(st, hh, stubble, cal(st.t), () => n++, f);
  return n > 0;
};
assert.ok(job > 2 && job < 12, `the plant job takes the ${hands} hands ${job} hours`);
assert.ok(offered(at(last, 6)), 'with the last day before it, the plant job is offered');
assert.ok(!offered(at(last, 16)), 'with 2 work hours left, the plant job that ends after the window is not');
assert.ok(offered(at(last - 2, 16)), 'two days before, it is');
// the played head sees why: its plan names the window as what holds the field's hoeing, not its next planning day
setClock(st, at(last, 16));
Object.assign(stubble, { stage: 'stubble', sown: null });
Sim.inhabit(st, hh.holder);
assert.strictEqual(Sim.plan(st, st.player.pawn, 'add', { plant: stubble.tile }), true);
VB['sim/jobs'].refreshJobs(st, cal(st.t), true);
const shown = Sim.planView(st, st.player.pawn).tasks.find((x) => x.site === stubble.tile);
assert.strictEqual(shown && shown.waits && shown.waits.rule, 'window', JSON.stringify(shown && shown.waits));
// and with less seed than the least part of a field takes, that it is the seed that lacks
hh.grain = { barley: 9 };
const why = () => Sim.planView(st, st.player.pawn).tasks.find((x) => x.site === stubble.tile).waits;
setClock(st, at(2, 9));
VB['sim/jobs'].refreshJobs(st, cal(st.t), true);
assert.strictEqual(why().rule, 'sowing', JSON.stringify(why()));
assert.match(why().text, /no seed for the field: it takes at least 10 rations of barley/);
Sim.uninhabit(st);
console.log(
  'sowwindow: a field is sown patch by patch and grows in the part sown; no plant job begun that ends after the window',
);
