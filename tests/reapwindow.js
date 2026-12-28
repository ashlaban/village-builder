// @suite fast
// A field is reaped patch by patch (Kim, 27 Dec 2026), as it is sown: the patches cut are bound in sheaves on it and stay so, whoever goes on
// with the rest and whatever comes to the crop still standing; the task posted anew asks only for the patches left; and the frost takes
// only what still stands. On a tiny farm at seed 7, and on a field sown in part.
const assert = require('assert'),
  VB = require('../src/load.js');
const { DAY, SEASON_DAYS, cal } = VB['sim/rules'],
  { KINDS } = VB['sim/kinds'],
  { PATCHES } = VB['sim/landyear'],
  { reapedPatches } = VB['sim/fieldwork'],
  { fieldsFrost, standing } = VB['sim/fields'];
const { setClock } = require('./lib/clock.js'),
  { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
// one farm with a ripe field, sown in `part` of it
const scene = (part) => {
  const st = tinyState(
    tinyWorld(Array.from({ length: 18 }, () => '.'.repeat(24))),
    [{ at: [8, 8], farms: 1, sizes: [6] }],
    {
      seed: 7,
    },
  );
  const f = st.farmsteads[0],
    hh = st.households[f.household],
    fd = f.fields[0];
  setClock(st, (2 * SEASON_DAYS + 2) * DAY + 9);
  Object.assign(fd, { rotation: 'every', crop: 'barley', stage: 'ripe', sown: cal(st.t).day - 20, part });
  if (part === undefined) delete fd.part;
  const post = () => {
    let extra = null;
    KINDS.reap.available(st, hh, fd, cal(st.t), (k, site, x) => (extra = x), f);
    return extra && { kind: 'reap', owner: { type: 'household', id: hh.id }, claims: [], done: 0, ...extra };
  };
  return { st, f, hh, fd, post };
};
for (const part of [undefined, 20 / PATCHES]) {
  const { st, f, fd, post, hh } = scene(part),
    all = part ? 20 : PATCHES,
    crop = standing(st, fd),
    j = post();
  assert.strictEqual(j.patches, all, 'the whole crop is to reap');
  j.done = j.hours / 2;
  KINDS.reap.worked(st, j);
  KINDS.reap.worked(st, j); // a second hand's call of the same reckoning cuts no more
  const n = Math.floor(all / 2);
  assert.strictEqual(fd.cut, n, 'half the hours, half the patches');
  assert.strictEqual(reapedPatches(st, f, fd), n, 'and the page reads them');
  assert.ok(near(fd.held, (crop * n) / all), 'with what stood on them');
  assert.strictEqual(fd.stage, 'ripe');
  assert.deepStrictEqual(checkState(st), [], 'invariants of a field half reaped');
  // the task posted anew asks for the rest
  const rest = post();
  assert.ok(
    rest.patches === all - n && near(rest.hours, (j.hours * (all - n)) / all, 0.11),
    `${rest.hours} of ${j.hours}`,
  );
  // cattle in the crop take from what stands, not from the sheaves
  VB['sim/fields'].trample(fd);
  const held = fd.held,
    left = standing(st, fd);
  assert.ok(left < crop);
  rest.done = rest.hours;
  KINDS.reap.worked(st, rest);
  assert.ok(near(fd.held, held + (left * (all - n)) / all), 'the sheaves bound before are whole');
  KINDS.reap.done(st, rest, hh, cal(st.t));
  assert.ok(fd.stage === 'stooks' && fd.cut === undefined && fd.trampled === undefined);
  assert.ok(fd.held >= Math.floor(0.9 * left) && fd.held <= Math.ceil(1.1 * crop), `${fd.held} rations in stooks`);
  assert.deepStrictEqual(checkState(st), [], 'invariants of a field reaped');
}
// the frost takes what stands: the patches reaped are kept, and a field not begun is lost whole
{
  const { st, f, fd, post } = scene(),
    crop = standing(st, fd),
    [, other] = f.fields;
  Object.assign(other, { rotation: 'every', crop: 'barley', stage: 'ripe', sown: fd.sown });
  const j = post();
  j.done = j.hours / 7;
  KINDS.reap.worked(st, j);
  assert.strictEqual(fd.cut, 7);
  fieldsFrost(st);
  assert.ok(fd.stage === 'stooks' && fd.cut === undefined, 'the part reaped lies in stooks');
  assert.ok(fd.held >= Math.floor((0.9 * crop) / 7) && fd.held <= Math.ceil((1.1 * crop) / 7), `${fd.held} of ${crop}`);
  assert.ok(other.stage === 'stubble' && other.held === 0, 'the field not begun is lost');
  KINDS.reap.worked(st, { ...j, done: j.hours }); // its hands finish their hours on a field no longer ripe
  assert.strictEqual(fd.stage, 'stooks');
  assert.deepStrictEqual(checkState(st), [], 'invariants after the frost');
}
console.log('reapwindow: a field is reaped patch by patch, and the frost takes only what still stands');
