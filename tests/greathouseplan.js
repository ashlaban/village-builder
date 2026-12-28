// @suite fast
// The great house by the player's plan (sim/upgrade, sim/ladder, sim/builders): the farm view offers it on a farmhouse on stone, then its
// decoration a round at a time, each an upgrade task; a played head hires hands for it only while it has said so (the verb hireBuilders),
// and they work beside the members its task names; a round no hand of the household is skilled for waits for a hired one.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { setAutoOff } = require('./lib/byhand.js')(VB);
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const { DAY, YEAR } = VB['sim/rules'],
  { newHouse } = VB['sim/house'],
  { ageOf } = VB['sim/ages'],
  { margin } = VB['sim/spare'],
  Stores = VB['sim/stores'];
const rows = Array.from({ length: 12 }, (_, i) => (i < 4 ? 'FFFFFFFFFFFFFFFF' : '................'));
const st = tinyState(tinyWorld(rows, { stones: 200 }), [{ at: [8, 7], farms: 3 }], { seed: 4, herds: true });
st.naturalDeaths = false;
Sim.advance(st, 3);
const hh = st.households[2],
  me = hh.holder,
  f = st.farmsteads[hh.farmstead];
Sim.inhabit(st, me);
setAutoOff(st, me);
Sim.advance(st, (22 - (st.t % DAY) + DAY) % DAY); // to ten at night: the day's hired hands are read then
Object.assign(f, { rung: 'timber', grade: 'stone' }); // a test's write: a farmhouse on stone
newHouse(st, f);
const next = () => Sim.farmView(st, f.id, me).next[0],
  add = (what) => Sim.plan(st, me, 'add', { upgrade: f.house, what, hand: me }),
  tasks = () => VB['sim/steps'].taskPlan(st, me).tasks,
  mine = { n: 0 }, // the days' hands hired for this household's project
  hired = () => mine.n,
  feed = () => margin(st, hh, 'show') < 300 && Stores.put(st, hh, Stores.grainGood('barley'), 600, 'harvest'),
  days = (n, until) => {
    for (let d = 0; d < n; d++) {
      if (until()) return d;
      feed();
      Sim.advance(st, DAY);
      for (const e of Object.values((st.handsToday || { by: {} }).by))
        if (e.household === hh.id && e.work === 'project') mine.n++;
    }
    return n;
  };
feed();

// ---- 1. offered, planned, and built with nobody hired unasked ----
assert.deepStrictEqual([next().what, next().ok, next().why], ['hall', true, null]);
assert.match(String(add('decor1')), /no great house/);
const site = VB['sim/court'].courtSites(st, f).at(-1).tile, // the hex its head names for it (sim/court)
  on = (tile) => Sim.plan(st, me, 'add', { upgrade: f.house, what: 'hall', hand: me, site: tile });
assert.match(String(on(f.house)), /cannot stand on/);
{
  // with automatic behaviour on, the head begins it too (VB-2371)
  const s2 = Sim.load(tinyWorld(rows, { stones: 200 }), JSON.parse(JSON.stringify(Sim.save(st))));
  Sim.setAuto(s2, me, true);
  assert.strictEqual(Sim.plan(s2, me, 'add', { upgrade: f.house, what: 'hall', site }), true);
  Sim.advance(s2, DAY);
  assert.strictEqual(s2.farmsteads[f.id].court, site, 'begun by a head planning for itself');
}
{
  // on a field of its own in crop it waits for the harvest, and stands there then
  const s3 = Sim.load(tinyWorld(rows, { stones: 200 }), JSON.parse(JSON.stringify(Sim.save(st)))),
    g = s3.farmsteads[f.id],
    tile = VB['sim/court'].courtSites(s3, g)[0].tile,
    fd = { ...g.fields[0], id: 90, tile, stage: 'growing', held: 0 };
  VB['sim/land'].take(s3, tile);
  VB['sim/ownership'].setOwner(s3, tile, { type: 'household', id: hh.id });
  g.fields.push(fd);
  Sim.setAuto(s3, me, true);
  assert.strictEqual(Sim.plan(s3, me, 'add', { upgrade: g.house, what: 'hall', site: tile }), true);
  Sim.advance(s3, DAY / 2);
  assert.strictEqual(g.court, undefined, 'it waits for the crop');
  fd.stage = 'stubble';
  Sim.advance(s3, DAY);
  assert.strictEqual(g.court, tile, 'and is begun once the crop is in');
}
assert.strictEqual(on(site), true);
assert.strictEqual(next().planned, true);
days(6, () => false);
assert.strictEqual(Sim.farmView(st, f.id, me).building.what, 'hall');
assert.strictEqual(f.court, site, 'on the hex named');
assert.strictEqual(hired(), 0, 'nobody is hired unasked');

// ---- 2. the switch: the head alone, and hands beside the member named ----
assert.match(String(Sim.head(st, me, 'hireBuilders', {})), /say whether/);
assert.strictEqual(Sim.head(st, me, 'hireBuilders', { on: true }), true);
const built = days(500, () => f.rung === 'hall');
assert.strictEqual(f.rung, 'hall', `built in ${built} days`);
assert(hired() > 0, 'hands were hired');
assert.deepStrictEqual(checkState(st), []);
days(3, () => !tasks().some((t) => t.what === 'hall'));
assert(!tasks().some((t) => t.what === 'hall'), 'its task leaves the plan');

// ---- 3. its decoration: a round at a time, by a skilled hand hired ----
const skill = (id, level) => ((st.pawns[id].skills ??= {}).building = { level, at: st.t });
for (const id of st.living) skill(id, 0.05);
// every grown hand of the other houses: one alone may have work of its own for years, and its skill fades meanwhile
const carvers = st.living.filter((id) => {
  const p = st.pawns[id];
  return p.household !== null && p.household !== hh.id && ageOf(st, p) > 20 && ageOf(st, p) < 50;
});
assert.deepStrictEqual([next().what, next().ok], ['decor1', true]);
assert.match(String(add('decor2')), /a round at a time/);
assert.strictEqual(add('decor1'), true);
days(8, () => false);
assert(!f.decor, 'no hand of the house can do it');
assert(
  tasks().some((t) => t.what === 'decor1'),
  'and the task stands',
);
for (const id of carvers) skill(id, 0.8);
const carved = days(Math.round((3 * YEAR) / DAY), () => f.decor === 1);
assert.strictEqual(f.decor, 1, `carved in ${carved} days`);
days(3, () => !tasks().some((t) => t.what === 'decor1'));
assert(!tasks().some((t) => t.what === 'decor1'), 'its task leaves the plan');
assert.strictEqual(next().what, 'decor2');

// ---- 4. switched off, nobody is hired; a save keeps the choice ----
const back = Sim.load(tinyWorld(rows, { stones: 200 }), JSON.parse(JSON.stringify(Sim.save(st))));
assert.strictEqual(back.households[hh.id].hiring, true);
assert.strictEqual(back.farmsteads[f.id].decor, 1);
assert.strictEqual(Sim.head(st, me, 'hireBuilders', { on: false }), true);
assert.strictEqual(add('decor2'), true);
const was = hired();
days(8, () => false);
assert.strictEqual(hired(), was, 'nobody is hired once switched off');
assert.deepStrictEqual(checkState(st), []);
console.log(`greathouseplan: built in ${built} days, the first round carved in ${carved}, ${hired()} days hired`);
