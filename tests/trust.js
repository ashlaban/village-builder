// @suite integration
// Held by kin when nobody can come (VB-309; design.md, Households short of people): a household of at most one grown member whose ask for
// food falls short, with no relative and no servant to come, goes to its nearest kin household, which holds the farm in trust: it works
// the fields as its own, the owner, holder and line unchanged, the house empty. The trust ends at the holder's marriage, a servant at the
// round, a ward's coming of age, the trustee's end, or the holder's death; an orphaned heir with no guardian is held for the same way.
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  R = VB['sim/records'],
  S = VB['sim/service'],
  H = VB['sim/help'];
const { generated } = require('./lib/worlds.js');
// VB-691: every hungry household's head asks (sim/help askFood); those short of people whose ask fell short today
const askAll = (st) =>
  st.liveHouseholds.filter(
    (id) => H.askFood(st, st.households[id]) && st.households[id].fellShort === Math.floor(st.t / Sim.DAY),
  );
const { seedReserve } = VB['sim/hunger'],
  { YEAR, cal } = VB['sim/rules'],
  { SERVICE } = VB['sim/service'],
  { moveTo, extinct, refreshRoles } = VB['sim/heirs'];
const { trustOf, trustOfHolder, ownerOf } = VB['sim/ownership'],
  T = VB['sim/trust'],
  { refreshJobs } = VB['sim/jobs'];
const { issue } = VB['sim/commands'],
  { eligible } = VB['sim/eligibility'];
const { checkState } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('TRUST FAIL:', m);
  }
};
// one world, but a world of its own for a case that runs days (a run writes what is dug into its world)
// seed 3 (it was 7: on the forested island, VB-780, seed 7's heirs village has a household with hands to spare, whose servant ends the
// trust at the first round)
const world = () => {
    return generated(3, { cols: 120, rows: 85 });
  },
  shared = world();
const fresh = (own = false) => {
  const st = Sim.seed(own ? world() : shared, 3, 'heirs');
  st.naturalDeaths = false;
  return st;
};
const vOf = (st, h) => st.farmsteads[h.farmstead].village;
const grown = (st, h) => h.members.filter((id) => st.pawns[id].alive && st.pawns[id].age >= 18);
const invariants = (st, when) => {
  const bad = checkState(st);
  check(!bad.length, `${when}: invariants: ${bad.slice(0, 3).join('; ')}`);
};
// The case: a holder with 3 fields or more (A), alone, made the child of the holder of a household of its village (C) that keeps three grown
// members or more; nobody in st.demand, so no relative and no servant can come.
function loneCase(st) {
  for (const a of st.households) {
    if (a.dissolved || st.farmsteads[a.farmstead].fields.length < 3) continue;
    for (const c of st.households) {
      if (c === a || c.dissolved || vOf(st, c) !== vOf(st, a) || c.holder === null || grown(st, c).length < 3) continue;
      const h = st.pawns[a.holder],
        parent = st.pawns[c.holder];
      if (h.age < 18) continue;
      const away = st.households.find((x) => x !== a && x !== c && !x.dissolved);
      for (const id of a.members.filter((m) => m !== a.holder)) moveTo(st, id, away.id);
      h[parent.sex === 'm' ? 'father' : 'mother'] = parent.id;
      st.idx = null; // parents set by hand: the records' index is built again (VB-239)
      return { a, c, holder: h, f: st.farmsteads[a.farmstead] };
    }
  }
  return null;
}
const starve = (st) => {
  for (const hh of st.households) {
    if (!hh.dissolved) hh.grain = { barley: seedReserve(st, hh) };
    hh.goods.meals = 0;
  }
  for (const v of st.villages) v.grain = {};
};
// Takes the case into trust: the first short ask, with nobody in demand.
function intoTrust(own = false) {
  const st = fresh(own),
    c = loneCase(st);
  if (!c) {
    console.error('TRUST FAIL: no case of a lone holder with a parent at a farm of three grown');
    process.exit(1);
  }
  starve(st);
  st.demand = [];
  for (const v of st.villages) v.crowded = 1; // no plot asked of a village meanwhile (land is asked when asked, Kim 9 Dec 2026)
  const short = askAll(st);
  check(short.includes(c.a.id), 'the lone holder is named short of people');
  S.takeIn(st, short);
  return { st, ...c, t: trustOf(st, c.a.id) };
}
let report = '';
// 1. Nobody can come: the holder goes to the parent's household, which holds the farm in trust and works its fields as its own.
{
  const { st, a, c, holder, f, t } = intoTrust(true);
  const owner0 = ownerOf(st, f.fields[0].tile),
    cond0 = VB['sim/house'].houseCondition(st, f);
  check(
    t && t.trustee === c.id && t.ward === null && t.end === null,
    `a trust held by the parent's household (${JSON.stringify(t)})`,
  );
  check(
    holder.household === c.id && a.members.length === 0,
    'the holder lives with the trustee, the house stands empty',
  );
  check(
    a.holder === holder.id && !a.dissolved && f.household === a.id && f.line === f.line,
    'holder and household unchanged',
  );
  check(ownerOf(st, f.fields[0].tile).id === a.id && owner0.id === a.id && f.fields.length >= 3, 'the owner unchanged');
  check(trustOfHolder(st, holder.id) === t, 'the holder is found by its trust');
  invariants(st, 'in trust');
  // a year on: the house kept its condition as an empty farm's, less its decay; the trustee posts the farm's field work as its own
  // about 65 days on, on the first day a round of field work stands open (VB-334: weeding rounds on days 6 and 15 of growth; the day the
  // farm was sown moves with its head's targets, VB-485)
  Sim.advance(st, 58 * Sim.DAY);
  let days = 58,
    jobs = [];
  for (; days < 75; days++) {
    Sim.advance(st, Sim.DAY);
    refreshJobs(st, cal(st.t), true);
    jobs = [...st.jobs.values()].filter((j) => j.farm === f);
    if (jobs.length) {
      days++;
      break;
    }
  }
  check(
    jobs.length > 0 && jobs.every((j) => j.owner.type === 'household' && j.owner.id === c.id),
    `the trustee's tasks on the farm (${jobs.map((j) => `${j.kind}:${j.owner.id}`).join(', ')})`,
  );
  const worker = st.pawns[grown(st, c).find((id) => id !== holder.id)];
  check(
    jobs.length && eligible(st, jobs[0], worker) === 'member',
    'a member of the trustee may take them, as a member',
  );
  const cond = VB['sim/house'].houseCondition(st, f);
  const decay = (VB['sim/house'].HOUSE.wear * days) / VB['sim/rules'].YEAR_DAYS; // an empty house wears as a lived-in one (VB-2137)
  check(
    Math.abs(cond0 - decay - cond) < 0.005,
    `the empty house wears as a lived-in one (${cond0.toFixed(3)} to ${cond.toFixed(3)})`,
  );
  invariants(st, 'sixty days on');
  // the trustee is told once when the house wears below its mark, and mends it only once it gets really bad (VB-2137; Kim, 1 Dec)
  const { HOUSE } = VB['sim/house'],
    told = () => st.record.filter((e) => e.kind === 'heldWorn' && e.household === c.id).length,
    repair = () => [...st.jobs.values()].find((j) => j.kind === 'repair' && j.farm === f && j.owner.id === c.id);
  f.condition = (HOUSE.mendBelow + HOUSE.heldMendBelow) / 2;
  f.condAt = st.t;
  for (let d = 0; d < 20 && !told(); d++) Sim.advance(st, Sim.DAY);
  refreshJobs(st, cal(st.t), true);
  check(told() === 1 && !repair(), `worn below its mark: the trustee told once, the house not mended (${told()})`);
  Sim.advance(st, 10 * Sim.DAY);
  check(told() === 1, `told only once while it stays worn (${told()})`);
  f.condition = HOUSE.heldMendBelow - 0.05;
  f.condAt = st.t;
  refreshJobs(st, cal(st.t), true);
  check(!!repair(), 'really bad: the trustee posts its mending');
  report = `${R.fullName(holder)} held at ${st.farmsteads[c.farmstead].name}, ${jobs.length} tasks on ${f.name}`;
  // 2. The holder marries: the couple goes back.
  const wife = st.pawns.find(
    (p) =>
      p.alive &&
      p.sex !== holder.sex &&
      p.age >= 18 &&
      p.age < 40 &&
      R.spouseOf(st, p.id) === null &&
      !R.isHolder(st, p.id) &&
      p.household !== null &&
      R.kinDegree(st, p.id, holder.id) > 2 &&
      !st.herds.some((hd) => hd.herder === p.id),
  ); // not a herder: the herd's keeper is set again at the next round (sim/grazing)
  // nobody marries over the sea (VB-436), and the fixture's other village is an island: one from there is placed by hand in the trustee's
  // household, at its door, as a test builds its case
  if (vOf(st, st.households[wife.household]) !== vOf(st, a)) {
    R.leaveHousehold(st, wife.id);
    R.joinHousehold(st, c, wife.id, false);
    const ag = st.agents[wife.id],
      door = st.farmsteads[c.farmstead].house;
    ag.path = null;
    ag.x = st.w.hx[door];
    ag.y = st.w.hy[door];
    refreshRoles(st);
  }
  check(
    issue(st, { actor: holder.id, verb: 'marry', target: wife.id, args: { home: a.id }, source: 'debug' }) === true,
    'the marriage',
  );
  refreshRoles(st); // as the round does after its marriages
  check(
    holder.household === a.id && wife.household === a.id && !trustOf(st, a.id) && t.why === 'married',
    `the couple lives on the farm, the trust ended (${t.why})`,
  );
  check(
    ![...st.jobs.values()].some((j) => j.farm === f && j.owner.id === c.id),
    "the trustee's tasks on the farm are taken down",
  );
  invariants(st, 'after the marriage');
}
// 3. A servant at the moving round: the holder goes back, and the servant comes.
{
  const { st, a, c, holder, t } = intoTrust();
  const maid = st.pawns.find(
    (p) =>
      p.alive &&
      p.household !== null &&
      p.household !== c.id &&
      st.households[p.household] !== a &&
      S.unfit(st, p) === null &&
      vOf(st, st.households[p.household]) === vOf(st, a),
  );
  // its home keeps SERVICE.short hands a field without it, so that Service is open to it (VB-694): its younger ones grown
  for (const id of maid ? st.households[maid.household].members : []) {
    const k = st.pawns[id];
    if (VB['sim/service'].serviceShut(st, maid) === null) break;
    if (k.alive && k.age >= 3 && k.age < 14) {
      k.born = st.t - 16 * YEAR;
      k.age = 16;
    } // lint-allow: owner a constructed state
  }
  check(!!maid, 'setup: one who would serve');
  st.demand = [maid.id];
  VB['sim/service'].placeAll(st, st.t, st.demand);
  check(
    holder.household === a.id && maid.household === a.id && maid.servant && t.why === 'servant',
    `back with a servant (${t.why})`,
  );
  invariants(st, 'after the servant');
}
// 4. A save keeps the trust; then the holder dies: the trust ends, succession as today.
{
  const made = intoTrust(),
    back = Sim.load(world(), JSON.parse(JSON.stringify(Sim.save(made.st))));
  check(
    JSON.stringify(back.trusts) === JSON.stringify(made.st.trusts) &&
      JSON.stringify(back.liveTrusts) === JSON.stringify(made.st.liveTrusts) &&
      trustOf(back, made.a.id),
    'a save and load keep the trust',
  );
  invariants(back, 'loaded');
  const st = back,
    a = st.households[made.a.id],
    holder = st.pawns[made.holder.id],
    t = trustOf(st, a.id);
  Sim.killPawn(st, holder.id, 'illness');
  check(t.why === 'death' && !trustOf(st, a.id), `the trust ends at the holder's death (${t.why})`);
  invariants(st, 'after the death');
}
// 5. The trustee dies out: the holder goes back.
{
  const { st, a, c, holder, t } = intoTrust();
  extinct(st, c);
  refreshRoles(st); // as extinct's callers do
  check(t.why === 'trustee gone' && holder.household === a.id, `back when the trustee ends (${t.why})`);
  invariants(st, 'after the trustee');
}
// 6. An orphaned heir with no guardian: the kin who take the child hold the farm until it is 18 (Kim, 13 Nov), not an empty farm.
{
  const st = fresh(),
    c = loneCase(st);
  starve(st);
  st.demand = [];
  for (const v of st.villages) v.crowded = 1; // no plot asked of a village meanwhile (land is asked when asked, Kim 9 Dec 2026)
  const child = st.pawns.find(
    (p) =>
      p.alive && p.age >= 8 && p.age < 16 && p.household !== null && p.household !== c.c.id && !R.isHolder(st, p.id),
  );
  moveTo(st, child.id, c.a.id);
  moveTo(st, c.holder.id, c.c.id);
  c.a.holder = child.id;
  R.noteHolder(st, c.a);
  VB['sim/events'].emit(st, 'newHead', { household: c.a.id }); // the child holds the farm alone
  child.father = c.c.holder;
  child.mother = null;
  st.idx = null; // parents set by hand: the records' index is built again (VB-239)
  S.careForOrphans(st);
  const t = trustOf(st, c.a.id);
  check(
    t && t.ward === child.id && t.trustee === c.c.id && child.household === c.c.id && !c.a.dissolved,
    `the ward's farm held in trust (${JSON.stringify(t)})`,
  );
  invariants(st, 'the ward held');
  child.born = st.t - 18 * YEAR - 1;
  child.age = 18;
  T.wardsOfAge(st);
  check(t.why === 'of age' && child.household === c.a.id, `the ward goes back at 18 (${t.why})`);
  invariants(st, 'the ward of age');
}
// 7. The trustee is itself put in trust (its people go to its own kin): the farm it held goes back to its holder first, as when a trustee
// dies out (VB-473 repair: the trust stayed with a trustee its holder no longer lived with).
{
  const { st, a, c, holder, t } = intoTrust();
  const d = st.households.find(
    (x) =>
      x !== a && x !== c && !x.dissolved && vOf(st, x) === vOf(st, c) && x.holder !== null && grown(st, x).length >= 2,
  );
  check(!!d, 'setup: a kin household for the trustee');
  const ch = st.pawns[c.holder],
    dh = st.pawns[d.holder];
  ch[dh.sex === 'm' ? 'father' : 'mother'] = dh.id; // the trustee's holder is the child of d's
  st.idx = null; // and the records' index is built again (VB-239)
  check(T.trusteeFor(st, c) === d.id, `setup: d would hold the trustee's farm (${T.trusteeFor(st, c)})`);
  check(
    issue(st, { actor: c.holder, verb: 'goToKin', target: c.id, args: { why: 'test' }, source: 'debug' }) === true,
    'the trustee goes to kin',
  );
  refreshRoles(st);
  const u = trustOf(st, c.id);
  check(u && u.trustee === d.id && ch.household === d.id, `the trustee's farm held by d (${JSON.stringify(u)})`);
  check(
    t.why === 'trustee gone' && t.end !== null && !trustOf(st, a.id) && holder.household === a.id,
    `the farm it held goes back to its holder (${t.why})`,
  );
  invariants(st, 'the trustee in trust');
}
// VB-1224: nobody moves into a farm held in trust, and a household named short the day it went to kin takes nobody in (medium-ref: a
// servant came to an orphan's empty farm the day it went into trust)
{
  const { st, a, c, t } = intoTrust();
  const q = c.members.find((id) => id !== c.holder && st.pawns[id].alive && st.pawns[id].age >= 18);
  const r = issue(st, { actor: q, verb: 'move', target: a.id, args: { reason: 'service' }, source: 'debug' });
  check(
    typeof r === 'string' && /held in trust/.test(r) && !a.members.length,
    `a move into the farm held in trust: ${r}`,
  );
  st.demand = [q];
  S.takeIn(st, [a.id]);
  check(!a.members.length && trustOf(st, a.id) === t, `taken in while held in trust: members ${a.members}`);
  invariants(st, 'nobody moves into a farm held in trust');
}
// 8. A place promised in a household now held in trust waits: "Move" is not ready, and the promise is not spent on a move that is refused.
{
  const { st, a } = intoTrust(),
    maid = st.pawns.find(
      (p) => p.alive && p.age >= 18 && p.household !== null && !R.isHolder(st, p.id) && R.spouseOf(st, p.id) === null,
    );
  Sim.inhabit(st, maid.id);
  const e = { servant: maid.id, household: a.id, since: st.t };
  st.places = [e]; // lint-allow: owner a constructed state
  const args = { way: 'service', household: a.id },
    why = issue(st, { actor: maid.id, verb: 'choose', args: { key: 'move', args }, source: 'player' });
  check(/not yet: .*a place promised/.test(why), `refused while the farm is held in trust (${why})`);
  check(st.places.includes(e), 'the place is still promised');
}
// 9. The trustee is told of a worn thing at the mark its kind is mended at: a well at 0.55 (its row's mend 0.5) is not yet
{
  const { st, c, f } = intoTrust(),
    Rec = VB['sim/facilityrecords'],
    told = () => {
      VB.runReviewStages(st, { why: 'day', plan: st.plans.households.get(c.id), c: Sim.cal(st.t) });
      return st.record.filter((e) => e.kind === 'heldWorn' && /The well/.test(e.text)).length;
    };
  const well = Rec.make(st, 'well', f.house, f, st.t);
  Object.assign(well, { structure: 1, condition: 0.55, condAt: st.t });
  check(Rec.onFarm(st, f).includes(well.id), 'the scene: a well on the farm');
  check(told() === 0, 'a well at 0.55 is not told of');
  well.condition = 0.45;
  check(told() === 1, 'at 0.45 it is');
}
// 10. The holder goes back wed to one who holds a farm too: the trustee's own, or another held in trust there. The spouse goes along and
// hands its farm on, which keeps no holder who lives elsewhere (a populous game, seed 7, years 31 and 34).
for (const own of [true, false]) {
  const { st, a, c, holder, t } = intoTrust(),
    G = VB['sim/graph'];
  const q = c.members
    .map((id) => st.pawns[id])
    .find(
      (p) =>
        p.alive &&
        p.age >= 18 &&
        p.sex !== holder.sex &&
        p !== holder &&
        (own || !R.isHolder(st, p.id)) &&
        (own || p.id !== c.holder),
    );
  check(!!q, 'setup: one of the other sex with the trustee');
  const sp = R.spouseOf(st, q.id);
  for (const u of st.unions) if (u.end === null && [q.id, sp].includes(u.a)) u.end = st.t; // lint-allow: owner a constructed state
  if (sp !== null) G.unwed(st, q.id, sp);
  st.unions.push({ id: st.unions.length, a: holder.id, b: q.id, start: st.t, end: null, kind: 'marriage' }); // lint-allow: owner a constructed state
  G.wed(st, holder.id, q.id);
  let d = c;
  if (own)
    c.holder = q.id; // lint-allow: owner a constructed state
  else {
    d = st.households.find((x) => x !== a && x !== c && !x.dissolved && vOf(st, x) === vOf(st, c));
    const to = st.households.find((x) => ![a, c, d].includes(x) && !x.dissolved);
    for (const id of d.members.slice()) moveTo(st, id, to.id);
    d.holder = q.id; // lint-allow: owner a constructed state
    st.trusts.push({ ...t, id: st.trusts.length, household: d.id, ward: null, people: [q.id], told: [] }); // lint-allow: owner a constructed state
    st.liveTrusts.push(st.trusts.length - 1); // lint-allow: owner a constructed state
  }
  G.single(st, 'holder', d.id, q.id);
  st.idx = null;
  VB['sim/wishes'].seedAsking(st);
  refreshRoles(st);
  check(R.spouseOf(st, holder.id) === q.id, 'setup: the two are wed');
  const r = issue(st, { actor: holder.id, verb: 'goBack', target: a.id, args: { why: 'servant' }, source: 'round' });
  check(r === true && holder.household === a.id && q.household === a.id, `the couple goes back together (${r})`);
  check(d.dissolved || d.holder !== q.id, `the spouse's ${own ? 'own' : 'held'} farm is handed on`);
  check(own || st.trusts.at(-1).end !== null, 'and is held in trust no longer');
  invariants(st, `back with a spouse who held ${own ? "the trustee's" : 'a held'} farm`);
}
if (failed) process.exit(1);
console.log(`trust ok: ${report}`);
