// @suite fast
// Wood in two steps (VB-1653): timber felled in the woods and carried home (the kind wood), cut into firewood at the house (the kind
// firewood), for every household; the player's plan tasks `fell` (a forest tile of its choosing, n trips) and `firewood` (at the house),
// their refusals, the page's read of the fire (Sim.fireView), and a save and a load going on the same. On the tiny village of tests/plan.js.
const { moved } = require('./lib/moved.js');
const assert = require('assert');
const VB = require('./lib/load.js').loadModules({ patchable: true }),
  Sim = VB.sim,
  { DAY, YEAR_DAYS } = VB['sim/rules'],
  { KINDS } = VB['sim/kinds'];
const { setAutoOff } = require('./lib/byhand.js')(VB);
const { WOOD_HOURS } = VB['sim/wood'],
  Stores = VB['sim/stores'];
const { tinyWorld, tinyState } = require('./lib/tiny.js'),
  { canon, sha, kept } = require('./lib/canon.js'),
  { checkState } = require('./lib/invariants.js');
const rows = Array.from({ length: 12 }, (_, i) => (i < 2 ? 'FFFFFFFFFFFFFFFF' : '................'));
const make = () => {
  const st = tinyState(tinyWorld(rows), [{ at: [8, 7], farms: 3 }], { seed: 4 });
  st.naturalDeaths = false;
  Sim.advance(st, 3);
  return st;
};
const sound = (st, what) => assert.deepStrictEqual(checkState(st), [], `invariants, ${what}`);
const hash = (st) => sha(canon(kept(st)));
const FARMER = 0;

// 0. The two steps cost a load's hours: 1.5 (Kim, 9 Dec: half the 3 of before, the wood burnt doubled; design.md, Units and scales).
assert.strictEqual(WOOD_HOURS.fell + WOOD_HOURS.cut, 1.5);
assert.strictEqual(KINDS.wood.hours + KINDS.firewood.hours, 1.5);
assert.deepStrictEqual(
  [KINDS.wood.gives, KINDS.firewood.needs, KINDS.firewood.gives],
  [['timber'], ['timber'], ['firewood']],
);

// 1. No pawn played: every household fells timber and cuts it at home, and keeps its pile through a year with no cold day.
{
  const st = make();
  // (the households that stood from the start: a household founded in the year begins with the wood its people bring, and a new
  // household's first days are a matter of its hands' choice of work, as before the split)
  const n0 = st.households.length;
  let cold = 0,
    felled = 0,
    cut = 0;
  const seen = new Set();
  // (read every hour: a cutting the head planned is posted while timber is home, and is done within the hours it lies there)
  for (let d = 0; d < YEAR_DAYS; d++) {
    for (let h = 0; h < 24; h++) {
      Sim.advance(st, DAY / 24);
      for (const j of st.jobs.values()) {
        if (seen.has(j.id)) continue;
        seen.add(j.id);
        if (j.kind === 'wood') felled++;
        if (j.kind === 'firewood') cut++;
      }
    }
    for (const hh of st.households.slice(0, n0)) if (!hh.dissolved && hh.cold > 0) cold++;
  }
  assert(felled > 0 && cut > 0, `trips to fell (${felled}) and cuttings at home (${cut}) posted`);
  assert.strictEqual(cold, 0, 'no household-day cold in the year, of those that stood from the start');
  for (const hh of st.households) {
    if (hh.dissolved) continue;
    // (VB-1750: a household founded in the year whose people are all gone from it, none to fell, is not asked for wood)
    if (hh.id >= n0 && !hh.members.length) continue;
    assert(hh.goods.wood > 0, `household ${hh.id} has wood at the year's end`);
    assert(hh.goods.timber === undefined || hh.goods.timber >= 0);
  }
  sound(st, 'a year of two steps');
}

// 2. Played by hand: the refusals, then a fell task on a chosen tile and a firewood task at the house carried out by the plan.
{
  const st = make();
  Sim.inhabit(st, FARMER);
  setAutoOff(st, st.player.pawn);
  const hid = st.pawns[FARMER].household,
    hh = st.households[hid],
    f = st.farmsteads[hh.farmstead],
    v = st.villages[f.village];
  // a forest tile not the job's: of the village's wood, not its first tile
  const tile = v.wood.find((t) => t !== v.wood[0] && st.w.trees[t] >= 3);
  assert(tile !== undefined, 'a wooded tile to choose');
  // refusals
  assert.match(
    String(Sim.plan(st, st.player.pawn, 'add', { wood: f.fields[0] ? f.fields[0].tile : f.house })),
    /no trees stand at/,
  );
  assert.match(String(Sim.plan(st, st.player.pawn, 'add', { wood: tile, n: 0 })), /cannot plan 0 loads/);
  assert.match(String(Sim.plan(st, st.player.pawn, 'add', { wood: tile, n: 2.5 })), /cannot plan 2.5 loads/);
  assert.match(String(Sim.plan(st, st.player.pawn, 'add', { firewood: tile })), /house is not at/);
  Stores.take(st, hh, 'wood', hh.goods.wood, 'burn');
  assert.match(String(Sim.plan(st, st.player.pawn, 'add', { firewood: f.house })), /no timber is home to cut/);
  // the read with an empty pile and no timber: short, fell then cut
  let fire = Sim.fireView(st, st.player.pawn);
  assert.deepStrictEqual(
    [fire.wood, fire.timber, fire.nights, fire.short, fire.mend],
    [0, 0, 0, true, ['fell', 'firewood']],
  );
  assert.deepStrictEqual(fire.planned, { fell: false, firewood: false });
  // planned: two trips at the tile, then the cutting (accepted, the felling planned brings the timber)
  assert.strictEqual(Sim.plan(st, st.player.pawn, 'add', { wood: tile, n: 2, hand: FARMER }), true); // its own hand: by hand, an unnamed task is whoever's fits best (VB-2090)
  assert.match(String(Sim.plan(st, st.player.pawn, 'add', { wood: tile })), /already planned/);
  assert.strictEqual(Sim.plan(st, st.player.pawn, 'add', { firewood: f.house }), true);
  assert.strictEqual(Sim.plan(st, st.player.pawn, 'keep', { i: 1 }), true); // kept: not taken back past its by (VB-1892)
  assert.deepStrictEqual(VB['sim/steps'].taskPlan(st, st.player.pawn).tasks, [
    { kind: 'wood', site: tile, n: 2, got: 0 },
    { kind: 'firewood', site: f.house },
  ]);
  assert.deepStrictEqual(Sim.fireView(st, st.player.pawn).planned, { fell: true, firewood: true });
  const trees = st.w.trees[tile];
  let saved = null,
    lastFell = null,
    onTile = 0;
  for (let i = 0; i < 6 * 24 * 10 && VB['sim/steps'].taskPlan(st, st.player.pawn).tasks.length; i++) {
    Sim.advance(st, 0.1);
    const c = Sim.controlOf(st, st.player.pawn).queue[0];
    if (c && c.plan && c.plan.goal === 'wood' && c.begun !== null)
      onTile = Math.max(onTile, st.jobs.get(c.target) ? +(st.jobs.get(c.target).site === tile) : 0);
    if (!saved && hh.goods.timber > 0) saved = JSON.parse(JSON.stringify(Sim.save(st)));
    if (
      VB['sim/steps'].taskPlan(st, st.player.pawn).last &&
      VB['sim/steps'].taskPlan(st, st.player.pawn).last.kind === 'wood'
    )
      lastFell = lastFell || VB['sim/steps'].taskPlan(st, st.player.pawn).last;
  }
  assert.deepStrictEqual(VB['sim/steps'].taskPlan(st, st.player.pawn).tasks, [], 'both tasks done');
  assert(onTile, 'the felling was at the chosen tile');
  assert.strictEqual(lastFell.which, 'home', 'the fell task left with its trips home');
  assert(
    st.w.trees[tile] < trees - 1.5,
    `two trees felled at the chosen tile, less a few days' regrowth (${trees} to ${st.w.trees[tile]})`,
  );
  assert.strictEqual(
    VB['sim/steps'].taskPlan(st, st.player.pawn).last.which,
    'cut',
    'the firewood task left with the timber cut',
  );
  assert(hh.goods.wood > 0, 'firewood cut at home');
  fire = Sim.fireView(st, st.player.pawn);
  assert(fire.wood === hh.goods.wood && fire.nights >= 1 && Array.isArray(fire.mend));
  sound(st, 'felled and cut by the plan');
  // a save and a load go on the same
  const back = Sim.load(tinyWorld(rows), saved),
    again = Sim.load(tinyWorld(rows), saved);
  Sim.advance(back, 2 * DAY);
  Sim.advance(again, 2 * DAY);
  assert.strictEqual(hash(back), hash(again), 'a loaded run goes on the same');
  sound(back, 'loaded');
  // a save from before the timber: the field absent reads as none
  const old = JSON.parse(JSON.stringify(saved)),
    was = JSON.stringify(old).length;
  const strip = (o) => {
    if (o && typeof o === 'object') {
      if ('members' in o && o.goods && 'timber' in o.goods) delete o.goods.timber;
      for (const k in o) strip(o[k]);
    }
  };
  strip(old);
  assert(JSON.stringify(old).length < was, 'the timber taken out of the save');
  const older = Sim.load(tinyWorld(rows), old);
  Sim.advance(older, DAY);
  sound(older, 'an older save loaded');
}

// 3. The outlook counts timber home as firewood for a household left to its head; planned by hand, only with a firewood task.
{
  const st = make();
  const hh = st.households[st.pawns[FARMER].household];
  Stores.put(st, hh, 'timber', 30, 'felling');
  const fuelOf = () => VB['sim/outlook'].reckon(st, hh, st.plans.households.get(hh.id)).fuel.parts.store; // as the head reckons at a review
  const auto = JSON.stringify(fuelOf());
  Sim.inhabit(st, FARMER);
  setAutoOff(st, st.player.pawn);
  const hand = JSON.stringify(fuelOf());
  Sim.plan(st, st.player.pawn, 'add', { firewood: st.farmsteads[hh.farmstead].house });
  const planned = JSON.stringify(fuelOf());
  assert.notStrictEqual(auto, hand, 'by hand with no firewood task, the timber is not counted');
  assert.strictEqual(planned, auto, 'with a firewood task, it is');
}
// 4. VB-1662: a fell task's n is loads, not trips. On a hand start (the booth raised by the farmstead task), a fell task of 3 loads brings
// 3 loads home (3 trees felled, 3 * ECON.woodPerTrip timber), however many a cart stacks on a trip (before: 24 timber, the task counting
// 3 trips of 5, 2 and 1 loads). Then a firewood task cuts the timber home, all of it here (VB-1775: a goal held to its end, the pile's
// season's goal or the timber gone, as the firewood chain says, where before it was a back load a job and the cottage took the rest), and
// the cottage brings its timber to the site by its own trips; the timber held is all along what was put with reason felling less what
// was cut or built with.
{
  const st = Sim.seed(tinyWorld(rows), 7, 'solo', null, { hand: true });
  st.naturalDeaths = false;
  Sim.inhabit(st, st.households[0].holder);
  setAutoOff(st, st.player.pawn);
  assert.strictEqual(Sim.plan(st, st.player.pawn, 'add', { farmstead: st.farmsteads[0].house }), true);
  assert.strictEqual(Sim.plan(st, st.player.pawn, 'sleep', { from: 21, until: 6 }), true);
  for (let i = 0; i < 20 * 240 && VB['sim/steps'].taskPlan(st, st.player.pawn).tasks.length; i++) Sim.advance(st, 0.1);
  assert.strictEqual(VB['sim/steps'].taskPlan(st, st.player.pawn).last.which, 'raised');
  const hh = st.households[0],
    f = st.farmsteads[0],
    v = st.villages[f.village],
    P = st.ECON.woodPerTrip;
  // a tile the player may fell on outside the village's wood, so that no wood trip of the household's thins it meanwhile
  const T = VB['sim/territory'],
    tile = st.w.trees.findIndex((n, t) => n >= 3 && !v.wood.includes(t) && T.woodWhy(st, v, t) === null),
    trees0 = st.w.trees[tile];
  const sum = (kind) => moved(hh, kind, 'timber');
  const closes = (what) => {
    const held = Stores.heldOf(hh, 'timber');
    assert(
      Math.abs(held - (sum('felling') + sum('cutting') + sum('build'))) < 1e-9,
      `${what}: timber ${held} against felled ${sum('felling')}, cut ${sum('cutting')}, built ${sum('build')}`,
    );
  };
  // the shelter's trips set their loads down on the pile (sim/building drawHome): what the shelter did not take stays as timber
  const held0 = Stores.heldOf(hh, 'timber'),
    felled0 = sum('felling');
  assert.strictEqual(Sim.plan(st, st.player.pawn, 'add', { wood: tile, n: 3 }), true);
  for (let i = 0; i < 8 * 240 && VB['sim/steps'].taskPlan(st, st.player.pawn).tasks.some((t) => t.kind === 'wood'); i++)
    Sim.advance(st, 0.1);
  assert.strictEqual(VB['sim/steps'].taskPlan(st, st.player.pawn).last.which, 'home', 'the fell task done');
  assert.strictEqual(Stores.heldOf(hh, 'timber') - held0, 3 * P, 'three loads of timber home, no more');
  assert.strictEqual(sum('felling') - felled0, 3 * P, 'three loads felled');
  assert(
    trees0 - st.w.trees[tile] > 2 && trees0 - st.w.trees[tile] < 3 + 1e-6,
    `three trees felled: ${trees0} to ${st.w.trees[tile]}`,
  );
  closes('felled');
  // the cottage under way, the woodpile below the season's goal: a firewood task leaves the timber its walls count on (VB-1808), so that
  // none is cut; the cottage then fetches what its walls lack to the site, the timber home first
  hh.goods.wood = 0; // below the season's goal
  const { fireAmount, fuelFree } = VB['sim/wood'];
  assert.strictEqual(Sim.plan(st, st.player.pawn, 'add', { upgrade: f.house, what: 'cottage' }), true);
  for (let i = 0; i < 2 * 240 && !VB['sim/sites'].ofFarm(st, f.id); i++) Sim.advance(st, 0.1);
  assert(VB['sim/sites'].ofFarm(st, f.id), 'the cottage is under way');
  const ct = VB['sim/cottageplan'].farmTimber(st, f),
    lack = ct ? VB['sim/projects'].lacks(ct.site, ct.need) : 0;
  Stores.put(st, hh, 'timber', 3, 'felling');
  hh.goods.wood = 0;
  assert(lack > 3, `the walls lack timber: ${lack}`);
  assert.strictEqual(
    fireAmount(st, hh),
    fuelFree(st, hh),
    'a firewood goal cuts none of the timber the walls count on',
  );
  // nor does the outlook count it as firewood, were the household left to its head
  const control = st.pawns[st.player.pawn].control,
    plan = st.plans.households.get(hh.id);
  control.auto = true; // lint-allow: owner a constructed state
  const { store } = VB['sim/outlook'].reckon(st, hh, plan).fuel.parts;
  control.auto = false; // lint-allow: owner a constructed state
  assert(Math.abs(store - Math.max(0, fuelFree(st, hh))) < 0.06, `the walls' timber is no firewood: ${store}`);
  Stores.put(st, hh, 'timber', lack, 'felling');
  assert(fireAmount(st, hh) > fuelFree(st, hh), 'only the timber above what the walls lack may be cut');
  closes('kept');
  let sited = 0; // the trips' loads lie at the site and are no store's ledger (VB-1705): count the trees felled for it
  const fell = VB['sim/kinds'].KINDS.timber.ops.fell,
    run = fell.run;
  fell.run = (...a) => {
    sited++;
    return run(...a);
  };
  // one timber pile (sim/building drawHome): the walls take what they lack from the timber home, so no trip is wanted for them
  const lacking = () => VB['sim/projects'].lacks(ct.site, ct.need);
  for (let i = 0; i < 20 * 240 && lacking() > 0; i++) {
    Sim.advance(st, 0.1);
    closes(`hour ${st.t.toFixed(1)}`);
  }
  assert(
    sum('build') < 0 && lacking() === 0 && sited === 0,
    `the walls took what they lacked from the timber home (${sum('build')}), with no trip (${sited})`,
  );
  fell.run = run;
  closes('built');
  sound(st, 'felled, cut and built with by hand');
}
// 5. VB-1931 (Kim, 27 Nov 2026: cut wherever timber lies that the household or nobody owns): a firewood task at a tile off the house where
// timber of the household's lies, or of nobody's (its household gone), is accepted, and its cutting turns that timber into firewood
// carried home to the woodpile; one where only another household's lies is refused with a reason, and that timber lies uncut.
{
  const st = make();
  Sim.inhabit(st, FARMER);
  setAutoOff(st, st.player.pawn);
  // an hour by hand first, so that the head is done with the ploughing it took while automatic: the plan's edit is reviewed at once
  // (sim/jobs planEdited), and its cuttings, given to no one, would go to the members free then
  Sim.advance(st, 1);
  const Lying = VB['sim/lying'],
    { TRAVEL } = VB['sim/rules'],
    P = st.ECON.woodPerTrip;
  const hid = st.pawns[FARMER].household,
    hh = st.households[hid],
    f = st.farmsteads[hh.farmstead];
  const [other, gone] = st.households.filter((x) => x.id !== hid && !x.dissolved);
  const own = f.house + 3,
    theirs = f.house + 5,
    nobody = f.house + 7;
  Lying.leave(st, 'wood', TRAVEL.load, own, { type: 'household', id: hid });
  Lying.leave(st, 'leftTimber', TRAVEL.load, theirs, { type: 'household', id: other.id });
  Lying.leave(st, 'wood', 2 * TRAVEL.load, nobody, { type: 'household', id: gone.id });
  VB['sim/heirs'].extinct(st, gone, 'a test');
  Stores.take(st, hh, 'wood', hh.goods.wood, 'burn'); // the pile short
  assert.match(String(Sim.plan(st, st.player.pawn, 'add', { firewood: theirs })), /timber at \d+ is another's/);
  assert.match(String(Sim.plan(st, st.player.pawn, 'add', { firewood: f.house + 9 })), /house is not at/);
  assert.strictEqual(
    Sim.plan(st, st.player.pawn, 'add', { firewood: own }),
    true,
    "the household's own timber may be cut",
  );
  assert.strictEqual(Sim.plan(st, st.player.pawn, 'add', { firewood: nobody }), true, "nobody's timber may be cut");
  // the firewood cut and not from the timber home (a cutting at the house takes its timber with the same reason)
  const cutSum = () => moved(hh, 'cutting');
  const cut0 = cutSum();
  let atPile = false;
  for (let i = 0; i < 6 * 240 && VB['sim/steps'].taskPlan(st, st.player.pawn).tasks.length; i++) {
    Sim.advance(st, 0.1);
    const a = st.agents[st.player.pawn];
    if (a && a.job && a.job.kind === 'cutpile' && a.job.site === nobody && a.leg && a.leg.kind === 'work')
      atPile = true;
  }
  for (let i = 0; i < 240 && st.agents[st.player.pawn].hand; i++) Sim.advance(st, 0.1); // the last load carried home
  const pp = VB['sim/steps'].taskPlan(st, st.player.pawn);
  assert.deepStrictEqual(pp.tasks, [], 'the cutting done');
  assert.strictEqual(pp.last.which, 'cut', `the task left with the timber cut: ${pp.last.which}`);
  assert(atPile, 'the cutting was worked at the tile where the timber lay');
  assert(
    !Lying.pilesAt(st, nobody).length && !Lying.pilesAt(st, own).length,
    'the timber lying at both tiles is all cut',
  );
  const cut = cutSum() - cut0;
  assert(
    Math.abs(cut - 3 * P) < 1e-6,
    `three loads of firewood stacked on the woodpile, one of its own (not fetched home as timber by its felling: the review's F1) and two of nobody's (${cut})`,
  );
  assert.strictEqual(
    Lying.amountAt(st, theirs, 'leftTimber', { type: 'household', id: other.id }),
    TRAVEL.load,
    "another's timber lies uncut",
  );
  sound(st, 'cut where the timber lay');
  // (the review's F6) a cutting's load set down on its way home lies as the household's, and a goal of its brings it home
  const before = cutSum();
  Lying.leave(st, 'cutpile', TRAVEL.load, f.house + 4, { type: 'household', id: hid });
  Stores.take(st, hh, 'wood', hh.goods.wood, 'burn');
  Sim.setAuto(st, st.player.pawn, true); // the household's own rule takes it up: by hand only the plan posts (VB-2090), and no task names a set-down load yet
  for (let i = 0; i < 2 * 240 && Lying.pilesAt(st, f.house + 4).length; i++) Sim.advance(st, 0.1);
  for (let i = 0; i < 240 && st.agents.some((a) => a.job && a.job.kind === 'cutpile' && a.hand); i++)
    Sim.advance(st, 0.1);
  assert(!Lying.pilesAt(st, f.house + 4).length, 'the firewood set down on the road is taken up');
  assert(hh.goods.wood > 0 && cutSum() > before, `and brought home to the woodpile (${hh.goods.wood})`);
  sound(st, 'firewood set down on the road brought home');
}
// 6. VB-1932 (Kim, 27 Nov 2026: "The task to cut trees should always be available. The task to cut timber to firewood should always be
// available on non-reserved timber"): with the pile above the season's goal, a firewood task is accepted while timber that no building
// holds back is home, refused with none, and cuts all of that timber, the held-back timber left; a fell task is accepted on any tile the
// village's wood allows in every season; the outlook's left-out timber (the Stores row's Cut) and the page's house callout and forest
// tile offer the acts.
{
  const st = make();
  Sim.inhabit(st, FARMER);
  setAutoOff(st, st.player.pawn);
  const me = st.player.pawn,
    hid = st.pawns[FARMER].household,
    hh = st.households[hid],
    f = st.farmsteads[hh.farmstead],
    v = st.villages[f.village];
  const P = st.ECON.woodPerTrip,
    { pileOf, timberFree } = VB['sim/wood'],
    { SEASON_DAYS, cal } = VB['sim/rules'];
  const fillPile = () => {
    const p = pileOf(st, hh);
    Stores.put(st, hh, 'wood', Math.max(0, p.goal - p.free) + 4 * P, 'cutting');
    assert(!pileOf(st, hh).short, "the pile holds the season's goal");
  };
  fillPile();
  if (hh.goods.timber > 0) Stores.take(st, hh, 'timber', hh.goods.timber, 'cutting');
  assert.match(String(Sim.plan(st, me, 'add', { firewood: f.house })), /no timber is home to cut: fell timber first/);
  // timber a building holds back (a cottage's walls lacking 2 loads): not to cut
  const CP = VB['sim/cottageplan'],
    farmTimber = CP.farmTimber;
  // the whole shape farmTimber gives: once the modules are ES modules a replaced function is seen by every caller (VB-377), sim/building's too
  CP.farmTimber = (s, x) =>
    x.id === f.id
      ? {
          key: 'timber:test',
          site: { wood: 0 },
          need: 2 * P,
          dest: f.house + 48, // away from the farm: its timber is held back at home, not drawn into it (sim/building drawHome)
          owner: { type: 'household', id: x.household },
        }
      : farmTimber(s, x);
  Stores.put(st, hh, 'timber', 2 * P, 'felling');
  assert.strictEqual(timberFree(st, hh), 0);
  assert.match(
    String(Sim.plan(st, me, 'add', { firewood: f.house })),
    /no timber is home to cut but what the household's building holds back/,
  );
  const leftOf = () => VB['sim/outlook'].reckon(st, hh, st.plans.households.get(hid)).fuel.parts.left || [];
  assert(!leftOf().some((x) => x.what === 'timber'), 'held-back timber is not offered for cutting in the Stores row');
  // two loads more: accepted, though the pile holds the season's goal
  Stores.put(st, hh, 'timber', 2 * P, 'felling');
  assert.strictEqual(timberFree(st, hh), 2 * P);
  assert(
    leftOf().some((x) => x.what === 'timber' && Math.abs(x.n - 2 * P) < 1e-6),
    'the Stores row offers the unreserved timber for cutting',
  );
  assert.strictEqual(Sim.fireView(st, me).cuttable, 2 * P);
  assert.strictEqual(
    Sim.plan(st, me, 'add', { firewood: f.house }),
    true,
    "a cutting is accepted with the pile at the season's goal",
  );
  const cutSum = () =>
    (hh.ledger || [])
      .concat(hh.totals || [])
      .filter((e) => e.kind === 'cutting' && e.good === 'wood' && e.n > 0)
      .reduce((x, e) => x + e.n, 0);
  const cut0 = cutSum();
  for (let i = 0; i < 4 * 240 && VB['sim/steps'].taskPlan(st, me).tasks.length; i++) Sim.advance(st, 0.1);
  const pp = VB['sim/steps'].taskPlan(st, me);
  assert.deepStrictEqual(pp.tasks, [], 'the cutting done');
  assert.strictEqual(
    pp.last.which,
    'cut',
    `the task left with the unreserved timber cut, not at the goal: ${pp.last.which}`,
  );
  assert(
    Math.abs(hh.goods.timber - 2 * P) < 1e-6,
    `the timber the building holds back is left uncut (${hh.goods.timber})`,
  );
  assert(cutSum() - cut0 >= 2 * P - 1e-6, `the unreserved timber cut into firewood (${cutSum() - cut0})`);
  // a part of a load above what is held back: that part alone is cut, and a cutting whose timber is all held back by now ends
  {
    const f0 = VB['sim/kinds'].KINDS.firewood,
      j = { kind: 'firewood', owner: { type: 'household', id: hid }, site: f.house, farm: f },
      wood = hh.goods.wood;
    Stores.put(st, hh, 'timber', 1, 'felling');
    f0.ops.cut.run(st, j, { owner: hid, job: j });
    assert(Math.abs(hh.goods.timber - 2 * P) < 1e-6, `the building's timber is not cut with it (${hh.goods.timber})`);
    assert(Math.abs(hh.goods.wood - wood - 1) < 1e-6, 'one unit cut');
    assert(f0.need(st, { ...j, amount: hh.goods.wood + 2 * P }) <= 0, 'and no more is wanted of it');
    Stores.take(st, hh, 'wood', 1, 'burn');
  }
  CP.farmTimber = farmTimber;
  sound(st, "cut above the season's goal");
  // fell: accepted on a tile the village's wood allows, in every season, the pile full
  const tile = v.wood.find((t) => st.w.trees[t] >= 2 && VB['sim/territory'].woodWhy(st, v, t) === null);
  assert(tile !== undefined, 'a tile to fell on');
  const seasons = new Set();
  for (let k = 0; k < 4; k++) {
    fillPile();
    seasons.add(cal(st.t).season);
    assert.strictEqual(
      Sim.plan(st, me, 'add', { wood: tile }),
      true,
      `a felling accepted in season ${cal(st.t).season}`,
    );
    const i = VB['sim/steps'].taskPlan(st, me).tasks.findIndex((t) => t.kind === 'wood');
    assert.strictEqual(Sim.plan(st, me, 'remove', { i }), true);
    Sim.advance(st, SEASON_DAYS * DAY);
  }
  assert.strictEqual(seasons.size, 4, 'every season tried');
  // the page (page/ui2wood, run on its own): the house callout offers Cut whenever unreserved timber is home and no cut task is planned;
  // a fellable tile offers Fell
  const vm = require('vm'),
    { readSource } = require('../tools/lib/source.js');
  fillPile();
  Stores.put(st, hh, 'timber', P, 'felling');
  const page = {
    Sim,
    st,
    w: st.w,
    VB,
    ui: {},
    esc: (x) => x,
    actIcon: (k) => `[${k}]`,
    goodIcon: (k) => `[${k}]`,
    recipeFact: (k) => ({ k }),
    actRecipe: () => null,
    tripLegs: () => ({}),
    planNow: () => VB['sim/steps'].taskPlan(st, me),
    playedHouse: () => ({ id: me, hh, f }),
    storeOutlook: (house) => Sim.supplyOutlook(st, house.id),
  };
  vm.createContext(page);
  vm.runInContext(
    readSource('src/page/ui2kit.js') +
      '\n' +
      readSource('src/page/ui2wood.js') +
      '\nthis.houseWood = houseWood; this.woodActs = woodActs;',
    page,
  );
  assert(
    !pileOf(st, hh).short && page.houseWood(Sim.fireView(st, me)).act.data.hud === 'cutwood',
    'the house offers Cut above the goal',
  );
  // no timber home: still on offer, by way of the trees to fell (Kim, 30 Dec 2026)
  const none = { ...Sim.fireView(st, me), cuttable: 0, timber: 0 };
  assert.strictEqual(page.houseWood(none).act.data.hud, 'cutpick', 'Cut without timber picks the trees');
  assert.strictEqual(
    page.houseWood({ ...none, planned: { fell: true, firewood: false } }).act.data.hud,
    'cutwood',
    'a felling planned: Cut takes its timber',
  );
  assert.strictEqual(page.woodActs(tile, f, []).data.hud, 'fell', 'a fellable tile offers Fell, the pile full');
  assert.strictEqual(Sim.plan(st, me, 'add', { firewood: f.house }), true);
  assert.strictEqual(page.houseWood(Sim.fireView(st, me)).act, null, 'no Cut while a cut task is planned');
}
// 9. A cutting of an amount reserves its timber (Kim, 30 Dec 2026: "if you cut 5 logs, then 5 should be reserved"): a building and a sale
// leave it, it cuts that and no more, and is done; what a building holds back is still left to it.
{
  const st = make(),
    W = VB['sim/wood'],
    { cutHeld } = VB['sim/cutting'],
    f = st.farmsteads[0],
    hh = st.households[f.household],
    me = hh.holder;
  setAutoOff(st, me);
  Stores.take(st, hh, 'timber', Stores.heldOf(hh, 'timber'), 'cutting');
  Stores.put(st, hh, 'timber', 12, 'felling');
  assert.match(String(Sim.plan(st, me, 'add', { firewood: f.house, n: 0 })), /cannot plan 0 timber/);
  assert.strictEqual(Sim.plan(st, me, 'add', { firewood: f.house, n: 5 }), true);
  assert.strictEqual(cutHeld(st, hh), 5, 'five reserved');
  assert.strictEqual(W.timberSpare(st, hh), 7, 'the rest may be sold');
  const site = { wood: 0 };
  assert.strictEqual(VB['sim/building'].fillFromHome(st, hh, { site, need: 18 }), 7, 'a building takes the rest');
  assert.strictEqual(Stores.heldOf(hh, 'timber'), 5, 'and leaves the five');
  Stores.put(st, hh, 'timber', 4, 'felling'); // more comes home: not the cutting's
  let cut = 0;
  const tasks = () => VB['sim/steps'].taskPlan(st, me)?.tasks.filter((t) => t.kind === 'firewood') ?? [];
  for (let h = 0; h < 24 * 6 && tasks().length; h++) {
    const n = Stores.heldOf(hh, 'timber');
    Sim.advance(st, 1);
    cut += n - Stores.heldOf(hh, 'timber');
  }
  assert.strictEqual(tasks().length, 0, 'the cutting is done');
  assert.strictEqual(cut, 5, 'five cut, and no more');
  assert.strictEqual(cutHeld(st, hh), 0, 'and nothing reserved');
  sound(st, 'a cutting of an amount');
}
// 10. An unplayed head's cutting reserves its amount too (Kim, 30 Dec 2026: "make the reservation work for npc as well"), but only of what
// is home for it: what its own felling is to bring is left to a building until it comes. It cuts what else is to spare as well, and once
// the player sets its amount, that alone.
{
  const st = make(),
    { cutHeld, cutLeft } = VB['sim/cutting'],
    Steps = VB['sim/steps'],
    fill = VB['sim/building'].fillFromHome,
    cutting = (hh) =>
      (Steps.householdTasks(st, hh.id, false)?.tasks ?? []).find((t) => t.key === undefined && t.kind === 'firewood');
  let hh;
  for (let h = 0; h < 24 * YEAR_DAYS && !hh; h++) {
    Sim.advance(st, 1);
    hh = st.households.find((x) => x.farmstead !== null && cutting(x)?.due > 0 && !cutting(x).got);
  }
  assert(hh, 'a head plans a cutting of what it fells');
  const t = cutting(hh),
    own = t.n - t.due;
  assert(t.n >= 3 && t.all, `with an amount (${JSON.stringify(t)})`);
  Stores.take(st, hh, 'timber', Stores.heldOf(hh, 'timber'), 'cutting');
  Stores.put(st, hh, 'timber', own + 4, 'felling');
  assert.strictEqual(cutHeld(st, hh), own, 'what was home for it is reserved, not what is still to be felled');
  assert.strictEqual(fill(st, hh, { site: { wood: 0 }, need: 99 }), 4, 'a building takes the rest');
  // a tree of its felling home: a tree more is reserved, though more is felled than the cutting waits for
  const fell = Steps.plansIn(st, hh.id)
      .flatMap((p) => p.tasks)
      .find((x) => x.kind === 'wood' && x.key === undefined),
    due = t.due;
  fell.n += 9;
  Stores.put(st, hh, 'timber', 3, 'felling');
  assert.strictEqual(cutHeld(st, hh), own);
  VB['sim/events'].emit(st, 'timberHome', { household: hh.id, tile: fell.site, loads: 1 });
  assert.strictEqual(cutting(hh).due, due - 3, 'a tree less is waited for');
  assert.strictEqual(cutHeld(st, hh), own + 3, 'and a tree more is reserved');
  // the felling home (its tasks away): all of the amount is reserved
  for (const pp of [st.plans.households.get(hh.id), ...hh.members.map((id) => st.plans.pawns?.get?.(id))])
    if (pp?.ahead) pp.ahead = pp.ahead.filter((s) => s.what.goal?.kind !== 'wood');
  Stores.put(st, hh, 'timber', t.n + 5 - Stores.heldOf(hh, 'timber'), 'felling');
  assert.strictEqual(cutHeld(st, hh), t.n, 'the trees home, the amount is reserved');
  assert.strictEqual(fill(st, hh, { site: { wood: 0 }, need: 99 }), 5, 'and a building leaves it');
  assert.strictEqual(cutLeft(st, hh), Infinity, 'it cuts what else is to spare');
  const i = Steps.householdTasks(st, hh.id, false).tasks.findIndex((x) => x.kind === 'firewood' && x.key === undefined);
  Steps.countTask(st, { type: 'household', id: hh.id }, i, 2);
  assert.strictEqual(cutLeft(st, hh), 2, 'the amount the player sets is all it cuts');
  assert.strictEqual(cutHeld(st, hh), 2, 'and all of it is reserved');
}
console.log(
  'firewood ok: two steps for every household, no cold day in a year; fell and firewood planned by hand, their refusals; the fire read; save and load; the outlook; a fell task of n loads brings n loads, and the timber held closes against its ledger; cut where timber of the household or of nobody lies, not of another; cut and fell on offer whatever the pile, the held-back timber not cut',
);
