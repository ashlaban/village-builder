// State invariants: checkState(st) returns a list of violations, each naming the record. A new state field or record gets its checks in its
// owner's file, tests/lib/invariants/<owner>.js (VB-1949), which this file joins in the order of OWNERS; what the checks share is here.
const { SYSTEMS } = require('../../src/load.js')['sim/rng'];
const { checkRoles } = require('./owner-caches.js');
const checked = new WeakMap(); // the record's length at the last check, by record
// Grain by crop (VB-347): an object of crops of CROPS with seed (Stores.CROP_LIST: not fallow, VB-348), none negative, and the sum the
// readers see (Stores.grainOf) is their sum.
const LOADED = require('../../src/load.js'),
  CROPS = VB['sim/crops'].CROPS;
function grainBad(g) {
  if (!g || typeof g !== 'object' || Array.isArray(g)) return true;
  let sum = 0;
  for (const c of Object.keys(g)) {
    if (
      !LOADED['sim/stores'].CROP_LIST.includes(c) ||
      !CROPS[c] ||
      !Number.isFinite(g[c]) ||
      g[c] < -1e-6 ||
      g[c] > 1e6
    )
      return true;
    sum += g[c];
  }
  return Math.abs(LOADED['sim/stores'].grainOf({ grain: g }) - sum) > 1e-9 * Math.max(1, sum);
}
// The owners' checks, in their declared order (VB-1949): a new field's invariant goes into its owner's file, tests/lib/invariants/<owner>.js.
const OWNERS = [
  'state',
  'saves',
  'clock',
  'climate',
  'decisions',
  'records',
  'ownership',
  'tenancy',
  'trust',
  'obligations',
  'plandays',
  'routes',
  'layout',
  'villagehours',
  'away',
  'fair',
  'dress',
  'ironwork',
  'courting',
  'births',
  'fostering',
  'dynasty',
  'villagename',
  'relations',
  'legs',
  'spread',
  'grazing',
  'facilityrecords',
  'claims',
  'sites',
  'passage',
  'walking',
  'deer',
  'dig',
  'work',
  'lying',
  'agents',
  'herds',
  'sleepers',
  'controller',
  'steps',
  'parts',
  'player',
  'asks',
  'offers',
  'terms',
  'advice',
  'wishes',
  'visits',
  'tradeparty',
  'building',
  'occasions',
];
const CHECKS = OWNERS.map((f) => require('./invariants/' + f + '.js'));
function checkState(st) {
  const bad = [],
    N = st.w.N,
    tileOk = (i) => Number.isInteger(i) && i >= 0 && i < N;
  // the open step of a household's land project (VB-123: the plan whose open step works under a stake), or null; a cottage's plan or a
  // small construction may stand before it in the list (VB-1411, VB-1414)
  // the staked open steps of household id's project plans (several side by side, VB-1651, VB-1668)
  const projectSteps = (id) => {
    const l = st.plans && st.plans.projects && st.plans.projects.household.get(id),
      out = [];
    for (const p of l || []) if (p.steps[p.open] && p.steps[p.open].stake) out.push(p.steps[p.open]);
    return out;
  };
  bad.push(...checkRoles(st, globalThis.VB));
  bad.push(...globalThis.VB['sim/graph'].check(st));
  // the clock (VB-235): st.tick, a non-negative whole count of 6-minute steps, is its source of truth; st.t is it in hours, whole steps
  // only (VB-244: the page keeps the part of a step)
  const TICKS = globalThis.VB['sim/rules'].TICKS;
  // the record of events (VB-075), the events appended since the last check: a kind, a time not after now, ids that exist
  // (a slot folded since, VB-199, is the index of a count of st.recordYears)
  const from = checked.get(st.record) || 0,
    Y = st.recordYears || [];
  // the twelve traits (VB-519): every pawn, living or dead, has the twelve, each finite within TRAITS.bounds; none keeps VB-249's diligence
  // beside them. Its hungry days: a whole number for a child, null once its values have set (tests/traits.js checks when)
  const TR = globalThis.VB['sim/rules'].TRAITS,
    [lo, hi] = TR.bounds;
  // skill at each type of work (VB-475; sim/skills): every pawn has one a type, each finite within TRAITS.bounds; a hand's pace over a work
  // leg is absent or within what the slowest and the fastest skill, with the worst and no mishap, give
  // (times a craft's rate, VB-360: from an untrained hand's to the best's); a pawn's crafts (pawn.skills) are absent, or crafts of SKILLS.crafts
  // each with a level within 0 to 1 and the hour it was set, not after now
  const SK = globalThis.VB['sim/skills'],
    SKS = SK.SKILLS,
    paceLo = SK.paceOf(0, 1) * Math.min(1, ...SKS.rate) - 1e-3,
    paceHi = SK.paceOf(1, 0) * Math.max(1, ...SKS.rate) + 1e-3;
  // a pawn's wish at the moving round (VB-680): absent or null (the default), else a ranking that holds each rung once, a farm that exists
  // or null, a pawn of the other sex or null, `by` absent or 'pawn' (authored by its controller, VB-1776); a living pawn's is not the
  // default written out unless authored
  const RUNGS = globalThis.VB['sim/wishes'].WISH.rungs;
  // random streams (VB-072): after seeding, exactly one stream per system, none shared, each a 32-bit state, none fixed by a test
  const keys = Object.keys(st.rng || {})
      .sort()
      .join(),
    streams = Object.values(st.rng || {});
  const within = (x, lo, hi) => Number.isFinite(x) && x >= lo && x <= hi;
  const memberOf = new Map();
  for (const h of st.households) {
    // the cold (VB-327): coldLog holds at most HUNGER.days days' cold, each 0..1, and is empty when warm that long; cold is its sum over
    // HUNGER.days, so 0 exactly when the log is empty
    const CL = h.coldLog,
      HD = globalThis.VB['sim/rules'].HUNGER.days;
    if (!Array.isArray(CL) || CL.length > HD || CL.some((x) => !within(x, 0, 1)))
      bad.push(`households[${h.id}]: coldLog ${JSON.stringify(CL)}`);
    else if (
      !within(h.cold, 0, 1) ||
      Math.abs(h.cold - CL.reduce((n, x) => n + x, 0) / HD) > 1e-9 ||
      CL.length > 0 !== CL.some((x) => x > 0)
    )
      bad.push(`households[${h.id}]: cold ${h.cold} against its log ${JSON.stringify(CL)}`);
    if (h.dissolved) {
      if (h.members.length) bad.push(`households[${h.id}]: dissolved but has members ${h.members}`);
      continue;
    }
    if (new Set(h.members).size !== h.members.length) bad.push(`households[${h.id}]: duplicate members ${h.members}`);
    for (const id of h.members) {
      // a member that exists, living, in no other household: the walk of ids (below)
      if (!memberOf.has(id)) memberOf.set(id, h.id);
    }
    if (
      h.holder !== null &&
      !h.members.includes(h.holder) &&
      !st.offers.some((o) => o.basis === 'inheritance' && o.gives.household === h.id) &&
      !(st.liveTrusts || []).some((i) => st.trusts[i].household === h.id)
    )
      bad.push(`households[${h.id}]: holder ${h.holder} is not a member`);
    if (grainBad(h.grain)) bad.push(`households[${h.id}]: grain ${JSON.stringify(h.grain)}`);
    for (const k of ['wood', 'peat', 'meals', 'flour'])
      if (!within(h.goods[k], 0, 1e6)) bad.push(`households[${h.id}]: ${k} is ${h.goods[k]}`);
    if (!within(h.hungryDays, 0, 1e6)) bad.push(`households[${h.id}]: hungryDays is ${h.hungryDays}`);
    // timber home and not yet cut (VB-1653): absent, or loads, a finite number not negative
    if (h.goods.timber !== undefined && !within(h.goods.timber, 0, 1e6))
      bad.push(`households[${h.id}]: timber is ${h.goods.timber}`);
    // the stone heap by rock (VB-733): loads of the stone's kinds, each a finite number, none negative
    const rocks = globalThis.VB['sim/goods'].kindsOf('stone');
    if (
      !h.stone ||
      typeof h.stone !== 'object' ||
      Object.keys(h.stone).some((k) => !rocks.includes(k) || !within(h.stone[k], 0, 1e6))
    )
      bad.push(`households[${h.id}]: stone is ${JSON.stringify(h.stone)}`);
    // the head's remembered yield (VB-767): a tally and a ring a source, none negative, at most FIELDS.memory years each, so 8 x 7 numbers
    if (h.yields) {
      const Y = VB['sim/yields'],
        M = VB['sim/rules'].FIELDS.memory;
      for (const s of Y.SOURCES) {
        const r = h.yields.ring[s];
        if (!within(h.yields.tally[s], s === 'deals' ? -1e9 : 0, 1e9))
          // deals are net: food given for goods is off them
          bad.push(`households[${h.id}]: yield tally ${s} is ${h.yields.tally[s]}`);
        if (!Array.isArray(r) || r.length > M || r.some((n) => !within(n, 0, 1e9)))
          bad.push(`households[${h.id}]: yield ring ${s} is ${JSON.stringify(r)}`);
      }
    }
    // the hand quern (VB-009): null, or a stone of a kind of the good (sandstone or granite; VB-733) made at a time not after now
    // and of a grade of workmanship, a whole number 0 to 4 (VB-761)
    if (
      h.quern !== null &&
      !(
        h.quern &&
        globalThis.VB['sim/goods'].kindRow('quern', h.quern.kind) &&
        Number.isFinite(h.quern.made) &&
        h.quern.made <= st.t &&
        Number.isInteger(h.quern.grade) &&
        h.quern.grade >= 0 &&
        h.quern.grade <= 4
      )
    )
      bad.push(`households[${h.id}]: quern ${JSON.stringify(h.quern)}`);
    // the cooking pot in use (VB-2216): undefined (never read), null (broken, no spare), or {kind 'clay', grade 0 to 4, end a number}
    const cp = h.cookpot;
    if (
      cp !== undefined &&
      cp !== null &&
      !(cp.kind === 'clay' && Number.isInteger(cp.grade) && cp.grade >= 0 && cp.grade <= 4 && Number.isFinite(cp.end))
    )
      bad.push(`households[${h.id}]: cookpot ${JSON.stringify(cp)}`);
    // the crockery in use (VB-2226): undefined (never read), or {wood, clay}, each null or {grade 0 to 4, end a number}
    const okWare = (x) =>
      x === null || (x && Number.isInteger(x.grade) && x.grade >= 0 && x.grade <= 4 && Number.isFinite(x.end));
    if (h.crockery !== undefined && !(h.crockery && okWare(h.crockery.wood) && okWare(h.crockery.clay)))
      bad.push(`households[${h.id}]: crockery ${JSON.stringify(h.crockery)}`);
    // the copper kettle in use (VB-739): absent, or {grade 0 to 4, end a number}
    const k1 = h.kettle;
    if (
      k1 !== undefined &&
      !(k1 && Number.isInteger(k1.grade) && k1.grade >= 0 && k1.grade <= 4 && Number.isFinite(k1.end))
    )
      bad.push(`households[${h.id}]: kettle ${JSON.stringify(k1)}`);
    // the hanging under way (VB-2280): absent, or {done a whole number of stints, skill their sum, order}
    const w1 = h.stitching;
    if (
      w1 !== undefined &&
      !(
        w1 &&
        Number.isInteger(w1.done) &&
        w1.done > 0 &&
        w1.skill >= 0 &&
        w1.skill <= w1.done + 1e-9 &&
        typeof w1.order === 'boolean'
      )
    )
      bad.push(`households[${h.id}]: stitching ${JSON.stringify(w1)}`);
    if (h.ironset !== undefined && !(h.ironset && Number.isFinite(h.ironset.end)))
      bad.push(`households[${h.id}]: ironset ${JSON.stringify(h.ironset)}`);
    // the iron pot in use (VB-2229): as the kettle
    if (h.ironpot !== undefined && !(h.ironpot && okWare(h.ironpot)))
      bad.push(`households[${h.id}]: ironpot ${JSON.stringify(h.ironpot)}`);
    // the whetstone in use and the grindstone (VB-743): null, or {kind of the good, grade 0 to 4, made not after now}; the spares whole counts by kind
    for (const [f, good] of [
      ['whetstone', 'whetstone'],
      ['grindstone', 'grindstone'],
    ]) {
      const q = h[f];
      if (
        q !== null &&
        !(
          q &&
          globalThis.VB['sim/goods'].kindRow(good, q.kind) &&
          Number.isFinite(q.made) &&
          q.made <= st.t &&
          Number.isInteger(q.grade) &&
          q.grade >= 0 &&
          q.grade <= 4
        )
      )
        bad.push(`households[${h.id}]: ${f} ${JSON.stringify(q)}`);
    }
    for (const k in h.whetstones)
      if (
        !globalThis.VB['sim/goods'].kindRow('whetstone', k) ||
        !Number.isInteger(h.whetstones[k]) ||
        h.whetstones[k] < 0
      )
        bad.push(`households[${h.id}]: whetstones ${k} is ${h.whetstones[k]}`);
    // dug loads (VB-359): whole loads, and no more than the stock a household digs to; its digging ground's tiles on the map
    if (!Number.isInteger(h.goods.clay) || h.goods.clay < 0 || h.goods.clay > globalThis.VB['sim/dig'].DIG.stock)
      bad.push(`households[${h.id}]: clay is ${h.goods.clay}`);
    // the ore heap by kind (VB-736): whole loads of a kind of ore, none negative; bog ore no more than the stock dug to, for DIG.blooms
    for (const k in h.ore || {})
      if (
        !globalThis.VB['sim/goods'].kindRow('ore', k) ||
        !Number.isInteger(h.ore[k]) ||
        h.ore[k] < 0 ||
        (k === 'bog' && h.ore[k] > globalThis.VB['sim/dig'].DIG.stock * globalThis.VB['sim/dig'].DIG.blooms)
      )
        bad.push(`households[${h.id}]: ore ${k} is ${h.ore[k]}`);
    // salt (VB-700): measures held, none or a finite amount; its spring, when searched, a tile of the map or -1
    if (h.goods.salt !== undefined && !(Number.isFinite(h.goods.salt) && h.goods.salt >= 0 && h.goods.salt <= 1e4))
      bad.push(`households[${h.id}]: salt is ${h.goods.salt}`);
    // iron and the tools (VB-701): blooms held, none or a finite amount; the tools' condition, when worn, from 0 to 1
    // the metal by kind (21 Dec 2026): a kind of metal, finite, none negative
    for (const k in h.metal || {})
      if (
        !globalThis.VB['sim/goods'].kindRow('metal', k) ||
        !(Number.isFinite(h.metal[k]) && h.metal[k] >= 0 && h.metal[k] <= 1e4)
      )
        bad.push(`households[${h.id}]: metal ${k} is ${h.metal[k]}`);
    // pots (VB-366): whole, none negative
    if (h.goods.pot !== undefined && !(Number.isInteger(h.goods.pot) && h.goods.pot >= 0 && h.goods.pot <= 1e4))
      bad.push(`households[${h.id}]: pots are ${h.goods.pot}`);
    // fence poles (VB-121): none, or a whole number held
    if (h.goods.poles !== undefined && !(Number.isInteger(h.goods.poles) && h.goods.poles >= 0 && h.goods.poles <= 1e3))
      bad.push(`households[${h.id}]: poles is ${h.goods.poles}`);
    if (
      h.saltAt !== undefined &&
      !(h.saltAt && (h.saltAt.tile === -1 || tileOk(h.saltAt.tile)) && tileOk(h.saltAt.house))
    )
      bad.push(`households[${h.id}]: saltAt ${JSON.stringify(h.saltAt)}`);
    if (
      h.digAt !== undefined &&
      !['clay', 'ore/bog', 'ore/iron', 'peat'].every((g) => h.digAt[g] === -1 || tileOk(h.digAt[g]))
    )
      bad.push(`households[${h.id}]: digAt ${JSON.stringify(h.digAt)}`);
    // VB-255: the hours its hands worked this season and the last, counted as their work is reckoned (sim/agents)
    const Wh = h.workHours;
    if (
      Wh !== undefined &&
      !(
        Array.isArray(Wh) &&
        Wh.length === 3 &&
        Number.isInteger(Wh[0]) &&
        Wh[1] >= 0 &&
        Wh[2] >= 0 &&
        Number.isFinite(Wh[1]) &&
        Number.isFinite(Wh[2])
      )
    )
      bad.push(`households[${h.id}]: workHours ${JSON.stringify(Wh)}`);
    // the catch waiting by the drying rack, and the household's boat: a shore tile next to water of the sea or a large lake (VB-300)
    if (h.goods.rackFish !== undefined && !within(h.goods.rackFish, 0, 1e6))
      bad.push(`households[${h.id}]: rack is ${h.goods.rackFish}`);
    const b = h.boat;
    if (
      b &&
      !(
        tileOk(b.tile) &&
        tileOk(b.house) &&
        st.w.water[b.water] === 1 &&
        Array.from({ length: 6 }, (_, k) => st.w.nb[b.tile * 6 + k]).includes(b.water) &&
        b.built <= st.t &&
        (b.tarred === undefined || (b.tarred >= b.built && b.tarred <= st.t))
      )
    )
      bad.push(`households[${h.id}]: boat ${JSON.stringify(b)}`);
    // out on a journey (st.away[].boat): one at a time, from the shore it is kept on
    const out = st.away.filter((s) => s.boat && s.boat.hh === h.id);
    if (out.length > 1 || (out.length && !(b && out[0].boat.home === b.tile && tileOk(out[0].boat.far))))
      bad.push(`households[${h.id}]: its boat is out on ${JSON.stringify(out.map((s) => [s.pawn, s.boat]))}`);
    if (h.goods.hide !== undefined && !(Number.isInteger(h.goods.hide) && h.goods.hide >= 0))
      bad.push(`households[${h.id}]: hides is ${h.goods.hide}`); // VB-424
    // wool to cloth (VB-362): fleeces in whole hanks' worth (TEXTILE.hanks a fleece) and hanks whole, not below 0; cloth five whole
    // counts by grade; the loom built at a time not after now
    const perFleece = globalThis.VB['sim/textile'].TEXTILE.hanks;
    for (const [k, by] of [
      ['wool', perFleece],
      ['yarn', 1],
    ])
      if (h.goods[k] !== undefined && !(Number.isInteger(h.goods[k] * by) && h.goods[k] >= 0))
        bad.push(`households[${h.id}]: ${k} is ${h.goods[k]}`);
    for (const k of ['cookpots', 'claysets', 'kettles', 'ironpots', 'hangings'])
      if (
        h[k] !== undefined &&
        !(Array.isArray(h[k]) && h[k].length === 5 && h[k].every((n) => Number.isInteger(n) && n >= 0))
      )
        bad.push(`households[${h.id}]: ${k} ${JSON.stringify(h[k])}`);
    if (
      h.cloth !== undefined &&
      !(Array.isArray(h.cloth) && h.cloth.length === 5 && h.cloth.every((n) => Number.isInteger(n) && n >= 0))
    )
      bad.push(`households[${h.id}]: cloth is ${JSON.stringify(h.cloth)}`);
    if (h.loom !== undefined && !(h.loom && h.loom.built <= st.t))
      bad.push(`households[${h.id}]: loom is ${JSON.stringify(h.loom)}`);
    if (h.ard !== undefined && !(h.ard && h.ard.built <= st.t))
      bad.push(`households[${h.id}]: ard is ${JSON.stringify(h.ard)}`);
    // shoes and harness (VB-911): pairs held, a finite number not below 0; the harness's condition in [0, 1]
    if (h.goods.shoes !== undefined && !(Number.isFinite(h.goods.shoes) && h.goods.shoes >= 0))
      bad.push(`households[${h.id}]: shoes is ${h.goods.shoes}`);
    if (h.harness !== undefined && !within(h.harness, 0, 1)) bad.push(`households[${h.id}]: harness is ${h.harness}`);
    // tar (VB-301): whole barrels; the pit null or on a tile of the map, in a village, dug at a time not after now
    if (h.goods.tar !== undefined && !(Number.isInteger(h.goods.tar) && h.goods.tar >= 0 && h.goods.tar <= 100))
      bad.push(`households[${h.id}]: tar is ${h.goods.tar}`);
    if (
      h.tarPit !== undefined &&
      h.tarPit !== null &&
      !(tileOk(h.tarPit.tile) && st.villages[h.tarPit.village] && h.tarPit.built <= st.t)
    )
      bad.push(`households[${h.id}]: tarPit ${JSON.stringify(h.tarPit)}`);
    if (b !== undefined && b !== null && typeof b !== 'object') bad.push(`households[${h.id}]: boat ${b}`);
    // carts (sim/carts): hand or ox, a condition above 0 and at most 1, out with no one or with a pawn; the misses a count
    if (!Array.isArray(h.carts) || !(Number.isInteger(h.cartMiss) && h.cartMiss >= 0))
      bad.push(`households[${h.id}]: carts ${JSON.stringify(h.carts)}, misses ${h.cartMiss}`);
    else
      for (const c of h.carts) {
        if (!(
          (c.kind === 'hand' || c.kind === 'ox') &&
          c.cond > 0 &&
          c.cond <= 1 &&
          c.built <= st.t &&
          (c.by === null || !!st.pawns[c.by])
        )) {
          bad.push(`households[${h.id}]: cart ${JSON.stringify(c)}`);
        }
        // a cart out with a dealer at the fair (VB-1478): its carrier carries its household's load
        if (
          c.fair !== undefined &&
          !(c.fair === true && c.by !== null && st.pawns[c.by].load && st.pawns[c.by].load.household === h.id && !c.at)
        )
          bad.push(`households[${h.id}]: cart ${JSON.stringify(c)} out at the fair with no load`);
        // a cart standing out (VB-649): no carrier, and a lying 'leftCart' load of the household names it, or a hand that has taken it up
        // is leading it home (the lying load goes as it is taken up, the cart is free once it is at the house: seen with VB-1586)
        if (
          c.at !== undefined &&
          !(
            c.by === null &&
            Number.isInteger(c.at.tile) &&
            c.at.t <= st.t &&
            ((st.lying || []).some(
              (l) =>
                l.kind === 'leftCart' &&
                l.owner.type === 'household' &&
                l.owner.id === h.id &&
                l.of.cart.kind === c.kind &&
                l.of.cart.built === c.built,
            ) ||
              // or a hand of the leftCart goal has taken its lying cart up and leads it home (the load in hand names it, VB-1814)
              st.agents.some(
                (a) =>
                  a &&
                  a.hand &&
                  a.hand.from &&
                  a.hand.from.cart &&
                  a.hand.from.cart.kind === c.kind &&
                  a.hand.from.cart.built === c.built &&
                  // (it leads it home for that household's task, even one that moved out to a booth of its own on the way)
                  (st.pawns[a.id].household === h.id ||
                    (a.job && a.job.owner.type === 'household' && a.job.owner.id === h.id)),
              ) ||
              // or a hand has taken it up and leads it home (the fetch's way back: the lying load is gone, the cart is home at the delivery; VB-1552 found the gap)
              [...st.jobs.values()].some(
                (j) =>
                  j.cart &&
                  j.cart.kind === c.kind &&
                  j.cart.built === c.built &&
                  j.claims.some((id) => st.agents[id].hand),
              ))
          )
        )
          bad.push(`households[${h.id}]: cart ${JSON.stringify(c)} stands out with no carrier's lying cart`);
      }
    // the larder holds foods eaten as they are (sim/goods FOODS, VB-259)
    const FOODS = globalThis.VB['sim/goods'].FOODS;
    for (const l of h.larder || [])
      if (!FOODS[l.kind] || !FOODS[l.kind].raw || FOODS[l.kind].held !== 'larder' || !within(l.n, 0, 1e6))
        bad.push(`households[${h.id}]: larder lot ${JSON.stringify(l)}`);
    // fresh food (sim/pot, VB-119): batches of fresh foods above 0, in day order, none from a later day, at most its keeping's days and one of a food (a batch
    // past its shelf life is held until the store is next touched, and read as gone)
    if (!Array.isArray(h.fresh)) bad.push(`households[${h.id}]: no fresh store`);
    else {
      const today = Math.floor(st.t / globalThis.VB['sim/rules'].DAY),
        per = {};
      for (let i = 0; i < h.fresh.length; i++) {
        const b = h.fresh[i];
        if (
          !FOODS[b.food] ||
          FOODS[b.food].held !== 'fresh' ||
          !(b.qty > 0) ||
          !within(b.qty, 0, 1e6) ||
          !Number.isInteger(b.day) ||
          b.day > today ||
          (i && h.fresh[i - 1].day > b.day)
        )
          bad.push(`households[${h.id}]: fresh batch ${JSON.stringify(b)}`);
        per[b.food] = (per[b.food] || 0) + 1;
      }
      for (const k in per)
        if (per[k] > globalThis.VB['sim/goods'].keepsDays(k) + 1)
          bad.push(`households[${h.id}]: ${per[k]} batches of ${k}`);
    }
    // help's seasonal ask (sim/help, VB-222): the season of the last ask, no later than this one
    if (
      h.askedIn !== undefined &&
      !(
        Number.isInteger(h.askedIn) &&
        h.askedIn >= 0 &&
        h.askedIn <= Math.floor(st.t / (VB['sim/rules'].SEASON_DAYS * VB['sim/rules'].DAY))
      )
    )
      bad.push(`households[${h.id}]: askedIn is ${h.askedIn}`);
    // a seed loan (sim/loans, VB-1973): the seed lent is either sown, held as seed (lent less sown, kept from the meal) or, its sowing
    // window closed, freed to be repaid in grain as a grain loan is (kept no longer, freed at the next meal); its window at most a year ahead
    if (h.seedLent !== undefined) {
      const r = h.seedLent;
      if (!(r.lent > 0 && r.sown >= 0 && r.sown <= r.lent + 1e-9 && r.until <= st.t + globalThis.VB['sim/rules'].YEAR))
        bad.push(`households[${h.id}]: seedLent ${JSON.stringify(r)} at ${st.t}`);
    }
    if (
      h.seedAskedIn !== undefined &&
      !(
        Number.isInteger(h.seedAskedIn) &&
        h.seedAskedIn <= Math.floor(st.t / (globalThis.VB['sim/rules'].SEASON_DAYS * globalThis.VB['sim/rules'].DAY))
      )
    )
      bad.push(`households[${h.id}]: seedAskedIn is ${h.seedAskedIn}`);
    // an ask for food that fell short, short of people (sim/help, VB-691): the day of it, no later than today
    if (
      h.fellShort !== undefined &&
      !(Number.isInteger(h.fellShort) && h.fellShort >= 0 && h.fellShort <= Math.floor(st.t / VB['sim/rules'].DAY))
    )
      bad.push(`households[${h.id}]: fellShort is ${h.fellShort}`);
    // VB-464: the year its holder, a client, was last made to owe its patron days: a whole year, not ahead of now
    if (
      h.clientIn !== undefined &&
      !(Number.isInteger(h.clientIn) && h.clientIn >= 0 && h.clientIn <= Math.floor(st.t / VB['sim/rules'].YEAR))
    )
      bad.push(`households[${h.id}]: clientIn is ${h.clientIn}`);
    // VB-459: the year (cal's, from 1) of its last harvest home: a whole year, not ahead of now
    if (
      h.harvestIn !== undefined &&
      !(Number.isInteger(h.harvestIn) && h.harvestIn >= 1 && h.harvestIn <= VB['sim/rules'].cal(st.t).year)
    )
      bad.push(`households[${h.id}]: harvestIn is ${h.harvestIn}`);
    // ale (VB-305): whole barrels, one count (Kim, 14 Dec 2026); the souring tally from 0 up to below 1, 0 with none held; the pours,
    // in order of time, each with the guests it served
    {
      const B = globalThis.VB['sim/rules'].BREW,
        n = (h.goods && h.goods.ale) || 0;
      if (!Number.isInteger(n) || n < 0) bad.push(`households[${h.id}]: ale not whole barrels: ${n}`);
      if (!(h.aleSour >= 0 && h.aleSour < 1) || (n === 0 && h.aleSour !== 0))
        bad.push(`households[${h.id}]: ale's tally ${h.aleSour} with ${n} held`);
      if (!Array.isArray(h.poured)) bad.push(`households[${h.id}]: no poured`);
      else {
        if (
          h.poured.some((x, i) => !(x.t <= st.t) || !Number.isInteger(x.n) || x.n < 1 || (i && h.poured[i - 1].t > x.t))
        )
          bad.push(`households[${h.id}]: invalid pours ${JSON.stringify(h.poured)}`);
        if (h.dissolved && (n || h.poured.length)) bad.push(`households[${h.id}]: dissolved with ale`);
      }
    }
    const f = st.farmsteads[h.farmstead];
    if (!f || f.household !== h.id) bad.push(`households[${h.id}]: farmstead ${h.farmstead} does not name it`);
    // VB-1314: the custom's time come and the holder holding out: {heir, since}, a pawn not the holder, since not after now
    const ex = h.expected;
    if (
      ex !== undefined &&
      ex !== null &&
      !(
        Object.keys(ex).join() === 'heir,since' &&
        Number.isInteger(ex.heir) &&
        !!st.pawns[ex.heir] &&
        Number.isFinite(ex.since) &&
        ex.since <= st.t &&
        h.holder !== ex.heir
      )
    )
      bad.push(`households[${h.id}]: expected ${JSON.stringify(ex)}`);
    // the index of lines (sim/records, VB-224): a household is found under its farm's line, or with none, its holder
    const line = f && f.line !== null && f.line !== undefined ? f.line : h.holder;
    if (line !== null && !globalThis.VB['sim/records'].householdsOfLine(st, line).includes(h.id))
      bad.push(`households[${h.id}]: not in the index of lines under ${line}`);
  }
  const ledgerKinds = globalThis.VB['sim/stores'].KINDS;
  const WOODS = ['wood', 'timber', 'stone'];
  // the woodpile and timber at a building site (VB-328), the stone heap (VB-332)
  const FISHES = ['fish', 'rackFish', 'dried fish', 'salt herring', 'gathered'];
  // the catch by the drying rack and the fish hung on it (VB-300), fresh food (VB-119)
  FISHES.push('flour');
  // VB-100: a village's common fields: each on its own tile, the village's, in use, with a stage a field has, its ids in order; and no farm's
  const STAGES = ['stubble', 'sown', 'growing', 'ripe', 'stooks', 'fallow', 'scrub'],
    farmFields = new Set();
  for (const f of st.farmsteads) for (const fd of f.fields) farmFields.add(fd.tile);
  // the village's wood (VB-326): every tile wooded (forest, or scrub the forest has grown on open land, VB-091), in no other village's wood
  // and not in use; within the cap
  const WOOD = globalThis.VB['sim/rules'].WOOD,
    { B } = globalThis.VB['world/biomes'],
    inWood = new Map();
  for (const v of st.villages) {
    if (!Array.isArray(v.wood) || v.wood.length > WOOD.cap) {
      bad.push(`villages[${v.id}]: wood is ${JSON.stringify(v.wood)}`);
      continue;
    }
    for (const t of v.wood) {
      const b = st.w.biome[t];
      if (!(b === B.FOREST || b === B.PINE || st.w.treesMax[t] > 0) || !(st.w.trees[t] > 0))
        bad.push(`villages[${v.id}]: wood tile ${t} is not wooded`);
      if (st.used.has(t)) bad.push(`villages[${v.id}]: wood tile ${t} is in use`);
      if (inWood.has(t)) bad.push(`villages[${v.id}]: wood tile ${t} is also village ${inWood.get(t)}'s`);
      inWood.set(t, v.id);
    }
  }
  // each culture's order of preference among farm-name generators (sim/names, VB-026): known generators, each once
  const gens = Object.keys(VB['sim/names'].FARM);
  const open = new Map();
  for (const u of st.unions) {
    if (u.end !== null && u.end < u.start) bad.push(`unions[${u.id}]: ends (${u.end}) before it starts (${u.start})`);
    if (u.end === null)
      for (const id of [u.a, u.b]) {
        if (open.has(id)) bad.push(`pawns[${id}]: open unions ${open.get(id)} and ${u.id}`);
        open.set(id, u.id);
      }
  }
  // nothing is built on a river tile (VB-111): houses, fields, fields in the making, plots and greens
  const onRiver = (t) => tileOk(t) && st.w.river[t] > 0;
  // worn paths (VB-094): counts finite and not negative, none on water; a stage from 0 to 3 that its count supports
  const { wear, worn } = st.w;
  // fish stocks (VB-117): from 0 to 1, set on a day not after today; below 1 or set only on a river or small lake tile, whose stock runs down
  const { fish, fishDay } = st.w;
  // wild food (VB-118): stocks from 0 to 1, set in a year not after this one; below 1 or set only on a forest or heath tile (a cleared tile keeps its stock)
  const { forage, forageYear } = st.w;
  // assignments numbered (VB-1405, VB-1750): the task in hand's number and one a charge minded, none above the count taken; a task held
  // once numbered has one, and a charge always
  const okN = (v, n) => v === null || (Number.isInteger(v) && v >= 1 && v <= n.assignments);
  // the hard rule (VB-461): no gift's grain changes place at once between two farmsteads, or from a village store to a household
  const VBc = globalThis.VB && globalThis.VB.count;
  // what the owners' checks share: the values above and this file's helpers
  const $ = {
    B,
    FISHES,
    LOADED,
    N,
    RUNGS,
    SK,
    SKS,
    STAGES,
    SYSTEMS,
    TICKS,
    TR,
    VBc,
    WOODS,
    Y,
    checkFollowers,
    checkGoodwill,
    checkHerds,
    checkKnown,
    checkMods,
    checkRel,
    checkStories,
    checkTies,
    checked,
    farmFields,
    fish,
    fishDay,
    forage,
    forageYear,
    from,
    gens,
    grainBad,
    hi,
    idBreaches,
    keys,
    knownOf,
    ledgerKinds,
    lo,
    memberOf,
    okN,
    onRiver,
    open,
    paceHi,
    paceLo,
    projectSteps,
    streams,
    tileOk,
    wear,
    within,
    worn,
  };
  for (const check of CHECKS) check(st, bad, $);
  return bad;
}
// Herds (sim/herds, VB-131): each listed by its living household and no other, or emptied with no household; counts whole and not negative;
// cattle heads unique, of a known kind, born in the past; a household's hay and larder not negative.
function checkHerds(st, bad) {
  const { HERD, YEAR } = VB['sim/rules'],
    seen = new Set(),
    whole = (n) => Number.isInteger(n) && n >= 0;
  for (const hd of st.herds) {
    const where = `herds[${hd.id}]`;
    // standing away (sim/droving, VB-674): at a farm of the map, on st.herdsAway, owned by a living household that does not list it, or
    // by nobody; only a herd standing away has animals and no household
    const standing = hd.at !== undefined;
    if (standing && !(Number.isInteger(hd.at) && st.farmsteads[hd.at])) bad.push(`${where}: stands at farm ${hd.at}`);
    if (standing !== (st.herdsAway || []).includes(hd.id))
      bad.push(`${where}: at ${hd.at}, ${standing ? 'not ' : ''}on herdsAway`);
    // VB-1667: a herd left at the landing its farm's house moved from stands at a tile of the map, away; at its own household's farm, or
    // passed on from there (to a household of another farm, or to nobody)
    if (hd.tile !== undefined && !(standing && Number.isInteger(hd.tile) && hd.tile >= 0 && hd.tile < st.w.N))
      bad.push(`${where}: stands at tile ${hd.tile}`);
    if (hd.household === null) {
      if (!standing && ((hd.head && hd.head.length) || hd.ewes || hd.rams || hd.lambs))
        bad.push(`${where}: animals but no household`);
      continue;
    }
    const hh = st.households[hd.household];
    // its household exists and stands: the walk of ids (below)
    if (hh && hh.herds.filter((id) => id === hd.id).length !== (standing ? 0 : 1))
      bad.push(`${where}: ${standing ? 'standing away but listed' : 'not listed once'} by household ${hd.household}`);
    if (!Number.isInteger(hd.home) || hd.home < 0 || hd.home >= st.w.N) bad.push(`${where}: home tile ${hd.home}`);
    if (hd.species === 'cattle') {
      for (const h of hd.head) {
        if (seen.has(h.id)) bad.push(`${where}: head ${h.id} twice`);
        seen.add(h.id);
        if (!(h.kind in HERD.hay) || h.kind === 'ewe' || h.kind === 'ram' || h.kind === 'lamb')
          bad.push(`${where}: head ${h.id} of kind ${h.kind}`);
        if (!(h.born <= st.t) || !['f', 'm'].includes(h.sex))
          bad.push(`${where}: head ${h.id} born ${h.born}, sex ${h.sex}`);
        // a cow's last calving (VB-135): a game year since she was born, not in the future, and only a cow's (a heifer calves as she turns 3)
        if (
          h.calved !== undefined &&
          (!Number.isInteger(h.calved) ||
            h.calved > Math.floor(st.t / YEAR) + 1 ||
            h.calved * YEAR < h.born ||
            h.kind !== 'cow')
        )
          bad.push(`${where}: head ${h.id} (${h.kind}) calved in year ${h.calved}`);
      }
    } else if (hd.species === 'sheep') {
      for (const k of ['ewes', 'rams', 'lambs']) if (!whole(hd[k])) bad.push(`${where}: ${k} is ${hd[k]}`);
    } else bad.push(`${where}: species ${hd.species}`);
    // cull lists (sim/byre, VB-134) name animals that are there: a head of the herd, or a lot of `lot` sheep of a kind (VB-1682), together
    // no more than the flock has
    const n = { ewe: hd.ewes, ram: hd.rams, lamb: hd.lambs };
    for (const e of hd.cull || []) {
      if (
        hd.species === 'cattle'
          ? !hd.head.some((h) => h.id === e.head)
          : !(Number.isInteger(e.lot) && e.lot >= 1 && (n[e.sheep] -= e.lot) >= 0)
      )
        bad.push(`${where}: cull entry ${JSON.stringify(e)} names no animal`);
    }
    if (!whole(hd.lean || 0) || !whole(hd.unfed || 0)) bad.push(`${where}: lean ${hd.lean}, unfed ${hd.unfed}`);
    // fleeces grown and not yet shorn (sim/byre, VB-679): a sheep flock's, a whole number, one or more
    if (hd.fleece !== undefined && (hd.species !== 'sheep' || !whole(hd.fleece) || hd.fleece < 1))
      bad.push(`${where}: fleece ${hd.fleece}`);
    // herding (sim/grazing, VB-136): out with a living pawn, of the household or one working off days it owes it (VB-462, VB-463's keep: the
    // job is the household's, whoever takes it), or by the farm; taken out last on a past day, or never (-1)
    if (!(Number.isInteger(hd.herded) && hd.herded >= -1 && hd.herded <= Math.floor(st.t / 24)))
      bad.push(`${where}: herded on day ${hd.herded}`);
    if (
      hd.afield !== undefined &&
      !(hd.afield === true && hh && hh.pasture && hd.at === undefined && hd.herder === null)
    )
      bad.push(`${where}: on the pasture ${hd.afield}, at ${hd.at}, with ${hd.herder}`);
    // the household's kept pasture (sim/grazing, VB-136): absent, or a tile of the map chosen on a past day
    const pa = hh && hh.pasture;
    if (
      pa !== undefined &&
      !(
        pa &&
        Number.isInteger(pa.tile) &&
        pa.tile >= 0 &&
        pa.tile < st.w.N &&
        Number.isInteger(pa.since) &&
        pa.since <= Math.floor(st.t / 24)
      )
    )
      bad.push(`households[${hd.household}]: pasture ${JSON.stringify(pa)}`);
  }
  if (
    st.herdsAway !== undefined &&
    !(
      Array.isArray(st.herdsAway) &&
      st.herdsAway.length &&
      new Set(st.herdsAway).size === st.herdsAway.length &&
      st.herdsAway.every((id) => st.herds[id] && st.herds[id].at !== undefined)
    )
  )
    bad.push(`herdsAway: ${JSON.stringify(st.herdsAway)}`);
  for (const hh of st.households) {
    for (const id of hh.herds || [])
      if (!st.herds[id] || st.herds[id].household !== hh.id)
        bad.push(`households[${hh.id}]: lists herd ${id}, not its own`);
    if (!(Number.isFinite(hh.haySpoilt) && hh.haySpoilt >= 0))
      bad.push(`households[${hh.id}]: haySpoilt is ${hh.haySpoilt}`);
    if (!(hh.goods.hay >= 0)) bad.push(`households[${hh.id}]: hay is ${hh.goods.hay}`);
    const KINDS = ['meat', 'salt meat', 'smoked meat', 'milk', 'butter', 'dried fish', 'salt herring'];
    for (const l of hh.larder || [])
      if (!(l.n > 0 && KINDS.includes(l.kind) && Number.isFinite(l.until)))
        bad.push(`households[${hh.id}]: larder lot ${JSON.stringify(l)}`);
    if (hh.manure !== undefined && !(hh.manure >= 0)) bad.push(`households[${hh.id}]: manure ${hh.manure}`); // VB-137
    if (hh.goods.wool !== undefined && !(hh.goods.wool >= 0)) bad.push(`households[${hh.id}]: wool ${hh.goods.wool}`); // VB-144
    if (hh.spoilt !== undefined && !(hh.spoilt >= 0)) bad.push(`households[${hh.id}]: spoilt ${hh.spoilt}`); // grain lost in store (balance review)
  }
  // a field's soil (VB-137) between the floor that harvests wear it to and the cap manure raises it to
  const { SOIL, CROPS } = VB['sim/crops'];
  for (const f of st.farmsteads)
    for (const fd of f.fields) {
      if (!Object.prototype.hasOwnProperty.call(CROPS, fd.crop))
        bad.push(`farmsteads[${f.id}].fields[${fd.id}]: crop ${fd.crop} is not in the table`); // VB-346
      if (!(fd.nutrients >= SOIL.floor - 1e-9 && fd.nutrients <= Math.max(SOIL.cap, SOIL.fresh) + 1e-9))
        bad.push(`farmsteads[${f.id}].fields[${fd.id}]: soil ${fd.nutrients}`);
      if (!(Number.isFinite(fd.tilth) && fd.tilth >= 0 && fd.tilth <= VB['sim/soil'].TILTH.max && fd.tilthAt <= st.t))
        bad.push(`farmsteads[${f.id}].fields[${fd.id}]: tilth ${fd.tilth} at ${fd.tilthAt}`); // VB-717
      if (
        fd.ditch !== undefined &&
        !(fd.ditch >= 0 && fd.ditch <= 1 && Number.isFinite(fd.ditchAt) && fd.ditchAt <= st.t)
      )
        bad.push(`farmsteads[${f.id}].fields[${fd.id}]: ditch ${fd.ditch} at ${fd.ditchAt}`); // VB-721
      if (
        fd.surplus !== undefined &&
        !(
          fd.surplus >= 0 &&
          fd.surplus <= VB['sim/soil'].TILTH.surplus + 1e-9 &&
          fd.surplusYear <= Math.floor(st.t / VB['sim/rules'].YEAR)
        )
      )
        bad.push(`farmsteads[${f.id}].fields[${fd.id}]: surplus ${fd.surplus} in year ${fd.surplusYear}`); // VB-718
      // VB-348: a fallow field is never sown; a sown field's crop has seed; a winter crop stands across the year's turn, any other is not
      // standing in winter; a rest mark is 0.5 or 1
      const C = CROPS[fd.crop] || {},
        at = `farmsteads[${f.id}].fields[${fd.id}]`,
        standing = ['sown', 'growing', 'ripe'].includes(fd.stage);
      if (C.fallow && (fd.sown !== null || fd.patches || standing || fd.stage === 'stooks'))
        bad.push(`${at}: fallow but ${fd.stage}, sown ${fd.sown}`);
      if (fd.patches !== undefined && !(fd.stage === 'stubble' && fd.patches > 0 && fd.patches <= 49))
        bad.push(`${at}: ${fd.patches} patches sown, ${fd.stage}`);
      if (fd.cut !== undefined && !(fd.stage === 'ripe' && fd.cut > 0 && fd.cut <= 49 && fd.held >= 0))
        bad.push(`${at}: ${fd.cut} patches reaped, ${fd.stage}, ${fd.held} held`);
      if (fd.sown !== null && !(C.seed > 0)) bad.push(`${at}: sown with ${fd.crop}, which has no seed`);
      if (
        standing &&
        Math.floor(st.t / VB['sim/rules'].DAY / VB['sim/rules'].SEASON_DAYS) % 4 === 3 &&
        !C.winter &&
        f.household !== null
      )
        bad.push(`${at}: ${fd.crop} ${fd.stage} in winter`);
      if (fd.rest !== undefined && fd.rest !== 0.5 && fd.rest !== 1) bad.push(`${at}: rest ${fd.rest}`);
    }
  // VB-350: a field's rotation is a known key, the same on every field of its farm (and barley every year on a village's common field);
  // its step is inside the rotation, and the field's crop is the step's course; a village's usual rotation is a known key
  // (its own courses in its rotation's place where its head laid them out: on every field of the farm, as many on each, one to five)
  const { ROTATIONS, farmCourses, manyCrops } = VB['sim/crops'];
  const rotOk = (fd, at, only) => {
    const R = fd.courses ? fd : ROTATIONS[fd.rotation];
    if (!R || (only && fd.rotation !== only)) bad.push(`${at}: rotation ${fd.rotation}`);
    else if (
      !(Number.isInteger(fd.step) && fd.step >= 0 && fd.step < R.courses.length) ||
      (R.courses[fd.step] !== fd.crop) !== (fd.turn === true)
    )
      bad.push(`${at}: step ${fd.step} of ${fd.rotation} with ${fd.crop}${fd.turn ? ', out of turn' : ''}`); // VB-355: out of turn, another crop than its course's
    if (fd.turn !== undefined && fd.turn !== true) bad.push(`${at}: turn ${fd.turn}`);
  };
  for (const f of st.farmsteads)
    for (const fd of f.fields) rotOk(fd, `farmsteads[${f.id}].fields[${fd.id}]`, f.fields[0].rotation);
  for (const f of st.farmsteads) {
    const n = f.fields.map((fd) => (fd.courses ? fd.courses.length : 0));
    if (f.fields.some((fd) => fd.bare && fd.bare.length !== fd.courses?.length))
      bad.push(`farmsteads[${f.id}]: a field without dung in other years than it has crops`);
    if (n.some((x) => x !== n[0] || x > 5) || f.fields.some((fd) => fd.courses?.some((k) => !VB['sim/crops'].CROPS[k])))
      bad.push(`farmsteads[${f.id}]: courses ${JSON.stringify(f.fields.map((fd) => fd.courses))}`);
  }
  // the farms' pastures (sim/grazing): no tile in two that the rule laid out, but where one claims it of the other (sim/grassclaims); the milk there, and that on its way with a living pawn
  const grazedBy = new Map(),
    claimed = new Set(VB['sim/grassclaims'].claimsNow(st).flatMap((c) => c.claim.tiles));
  for (const id of st.liveHouseholds || []) {
    const g = st.households[id].grazing;
    if (!g) continue;
    if (!(g.milk === undefined || g.milk >= 0) || (g.pail && !(g.pail.n >= 0 && st.pawns[g.pail.by]?.died === null)))
      bad.push(`households[${id}]: milk ${g.milk}, pail ${JSON.stringify(g.pail)}`);
    if (g.drawn || !st.households[id].herds.length) continue;
    for (const t of g.tiles) {
      if (grazedBy.has(t) && !claimed.has(t))
        bad.push(`tile ${t} in the pastures of households ${grazedBy.get(t)} and ${id}`);
      grazedBy.set(t, id);
    }
  }
  for (const hh of st.households) {
    // the head's plan of its animals (sim/herdplan): 1 to 5 years, each its meadows once, and its culls by row
    const P = hh.herdPlan;
    if (
      P !== undefined &&
      !(
        Number.isInteger(P.from) &&
        P.years.length >= 1 &&
        P.years.length <= 5 &&
        P.years.every(
          (y) =>
            new Set(y.mow).size === y.mow.length &&
            (y.land === undefined || new Set(y.land).size === y.land.length) &&
            Object.entries(y.cull).every(
              ([k, l]) => LOADED['sim/herdpicks'].HERD_ROWS.includes(k) && l.every(Number.isInteger),
            ),
        )
      )
    )
      bad.push(`households[${hh.id}]: herdPlan ${JSON.stringify(P)}`);
  }
  for (const f of st.farmsteads) {
    // VB-355: the household whose head chose the farm's rotation to keep; VB-353: the farm's first rotation, the crops it keeps seed of
    if (f.firstRotation !== undefined && !VB['sim/crops'].ROTATIONS[f.firstRotation])
      bad.push(`farmsteads[${f.id}]: firstRotation ${f.firstRotation}`);
    if (
      f.keeps !== undefined &&
      !(Array.isArray(f.keeps) && f.keeps.every((k) => LOADED['sim/stores'].CROP_LIST.includes(k)))
    )
      bad.push(`farmsteads[${f.id}]: keeps ${f.keeps}`);
    if (f.rotationBy !== undefined && !(Number.isInteger(f.rotationBy) && st.households[f.rotationBy]))
      bad.push(`farmsteads[${f.id}]: rotationBy ${f.rotationBy}`);
    // VB-351: the crop last lost on the farm, and the year, kept only where its rotation has two crops or more
    if (
      f.failed !== undefined &&
      !(
        f.failed &&
        LOADED['sim/stores'].CROP_LIST.includes(f.failed.crop) &&
        Number.isInteger(f.failed.year) &&
        f.fields.length &&
        manyCrops(farmCourses(f.fields))
      )
    )
      bad.push(`farmsteads[${f.id}]: failed ${JSON.stringify(f.failed)}`);
  }
  for (const v of st.villages) {
    if (!ROTATIONS[v.rotation]) bad.push(`villages[${v.id}]: rotation ${v.rotation}`);
    for (const fd of v.commonFields || []) rotOk(fd, `villages[${v.id}].commonFields[${fd.id}]`, 'every');
  }
}
// Goodwill balances (sim/relations, VB-217): none for the dead or with them, at most GOODWILL.cap, each {v, t} with v non-zero and finite,
// t no later than now, mirrored exactly on the other pawn ({v: -v, t}).
const within = (x, lo, hi) => Number.isFinite(x) && x >= lo - 1e-9 && x <= hi + 1e-9;
// VB-523: a pawn's stories: the living only, at most STORY.keep, each of a live story once, its values within bounds
function checkKnown(st, p, bad) {
  const { STORY } = VB['sim/stories'];
  if (!p.alive) {
    bad.push(`pawns[${p.id}]: dead and holding stories`);
    return;
  }
  if (!Array.isArray(p.known) || p.known.length > STORY.keep) {
    bad.push(`pawns[${p.id}]: ${p.known.length} stories held, over ${STORY.keep}`);
    return;
  }
  const seen = new Set();
  for (const e of p.known) {
    const where = `pawns[${p.id}].known<${e.story}>`;
    if (!st.stories || !st.stories.has(e.story)) bad.push(`${where}: no live story`);
    if (seen.has(e.story)) bad.push(`${where}: held twice`);
    seen.add(e.story);
    if (
      !within(e.v, -1, 1) ||
      !(Number.isInteger(e.hops) && e.hops >= 0) ||
      !within(e.s, 0, 1) ||
      !(e.t <= st.t) ||
      !Array.isArray(e.zeal) ||
      e.zeal.length !== 2 ||
      !e.zeal.every((z) => within(z, 0, 1)) ||
      typeof e.first !== 'boolean' ||
      (e.from !== undefined && e.from !== null && !(Number.isInteger(e.from) && st.pawns[e.from] && e.from !== p.id))
    )
      bad.push(`${where}: ${JSON.stringify(e)}`);
  }
}
// VB-523: each live story is held by as many living pawns as `held` says, at least one; its kind and parties known
function checkStories(st, bad) {
  if (!st.stories) return;
  const { STORY } = VB['sim/stories'],
    n = new Map();
  for (const id of st.living) for (const e of st.pawns[id].known || []) n.set(e.story, (n.get(e.story) || 0) + 1);
  for (const [id, s] of st.stories) {
    if (
      s.id !== id ||
      !STORY.kinds[s.kind] ||
      !st.pawns[s.subject] ||
      (s.other !== null && !st.pawns[s.other]) ||
      !within(s.v, -1, 1) ||
      !(id < st.storySeq) ||
      (s.lie !== undefined && (s.lie !== true || !st.pawns[s.by] || !['enemy', 'player'].includes(s.why))) ||
      (s.counter !== undefined && !(Number.isInteger(s.counter) && s.counter > id))
    )
      bad.push(`stories<${id}>: ${JSON.stringify(s)}`);
    if (s.held !== (n.get(id) || 0) || s.held < 1)
      bad.push(`stories<${id}>: held ${s.held}, by ${n.get(id) || 0} living pawns`);
  }
}
function checkGoodwill(st, p, bad) {
  const { GOODWILL } = VB['sim/rules'];
  if (!p.alive) {
    bad.push(`pawns[${p.id}]: dead with a goodwill map`);
    return;
  }
  if (p.goodwill.size > GOODWILL.cap)
    bad.push(`pawns[${p.id}]: ${p.goodwill.size} goodwill balances, over the cap of ${GOODWILL.cap}`);
  for (const [j, e] of p.goodwill) {
    const where = `pawns[${p.id}].goodwill<${j}>`,
      q = st.pawns[j],
      m = q && q.goodwill && q.goodwill.get(p.id);
    if (j === p.id || !q || !q.alive) {
      bad.push(`${where}: not a living other pawn`);
      continue;
    }
    if (!(Number.isFinite(e.v) && e.v !== 0 && e.t <= st.t)) bad.push(`${where}: ${JSON.stringify(e)} at ${st.t}`);
    if (!m || m.v !== -e.v || m.t !== e.t) bad.push(`${where}: no exact mirror on pawn ${j}`);
  }
}
// Familiarity (sim/relations, VB-127): a living pawn's ties are to other pawns, living or dead since its last renormalisation, finite and
// above 0, at most SOCIAL.ties.cap of them (or its near kin, if more); its scale's start is no later than now, and its waking hours at
// home today are a whole number within the talk hours. (The kin floor is checked in tests/relations.js.)
function checkTies(st, p, bad) {
  const { SOCIAL } = VB['sim/ties'],
    TIES = SOCIAL.ties,
    T = SOCIAL.talk;
  if (!(Number.isFinite(p.tieT) && p.tieT <= st.t)) bad.push(`pawns[${p.id}]: tieT ${p.tieT} at ${st.t}`);
  if (!(Number.isInteger(p.homeHours) && p.homeHours >= 0 && p.homeHours <= T.to - T.from))
    bad.push(`pawns[${p.id}]: homeHours ${p.homeHours}`);
  if (!p.alive) return;
  const kin = VB['sim/records'].kinNear(st, p.id).filter((q) => st.pawns[q].alive);
  if (p.ties.size > Math.max(TIES.cap, kin.length))
    bad.push(`pawns[${p.id}]: ${p.ties.size} ties, over the cap of ${TIES.cap}`);
  for (const [j, w] of p.ties) {
    const q = st.pawns[j];
    // a tie to one who died is dropped at the death, or, if that pawn had dropped its own tie, when this pawn next renormalises; a death in the very hour of its renormalising (died == tieT) counts as since
    if (j === p.id || !q || (!q.alive && !(q.died >= p.tieT)))
      bad.push(`pawns[${p.id}].ties<${j}>: not a living other pawn, nor one dead since ${p.tieT}`);
    if (!(Number.isFinite(w) && w > 0)) bad.push(`pawns[${p.id}].ties<${j}>: ${w}`);
  }
}
// Relationship records (sim/relations): about a living other pawn, with known memories within their caps (only of kinds in
// SOCIAL.memories: talk leaves none, VB-240), and none for the dead. Bands (pawn.bands): 1 or -1, about another pawn, none for the dead,
// and agreeing with the opinion within SOCIAL.back and the most it can drift with nothing touching the pair between the season's checks
// (fadeRelations): a tie's affinity fading for a season, each memory fading for a season, and the housemate's bond lost.
function checkRel(st, p, bad) {
  const { SEASON_DAYS, YEAR_DAYS } = VB['sim/rules'],
    { SOCIAL } = VB['sim/ties'],
    R = VB['sim/relations'];
  if (!p.alive) {
    if (p.rel.size) bad.push(`pawns[${p.id}]: dead with ${p.rel.size} relationship records`);
    if (p.bands && p.bands.size) bad.push(`pawns[${p.id}]: dead with ${p.bands.size} bands`);
    return;
  }
  if (!(p.bands instanceof Map)) bad.push(`pawns[${p.id}]: no bands`);
  else {
    let drift = SOCIAL.affinity.weight * (1 - Math.pow(2, -SEASON_DAYS / YEAR_DAYS)) + SOCIAL.situational.housemate;
    for (const k in SOCIAL.memories)
      drift += (Math.abs(SOCIAL.memories[k].cap) * SEASON_DAYS) / SOCIAL.memories[k].days;
    for (const [j, band] of p.bands) {
      const where = `pawns[${p.id}].bands<${j}>`,
        q = st.pawns[j];
      if (j === p.id || !q) {
        bad.push(`${where}: no such other pawn`);
        continue;
      }
      if (band !== 1 && band !== -1) bad.push(`${where}: band is ${band}`);
      if (!q.alive) continue; // dropped at the season's pass
      const o = R.opinionOf(st, p.id, j),
        slack = SOCIAL.back + drift + 1e-9;
      if (band === 1 ? o < SOCIAL.closeFriend - slack : o > SOCIAL.enemy + slack)
        bad.push(`${where}: band ${band} at opinion ${o.toFixed(3)}`);
    }
  }
  for (const [j, r] of p.rel) {
    const where = `pawns[${p.id}].rel<${j}>`;
    if (j === p.id || !st.pawns[j]) bad.push(`${where}: no such other pawn`);
    const kinds = Object.keys(r.mem);
    if (!kinds.length) bad.push(`${where}: no memories`);
    for (const k of kinds) {
      const K = SOCIAL.memories[k],
        m = r.mem[k];
      if (!K) {
        bad.push(`${where}: unknown memory ${k}`);
        continue;
      }
      // a breach is felt by honour, its cap up to the most of TRAITS.acts.honour.breach (VB-520)
      const T = globalThis.VB['sim/rules'].TRAITS,
        felt = T.breach.includes(k) ? Math.max(...T.acts.honour.breach) : 1;
      const cap = K.cap * felt,
        lo = Math.min(0, cap),
        hi = Math.max(0, cap);
      if (!(Number.isFinite(m.v) && m.v >= lo - 1e-9 && m.v <= hi + 1e-9))
        bad.push(`${where}: ${k} is ${m.v}, outside 0..${cap}`);
      if (!(m.t <= st.t)) bad.push(`${where}: ${k} remembered at ${m.t}, after now (${st.t})`);
    }
  }
}
// A pawn's event modifiers (pawn.mods, sim/mood, VB-062): a list of {key, until}, each key one of sim/mood's event modifiers and at
// most once, until a finite game hour no further ahead than its modifier lasts.
function checkMods(st, p, bad) {
  const { DAY } = VB['sim/rules'],
    { MOOD } = VB['sim/mood'],
    { EVENT } = VB['sim/mood'];
  if (!Array.isArray(p.mods)) return void bad.push(`pawns[${p.id}].mods: ${JSON.stringify(p.mods)}, not a list`);
  const seen = new Set();
  for (const m of p.mods) {
    const where = `pawns[${p.id}].mods<${m && m.key}>`;
    if (!m || !EVENT.includes(m.key)) {
      bad.push(`${where}: unknown modifier`);
      continue;
    }
    if (seen.has(m.key)) bad.push(`${where}: twice`);
    seen.add(m.key);
    if (!Number.isFinite(m.until)) bad.push(`${where}: until is ${m.until}`);
    else if (m.until > st.t + MOOD[m.key].days * DAY + 1e-9)
      bad.push(`${where}: until ${m.until}, past ${MOOD[m.key].days} days from now`);
  }
}
module.exports = { checkState }; // and checkCaches, CACHES_UNCOMPARED, at the end

// VB-708: pawn.looksTo, a living pawn or null; nobody looks to itself, nor in a cycle, nor while dead; and the index of followers by lord, when
// built, is exactly the living pawns' looksTo
function checkFollowers(st, bad) {
  const seen = new Map();
  for (const p of st.pawns) {
    const l = p.looksTo;
    if (l === undefined || l === null) continue;
    const where = `pawns[${p.id}].looksTo`;
    if (!Number.isInteger(l) || !st.pawns[l]) {
      bad.push(`${where} is ${l}`);
      continue;
    }
    if (!p.alive) {
      bad.push(`${where}: dead and looks to ${l}`);
      continue;
    }
    if (l === p.id) bad.push(`${where}: looks to itself`);
    for (let x = l, n = 0; x !== null && x !== undefined; x = st.pawns[x].looksTo, n++)
      if (x === p.id || n > st.pawns.length) {
        bad.push(`${where}: a cycle of lords through ${l}`);
        break;
      }
    if (!seen.has(l)) seen.set(l, new Set());
    seen.get(l).add(p.id);
  }
  if (!st.followers) return;
  const key = (m) =>
    [...m]
      .map(([k, v]) => `${k}:${[...v].sort((a, b) => a - b).join(',')}`)
      .sort()
      .join(' ');
  if (key(st.followers) !== key(seen)) bad.push("st.followers does not match the pawns' looksTo");
}

// VB-1685: the declared caches (@state lines marked @cache, VB-1942) against a fresh derivation each, with no lag: cheap enough to run after every
// verb (tests/caches.js). The others are named in CACHES_UNCOMPARED with the reason no derivation is compared.
const CACHES_UNCOMPARED = {
  'st.stepAt': 'the clock marks of the step under way, not derived from other state',
  'st.pathCache': 'a memo of route searches keyed by their inputs; checkState bounds it',
  'st.routeKept': 'the routes kept for a day, a memo; checkState bounds it',
  'st.routeCosts': 'a memo of route costs keyed by their inputs',
  'st.daysToday':
    "rebuilt from the levies' days named at each day's first step, a day's compiled index by design (sim/days, sim/levies)",
  'village.fishing': 'the reach test as of the farms it counted, tested again at a new farm by design (sim/drying)',
};
function checkCaches(st, { crowding = true } = {}) {
  const VB = globalThis.VB,
    bad = [...checkRoles(st, VB), ...VB['sim/graph'].check(st)]; // pawn.role; pawn.household, household.members, st.graph
  for (const [key, expected] of [
    ['living', st.pawns.filter((p) => p.alive).map((p) => p.id)],
    ['liveHouseholds', st.households.filter((h) => !h.dissolved).map((h) => h.id)],
  ])
    if (!Array.isArray(st[key]) || st[key].join() !== expected.join())
      bad.push(`${key}: live index differs from its source records`);
  const titleAt = VB['sim/ownership'].titleAt,
    partyCode = (p) => (p.type === 'household' ? p.id + 1 : -p.id - 1);
  if (st.owner)
    for (const f of st.farmsteads) {
      const farm = f.household === null ? -f.village - 1 : f.household + 1;
      for (const tile of [f.house, ...f.fields.map((fd) => fd.tile), ...(f.meadows || []).map((m) => m.tile)]) {
        const t = titleAt(st, tile),
          want = t ? partyCode(t.user) : farm; // VB-311: a title's user works its holding
        if (st.owner[tile] !== want)
          bad.push(`farmsteads[${f.id}]: owner cache on tile ${tile} is ${st.owner[tile]}, expected ${want}`);
      }
    }
  const Cr = VB['sim/crowding'];
  if (crowding && st.crowdN)
    for (const id of st.liveHouseholds) {
      const n = Cr.fresh(st, id);
      if (st.crowdN[id] !== n || st.crowd[id] !== Cr.factorOf(n))
        bad.push(`crowding: household ${id} holds ${st.crowdN[id]}, a fresh count gives ${n}`);
    }
  if (st.trusts || st.liveTrusts) {
    const open = (st.trusts || []).filter((t) => t.end === null).map((t) => t.id);
    if ((st.liveTrusts || []).join() !== open.join()) bad.push('trusts: liveTrusts differs from the open records');
  }
  if (st.obligations || st.obligationsDue || st.obligationsBy) {
    const made = VB['sim/obligations'].rebuilt(st);
    if (JSON.stringify(made.due) !== JSON.stringify(st.obligationsDue))
      bad.push('obligations: the due-queue is not the running ones');
    for (const as of ['debtor', 'creditor']) {
      const have = st.obligationsBy ? st.obligationsBy[as] : {},
        keys = Object.keys(made.by[as]).sort();
      if (
        JSON.stringify(Object.keys(have).sort()) !== JSON.stringify(keys) ||
        keys.some((k) => JSON.stringify(have[k]) !== JSON.stringify(made.by[as][k]))
      )
        bad.push(`obligations: the ${as}s' lists differ from the live records`);
    }
  }
  if (st.courtships !== undefined) {
    const men = st.pawns
      .filter((p) => p.courting !== undefined && p.courting !== null && p.sex === 'm')
      .map((p) => p.id);
    if ([...st.courtships].sort((a, b) => a - b).join() !== men.join())
      bad.push(`courtships ${JSON.stringify(st.courtships)}: the courting men are ${men.join()}`);
  }
  if (Array.isArray(st.asking) && st.askingBy) {
    const Rec = VB['sim/records'],
      want = {},
      by = st.askingBy;
    for (const e of st.asking) {
      const v = Rec.settlementIdOf(st, st.pawns[e.pawn]);
      if (v !== null) (want[v] = want[v] || []).push(e.pawn + '@' + e.t);
    }
    const key = (a) =>
      a
        .slice()
        .sort((x, y) => x.split('@')[1] - y.split('@')[1] || x.split('@')[0] - y.split('@')[0])
        .join();
    for (const v of new Set([...Object.keys(want), ...Object.keys(by)]))
      if (key((by[v] || []).map((e) => e.pawn + '@' + e.t)) !== key(want[v] || []))
        bad.push(`askingBy[${v}]: differs from the queue`);
  }
  for (const s of st.away || [])
    if (!st.agents[s.pawn] || st.agents[s.pawn].away !== s.id)
      bad.push(`away ${s.id}: its pawn's agent.away is ${st.agents[s.pawn] && st.agents[s.pawn].away}`);
  for (const a of st.agents || [])
    if (a && a.away !== undefined && !(st.away || []).some((s) => s.id === a.away && s.pawn === a.id))
      bad.push(`agent ${a.id}: away ${a.away}, no such stay`);
  checkFollowers(st, bad);
  return bad.filter((e) => !/looksTo/.test(e)); // the lords' own rules are checkState's; the index of followers is the cache
}
module.exports.checkCaches = checkCaches;
module.exports.CACHES_UNCOMPARED = CACHES_UNCOMPARED;

// VB-1683 (M1, M3 of the principles review of 24 November): every id-typed field of st is declared once, in src/owners.json `ids`, as
// 'KIND live|history [unique]'; one walk resolves them all. A live id names a living pawn, an undissolved household, a farm or a village
// that exists; a history id one that exists. A record of an ended party (a dead pawn, its agent, a dissolved household) keeps its ids as
// history: what it holds is checked below instead. `unique`: no party is reached twice in live records (a pawn in two households, holding
// two). A path's steps: a key, `[]` each element, `{}` each value (of an object or Map), `<>` each key. Then what an ended party holds (M3):
// a dead pawn no stake, load or task; a dissolved household no good in any store, herd, cart, claim, right or obligation. A breach an open
// repair covers is KNOWN, by that task: left out of checkState (knownBreaches lists them) until the repair lands.
// The record's ids are history, checked as each event is appended (VB-075, above), so that the walk does not grow with the record; the
// graph's edges join parties of several kinds by role and are checked by sim/graph's own check (checkCaches).
const IDS = Object.entries(require('../../src/owners.json').ids).map(([path, spec]) => {
  const [kind, as, unique] = spec.split(' ');
  return { path, steps: path.slice(3).match(/[^.[{<]+|\[\]|\{\}|<>/g), kind, live: as === 'live', unique: !!unique };
});
// a household's stores (sim/stores field, sim/larder, sim/pot, sim/leather, sim/quern)
const STORE_FIELDS = [
  'grain',
  'stone',
  'ore',
  'metal',
  'cloth',
  'goods',
  'manure',
  'larder',
  'fresh',
  'quern',
  'whetstones',
];
const KNOWN = [
  { task: 'VB-1476', re: /^pawns\[\d+\]: dead, holding a stake/ },
  { task: 'VB-1620', re: /^households\[\d+\]: dissolved, holding shoes/ },
  // what VB-650 left in the closed record (VB-1175's line); VB-1697 passes it with the farm
  { task: 'VB-1697', re: /^households\[\d+\]: dissolved, holding (?!shoes)\w+ / },
];
// Declared history, not live, where the design lets an ended party's id stand until a later turn ends it: an offer to one who has died
// lapses at its due (sim/offers close); a dead claimant's claim ends at the moving round (sim/farmclaims); a talk's record is its last;
// a dead alderman's office is vacated at the autumn meeting (sim/meetings aldermanMeeting), and the keep owed his household with it.
// A relationship with one who has died is dropped at the season's pass (sim/relations; the relationships' check, above).
function idBreaches(st) {
  const out = [],
    P = st.pawns,
    H = st.households,
    ended = (coll, x) =>
      !!x &&
      ((coll === 'pawns' && x.alive === false) ||
        (coll === 'households' && x.dissolved === true) ||
        (coll === 'agents' && !!P[x.id] && !P[x.id].alive)),
    exists = {
      pawn: (id) => !!P[id],
      household: (id) => !!H[id],
      farm: (id) => !!st.farmsteads[id],
      village: (id) => !!st.villages[id],
      booth: (id) => !!st.booths && st.booths.some((b) => b.id === id), // a booth away from home owns its water's fetch (sim/building)
    },
    alive = {
      pawn: (id) => P[id].alive,
      household: (id) => !H[id].dissolved,
      farm: () => true,
      village: () => true,
      booth: () => true,
    };
  for (const d of IDS) {
    const seen = d.unique ? new Map() : null;
    const resolve = (v, where, live) => {
      if (v === null || v === undefined || v === -1) return;
      let kind = d.kind,
        id = v;
      if (kind === 'party') {
        kind = v && typeof v === 'object' ? v.type : null; // an obligation's party is {type, id} (sim/obligations)
        if (!exists[kind]) return out.push(`${where}: ${JSON.stringify(v)} is no party`);
        id = v.id;
      }
      if (typeof id === 'string' && /^\d+$/.test(id)) id = +id;
      if (!Number.isInteger(id) || !exists[kind](id)) return out.push(`${where}: ${kind} ${id} does not exist`);
      if (!live) return;
      if (d.live && !alive[kind](id)) out.push(`${where}: ${kind} ${id} is ${kind === 'pawn' ? 'dead' : 'dissolved'}`);
      if (seen) {
        if (seen.has(kind + id)) out.push(`${d.path}: ${kind} ${id} at ${seen.get(kind + id)} and ${where}`);
        else seen.set(kind + id, where);
      }
    };
    const go = (x, i, where, coll, live) => {
      if (x === null || x === undefined) return;
      if (i === d.steps.length) return resolve(x, where, live);
      const s = d.steps[i];
      if (s === '[]' || s === '{}') {
        const each = (v, k) => go(v, i + 1, `${where}[${k}]`, null, live && !ended(coll, v));
        if (x instanceof Map) for (const [k, v] of x) each(v, k);
        else if (Array.isArray(x)) x.forEach(each);
        else if (typeof x === 'object') for (const k of Object.keys(x)) each(x[k], k);
      } else if (s === '<>') {
        const keys = x instanceof Map ? [...x.keys()] : typeof x === 'object' ? Object.keys(x) : [];
        for (const k of keys) go(k, i + 1, `${where}<${k}>`, null, live);
      } else if (typeof x === 'object')
        go(x instanceof Map ? x.get(s) : x[s], i + 1, `${where}.${s}`, i === 0 ? s : null, live);
    };
    go(st, 0, 'st', null, true);
  }
  // M3: what an ended party holds
  for (const p of P) {
    if (p.alive) continue;
    const a = st.agents[p.id];
    if (p.stake > 1e-9) out.push(`pawns[${p.id}]: dead, holding a stake of ${p.stake}`);
    if (p.load) out.push(`pawns[${p.id}]: dead, holding a fair load`);
    if (a && a.hand) out.push(`pawns[${p.id}]: dead, holding a load ${JSON.stringify(a.hand)}`);
    if (a && a.job) out.push(`pawns[${p.id}]: dead, holding a task ${a.job.key}`);
  }
  const dissolved = new Set(H.filter((h) => h.dissolved).map((h) => h.id)),
    party = (r) => !!r && r.type === 'household' && dissolved.has(r.id),
    held = (v) =>
      typeof v === 'number'
        ? v
        : Array.isArray(v)
          ? v.length
          : v && typeof v === 'object'
            ? Object.values(v).reduce((n, x) => n + (typeof x === 'number' ? x : 1), 0)
            : 0;
  for (const id of dissolved) {
    const h = H[id];
    // its stores read as they lie (sim/stores refuses a dissolved holder): each good's field, and the lots of ale, larder and fresh food
    for (const k of STORE_FIELDS)
      if (held(h[k]) > 1e-9) out.push(`households[${id}]: dissolved, holding ${k} ${JSON.stringify(h[k])}`);
    if ((h.herds || []).length) out.push(`households[${id}]: dissolved, holding herds ${h.herds}`);
    if ((h.carts || []).length) out.push(`households[${id}]: dissolved, holding ${h.carts.length} carts`);
    for (const as of ['debtor', 'creditor'])
      if (st.obligationsBy && (st.obligationsBy[as]['household:' + id] || []).length)
        out.push(`households[${id}]: dissolved, holding obligations as ${as}`);
  }
  if (dissolved.size) {
    for (const hd of st.herds || [])
      if (dissolved.has(hd.household)) out.push(`households[${hd.household}]: dissolved, holding herd ${hd.id}`);
    for (const [tile, list] of st.claims || [])
      for (const c of list) if (party(c.by)) out.push(`households[${c.by.id}]: dissolved, holding a claim on ${tile}`);
    for (const [k, t] of st.titles || [])
      for (const r of ['owner', 'user'])
        if (party(t[r])) out.push(`households[${t[r].id}]: dissolved, holding a right (${r} of ${k})`);
  }
  return out;
}
const knownOf = (e) => (KNOWN.find((k) => k.re.test(e)) || {}).task;
// The breaches the open repairs cover, each with its task's ID
function knownBreaches(st) {
  return idBreaches(st)
    .filter(knownOf)
    .map((e) => `${knownOf(e)}: ${e}`);
}
module.exports.idBreaches = idBreaches;
module.exports.knownBreaches = knownBreaches;
module.exports.KNOWN = KNOWN;
