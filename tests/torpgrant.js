// @suite fast
// Grant the torp (Kim, 7 Dec 2026; sim/torpgrant): a household's torp for its child, once roofed, waits for its head's Decision `grant`;
// the grant books the house (two fields' worth) as an advance on the child's share, and the child moves in by its Decision "Move to
// the torp" (sim/moving), the animals taken along added to the advance. A head not played weighs the grant at its season review
// (VB-1793, sim/decisions: its opinion of the child and its generosity, Terms.giftWeight) and holds it back below DECIDE.take. On a small
// constructed state, the torp test's village.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js'),
  aged = require('./lib/aged.js');
const { issue } = VB['sim/commands'],
  Projects = VB['sim/projects'],
  { GRANT } = VB['sim/torpgrant'],
  { finishCottageStage } = VB['sim/cottageplan'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('TORPGRANT FAIL:', m);
  }
};
// a village with an alderman, and household 0's torp for its grown child begun, cleared and its cottage built up to the roof's last hour
function world(playHead, rung) {
  const st = tinyState(
    tinyWorld(Array(16).fill('.'.repeat(40)), { seed: 7 }),
    [{ at: [8, 8], farms: 3, sizes: [6, 5, 5] }],
    {
      seed: 7,
    },
  );
  const v = st.villages[0],
    hh = st.households[0];
  v.alderman = st.households[1].holder;
  VB['sim/graph'].single(st, 'alderman', v.id, v.alderman);
  const heir = hh.members.find(
    (id) => st.pawns[id].age >= 18 && VB['sim/records'].childrenOf(st, hh.holder).includes(id),
  );
  // betrothed: a torp is granted to a couple (Kim, 14 Dec 2026)
  const mate = st.pawns.find((q) => q.alive && q.age >= 18 && q.sex !== st.pawns[heir].sex && q.household !== hh.id);
  const [man, woman] = st.pawns[heir].sex === 'm' ? [heir, mate.id] : [mate.id, heir];
  st.betrothals = [{ man, woman, home: hh.id, terms: {}, courted: false, since: st.t }];
  if (playHead) VB['sim/player'].inhabit(st, hh.holder);
  const r = issue(st, {
    actor: hh.holder,
    verb: 'project',
    target: hh.id,
    args: { what: 'heirFarm', heir, ...(rung ? { rung } : {}) },
    source: 'pawn',
  });
  check(r === true, `the torp begun (${r})`);
  const p = Projects.ownOf(st, hh.id);
  p.to = heir; // cleared for its heir (sim/allotment plotCleared)
  p.open = p.steps.length - 1;
  const k = p.steps[p.open];
  k.done = k.hours - 0.1;
  for (const s of p.steps) if (s.wood !== undefined) s.wood = 99;
  return { st, v, hh, heir, p };
}

{
  // the played head: the roof makes the Decision ready, nothing moves until it is taken
  const { st, v, hh, heir, p } = world(true);
  const farms = st.farmsteads.length;
  const before = Sim.decisions(st, hh.holder).filter((d) => d.key === 'grant');
  check(
    before.length >= 1 && before.every((d) => d.band === 'close'),
    `under the roof: Close (${JSON.stringify(before.map((d) => d.band))})`,
  );
  // the plot's state (sim/torpgrant plotState), through its life
  const { plotState } = VB['sim/torpgrant'],
    at = p.open;
  p.open = 0;
  check(plotState(p) === 'clearing', `its land cleared: clearing (${plotState(p)})`);
  p.open = at;
  check(plotState(p) === 'building', `under its roof: building (${plotState(p)})`);
  p.paused = st.t;
  check(plotState(p) === 'paused', `its surplus gone: paused (${plotState(p)})`);
  delete p.paused;
  finishCottageStage(st, p);
  check(st.farmsteads.length === farms, 'the roof on: no farm raised before the grant');
  check(Projects.projectsOf(st, 'household', hh.id).includes(p), 'the torp waits, still the household’s');
  check(plotState(p) === 'empty', `roofed and not granted: empty (${plotState(p)})`);
  const ds = Sim.decisions(st, hh.holder).filter((d) => d.key === 'grant');
  check(
    ds.length >= 1 && ds[0].band === 'ready' && ds[0].args.to === heir && ds.slice(1).every((d) => d.args.to !== heir),
    `ready, for the heir (${JSON.stringify(ds)})`,
  );
  check(
    JSON.stringify(ds[0].preview) ===
      JSON.stringify([
        { k: 'granted', pawn: heir, place: 'torp' },
        { k: 'counted', pawn: heir, n: GRANT.house, plus: 'herd' },
      ]),
    `the preview as data: granted, and the house counted (${JSON.stringify(ds[0].preview)})`,
  );
  const r = issue(st, { actor: hh.holder, verb: 'choose', args: { key: 'grant', args: ds[0].args }, source: 'player' });
  check(r === true, `granted (${r})`);
  check(plotState(p) === 'awaited', `granted: awaited (${plotState(p)})`);
  const a0 = st.pawns[heir].advance;
  check(
    a0 && a0.household === hh.id && a0.n === GRANT.house,
    `the house on the advance at the grant (${JSON.stringify(a0)})`,
  );
  // the heir moves by the Decision "Move to the torp" (sim/moving), once it has a winter's food: its home has none to spare yet
  check(st.pawns[heir].household === hh.id, 'granted, the heir has not moved: no food to bring');
  const mv = Sim.decisions(st, heir).find((d) => d.key === 'move');
  check(
    mv && mv.title === 'Move to the torp' && mv.band !== 'ready',
    `the move waits (${mv && JSON.stringify(mv.prereqs)})`,
  );
  hh.grain = { barley: 2000 };
  VB['sim/moving'].movingDay(st);
  const nh = st.pawns[heir].household === null ? null : st.households[st.pawns[heir].household];
  check(nh && nh.id !== hh.id && nh.holder === heir, 'the heir holds the new torp');
  const plot = v.plots[v.plots.length - 1];
  check(plot && plot.by === hh.id && !plot.split && plot.holder === heir, 'the torp kept in village.plots with its by');
  const a = st.pawns[heir].advance;
  check(a && a.household === hh.id && a.n >= GRANT.house, `the advance on the share (${JSON.stringify(a)})`);
  check(
    st.record.some((e) => e.kind === 'decided' && e.pawn === hh.holder),
    "the Decision on the head's record",
  );
  check(
    Sim.decisions(st, hh.holder).every((d) => d.key !== 'grant'),
    'nothing left to grant',
  );
  const bad = checkState(st);
  check(!bad.length, `invariants hold: ${bad.slice(0, 3).join('; ')}`);
}
{
  // a torp that starts as a farmhouse (Kim, 28 Dec 2026): its frame takes the farmhouse's timber, and its farm is raised as one
  const { st, hh, heir, p } = world(true, 'timber'),
    { BUILD } = VB['sim/rules'],
    walls = p.steps.find((s) => s.kind === 'walls'),
    P = VB['sim/cottageplan'],
    i = P.COTTAGE.indexOf('walls');
  walls.wood = BUILD.timber;
  check(P.waitsForTimber(walls, i), 'a cottage’s timber is too little for it');
  walls.wood = BUILD.timberHouse.timber + 1;
  check(!P.waitsForTimber(walls, i), 'its own is enough');
  P.stageBuilt(st, walls);
  check(walls.wood === 1, `the walls take it (${walls.wood} left)`);
  finishCottageStage(st, p);
  const g = Sim.decisions(st, hh.holder).find((d) => d.key === 'grant');
  issue(st, { actor: hh.holder, verb: 'choose', args: { key: 'grant', args: g.args }, source: 'player' });
  hh.grain = { barley: 2000 };
  VB['sim/moving'].movingDay(st);
  const f = st.farmsteads[st.households[st.pawns[heir].household].farmstead];
  check(f.household !== hh.id && f.rung === 'timber', `the farm moved into is a farmhouse (${f.rung})`);
  const bad = checkState(st);
  check(!bad.length, `invariants hold: ${bad.slice(0, 3).join('; ')}`);
}
{
  // the heir played, on automatic too: its move is ready and waits for the player (Kim, 25 Dec 2026)
  const { st, hh, heir, p } = world(true);
  finishCottageStage(st, p);
  const g = Sim.decisions(st, hh.holder).find((d) => d.key === 'grant');
  issue(st, { actor: hh.holder, verb: 'choose', args: { key: 'grant', args: g.args }, source: 'player' });
  VB['sim/player'].inhabit(st, heir);
  check(Sim.controlOf(st, heir).auto === true, 'the heir is played, on automatic');
  hh.grain = { barley: 2000 };
  VB['sim/moving'].movingDay(st);
  check(st.pawns[heir].household === hh.id, 'a winter’s food in store: the played heir has not moved by itself');
  const mv = Sim.decisions(st, heir).find((d) => d.key === 'move');
  check(mv && mv.band === 'ready', `its move is ready (${mv && mv.band})`);
  const r = issue(st, { actor: heir, verb: 'choose', args: { key: 'move', args: mv.args }, source: 'player' });
  check(r === true && st.pawns[heir].household !== hh.id, `it moves by the Decision (${r})`);
  const told = st.record.filter((e) => e.kind === 'decided' && e.pawn === heir).map((e) => e.text);
  check(/to the torp/.test(told.at(-1)), `and its record names the torp, as the Decision did (${told})`);
}
{
  // a head not played: nothing at the roof; at its season review it weighs the grant: held back below DECIDE.take, granted past it,
  // and the heir, with a winter's food to bring, moves in at once
  const { st, hh, heir, p } = world(false),
    Ch = VB['sim/decisions'],
    take = Ch.DECIDE.take;
  hh.grain = { barley: 2000 };
  finishCottageStage(st, p);
  check(!st.pawns[heir].advance, 'not granted at the roof');
  Ch.DECIDE.take = 2;
  Ch.reviewDecisions(st, hh.holder);
  check(!st.pawns[heir].advance, 'held back below the threshold');
  Ch.DECIDE.take = 0;
  Ch.reviewDecisions(st, hh.holder);
  Ch.DECIDE.take = take;
  check(
    st.pawns[st.pawns[heir].household] !== undefined && st.households[st.pawns[heir].household].holder === heir,
    'moved in at once',
  );
  check(st.pawns[heir].advance && st.pawns[heir].advance.household === hh.id, 'with its advance');
  check(VB.count.torpsGranted >= 2, 'counted');
}
{
  // a head not played may give the torp to another grown child when it weighs that child higher (Kim, 11 Dec 2026)
  const { st, hh, heir, p } = world(false),
    Ch = VB['sim/decisions'],
    take = Ch.DECIDE.take,
    meant = GRANT.meant;
  hh.grain = { barley: 2000 };
  // another grown child of the head, betrothed too
  const kid = VB['sim/records']
      .childrenOf(st, hh.holder)
      .find((id) => id !== heir && st.pawns[id].alive && st.pawns[id].age >= 18 && st.pawns[id].household === hh.id),
    mate2 = st.pawns.find(
      (q) =>
        q.alive &&
        q.age >= 18 &&
        q.sex !== st.pawns[kid].sex &&
        q.household !== hh.id &&
        !st.betrothals.some((b) => b.man === q.id || b.woman === q.id),
    );
  st.betrothals.push(
    st.pawns[kid].sex === 'm'
      ? { man: kid, woman: mate2.id, home: hh.id, terms: {}, courted: false, since: st.t }
      : { man: mate2.id, woman: kid, home: hh.id, terms: {}, courted: false, since: st.t },
  );
  finishCottageStage(st, p);
  GRANT.meant = -1;
  Ch.DECIDE.take = 0;
  Ch.reviewDecisions(st, hh.holder);
  Ch.DECIDE.take = take;
  GRANT.meant = meant;
  const other = hh.members
    .concat(Object.keys(st.pawns).map(Number))
    .find((id) => id !== heir && st.pawns[id].advance && st.pawns[id].advance.household === hh.id);
  check(!st.pawns[heir].advance && other !== undefined, `granted to another child (${other})`);
}
{
  // a household with no cow still gives its ewes at the move (Kim, 8 Dec 2026: the cow it keeps binds only a cow given)
  const { st, hh } = world(false),
    H = VB['sim/herds'],
    other = st.households[1];
  for (const hd of H.herdsOf(st, hh)) if ('head' in hd) hd.head = hd.head.filter((h) => h.kind !== 'cow');
  const sheep = H.herdOf(st, hh, 'sheep') || H.makeHerd(st, hh, 'sheep');
  sheep.ewes = 4;
  hh.goods.hay = 1e6;
  const n = VB['sim/droving'].startHerd(st, hh, other);
  check(n === 2, `no cow, two ewes given (${n})`);
}
{
  // a torp begun for a youth (Kim, 13 Dec 2026: from 14) waits roofed until the child is grown: not granted to a 15-year-old
  const { st, hh, heir, p } = world(true);
  finishCottageStage(st, p);
  aged(st, st.pawns[heir], 15);
  check(!VB['sim/torpgrant'].granteesOf(st, hh, p).includes(heir), 'a youth is not granted the torp');
  aged(st, st.pawns[heir], 18);
  check(VB['sim/torpgrant'].granteesOf(st, hh, p)[0] === heir, 'grown and betrothed, it is the first offered');
  const was = st.betrothals;
  st.betrothals = [];
  check(!VB['sim/torpgrant'].granteesOf(st, hh, p).includes(heir), 'grown but neither married nor betrothed: not yet');
  st.betrothals = was;
}
{
  // a head not played keeps a roofed torp while its child may yet take it, grown and wed: not handed on meanwhile (Kim, 14 Dec 2026)
  const { st, hh, heir, p } = world(false);
  st.betrothals = [];
  finishCottageStage(st, p);
  const homes = st.households.length;
  VB['sim/decisions'].reviewDecisions(st, hh.holder);
  check(Projects.projectsOf(st, 'household', hh.id).includes(p), 'the torp waits for its child to wed');
  check(st.households.length === homes && st.pawns[heir].household === hh.id, 'no household founded for it meanwhile');
}
// the head's children gone, and a landless pair of the other farms betrothed: [the man, the woman]
const crofterWorld = {
  childless(st, hh) {
    for (const id of VB['sim/records'].childrenOf(st, hh.holder))
      if (st.pawns[id].alive) VB['sim/lifecycle'].killPawn(st, id);
    st.betrothals = [];
  },
  couple(st, hh) {
    const free = (sex) =>
      st.pawns.find(
        (q) =>
          q.alive &&
          q.sex === sex &&
          q.age >= 14 &&
          ![null, hh.id].includes(q.household) &&
          !VB['sim/holding'].landed(st, q.id),
      );
    const pair = [free('m'), free('f')];
    for (const q of pair) aged(st, q, 20);
    const [man, woman] = pair.map((q) => q.id);
    st.betrothals = [{ man, woman, home: pair[0].household, terms: {}, courted: false, since: st.t }];
    return [man, woman];
  },
};
{
  // no child of the head can take it (Kim, 21 Dec 2026): the played head is warned that it stands empty, and once a landless couple of
  // the village is there it may put them on it as crofters: no advance on a share, the torp's days owed all the same
  const { st, v, hh, p } = world(true);
  const { emptyTorps, granteesOf } = VB['sim/torpgrant'],
    { childrenOf } = VB['sim/records'];
  finishCottageStage(st, p);
  for (const id of childrenOf(st, hh.holder)) if (st.pawns[id].alive) VB['sim/lifecycle'].killPawn(st, id);
  st.betrothals = [];
  check(emptyTorps(st, hh).length === 1, `empty, with no one to take it (${JSON.stringify(granteesOf(st, hh, p))})`);
  for (const q of st.pawns)
    if (q.household === 2 && q.sex === 'm' && q.age === 14) ((q.born -= 4 * VB['sim/rules'].YEAR), (q.age += 4)); // a lad of another farm grown
  const free = (sex) =>
    st.pawns.find(
      (q) =>
        q.alive &&
        q.sex === sex &&
        q.age >= 16 &&
        q.household !== null &&
        q.household !== hh.id &&
        !VB['sim/holding'].landed(st, q.id),
    );
  const man = free('m')?.id,
    woman = free('f')?.id;
  check(man !== undefined && woman !== undefined, 'a young pair in the other farms');
  st.betrothals = [{ man, woman, home: st.pawns[man].household, terms: {}, courted: false, since: st.t }];
  const ds = Sim.decisions(st, hh.holder).filter((d) => d.key === 'grant');
  check(
    ds.length === 1 && ds[0].args.to === man && ds[0].band === 'ready',
    `the crofter offered (${JSON.stringify(ds)})`,
  );
  check(
    JSON.stringify(ds[0].preview) === JSON.stringify([{ k: 'granted', pawn: man, place: 'torp' }]),
    `nothing counted against a share (${JSON.stringify(ds[0].preview)})`,
  );
  check(emptyTorps(st, hh).length === 0, 'no longer empty');
  const r = issue(st, { actor: hh.holder, verb: 'choose', args: { key: 'grant', args: ds[0].args }, source: 'player' });
  check(r === true && p.crofter === true && p.to === man, `granted to the crofter (${r})`);
  check(!st.pawns[man].advance, 'no advance booked');
  check(
    st.record.some((e) => e.kind === 'crofter' && e.pawn === man),
    'on his record',
  );
  check(!checkState(st).length, 'invariants hold');
}
{
  // the one it was cleared for has gone to another home (Kim, 27 Dec 2026): the torp is the head's again, an unused house, open to a
  // landless couple beside the head's other children; a head not played still puts its own children first
  const { st, hh, p } = world(true);
  const T = VB['sim/torpgrant'],
    { childless, couple } = crofterWorld;
  finishCottageStage(st, p);
  childless(st, hh);
  const pair = couple(st, hh),
    kid = p.to ?? p.intended;
  check(!T.unusedTorps(st, hh).length || !st.pawns[kid].alive, 'not unused while its one is at home');
  const gone = st.pawns.find((q) => q.alive && q.household !== null && q.household !== hh.id && !pair.includes(q.id));
  if (p.to !== null) p.to = gone.id;
  p.intended = gone.id;
  check(
    JSON.stringify(T.unusedTorps(st, hh).map((x) => [x.plan, x.was])) === JSON.stringify([[p.id, gone.id]]),
    `unused once its one lives elsewhere (${JSON.stringify(T.unusedTorps(st, hh))})`,
  );
  const ds = Sim.decisions(st, hh.holder).filter((d) => d.key === 'grant' && d.band === 'ready');
  check(
    ds.some((d) => pair.includes(d.args.to) && d.title.startsWith('Let the torp to')),
    `a landless couple may have it let (${JSON.stringify(ds.map((d) => d.title))})`,
  );
}
{
  // a head not played with a younger child at home holds the torp for it while its own one is there; once that one has gone, it lets the
  // house to a landless couple rather than keep it empty for years (Kim, 27 Dec 2026)
  for (const left of [false, true]) {
    const { st, hh, p } = world(false),
      Ch = VB['sim/decisions'],
      take = Ch.DECIDE.take;
    const kids = VB['sim/records'].childrenOf(st, hh.holder).filter((id) => st.pawns[id].household === hh.id);
    for (const id of kids) aged(st, st.pawns[id], 12);
    finishCottageStage(st, p);
    const pair = crofterWorld.couple(st, hh);
    const gone = st.pawns.find((q) => q.alive && q.household !== null && q.household !== hh.id && !pair.includes(q.id));
    p.to = null;
    p.intended = left ? gone.id : kids[0];
    Ch.DECIDE.take = 0.01;
    Ch.reviewDecisions(st, hh.holder);
    Ch.DECIDE.take = take;
    check(
      (p.granted !== undefined && pair.includes(p.to)) === left,
      `let to the couple: ${left} (${p.to}, ${p.granted})`,
    );
  }
}
{
  // a head not played, no child to take the torp and a landless couple in the village: the torp waits for the head's season review, which
  // may put them on it as crofters; held back there, it is handed on as before
  const { emptyTorps } = VB['sim/torpgrant'],
    { childless, couple } = crofterWorld;
  for (const grants of [true, false]) {
    const { st, hh, p } = world(false),
      Ch = VB['sim/decisions'],
      take = Ch.DECIDE.take;
    childless(st, hh);
    const pair = couple(st, hh);
    finishCottageStage(st, p);
    check(
      Projects.projectsOf(st, 'household', hh.id).includes(p) && !emptyTorps(st, hh).length,
      'roofed, the torp waits for its head to weigh the couple',
    );
    Ch.DECIDE.take = grants ? -9 : 9;
    VB['sim/events'].emit(st, 'seasonJudged', { hh, c: Sim.cal(st.t) });
    Ch.DECIDE.take = take;
    if (grants) check(p.crofter === true && pair.includes(p.to), `at the review granted to the couple (${p.to})`);
    else check(!Projects.projectsOf(st, 'household', hh.id).includes(p) && !p.crofter, 'held back, it is handed on');
  }
}
{
  // a betrothed couple is offered the torp once, in the man's name, as a wed one is
  const { st, hh, p } = world(true);
  crofterWorld.childless(st, hh);
  const [man, woman] = crofterWorld.couple(st, hh);
  finishCottageStage(st, p);
  const offered = VB['sim/torpgrant'].granteesOf(st, hh, p);
  check(offered.length === 1 && offered[0] === man, `one row a couple (${offered}; the pair ${man}, ${woman})`);
}
{
  // one granted a torp it cannot move into yet (no food to bring) is granted no second: nor is its betrothed, by another head
  const { st, hh, heir, p } = world(true),
    { granteesOf } = VB['sim/torpgrant'];
  finishCottageStage(st, p);
  const second = { ...p, id: p.id + 1000, plot: p.plot + 1 }; // another torp of the head's, roofed as well, meant for the same child
  check(granteesOf(st, hh, second)[0] === heir, 'the child may have either torp');
  const r = issue(st, {
    actor: hh.holder,
    verb: 'choose',
    args: { key: 'grant', args: { plan: p.id, to: heir } },
    source: 'player',
  });
  check(r === true && st.pawns[heir].household === hh.id, `granted, and still at home (${r})`);
  const b = st.betrothals[0],
    after = granteesOf(st, hh, second);
  check(!after.includes(b.man) && !after.includes(b.woman), `no second torp for the couple (${after})`);
}
{
  // a farm cleared for no one named (Kim, 28 Dec 2026: "one can e.g. rent it out too"): roofed, the head may grant it to a child or let
  // it to a landless couple at once, though a child could take it later; and if the house dies out, its village has it
  const T = VB['sim/torpgrant'];
  for (const dies of [false, true]) {
    const { st, hh, heir, p } = world(true),
      wed = { ...st.betrothals[0] };
    delete p.intended;
    p.to = null;
    const pair = crofterWorld.couple(st, hh);
    if (!pair.includes(wed.man) && !pair.includes(wed.woman)) st.betrothals.push(wed);
    finishCottageStage(st, p);
    check(T.plotState(p) === 'empty', `roofed and empty (${T.plotState(p)})`);
    check(
      JSON.stringify(T.unusedTorps(st, hh).map((x) => [x.plan, x.was])) === JSON.stringify([[p.id, null]]),
      `told of as unused (${JSON.stringify(T.unusedTorps(st, hh))})`,
    );
    const to = T.granteesOf(st, hh, p);
    check(
      pair.some((id) => to.includes(id)),
      `a couple may have it (${to}; the pair ${pair}, the child ${heir})`,
    );
    if (dies) {
      issue(st, { actor: hh.holder, verb: 'plotToVillage', target: hh.id, args: { plan: p.id }, source: 'player' });
      check(p.by === undefined && p.holder.type === 'village', 'given up, its village has it');
    } else {
      const man = pair.find((id) => to.includes(id)),
        args = { key: 'grant', args: { plan: p.id, to: man } };
      const r = issue(st, { actor: hh.holder, verb: 'choose', args, source: 'player' });
      check(r === true && p.crofter === true && p.to === man, `let to the couple (${r})`);
    }
    check(!checkState(st).length, 'invariants: ' + checkState(st).slice(0, 3).join('; '));
  }
}
{
  // the child settled as the household's goal (sim/childgoal, sim/goalpath): the way leads from its match to the grant, and on to the move
  const { st, hh, heir, p } = world(true),
    G = VB['sim/goalpath'],
    key = `child/${heir}`,
    path = () => G.goalPath(st, hh.id, key),
    next = () => G.nextActs(path()).map((a) => a.act),
    way = (k) => path().needs.find((n) => n.k === `child/${k}`),
    set = (what) => Sim.command(st, { actor: hh.holder, verb: 'setGoal', args: { what }, source: 'player' }),
    is = (got, want, m) => check(JSON.stringify(got) === JSON.stringify(want), `${m} (${JSON.stringify(got)})`);
  const betrothed = st.betrothals,
    plans = st.plans.projects.household.get(hh.id);
  is([set(key), Sim.goalOf(st, hh)], [true, key], 'a child is the goal');
  is(
    [`child/${hh.holder}`, 'child/99999', 'child/*'].map((k) => typeof set(k)),
    ['string', 'string', 'string'],
    'none but a child of the head',
  );
  is([way('farm').ways[0].why, way('match').met, next()], ['it is being built', true, []], 'its farm is waited for');
  p.paused = st.t;
  check(/food to spare/.test(way('farm').ways[0].why), 'and why its work has stopped');
  delete p.paused;
  // no match yet: one may be asked for while the farm is built, by the Decision's own conditions
  st.betrothals = [];
  st.pawns[heir].born = st.t - 22 * Sim.YEAR; // old enough to marry
  st.pawns[heir].age = 22;
  VB['sim/wishes'].seedAsking(st);
  const asks = Sim.decisions(st, hh.holder).some((d) => d.key === 'ask' && d.args.for === heir && d.band === 'ready');
  const { matchHome } = VB['sim/childgoal'],
    homes = Sim.decisions(st, hh.holder)
      .filter((d) => d.key === 'ask' && d.args.for === heir && d.band === 'ready')
      .map((d) => matchHome(st, heir, d.args)),
    stays = homes.some((x) => x.stays);
  check(
    asks && homes.every((x) => x.stays === (x.torp === heir || (x.torp === null && x.home === hh.id))),
    'each match says where the two would live',
  );
  is([way('match').ways[0].state === 'now', next()], [stays, stays ? ['match'] : []], 'its match');
  check(stays || /another farm/.test(way('match').ways[0].why), 'a match that takes it away is none for the goal');
  console.log('torpgrant: matches', JSON.stringify(homes));
  // a child too young: the farm may be begun, all else waits for its age
  const born = st.pawns[heir].born;
  st.pawns[heir].born = st.t - 10 * Sim.YEAR;
  st.plans.projects.household.set(hh.id, []);
  const plots = st.plans.projects.heirPlots;
  st.plans.projects.heirPlots = [];
  is(
    [way('age').have, way('age').met, next()],
    [10, false, ['farm']],
    `at ten: a farm only, ${way('farm').ways[0].why}`,
  );
  check(/^from the age of/.test(way('match').ways[0].why), 'a match from its age on');
  st.pawns[heir].born = born;
  st.plans.projects.household.set(hh.id, plans);
  st.plans.projects.heirPlots = plots;
  st.betrothals = betrothed;
  finishCottageStage(st, p);
  is([path().state, next()], ['now', ['grant']], 'its roof on: the grant');
  const { args } = Sim.decisions(st, hh.holder).find((d) => d.key === 'grant' && d.args.to === heir);
  check(
    issue(st, { actor: hh.holder, verb: 'choose', args: { key: 'grant', args }, source: 'player' }) === true,
    'granted',
  );
  is([path().state, path().needs], ['held', []], 'granted: nothing more for the head to do');
  check(/provisions/.test(path().why), `what the move waits for (${path().why})`);
  hh.grain = { barley: 2000 };
  check(/moves in soon/.test(path().why), `with food to bring (${path().why})`);
  VB['sim/moving'].movingDay(st);
  is([Sim.goalOf(st, hh), path()], [null, null], 'settled: the goal is reached');
}
if (failed) {
  console.error(`torpgrant: ${failed} failed`);
  process.exit(1);
}
console.log('torpgrant: ok');
