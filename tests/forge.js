// @suite fast
// VB-762 (Kim: a shoddily made spade breaks more easily and has a worse edge): a farm's tools are one set whose ironwork has a grade.
// A forging, on any day of the year and at most once in it (VB-2241), by the household's smith, makes the set whole and draws its grade by the smith's skill; the grade scales the
// hours that wear a tenth (WORKMANSHIP.life) and the tools' share of the rate (WORKMANSHIP.work). Mending keeps the grade.
const VB = require('../src/load.js'),
  Iron = VB['sim/ironwork'],
  Stores = VB['sim/stores'],
  { WORKMANSHIP } = VB['sim/workmanship'],
  { YEAR, DAY, SEASON_DAYS } = VB['sim/rules'];
const { state } = require('./lib/probe.js');
const assert = require('assert');
const st = state(),
  hh = st.households[st.liveHouseholds[0]],
  f = st.farmsteads[hh.farmstead];
VB['sim/facilityrecords'].seedOn(st, f, 'smithy'); // a set is forged at a forge: the farm's own (Kim, 21 Dec 2026)
const SEASONS = [0, 1, 2, 3].map((season) => ({ season, day: 0, hour: 8 }));
const posted = (c) => {
  const out = [];
  VB['sim/kinds'].KINDS.forge.available(st, hh, f, c, (key) => out.push(key));
  return out;
};
// a set worn below the wooden ceiling, iron held: forged in every season
hh.tools = 0.3;
Stores.put(st, hh, 'metal/iron', 1, 'smelt');
for (const c of SEASONS)
  assert.deepStrictEqual(posted(c), [`forge:h${hh.id}`], `a forging posted in season ${c.season}: its ironwork gone`);
const iron0 = Stores.heldOf(hh, 'metal/iron');
VB['sim/kinds'].KINDS.forge.done(st, null, hh, SEASONS[0], hh.holder);
assert.strictEqual(hh.tools, 1, 'the set whole');
assert(
  Number.isInteger(hh.toolGrade) && hh.toolGrade >= 0 && hh.toolGrade < WORKMANSHIP.grades.length,
  'a grade drawn',
);
assert(
  Math.abs(Stores.heldOf(hh, 'metal/iron') - (iron0 - Iron.TOOLS.forgeIron)) < 1e-9,
  'half a bloom taken; no scrap from wooden tools',
);
hh.tools = 0.3;
Stores.put(st, hh, 'metal/iron', 1, 'smelt');
for (const c of SEASONS) assert.deepStrictEqual(posted(c), [], 'at most one forging a year');
{
  // counted from the forging, not by the calendar: none the day before a year is out, though the new year has come
  const t = st.t;
  st.t = t + YEAR - DAY;
  assert.deepStrictEqual(posted(SEASONS[0]), [], 'a day short of a year: none');
  st.t = t + YEAR;
  assert.deepStrictEqual(posted(SEASONS[0]), [`forge:h${hh.id}`], 'a year after: wanted again');
  st.t = t;
}
hh.tools = 1;
// the grade scales the wear and the edge
const job = { kind: 'plow', owner: { type: 'household', id: hh.id } };
const at = (g) => {
  hh.toolGrade = g;
  hh.tools = 1;
  Iron.wear(st, job, 100);
  const worn = 1 - hh.tools;
  hh.tools = 0.5;
  return { worn, rate: Iron.rate(st, job) };
};
const shoddy = at(0),
  fine = at(3);
assert(
  Math.abs(shoddy.worn / fine.worn - WORKMANSHIP.life[3] / WORKMANSHIP.life[0]) < 1e-9,
  'a shoddy set wears faster by life',
);
const share = (g) => Iron.TOOLS.share * WORKMANSHIP.work[g];
assert(
  Math.abs(shoddy.rate - (1 - share(0) * 0.5)) < 1e-9 && Math.abs(fine.rate - (1 - share(3) * 0.5)) < 1e-9,
  'its edge by work',
);
// mending keeps the grade
hh.toolGrade = 2;
hh.tools = 0.4;
Iron.mended(st, hh);
assert.strictEqual(hh.toolGrade, 2, 'mending keeps the grade');
// The fields come first by the ordinary value of the work, and no season is named (VB-2241; Kim, 24 Dec 2026): in any season the day of
// a household with ripe fields and worn tools opens with the reaping for every hand, the mending after it; with no field work due the
// mending is the first task of a hand
{
  const Jobs = VB['sim/jobs'],
    { KINDS } = VB['sim/kinds'],
    { cal } = VB['sim/rules'];
  for (const kind of ['mendtools', 'forge', 'ironpot', 'kettle'])
    assert.strictEqual(KINDS[kind].when, undefined, `${kind}: work for any day`);
  for (const season of [0, 1, 2, 3])
    for (const ripe of [false, true]) {
      const s = state(),
        h = s.households[s.liveHouseholds[0]],
        farm = s.farmsteads[h.farmstead],
        owner = { type: 'household', id: h.id },
        post = (kind) => (key, site, x) => Jobs.post(s, key, kind, owner, site, x);
      while (cal(s.t).season !== season || cal(s.t).hour !== 8) s.t++;
      const c = cal(s.t);
      h.tools = 0.3; // under the wooden ceiling: mended with wood at its own hearth
      for (const fd of farm.fields) {
        fd.stage = ripe ? 'ripe' : 'stubble';
        KINDS.reap.available(s, h, fd, c, post('reap'), farm);
      }
      KINDS.mendtools.available(s, h, farm, c, post('mendtools'));
      VB['sim/day'].allot(s, h, c);
      const lists = Object.values(s.plans.households.get(h.id).day.lists).filter((l) => l.length),
        at = `season ${season}, ${ripe ? 'ripe fields' : 'no field work'}`;
      const mending = `mendtools:h${h.id}`;
      assert(lists.length && lists.some((l) => l.includes(mending)), `${at}: the mending is in the day`);
      if (ripe)
        assert(
          lists.every((l) => l[0].startsWith('reap:')),
          `${at}: the reaping first for every hand`,
        );
      else
        assert(
          lists.some((l) => l[0] === mending),
          `${at}: the mending first`,
        );
    }
}
console.log(
  `forge: a set forged in any season, grade drawn; 100 hours wear ${shoddy.worn.toFixed(3)} of a shoddy set, ${fine.worn.toFixed(3)} of a fine one`,
);
