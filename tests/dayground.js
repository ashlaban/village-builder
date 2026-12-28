// @suite fast
// What a morning's plan may count on (Kim, 28 Dec 2026): a building's timber trip half felled stands through the night's planning, its
// hours kept, and serves the step its project is at then; and ground no way leads to (an islet once the ice is gone) is neither chosen for
// digging nor given a member's hours. On a tiny world with a forest to the north and an islet beyond a strait to the east.
const assert = require('assert');
const VB = require('../src/load.js'),
  Jobs = VB['sim/jobs'],
  Dig = VB['sim/dig'],
  { cal } = VB['sim/rules'],
  { finish } = VB['sim/rests'],
  { MORNING } = VB['sim/plandays'],
  { DEPOSIT } = VB['world/geology'],
  { KINDS } = VB['sim/kinds'],
  { canWalk } = VB['sim/routes'];
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'F'.repeat(12) : '.'.repeat(12)) + '~~~..~');
const st = tinyState(tinyWorld(rows), [{ at: [7, 6], farms: 2, sizes: [5, 4] }], { seed: 4 });
const f = st.farmsteads[st.villages[0].farmsteads[0]],
  hh = st.households[f.household],
  owner = { type: 'household', id: hh.id },
  COLS = rows[0].length;
const night = () => {
  for (let n = 0; n <= MORNING.last; n++) finish(Jobs.morningReview(st, cal(st.t), n)); // the night's work rests part way
};

// 1. the felling stands overnight
{
  const boat = VB['sim/projectplans'].makeProject(st, 'household', hh.id, {
    what: 'boat',
    small: true,
    water: 0,
    steps: [{ kind: 'boat', place: f.house + 1, hours: 20, wood: 0, timber: 6 }],
  });
  const key = VB['sim/projects'].timberOf(st, f).find((n) => n.site === boat.steps[0]).key;
  night();
  const trip = st.jobs.get(key);
  assert(trip && trip.owner.id === hh.id, `the night posts the boat's felling (${[...st.jobs.keys()]})`);
  trip.done = 1.5;
  trip.timberFor = null;
  night();
  assert(st.jobs.get(key) === trip && trip.done === 1.5, 'the next night leaves it standing, its hours kept');
  assert.strictEqual(trip.timberFor, boat.steps[0], "it is for its project's open step");
  boat.steps[0].wood = 6;
  night();
  assert(!st.jobs.has(key), 'taken down once its site has its timber');
}

// 2. ground beyond the strait
const near = [...Array(st.w.N).keys()].find(
    (t) => t !== f.house && t % COLS < 11 && t >= 3 * COLS && Dig.mayDig(st, hh, f, t),
  ),
  isle = 6 * COLS + 15;
assert(canWalk(st, f.house, near) && !canWalk(st, f.house, isle), 'a way to the near tile, none to the islet');
{
  // a small world has no deposits: it is given their arrays
  Object.assign(st.w, {
    deposit: new Uint8Array(st.w.N),
    depositLeft: new Uint8Array(st.w.N),
    depositFull: new Uint8Array(st.w.N).fill(5),
    dugDay: new Int32Array(st.w.N),
  });
  hh.goods.clay = 0;
  const posts = (tile) => {
    st.w.deposit[tile] = DEPOSIT.CLAY;
    st.w.depositLeft[tile] = 5;
    assert(Dig.mayDig(st, hh, f, tile), `it may dig there (${tile})`);
    hh.digAt = undefined;
    Dig.digSite(st, hh, f); // the search made, its answer then the tile asked about
    hh.digAt = { ...hh.digAt, clay: tile };
    const out = [];
    KINDS.dig.available(st, hh, f, null, (key, site) => out.push(site));
    return out;
  };
  assert.deepStrictEqual(posts(near), [near], 'clay a way leads to is dug');
  assert(!posts(isle).includes(isle), 'clay reached only over the ice is left till it bears again');
}
{
  const drop = VB['sim/agents'].dropJob;
  for (const j of [...(st.jobsBy.get(`household:${hh.id}`) || [])]) drop(st, j); // the digging the one task to give
  const hoursAt = (site) => {
    const j = Jobs.post(st, `dig:h${hh.id}:${site}`, 'dig', owner, site, { farm: f, good: 'clay' });
    VB['sim/day'].allot(st, hh, cal(st.t));
    const day = st.plans.households.get(hh.id).day;
    let h = 0;
    for (const m of Object.keys(day.lists)) day.lists[m].forEach((k, i) => k === j.key && (h += day.hours[m][i]));
    drop(st, j);
    return h;
  };
  assert(hoursAt(near) > 0, 'digging on the near side is given hours');
  assert.strictEqual(hoursAt(isle), 0, 'one on the islet is given none');
}
console.log('dayground ok');
