// @suite fast
// The torp (Kim, 4-5 Dec 2026; sim/torp): a head's farm for its heir is cleared on the village's outland, the best farmland within
// TORP.hours' walk of the home farm first; the village's yes is its alderman's, none while the office is vacant. On a small constructed
// state: a village on meadow, a brook to the east whose banks are the better land.
const VB = require('../src/load.js'),
  { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const T = VB['sim/torp'],
  { TORP } = T,
  { issue } = VB['sim/commands'],
  Projects = VB['sim/projects'],
  { fertility } = VB['sim/crops'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('TORP FAIL:', m);
  }
};
const rows = Array(16).fill('.'.repeat(40)),
  w = tinyWorld(rows, { seed: 7 });
for (let r = 0; r < 16; r++) {
  w.river[r * w.COLS + 30] = 1; // a brook to the east: the land beside it the best
  w.fresh[r * w.COLS + 30] = VB['world/water'].FRESH.BROOK;
}
const st = tinyState(w, [{ at: [8, 8], farms: 3, sizes: [6, 5, 5] }], { seed: 7 });
const v = st.villages[0],
  hh = st.households[0],
  f = st.farmsteads[hh.farmstead];
const heir = hh.members.find((id) => id !== hh.holder && st.pawns[id].age >= 18 && st.pawns[id].alive);
check(heir !== undefined, 'an adult heir at home');

// the site: by the brook, the better land, within the walk
const site = T.torpSite(st, v, f.house);
check(site !== null, 'a site is found');
check(
  site && fertility(st.w, site.land) > 1 && site.hours <= TORP.hours,
  `the best farmland within ${TORP.hours} hours first (${JSON.stringify(site)}, fertility ${site && fertility(st.w, site.land)})`,
);
check(site && st.owner[site.house] === 0 && !st.used.has(site.house), "outside the village's fields");

// no alderman: no leave
const ask = () =>
  issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'heirFarm', heir }, source: 'pawn' });
v.alderman = null;
const r = ask();
check(typeof r === 'string' && /alderman/.test(r), `no leave while the office is vacant (${r})`);
// an alderman: leave given, the plot begun at the site as the household's project
v.alderman = st.households[1].holder;
VB['sim/graph'].single(st, 'alderman', v.id, v.alderman);
check(ask() === true, "begun with the alderman's leave");
const p = Projects.ownOf(st, hh.id);
check(p && p.what === 'plot' && p.by === hh.id && p.intended === heir, "the household's plot for its heir");
check(p && p.steps[0].places[0].tile === site.house, "at the torp's site");
check(
  st.record.some((e) => e.kind === 'plotStarted' && /leave to clear a torp/.test(e.text)),
  "the alderman's leave told",
);
// a torp built stands under the home farm: at the year's reckoning its household owes the home farm TORP.days days of work, once
const other = st.households[2],
  Obligations = VB['sim/obligations'];
// its home farm read from the household that built it (by)
v.plots.push({ id: 99, village: v.id, intended: other.holder, holder: other.holder, started: 0, farmstead: other.farmstead, tiles: [], by: hh.id }); // prettier-ignore
const owed = () =>
  Obligations.due(st, { kind: 'household', id: hh.id }, 'creditor', 'days').filter(
    (o) => o.source === 'torp' && o.debtor.id === other.id,
  );
T.oweTorpDays(st);
check(
  owed().length === 1 && owed()[0].owes.days === TORP.days,
  `the torp owes ${TORP.days} days (${JSON.stringify(owed())})`,
);
T.oweTorpDays(st);
check(owed().length === 1, 'once while they are owed');
v.plots.pop();
check(!checkState(st).length, 'invariants: ' + checkState(st).slice(0, 3).join('; '));
if (failed) process.exit(1);
console.log(
  `torp ok: site ${site.hours.toFixed(1)} hours out, by the brook; leave refused without an alderman, given with one; ${TORP.days} days owed a year`,
);
