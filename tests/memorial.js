// @suite fast
// The memorial stone (VB-745, sim/memorial): an heir who took over a farm at its holder's death, within 3 years, with a free load of stone on
// the heap, raises a stone for the dead (24 hours of sandstone, 40 granite, 30 marble ...), one on the farm's tile, at most 3; the heir's
// standing gains the kind's term (granite 0.02 ... marble 0.08) times the grade's worth, fading straight over 30 years, read from when it
// was raised, under one cap with the well-kept house; a log line and a line in the dead's history. A widow or widower may raise one too,
// it may be planned, and it serves the later heads of the farm of the same blood (Kim, 26 Dec 2026).
const VB = require('../src/load.js'),
  Mem = VB['sim/memorial'],
  Stores = VB['sim/stores'],
  Goods = VB['sim/goods'];
const { YEAR } = VB['sim/rules'],
  { KINDS, ASK } = VB['sim/kinds'];
const { state } = require('./lib/probe.js'),
  { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('MEMORIAL FAIL:', m);
  }
};
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;
const { MEMORIAL } = Mem;
const KS = ['granite', 'sandstone', 'limestone', 'soapstone', 'marble'];
check(
  MEMORIAL.within === 3 && MEMORIAL.most === 3 && MEMORIAL.fade === 30,
  'within 3 years, at most 3, fading over 30',
);
check(
  KS.every((k, i) => MEMORIAL.term[k] === [0.02, 0.03, 0.04, 0.05, 0.08][i]),
  'the terms by kind',
);
check(
  KS.every((k, i) => MEMORIAL.hours[k] === [40, 24, 20, 12, 30][i]),
  'the hours by kind',
);
check(
  KINDS.raiseStone && KINDS.raiseStone.craft === 'stonework' && ASK.farmAfterPlans.some((e) => e[0] === 'raiseStone'),
  'the job, asked at the farm',
);
check(
  Goods.kindRow('memorial', 'marble').grades[1].worth > Goods.kindRow('memorial', 'granite').grades[1].worth,
  'marble the finest',
);

const st = state(),
  hh = st.households.find((h) => !h.dissolved && h.holder !== null),
  f = st.farmsteads[hh.farmstead];
const heir = st.pawns[hh.holder];
const dead = st.pawns.find((p) => p.id !== heir.id);
const posts = () => {
  const o = [];
  KINDS.raiseStone.available(st, hh, f, {}, (k, s, x) => o.push({ k, s, ...x }));
  return o;
};
hh.stone = { marble: 1, granite: 2 }; // lint-allow: owner a test's heap
check(posts().length === 0, 'no claim: no stone');
dead.died = 0;
dead.alive = false; // lint-allow: owner a test's pawn
dead.household = hh.id; // lint-allow: owner a test's pawn
dead.standing = 0; // lint-allow: owner a test's pawn
Mem.inherit(st, heir.id, f, dead.id);
check(!heir.inherited, 'a head of low standing: no claim (Kim, 12 Dec 2026: stones for notable deaths)');
dead.standing = 99; // lint-allow: owner a test's pawn
Mem.inherit(st, heir.id, f, dead.id);
check(posts().length === 1 && posts()[0].hours === 30, 'an heir with marble on the heap: 30 hours');
hh.stone = { granite: 2 };
check(posts()[0].hours === 40, 'granite alone: 40 hours');
hh.stone = {};
check(posts().length === 0, 'no load: none');
hh.stone = { marble: 1, sandstone: 1 };
heir.inherited.t = st.t - 3.5 * YEAR;
check(posts().length === 0 && !Mem.claimOf(st, heir), 'past 3 years: the claim is gone');
heir.inherited.t = st.t;
{
  // a boulder in reach is carved for want of a finer stone; a finer one on the heap is carved in its stead (Kim, 26 Dec 2026)
  const at = VB['sim/walking'].reachTiles(st.w, f.house, 1).find((t) => t !== f.house),
    was = st.w.landmark;
  st.w.landmark = new Uint8Array(st.w.N); // lint-allow: owner a test's boulder
  st.w.landmark[at] = VB['world/landmarks'].LANDMARK.BOULDER; // lint-allow: owner a test's boulder
  const heap = hh.stone;
  for (const [kind, site] of [
    ['sandstone', at],
    ['soapstone', f.house],
    ['marble', f.house],
  ]) {
    hh.stone = { [kind]: 1 }; // lint-allow: owner a test's heap
    check(posts().length === 1 && posts()[0].s === site, `${kind} on the heap: carved at ${posts()[0].s}, not ${site}`);
  }
  hh.stone = heap; // lint-allow: owner a test's heap
  st.w.landmark = was; // lint-allow: owner a test's boulder
}
const t0 = Stores.heldOf(hh, 'stone/marble');
check(Mem.raise(st, hh, null), 'raised');
check(
  Mem.memorialsOf(f).length === 1 &&
    Mem.memorialsOf(f)[0].kind === 'marble' &&
    Mem.memorialsOf(f)[0].grade === 1 &&
    Stores.heldOf(hh, 'stone/marble') === t0 - 1,
  'marble, sound, the load off the heap',
);
check(!heir.inherited && posts().length === 0, 'one stone an inheritance');
check(near(Mem.termOf(st, heir), 0.08), 'a sound marble stone: 0.08');
st.t += 15 * YEAR;
check(near(Mem.termOf(st, heir), 0.04), 'half faded in 15 years');
st.t += 15 * YEAR;
check(Mem.termOf(st, heir) === 0, 'none in 30');
st.t -= 30 * YEAR;
check(
  near(Mem.capped(0.08, 0.23), 0.07) && Mem.capped(0.08, 0.1) === 0.08 && near(Mem.capped(0.08, 0.4), 0.05),
  'under one cap with the house, a great house counted as the finest farmhouse',
);
const parts = VB['sim/society'].standingParts(st, heir);
check(
  parts.some(([l, v]) => l === 'Stones raised for the dead' && v > 0),
  'the standing line',
);
check(
  st.record.some((e) => e.kind === 'memorial' && e.pawn === heir.id) &&
    dead.events.some((i) => st.record[i].kind === 'memorial'),
  "a log line and a line in the dead's history",
);
f.memorials.push({ ...f.memorials[0] }, { ...f.memorials[0] });
hh.stone = { marble: 1 };
Mem.inherit(st, heir.id, f, dead.id);
check(posts().length === 0 && !Mem.raise(st, hh), 'a farm keeps at most 3');
{
  // a stone faded to nothing makes room for the next generation's
  const made = f.memorials[0].made;
  f.memorials[0].made = st.t - 31 * YEAR;
  check(posts().length === 1, 'a faded stone takes no place');
  f.memorials[0].made = made;
}
const mine = () => checkState(st).filter((m) => /memorial|inherited/.test(m)); // the dead was made by hand: its other ties are not the check's
check(!mine().length, 'invariants: ' + mine().join('; '));
f.memorials.pop();
f.memorials.pop();
f.memorials[0].dead = 99999;
check(mine().length > 0, 'a stone for no pawn is refused');
// A notable old member's death (not the head's): its household's head's claim; and the heap with no load wants one fetched
const hh2 = st.households.find((h) => !h.dissolved && h.holder !== null && h.id !== hh.id && h.farmstead !== null),
  f2 = st.farmsteads[hh2.farmstead],
  head2 = st.pawns[hh2.holder],
  old = st.pawns.find((p) => p.alive && p.household === hh2.id && p.id !== hh2.holder) || dead;
old.household = hh2.id; // lint-allow: owner a test's pawn
old.born = st.t - 70 * YEAR; // lint-allow: owner a test's pawn
old.standing = 0; // lint-allow: owner a test's pawn
delete head2.inherited;
VB['sim/events'].emit(st, 'died', { pawn: old.id });
check(!head2.inherited, 'an old member of low standing: no claim');
old.standing = 99; // lint-allow: owner a test's pawn
VB['sim/events'].emit(st, 'died', { pawn: old.id });
check(
  head2.inherited && head2.inherited.dead === old.id && head2.inherited.farm === f2.id,
  "a notable old member: the head's claim",
);
hh2.stone = {}; // lint-allow: owner a test's heap
check(Mem.wantsLoad(st, hh2), 'no load on the heap: one wanted (sim/building fetches it)');
hh2.stone = { granite: 1 }; // lint-allow: owner a test's heap
check(!Mem.wantsLoad(st, hh2), 'a load held: none wanted');
{
  // Kim, 26 Dec 2026: a widow or widower who takes over may raise a stone, planned from the dead's card; it serves the bloodline
  const Sim = VB.sim,
    Soc = VB['sim/society'],
    st = state(),
    married = (h) => !h.dissolved && h.holder !== null && Sim.spouseOf(st, h.holder) !== null,
    hh = st.households.find(
      (h) =>
        married(h) &&
        st.pawns[Sim.spouseOf(st, h.holder)].household === h.id &&
        h.members.some((k) => st.pawns[k].father === h.holder || st.pawns[k].mother === h.holder),
    ),
    f = st.farmsteads[hh.farmstead],
    dead = st.pawns[hh.holder],
    widow = Sim.spouseOf(st, dead.id),
    child = hh.members.map((k) => st.pawns[k]).find((p) => p.father === dead.id || p.mother === dead.id);
  for (const s of st.cenv.settlements)
    s.practice[VB['sim/customs'].IDX.widow] = VB['sim/customs'].optIndex('widow', 'life');
  dead.standing = 99; // lint-allow: owner a test's pawn
  Sim.killPawn(st, dead.id, 'illness');
  check(hh.holder === widow && st.pawns[widow].inherited?.dead === dead.id, 'the widow or widower has the claim');
  Sim.inhabit(st, widow);
  Sim.setAuto(st, widow, false);
  hh.stone = {}; // lint-allow: owner a test's heap
  let V = Sim.stoneView(st, widow);
  check(V && V.dead === dead.id && V.stone === null, 'offered with no stone home');
  check(Sim.plan(st, widow, 'add', { raiseStone: f.house }) === true, 'and planned');
  check(
    Sim.plan(st, widow, 'add', { raiseStone: f.house + 1 }) !== true &&
      Sim.plan(st, widow, 'add', { raiseStone: f.house }) !== true,
    'at the house only, and once',
  );
  hh.stone = { limestone: 1 }; // lint-allow: owner a test's heap
  V = Sim.stoneView(st, widow);
  const [lo, hi] = V.stone.terms;
  check(
    V.stone.kind === 'limestone' && V.stone.hours === 20 && lo > 0 && hi >= lo,
    'told: limestone, 20 hours, its terms',
  );
  const task = () => Sim.planView(st, widow).tasks.some((t) => t.kind === 'raiseStone'),
    before = Soc.statusOf(st, widow).from.find((x) => x.k === 'stones').v;
  check(task(), 'the task stands');
  Mem.raise(st, hh, widow);
  const m = Mem.memorialsOf(f)[0],
    row = Soc.statusOf(st, widow).from.find((x) => x.k === 'stones');
  check(before === 0 && row.v > 0 && row.v <= row.most, 'its own row in the status');
  check(near(-Soc.stoneAdds(st, widow, -Mem.stoneTerm(st, m)), row.v), 'what it gave, as told after');
  Sim.advance(st, 1);
  check(!task() && Sim.stoneView(st, widow) === null, 'raised: the task and the offer are gone');
  check(Mem.termOf(st, child) === 0, 'a child who holds no farm has none of it');
  const was = hh.holder;
  hh.holder = child.id; // lint-allow: owner a test's household
  check(near(Mem.termOf(st, child), Mem.stoneTerm(st, m)), 'the child, once head, has it whole');
  const stranger = st.pawns.find((p) => p.alive && p.household !== hh.id && p.household !== null);
  stranger.household = hh.id; // lint-allow: owner a test's pawn
  hh.holder = stranger.id; // lint-allow: owner a test's household
  check(Mem.termOf(st, stranger) === 0, 'a stranger who takes the farm has none');
  hh.holder = was; // lint-allow: owner a test's household
}
if (failed) {
  console.error(`memorial: ${failed} failed`);
  process.exit(1);
}
console.log('memorial ok');
