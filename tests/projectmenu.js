// @suite integration
// VB-255 (design.md section 7, How a holder chooses: projects): a head with a surplus takes one project from a menu weighed by its values,
// and drops it when the surplus is gone a whole season; a storehouse halves the grain the farm loses to spoilage, a barn the barn hay (VB-1898,
// the barn kept both before), the menu weighing each by what it saves. On a tiny
// village.
const aged = require('./lib/aged.js');
const assert = require('assert');
const { targets: TG, season: SP } = require('./lib/season.js');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const A = VB['sim/projectmenu'],
  P = VB['sim/plans'],
  Projects = VB['sim/projects'],
  Stores = VB['sim/stores'],
  Traits = VB['sim/traits'];
const { spoilGrain } = VB['sim/hunger'],
  { spoilHay } = VB['sim/byre'],
  { issue } = VB['sim/commands'];
const { DAY, SEASON_DAYS, HERD, WORK, BUILD, cal } = VB['sim/rules'];
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { checkState } = require('./lib/invariants.js');
const rows = Array.from({ length: 14 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFFFFFF' : '....................'));
const make = () => tinyState(tinyWorld(rows), [{ at: [9, 8], farms: 2, sizes: [5, 4] }], { seed: 8, herds: true });
const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

// a storehouse halves the grain lost to spoilage (BUILD.storehouse.loss), a barn takes the hay lost to BUILD.barn.loss of it, each its own only
{
  const st = make(),
    hh = st.households[0],
    f = st.farmsteads[hh.farmstead];
  VB['sim/facilityrecords'].raze(st, f, 'storehouse'); // VB-1898: a seeded farm has both; this one is made without
  VB['sim/facilityrecords'].raze(st, f, 'barn');
  Stores.put(st, hh, Stores.grainGood('barley'), 3000, 'harvest');
  hh.goods.hay = 40;
  const lose = () => {
    const g = Stores.grainOf(hh),
      h = hh.goods.hay;
    spoilGrain(st, hh);
    spoilHay(st, hh);
    const out = [g - Stores.grainOf(hh), h - hh.goods.hay];
    Stores.put(st, hh, Stores.grainGood('barley'), out[0], 'harvest');
    hh.goods.hay = h;
    return out;
  };
  const [g0, h0] = lose();
  assert.ok(g0 > 0 && h0 > 0, 'grain and hay spoil without a barn');
  VB['sim/facilityrecords'].seedOn(st, f, 'barn');
  const [g1, h1] = lose();
  assert.ok(near(g1, g0, 1e-6), `grain lost with a barn ${g1} is as without, ${g0}`);
  assert.ok(near(h1, h0 * BUILD.barn.loss, 1e-9), `hay lost with a barn ${h1} is its share of ${h0}`);
  VB['sim/facilityrecords'].seedOn(st, f, 'storehouse');
  const [g2, h2] = lose();
  assert.ok(near(g2, g0 * BUILD.storehouse.loss, 1e-6), `grain lost with a storehouse ${g2} is half of ${g0}`);
  assert.ok(near(h2, h1, 1e-9), `the hay as with the barn alone: ${h2}`);
  assert.deepStrictEqual(checkState(st), [], 'invariants with a barn');
}

// the idle share of the last season, from the hours the household's hands worked (household.workHours, counted by sim/agents)
{
  const st = make();
  Sim.advance(st, 3 * DAY);
  const hh = st.households[0],
    c = cal(st.t),
    key = c.year * 4 + c.season;
  assert.ok(
    hh.workHours && hh.workHours[0] === key && hh.workHours[1] > 0,
    `the hands' work is counted: ${JSON.stringify(hh.workHours)}`,
  );
  let hands = 0;
  for (const id of hh.members) {
    const p = st.pawns[id];
    if (p.alive && !p.retired && p.age >= 14 && p.age < 60) hands++;
  }
  const full = hands * (WORK[1] - WORK[0]) * SEASON_DAYS;
  hh.workHours = [key, 5, full / 2]; // lint-allow: owner the test sets the count
  assert.ok(near(A.idleShare(st, hh, c), 0.5), 'half the last season idle');
  hh.workHours = [key - 1, full / 4, 0]; // lint-allow: owner the season turned with no work counted since
  assert.ok(near(A.idleShare(st, hh, c), 0.75), 'read across the season turn');
  hh.workHours = [key - 2, full, 0]; // lint-allow: owner
  assert.strictEqual(A.idleShare(st, hh, c), 1, 'no work counted last season');
}

// to the first review after the autumn count, with a household set to a surplus: stores well over 1.5 years, its targets met, idle
function surplusState() {
  const st = make();
  for (const f of st.farmsteads) VB['sim/facilityrecords'].raze(st, f, 'barn'); // VB-1898: a seeded farm has its barn; these are made without, their storehouse standing
  for (const v of st.villages) v.crowded = 1; // no plot asked of the village meanwhile (land is asked when asked, Kim 9 Dec 2026)
  const c0 = cal(st.t);
  Sim.advance(st, ((HERD.countDay + 1 - c0.doy + 48) % 48) * DAY);
  const hh = st.households[0],
    f = st.farmsteads[hh.farmstead],
    plan = st.plans.households.get(hh.id),
    c = cal(st.t);
  for (const p of [...Projects.projectsOf(st, 'household', hh.id)]) VB['sim/projectplans'].drop(st, p);
  Stores.put(st, hh, Stores.grainGood('barley'), 5000, 'harvest');
  Stores.put(st, hh, 'wood', 200, 'firewood');
  hh.goods.hay = TG(plan).hayWinters * VB['sim/herds'].winterNeed(st, hh) + 5;
  TG(plan).fields = f.fields.length; // lint-allow: owner the test meets the fields' target
  TG(plan).workable = f.fields.length + 2; // lint-allow: owner and gives hands for more
  hh.workHours = [c.year * 4 + c.season, 0, 0]; // lint-allow: owner idle all the last season
  delete plan.aim; // lint-allow: owner no look at the surplus yet
  const v = st.villages[f.village]; // its alderman, who gives a torp leave (sim/torp)
  // the test seats the household's own head as alderman, who gives himself leave: another head's leave turns on his opinion, and the
  // opinions a year of play leaves are an outcome (a cow bought rather than given moves them: sim/credit, 13 Dec 2026)
  v.alderman = hh.holder; // lint-allow: owner the test seats an alderman
  VB['sim/graph'].single(st, 'alderman', v.id, v.alderman);
  betrothKids(st, hh);
  return { st, hh, f, plan, c };
}
// the grown children at home betrothed, each to an outsider: a head begins a torp for a child once betrothed (Kim, 14 Dec 2026)
function betrothKids(st, hh) {
  const used = new Set();
  st.betrothals = [];
  for (const id of VB['sim/records'].childrenOf(st, hh.holder)) {
    const k = st.pawns[id];
    if (!k.alive || k.household !== hh.id || k.age < 14) continue;
    const m = st.pawns.find(
      (q) => q.alive && q.age >= 18 && q.sex !== k.sex && q.household !== hh.id && !used.has(q.id),
    );
    if (!m) continue;
    used.add(m.id);
    st.betrothals.push(
      k.sex === 'm'
        ? { man: id, woman: m.id, home: hh.id, terms: {}, courted: false, since: st.t }
        : { man: m.id, woman: id, home: hh.id, terms: {}, courted: false, since: st.t },
    );
  }
}
{
  const { st, hh, f, plan, c } = surplusState();
  const s = A.surplusOf(st, plan, hh, f, c);
  assert.deepStrictEqual(s, { met: true, food: true, idle: true, all: true }, 'a surplus');
  // with nothing to grind it by, grain feeds less, the seed held back too: a ration above the years of food kept is spare
  {
    const { grain, quern } = hh,
      { meals } = hh.goods,
      { foodSum, grainWorth, FOOD_LASTING } = VB['sim/foodneed'];
    hh.quern = null; // lint-allow: owner a constructed state
    const seed = Stores.reserved(st, hh, 'grain'),
      need = VB['sim/spare'].SPARE.buildYears * VB['sim/rules'].YEAR_DAYS * VB['sim/hunger'].dailyNeed(st, hh),
      food = (over) => {
        hh.goods.meals = 0; // lint-allow: owner a constructed state
        hh.goods.meals = need + seed * grainWorth(st, hh) + over - foodSum(st, hh, FOOD_LASTING); // lint-allow: owner as above
        assert.ok(hh.goods.meals > 0);
        return A.surplusOf(st, plan, hh, f, c).food;
      };
    hh.grain = { barley: seed }; // lint-allow: owner a constructed state
    assert.ok(seed > 5 && grainWorth(st, hh) < 1, `${seed} held back, ${grainWorth(st, hh)} a unit`);
    assert.deepStrictEqual([food(1), food(-1)], [true, false], 'food to spare, and not');
    Object.assign(hh, { grain, quern });
    hh.goods.meals = meals; // lint-allow: owner as it was
  }
  const ambition = 0.6;
  st.pawns[hh.holder].traits[Traits.IDX.ambition] = ambition; // lint-allow: owner the test sets the head's lean
  const withHeir = A.menu(st, plan, hh, f).map((o) => o.what);
  assert.ok(
    withHeir.includes('heir') && !withHeir.includes('barn'),
    `no barn while an heir waits for a farm (Kim, 7 Dec 2026): ${withHeir}`,
  );
  // no grown child at home, while the head reads its menu and takes a project (the roles and the asking stay the grown children's)
  const was = hh.members.filter((id) => id !== hh.holder).map((id) => [id, st.pawns[id].born, st.pawns[id].age]);
  for (const [id] of was) aged(st, st.pawns[id], Math.min(st.pawns[id].age, 10));
  const menu = A.menu(st, plan, hh, f),
    by = Object.fromEntries(menu.map((o) => [o.what, o]));
  assert.ok(by.field && by.barn, `field and barn open: ${menu.map((o) => o.what)}`);
  assert.ok(near(by.field.weight, 1 + ambition), 'the field leans by ambition');
  // a hay meadow only for the animals' hay, never for the surplus alone (Kim, 30 Dec 2026)
  const M = VB['sim/meadows'];
  assert.ok(M.pickMeadow(st, f, hh) >= 0 && f.meadows.length < M.MEADOW_MAX, 'there is ground for another meadow');
  assert.ok(
    !menu.some((o) => M.meadowWhy(st, f, hh, o.tile ?? -1) === null && o.what !== 'field'),
    'yet none is offered',
  );
  const saved = VB['sim/byre'].hayLoss(st, hh) * VB['sim/rules'].YEAR_DAYS * (1 - BUILD.barn.loss);
  assert.ok(
    near(
      by.barn.weight,
      Math.min(A.MENU.outbuilding, saved / (A.MENU.keep * BUILD.barn.hours.reduce((a, h) => a + h, 0))),
    ),
    `the barn by the hay it saves: ${by.barn.weight}`,
  );
  assert.ok(!by.storehouse, 'no storehouse where one stands');
  // one draw from the stream plans over the weights: at its least the first option, at its most the last
  st.rng.plans.fix = 0;
  assert.strictEqual(A.choose(st, menu).what, menu[0].what);
  st.rng.plans.fix = 0.999999;
  assert.strictEqual(A.choose(st, menu).what, menu[menu.length - 1].what);
  const total = menu.reduce((a, o) => a + o.weight, 0);
  st.rng.plans.fix = (menu[0].weight + 1e-6) / total;
  assert.strictEqual(A.choose(st, menu).what, menu[1].what, 'the second once the draw passes the first weight');
  delete st.rng.plans.fix;
  // the review takes the project the draw names (the barn: the draw at its most), and tells it
  st.rng.plans.fix = 0.999999;
  const n = st.record.length;
  P.reviewed(st, plan, c);
  delete st.rng.plans.fix;
  for (const [id, born, age] of was) Object.assign(st.pawns[id], { born, age }); // lint-allow: owner the test's write undone
  const p = Projects.ownOf(st, hh.id);
  assert.ok(p && p.what === 'barn', 'the head takes the barn');
  assert.deepStrictEqual(
    p.steps.map((x) => x.kind),
    ['barnbase', 'barnwalls', 'barnroof'],
  );
  assert.strictEqual(p.steps[1].timber, BUILD.barn.timber, 'its walls wait for their timber');
  assert.ok(plan.aim.project === p.id && plan.aim.what === 'barn' && plan.aim.year === c.year && plan.aim.surplus);
  const told = st.record.slice(n).find((e) => typeof e === 'object' && e.kind === 'projectTaken' && !e.self);
  assert.ok(
    told && told.pawn === hh.holder && told.household === hh.id && told.farm === f.id,
    'taking it is told of the head and household',
  );
  assert.ok(
    st.pawns[hh.holder].events.some((at) => st.record[at].kind === 'projectTaken'),
    "and is in the head's own events",
  );
  assert.deepStrictEqual(checkState(st), [], 'invariants with a project taken');
  // at most once a year: a second review takes nothing more
  P.reviewed(st, plan, c);
  assert.strictEqual(Projects.projectsOf(st, 'household', hh.id).length, 1, 'one project at a time');
  // built: the three stages done, the walls once their timber lies there; the farm has its barn, and its finish is told
  const K = VB['sim/kinds'].KINDS;
  for (const kind of ['barnbase', 'barnwalls', 'barnroof']) {
    const s0 = p.steps[p.open];
    assert.strictEqual(s0.kind, kind);
    if (s0.timber) s0.wood = s0.timber; // lint-allow: owner the timber carried to the site
    K[kind].done(st, { kind, site: f.house, farm: f, owner: { type: 'household', id: hh.id } }, st.households[1]); // ended by a neighbour's hand
  }
  assert.ok(
    VB['sim/facilityrecords'].standing(st, f, 'barn') &&
      VB['sim/facilityrecords'].standing(st, f, 'barn').built === st.t,
    'the barn stands',
  );
  assert.strictEqual(Projects.ownOf(st, hh.id), null, 'the project is finished');
  assert.ok(
    st.record.some(
      (e) => typeof e === 'object' && e.kind === 'projectDone' && e.pawn === hh.holder && e.household === hh.id,
    ),
  );
  assert.ok(plan.aim.project === null && plan.aim.again, 'the head looks again at its next review');
  assert.deepStrictEqual(checkState(st), [], 'invariants with a barn built');
  assert.ok(
    issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'barn' }, source: 'pawn' }) !== true,
    'one barn a farm',
  );
}

// a save with a meadow taken from the menu, which offered one until VB-2461: the meadow goes on, no aim holds it
{
  const { st, hh, f, plan } = surplusState(),
    tile = VB['sim/meadows'].pickMeadow(st, f, hh);
  assert.ok(
    issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'meadow', tile }, source: 'pawn' }) ===
      true,
  );
  const p = Projects.ownOf(st, hh.id);
  plan.aim = {
    year: 1,
    season: 6,
    surplus: true,
    again: false,
    project: p.id,
    what: 'claim',
    since: st.t,
    shortSince: null,
  }; // lint-allow: owner as an older save holds it
  for (const m of VB.MIGRATIONS) if (m.at === 133) m.fn(st, {});
  assert.strictEqual(plan.aim.project, null);
  assert.strictEqual(Projects.ownOf(st, hh.id), p, 'the meadow goes on');
  assert.deepStrictEqual(checkState(st), [], 'invariants after the load');
}

// dropped, with its reservations released, once the surplus has been gone a whole season
{
  const { st, hh, f, plan, c } = surplusState();
  st.rng.plans.fix = 0; // the first option: a field, which holds its seed
  P.reviewed(st, plan, c);
  delete st.rng.plans.fix;
  const p = Projects.ownOf(st, hh.id);
  assert.ok(p && p.what === 'field', 'the head takes a field');
  Stores.take(st, hh, Stores.grainGood('barley'), Stores.grainOf(hh) - 1, 'harvest'); // the store gone
  P.reviewed(st, plan, c);
  assert.strictEqual(plan.aim.shortSince, st.t, 'the shortfall is noted');
  assert.ok(Projects.ownOf(st, hh.id), 'kept while it is short less than a season');
  plan.aim.shortSince = st.t - SEASON_DAYS * DAY; // lint-allow: owner a season since
  const n = st.record.length;
  P.reviewed(st, plan, c);
  assert.strictEqual(Projects.ownOf(st, hh.id), null, 'dropped');
  assert.deepStrictEqual(Object.keys(p.reserved), [], 'its reservations released');
  assert.strictEqual(
    (st.claims.get(p.steps[0].place) || []).filter((x) => x.by.type === 'household' && x.by.id === hh.id).length,
    0,
    'its stake dropped',
  );
  assert.ok(
    st.record.slice(n).some((e) => typeof e === 'object' && e.kind === 'projectDropped' && e.pawn === hh.holder),
  );
  assert.strictEqual(plan.aim.project, null);
  assert.deepStrictEqual(checkState(st), [], 'invariants after the drop');
}

// a look each season (Kim, 27 Dec 2026): a head that found no surplus in autumn looks again in winter, once
{
  const { st, hh, f, plan, c } = surplusState(),
    hay = hh.goods.hay,
    winter = { ...c, doy: 36, season: 3, sday: 0, day: c.day + 36 - c.doy };
  hh.goods.hay = 0; // short of hay: no surplus
  P.reviewed(st, plan, c);
  assert.ok(!plan.aim.surplus && Projects.ownOf(st, hh.id) === null, 'none in autumn');
  hh.goods.hay = hay;
  P.reviewed(st, plan, c);
  assert.strictEqual(Projects.ownOf(st, hh.id), null, 'no second look in the season');
  st.rng.plans.fix = 0; // the first option: a field
  P.reviewed(st, plan, winter);
  delete st.rng.plans.fix;
  assert.ok(plan.aim.surplus && Projects.ownOf(st, hh.id), 'a project taken in winter');
}
// ... its food and hay judged by what should be left of autumn's by then
{
  const { st, hh, f, plan, c } = surplusState(),
    need = VB['sim/hunger'].dailyNeed(st, hh),
    asks = (x) => A.surplusOf(st, plan, hh, f, x),
    at = (doy) => ({ ...c, doy, season: Math.floor(doy / SEASON_DAYS), sday: doy % SEASON_DAYS });
  // food to a half day over what autumn asks
  const over = VB['sim/spare'].margin(st, hh, 'build') - need / 2;
  Stores.take(st, hh, Stores.grainGood('barley'), over / VB['sim/foodneed'].grainWorth(st, hh), 'harvest');
  assert.ok(asks(c).food, 'enough in autumn');
  Stores.take(st, hh, Stores.grainGood('barley'), (10 * need) / VB['sim/foodneed'].grainWorth(st, hh), 'harvest');
  assert.ok(!asks(c).food, 'ten days short in autumn');
  assert.ok(!asks(at(37)).food, 'and six days on, ten days eaten');
  assert.ok(asks(at(42)).food, 'as much as is left of it eleven days on');
  assert.ok(asks(at(6)).food, 'and in spring');
  // hay: the whole target in autumn, less the stall days fed in winter, none asked before the mowing
  assert.ok(asks(c).met);
  hh.goods.hay *= 0.7;
  assert.ok(!asks(c).met, 'short of hay in autumn');
  assert.ok(asks(at(47)).met, 'fed out by the end of winter');
  hh.goods.hay = 0;
  assert.ok(!asks(at(47)).met && asks(at(14)).met, 'none asked in summer');
}

// no surplus, no project: a household whose hands were busy takes none
{
  const { st, hh, f, plan, c } = surplusState();
  let hands = 0;
  for (const id of hh.members) {
    const q = st.pawns[id];
    if (q.alive && !q.retired && q.age >= 14 && q.age < 60) hands++;
  }
  hh.workHours = [c.year * 4 + c.season, 0, hands * (WORK[1] - WORK[0]) * SEASON_DAYS * 0.8]; // lint-allow: owner busy four fifths
  assert.strictEqual(A.surplusOf(st, plan, hh, f, c).idle, false);
  // grain enough to hire hands opens the menu to the heir's farm alone (Kim, 13 Dec 2026: an ambitious head hires to get it done)
  assert.strictEqual(VB['sim/hands'].canHire(st, hh), true);
  P.reviewed(st, plan, c);
  const p = Projects.ownOf(st, hh.id);
  assert.ok(p === null || p.what === 'plot', `busy hands with grain to hire: only the heir's farm (${p && p.what})`);
  assert.strictEqual(plan.aim.surplus, false);
}
// ... and without grain to hire with, none
{
  const { st, hh, f, plan, c } = surplusState();
  let hands = 0;
  for (const id of hh.members) {
    const q = st.pawns[id];
    if (q.alive && !q.retired && q.age >= 14 && q.age < 60) hands++;
  }
  hh.workHours = [c.year * 4 + c.season, 0, hands * (WORK[1] - WORK[0]) * SEASON_DAYS * 0.8]; // lint-allow: owner busy four fifths
  // grain only a little beyond the floor and what a head keeps before it hires: not a season of hands' wages
  const keep =
    VB['sim/hunger'].floorOf(st, hh) +
    VB['sim/spare'].SPARE.hireYears * VB['sim/fieldplans'].yearlyRations(st, hh) +
    20;
  Stores.take(st, hh, 'grain', Stores.grainOf(hh) - keep, 'spoilage');
  assert.strictEqual(VB['sim/hands'].canHire(st, hh), false);
  P.reviewed(st, plan, c);
  assert.strictEqual(Projects.ownOf(st, hh.id), null, 'no project without idle hands or grain to hire');
}

// a child's farm is begun a year before it is of age, promised in marriage or not; before that only for one betrothed (Kim, 27 Dec 2026)
{
  const { st, hh } = surplusState(),
    kids = VB['sim/records'].childrenOf(st, hh.holder).filter((id) => st.pawns[id].household === hh.id),
    all = (years) => kids.forEach((id) => aged(st, st.pawns[id], years)),
    ready = VB['sim/ages'].AGES.adult - A.MENU.ahead;
  all(ready - 0.5);
  assert.ok(A.heirOf(st, hh) !== null, 'betrothed: an heir for a torp');
  st.betrothals = [];
  assert.strictEqual(A.heirOf(st, hh), null, 'unpromised and too young: none yet');
  all(ready + 0.1);
  assert.ok(A.heirOf(st, hh) !== null, 'shortly before it is of age: its farm may begin');
}

// a member betrothed on the promise of a torp (Kim, 8 Dec 2026): its farm is the one project offered
{
  const { st, hh, f, plan } = surplusState();
  const heir = A.heirOf(st, hh);
  assert.ok(heir !== null, 'an adult heir at home past the first');
  const bride = st.pawns.find((p) => p.alive && p.sex === 'f' && p.household !== hh.id);
  st.betrothals = [{ man: heir, woman: bride.id, home: hh.id, terms: {}, courted: false, since: st.t, promise: heir }];
  const m = A.menu(st, plan, hh, f);
  assert.deepStrictEqual(
    m.map((o) => [o.what, o.heir]),
    [['heir', heir]],
    `only the promised farm is offered: ${JSON.stringify(m)}`,
  );
  st.betrothals = [];
}

// the heir's farm: it weighs MENU.heirs, and leans by generosity; begun, it is the household's plot
{
  const { st, hh, f, plan } = surplusState();
  const heir = A.heirOf(st, hh);
  assert.ok(heir !== null, 'an adult heir at home past the first');
  {
    st.pawns[hh.holder].traits[Traits.IDX.generosity] = 0.5; // lint-allow: owner
    const all = A.menu(st, plan, hh, f),
      o = all.find((x) => x.what === 'heir');
    assert.ok(o, "the heir's farm is open");
    assert.ok(
      !all.some((x) => x.what === 'storehouse' || x.what === 'barn'),
      `no storehouse nor barn while an heir waits for a farm (Kim, 7 Dec 2026): ${all.map((x) => x.what)}`,
    );
    {
      // generosity 1.5 x ambition (1 + trait) x the children who will need a farm (Kim, 13 Dec 2026: trait and situation)
      const amb = 1 + Traits.of(st, hh.holder, 'ambition'),
        kids = Math.max(1, A.waitingChildren(st, hh));
      assert.ok(near(o.weight, 2 * 1.5 * amb * kids), `the heir's farm weighs ${o.weight}`);
      assert.strictEqual(
        issue(st, {
          actor: hh.holder,
          verb: 'project',
          target: hh.id,
          args: { what: 'heirFarm', heir },
          source: 'pawn',
        }),
        true,
      );
      const p = Projects.ownOf(st, hh.id);
      assert.ok(
        p && p.what === 'plot' && p.by === hh.id && p.intended === heir && p.village === f.village,
        'a plot of the household',
      );
      assert.ok(
        VB['sim/expansion'].livePlots(st, st.villages[f.village]).includes(p),
        "among the village's plots under way",
      );
      assert.deepStrictEqual(checkState(st), [], 'invariants with a plot for the heir');
      // its farm late for the heir's marriage (heir 20 or older), with grain to spare: the head takes a servant even with hands enough
      // (Kim, 13 Dec 2026: an ambitious head hires to get its projects done)
      {
        const Service = VB['sim/service'],
          q = st.pawns[heir],
          was = q.age;
        q.age = 19; // lint-allow: owner the heir not yet of the age its farm is planned for
        const before = Service.handsPerField(st, hh) < Service.SERVICE.short;
        if (!before) assert.strictEqual(Service.shortOf(st, hh), false, 'not short while the heir is under 20');
        q.age = 22; // lint-allow: owner the heir two years past it: the farm late
        assert.strictEqual(Service.shortOf(st, hh), true, 'a servant wanted: the farm is late');
        q.age = was; // lint-allow: owner
      }
      // its tasks are the plot's, posted as every plot's are, on tiles of the map (none of the household's land project's)
      // (the tasks seen over two days: a quick plot's foundation may be done, its walls waiting on timber, by the second day's end)
      const jobs = new Set();
      for (let i = 0; i < 2 * DAY; i += 0.5) {
        Sim.advance(st, 0.5);
        for (const j of st.jobs.values()) jobs.add(j);
      }
      assert.ok(
        [...jobs].every((j) => Number.isInteger(j.site)),
        'every task on a tile',
      );
      assert.ok(
        [...jobs].some((j) => j.plot === p && j.owner.type === 'household' && j.owner.id === hh.id),
        "the plot's tasks are the household's",
      );
      assert.deepStrictEqual(checkState(st), [], 'invariants as the plot is cleared');
    }
  }
}
// the heir's plot never stands with nobody to build it for: whatever befalls the heir, the plot passes to the village with its work
const X = VB['sim/expansion'],
  { killPawn } = VB['sim/lifecycle'];
function heirPlot(pick = null) {
  const o = surplusState(),
    { st, hh } = o;
  const heir = pick ? pick(st, hh) : A.heirOf(st, hh);
  assert.strictEqual(
    issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'heirFarm', heir }, source: 'pawn' }),
    true,
  );
  const p = Projects.ownOf(st, hh.id);
  o.plan.aim = {
    year: o.c.year,
    season: o.c.year * 4 + o.c.season,
    surplus: true,
    again: false,
    project: p.id,
    what: 'heir',
    since: st.t,
    shortSince: null,
  }; // lint-allow: owner the head's project
  return { ...o, heir, p, v: st.villages[o.f.village] };
}
// every tile's steps done but its last, then the last of each: the plot is cleared (sim/expansion's finishStep)
function clear(st, p) {
  for (const tr of p.steps[0].places) tr.i = tr.steps.length - 1;
  for (const tr of p.steps[0].places) X.finishStep(st, { plot: p, tr });
}
const passed = (st, hh, p, v) => {
  assert.strictEqual(Projects.ownOf(st, hh.id), null, "the household's project is over");
  assert.ok(
    Projects.projectsOf(st, 'village', v.id).includes(p) && p.by === undefined,
    "the plot is the village's now",
  );
  assert.ok(!st.plans.projects.heirPlots.includes(p), "and out of the index of the households' plots");
  for (const tr of p.steps[0].places) assert.ok(st.used.has(tr.tile), "its tiles stay in use, as the plot's");
  assert.deepStrictEqual(checkState(st), [], 'invariants once it passed');
};
const roofOn = (st, hh, p) => {
  while (p.open < p.steps.length - 1)
    VB['sim/events'].emit(st, 'stepDone', { type: p.holder.type, id: p.holder.id, plan: p });
  p.steps[p.steps.length - 1].done = p.steps[p.steps.length - 1].hours; // lint-allow: owner the roof is on
  VB['sim/cottage'].finishCottage(st, p);
};
{
  // the heir dies before the plot is cleared: cleared, it passes to the village, which allots it by its custom
  const { st, hh, heir, p, v, plan, c } = heirPlot();
  killPawn(st, heir, 'killed');
  clear(st, p);
  assert.ok(p.open >= 1, 'cleared');
  passed(st, hh, p, v);
  assert.ok(p.to === null || (p.to !== heir && st.pawns[p.to].alive), 'allotted to a living pawn, or to nobody');
  P.reviewed(st, plan, c);
  const q = Projects.ownOf(st, hh.id);
  assert.ok(
    plan.aim.project !== p.id && (q === null || (q !== p && plan.aim.project === q.id)),
    'the head is free to take another project',
  );
}
{
  // the heir dies once it is cleared: as the roof goes on, the plot passes to the village
  const { st, hh, heir, p, v } = heirPlot();
  clear(st, p);
  assert.strictEqual(p.to, heir, 'cleared for the heir');
  killPawn(st, heir, 'killed');
  roofOn(st, hh, p);
  if (p.to === null)
    passed(st, hh, p, v); // nobody waiting: the cottage stands empty, the village's
  else assert.ok(st.pawns[p.to].alive && p.to !== heir, 'or another moved in');
  assert.strictEqual(Projects.ownOf(st, hh.id), null);
}
{
  // the heir marries onto another farm before the roof is on
  // the farm is for an adult of the household of the other sex than the next farm's holder (the verb takes any adult at home)
  const otherOf = (st, hh) => st.households.find((h) => !h.dissolved && h.id !== hh.id && h.holder !== null);
  const { st, hh, heir, p } = heirPlot((st, hh) => {
    const o = otherOf(st, hh),
      RS = VB['sim/records'];
    return hh.members.find(
      (id) =>
        id !== hh.holder &&
        id !== RS.spouseOf(st, hh.holder) &&
        st.pawns[id].age >= 18 &&
        st.pawns[id].sex !== st.pawns[o.holder].sex,
    );
  });
  assert.ok(heir !== undefined, 'an adult of the other sex at home');
  clear(st, p);
  const other = otherOf(st, hh);
  const sp = VB['sim/records'].spouseOf(st, other.holder);
  if (sp !== null) killPawn(st, sp, 'killed');
  assert.strictEqual(
    issue(st, { actor: other.holder, verb: 'marry', target: heir, args: { home: other.id }, source: 'debug' }),
    true,
  );
  roofOn(st, hh, p);
  assert.notStrictEqual(p.to, heir, 'not to the married heir');
  assert.strictEqual(Projects.ownOf(st, hh.id), null, "the household's project is over");
  // a hand lent this morning to the household it has joined is lent no more from the next step; as sim/clock asks it, where one was lent
  if (st.handsToday) VB['sim/hands'].step(st);
  assert.deepStrictEqual(checkState(st), [], 'invariants');
}
{
  // the surplus gone a season, the torp is paused, not given up (Kim, 8 Dec 2026): still the household's, its work kept, no job posted;
  // taken up again once the household's food is spare
  const { st, hh, heir, p, plan, c } = heirPlot();
  const tiles = p.steps[0].places.map((tr) => tr.i);
  Stores.take(st, hh, Stores.grainGood('barley'), Stores.grainOf(hh) - 1, 'harvest');
  plan.aim.shortSince = st.t - SEASON_DAYS * DAY; // lint-allow: owner a season short
  P.reviewed(st, plan, c);
  assert.strictEqual(Projects.ownOf(st, hh.id), p, "still the household's project");
  assert.ok(p.paused !== undefined && p.intended === heir, 'paused, for the same heir');
  assert.deepStrictEqual(
    p.steps[0].places.map((tr) => tr.i),
    tiles,
    'its work kept',
  );
  assert.ok(!X.plotJobs(st).some(([, , , e]) => e.plot === p), 'no job of it posted while paused');
  assert.strictEqual(plan.aim.project, p.id, 'the head keeps it as its project');
  Stores.put(st, hh, Stores.grainGood('barley'), 5000, 'harvest');
  P.reviewed(st, plan, c);
  assert.ok(p.paused === undefined, 'taken up again with food to spare');
  assert.ok(
    X.plotJobs(st).some(([, , , e]) => e.plot === p),
    'its jobs posted again',
  );
  assert.ok(
    st.record.some((e) => e && e.kind === 'projectPaused') && st.record.some((e) => e && e.kind === 'projectResumed'),
    'both told',
  );
  assert.deepStrictEqual(checkState(st), [], 'invariants');
}
// a barn given up: the timber at its walls goes onto the farm's woodpile (one place: nothing carried, nothing lost)
{
  const { st, hh } = surplusState();
  assert.strictEqual(
    issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'barn' }, source: 'pawn' }),
    true,
  );
  const p = Projects.ownOf(st, hh.id);
  p.steps[1].wood = 21; // lint-allow: owner timber carried to the site
  const w0 = hh.goods.wood;
  VB['sim/projectplans'].drop(st, p);
  assert.ok(near(hh.goods.wood, w0 + 21), `the walls' timber on the woodpile: ${w0} -> ${hh.goods.wood}`);
}
// VB-1224: the head's project dropped by another rule (a stake lapsed) ends its aim at once, with no review between (a farm held in trust)
{
  const { st, hh } = surplusState();
  assert.strictEqual(
    issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'barn' }, source: 'pawn' }),
    true,
  );
  const p = Projects.ownOf(st, hh.id),
    plan = st.plans.households.get(hh.id);
  plan.aim = {
    year: 0,
    season: 0,
    surplus: true,
    again: false,
    project: p.id,
    what: 'barn',
    since: st.t,
    shortSince: null,
  }; // lint-allow: owner the head's project
  VB['sim/projectplans'].drop(st, p);
  assert.ok(
    plan.aim.project === null && plan.aim.what === null && plan.aim.again,
    `the aim on a dropped plan: ${JSON.stringify(plan.aim)}`,
  );
  assert.deepStrictEqual(checkState(st), [], 'invariants after the drop');
}
console.log(
  "aims ok: surplus, menu, choice, barn and its halvings, drop after a season; the heir's plot passes to the village; timber kept",
);

// VB-644: dried fish for the fair. A head with a surplus in a village by fishing water may take, as its project, rations of dried fish beyond
// its household's year: a target (no project plan), the menu's option 'fair' weighed by its lean, the steps the rack's own; in a village
// with no shore, none. What was dried beyond the year is packed for the fair by the household's dealer, to be offered in its deals.
{
  const shore = Array.from({ length: 14 }, (_, i) =>
    i < 3 ? '~'.repeat(20) : i < 5 ? 'FFFFFFFFFFFFFFFFFFFF' : '....................',
  );
  const mk = (rows) => tinyState(tinyWorld(rows), [{ at: [9, 8], farms: 2, sizes: [5, 4] }], { seed: 3, herds: true }); // the seed: the herds and customs drawn move it (VB-315: seed 8 left the rack's fishing unposted)
  const set = (st) => {
    const c0 = cal(st.t);
    Sim.advance(st, ((HERD.countDay + 1 - c0.doy + 48) % 48) * DAY);
    const hh = st.households[0],
      f = st.farmsteads[hh.farmstead],
      plan = st.plans.households.get(hh.id),
      c = cal(st.t);
    for (const p of [...Projects.projectsOf(st, 'household', hh.id)]) VB['sim/projectplans'].drop(st, p);
    // and the land they staked (a meadow begun while the head planned its fellings, sim/ways): the test's drop is not a rule's
    for (const [tile, list] of [...st.claims])
      for (const cl of [...list])
        if (
          cl.by.type === 'household' &&
          cl.by.id === hh.id &&
          cl.state === 'unrealised' &&
          /^(field|meadow)$/.test(cl.why)
        )
          VB['sim/claims'].dropClaim(st, tile, cl.by);
    Stores.put(st, hh, Stores.grainGood('barley'), 5000, 'harvest');
    Stores.put(st, hh, 'wood', 200, 'firewood');
    hh.goods.hay = TG(plan).hayWinters * VB['sim/herds'].winterNeed(st, hh) + 5;
    TG(plan).fields = f.fields.length; // lint-allow: owner the test meets the fields' target
    TG(plan).workable = f.fields.length + 2; // lint-allow: owner and gives hands for more
    hh.workHours = [c.year * 4 + c.season, 0, 0]; // lint-allow: owner idle all the last season
    delete plan.aim; // lint-allow: owner no look at the surplus yet
    return { st, hh, f, plan, c };
  };
  const D = VB['sim/drying'],
    Targets = VB['sim/targets'],
    Asks = VB['sim/asks'],
    Fair = VB['sim/fair'];
  const { st, hh, f, plan, c } = set(mk(shore));
  hh.goods.salt = 10; // its shore is the sea's: herring is put by only salted (Kim, 6 Dec)
  assert.ok(D.villageFishes(st, st.villages[f.village]), 'a shore village');
  const menu = A.menu(st, plan, hh, f),
    o = menu.find((x) => x.what === 'fair');
  assert.ok(o && o.n > 0, 'the fair is on the menu of a shore head with a surplus');
  assert.strictEqual(menu[menu.length - 1].what, 'fair', 'the last option');
  assert.ok(near(o.weight, plan.head.bias.hours), "weighed by the head's lean");
  assert.ok(o.n <= Asks.carried('dried fish'), 'within a back load');
  const need = Targets.need(st, hh, 'dried fish');
  st.rng.plans.fix = 0.999999; // the last option
  P.reviewed(st, plan, c);
  delete st.rng.plans.fix;
  assert.strictEqual(plan.aim.fair, o.n, 'the head took the fair');
  assert.strictEqual(plan.aim.project, null, 'no project plan');
  assert.strictEqual(Projects.ownOf(st, hh.id), null);
  assert.strictEqual(
    Targets.target(st, hh, 'dried fish'),
    need + o.n,
    'its target for dried fish: the year and the fair',
  );
  assert.deepStrictEqual(checkState(st), [], 'invariants with the fair taken');
  // the rack's fishing is posted while less than the target is held, though the year's need is held
  hh.larder.length = 0; // lint-allow: owner a test empties the larder
  VB['sim/stores'].put(st, hh, 'dried fish', need, 'drying');
  const posted = [];
  VB['sim/kinds'].KINDS.rackfish.available(st, hh, f, { season: 1, sday: 3, doy: 15, day: 15, hour: 8 }, (k) =>
    posted.push(k),
  );
  assert.strictEqual(posted.length, 1, 'beyond its year, the household still fishes for the rack');
  // held, the dealer of the household packs it for the fair: carried by its pawn, to be offered in its deals
  VB['sim/stores'].put(st, hh, 'dried fish', o.n, 'drying');
  const dealer = hh.members.find((id) => st.pawns[id].alive && VB['sim/records'].age(st, st.pawns[id]) >= 14);
  VB['sim/events'].emit(st, 'gatheringSetOut', { pawn: dealer, household: hh.id, until: st.t + 3 * DAY });
  const load = st.pawns[dealer].load;
  assert.ok(load && Fair.held(load, 'dried fish') > 0, "the household's pawn carries dried fish to the fair");
  assert.ok(
    (hh.ledger || []).some((e) => e.kind === 'fair' && e.good === 'dried fish' && e.n < 0),
    'packed through the stores',
  );
  // a later year's look with no surplus lets it go
  plan.aim.year = c.year - 1;
  hh.workHours = [c.year * 4 + c.season, 1e6, 1e6]; // lint-allow: owner no idle hands: no surplus
  P.reviewed(st, plan, c);
  assert.strictEqual(plan.aim.fair, undefined, 'let go with the surplus');
  assert.strictEqual(Targets.target(st, hh, 'dried fish'), need, 'its target back to the year');
  // a village with no shore: no option
  const dry = set(mk(Array.from({ length: 14 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFFFFFF' : '....................'))));
  assert.ok(
    !A.menu(dry.st, dry.plan, dry.hh, dry.f).some((x) => x.what === 'fair'),
    'no fair fish where nobody fishes',
  );
}
