// @suite fast
// The village mill (VB-093; design.md, Long work and processing: Milling at a mill; The mill and the loom: The mill): a village of three
// farms or more wants one at its moving round; its millstones hewn of the best rock its households' heaps hold; its stone, timber and
// iron gathered from their stores in turn; a water mill on running water within reach of the green, else a windmill on open land, a hill
// first; grinding there five times the sandstone quern (four on granite), a toll of 1 in 16 from another village's household; and no
// quern hewn or turned with a mill in reach. On a small constructed state.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { tinyWorld, tinyState } = require('./lib/tiny.js');
const Mill = VB['sim/mill'],
  { MILL } = Mill,
  Fac = VB['sim/facilities'],
  Stores = VB['sim/stores'],
  Quern = VB['sim/quern'];
const { hexSteps } = VB['sim/hex'];
const { checkState, checkCaches } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('MILL FAIL:', m);
  }
};
const rows = Array(18).fill('.'.repeat(28));
rows[4] = '.'.repeat(10) + '^^^' + '.'.repeat(15); // hills north of the first village's green
const make = () =>
  tinyState(tinyWorld(rows, { seed: 7 }), [{ at: [9, 9], farms: 3, sizes: [5, 5, 5] }, { at: [21, 9], farms: 2, sizes: [5, 4] }], {
    seed: 7,
    herds: true,
  });
check(MILL.perHour === Quern.QUERN.perHour && MILL.flourDays === Quern.QUERN.flourDays, 'the quern\'s rate and flour days, as QUERN\'s');
let st = make();
const v = st.villages[0],
  other = st.villages[1],
  hhs = v.farmsteads.map((id) => st.households[st.farmsteads[id].household]);
v.alderman = hhs[0].holder; // its alderman founds it
VB['sim/graph'].single(st, 'alderman', v.id, v.alderman);
// a village of two farms wants none; one of three wants one, its millstones first
Mill.round(st, other.id);
check(other.mill === undefined, 'a village of two farms wants no mill');
Mill.round(st, v.id);
check(v.mill && v.mill.lacks === 'millstones', `a village of three wants one, its millstones first (${JSON.stringify(v.mill)})`);
const posts = [];
const post = (...a) => posts.push(a);
Mill.villageWork(st, v, v.center, {}, post);
check(!posts.length, 'no hewing while the heaps hold no two loads of one rock');
hhs[0].stone = { granite: 1 };
hhs[1].stone = { granite: 1, sandstone: 1 };
Mill.villageWork(st, v, v.center, {}, post);
check(posts.length === 1 && posts[0][3] === 'hewMillstones', 'the hewing posted at the village once two loads are held');
check(Mill.hewn(st, v, null) && v.millstones.kind === 'granite' && v.millstones.grade === 1, `granite, sound (${JSON.stringify(v.millstones)})`);
check(hhs[0].stone.granite === 0 && hhs[1].stone.granite === 0 && hhs[1].stone.sandstone === 1, 'two loads of granite from the heaps in turn');
// the loads gathered at the rounds, then the mill founded: a windmill (no running water), on the hills
for (const hh of hhs) hh.stone = { granite: 4 };
hhs[0].timber = 12;
Mill.round(st, v.id);
check(v.mill.lacks === 'timber' && v.mill.held.stone === 10 && v.mill.held.timber === 12, `stone and timber laid by (${JSON.stringify(v.mill)})`);
check(hhs[0].stone.granite === 0 && hhs[1].stone.granite === 0 && hhs[2].stone.granite === 2, `the stone taken in turn (${hhs.map((x) => x.stone.granite)})`);
hhs[1].timber = 8;
hhs[2].iron = 1;
Mill.round(st, v.id);
let fac = Mill.ownMill(st, v);
check(fac && fac.kind === 'windmill' && st.w.biome[fac.tile] === VB['world/biomes'].B.HILLS, `a windmill on the hills (${fac && fac.kind})`);
check(fac && hexSteps(st.w, fac.tile, v.center) <= MILL.reach && v.mill.lacks === null, 'within reach of the green');
check(fac && Fac.FACILITY.windmill.stages[0].hours === MILL.wind && Fac.FACILITY.mill.stages[0].hours === MILL.water, 'its hours');
// running water within reach: a water mill
const st2 = make(),
  v2 = st2.villages[0];
const river = v2.center + 2 * st2.w.COLS;
st2.w.river[river] = 50;
const site = Mill.siteFor(st2, v2);
check(site && site.kind === 'mill' && site.tile === river, `a water mill on the river (${JSON.stringify(site)})`);
// standing: grinding there, no quern
fac.stage = 1;
fac.built = st.t;
const hh = hhs[0],
  f = st.farmsteads[hh.farmstead];
check(Mill.millFor(st, hh, f) === null || Mill.millFor(st, hh, f) === fac, 'read again the next day');
st.t += 24;
st.tick += 24 * VB['sim/rules'].TICKS;
check(Mill.millFor(st, hh, f) === fac && Mill.inReach(st, hh), 'its own mill in reach');
check(Math.abs(Mill.speedOf(st, fac) - 4) < 1e-9, `sound granite stones grind four times the quern (${Mill.speedOf(st, fac)})`);
Stores.put(st, hh, 'grain/barley', 200, 'start');
hh.flour = 0;
const qp = [];
Quern.KINDS.grind.available(st, hh, f, { season: 1 }, (...a) => qp.push(a));
check(!qp.length, 'no quern turned with a mill in reach');
const q0 = hh.quern;
hh.quern = null;
hh.stone = { granite: 1 };
const hp = [];
Quern.KINDS.hewQuern.available(st, hh, f, { season: 3 }, (...a) => hp.push(a));
check(!hp.length && !Quern.wantsStone(st, hh), 'no quern hewn with a mill in reach');
hh.quern = q0;
const mp = [];
VB['sim/mill'].KINDS.grindAtMill.available(st, hh, f, { season: 1 }, (...a) => mp.push(a));
check(mp.length === 1 && mp[0][1] === fac.tile && mp[0][2].mill === fac.id, 'grinding posted at the mill');
const g0 = Stores.grainOf(hh),
  n = Mill.ground(st, hh, fac);
check(Math.abs(n - Math.min(Quern.QUERN.perHour * MILL.grindHours * 4, Quern.QUERN.flourDays * VB['sim/hunger'].dailyNeed(st, hh))) < 1e-9, `ground ${n}`);
check(Math.abs(g0 - Stores.grainOf(hh) - n) < 1e-9, 'its own village pays no toll');
// a household of another village pays 1 in 16 to the owning village's store
const oh = st.households[st.farmsteads[other.farmsteads[0]].household];
Stores.put(st, oh, 'grain/barley', 200, 'start');
oh.flour = 0;
const vg = Stores.grainOf(v),
  og = Stores.grainOf(oh),
  on = Mill.ground(st, oh, fac);
check(Math.abs(Stores.grainOf(v) - vg - (og - Stores.grainOf(oh)) / 16) < 1e-9 && on > 0, 'the toll to the owning village');
let bad = [...checkState(st), ...checkCaches(st)];
check(!bad.length, `invariants: ${bad.slice(0, 3).join('; ')}`);
// a save keeps the village's mill
const back = Sim.load(st.w, JSON.parse(JSON.stringify(Sim.save(st))));
check(JSON.stringify(back.villages[0].millstones) === JSON.stringify(v.millstones) && Mill.ownMill(back, back.villages[0]), 'saved and loaded');
v.mill.held.timber = 99;
check(checkState(st).some((m) => /mill: village 0/.test(m)), 'an invariant misses loads beyond the mill’s');
// a run with it: the jobs run
st = make();
for (let d = 0; d < 3; d++) Sim.advance(st, 24);
bad = [...checkState(st), ...checkCaches(st)];
check(!bad.length, `invariants after a run: ${bad.slice(0, 3).join('; ')}`);
if (failed) process.exit(1);
console.log('mill ok');
