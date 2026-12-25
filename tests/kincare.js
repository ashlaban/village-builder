// @suite fast
// Kin care asked and answered (VB-695; plan VB-682, section 4.3): the basis `care` of sim/offers, on a constructed state of one village of
// four farms. Each answer's reasons; a hungry kin head refuses and the next is asked; a sibling at enmity still takes a sibling in, an
// uncle at enmity does not; a relative not free, or at enmity with the household, will not come; a dissolved household's adult asks for
// itself and takes its children.
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const S = VB['sim/service'],
  H = VB['sim/heirs'],
  R = VB['sim/records'],
  Rel = VB['sim/relations'];
const { issue } = VB['sim/commands'],
  { trustOf } = VB['sim/ownership'],
  { SOCIAL } = VB['sim/ties'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('KINCARE FAIL:', m);
  }
};
const map = Array.from({ length: 10 }, () => '.'.repeat(14));
const grownOf = (st, h) => h.members.filter((id) => st.pawns[id].alive && st.pawns[id].age >= 18);
const mem = (st, a, b, kind) => {
  const r = st.pawns[a].rel.get(b);
  return !!(r && r.mem[kind]);
};
// a's opinion of b driven to enmity, by memories written as the tests' own
const hate = (st, a, b) => {
  const r = st.pawns[a].rel.get(b) || st.pawns[a].rel.set(b, { mem: {} }).get(b);
  for (const k of ['refusedKin', 'hardBargain', 'refusedUs', 'refusedThem']) r.mem[k] = { v: -1, t: st.t };
};
// The state: households h0..h3, each holder a grown pawn; h0 left with its holder only (the others moved to h3), so it is short of
// people; the heads of h1 and h2 each keep two grown members or more.
function setup() {
  const st = tinyState(tinyWorld(map), [{ at: [6, 5], farms: 4 }], { seed: 3 });
  const [h0, h1, h2, h3] = st.households;
  for (const id of h0.members.filter((m) => m !== h0.holder)) H.moveTo(st, id, h3.id);
  for (const h of [h1, h2])
    while (grownOf(st, h).length < 2)
      H.moveTo(
        st,
        grownOf(st, h3).find((id) => id !== h3.holder),
        h.id,
      );
  st.demand = [];
  return { st, h0, h1, h2, h3, a: h0.holder, b: h1.holder, c: h2.holder };
}
const kinParents = (st, id, father) => {
  st.pawns[id].father = father;
  st.pawns[id].mother = null;
  st.idx = null;
};
const ask = (st, from, to, kind, household) =>
  issue(st, {
    actor: from,
    verb: 'offer',
    target: to,
    args: { basis: 'care', gives: { household, kind } },
    source: 'help',
  });

// 1. A hungry kin head refuses and the next is asked: a's father heads h1, which is hungry; a's brother heads h2. The father's no is
// remembered (refusedKin), the brother takes a in and holds the farm in trust (tookUsIn).
{
  const { st, h0, h1, h2, h3, a, b, c } = setup();
  kinParents(st, a, b);
  kinParents(st, c, b);
  for (const h of [h1, h3]) for (const id of h.members) st.pawns[id].hunger = 0.6; // h3 holds a's own children, kin as near
  check(
    grownOf(st, h0).length === 1 && grownOf(st, h1).length >= 2 && grownOf(st, h2).length >= 2,
    'setup: h0 short of people, its kin not',
  );
  VB.resetCounts();
  S.takeIn(st, [h0.id]);
  const t = trustOf(st, h0.id);
  check(
    VB.count.careRefused === 2,
    `the hungry father and the hungry children refused (${VB.count.careRefused} refusals)`,
  );
  check(t && t.trustee === h2.id, `the brother's household holds the farm in trust (${t && t.trustee})`);
  check(st.pawns[a].household === h2.id, 'the holder lives with his brother');
  check(mem(st, a, b, 'refusedKin') && mem(st, a, c, 'tookUsIn'), 'the no and the yes are remembered');
  const bad = checkState(st);
  check(!bad.length, `invariants: ${bad.slice(0, 3).join('; ')}`);
}
// 2. A sibling at enmity still takes a sibling in (degree 2); an uncle at enmity does not (degree 3); an uncle not at enmity does.
{
  const { st, h0, h2, a, b, c } = setup();
  kinParents(st, a, b);
  kinParents(st, c, b); // a and c are siblings, b's children
  hate(st, c, a);
  check(
    Rel.opinionOf(st, c, a) <= SOCIAL.enemy,
    `setup: c is at enmity with a (${Rel.opinionOf(st, c, a).toFixed(2)})`,
  );
  VB.resetCounts();
  check(ask(st, a, c, 'trust', h0.id) === true, 'the ask is made');
  check(
    VB.count.careRefused === 0 && trustOf(st, h0.id) && trustOf(st, h0.id).trustee === h2.id,
    'the sibling at enmity took the sibling in',
  );
}
{
  const { st, h1, h2, a, b, c } = setup();
  const d = h1.members.find((id) => id !== b); // a's father, the uncle's brother
  kinParents(st, a, d);
  kinParents(st, d, b);
  kinParents(st, c, b);
  check(R.kinDegree(st, a, c) === 3, `setup: c is a's uncle (degree ${R.kinDegree(st, a, c)})`);
  hate(st, c, a);
  VB.resetCounts();
  ask(st, a, c, 'home', h2.id);
  check(VB.count.careRefused === 1 && st.pawns[a].household !== h2.id, 'the uncle at enmity refused a home');
  check(mem(st, a, c, 'refusedKin'), 'the grown asker refused remembers it');
  st.pawns[c].rel.delete(a);
  ask(st, a, c, 'home', h2.id);
  check(st.pawns[a].household === h2.id && mem(st, a, c, 'tookUsIn'), 'the uncle not at enmity took him in');
  const came = st.record.findLast((e) => e.kind === 'joined' && e.pawn === a);
  check(came && came.reason === 'takenIn', `its coming, told by no other event, says so: ${came && came.reason}`);
}
// 3. A relative asked to come: not free (it holds a farm) it says no; free but at enmity with the household's grown member, no; else yes.
{
  const { st, h0, h3, a, b } = setup();
  // the oldest child of h3 made 20: unmarried, landless, of serving age, its home keeping two grown members
  const q = h3.members.filter((id) => st.pawns[id].age < 18).sort((x, y) => st.pawns[x].born - st.pawns[y].born)[0];
  if (q !== undefined) st.pawns[q].age = 20;
  if (q === undefined || S.unfit(st, st.pawns[q]) !== null)
    console.log("kincare: no free relative on this seed; the relative's answers are not checked");
  else {
    kinParents(st, a, b);
    kinParents(st, q, b);
    VB.resetCounts();
    ask(st, a, b, 'join', h0.id);
    check(
      VB.count.careRefused === 1 && st.pawns[b].household !== h0.id,
      'a holder asked to come is not free, and says no',
    );
    hate(st, q, a);
    ask(st, a, q, 'join', h0.id);
    check(
      VB.count.careRefused === 2 && st.pawns[q].household !== h0.id,
      'one at enmity with the household will not come',
    );
    st.pawns[q].rel.delete(a);
    ask(st, a, q, 'join', h0.id);
    check(st.pawns[q].household === h0.id && mem(st, a, q, 'tookUsIn'), 'a free relative comes');
  }
}
// 4. A dissolved household's adult asks for itself: h3 empties; its grown member asks its brother's head for a home and takes its children.
{
  const { st, h1, h3, b } = setup();
  const e = grownOf(st, h3).find((id) => id !== h3.holder) ?? h3.holder;
  kinParents(st, e, st.pawns[b].father === null ? null : st.pawns[b].father);
  kinParents(st, e, b); // e is b's child
  const kids = h3.members.filter(
    (id) => st.pawns[id].age < 18 && (st.pawns[id].father === e || st.pawns[id].mother === e),
  );
  VB.resetCounts();
  const before = VB.count.offerWeighed;
  H.extinct(st, h3, 'a test');
  check(st.pawns[e].household === h1.id, `the grown member went to its kin (household ${st.pawns[e].household})`);
  check(VB.count.offerWeighed > before, 'it asked, and the head answered');
  for (const k of kids) check(st.pawns[k].household === h1.id, 'its child followed it');
  const bad = checkState(st);
  check(!bad.length, `invariants: ${bad.slice(0, 3).join('; ')}`);
}
if (failed) {
  console.error(`kincare: ${failed} failed`);
  process.exit(1);
}
console.log('kincare ok');
