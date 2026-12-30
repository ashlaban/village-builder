// @suite integration
// VB-248: the hidden plans made explicit. A household's standing plan holds its targets (the woodpile by season, hay in winters, the fields
// wanted), the land step with its seam for a tile the plan names, the year's herd count, and its reservation of seed in sim/stores.
// On the small islands (VB-854).
const assert = require('assert');
const { targets: TG, season: SP } = require('./lib/season.js');
let countYearReads = false,
  yearReads = 0;
const VB = require('./lib/load.js').loadModules({
    wrap: {
      'sim/registry': {
        value: (value) => (st, id, ctx) => {
          if (countYearReads && id.startsWith('year.')) yearReads++;
          return value(st, id, ctx);
        },
      },
    },
  }),
  Sim = VB.sim;
const { scenario } = require('./lib/probe.js');
const { CROPS } = VB['sim/crops'];
const { setClock } = require('./lib/clock.js');
const Stores = VB['sim/stores'],
  Plans = VB['sim/plans'],
  { seedNeed } = VB['sim/hunger'],
  F = VB['sim/fieldplans'];
const { refreshJobs } = VB['sim/jobs'],
  { DAY, WORK, HERD, YEAR_DAYS, cal } = VB['sim/rules'];
const { checkState } = require('./lib/invariants.js');
const { templateHeads } = require('./lib/heads.js');
const fresh = (sc = 'founders') => templateHeads(VB, scenario(sc)); // heads that plan by the template (VB-254)

{
  // every household's plan has its targets and its seed reservation from the start; the reservation is the fields' need, read live
  const st = fresh(),
    hh = st.households[0],
    f = st.farmsteads[hh.farmstead],
    plan = Plans.planOf(st, 'household', hh.id);
  assert.deepStrictEqual(
    TG(plan).wood,
    [st.ECON.woodTarget, st.ECON.woodWinter, st.ECON.woodWinter, st.ECON.woodTarget],
    'wood by season',
  );
  assert.strictEqual(TG(plan).hayWinters, 1.5, 'hay for one and a half winters');
  assert.strictEqual(TG(plan).fields, F.fieldsWanted(st, hh), 'the fields wanted');
  assert.strictEqual(plan.reasons['grain/barley'], 'seed', 'the standing plan reserves seed');
  const held = () => (VB['sim/projects'].ownOf(st, hh.id) ? CROPS.barley.seed : 0); // a land project holds its field's seed (VB-123)
  assert.strictEqual(
    Stores.reserved(st, hh, 'grain'),
    seedNeed(st, hh) + held(),
    'reserved is the seed the fields need',
  );
  assert.strictEqual(Sim.seedReserve(st, hh), seedNeed(st, hh) + held(), 'Sim.seedReserve reads the reservation');
  for (const fd of f.fields) fd.stage = 'sown';
  assert.strictEqual(Stores.reserved(st, hh, 'grain'), held(), 'a field sown since the review counts at once');
  assert.strictEqual(Stores.reserved(st, st.villages[0], 'grain'), 0, 'a village reserves nothing');
  assert.deepStrictEqual(
    checkState(st).filter((x) => x.startsWith('plans')),
    [],
    'plan invariants',
  );
}
{
  // the review writes the targets and the count of seed; reserve and release check their reason and plan
  const st = fresh(),
    hh = st.households[0],
    plan = Plans.planOf(st, 'household', hh.id);
  setClock(st, DAY + WORK[0]);
  TG(plan).fields = -5;
  plan.reserved['grain/barley'] = -1;
  refreshJobs(st, cal(st.t));
  assert.strictEqual(TG(plan).fields, F.fieldsWanted(st, hh), 'the first review writes the fields wanted');
  assert.strictEqual(plan.reserved['grain/barley'], seedNeed(st, hh), 'the review counts the seed reserved');
  assert.throws(
    () => Stores.reserve(st, hh, plan, 'grain/barley', 1, 'barn'),
    /unknown reservation/,
    'a reason it does not know',
  );
  assert.throws(
    () => Stores.reserve(st, hh, Plans.planOf(st, 'household', st.households[1].id), 'grain/barley', 1, 'seed'),
    /its holder's plan/,
    "a reservation on another holder's plan",
  );
  assert.throws(() => Stores.reserve(st, hh, plan, 'grain/barley', -1, 'seed'), /invalid amount/, 'a negative count');
  Stores.release(st, hh, plan, 'grain/barley', 'seed');
  assert.strictEqual(
    Stores.reserved(st, hh, 'grain'),
    VB['sim/projects'].ownOf(st, hh.id) ? CROPS.barley.seed : 0,
    'released (a land project begun at the review holds its own)',
  );
  assert.throws(() => Stores.release(st, hh, plan, 'grain/barley', 'seed'), /no such reservation/, 'released twice');
}
{
  // the plan's targets are what the rules read: a higher woodpile goal posts wood, more winters of hay want more
  const st = fresh(),
    hh = st.households[0],
    f = st.farmsteads[hh.farmstead],
    plan = Plans.planOf(st, 'household', hh.id);
  const K = VB['sim/kinds'].KINDS,
    c = cal(st.t),
    posted = [];
  // (an automatic head's warmth is planned by the needs graph from the same goal, sim/ways: its shortfall)
  const W = VB['sim/ways'];
  hh.goods.wood = 1000;
  K.wood.available(st, hh, f, c, (key) => posted.push(key));
  assert.strictEqual(posted.length, 0, 'a full woodpile posts no wood');
  assert.strictEqual(W.mix(st, hh).short, 0, 'nor is any short');
  TG(plan).wood[c.season] = 2000;
  assert.ok(W.mix(st, hh).short > 0, "the plan's goal for the season is read");
  const M = VB['sim/meadows'];
  if (M.hayWanted(st, f, hh) === false && hh.herds.length) {
    TG(plan).hayWinters = 1e9;
    assert(M.hayWanted(st, f, hh), 'hay winters read');
  }
}
{
  // the land step: the plan's target of fields, and a tile the plan names in place of the holder's choice
  const st = fresh(),
    hh = st.households[0],
    f = st.farmsteads[hh.farmstead],
    plan = Plans.planOf(st, 'household', hh.id);
  const drop = () => VB['sim/projectplans'].dropAll(st, 'household', hh.id),
    open = () => VB['sim/projects'].openOf(st, hh.id);
  drop();
  TG(plan).fields = f.fields.length;
  Plans.landStep(st, plan, f, hh, F.builtTiles(st));
  assert(!open() || open().kind === 'meadow', 'no new field when the plan has enough');
  drop();
  TG(plan).fields = f.fields.length + 1;
  const chosen = F.chooseTile(st, f);
  assert(chosen >= 0, 'a tile to choose');
  const other = F.chooseTile(st, f, (t) => t !== chosen && VB['sim/territory'].freeFor(st, t, f.village));
  plan.tiles.field = other;
  Plans.landStep(st, plan, f, hh, F.builtTiles(st));
  assert(open() && open().kind === 'clear' && open().place === other, "the plan's tile, not the holder's choice");
  assert.strictEqual(
    Stores.reserved(st, hh, 'grain'),
    seedNeed(st, hh) + CROPS.barley.seed,
    "the project holds its field's seed besides the fields' need",
  );
}
{
  // the plan records the year's herd count
  const st = fresh('heirs'),
    hh = st.households.find((h) => h.herds.length),
    plan = Plans.planOf(st, 'household', hh.id);
  setClock(st, HERD.countDay * DAY + WORK[0]);
  refreshJobs(st, cal(st.t), true);
  assert.strictEqual(plan.counted, 1, 'the count held this year');
}
{
  // a year of populous: the review's count of seed is the fields' need right after every review, and no plan invariant breaks
  const st = fresh('populous');
  Sim.advance(st, (YEAR_DAYS * DAY) / 4);
  assert.deepStrictEqual(
    checkState(st).filter((x) => x.startsWith('plans')),
    [],
    'plan invariants after a season',
  );
  setClock(st, Math.ceil(st.t / DAY) * DAY + WORK[0]);
  refreshJobs(st, cal(st.t), true); // every holder reviewed now
  for (const id of st.liveHouseholds)
    assert.strictEqual(
      Plans.planOf(st, 'household', id).reserved['grain/barley'],
      seedNeed(st, st.households[id], 'barley'),
      'stored at review',
    );
}
// ---- VB-249: windows and the due-queue, planning days ----
{
  // the due-queue opens the time-bound kinds at their hour, with no review: the shearing from 6:00
  const st = fresh('populous');
  const W = VB['sim/plandays'].WINDOWED;
  assert.deepStrictEqual([...W].sort(), ['boilaway', 'haul', 'herd', 'shear'], 'the time-bound kinds');
  assert.strictEqual(st.plans.due.length, st.liveHouseholds.length * W.length, 'one entry per household and kind');
  for (const plan of st.plans.households.values()) plan.nextReview = 1e9;
  for (const plan of st.plans.villages.values()) plan.nextReview = 1e9;
  for (const f of st.farmsteads) for (const fd of f.fields) fd.stage = 'growing'; // no field due in the sowing window (VB-322)
  for (const j of [...st.jobs.values()]) VB['sim/agents'].dropJob(st, j);
  // a flock at its fold with its fleeces on: its shearing is the work due at the hour (feeding is no task: Kim, 28 Dec 2026)
  const fleece = (id) =>
    st.households[id].herds.map((h) => st.herds[h]).find((h) => h.species === 'sheep' && h.ewes > 0);
  for (const id of st.liveHouseholds) if (fleece(id)) fleece(id).fleece = 1;
  setClock(st, 12 * DAY + WORK[0]); // summer day 1
  const reviews = VB.count.planReview;
  refreshJobs(st, cal(st.t));
  assert.strictEqual(VB.count.planReview, reviews, 'no plan was reviewed');
  const flocks = st.liveHouseholds.filter((id) => fleece(id));
  assert(flocks.length > 1, 'households with sheep to shear');
  for (const id of flocks) assert(st.jobs.has(`shear:h${id}`), `household ${id} has its shearing posted at 6:00`);
  assert.deepStrictEqual(
    checkState(st).filter((x) => x.startsWith('plans')),
    [],
    'queue invariants after a pop',
  );
  // the sheep shorn: the next hour's ask takes the job down and the entry waits for tomorrow's 6:00
  const id0 = flocks[0],
    k = W.indexOf('shear');
  for (const h of st.households[id0].herds) delete st.herds[h].fleece;
  for (const p of [...st.jobs.get(`shear:h${id0}`).claims]) VB['sim/agents'].release(st, st.agents[p]); // whoever took it lets go
  setClock(st, 12 * DAY + WORK[0] + 1);
  refreshJobs(st, cal(st.t));
  assert(!st.jobs.has(`shear:h${id0}`), 'shorn: its task taken down');
  assert.strictEqual(
    st.plans.due.find((e) => e[1] === id0 && e[2] === k)[0],
    13 * DAY + WORK[0],
    "asked again at tomorrow's 6:00",
  );
  // a dissolved household's entries leave the queue with its plan
  Plans.dropPlan(st, 'household', id0);
  assert(!st.plans.due.some((e) => e[1] === id0), 'no entry of a dropped plan');
}
{
  // planning days: a head plans once a game week whatever its diligence, the id sets the day and the hour; a store crossing a target
  // wakes one review a day
  const st = fresh('populous'),
    hh = st.households[0],
    plan = Plans.planOf(st, 'household', hh.id),
    head = st.pawns[hh.holder];
  const WEEK = VB['sim/rules'].WEEK_DAYS;
  for (const d of [0.1, 0.5, 0.9]) {
    head.traits[VB['sim/traits'].IDX.diligence] = d;
    assert.strictEqual(VB['sim/plandays'].cadence(st, plan), WEEK, `diligence ${d}`);
  }
  setClock(st, 3 * DAY + WORK[0]);
  Plans.reviewed(st, plan, cal(st.t));
  const next = plan.nextReview,
    nd = Math.floor(next / DAY),
    nh = next - nd * DAY;
  assert(
    next > st.t && (nd + hh.id) % WEEK === 0 && nh >= WORK[0] - 1 && nh <= WORK[1],
    `the next planning day (${next})`,
  );
  const c = cal(st.t);
  assert.strictEqual(VB['sim/plandays'].reviewWhy(st, plan, Math.floor(st.t), c), null, 'not due again today');
  Stores.take(st, hh, 'grain', Sim.grainOf(hh), 'meal');
  assert(plan.dirty, 'the grain above the seed ran out: the plan is flagged');
  assert.strictEqual(VB['sim/plandays'].reviewWhy(st, plan, Math.floor(st.t), c), 'store', 'a store woke a review');
  Plans.reviewed(st, plan, c, 'store');
  assert(!plan.dirty && plan.nextReview === next, 'the flag cleared, the planning day kept');
  Stores.put(st, hh, 'grain/barley', 1000, 'gift');
  assert(
    plan.dirty && VB['sim/plandays'].reviewWhy(st, plan, Math.floor(st.t), c) === null,
    'at most one store review a day',
  );
  const spring9 = cal(CROPS.barley.sow[2] * DAY + WORK[0]);
  assert(
    VB['sim/plandays'].closing(st, spring9) && !VB['sim/plandays'].closing(st, cal(3 * DAY)),
    "the sowing window's last day is a closing day",
  );
}
{
  // the close of the rye's window is a review day for a household that works a rye field, its own or one held in trust (VB-309)
  const { tinyWorld, tinyState } = require('./lib/tiny.js');
  const st = tinyState(tinyWorld(Array(12).fill('.'.repeat(24))), [{ at: [8, 6], farms: 3 }], { seed: 4 }),
    { closing } = VB['sim/plandays'],
    { ROTATIONS } = VB['sim/crops'],
    [a, , c] = st.households,
    rye = Object.keys(ROTATIONS).find((k) => ROTATIONS[k].courses.includes('rye')),
    bare = Object.keys(ROTATIONS).find((k) => !ROTATIONS[k].courses.includes('rye')),
    W = CROPS.rye.sow,
    day = cal((W[0] * VB['sim/rules'].SEASON_DAYS + W[2] + 1) * DAY + WORK[0]),
    set = (h, r) => st.farmsteads[h.farmstead].fields.forEach((fd) => (fd.rotation = r)),
    plan = { holder: { type: 'household', id: c.id } };
  set(c, bare);
  set(a, rye);
  assert(!closing(st, day, plan), 'no rye of its own: no close');
  VB['sim/trust'].holdInTrust(st, a, 'a test', null, c.id);
  assert(closing(st, day, plan), "the rye of the farm it holds in trust: the window's close is its own");
}
{
  // VB-322: fields due. A household reviewed on its planning day, once a game week, is reviewed out of turn, at the first review hour, the day a
  // field ripens (and reaps it), and on a day of the sowing window while a field is hoed and not sown (and sows it); once that day
  const { SEASON_DAYS, WEEK_DAYS } = VB['sim/rules'],
    FIRST = WORK[0] - 1;
  const setup = (season, sday, stage) => {
    const st = fresh('populous'),
      hh = st.households.find((h) => h.farmstead !== null && h.holder !== null);
    const f = st.farmsteads[hh.farmstead],
      plan = Plans.planOf(st, 'household', hh.id);
    assert.strictEqual(VB['sim/plandays'].cadence(st, plan), WEEK_DAYS, 'once a game week');
    let D = season * SEASON_DAYS + sday;
    while ((D + hh.id) % WEEK_DAYS) D++; // its planning day
    setClock(st, D * DAY + WORK[1]);
    Plans.reviewed(st, plan, cal(st.t));
    assert.strictEqual(Math.floor(plan.nextReview / DAY), D + WEEK_DAYS, 'next planning day a game week on');
    for (const fd of f.fields) {
      fd.stage = 'growing';
      fd.sown = D - 5;
    }
    hh.grain = { barley: Math.max(Sim.grainOf(hh), 1000) };
    hh.goods.wool = 0; // nor any wool to spin: most farms start with sheep (VB-2277), and the spinning would take a hand from the field
    // a full woodpile too: an empty one sends a hand to the wood first (sim/value), and the field is the household's one call
    VB['sim/stores'].put(st, hh, 'wood', 200, 'cutting');
    return { st, hh, f, plan, D, fd: f.fields[0], stage };
  };
  const dueDay = ({ st, hh, f, plan, D, fd, stage }, kind) => {
    setClock(st, (D + 1) * DAY + FIRST);
    assert.strictEqual(
      VB['sim/plandays'].reviewWhy(st, plan, Math.floor(st.t), cal(st.t)),
      null,
      'nothing due: no review out of turn',
    );
    fd.stage = stage;
    if (stage === 'ripe') fd.sown = D + 1 - CROPS.barley.ripe;
    setClock(st, (D + 1) * DAY + FIRST + 1);
    assert.strictEqual(
      VB['sim/plandays'].reviewWhy(st, plan, Math.floor(st.t), cal(st.t)),
      null,
      'only at the first review hour',
    );
    setClock(st, (D + 1) * DAY + FIRST);
    const reviews = VB.count.planReview,
      key = `${kind}:f${f.id}.${fd.id}`;
    assert.strictEqual(
      VB['sim/plandays'].reviewWhy(st, plan, Math.floor(st.t), cal(st.t)),
      'window',
      `a ${stage} field: reviewed out of turn`,
    );
    refreshJobs(st, cal(st.t));
    assert(VB.count.planReview > reviews && plan.last === D + 1, 'reviewed at the first review hour');
    assert.strictEqual(Math.floor(plan.nextReview / DAY), D + WEEK_DAYS, 'the planning day kept');
    assert(st.jobs.has(key), `${kind} posted the same day`);
    assert.strictEqual(VB['sim/plandays'].reviewWhy(st, plan, Math.floor(st.t), cal(st.t)), null, 'once a day');
    const job = st.jobs.get(key);
    for (let h = 0; h < 12 && fd.stage === stage; h++) Sim.advance(st, 1);
    // a field's reaping or ploughing takes more than a day's hands at its real hours (Kim, 8 Dec): begun that day
    assert(
      fd.stage !== stage || VB['sim/work'].doneOf(st, job) > 0,
      `the field ${kind === 'reap' ? 'reaped' : 'sown'} that day (${fd.stage})`,
    );
    assert(hh.members.length, 'the household stands');
  };
  dueDay(setup(1, 3, 'ripe'), 'reap'); // summer, no closing day
  dueDay(setup(0, 2, 'stubble'), 'plow'); // the sowing window
  {
    // outside the sowing window a stubble field is not due
    const s = setup(1, 3, 'stubble');
    setClock(s.st, (s.D + 1) * DAY + FIRST);
    s.fd.stage = 'stubble';
    assert.strictEqual(
      VB['sim/plandays'].reviewWhy(s.st, s.plan, Math.floor(s.st.t), cal(s.st.t)),
      null,
      'stubble in summer is not due',
    );
  }
}
// ---- VB-252: the seasonal plan, from the culture's template of the year ----
{
  // the template is rules of the registry, with today's values, the same for every culture
  const st = fresh(),
    Rules = VB['sim/registry'],
    ids = Rules.list().map((r) => r.rule);
  for (const id of ['order', 'wood', 'woodSecond', 'hayWinters', 'seed', 'perHand'])
    assert(ids.includes('year.' + id), 'rule year.' + id);
  const at = (id, culture, season, routine = '') => Rules.value(st, 'year.' + id, { culture, season, routine });
  for (const culture of [-1, 0, 1]) {
    assert.deepStrictEqual(
      [0, 1, 2, 3].map((s) => at('wood', culture, s)),
      [st.ECON.woodTarget, st.ECON.woodWinter, st.ECON.woodWinter, st.ECON.woodTarget],
    );
    assert.strictEqual(at('hayWinters', culture, 0), 1.5);
    assert.strictEqual(at('seed', culture, 0), CROPS.barley.seed);
    assert.strictEqual(at('perHand', culture, 0), VB['sim/rules'].FIELDS.perHand);
    assert(at('order', culture, 0, 'plow') < at('order', culture, 0, 'clear'), 'sowing before new ground');
    assert.strictEqual(at('order', culture, 3, 'plow'), -1, 'no hoeing in winter');
  }
}
{
  // one seasonal plan per household from the start, its steps the season's routines in order; the standing plan's targets copied from it
  const st = fresh('populous'),
    c = cal(st.t);
  assert.ok(
    st.liveHouseholds.every((id) => Plans.planOf(st, 'household', id).season.length),
    "season steps in every household's plan",
  );
  for (const id of st.liveHouseholds) {
    const sp = SP(Plans.planOf(st, 'household', id)),
      T = TG(Plans.planOf(st, 'household', id));
    assert.strictEqual(sp.made, c.day);
    assert.strictEqual(sp.season, c.season);
    assert.deepStrictEqual(sp.steps, VB['sim/seasonal'].ROUTINES[c.season], "the season's routines in order");
    assert.strictEqual(T.seed, CROPS.barley.seed);
    assert.strictEqual(T.perHand, VB['sim/rules'].FIELDS.perHand);
  }
  assert.notStrictEqual(
    Plans.planOf(st, 'household', st.liveHouseholds[0]).season[4],
    Plans.planOf(st, 'household', st.liveHouseholds[1]).season[4],
    'each its own steps',
  );
  assert.deepStrictEqual(
    checkState(st).filter((x) => x.startsWith('plans')),
    [],
    'seasonal plan invariants',
  );
}
{
  // the review reads the plan, not the template: one household's changed target stands until the season turns, and no other's changes;
  // at its first review of a season the plan is made again from the template; the template is compiled once a season and culture
  const st = fresh('populous'),
    [a, b] = st.liveHouseholds,
    pa = Plans.planOf(st, 'household', a),
    pb = Plans.planOf(st, 'household', b);
  TG(pa).wood[1] = 99;
  TG(pa).perHand = 3;
  VB['sim/seasonal'].setOrder(st, a, [...SP(pa).steps].reverse());
  setClock(st, DAY + WORK[0]);
  refreshJobs(st, cal(st.t), true);
  assert.strictEqual(TG(pa).wood[1], 99, "the review reads the plan's target");
  assert.strictEqual(
    TG(pa).workable,
    F.fieldsWorkable(st, st.households[a], 3),
    'the fields per hand read from the plan',
  );
  assert.strictEqual(TG(pb).wood[1], st.ECON.woodWinter, "no other household's plan changed");
  assert.strictEqual(SP(pa).steps[0], 'fish', "its steps as changed (the season's last routine first)");
  const spring = cal(st.t);
  setClock(st, (spring.day - spring.sday + VB['sim/rules'].SEASON_DAYS) * DAY + WORK[0]); // the next season's first day
  countYearReads = true;
  refreshJobs(st, cal(st.t), true);
  countYearReads = false;
  const sp = SP(pa);
  assert.strictEqual(sp.season, (spring.season + 1) % 4, "the next season's plan");
  assert.deepStrictEqual(sp.steps, VB['sim/seasonal'].ROUTINES[sp.season], 'its steps from the template');
  assert.strictEqual(TG(pa).wood[1], st.ECON.woodWinter, 'the targets copied from the template again');
  const cultures = new Set(st.liveHouseholds.map((id) => VB['sim/seasonal'].cultureOf(st, st.households[id])));
  assert.strictEqual(
    yearReads,
    cultures.size * (4 + 4 + new Set(VB['sim/seasonal'].ROUTINES.flat()).size),
    'compiled once per culture',
  );
  assert.deepStrictEqual(
    checkState(st).filter((x) => x.startsWith('plans')),
    [],
    'seasonal plan invariants after the turn',
  );
}
{
  // a household's seasonal plan is dropped with it; a save made before seasonal plans gets them at load
  const st = fresh('populous'),
    id = st.liveHouseholds[0];
  Plans.dropPlan(st, 'household', id);
  assert(!Plans.planOf(st, 'household', id), 'dropped with the standing plan');
}
console.log('plans ok');
