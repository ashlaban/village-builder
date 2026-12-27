// @suite integration
// VB-787: settling in steps (design.md, Moving to new land, Settling in steps). On the heirs island of tests/lib/probe.js at seed 13,
// village A crowded: at the round its waiting adult stakes a site for itself and its sibling (nobody moves, no household or village is
// made), blazes the trail, the two clear its tiles and build its cottage from their old household, and they move when its roof is on,
// founding the household and the village then; a party whose home has no grain to spare sends no worker to lodge there; and a save taken
// at each step plays on as the unbroken run.
const { giveStake } = require('./lib/tiny.js');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  S = VB['sim/settle'],
  Sites = VB['sim/sites'];
const { bfs } = VB['sim/hex'],
  { checkState } = require('./lib/invariants.js');
const probe = require('./lib/probe.js'),
  { scenario } = probe;
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('SITES FAIL:', m);
  }
};
const roll = (st, f) => {
  const rs = new Set(Object.values(st.rng));
  rs.forEach((r) => {
    r.fix = 0;
  });
  try {
    f();
  } finally {
    rs.forEach((r) => {
      delete r.fix;
    });
  }
};
function setUp() {
  const st = scenario('heirs', 28); // 28 since the seed's wind blows from the south-west to west (21 Dec 2026: 20 to 27 post no site work at 8:00); 22 since the one drainage moved the rivers (19 Dec 2026); 13 before
  st.naturalDeaths = false;
  const inA = (p) =>
    p.alive &&
    p.age >= 18 &&
    p.age <= 45 &&
    Sim.settlementIdOf(st, p) === 0 &&
    !Sim.isHolder(st, p.id) &&
    Sim.spouseOf(st, p.id) === null;
  const m = st.pawns.find((p) => inA(p) && Sim.siblingsOf(st, p.id).some((q) => inA(st.pawns[q])));
  const sib = Sim.siblingsOf(st, m.id)
    .map((q) => st.pawns[q])
    .find(inA);
  const v = st.villages[0];
  for (const [t] of bfs(st.w, v.center, 6, () => true).dist) st.used.add(t);
  for (const u of st.villages) VB['sim/territory'].reckonWood(st, u);
  st.demand = [m.id, sib.id];
  m.landWait = 2;
  sib.landWait = 2;
  giveStake(st, m, 300);
  // fed through the building: its household's grain beside the seed its fields take, sown in their window (VB-2121)
  st.households[m.household].grain.barley += 400;
  roll(st, () => S.settleRound(st));
  return { st, v, m, sib, s: st.sites[0] };
}
const told = (st, kind) => st.record.some((e) => e.kind === kind);
// 1. the stake: a site, nobody moved, no household nor village made
const { st, m, sib, s } = setUp();
const plan = Sites.planOf(st, s); // its plot plan, its hours kept after the move
const villages = st.villages.length,
  households = st.households.length,
  home = m.household;
check(
  s && s.leader === m.id && s.party.all.includes(sib.id) && s.village === null,
  `a site is staked by the leader for the party (${JSON.stringify(s && s.party)})`,
);
check(
  st.villages.length === villages && m.household === home && sib.household === home,
  'nobody moves, and no village is made',
);
// 1b. the leader married out and its old household, ended, took the plan with it: nobody is sent out before the site is given up (VB-2312)
check(Sites.worksAt(st, s, m.id), 'its leader works there');
const siteNo = plan.siteNo;
plan.siteNo = undefined; // a constructed state: no plan is this site's
check(!Sites.worksAt(st, s, m.id), 'nobody works at a site with no plan');
plan.siteNo = siteNo;
check(told(st, 'siteStaked'), 'the stake is told');
check(
  st.claims.get(s.house).some((c) => c.by.type === 'pawn' && c.by.id === m.id),
  "the stake is the leader's",
);
let bad = checkState(st);
check(!bad.length, `invariants at the stake: ${bad.slice(0, 3).join('; ')}`);
// 2. to the move, a save taken at each stage (staked, built, roofed) played on beside the unbroken run
const { canon } = require('./lib/canon.js');
const saves = {};
// a save at a stage, loaded into the island made again from its seed, plays three days as the unbroken run does
const playsOn = (stage) => {
  const text = JSON.stringify(Sim.save(st)),
    data = JSON.parse(text),
    back = Sim.load(probe.island(data.seed, data), data);
  const ahead = JSON.parse(text),
    run = Sim.load(probe.island(ahead.seed, ahead), ahead);
  Sim.advance(back, 72);
  Sim.advance(run, 72);
  for (const k of ['sites', 'households', 'away', 'booths', 'villages'])
    check(canon(back[k]) === canon(run[k]), `a save at ${stage}: ${k} as the unbroken run`);
};
let moved = null,
  lodged = 0,
  waited = false;
saves[s.stage] = -1; // the save at the stake, before its trail is blazed
playsOn(s.stage);
for (let d = 0; d < 2 * Sim.YEAR_DAYS && moved === null; d++) {
  Sim.advance(st, 24);
  lodged = Math.max(lodged, st.away.filter((a) => a.why === 'site').length);
  if (st.sites.length && !saves[s.stage]) {
    saves[s.stage] = d;
    playsOn(s.stage);
  }
  if (!st.sites.length) moved = d;
  else check(m.household === home, 'the party lives at home until the move');
  // the player takes the leader as the roof goes on: the roofed site waits for his Decision "Move to the new land" (sim/moving)
  if (
    st.sites.length &&
    s.stage === 'building' &&
    Sites.plotOf(st, s).open === VB['sim/cottageplan'].COTTAGE.length - 1 &&
    !waited
  ) {
    VB['sim/controller'].attach(st, m.id).auto = false;
    // the roof's job ends (its plot's, sim/expansion finishStep, as sim/kinds joins it): it is roofed and told, and the move is tried
    VB['sim/kinds'].KINDS.roof.done(st, { plot: Sites.planOf(st, s), cottage: true, kind: 'roof' });
    Sim.advance(st, 48);
    const row = VB['sim/decisions'].decisionsOf(st, m.id).find((x) => x.key === 'move');
    check(st.sites.length && m.household === home && row && row.args.way === 'plot', 'roofed, the played leader waits');
    const r = VB['sim/commands'].issue(st, {
      actor: m.id,
      verb: 'choose',
      args: { key: 'move', args: row.args },
      source: 'player',
    });
    check(r === true, `the player moves the party (${r}; ${row && JSON.stringify(row.prereqs)})`);
    VB['sim/controller'].detach(st, m.id);
    waited = true;
    if (!st.sites.length) moved = d;
  }
}
check(waited, 'the played leader was asked');
check(moved !== null, `the party moves (site at ${s.stage})`);
check(
  st.households.length === households + 1 && m.household !== home && st.households[m.household].holder === m.id,
  'the household is founded at the move, the leader its head',
);
check(st.villages.length === villages + 1, 'the village is founded at the move');
// they leave as settlers, for new land: their old head may give each child of its a portion (sim/terms, the Decision endow)
const head0 = st.households[home].holder,
  gifts = VB['sim/decisions'].decisionsOf(st, head0).filter((d) => d.key === 'endow');
check(
  [m.id, sib.id].every((id) => st.record.some((e) => e.kind === 'joined' && e.pawn === id && e.reason === 'settle')),
  'the party moves for new land',
);
check(
  [m.id, sib.id].every((id) => gifts.some((d) => d.args.to === id)),
  `the old head is offered a portion for each (${JSON.stringify(gifts.map((d) => d.args))})`,
);
const f = st.farmsteads[st.households[m.household].farmstead];
check(f && f.rung !== 'shelter' && !f.shelter, 'its cottage stands: no booth, no shelter');
for (const k of ['siteRoofed', 'left']) check(told(st, k), `the ${k} is told`);
check(
  Object.values(plan.hours).reduce((a, b) => a + b, 0) > 100,
  `the party worked at the site (${JSON.stringify(plan.hours)})`,
);
bad = checkState(st);
check(!bad.length, `invariants after the move: ${bad.slice(0, 3).join('; ')}`);
console.log(`  moved on day ${moved}; at most ${lodged} lodged; saves at ${Object.keys(saves).join(', ')}`);
// 3. a home with no grain to spare sends no worker to lodge
{
  const t = setUp();
  for (const id of t.s.party.all) giveStake(t.st, t.st.pawns[id], 0);
  let away = 0;
  for (let d = 0; d < 20; d++) {
    // kept empty each hour: a crop brought in meanwhile (the rye, ripe in summer) would be food to spare
    for (let hr = 0; hr < 24; hr++) {
      for (const h of t.st.households) h.grain = { barley: 0 };
      Sim.advance(t.st, 1);
    }
    away += t.st.away.filter((a) => a.why === 'site').length;
  }
  check(away === 0, `nobody lodges from a home with nothing to spare (${away})`);
}
// 4. a leader who dies is followed by the party's next adult, the stake passing to it; with nobody left, the site is given up
{
  const t = setUp(),
    { killPawn } = VB['sim/lifecycle'];
  killPawn(t.st, t.m.id, 'killed');
  Sim.advance(t.st, 24);
  const s4 = t.st.sites[0];
  check(
    s4 && s4.leader === t.sib.id && !s4.party.all.includes(t.m.id),
    `the sibling leads the site (${s4 && s4.leader})`,
  );
  check(told(t.st, 'siteLeader'), 'the new leader is told');
  check(
    s4 && t.st.claims.get(s4.house).some((c) => c.by.type === 'pawn' && c.by.id === t.sib.id),
    "the stake is the new leader's",
  );
  let bad4 = checkState(t.st);
  check(!bad4.length, `invariants after the leader's death: ${bad4.slice(0, 3).join('; ')}`);
  killPawn(t.st, t.sib.id, 'killed');
  Sim.advance(t.st, 24);
  check(!t.st.sites.length && told(t.st, 'siteGivenUp'), 'with nobody left to lead, the site is given up');
  const left = t.st.claims.get(s4.house) || [];
  check(!left.some((c) => c.by.type === 'pawn'), 'its stake is dropped');
  bad4 = checkState(t.st);
  check(!bad4.length, `invariants after the site is given up: ${bad4.slice(0, 3).join('; ')}`);
}
// 5. a member who comes to hold a household (here the leader, heir to its parents) leaves the party and stays at its holding: the next
// adult leads, and the move takes no holder from its household (the gate's crash, populous 11: a head who moved left its house headless)
{
  const t = setUp(),
    { killPawn } = VB['sim/lifecycle'],
    home5 = t.st.households[t.m.household];
  for (const id of [home5.holder, Sim.spouseOf(t.st, home5.holder)]) if (id !== null) killPawn(t.st, id, 'killed');
  const heir = home5.holder;
  check(
    t.s.party.all.includes(heir) && Sim.isHolder(t.st, heir),
    `a member of the party is heir to the home (${heir})`,
  );
  Sim.advance(t.st, 24);
  const s5 = t.st.sites[0];
  check(s5 && !s5.party.all.includes(heir) && s5.leader !== heir, `the heir leaves the party (${s5 && s5.party.all})`);
  for (let d = 0; d < 2 * Sim.YEAR_DAYS && t.st.sites.length; d++) Sim.advance(t.st, 24);
  // the home is not left headless and the heir lives there; who holds it later is the family's own course (a brother may take it over
  // on marrying)
  check(
    home5.holder !== null && t.st.pawns[heir].household === home5.id,
    `the heir's home keeps a head, the heir living there (${home5.holder}, ${t.st.pawns[heir].household})`,
  );
  const bad5 = checkState(t.st);
  check(!bad5.length, `invariants after the heir stays: ${bad5.slice(0, 3).join('; ')}`);
}
// the work left at a site falls as its open clearing step is worked
{
  const t = setUp(),
    left = () => Sites.hoursLeft(t.st, t.s),
    plot = Sites.planOf(t.st, t.s).steps[0].places[0],
    was = left(),
    key = `site:s${t.s.id}.${plot.tile}`;
  VB['sim/jobs'].post(t.st, key, plot.steps[plot.i], { type: 'village', id: 0 }, plot.tile, { hours: 10, done: 4 });
  check(Math.abs(was - left() - 4) < 1e-6, `4 hours done are off the work left (${was}, ${left()})`);
}
// 6. a farm's own site beside a staked one (VB-1937: a booth household's cottage, as an older save loads it): the island's site work posts
// nothing for it, its household's members are of no party (they may stake one), and no lodger sets out for it (it has no booth)
{
  const t = setUp(),
    home6 = t.st.households[t.m.household];
  const f6 = t.st.farmsteads.find((g) => g.household !== null && g.household !== home6.id && !g.rung);
  f6.rung = 'shelter'; // a test's write: the farm has no cottage yet, as sim/sites sitesLoaded sets it
  const own = Sites.farmSite(t.st, f6),
    hh6 = t.st.households[f6.household];
  check(
    t.st.sites.length === 2 && Sites.ofFarm(t.st, f6.id) === own && own.booth === null && !own.party.all.length,
    "the farm's own site stands beside the staked one",
  );
  const keys = [];
  VB['sim/tasks'].sharedRuleOf('sim/sites', 'siteWork')(t.st, null, null, { hour: 8 }, (key) => keys.push(key));
  check(
    keys.some((k) => k.startsWith(`site:s${t.s.id}.`)) && !keys.some((k) => k.startsWith(`site:s${own.id}.`)),
    `the island's site work posts nothing for a farm's own site (${keys})`,
  );
  check(
    hh6.members.every((id) => Sites.siteOf(t.st, id) === null),
    "its household's members are of no site's party",
  );
  const { WORK } = VB['sim/rules'],
    idle = hh6.members.map((id) => t.st.pawns[id]).filter((p) => p.alive);
  const left = VB['sim/journeys'].siteLodgers(t.st, idle, { hour: WORK[0] });
  check(
    left.length === idle.length && !(t.st.away || []).some((x) => hh6.members.includes(x.pawn)),
    'none of them lodges at it',
  );
  const bad6 = checkState(t.st);
  check(!bad6.length, `invariants with a farm's own site: ${bad6.slice(0, 3).join('; ')}`);
}
// 7. VB-789: a site given up keeps its work: its hours are kept for the search, a bare site beside it scores less by SETTLE.made; a
// site given up with its roof on is an empty farm, claimable as any
{
  const t = setUp(),
    { killPawn } = VB['sim/lifecycle'],
    { SETTLE } = VB['sim/rules'],
    s7 = t.s;
  for (let d = 0; d < 6; d++) Sim.advance(t.st, 24);
  Sites.planOf(t.st, s7).hours[t.m.id] = 40;
  const house = s7.house,
    farms = t.st.farmsteads.length;
  for (const id of [t.m.id, t.sib.id]) killPawn(t.st, id, 'killed');
  Sim.advance(t.st, 24);
  const g = t.st.given.find((x) => x.house === house);
  check(!t.st.sites.length && g && g.hours >= 40, `the work done is kept (${JSON.stringify(t.st.given)})`);
  check(
    !t.st.used.has(house) && t.st.farmsteads.length === farms,
    'the tile is free again, no farm made of an unroofed site',
  );
  check(VB['sim/walking'].through(t.st.w, house), 'and is walked over again: no house stands there');
  const before = SETTLE.made;
  const v = t.v,
    use = { taken: new Set(), near: new Set() },
    reach = new Map([[house, 10]]);
  const sc = () => S.candidates(t.st, v, use, reach, 1).find((c) => c[0] === house);
  const withWork = sc();
  t.st.given = [];
  const bare = sc();
  check(
    withWork && bare && Math.abs(withWork[2] - bare[2] - (before * g.hours) / 40) < 1e-9,
    'a half-made site scores SETTLE.made per 40 hours above bare ground',
  );
  let bad7 = checkState(t.st);
  check(!bad7.length, `invariants after a site given up: ${bad7.slice(0, 3).join('; ')}`);
}
{
  const t = setUp(),
    { killPawn } = VB['sim/lifecycle'],
    s8 = t.s,
    farms = t.st.farmsteads.length;
  const plan8 = Sites.planOf(t.st, s8);
  for (const tr of plan8.steps[0].places) tr.i = tr.steps.length;
  plan8.open = plan8.steps.length - 1;
  plan8.steps[plan8.open].done = plan8.steps[plan8.open].hours;
  s8.stage = 'roofed';
  Sites.end(t.st, s8, 'the party is gone');
  const f = t.st.farmsteads[farms];
  check(
    f && f.household === null && f.state === 'derelict' && f.house === s8.house && f.emptySince === t.st.t,
    'a roofed cottage given up is an empty farm',
  );
  check(VB['sim/farmclaims'].claimable(t.st, f), 'it is claimable');
  const bad8 = checkState(t.st);
  check(!bad8.length, `invariants with the empty farm: ${bad8.slice(0, 3).join('; ')}`);
}
if (failed) process.exit(1);
console.log('sites ok: staked at the round, built from home, founded at the move');
