// @suite fast
// VB-1685: a cache equals its derivation after every command, with no lag (the principles review of 24 November, S1). Each registered
// verb's run is followed, on constructed states, by checkCaches (tests/lib/invariants.js), which compares each declared cache (an @state line
// marked @cache, VB-1942) with a fresh derivation: the verbs the runs issue themselves, then each verb not yet carried tried by hand. Statically, a
// `...Changed(` notification must not come before the write it reports in its function (tests/lint-rules.js, notedBefore).
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const EVERY = 40; // a verb's first EVERY runs are each checked, then every EVERY-th (work and talk run thousands of times)
const failures = [],
  carried = new Map();
let checking = null,
  batched = 0,
  depth = 0; // the check, set once the modules are loaded; the depth of sim/crowding's batch; of verbs' runs
const VB = require('./lib/load.js').loadModules({
  wrap: {
    'sim/commands': {
      // a verb issued inside another's run (move's walk home, sim/journeys) is checked at the outer verb's end, its run whole
      register: (register) => (verb, V) =>
        register(verb, {
          ...V,
          run: (st, cmd) => {
            depth++;
            let ref;
            try {
              ref = V.run(st, cmd);
            } finally {
              depth--;
            }
            const n = (carried.get(verb) || 0) + 1;
            carried.set(verb, n);
            if (checking && depth === 0 && (n <= EVERY || n % EVERY === 0)) checking(st, `${verb} (${cmd.source})`);
            return ref;
          },
        }),
    },
    // A batch of the round's moves (VB-1380) sums the crowding of each household and applies it once at its end, within one synchronous
    // call: crowding is compared at the batch's end, not inside it.
    'sim/crowding': {
      batch: (batch) => (st, fn) => {
        batched++;
        try {
          return batch(st, fn);
        } finally {
          if (--batched === 0 && checking) checking(st, 'the end of a crowding batch');
        }
      },
    },
  },
});
const { checkCaches, CACHES_UNCOMPARED } = require('./lib/invariants.js'),
  { notedBefore } = require('./lint-rules.js');
const { readSource } = require('../tools/lib/source.js');
const { state, scenario } = require('./lib/probe.js'),
  Sim = VB.sim,
  { issue, VERBS, SOURCES } = VB['sim/commands'];
checking = (st, after) => {
  for (const e of checkCaches(st, { crowding: batched === 0 }))
    if (failures.length < 12) failures.push(`after ${after}: ${e}`);
};

// every declared cache is compared, or named with the reason it is not
const declared = Object.entries(require('../tools/writes.js').OWNERS.fields)
  .filter(([, v]) => v?.category === 'cache')
  .map(([k]) => k);
const COMPARED = [
  'st.owner',
  'st.crowd',
  'st.crowdN',
  'st.followers',
  'st.living',
  'st.liveHouseholds',
  'st.graph',
  'st.liveTrusts',
  'st.courtships',
  'st.obligationsDue',
  'st.obligationsBy',
  'st.facilityIdx',
  'st.lyingBy',
  'st.askingBy',
  'agent.away',
  'pawn.household',
  'household.members',
  'pawn.role',
];
assert.deepStrictEqual(
  declared.filter((k) => !COMPARED.includes(k) && !CACHES_UNCOMPARED[k]),
  [],
  'a declared cache neither compared nor excused',
);
assert.deepStrictEqual(
  [...COMPARED, ...Object.keys(CACHES_UNCOMPARED)].filter((k) => !declared.includes(k)),
  [],
  'a cache listed that no @state line marks @cache',
);

// the runs: the probe village 50 days and the founders 52 (the first gathering, ale, claims, a household founded, lodging, a cottage
// finished: VB-1775, with the wood as goals the founders' first cottage is roofed after day 45; after day 51 once the reviews moved to
// the morning, Kim 4 Dec)
// VB-2051: a facility kind of the test's, declared before the first seed seals the registry (as tests/facilities.js does; none is in the
// game yet, VB-361): one stage of no loads, worn and mended as a shed
const Fac = VB['sim/facilities'];
VB['sim/facilityrecords'].declareFacility('cacheshed', {
  name: 'test shed',
  stages: [{ hours: 2 }],
  may: () => null,
  wear: 0.2,
  upkeep: 10,
});
const runs = [state(4), scenario('founders', 7)]; // the probe village at seed 4 (7 before VB-1951 gave the layout its own draws: eight of the verbs found no state to pass there)
// in their first winter (50 and 52 before barley ripened in 15 days and a field yielded twice for twice the work: Kim, 8 Dec)
runs.forEach((st) => Sim.advance(st, 46 * Sim.DAY));
const natural = carried.size;
// a loan booked by hand where a run took none, so that `repay` is tried on it (VB-1812: with a held cart walking at its pace the founders
// no longer borrow by day 50); a test's write, through sim/obligations, from the household that holds the most grain to the next
const loans = (st) => Object.values(st.obligations || {}).filter((o) => o.kind === 'loan');
for (const st of runs) {
  if (loans(st).length) continue;
  const grain = (h) => VB['sim/stores'].grainOf(h);
  const [d, c] = st.liveHouseholds
    .map((id) => st.households[id])
    .filter((h) => h.farmstead !== null)
    .sort((x, y) => grain(y) - grain(x));
  if (d && c)
    VB['sim/obligations'].create(st, {
      kind: 'loan',
      debtor: { type: 'household', id: d.id },
      creditor: { type: 'household', id: c.id },
      owes: { rations: 10 },
      enforcer: { type: 'village', id: st.farmsteads[d.farmstead].village },
      lent: 10,
    });
}
// the args a verb is tried with by hand, where {} cannot pass its check: a gift of a little grain (VB-446 moved the draws, and the loans of
// VB-312 that carried it in the run no longer fall in its 45 days)
// VB-1745: a controller's own verbs, the switch left on and a walk home queued, then taken off
const ARGS = {
  give: [{ good: 'grain', n: 1 }],
  repay: [{ n: 1 }],
  release: [{ days: 1 }],
  auto: [{ on: true }],
  queue: [{ cmd: { verb: 'goHome' } }],
  unqueue: [{ i: 0 }],
};
// each verb not yet carried, by hand: an actor, a target of each kind and the verb's sources, until its check lets one by; twice, since
// a verb may need what another makes (a project to drop), whatever their order (VB-2123: the verbs are in the order of their names)
for (let pass = 0; pass < 2; pass++)
  for (const verb of Object.keys(VERBS).filter((v) => !carried.has(v))) {
    for (const st of runs) {
      const actors = st.living.slice(0, 10),
        hhs = st.liveHouseholds.slice(0, 5),
        tiles = st.farmsteads.slice(0, 3).map((f) => f.house);
      const targets = [
        undefined,
        null,
        ...hhs,
        ...actors,
        ...tiles,
        ...st.villages.map((v) => v.id),
        ...hhs.map((id) => ({ type: 'household', id })),
        ...loans(st).map((o) => o.id),
        ...Object.values(st.obligations || {}) // days owed, released by their creditor's agent (release)
          .filter((o) => o.kind !== 'loan')
          .map((o) => o.id),
      ];
      for (const source of VERBS[verb].sources || SOURCES)
        for (const actor of actors)
          for (const target of targets) {
            if (carried.has(verb)) break;
            for (const args of ARGS[verb] || [{}]) {
              if (carried.has(verb)) break;
              try {
                issue(st, { actor, verb, target, args, source });
              } catch {
                /* a check that reads args it was not given: not carried */
              }
            }
          }
    }
  }
// VB-1703: the verbs the runs and the hand above do not reach, each given the state it needs, built by hand on the runs' states (no month
// is run): an heir away from home asked its inheritance, a booth staked, a site roofed, a levy's days named and broken, a plan's steps.
// Each issues the first of its commands that its check lets by; a test's writes go through the systems' own functions, or age a child.
const { YEAR } = VB['sim/rules'],
  Stores = VB['sim/stores'],
  Heirs = VB['sim/heirs'],
  { heirRanking } = VB['sim/heirranking'];
const first = (st, verb, cmds) => cmds.some((c) => issue(st, { verb, ...c }) === true);
const held = (st) =>
  st.liveHouseholds.map((id) => st.households[id]).filter((h) => h.holder !== null && h.farmstead !== null);
const fill = (st, h, n = 400) => Stores.put(st, h, 'grain', n, 'harvest', { barley: n });
const grow = (st, p) => {
  p.born = st.t - 20.5 * YEAR;
  p.age = 20;
  Heirs.refreshRoles(st);
}; // a child made a grown pawn of 20
const levies = (st) =>
  Object.values(st.obligations || {}).filter((o) => o.kind === 'days' && o.status !== 'forgiven' && o.status !== 'met');
// a holder widowed, its heir grown and in service in another household, played on its own commands: at the holder's death the heir is
// asked its inheritance (an offer to answer); yes takes it up, no renounces it
const inheritance = (st, yes) => {
  for (const h of held(st)) {
    const heir = heirRanking(st, h)[0],
      other = held(st).find((g) => g.id !== h.id);
    if (heir === undefined || !other || st.pawns[heir].household !== h.id) continue;
    const sp = Sim.spouseOf(st, h.holder);
    if (sp !== null) issue(st, { actor: sp, verb: 'kill', source: 'debug' });
    grow(st, st.pawns[heir]);
    if (
      issue(st, { actor: heir, verb: 'move', target: other.id, args: { reason: 'service' }, source: 'debug' }) !== true
    )
      continue;
    if (heirRanking(st, h)[0] !== heir) continue;
    Sim.inhabit(st, heir);
    Sim.setAuto(st, heir, false);
    const n = st.offers.length;
    issue(st, { actor: h.holder, verb: 'kill', source: 'debug' });
    if (st.offers.length > n)
      return first(st, 'answer', [
        { actor: heir, target: st.offers[st.offers.length - 1].id, args: { yes }, source: 'player' },
      ]);
  }
  return false;
};
{
  const [st] = runs;
  // the round's: a wedding of two grown and single
  const single = (sex) =>
    st.living
      .map((id) => st.pawns[id])
      .filter((p) => p.sex === sex && Sim.spouseOf(st, p.id) === null && !Sim.isHolder(st, p.id));
  first(
    st,
    'marry',
    single('m').flatMap((g) =>
      single('f').map((b) => ({ actor: g.id, target: b.id, args: { home: g.household }, source: 'round' })),
    ),
  );
  inheritance(st, true);
  inheritance(st, false);
  const hs = held(st);
  for (const h of hs) fill(st, h);
  first(
    st,
    'lodge',
    hs.flatMap((h) =>
      h.members.map((m) => ({
        actor: m,
        target: st.farmsteads[h.farmstead].house,
        args: { why: 'work', days: 1 },
        source: 'pawn',
      })),
    ),
  );
  first(
    st,
    'comeHome',
    st.living.filter((id) => st.agents[id].away !== undefined).map((id) => ({ actor: id, source: 'player' })),
  );
  const talker = st.living.find((id) => st.pawns[id].age >= 16);
  first(
    st,
    'slander',
    st.living.map((id) => ({
      actor: talker,
      target: id,
      args: { kind: VB['sim/stories'].TALES[0] },
      source: 'player',
    })),
  );
  // a booth staked by a head near its house, and a pawn of another household let in
  const h0 = hs[0],
    house = st.farmsteads[h0.farmstead].house,
    bid = st.boothSeq;
  first(
    st,
    'raiseBooth',
    Array.from({ length: 80 }, (_, k) => ({ actor: h0.holder, target: house - 40 + k, source: 'pawn' })),
  );
  first(
    st,
    'letIn',
    st.living.map((m) => ({ actor: h0.holder, target: bid, args: { pawn: m }, source: 'pawn' })),
  );
  // a second booth staked and given up (the founders' run no longer gives one up by chance since the salt trips, 6 Dec)
  const bid2 = st.boothSeq;
  if (
    first(
      st,
      'raiseBooth',
      Array.from({ length: 80 }, (_, k) => ({ actor: h0.holder, target: house + 60 + k, source: 'pawn' })),
    )
  )
    first(st, 'dropBooth', [{ actor: h0.holder, target: bid2, source: 'pawn' }]);
  // a levy's days: another adult sent, a day bought off, a day lent, a day broken and forgiven
  for (const o of levies(st)) fill(st, st.households[o.debtor.id]);
  // a levy with four days named ahead, as the run may leave fewer: its days are set here (as tests/levies.js does), not left to chance
  if (!levies(st).some((o) => o.named.length > 2)) {
    const o = levies(st).find((x) => st.households[x.debtor.id] && !st.households[x.debtor.id].dissolved),
      D = Math.floor(st.t / Sim.DAY) + o.terms.notice;
    VB['sim/obligations'].setLevy(st, o.id, {
      window: [D, D + 20],
      asked: 4,
      named: [0, 1, 2, 3].map((k) => ({ day: D + k, pawn: null })),
    });
  }
  const named = levies(st).filter((o) => o.named.length),
    debtor = (o) => st.households[o.debtor.id];
  first(
    st,
    'substitute',
    named.flatMap((o) =>
      debtor(o).members.map((m) => ({
        actor: debtor(o).holder,
        target: o.id,
        args: { day: o.named[0].day, pawn: m },
        source: 'player',
      })),
    ),
  );
  first(
    st,
    'commute',
    named.map((o) => ({
      actor: debtor(o).holder,
      target: o.id,
      args: { day: o.named[o.named.length - 1].day },
      source: 'player',
    })),
  );
  first(
    st,
    'breach',
    named.map((o) => ({ actor: debtor(o).holder, args: { levy: o.id, day: o.named[0].day }, source: 'player' })),
  );
  first(
    st,
    'forgive',
    levies(st)
      .filter((o) => o.breaches.length)
      .map((o) => ({
        actor: st.households[o.creditor.id].holder,
        target: o.id,
        args: { day: o.breaches[0].day },
        source: 'player',
      })),
  );
  // a child grown to settle: its site staked on open ground, worked and roofed as if done (tests/lib/settled.js), then left for
  const settler = st.living // one who holds no household (a ward holding its own goes to no new farm: sim/holding landed)
    .map((id) => st.pawns[id])
    .find((p) => p.age < 14 && p.household !== null && !VB['sim/records'].isHolder(st, p.id));
  grow(st, settler);
  fill(st, st.households[settler.household], 2000);
  const open = [];
  for (let t = 0; t < st.w.N && open.length < 2; t += 37)
    if (!st.w.water[t] && !st.w.river[t] && !st.used.has(t) && st.w.trees[t] === 0) open.push(t);
  const lent = levies(st).find((o) => o.named.length),
    village = st.farmsteads[st.households[lent.debtor.id].farmstead].village;
  const settledR = require('./lib/settled.js')(VB, st, settler.id, {
    from: Sim.settlementIdOf(st, settler),
    party: { all: [settler.id], followers: [] },
    house: open[0],
    field: open[1],
    village,
  });
  assert.strictEqual(settledR, true, 'the settler moves into its new farm');
  // a levy's day lent by its levier to the settler's new household, of the levied's village
  first(
    st,
    'transfer',
    levies(st)
      .filter((o) => o.named.length)
      .flatMap((o) =>
        st.liveHouseholds.map((to) => ({
          actor: st.households[o.creditor.id].holder,
          target: o.id,
          args: { day: o.named[0].day, to },
          source: 'player',
        })),
      ),
  );
  // a farm held in trust by kin: the ward's kin in service in another household (the inheritance renounced above) takes it, and its
  // holder goes back
  const wards = held(st).flatMap((h) =>
    h.members.map((w) => ({ actor: h.holder, target: h.id, args: { ward: w }, source: 'player' })),
  );
  if (first(st, 'goToKin', wards))
    first(
      st,
      'goBack',
      held(st).map((h) => ({ actor: h.holder, target: h.id, source: 'player' })),
    );
}
{
  const [, st] = runs,
    Customs = VB['sim/customs'],
    d = Customs.IDX.voice,
    s0 = st.cenv.settlements[0];
  first(st, 'skip', [{ actor: null, args: { hours: 1 }, source: 'debug' }]);
  // the meeting's verbs: a practice decided, a cause argued and dropped, a fifth rallied
  require('./lib/tiny.js').aldermen(st);
  // at a village whose alderman is at home (one may be away on a salt trip, sim/saltpan)
  first(
    st,
    'decide',
    st.villages.map((v) => ({
      actor: v.alderman,
      args: { village: v.id, dim: d, option: (st.cenv.settlements[v.id].practice[d] + 1) % Customs.NOPT[d] },
      source: 'meeting',
    })),
  );
  first(
    st,
    'argue',
    st.living.map((id) => ({ actor: id, args: { dim: d, option: 0 }, source: 'debug' })),
  );
  first(
    st,
    'dropCause',
    st.living.filter((id) => st.pawns[id].advocate).map((id) => ({ actor: id, source: 'player' })),
  );
  first(st, 'rally', [{ actor: { settlement: 0 }, args: { dim: d, option: 0 }, source: 'debug' }]);
  // a pawn's own: a trail blazed, a wish, a match let go
  const [a] = st.living,
    hs = held(st),
    f0 = st.farmsteads[hs[0].farmstead];
  // to a wooded tile near the farm (one with wood on the way: where the houses stand is the generator's)
  const woods = [...VB['sim/hex'].bfs(st.w, f0.house, 6, () => true).dist.keys()]
    .filter((t) => VB['sim/forest'].wooded(st.w, t))
    .slice(0, 8);
  first(
    st,
    'blaze',
    [f0.house + 4, ...woods].flatMap((to) =>
      st.living.map((id) => ({ actor: id, args: { from: f0.house, to }, source: 'player' })),
    ),
  );
  first(st, 'wish', [{ actor: a, target: 'out', args: { value: true }, source: 'player' }]);
  first(st, 'match', [{ actor: a, target: a, args: { partner: null }, source: 'player' }]);
  // the plan's and the day's verbs, by each head of its household
  const D = VB['sim/day'],
    routines = VB['sim/seasonal'].routinesOf;
  const heads = (f) =>
    held(st).flatMap((h) =>
      f(h, st.farmsteads[h.farmstead], st.plans.households.get(h.id)).map((args) => ({
        actor: h.holder,
        target: h.id,
        args,
        source: 'player',
      })),
    );
  first(
    st,
    'target',
    heads(() => [{ store: 'hay', n: null }]),
  );
  first(
    st,
    'tile',
    heads(() => [{ what: 'field', tile: null }]),
  );
  first(
    st,
    'order',
    heads((h, f, p) => (p && p.season ? [{ steps: [...routines(p)].reverse() }] : [])),
  );
  first(
    st,
    'dayOrder',
    heads((h) => h.members.map((member) => ({ member, from: 0, to: 1 }))),
  );
  first(
    st,
    'call',
    heads((h) => h.members.map((member) => ({ member }))),
  );
  first(
    st,
    'assign',
    heads((h) => h.members.flatMap((to) => [...D.dutyTypes().keys()].map((duty) => ({ duty, to })))),
  );
  // a farm of barley every year takes two courses (a head's verb), so that a field may be sown out of turn and two courses exchanged
  // (with a field yielding twice for twice the work, Kim, 8 Dec, heads keep barley every year in these runs)
  first(
    st,
    'rotation',
    heads((h, f) => (f.fields.length >= 2 ? [{ rotation: 'two' }] : [])),
  );
  first(
    st,
    'courses',
    heads((h, f) => f.fields.flatMap((x) => f.fields.map((y) => ({ a: x.tile, b: y.tile })))),
  );
  first(
    st,
    'sowOutOfTurn',
    heads((h, f) =>
      f.fields.flatMap((x) => ['barley', 'rye', 'oats', 'fallow'].map((crop) => ({ tile: x.tile, crop }))),
    ), // fallow: a year's rest, in any season
  );
  first(
    st,
    'cropPlan',
    heads((h, f) => [
      { fields: VB['sim/courses'].cropPlan(st, f.id).fields.map((q) => ({ tile: q.tile, courses: q.courses })) },
    ]), // each field's courses as they are, now its own
  );
  first(
    st,
    'herdPlan',
    heads((h) => [{ years: VB['sim/herdlook'].herdLists(VB['sim/herdlook'].herdLook(st, h.id)) }]), // its animals as its rules would have them
  );
  first(
    st,
    'letField',
    heads((h, f) => f.fields.map((fd) => ({ field: fd.id }))),
  );
  // the round's: a farm handed on; a levy's day named by its levied head and lent to a third household of its village
  const villageOf = (h) => st.farmsteads[h.farmstead].village;
  for (const o of levies(st).filter((x) => !x.named.length && x.window)) {
    const d0 = st.households[o.debtor.id],
      days = Array.from({ length: o.window[1] - o.window[0] + 1 }, (_, k) => o.window[0] + k);
    if (
      !first(
        st,
        'name',
        days.map((day) => ({ actor: d0.holder, target: o.id, args: { day, pawn: null }, source: 'player' })),
      )
    )
      continue;
    const to = held(st).filter((h) => h.id !== d0.id && h.id !== o.creditor.id && villageOf(h) === villageOf(d0));
    if (
      first(
        st,
        'transfer',
        to.map((h) => ({
          actor: st.households[o.creditor.id].holder,
          target: o.id,
          args: { day: o.named[0].day, to: h.id },
          source: 'player',
        })),
      )
    )
      break;
  }
  first(
    st,
    'handOn',
    held(st).flatMap((h) =>
      heirRanking(st, h)
        .slice(0, 1)
        .map((heir) => ({
          actor: h.holder,
          target: heir,
          args: { household: h.id, reason: 'retirement' },
          source: 'round',
        })),
    ),
  );
  // a farm for the heir begun by its head (the making heirFarm), then given up to the village
  const plots = (h) => VB['sim/projects'].projectsOf(st, 'household', h.id).filter((p) => p.what === 'plot');
  // the verb is carried where the household may begin it, but the plot needs a site (sim/expansion's startPlot): tried until one has one
  heads((h) => h.members.map((heir) => ({ what: 'heirFarm', heir }))).some(
    (c) => issue(st, { verb: 'project', ...c }) === true && held(st).some((h) => plots(h).length > 0),
  );
  first(
    st,
    'plotToVillage',
    held(st).flatMap((h) =>
      plots(h).map((p) => ({ actor: h.holder, target: h.id, args: { plan: p.id }, source: 'player' })),
    ),
  );
  // a household gone: its farm empty, claimed and founded again by the claimant
  const gone = held(st).at(-1),
    nFarm = gone.farmstead;
  for (const id of [...gone.members]) issue(st, { actor: id, verb: 'kill', source: 'debug' });
  const claimant = st.living.find((id) => st.pawns[id].age >= 18);
  if (first(st, 'claim', [{ actor: claimant, target: nFarm, source: 'round' }]))
    first(st, 'foundHousehold', [
      { actor: claimant, target: nFarm, args: { members: [claimant], grain: {} }, source: 'restoration' },
    ]);
}
{
  // Make hay on any grass tile (Kim, 2 Dec 2026; tests/haywild.js): in the haymaking a tile of grass that is no meadow, laid out as a
  // place of the year (sim/meadows mowWild)
  const st = state(),
    f = st.farmsteads.find((x) => x.household !== null),
    hid = f.household,
    hay = VB['sim/kinds'].GOALS.hay;
  st.t = Math.floor(st.t / YEAR) * YEAR + (VB['sim/windows'].HAYING[0] + 1) * VB['sim/rules'].DAY + 8;
  const tiles = [];
  for (let t = 0; t < st.w.N && tiles.length < 40; t++) {
    const w = hay.at(st, hid, t);
    if (w && w.wild) tiles.push(t);
  }
  first(
    st,
    'mowWild',
    tiles.map((t) => ({ actor: st.households[hid].holder, target: t, source: 'player' })),
  );
}
{
  // the solo settler by hand, landed at a camp (tests/camp.js): its head places the farmstead on the landing
  const st = Sim.seed(
    require('./lib/tiny.js').tinyWorld(Array.from({ length: 12 }, (_, i) => (i < 2 ? 'F' : '.').repeat(16))),
    7,
    'solo',
    null,
    { hand: true },
  );
  const hh = st.households[0];
  Sim.inhabit(st, hh.holder);
  Sim.setAuto(st, hh.holder, false);
  first(st, 'placeFarmstead', [{ actor: hh.holder, target: st.farmsteads[0].house, source: 'player' }]);
  // VB-2051: its shelter raised, by the job's own end (sim/building's kind shelter); then its head begins the cottage on it
  const f = st.farmsteads[0];
  VB['sim/building'].KINDS.shelter.done(st, { farm: f });
  first(st, 'beginCottage', [{ actor: hh.holder, target: f.house, source: 'player' }]);
}
// VB-2051: the verbs that need a state of their own, each built by hand on a constructed state, no day run (the clock moved only by
// sim/clock's ticking, its steps not taken).
{
  // VB-315: two loans of one household to another defaulted (due now, a harvest missed already: a test's write), the first pressed, the
  // second extended by the creditor's holder
  const [st] = runs,
    [a, b] = held(st),
    Ob = VB['sim/obligations'];
  const loan = () => {
    const id = Ob.create(st, {
      kind: 'loan',
      debtor: { type: 'household', id: a.id },
      creditor: { type: 'household', id: b.id },
      owes: { rations: 5000 },
      due: st.t,
      lent: 4000,
    });
    st.obligations[id].missed = 1; // a test's write: one harvest missed
    return id;
  };
  const p = loan(),
    e = loan();
  Ob.step(st);
  first(st, 'press', [{ actor: b.holder, target: p, source: 'player' }]);
  first(st, 'extend', [{ actor: b.holder, target: e, source: 'player' }]);
}
{
  // a facility founded by a head beside its house, its one stage raised by the job's own end (sim/facilities' kind raisestage), and worn
  // three years by the test's hand on its record (as tests/facilities.js does): its upkeep begun
  const [st] = runs,
    h = held(st)[0],
    owner = { type: 'household', id: h.id },
    house = st.farmsteads[h.farmstead].house;
  const near = Array.from({ length: 6 }, (_, d) => st.w.nb[house * 6 + d]).filter((t) => t >= 0);
  if (
    first(
      st,
      'found',
      near.map((t) => ({ actor: h.holder, target: t, args: { kind: 'cacheshed', owner }, source: 'player' })),
    )
  ) {
    const fac = st.facilities[st.facilities.length - 1];
    Fac.KINDS.raisestage.done(st, { kind: 'raisestage', owner, site: fac.tile });
    fac.condAt = st.t - 3 * YEAR;
    first(st, 'upkeep', [{ actor: h.holder, target: fac.id, source: 'player' }]);
  }
}
{
  // the village's well silted up at the end of its structure (by the test's hand on its record): its alderman orders it rebuilt
  // (digWell, sim/routines; Kim, 2 Dec)
  const { tinyWorld, tinyState } = require('./lib/tiny.js');
  const st = tinyState(
      tinyWorld(Array(9).fill('.'.repeat(30)), { seed: 7 }),
      [{ at: [6, 4], farms: 2, sizes: [5, 5] }],
      {
        seed: 7,
      },
    ),
    v = st.villages[0],
    rec = v.well === null ? null : VB['sim/facilityrecords'].at(st, v.well);
  if (rec) {
    VB['sim/facilityrecords'].fallIn(st, rec);
    VB['sim/membership'].setAlderman(st, v, st.households[0].holder, st.households[0].farm);
    assert(first(st, 'digWell', [{ actor: v.alderman, target: v.id, source: 'player' }]), 'a digWell is carried');
  }
}
{
  // four villages of two farms in a row on open meadow (tests/going.js), at the start of the year: their meetings choose a gathering by the
  // verb and it is settled, so that it is ahead; an adult goes, then stays home
  const { tinyWorld, tinyState } = require('./lib/tiny.js'),
    Gt = VB['sim/gathering'],
    { membersOf, age } = VB['sim/records'];
  const { GATHERING, DAY } = VB['sim/rules'];
  const st = tinyState(
    tinyWorld(Array(12).fill('.'.repeat(110)), { seed: 7 }),
    [4, 30, 56, 82].map((x) => ({ at: [x, 5], farms: 2, sizes: [6, 5] })),
    { seed: 2 },
  );
  require('./lib/tiny.js').aldermen(st);
  for (const v of st.villages) Gt.chooseGathering(st, st.cenv.settlements[v.id], true, membersOf(st, v.id));
  Gt.settleGatherings(st);
  const goers = st.living.map((id) => ({ actor: id, source: 'player' }));
  if (first(st, 'goGathering', goers)) first(st, 'stayHome', goers);
  // two dealers of two households, each with a load packed as at its setting out for the gathering (sim/fair's loadUp, on the event
  // gatheringSetOut), called to one meeting on the green and come to it: one swaps from its load for the other's
  const adults = (hh) => hh.members.filter((m) => age(st, st.pawns[m]) >= VB['sim/ages'].AGES.adult);
  const [ha, hb] = [st.households[0], st.households[1]],
    [a] = adults(ha),
    [b] = adults(hb);
  Stores.put(st, ha, 'grain', 900, { kind: 'harvest' }, { barley: 900 });
  Stores.put(st, hb, 'tar', 3, { kind: 'harvest' });
  Stores.put(st, hb, 'hide', 2, { kind: 'harvest' });
  for (const [p, hh] of [
    [a, ha],
    [b, hb],
  ])
    VB['sim/events'].emit(st, 'gatheringSetOut', { pawn: p, household: hh.id, until: st.t + 4 * DAY });
  const v = st.villages[0],
    O = VB['sim/occasions'],
    day = Math.floor(st.t / DAY) * DAY + DAY;
  const o = O.call(
    st,
    'meeting',
    day,
    { village: v.id, farm: null, tile: v.center, x: st.w.hx[v.center], y: st.w.hy[v.center] },
    [a, b],
    [0, 0],
    [],
  );
  for (const p of [a, b]) issue(st, { actor: p, verb: 'attend', target: o.id, source: 'pawn' });
  const goods = VB['sim/fair'].FAIR.goods;
  first(
    st,
    'swap',
    goods.flatMap((g) =>
      goods.map((t) => ({
        actor: a,
        target: b,
        args: { gives: { good: g, n: 1 }, wants: { good: t, n: 1 } },
        source: 'offer',
      })),
    ),
  );
}
{
  // three villages in a row, each beyond a day's walk of the next (tests/journeys.js), the clock set to the moving round of autumn: a head
  // sends a grown son of its house on a winter's visit to the nearest, and a grown daughter of the second village plans her own
  const { tinyWorld, tinyState } = require('./lib/tiny.js'),
    { spouseOf } = VB['sim/records'],
    { SEASON_DAYS, ASK, DAY } = VB['sim/rules'];
  const st = tinyState(
    tinyWorld(Array(9).fill('.'.repeat(210)), { seed: 7 }),
    [
      { at: [6, 4], farms: 1, sizes: [5] },
      { at: [156, 4], farms: 1, sizes: [5] },
      { at: [196, 4], farms: 1, sizes: [5] },
    ],
    { seed: 7 },
  );
  const grown = (hh, sex, years) => {
    const p = st.pawns[hh.members.find((k) => k !== hh.holder && spouseOf(st, k) === null)];
    p.sex = sex;
    p.born = st.t - (years + 0.5) * YEAR;
    p.age = years;
    return p.id;
  };
  const [man, woman] = [grown(st.households[0], 'm', 25), grown(st.households[1], 'f', 22)];
  VB['sim/wishes'].seedAsking(st);
  Heirs.refreshRoles(st);
  for (const hh of st.households) fill(st, hh, 3000);
  VB['sim/clock'].ticking(st, (2 * SEASON_DAYS + ASK.day) * DAY + 11 - st.t, () => {});
  first(st, 'sendVisit', [{ actor: st.households[0].holder, target: man, args: { village: 1 }, source: 'player' }]);
  first(
    st,
    'visit',
    [0, 2].map((v) => ({ actor: woman, target: v, source: 'player' })),
  );
}
{
  // a maker plans a round with an ordered pot it has ready (VB-2224)
  const { tinyWorld, tinyState } = require('./lib/tiny.js'),
    P = VB['sim/pottery'];
  const st = tinyState(
    tinyWorld(Array(9).fill('.'.repeat(30)), { seed: 7 }),
    [{ at: [6, 4], farms: 2, sizes: [5, 5] }],
    {
      seed: 7,
    },
  );
  const [maker, buyer] = st.households;
  for (const hh of [maker, buyer]) {
    fill(st, hh, 3000);
    P.potInUse(st, hh);
  }
  for (let i = P.potsHeld(st, maker); i < 2 + P.COOKPOT.spare; i++)
    VB['sim/stores'].put(st, maker, 'cookpot', 1, { kind: 'plot' }); // its own and spares, and one to sell
  const ask = { household: buyer.id, n: 1, made: st.t, basis: 'swap', maker: maker.id, sought: 0 };
  st.asks = { open: { cookpot: [ask] }, tally: { cookpot: { asked: 1, met: 0, lapsed: 0 } } };
  const stops = [{ household: buyer.id, pay: 'grain' }];
  first(st, 'sell', [{ actor: maker.holder, target: maker.holder, args: { stops }, source: 'player' }]);
}
{
  // a household with a worn axe sends it to its neighbour's smithy (VB-2247)
  const { tinyWorld, tinyState } = require('./lib/tiny.js');
  const st = tinyState(
    tinyWorld(Array(9).fill('.'.repeat(30)), { seed: 7 }),
    [{ at: [6, 4], farms: 2, sizes: [5, 5] }],
    { seed: 7 },
  );
  const [smith, client] = st.households;
  VB['sim/facilityrecords'].seedOn(st, st.farmsteads[smith.farmstead], 'smithy');
  VB['sim/stores'].put(st, smith, 'charcoal', 2, 'charburn');
  VB['sim/stores'].put(st, client, 'metal/iron', 1, 'smelt');
  VB['sim/toolset'].setCondition(client, 'axe', 0.6);
  first(st, 'toSmith', [{ actor: client.holder, target: client.holder, source: 'player' }]);
}
{
  // the alderman gives leave to hunt, under a culture whose rule of hunting is `leave` (VB-713)
  const { tinyWorld, tinyState } = require('./lib/tiny.js');
  const st = tinyState(tinyWorld(Array(9).fill('.'.repeat(30)), { seed: 7 }), [{ at: [6, 4], farms: 1, sizes: [5] }], {
    seed: 7,
  });
  const v = st.villages[0],
    c = st.cenv.cultures[st.cenv.settlements[v.id].culture];
  c.practices = { ...(c.practices || {}), hunting: 'leave' };
  VB['sim/membership'].setAlderman(st, v, st.households[0].holder, st.households[0].farm);
  first(st, 'grantHunt', [
    { actor: v.alderman, target: v.id, args: { households: [st.households[0].id] }, source: 'meeting' },
  ]);
}
{
  // a call at another farm of the village (VB-2093: issued here; the founders' run no longer carries one by chance)
  const { tinyWorld, tinyState } = require('./lib/tiny.js');
  const st = tinyState(
    tinyWorld(Array(9).fill('.'.repeat(30)), { seed: 7 }),
    [{ at: [6, 4], farms: 2, sizes: [5, 5] }],
    { seed: 7 },
  );
  const ids = st.households.slice(0, 2).map((hh, i) => {
    const p = st.pawns[hh.members.find((k) => st.pawns[k].role === 'child')];
    Object.assign(p, { sex: i ? 'f' : 'm', born: st.t - 25.5 * YEAR, age: 25 });
    return p.id;
  });
  Heirs.refreshRoles(st);
  assert(
    first(
      st,
      'callAt',
      [
        [ids[0], 1],
        [ids[1], 0],
      ].map(([p, h]) => ({ actor: p, target: st.households[h].farmstead, source: 'player' })),
    ),
    'a callAt is carried',
  );
}
{
  // a Decision taken (sim/decisions, verb choose): the played head grants its roofed torp to its child (sim/torpgrant; tests/torpgrant.js)
  const { tinyWorld, tinyState } = require('./lib/tiny.js');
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
  const mate = st.pawns.find((q) => q.alive && q.age >= 18 && q.sex !== st.pawns[heir].sex && q.household !== hh.id);
  st.betrothals = [st.pawns[heir].sex === 'm' ? { man: heir, woman: mate.id } : { man: mate.id, woman: heir }]; // granted to a couple
  VB['sim/player'].inhabit(st, hh.holder);
  issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'heirFarm', heir }, source: 'pawn' });
  const p = VB['sim/projects'].ownOf(st, hh.id);
  p.to = heir;
  p.open = p.steps.length - 1;
  for (const s of p.steps) if (s.wood !== undefined) s.wood = 99;
  p.steps[p.open].done = p.steps[p.open].hours - 0.1;
  VB['sim/cottageplan'].finishCottageStage(st, p);
  assert(
    first(st, 'choose', [
      { actor: hh.holder, args: { key: 'grant', args: { plan: p.id, to: heir } }, source: 'player' },
    ]),
    'a choose is carried',
  );
  // the heir moves into the torp granted by its Decision "Move to the torp" (sim/moving), which finishes the cottage (finishCottage)
  hh.grain = { barley: 2000 };
  assert(
    first(st, 'choose', [
      { actor: heir, args: { key: 'move', args: { way: 'plot', village: v.id, plot: p.plot } }, source: 'player' },
    ]) && st.households[st.pawns[heir].household].holder === heir,
    'the move is carried, and finishCottage with it',
  );
}
// a head says that hands are hired for what it builds (sim/builders)
{
  const st = runs[0];
  assert(
    first(
      st,
      'hireBuilders',
      held(st)
        .slice(0, 1)
        .map((h) => ({ actor: h.holder, target: h.id, args: { on: true }, source: 'player' })),
    ),
    'a head says to hire',
  );
  assert(
    first(
      st,
      'hireDaywork',
      held(st)
        .slice(0, 1)
        .map((h) => ({ actor: h.holder, target: h.id, args: { on: true }, source: 'player' })),
    ),
    'a head says to hire by the day (sim/daywork)',
  );
}
// a head buys what a neighbour has on the notice board, and another sells what a neighbour wants (sim/trading)
{
  const st = runs[0],
    hs = held(st).filter((h) => h.holder !== null && !st.plans.households.get(h.id)?.buy);
  for (const h of hs.slice(0, Math.ceil(hs.length / 2))) VB['sim/stores'].put(st, h, 'salt', 200, 'away');
  VB['sim/board'].countAll(st);
  const trade = (verb, rows) =>
    hs.flatMap((h) =>
      rows(h.holder).map(([target, good]) => ({ actor: h.holder, verb, target, args: { good }, source: 'player' })),
    );
  assert(
    first(
      st,
      'buyGood',
      trade('buyGood', (id) => Sim.forSale(st, id).map((x) => [x.from, x.good])),
    ),
    'a good is bought off the board',
  );
  assert(
    first(
      st,
      'sellWanted',
      trade('sellWanted', (id) =>
        Sim.wantedNear(st, id)
          .filter((x) => x.sale)
          .map((x) => [x.sale.to, x.good]),
      ),
    ),
    'and one sold to who wants it',
  );
}
// a head takes a neighbour's paid work off the notice board, and leaves it (sim/notices): the farms made rich and with grinding to do, at a working hour
{
  const st = runs[0],
    hs = held(st);
  while (st.t % 24 < 8 || st.t % 24 > 12) Sim.advance(st, 1);
  for (const h of hs) {
    const f = st.farmsteads[h.farmstead];
    fill(st, h, 20000);
    VB['sim/jobs'].post(st, `grind:board${h.id}`, 'grind', { type: 'household', id: h.id }, f.house, {
      hours: 5,
      farm: f,
    });
  }
  const offers = hs.flatMap((h) =>
    Sim.notices(st, h.holder).map((n) => ({
      actor: h.holder,
      verb: 'takeHire',
      target: n.household,
      args: { work: n.work },
      source: 'player',
    })),
  );
  assert(first(st, 'takeHire', offers), 'a job is taken off the notice board');
  assert(
    first(
      st,
      'leaveHire',
      hs.map((h) => ({ actor: h.holder, target: null, args: {}, source: 'player' })),
    ),
    'and left',
  );
}
// a head short of hands asks a neighbour's head for them (no head of the runs may be short in their 46 days: the day calls its idle
// members, Kim 11 Dec): its field ploughed, a test's post of the job
{
  const st = runs[0],
    hs = held(st).filter((h) => st.pawns[h.holder].household === h.id),
    vil = (h) => st.farmsteads[h.farmstead].village,
    A = hs.find((h) => hs.some((o) => o !== h && vil(o) === vil(h))),
    f = st.farmsteads[A.farmstead],
    fd = f.fields[0];
  fd.stage = 'stubble';
  VB['sim/jobs'].post(st, `plow:f${f.id}.${fd.id}`, 'plow', { type: 'household', id: A.id }, fd.tile, {
    field: fd,
    farm: f,
  });
  assert(
    first(
      st,
      'ask',
      hs
        .filter((h) => h !== A)
        .map((B) => ({
          actor: A.holder,
          target: B.holder,
          args: { basis: 'hands', wants: { hands: 1, hours: 4 } },
          source: 'planner',
        })),
    ),
    'an ask of hands is carried',
  );
}
// a head asks a match, its bride's head played: asked again on other terms (sim/bargain)
{
  const st = runs[0],
    made = held(st).some((h) =>
      Sim.decisions(st, h.holder).some(
        (d) =>
          d.key === 'ask' &&
          issue(st, { verb: 'choose', actor: h.holder, args: { key: 'ask', args: d.args }, source: 'player' }) ===
            true &&
          st.offers.some((o) => o.basis === 'match' && o.from === h.holder),
      ),
    );
  assert(made, 'a match asked');
  assert(
    first(
      st,
      'bargain',
      st.offers
        .filter((o) => o.basis === 'match' && !o.courted)
        .map((o) => ({ actor: o.to, target: o.id, args: { terms: { dowry: 0 } }, source: 'player' })),
    ),
    'a bargain is carried',
  );
}
// a head sets a workshop as its household's goal (sim/workshops)
assert(
  first(
    runs[0],
    'setGoal',
    held(runs[0]).map((h) => ({ actor: h.holder, args: { what: 'pottery' }, source: 'player' })),
  ),
  'a goal is set',
);
// a head has what it raises built with ironware (sim/ironware)
assert(
  first(
    runs[0],
    'fitIronware',
    held(runs[0]).map((h) => ({ actor: h.holder, target: h.id, args: { on: true }, source: 'player' })),
  ),
  'ironware is chosen',
);
{
  // clay and bog ore laid by one farm's house, which its neighbours may then order iron of
  const { makerFor } = VB['sim/commission'],
    { DEPOSIT } = VB['world/geology'],
    w = runs[0].w,
    by = runs[0].farmsteads[held(runs[0])[0].farmstead].house;
  const free = [...VB['sim/hex'].bfs(w, by, 10, VB['sim/walking'].walkable(w)).dist.keys()].filter(
    (t) => !runs[0].used.has(t) && !w.water[t],
  );
  w.deposit ??= new Uint8Array(w.biome.length);
  w.depositLeft ??= new Uint16Array(w.biome.length);
  for (const [i, kind] of ['CLAY', 'BOG_IRON'].entries()) {
    w.deposit[free[i]] = DEPOSIT[kind];
    w.depositLeft[free[i]] = 60;
  }
  for (const h of held(runs[0])) VB['sim/stores'].put(runs[0], h, 'stone/granite', 8, 'plot');
  assert(
    first(
      runs[0],
      'orderMade',
      held(runs[0]).flatMap((h) => {
        const x = makerFor(runs[0], h, 1);
        return x ? [{ actor: h.holder, target: x.from, args: { n: x.n }, source: 'player' }] : [];
      }),
    ),
    'iron is ordered made',
  );
}
assert.deepStrictEqual(failures, [], 'a cache differs from its derivation after a verb');
// Every verb is carried (VB-2051 struck the last eight). The list only shrinks: a new verb is carried here, or added to it with the reason.
const NOT_YET = [];
const missed = Object.keys(VERBS).filter((v) => !carried.has(v));
assert.deepStrictEqual(
  missed.filter((v) => !NOT_YET.includes(v)),
  [],
  'a verb neither carried nor listed in NOT_YET',
);
assert.deepStrictEqual(
  NOT_YET.filter((v) => carried.has(v) || !VERBS[v]),
  [],
  'carried now, or no longer a verb: strike it from NOT_YET',
);

// statically: no notification of a change before the write it reports, in src/
const early = [];
for (const dir of ['src/sim', 'src/world', 'src/draw']) {
  const abs = path.join(__dirname, '..', dir);
  if (!fs.existsSync(abs)) continue;
  for (const f of fs.readdirSync(abs).filter((x) => /\.(js|ts)$/.test(x)))
    early.push(...notedBefore(readSource(`${dir}/${f}`)).map((e) => `${dir}/${f}:${e}`));
}
assert.deepStrictEqual(early, [], 'a ...Changed( notification before the write it reports');
for (const [bad, src] of [
  [1, 'function f(st, t) { costChanged(st, t); st.w.dev[t] = 3; }'],
  [1, 'const g = (st, t) => { if (x) { costChanged(st, t); } w.dev[t] += 1; };'],
  [0, 'function f(st, t) { st.w.dev[t] = 3; costChanged(st, t); }'],
  [0, 'function f(st, t) { costChanged(st, t); st.w.dev[u] = 3; }'],
  [0, 'function f(st, t) { costChanged(st, t); const h = () => { st.w.dev[t] = 1; }; }'],
  [0, 'function f(st, t) { if (a) { costChanged(st, t); return; } w.dev[t] = 2; }'],
  [1, 'function f(st, t) { if (a) { costChanged(st, t); } w.dev[t] = 2; return; }'],
  [1, 'function f(st, w, t) { costChanged(st, t); setBiome(w, t, B.MEADOW); }'],
  [0, 'function f(st, w, t) { setBiome(w, t, B.MEADOW); costChanged(st, t); setOwner(st, u, null); }'],
  [0, 'function costChanged(st, t) { st.x[t] = 1; }'],
])
  assert.strictEqual(notedBefore(src).length, bad, `notedBefore on: ${src}`);
console.log(
  `caches ok: ${declared.length} declared caches (${COMPARED.length} compared), after ${Object.keys(VERBS).length - missed.length} of ` +
    `${Object.keys(VERBS).length} verbs (${natural} issued by the runs); no notification before its write`,
);
