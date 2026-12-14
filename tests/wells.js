// @suite fast
// VB-1584: wells are dug. On drawn maps (tests/lib/tiny.js): a well's hours and stone are by the depth of its tile, one rule for a
// household's and a village's (2 m: 24 hours and 2 loads; 10 m: 56 and 6); a household inland gathers the lining's stone, digs by its
// house and then fetches in the drawing alone; a household beside a brook does not dig, and one of twelve at the same walk does (VB-1604);
// no well is begun on ground with none, and the verb says why not; a village's green lies where the water is reckoned shallowest, its well's step by the depth, and a green whose
// ground has no well is laid out without one; village.well is the well's tile, and a save with the boolean loads. Gradual wear
// (Kim, 14 Dec): a well silts as it wears and is drawn the slower; a head or alderman maintains it standing, half silted, no new stone.
const VB = require('../src/load.js'),
  Sim = VB.sim,
  Water = VB['sim/water'],
  Wells = VB['sim/wells'],
  Green = VB['sim/green'],
  Stores = VB['sim/stores'],
  Projects = VB['sim/projects'];
const { tinyWorld, tinyState, tileAt } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { FRESH, NO_WELL, wellHours, wellStone, bandStone, bandHours } = VB['world/water'];
const { DAY } = VB['sim/rules'];
const { issue } = VB['sim/commands'];
const { WATER } = Water;
const tripHours = (walk) => Water.dayFetch(walk, 1).hours; // one trip by hand
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('WELLS FAIL:', m);
  }
};
const near = (x, y, e = 0.01) => Math.abs(x - y) <= e;
const meadow = (cols, rows) => Array.from({ length: rows }, () => '.'.repeat(cols));
const brook = (w, i) => {
  w.river[i] = 1;
  w.fresh[i] = FRESH.BROOK;
};
// ---- 1. the one rule of a well's cost ----
check(
  wellHours(2) === 24 && wellStone(2) === 2,
  `a well in 2 m of ground: 24 hours and 2 loads (${wellHours(2)}, ${wellStone(2)})`,
);
check(
  wellHours(10) === 56 && wellStone(10) === 6,
  `in 10 m: 56 hours and 6 loads (${wellHours(10)}, ${wellStone(10)})`,
);
check(wellStone(1) === 2 && wellStone(4) === 3 && wellStone(20) === 11, 'shallow 2 or 3 loads, the deepest 11');
check([0, 1, 2].map(bandStone).join() === '3,6,11', "the stone set aside is the band's most");

// A lone farm of `n` people with a brook `steps` tiles east of its house, in ground `depth` metres to the water; the farm's starting
// well taken away.
const lone = (steps, depth, n = 4) => {
  const lay = (ww) => tinyState(ww, [{ house: [8, 6], sizes: [n] }], { seed: 7, gates: false });
  const w = tinyWorld(meadow(30, 13), { stones: 200 }),
    house = tileAt(w, 8, 6);
  brook(w, house + steps);
  w.waterDepth[house] = depth;
  const st = lay(w),
    hh = st.households[0],
    f = st.farmsteads[hh.farmstead];
  w.fresh[f.house] = FRESH.NONE; // a test's write: the farm starts with no well
  // a test's write: its land is made, the head wanting no more fields than it has (four grown hands would want a fourth: landFirst)
  VB['sim/steps'].targetOf(st.plans.households.get(hh.id), 'fields').level = f.fields.length;
  Water.find(st, f);
  return { st, w, hh, f };
};
const project = (st, hh, what = 'well') =>
  issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what }, source: 'player' });
const wellPlan = (st, hh) => Projects.projectsOf(st, 'household', hh.id).find((p) => p.what === 'well') || null;
const keepPlan = (st, hh) => Projects.projectsOf(st, 'household', hh.id).find((p) => p.what === 'maintainwell') || null;
// ---- 2. a household inland digs: the stone gathered, the well by the house in its depth's hours, the fetch the drawing alone ----
{
  const { st, w, hh, f } = lone(7, 2);
  check(
    near(f.water.walk, 0.875) && Wells.pays(st, f),
    `7 steps of meadow off, a well pays (${JSON.stringify(f.water)})`,
  );
  check(
    Wells.stoneLacking(st, hh, f) === 3 && /loads of stone/.test(project(st, hh)),
    `with no stone on the heap the verb says so (${project(st, hh)}; lacking ${Wells.stoneLacking(st, hh, f)})`,
  );
  let begun = null,
    days = 0;
  for (; days < 60 && w.fresh[f.house] !== FRESH.WELL; days++) {
    Sim.advance(st, DAY);
    const p = wellPlan(st, hh);
    if (p && !begun) {
      begun = { day: days, step: { ...p.steps[0] }, reserved: p.reserved.stone, small: p.small };
      check(/under way/.test(project(st, hh)), `a well under way: no second (${project(st, hh)})`);
      const bad = checkState(st);
      check(!bad.length, `invariants while digging: ${bad.slice(0, 3).join('; ')}`);
    }
  }
  check(
    begun &&
      begun.step.kind === 'housewell' &&
      begun.step.place === f.house &&
      begun.step.hours === 24 &&
      begun.reserved === 3 &&
      begun.small,
    `the head gathers 3 loads and begins a well of 24 hours on the house's tile (${JSON.stringify(begun)})`,
  );
  check(w.fresh[f.house] === FRESH.WELL && !wellPlan(st, hh), `water is struck within 60 days (${days})`);
  const took = hh.ledger.filter((x) => x.kind === 'build' && x.good === 'stone').reduce((n, x) => n - x.n, 0);
  check(
    took === 2,
    `the lining took 2 loads of the 3 set aside (${took}; ${JSON.stringify(hh.ledger.filter((x) => x.good === 'stone'))})`,
  );
  check(
    f.water.tile === f.house && f.water.walk === 0 && near(tripHours(f.water.walk), 0.1),
    `its fetch falls to 0.1 hours a trip (${JSON.stringify(f.water)})`,
  );
  check(near(Sim.waterOf(st, f).hours, WATER.draw), 'the page is told the same');
  check(!Wells.pays(st, f) && /has a well/.test(project(st, hh)), `one already: no second (${project(st, hh)})`);
  const bad = checkState(st);
  check(!bad.length, `invariants: ${bad.slice(0, 3).join('; ')}`);
  // ---- 2b. the well kept (VB-2137 part 5; Kim, 2 Dec): a facility of its farm, whole as it is dug; at the end of its structure it
  // silts up on the household's planning day (no source), and the head maintains it in half the digging's hours ----
  const Rec = VB['sim/facilityrecords'],
    well = Rec.ofFarm(st, f, 'well');
  check(
    well && well.built !== null && well.structure === 1,
    `the well a facility of its farm, whole (${JSON.stringify(well)})`,
  );
  Object.assign(well, { condition: 0, condAt: st.t, structure: 0.001 });
  for (let d = 0; d < 10 && well.built !== null; d++) Sim.advance(st, DAY);
  check(well.built === null && w.fresh[f.house] !== FRESH.WELL, 'silted up: no source by the house');
  check(f.water.walk > 0, `the farm fetches from afar again (${JSON.stringify(f.water)})`);
  check(
    st.record.some((e) => e.kind === 'facilityFell' && /silted up/.test(e.text || '')),
    'the silting told',
  );
  let again = null;
  check(/maintained, not dug again/.test(project(st, hh)), `silted up: not dug again (${project(st, hh)})`);
  for (let h = 0; h < 400 * 24 && w.fresh[f.house] !== FRESH.WELL; h++) {
    Sim.advance(st, DAY / 24); // by the hour: with no stone to gather the maintaining may be begun and ended in a day
    const p = keepPlan(st, hh);
    if (p && !again) again = { ...p.steps[0] };
  }
  check(
    again && again.kind === 'maintainwell' && again.hours === 12 && !again.spends,
    `silted up, the head has it maintained at once, an act of its own: half the digging's hours, no stone (${JSON.stringify(again)})`,
  );
  check(
    w.fresh[f.house] === FRESH.WELL &&
      Rec.ofFarm(st, f, 'well') === well &&
      well.built !== null &&
      well.structure === 1,
    'maintained: the same record, whole, a source again',
  );
  const bad2 = checkState(st);
  check(!bad2.length, `invariants after the maintenance: ${bad2.slice(0, 3).join('; ')}`);
  // ---- 2c. gradual wear (Kim, 14 Dec): a well silts as its structure wears, and its water is drawn the slower; no upkeep of
  // its own (no cleaning out), kept by maintaining alone: from WELL_KEEP.may silted it may be maintained standing, its silt's share of
  // the hours, no new stone; the head maintains it at WELL_KEEP.at, before it runs dry ----
  const K = Wells.WELL_KEEP;
  check(
    VB['sim/facilities'].upkeepWhy(st, well.id) === 'it asks no upkeep',
    `no other upkeep (${VB['sim/facilities'].upkeepWhy(st, well.id)})`,
  );
  const keep = (what) =>
    VB['sim/commands'].refusal(st, {
      actor: hh.holder,
      verb: 'project',
      target: hh.id,
      args: { what },
      source: 'player',
    });
  Object.assign(well, { condition: 1, condAt: st.t, structure: 0.9 });
  check(near(Wells.siltOf(st, well), 0.1, 1e-6), `a tenth silted (${Wells.siltOf(st, well)})`);
  check(/silted less/.test(keep('maintainwell')), `a little silted: not maintained yet (${keep('maintainwell')})`);
  Object.assign(well, { condition: 1, condAt: st.t, structure: 0.6 });
  const slow = 1 + K.slow * 0.4;
  check(
    near(Sim.waterOf(st, f).slow, slow, 1e-6) && near(Sim.waterOf(st, f).hours, WATER.draw * slow, 1e-6),
    `four tenths silted: the drawing ${slow.toFixed(1)} times as long (${JSON.stringify(Sim.waterOf(st, f))})`,
  );
  check(keep('maintainwell') === null, `from ${K.may} silted it may be maintained (${keep('maintainwell')})`);
  check(/has a well/.test(keep('well')), `and not dug (${keep('well')})`);
  const stone0 = Stores.heldOf(hh, 'stone');
  Object.assign(well, { condition: 1, condAt: st.t, structure: 1 - K.at - 0.02 });
  let rel = null;
  for (let h = 0; h < 400 * 24 && Wells.siltOf(st, well) > 0.1; h++) {
    Sim.advance(st, DAY / 24);
    const p = keepPlan(st, hh);
    if (p && !rel) rel = { ...p.steps[0], src: w.fresh[f.house] === FRESH.WELL };
  }
  check(
    rel && near(rel.hours, 24 * K.maintain * (K.at + 0.02), 0.05) && !rel.spends && rel.src,
    `half silted, the head maintains it standing: its silt's share of the hours, no stone, water drawn meanwhile (${JSON.stringify(rel)})`,
  );
  check(
    well.built !== null && Wells.siltOf(st, well) < 0.01 && Stores.heldOf(hh, 'stone') >= stone0,
    `maintained whole, the heap's stone untouched (${Wells.siltOf(st, well)}, ${stone0} -> ${Stores.heldOf(hh, 'stone')})`,
  );
  const bad3 = checkState(st);
  check(!bad3.length, `invariants after the standing maintenance: ${bad3.slice(0, 3).join('; ')}`);
}
// ---- 3. a household beside a brook does not dig ----
{
  const { st, w, hh, f } = lone(1, 2);
  check(
    near(f.water.walk, 0.125) && !Wells.pays(st, f) && Wells.stoneLacking(st, hh, f) === 0,
    `a step from the brook a shallow well does not pay (${JSON.stringify(f.water)})`,
  );
  Stores.put(st, hh, 'stone/granite', 6, 'pick');
  Sim.advance(st, 16 * DAY);
  check(!wellPlan(st, hh) && w.fresh[f.house] === FRESH.NONE, 'and with stone on the heap its head begins none');
  // the heap topped up (its stone may have gone to other building meanwhile: a household richer in grain builds more, Kim, 8 Dec)
  if (!(hh.stone.granite >= 6)) Stores.put(st, hh, 'stone/granite', 6 - (hh.stone.granite || 0), 'pick');
  const dug = project(st, hh);
  check(dug === true && wellPlan(st, hh), `the played head may dig all the same: ${dug}`);
}
// ---- 3b. the well is weighed by the household's day's fetch (VB-1604): a household of 12 digs where one of 4 at the same walk does not ----
{
  const four = lone(1, 10),
    { st, w, hh, f } = lone(1, 10, 12),
    W = Sim.waterOf(st, f);
  check(
    four.hh.members.length === 4 && !Wells.pays(four.st, four.f),
    'four, a step from the brook in middling ground: one trip a day, no well pays',
  );
  check(
    hh.members.length === 12 && near(f.water.walk, four.f.water.walk, 1e-9),
    `twelve at the same walk (${hh.members.length}, ${f.water.walk})`,
  );
  check(
    W.people === 12 &&
      W.hand === 2 &&
      W.cart === 0 &&
      near(W.hours, 2 * tripHours(f.water.walk), 1e-9) &&
      W.byHand === W.hours,
    `their day's fetch is two trips by hand (${JSON.stringify(W)})`,
  );
  check(Wells.pays(st, f), 'a well pays the twelve');
  // with a hand cart the twelve fetch in one trip, the cheaper: the well saves less, and in middling ground does not pay
  hh.carts = [{ kind: 'hand', cond: 1, built: 0, by: null }]; // a test's write
  const C = Sim.waterOf(st, f);
  check(
    C.kind === 'hand' && C.cart === 1 && C.hand === 0 && C.hours < C.byHand && C.byHand === W.hours,
    `with a cart, one trip of its barrel (${JSON.stringify(C)})`,
  );
  check(!Wells.pays(st, f), "and the well no longer pays: what it saves is the cart's trip, not two by hand");
  hh.carts = [];
  for (const id of hh.members.slice(0, 7)) if (id !== hh.holder) st.agents[id].away = {}; // a test's write: six or seven of them away
  check(
    Sim.waterOf(st, f).people <= 6 && !Wells.pays(st, f),
    `with six at home it is one trip again, and no well pays (${Sim.waterOf(st, f).people})`,
  );
  for (const id of hh.members) delete st.agents[id].away;
  Stores.put(st, hh, 'stone/granite', 6, 'pick');
  Stores.put(four.st, four.hh, 'stone/granite', 6, 'pick');
  let days = 0;
  for (; days < 60 && w.fresh[f.house] !== FRESH.WELL; days++) Sim.advance(st, DAY);
  Sim.advance(four.st, 16 * DAY);
  check(w.fresh[f.house] === FRESH.WELL, `the twelve dig their well (${days} days)`);
  check(
    !wellPlan(four.st, four.hh) && four.w.fresh[four.f.house] === FRESH.NONE,
    'and the four, with the stone on their heap, begin none',
  );
  const bad = checkState(st);
  check(!bad.length, `invariants: ${bad.slice(0, 3).join('; ')}`);
}
// ---- 4. no well is begun on ground with none; nor by the head's own rule beside a project under way (the verb begins one, VB-1668) ----
{
  const { st, hh, f } = lone(7, NO_WELL);
  Stores.put(st, hh, 'stone/granite', 12, 'pick');
  check(!Wells.pays(st, f) && Wells.stoneLacking(st, hh, f) === 0, 'no well in the ground: none pays');
  check(/no well in the ground/.test(project(st, hh)), `the verb says why not (${project(st, hh)})`);
  Sim.advance(st, 16 * DAY);
  check(!wellPlan(st, hh) && st.w.fresh[f.house] === FRESH.NONE, 'and none is begun');
}
{
  const { st, hh, f } = lone(7, 6);
  Stores.put(st, hh, 'stone/granite', 12, 'pick');
  check(project(st, hh, 'meadow') === true || project(st, hh, 'field') === true, 'a land project begun');
  check(
    Wells.stoneLacking(st, hh, f) === 0,
    "the head's own rule means no well beside it: no stone is gathered for one",
  );
  check(project(st, hh) === true, 'the verb begins one beside it (VB-1668)');
}
// ---- 5. the village's well: the green where the water is reckoned shallowest, the well's step by the depth; none where the ground has none ----
{
  const w = tinyWorld(meadow(24, 12)),
    st = tinyState(w, [{ at: [10, 5], farms: 3 }], { seed: 7, gates: false }),
    v = st.villages[0];
  check(
    v.well === v.center && w.fresh[v.well] === FRESH.WELL,
    `the starting village's well is its tile, on the green (${v.well})`,
  );
  // the village as one that has yet to lay out its green (a test's writes)
  w.fresh[v.well] = FRESH.NONE;
  v.green = false;
  v.well = null;
  for (let i = 0; i < w.N; i++) w.waterDepth[i] = 10; // middling everywhere
  const mid = Green.greenProject(st, v),
    t0 = mid.steps[0].place;
  check(
    mid.steps.map((x) => x.kind).join() === 'green',
    `the green is the clearing alone (Kim, 2 Dec): ${mid.steps.map((x) => x.kind)}`,
  );
  check(Green.wellProject(st, v) === null, 'no well before the green');
  // the green cleared (a test's write): the alderman's next order is its well, on the green, by the depth
  Object.assign(v, { green: true, center: t0 });
  const dig = Green.wellProject(st, v);
  check(
    dig.steps.map((x) => x.kind).join() === 'well,sweep' &&
      dig.steps[0].place === t0 &&
      dig.steps[0].hours === 56 &&
      dig.steps[0].stone === 6,
    `on the green in 10 m of ground: a well of 56 hours and 6 loads, then the sweep (${JSON.stringify(dig.steps[0])})`,
  );
  // a shallow tile further from the middle is taken for the green before the middling middle: its well the shallower
  Object.assign(v, { green: false, center: v.center });
  for (let t = 0; t < w.N; t++) {
    if (t === t0) continue;
    w.waterDepth[t] = 2;
    if (Green.greenSite(st, v) === t) break;
    w.waterDepth[t] = 10;
  }
  const shallow = Green.greenProject(st, v);
  check(
    shallow.steps[0].place !== t0 && w.waterDepth[shallow.steps[0].place] === 2,
    'the green is laid where the water is shallowest',
  );
  Object.assign(v, { green: true, center: shallow.steps[0].place });
  const sd = Green.wellProject(st, v);
  check(
    sd.steps[0].hours === 24 && sd.steps[0].stone === 2,
    `its well: 24 hours and 2 loads (${JSON.stringify(sd.steps[0])})`,
  );
  // the alderman orders it at the village's review, and it is dug: a source, a facility of the village, whole
  const R = VB['sim/facilityrecords'],
    F = VB['sim/facilities'];
  for (let d = 0; d < 120 && w.fresh[v.center] !== FRESH.WELL; d++) {
    for (const hh of st.households) Stores.put(st, hh, 'stone/granite', 2, 'pick');
    Sim.advance(st, DAY);
  }
  const rec = R.at(st, v.center);
  check(
    v.well === v.center && w.fresh[v.well] === FRESH.WELL && rec && rec.kind === 'villagewell' && rec.built !== null,
    `the alderman has it dug: a source on the green, a facility of the village (${JSON.stringify(rec)})`,
  );
  check(
    st.record.some((e) => e.kind === 'green' && /sweep is raised/.test(e.text || '')),
    'the sweep raised, told',
  );
  // at the end of its structure it silts up at the village's review, and the alderman has it maintained in half the hours, no sweep
  Object.assign(rec, { condition: 0, condAt: st.t, structure: 0.001 });
  let re = null;
  for (let d = 0; d < 60 && !(re && w.fresh[v.well] === FRESH.WELL); d++) {
    Sim.advance(st, DAY);
    const p = Projects.projectsOf(st, 'village', v.id).find((x) => x.what === 'maintainvillagewell');
    if (p && !re) re = p.steps.map((x) => `${x.kind}:${x.hours}`).join();
  }
  check(
    st.record.some((e) => e.kind === 'facilityFell' && /silted up/.test(e.text || '')),
    'the village well silted up, told',
  );
  check(re === 'maintainvillagewell:12', `maintained, an act of its own, in half the hours, no sweep (${re})`);
  check(
    w.fresh[v.well] === FRESH.WELL && R.at(st, v.well) === rec && rec.built !== null && F.structureOf(st, rec) > 0.99,
    'maintained: a source again, the same record, whole',
  );
  const bad = checkState(st);
  check(!bad.length, `invariants after the village's maintenance: ${bad.slice(0, 3).join('; ')}`);
  // gradual wear (Kim, 14 Dec): no stone on any heap, the alderman maintains the well standing once half silted, before it runs dry
  for (const hh of st.households) Stores.take(st, hh, 'stone', Stores.heldOf(hh, 'stone'), 'build');
  check(
    Green.wellProject(st, v) === null && Green.maintainProject(st, v) === null,
    `whole: nothing to dig or maintain`,
  );
  Object.assign(rec, { condition: 1, condAt: st.t, structure: 1 - Wells.WELL_KEEP.at - 0.02 });
  let half = null;
  for (let d = 0; d < 120 && F.structureOf(st, rec) < 0.9; d++) {
    Sim.advance(st, DAY);
    const p = Projects.projectsOf(st, 'village', v.id).find((x) => x.what === 'maintainvillagewell');
    if (p && !half)
      half = `${p.steps.map((x) => `${x.kind}:${Math.round(x.hours * 10) / 10}:${x.stone ?? 0}`).join()}:${w.fresh[v.well] === FRESH.WELL}`;
  }
  check(
    half === 'maintainvillagewell:6.2:0:true',
    `maintained standing: its silt's share of the hours, no stone, the farms drawing meanwhile (${half})`,
  );
  check(F.structureOf(st, rec) > 0.99 && w.fresh[v.well] === FRESH.WELL, 'maintained whole');
  for (let i = 0; i < w.N; i++) w.waterDepth[i] = NO_WELL;
  Object.assign(v, { green: false, well: null });
  const none = Green.greenProject(st, v);
  check(none && none.steps.length === 1, 'ground with no well: the green alone');
  Object.assign(v, { green: true, center: none.steps[0].place });
  check(Green.wellProject(st, v) === null, 'and no well to dig');
  Object.assign(v, { green: false });
  Green.KINDS.green.done(st, { village: v.id, site: none.steps[0].place, step: none.steps[0] }); // not its plan's step: nothing
  check(!v.green, "a step that is not the plan's changes nothing");
}
// ---- 6. a save from before the well was a tile ----
{
  const old = {
    villages: [
      { well: true, center: 41 },
      { well: false, center: 7 },
      { well: 12, center: 12 },
      { well: null, center: 3 },
    ],
  };
  Water.wellsLoaded(old);
  check(
    old.villages.map((v) => v.well).join() === '41,,12,',
    `the boolean becomes the green's tile, or none (${old.villages.map((v) => v.well)})`,
  );
  const w = tinyWorld(meadow(24, 12)),
    st = tinyState(w, [{ at: [10, 5], farms: 3 }], { seed: 7, gates: false }),
    data = JSON.parse(JSON.stringify(Sim.save(st)));
  const back = Sim.load(st.w, data);
  check(
    back.villages[0].well === st.villages[0].well && back.w.fresh[back.villages[0].well] === FRESH.WELL,
    "a save keeps the well's tile and its source",
  );
  check(bandHours(1).join() === '32,56', 'the band shown: middling, 32 to 56 hours');
}
if (failed) process.exit(1);
console.log(
  'wells ok: the cost by the depth; a household inland gathers stone, digs and fetches at its door; none by a brook, none in ground with no well; the green by the water',
);
