// @suite fast
// VB-762 (Kim: a shoddily made spade breaks more easily and has a worse edge): a farm's tools are one set whose ironwork has a grade.
// A forging in winter, by the household's smith, makes the set whole and draws its grade by the smith's skill; the grade scales the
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
const winter = { season: 3, day: 0, hour: 8 },
  autumn = { season: 2, day: 0, hour: 8 };
const posted = (c) => {
  const out = [];
  VB['sim/kinds'].KINDS.forge.available(st, hh, f, c, (key) => out.push(key));
  return out;
};
// a set worn below the wooden ceiling, iron held: forged in winter, not in autumn
hh.tools = 0.3;
Stores.put(st, hh, 'metal/iron', 1, 'smelt');
assert.deepStrictEqual(posted(autumn), [], 'no forging out of winter');
assert.deepStrictEqual(
  posted(winter),
  [`forge:h${hh.id}`],
  'a forging posted in winter for a set with its ironwork gone',
);
const iron0 = Stores.heldOf(hh, 'metal/iron');
VB['sim/kinds'].KINDS.forge.done(st, null, hh, winter, hh.holder);
assert.strictEqual(hh.tools, 1, 'the set whole');
assert(
  Number.isInteger(hh.toolGrade) && hh.toolGrade >= 0 && hh.toolGrade < WORKMANSHIP.grades.length,
  'a grade drawn',
);
assert(
  Math.abs(Stores.heldOf(hh, 'metal/iron') - (iron0 - Iron.TOOLS.forgeIron)) < 1e-9,
  'half a bloom taken; no scrap from wooden tools',
);
assert.deepStrictEqual(posted(winter), [], 'at most one forging a winter');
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
console.log(
  `forge: a set forged in winter, grade drawn; 100 hours wear ${shoddy.worn.toFixed(3)} of a shoddy set, ${fine.worn.toFixed(3)} of a fine one`,
);
