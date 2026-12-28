// @suite fast
// The village mill (VB-093; design.md, Long work and processing: Milling at a mill; The mill and the loom: The mill): a village of three
// farms or more wants one at its moving round; its millstones hewn of the best rock its households' heaps hold; its stone, timber and
// iron gathered from their stores in turn; a brook mill on running water within reach of the green, none without (the windmill comes with
// the big mill); grinding there about 4 times the sandstone quern (a fifth less on granite) in its spells of the year, a toll of 1 in
// 16 from another village's household; and no quern hewn or turned with a mill in reach and turning. On a small constructed state.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { tinyWorld, tinyState, tileAt } = require('./lib/tiny.js');
const Mill = VB['sim/mill'],
  { MILL } = Mill,
  Fac = VB['sim/facilityrecords'],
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
// a brook six rows north of the first village's green, within MILL.reach (a brook mill needs running water: Kim, 5 Dec 2026), laid
// on the world before the state, as tests/boothwater.js lays one
const { FRESH } = VB['world/water'];
const state = (wet) => {
  const w = tinyWorld(rows, { seed: 7 });
  if (wet) {
    const t = tileAt(w, 9, 3);
    w.river[t] = 1;
    w.fresh[t] = FRESH.BROOK;
  }
  return tinyState(
    w,
    [
      { at: [9, 9], farms: 3, sizes: [5, 5, 5] },
      { at: [21, 9], farms: 2, sizes: [5, 4] },
    ],
    { seed: 7, herds: true },
  );
};
const make = () => state(true),
  dry = () => state(false);
check(
  MILL.perHour === Quern.QUERN.perHour && MILL.flourDays === Quern.QUERN.flourDays,
  "the quern's rate and flour days, as QUERN's",
);
let st = make();
const v = st.villages[0],
  other = st.villages[1],
  hhs = v.farmsteads.map((id) => st.households[st.farmsteads[id].household]);
v.alderman = hhs[0].holder; // its alderman founds it
VB['sim/graph'].single(st, 'alderman', v.id, v.alderman);
// a village of two farms wants none; one of three wants one, its millstones first
Mill.meeting(st, other.id);
check(other.mill === undefined, 'a village of two farms wants no mill');
// the meeting votes (Kim, 5 Dec 2026): a holder whose house lies beyond a mill's use of the green saves no grinding and votes no
const use = MILL.use;
MILL.use = 0;
Mill.meeting(st, v.id);
MILL.use = use;
check(
  v.mill === undefined && st.record.some((e) => e.kind === 'millVote' && e.village === v.id && e.n === 0),
  'no saving, no mill: the meeting votes it down',
);
Mill.meeting(st, v.id);
check(
  st.record.some((e) => e.kind === 'millVote' && e.village === v.id && e.n === 2 && /2 to 1/.test(e.text)),
  'each holder saves its grinding at home, but one whose meadow lies by the brook: two to one for the mill',
);
check(
  v.mill && v.mill.lacks === 'millstones',
  `a village of three wants one, its millstones first (${JSON.stringify(v.mill)})`,
);
let posts = [];
const post = (...a) => posts.push(a);
// one carry of a posted load: taken up at the household's house, laid at its place
const carry = (p) => {
  const j = { ...p[2], site: p[1] },
    n = Mill.loadTaken(st, j);
  if (n > 0) Mill.loadLaid(st, j, n);
  return n;
};
VB['sim/tasks'].sharedRuleOf('sim/mill', 'villageWork')(st, v, v.center, {}, post);
check(!posts.length, 'no hewing while the heaps hold no two loads of one rock');
hhs[0].stone = { granite: 1 };
hhs[1].stone = { granite: 1, sandstone: 1 };
VB['sim/tasks'].sharedRuleOf('sim/mill', 'villageWork')(st, v, v.center, {}, post);
check(
  posts.length === 1 &&
    posts[0][3] === 'millstuff' &&
    posts[0][2].dest === v.center &&
    posts[0][2].good === 'stone/granite',
  `a load of granite carried to the green first (${JSON.stringify(posts[0])})`,
);
check(!Mill.hewn(st, v, null), 'nothing hewn while the rock lies in the heaps');
for (let k = 0; k < 2; k++) {
  posts = [];
  VB['sim/tasks'].sharedRuleOf('sim/mill', 'villageWork')(st, v, v.center, {}, post);
  check(
    posts[0][1] === st.farmsteads[st.households[posts[0][2].from].farmstead].house,
    'taken up at the household’s house',
  );
  check(carry(posts[0]) === 1, 'a load carried');
}
check(
  v.mill.rock.granite === 2 && hhs[0].stone.granite === 0 && hhs[1].stone.granite === 0 && hhs[1].stone.sandstone === 1,
  `two loads of granite carried off the heaps (${JSON.stringify(v.mill.rock)})`,
);
posts = [];
VB['sim/tasks'].sharedRuleOf('sim/mill', 'villageWork')(st, v, v.center, {}, post);
check(
  posts.length === 1 && posts[0][3] === 'hewMillstones' && posts[0][1] === v.center,
  'the hewing posted at the green once both lie there',
);
check(
  Mill.hewn(st, v, null) && v.millstones.kind === 'granite' && v.millstones.grade === 1 && v.mill.rock.granite === 0,
  `granite, sound, of the loads at the green (${JSON.stringify(v.millstones)})`,
);
// the site chosen, the loads carried to it, then the mill founded: a water mill on the brook
for (const hh of hhs) hh.stone = { granite: 4 };
hhs[0].goods.timber = 12;
hhs[1].goods.timber = 8;
hhs[2].metal.iron = 1;
Mill.meeting(st, v.id);
check(
  v.mill.lacks === 'stone' && v.mill.site !== null && !Mill.ownMill(st, v),
  `the site chosen, nothing gathered at the round (${JSON.stringify(v.mill)})`,
);
check(
  hhs.every((x) => x.stone.granite === 4),
  'no store falls at the round',
);
for (let k = 0; k < 40; k++) {
  posts = [];
  VB['sim/tasks'].sharedRuleOf('sim/mill', 'villageWork')(st, v, v.center, {}, post);
  if (!posts.length) break;
  check(posts[0][3] === 'millstuff' && posts[0][2].dest === v.mill.site, 'each load carried to the site');
  carry(posts[0]);
}
check(
  v.mill.held.stone === 10 && v.mill.held.timber === 20 && !(v.mill.held.iron > 0),
  `the loads at the site (${JSON.stringify(v.mill.held)})`,
);
check(
  hhs[0].stone.granite + hhs[1].stone.granite + hhs[2].stone.granite === 2 &&
    hhs[0].goods.timber + hhs[1].goods.timber === 0 &&
    hhs[2].metal.iron === 1,
  `taken from the stores (${hhs.map((x) => x.stone.granite)})`,
);
Mill.meeting(st, v.id);
let fac = Mill.ownMill(st, v);
check(fac && fac.kind === 'mill' && st.w.river[fac.tile] > 0, `a water mill on the brook (${fac && fac.kind})`);
check(fac && hexSteps(st.w, fac.tile, v.center) <= MILL.reach && v.mill.lacks === null, 'within reach of the green');
check(fac && Fac.FACILITY.mill.stages[0].hours === MILL.water, 'its hours');
// no running water within reach: no site, and the meeting is not asked (the windmill comes with the big mill)
{
  const st2 = dry(),
    v2 = st2.villages[0];
  check(Mill.siteFor(st2, v2) === null, 'no brook, no site');
  Mill.meeting(st2, v2.id);
  check(
    v2.mill === undefined && !st2.record.some((e) => e.kind === 'millVote'),
    'no brook, no question at the meeting',
  );
}
// standing: grinding there, no quern
fac.stage = 1;
fac.built = st.t;
const hh = hhs[0],
  f = st.farmsteads[hh.farmstead];
check(Mill.millFor(st, hh, f) === null || Mill.millFor(st, hh, f) === fac, 'read again the next day');
st.t += 24;
st.tick += 24 * VB['sim/rules'].TICKS;
check(Mill.millFor(st, hh, f) === fac && Mill.inReach(st, hh), 'its own mill in reach');
v.millstones.condAt = st.t; // sharp as hewn (they blunt over a year, VB-2137: tested below)
const G = (MILL.batch / (MILL.perHour * MILL.grindHours)) * 0.8; // a batch in its hours, at granite's grit
check(
  Math.abs(Mill.speedOf(st, fac) - G) < 1e-9,
  `sound granite stones grind ${G} times the quern (${Mill.speedOf(st, fac)})`,
);
// the stones blunt over a year of turning in the standing mill (VB-2137): blunt ones grind at MILL.dull of the speed; below the row's
// mend the village posts their dressing at the mill, which makes them sharp again; unset, they keep their edge
{
  const s = v.millstones,
    keep = { cond: s.cond, condAt: s.condAt, built: fac.built };
  check(s.cond === 1 && s.condAt !== undefined && Mill.stonesCond(st, v) > 0.99, 'hewn sharp');
  s.condAt = fac.built = st.t - VB['sim/rules'].YEAR;
  check(
    Mill.stonesCond(st, v) === 0 && Math.abs(Mill.speedOf(st, fac) - G * MILL.dull) < 1e-9,
    `a year turning: blunt, ${Mill.speedOf(st, fac)} against the sharp ${G}`,
  );
  posts = [];
  VB['sim/tasks'].sharedRuleOf('sim/mill', 'villageWork')(st, v, v.center, {}, post);
  check(
    posts.length === 1 && posts[0][3] === 'dressStones' && posts[0][1] === fac.tile,
    `the dressing posted at the mill (${JSON.stringify(posts.map((x) => x[3]))})`,
  );
  VB['sim/kinds'].KINDS.dressStones.done(st, { village: v.id }, hh);
  check(Mill.stonesCond(st, v) === 1 && Math.abs(Mill.speedOf(st, fac) - G) < 1e-9, 'dressed: sharp again');
  posts = [];
  VB['sim/tasks'].sharedRuleOf('sim/mill', 'villageWork')(st, v, v.center, {}, post);
  check(!posts.some((x) => x[3] === 'dressStones'), 'sharp: no dressing posted');
  s.condAt = st.t - VB['sim/rules'].YEAR;
  fac.built = st.t;
  check(Mill.stonesCond(st, v) === 1, 'a year unset in a mill raised today: still sharp');
  Object.assign(s, { cond: keep.cond, condAt: keep.condAt });
  fac.built = keep.built;
}
Stores.put(st, hh, 'grain/barley', 200, 'start');
hh.goods.flour = 0;
// the brook mill turns only in the spring flood and the autumn rains (Kim, 5 Dec 2026): outside them the household grinds on its quern
// and takes no grain to the mill; then into the spring flood (season 0, MILL.turns[0].from)
{
  const R = VB['sim/rules'],
    c = R.cal(st.t),
    out = [];
  check(
    !MILL.turns.some((x) => c.season === x.season && c.sday >= x.from && c.sday <= x.to),
    "the test starts outside the mill's spells",
  );
  Quern.KINDS.grind.available(st, hh, f, { season: 1 }, (...a) => out.push(a));
  check(out.length === 1, 'outside the flood the quern turns, a mill in reach or not');
  out.length = 0;
  VB['sim/kinds'].KINDS.millgrain.available(st, hh, f, { season: 1 }, (...a) => out.push(a));
  check(!out.length, 'outside the flood no grain goes to the mill');
  const to = (Math.floor(st.t / R.YEAR) + 1) * R.YEAR + MILL.turns[0].from * R.DAY + 8,
    dt = to - st.t;
  st.t = to;
  st.tick += Math.round(dt * R.TICKS);
  v.millstones.condAt = st.t;
}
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
check(
  !VB['sim/kinds'].KINDS.grindAtMill.available(st, hh, f, {}, (...a) => qp.push(a)) && !qp.length,
  'no grinding before the grain is at the mill',
);
const mp = [];
VB['sim/kinds'].KINDS.millgrain.available(st, hh, f, { season: 1 }, (...a) => mp.push(a));
check(mp.length === 1 && mp[0][1] === f.house && mp[0][2].dest === fac.tile, 'the grain taken up at home for the mill');
const g0 = Stores.grainOf(hh),
  n0 = mp[0][2].n;
check(
  Math.abs(
    n0 -
      Math.min(
        Quern.QUERN.perHour * MILL.grindHours * Mill.speedOf(st, fac),
        Quern.QUERN.flourDays * VB['sim/hunger'].dailyNeed(st, hh),
      ),
  ) < 1e-9,
  `a batch ${n0}`,
);
// the batch by the stones (Kim, 25 Dec 2026): sandstone 33 sharp, about 26 when due for dressing, granite a fifth less; a grade counts
{
  const s = v.millstones,
    keep = { ...s },
    of = hh.members,
    G5 = VB['sim/workmanship'].SOUND,
    at = (kind, grade, cond) => {
      Object.assign(s, { kind, grade, cond, condAt: st.t });
      return Mill.batch(st, hh, fac);
    };
  hh.members = Array(60).fill(of[0]); // a household whose flour stock lacks more than a batch
  const got = [
    ['sandstone', 1],
    ['sandstone', 0.6],
    ['granite', 1],
    ['granite', 0.6],
  ].map(([k, c]) => Math.round(at(k, G5, c) * 10) / 10);
  check(JSON.stringify(got) === '[33,26.4,26.4,21.1]', `batches by the stones: ${got}`);
  check(at('sandstone', G5 - 1, 1) < 33 && at('sandstone', G5 + 1, 1) > 33, 'poor stones grind less, good ones more');
  hh.members = of;
  Object.assign(s, keep);
}
const ld = Mill.loadTaken(st, { ...mp[0][2] });
check(
  Math.abs(g0 - Stores.grainOf(hh) - ld) < 1e-9 && Math.abs(ld - n0) < 1e-9,
  'the grain leaves the store as a load in hand',
);
Mill.loadLaid(st, mp[0][2], ld);
check(
  Math.abs(v.mill.grist[hh.id] - ld) < 1e-9 && !(v.mill.toll > 0),
  'laid at the mill; its own village pays no toll',
);
mp.length = 0;
VB['sim/kinds'].KINDS.grindAtMill.available(st, hh, f, {}, (...a) => mp.push(a));
check(
  mp.length === 1 && mp[0][1] === fac.tile && mp[0][2].mill === fac.id,
  'grinding posted at the mill once its grain lies there',
);
const n = Mill.ground(st, hh, fac);
check(Math.abs(n - ld) < 1e-9 && !(hh.id in v.mill.grist), `ground what it carried (${n})`);
// one household grinds at a time (Kim, 7 Dec 2026): with another's grain lying at the mill first in turn, its own waits; a batch is
// at most MILL.batch
{
  const other = hhs[1],
    me = hh;
  v.mill.grist = { [Math.min(other.id, me.id)]: 10, [Math.max(other.id, me.id)]: 10 };
  const first = Math.min(other.id, me.id),
    second = Math.max(other.id, me.id);
  const p1 = [],
    p2 = [];
  const fOf = (x) => st.farmsteads[x.farmstead];
  const H = (id) => st.households[id];
  VB['sim/kinds'].KINDS.grindAtMill.available(st, H(first), fOf(H(first)), {}, (...a) => p1.push(a));
  VB['sim/kinds'].KINDS.grindAtMill.available(st, H(second), fOf(H(second)), {}, (...a) => p2.push(a));
  check(p1.length === 1 && !p2.length, 'one grinds at a time: the first in turn');
  Mill.ground(st, H(first), fac);
  p2.length = 0;
  VB['sim/kinds'].KINDS.grindAtMill.available(st, H(second), fOf(H(second)), {}, (...a) => p2.push(a));
  check(p2.length === 1, 'its grinding done, the next in turn');
  v.mill.grist = {};
  check(n0 <= MILL.batch * 0.8 + 1e-9, `a batch at most what granite grinds (${n0})`);
}
// one that dies out with its grain lying at the mill holds up nobody: its grain lies there for its village to fetch, and the next is in turn
{
  const st5 = Sim.load(make().w, JSON.parse(JSON.stringify(Sim.save(st)))),
    v5 = st5.villages[v.id],
    fac5 = Mill.ownMill(st5, v5),
    [gone, next] = hhs.map((x) => st5.households[x.id]).sort((x, y) => x.id - y.id),
    grinds = () => {
      const out = [];
      const g = st5.farmsteads[next.farmstead];
      VB['sim/kinds'].KINDS.grindAtMill.available(st5, next, g, {}, (...a) => out.push(a));
      return out.length;
    };
  v5.mill.grist = { [gone.id]: 10, [next.id]: 10 };
  check(grinds() === 0, 'the first in turn lives: the next waits');
  VB['sim/heirs'].extinct(st5, gone, 'a test');
  check(gone.dissolved && grinds() === 1, 'the first dies out: the next grinds');
  const lies = (st5.lying || []).filter((l) => l.kind === 'leftGrain' && l.tile === fac5.tile);
  check(
    !(gone.id in v5.mill.grist) && lies.length === 1 && Math.abs(lies[0].n - 10) < 1e-9,
    `its grain lies at the mill (${JSON.stringify(lies)})`,
  );
  const held = Stores.grainOf(v5);
  for (let d = 0; d < 8 && (st5.lying || []).some((l) => l.id === lies[0]?.id); d++) Sim.advance(st5, 24);
  check(Stores.grainOf(v5) > held, `and its village brings it home (${Stores.grainOf(v5)})`);
}
// one whose grain lies at another village's mill grinds it there, though a mill of its own village is raised meanwhile
{
  const st6 = Sim.load(make().w, JSON.parse(JSON.stringify(Sim.save(st)))),
    me = st6.households[hh.id],
    at = Mill.ownMill(st6, st6.villages[v.id]),
    own = { ...at, id: st6.facilities.length, owner: { type: 'village', id: other.id } };
  const g = st6.farmsteads[me.farmstead];
  st6.facilities.push(own); // lint-allow: owner a test lays a second mill
  g.village = other.id; // lint-allow: owner a test puts the farm in the other village
  st6.villages[v.id].mill.grist = { [me.id]: 10 };
  check(Mill.millFor(st6, me, g) === at, 'the mill where its grain lies first');
  delete st6.villages[v.id].mill.grist[me.id];
  st6.t += 24; // lint-allow: owner a test sets the clock
  check(Mill.millFor(st6, me, g) === own, "then its own village's");
}
// a household of another village leaves 1 in 16 at the mill, the owning village's
const oh = st.households[st.farmsteads[other.farmsteads[0]].household];
const oj = { village: v.id, from: oh.id, good: 'grain', dest: fac.tile, use: 'grind', n: 32 };
Stores.put(st, oh, 'grain/barley', 200, 'start');
const on = Mill.loadTaken(st, oj);
Mill.loadLaid(st, oj, on);
check(
  on === 32 && Math.abs(v.mill.toll - 2) < 1e-9 && Math.abs(v.mill.grist[oh.id] - 30) < 1e-9,
  `the toll left at the mill (${v.mill.toll})`,
);
// a sack of toll lies at the mill for the village's hands to carry to its store (Kim, 26 Dec 2026)
const tolls = () =>
  (st.lying || []).filter((l) => l.kind === 'leftGrain' && l.tile === fac.tile && l.owner.type === 'village');
check(!tolls().length, 'under a sack it stays in the mill');
Stores.put(st, oh, 'grain/barley', 200, 'start');
let laid = 0;
for (; laid < 5 && !tolls().length; laid++) {
  delete v.mill.grist[oh.id]; // ground, as the next load comes
  Mill.loadLaid(st, oj, Mill.loadTaken(st, oj));
}
check(
  laid === 4 && v.mill.toll === 0 && Math.abs(tolls()[0].n - 10) < 1e-9 && tolls()[0].owner.id === v.id,
  `ten rations lie for the village (${laid} loads, ${JSON.stringify(tolls())})`,
);
let bad = [...checkState(st), ...checkCaches(st)];
check(!bad.length, `invariants: ${bad.slice(0, 3).join('; ')}`);
// a save keeps the village's mill
const back = Sim.load(st.w, JSON.parse(JSON.stringify(Sim.save(st))));
check(
  JSON.stringify(back.villages[0].millstones) === JSON.stringify(v.millstones) && Mill.ownMill(back, back.villages[0]),
  'saved and loaded',
);
// the mill walled in stone (VB-2340; Kim, 27 Dec 2026): voted by the holders well provided with grain, its stone carried there, then laid
{
  const st7 = Sim.load(make().w, JSON.parse(JSON.stringify(Sim.save(st)))),
    v7 = st7.villages[v.id],
    fac7 = Mill.ownMill(st7, v7),
    { MILLWALLS } = VB['sim/stonewalls'],
    { FINERY } = VB['sim/finery'],
    homes = hhs.map((x) => st7.households[x.id]),
    work = () => {
      const out = [];
      VB['sim/tasks'].sharedRuleOf('sim/mill', 'villageWork')(st7, v7, v7.center, {}, (...a) => out.push(a));
      return out;
    },
    grain = (years) => {
      for (const x of homes) {
        Stores.take(st7, x, 'grain', Stores.grainOf(x), 'grind');
        const need = years * VB['sim/rules'].YEAR_DAYS * VB['sim/hunger'].dailyNeed(st7, x) * 1.5;
        if (need > 0) Stores.put(st7, x, 'grain/barley', need, 'start');
      }
    };
  delete v7.mill.grist;
  grain(0);
  Mill.meeting(st7, v7.id);
  check(v7.mill.walls === undefined, 'holders short of grain leave the mill in timber');
  grain(FINERY.years);
  Mill.meeting(st7, v7.id);
  check(v7.mill.walls === 0, `well provided, they agree to walls of stone (${v7.mill.walls})`);
  for (const x of homes) x.stone = { granite: 10 };
  let loads = 0;
  for (; loads < 50; loads++) {
    const [p] = work();
    if (!p || p[3] !== 'millstuff') break;
    check(p[2].good === 'stone' && p[2].dest === fac7.tile, 'the stone carried to the mill');
    Mill.loadLaid(st7, p[2], Mill.loadTaken(st7, p[2]));
  }
  const held = homes.reduce((n, x) => n + Stores.heldOf(x, 'stone'), 0);
  check(loads === MILLWALLS.stone && held === 30 - loads, `${loads} loads off the heaps, ${held} left`);
  check(!checkState(st7).some((m) => /mill:/.test(m)), 'the loads at the mill are sound');
  const [lay] = work(),
    K = VB['sim/kinds'].KINDS.wallMill,
    head = st7.pawns[homes[0].holder],
    part = () => VB['sim/society'].standingParts(st7, head).find((x) => /stone mill$/.test(x[0]));
  check(lay[3] === 'wallMill' && lay[1] === fac7.tile && !part(), 'then the laying, at the mill');
  K.done(st7, { village: v7.id }, homes[0]);
  check(fac7.walls === 'stone' && v7.mill.walls === undefined && !work().length, 'the mill stands in stone');
  check(Math.abs(part()[1] - MILLWALLS.gain) < 1e-6, 'and each holder of the village has standing of it');
  Mill.meeting(st7, v7.id);
  check(v7.mill.walls === undefined, 'asked no more');
}
v.mill.held.timber = 99;
check(
  checkState(st).some((m) => /mill: village 0/.test(m)),
  'an invariant misses loads beyond the mill’s',
);
v.mill.held = {};
// a run with the mill standing: the grain carried there, ground and the flour carried home
let grinds = 0;
const make0 = VB['sim/kinds'].KINDS.grindAtMill.make;
VB['sim/kinds'].KINDS.grindAtMill.make = (...a) => (grinds++, make0(...a));
delete v.mill.grist[oh.id];
for (const x of hhs) ((x.flour = 0), Stores.put(st, x, 'grain/barley', 100, 'start'));
// heads of good skill, who overlook no work far from home as they give out the day (sim/inmind)
const { wits, husbandry } = VB['sim/traits'].IDX;
for (const x of hhs) {
  const { traits } = st.pawns[st.plans.households.get(x.id).head.pawn];
  traits[wits] = traits[husbandry] = 0.7; // lint-allow: owner a test sets the head's skill
}
for (let d = 0; d < 4; d++) Sim.advance(st, 24);
check(grinds > 0, `a grinding at the mill in a run (${grinds})`);
bad = [...checkState(st), ...checkCaches(st)];
check(!bad.length, `invariants after a run with a mill: ${bad.slice(0, 3).join('; ')}`);
VB['sim/kinds'].KINDS.grindAtMill.make = make0;
// at the end of its structure the mill falls in at the village's review (VB-2137 part 4): no grinding there; the round wants it again
// where it stood, its loads gathered again, its millstones kept; founded again, the same record
{
  const F = VB['sim/facilities'],
    { agentOf } = VB['sim/questions'],
    stones = v.millstones;
  // its founding plan, left open by this test's write of its stage, closed as the plan's last stage would
  const L = st.plans.projects.village.get(v.id) || [];
  for (let i = L.length - 1; i >= 0; i--) if (L[i].what === 'facility' && L[i].facility === fac.id) L.splice(i, 1);
  Object.assign(fac, { condition: 0, condAt: st.t, structure: 0.001 });
  st.t += 24;
  F.villageUpkeep(st, v, agentOf(st, v.id));
  check(fac.built === null && F.stateOf(st, fac) === 'fallen', 'the mill fallen in');
  check(
    st.record.some((e) => e.kind === 'facilityFell' && e.village === v.id),
    'the fall told',
  );
  check(Mill.millFor(st, hh, f) === null, 'nobody grinds at a fallen mill');
  Mill.meeting(st, v.id);
  check(
    v.mill.site === fac.tile && v.mill.kind === fac.kind && v.mill.lacks === 'stone',
    `wanted again where it stood (${JSON.stringify(v.mill)})`,
  );
  v.mill.held = { stone: MILL.stone, timber: MILL.timber, 'metal/iron': MILL.iron };
  Mill.meeting(st, v.id);
  check(
    Mill.ownMill(st, v) === fac && F.stateOf(st, fac) === 'building' && v.millstones === stones,
    'founded again, its stones kept',
  );
}
// the vote weighs MILL.years of saved grinding against a holder's share of the building (Kim, 5 Dec 2026, design section 8, Two kinds
// of mill): with no years to weigh, none votes yes; and a holder whose meadow the water mill's pond would flood votes no
{
  const st3 = make(),
    v3 = st3.villages[0],
    hhs3 = v3.farmsteads.map((id) => st3.households[st3.farmsteads[id].household]);
  const yrs = MILL.years;
  MILL.years = 0;
  Mill.meeting(st3, v3.id);
  MILL.years = yrs;
  check(
    v3.mill === undefined && st3.record.some((e) => e.kind === 'millVote' && e.village === v3.id && e.n === 0),
    'no years of saving weighed, no mill',
  );
  const site = Mill.siteFor(st3, v3);
  st3.farmsteads[v3.farmsteads[0]].meadows.push({
    id: 9999,
    tile: site.tile,
    stage: 'grass',
    mown: null,
    held: 0,
    inherent: 1,
  });
  const { anyNeighbour } = VB['world/grid'];
  const dry = v3.farmsteads.filter(
    (id) =>
      !st3.farmsteads[id].meadows.some(
        (m) => m.tile === site.tile || anyNeighbour(st3.w, site.tile, (j) => j === m.tile),
      ),
  ).length;
  Mill.meeting(st3, v3.id);
  check(
    site.kind === 'mill' &&
      dry < hhs3.length &&
      st3.record.some((e) => e.kind === 'millVote' && e.village === v3.id && e.n === dry),
    `a holder whose meadow the pond floods votes no (${dry} dry)`,
  );
}
// a run with it: the jobs run
st = make();
for (let d = 0; d < 3; d++) Sim.advance(st, 24);
bad = [...checkState(st), ...checkCaches(st)];
check(!bad.length, `invariants after a run: ${bad.slice(0, 3).join('; ')}`);
if (failed) process.exit(1);
console.log('mill ok');
