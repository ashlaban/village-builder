// @suite fast
// VB-762 (Kim: a shoddily made spade breaks more easily and has a worse edge): a farm's tools, each a thing of its own (VB-2243), have ironwork with a grade.
// A forging, on any day and at most once in a year's days (VB-2241), by the household's smith, makes one tool whole and draws its grade by
// the smith's skill; the grade scales the hours that wear a tenth (WORKMANSHIP.life) and the tools' share of the rate (WORKMANSHIP.work). Mending keeps the grade.
const VB = require('../src/load.js'),
  Iron = VB['sim/ironwork'],
  Toolset = VB['sim/toolset'],
  Stores = VB['sim/stores'],
  { WORKMANSHIP } = VB['sim/workmanship'],
  { YEAR, DAY, SEASON_DAYS } = VB['sim/rules'];
const { setTools } = require('./lib/tools.js');
const { state } = require('./lib/probe.js'),
  { checkState } = require('./lib/invariants.js');
const assert = require('assert');
const st = state(),
  hh = st.households[st.liveHouseholds[0]],
  f = st.farmsteads[hh.farmstead];
VB['sim/facilityrecords'].seedOn(st, f, 'smithy'); // a tool is forged at a forge: the farm's own (Kim, 21 Dec 2026)
const SEASONS = [0, 1, 2, 3].map((season) => ({ season, day: 0, hour: 8 }));
const posted = (c) => {
  const out = [];
  VB['sim/kinds'].KINDS.forge.available(st, hh, f, c, (key) => out.push(key));
  return out;
};
// tools worn below the wooden ceiling, iron held: forged in every season, one at a time, each at most once in a year's days (VB-2243)
const { KIT, TOOLSET } = Toolset,
  forge = VB['sim/kinds'].KINDS.forge,
  at = (t) => Toolset.condition(hh, t);
setTools(hh, 0.3);
Stores.put(st, hh, 'metal/iron', 1, 'smelt');
assert.deepStrictEqual(posted(SEASONS[0]), [], 'no charcoal: the forge waits (VB-2246)');
Stores.put(st, hh, 'charcoal', 10, 'charburn');
for (const c of SEASONS)
  assert.deepStrictEqual(posted(c), [`forge:h${hh.id}:${KIT[0]}`], `a forging posted in season ${c.season}`);
const iron0 = Stores.heldOf(hh, 'metal/iron');
KIT.forEach((tool, k) => {
  forge.done(st, { tool }, hh, SEASONS[0], hh.holder);
  assert.deepStrictEqual(
    KIT.map(at),
    KIT.map((_, i) => (i <= k ? 1 : 0.3)),
    `the ${tool} whole, the others as they were`,
  );
  const g = Toolset.gradeOf(hh, tool);
  assert(Number.isInteger(g) && g >= 0 && g < WORKMANSHIP.grades.length, 'a grade drawn');
  assert.strictEqual(Stores.heldOf(hh, 'tool/' + tool), 0, 'put to use, no spare of it left');
  const next = KIT[k + 1];
  assert.deepStrictEqual(posted(SEASONS[0]), next ? [`forge:h${hh.id}:${next}`] : [], 'then the next');
});
assert(
  Math.abs(Stores.heldOf(hh, 'metal/iron') - (iron0 - Iron.TOOLS.forgeIron)) < 1e-9,
  'the five take the iron of the set: half a bloom; no scrap from wooden tools',
);
assert(
  Math.abs(KIT.reduce((n, t) => n + Iron.forgeHoursOf(t), 0) - Iron.TOOLS.forgeHours) < 1e-9 &&
    KIT.every((t) => Math.abs(Iron.forgeHoursOf(t) - Iron.TOOLS.forgeHours * TOOLSET[t].part) < 1e-9),
  'and its hours',
);
Stores.put(st, hh, 'metal/iron', 1, 'smelt');
{
  for (const t of KIT) Toolset.setCondition(hh, t, 0.3);
  for (const c of SEASONS) assert.deepStrictEqual(posted(c), [], 'each at most once a year');
  // counted from the forging, not by the calendar: none the day before a year is out, though the new year has come
  const t = st.t;
  st.t = t + YEAR - DAY;
  assert.deepStrictEqual(posted(SEASONS[0]), [], 'a day short of a year: none');
  st.t = t + YEAR;
  assert.deepStrictEqual(posted(SEASONS[0]), [`forge:h${hh.id}:${KIT[0]}`], 'a year after: wanted again');
  st.t = t;
}
// the grade scales the wear and the edge
const job = { kind: 'plow', field: { crop: 'fallow' }, owner: { type: 'household', id: hh.id } };
const worked = (g) => {
  setTools(hh, 1, g);
  Toolset.wear(st, job, 50);
  const worn = 1 - at('ploughshare');
  setTools(hh, 0.5, g);
  return { worn, rate: Toolset.rate(st, job) };
};
const shoddy = worked(0),
  fine = worked(3);
assert(
  Math.abs(shoddy.worn / fine.worn - WORKMANSHIP.life[3] / WORKMANSHIP.life[0]) < 1e-9,
  'a shoddy tool wears faster by life',
);
const share = (g) => Toolset.WEAR.share * WORKMANSHIP.work[g];
assert(
  Math.abs(shoddy.rate - (1 - share(0) * 0.5)) < 1e-9 && Math.abs(fine.rate - (1 - share(3) * 0.5)) < 1e-9,
  'its edge by work',
);
// mending keeps the grade
setTools(hh, 0.4, 2);
Iron.mended(st, hh, 'axe');
assert(at('axe') > 0.4 && Toolset.gradeOf(hh, 'axe') === 2, 'mending keeps the grade');
// a spare tool lies in the store, by grade, until the one in use is worn to a wooden one's
// condition: then the best takes its place
setTools(hh, 1, 1);
for (const grade of [1, 3, 2]) Stores.put(st, hh, 'tool/axe', 1, { kind: 'forge', grade });
const felled = { kind: 'fell', owner: job.owner };
Toolset.wear(st, felled, 50);
assert(at('axe') < 1 && Stores.heldOf(hh, 'tool/axe') === 3, 'worn, but in use still');
Toolset.wear(st, felled, 200);
Iron.putToUse(st, hh); // at its head's review (VB-2244)
assert(
  at('axe') === 1 && Toolset.gradeOf(hh, 'axe') === 3 && Stores.heldOf(hh, 'tool/axe') === 2,
  'the finest spare taken up',
);
assert.deepStrictEqual(checkState(st), [], 'the state holds');
{
  // the estate: a sound tool in use is handed on with the spare ones, by its grade; a worn one as its scrap; a wooden one is not
  for (const t of KIT) Toolset.setCondition(hh, t, 0.3);
  Toolset.setCondition(hh, 'axe', 0.95);
  Toolset.setCondition(hh, 'spade', 0.7);
  const held = Stores.heldOf(hh, 'metal/iron'),
    { goods } = VB['sim/heirs'].takeEstate(st, hh);
  assert.deepStrictEqual(goods['tool/axe'], [0, 1, 1, 1, 0], 'the axe in use with the two spare ones');
  assert(!KIT.some((t) => t !== 'axe' && goods['tool/' + t]), 'no worn tool as a sound one');
  assert(Math.abs(goods['metal/iron'] - held - Iron.TOOLS.scrap * TOOLSET.spade.part) < 1e-9, "the worn spade's iron");
}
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
      setTools(h, 0.3); // under the wooden ceiling: mended with wood at its own hearth
      for (const fd of farm.fields) {
        fd.stage = ripe ? 'ripe' : 'stubble';
        KINDS.reap.available(s, h, fd, c, post('reap'), farm);
      }
      KINDS.mendtools.available(s, h, farm, c, post('mendtools'));
      VB['sim/day'].allot(s, h, c);
      const lists = Object.values(s.plans.households.get(h.id).day.lists).filter((l) => l.length),
        at = `season ${season}, ${ripe ? 'ripe fields' : 'no field work'}`;
      const mending = `mendtools:h${h.id}:${KIT[0]}`;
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
  `forge: a tool forged in any season, grade drawn; 50 hours wear ${shoddy.worn.toFixed(3)} of a shoddy ploughshare, ${fine.worn.toFixed(3)} of a fine one`,
);
