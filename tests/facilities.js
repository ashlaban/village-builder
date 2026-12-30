// @suite fast
// Facilities (VB-361; design.md, The mill and the loom, the kiln and the quarry: Facilities): a registry of built things on sites, each
// founded by its owner's head through the verb `found`, its stages the steps of the owner's project plan (the job kind raisestage), the
// loads each stage takes reserved at the founding and taken as it is done (sim/stores, reason `build`); a half-built one outlives its
// dropped plan; its condition wears in closed form and its upkeep is offered on the owner's planning day. No kind is declared in the game:
// a test kind here, declared before the first seed seals the registry. On a small constructed state.
const { moved } = require('./lib/moved.js');
const VB = require('../src/load.js'),
  Sim = VB.sim,
  { state } = require('./lib/probe.js');
const Fac = VB['sim/facilities'],
  Rec = VB['sim/facilityrecords'],
  Stores = VB['sim/stores'],
  Projects = VB['sim/projects'],
  { issue } = VB['sim/commands'];
const { DAY, YEAR } = VB['sim/rules'];
const { checkState, checkCaches } = require('./lib/invariants.js');
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('FACILITIES FAIL:', m);
  }
};
Rec.declareFacility('testshed', {
  name: 'test shed',
  stages: [{ hours: 6, loads: { 'metal/iron': 2 }, name: 'the frame' }, { hours: 4 }],
  may: (st, t) => (st.w.water[t] ? 'it stands on land' : null),
  can: ['store'],
  capacity: 1,
  wear: 0.2,
  upkeep: 10,
});
Rec.declareFacility('testhut', { name: 'test hut', stages: [{ hours: 3 }], may: () => null }); // no loads: a village holds no iron
let threw = false;
try {
  Rec.declareFacility('testshed', { name: 'again', stages: [{ hours: 1 }], may: () => null });
} catch {
  threw = true;
}
check(threw, 'a kind is declared once');
const st = state(),
  w = st.w,
  f = st.farmsteads.find((x) => x.household !== null),
  hh = st.households[f.household];
// a free land tile beside the house
const near = [];
for (let d = 0; d < 6; d++) near.push(w.nb[f.house * 6 + d]);
const free = (t) => t >= 0 && !w.water[t] && t !== f.house && !Rec.at(st, t) && !f.fields.some((fd) => fd.tile === t);
const tile = near.find(free),
  other = near.find((t) => free(t) && t !== tile);
const me = { type: 'household', id: hh.id },
  n0 = st.facilities.length; // the farms' outbuildings (VB-1911) stand before
const found = (t, kind = 'testshed', actor = hh.holder) =>
  issue(st, { actor, verb: 'found', target: t, args: { kind, owner: me }, source: 'player' });
check(/no facility/.test(found(tile, 'nosuchkind')), 'an undeclared kind is refused');
check(/not the head/.test(found(tile, 'testshed', hh.holder + 1)), 'only the head founds for its household');
const iron0 = Stores.heldOf(hh, 'metal/iron');
if (iron0 > 0) Stores.take(st, hh, 'metal/iron', iron0, 'mendtools');
check(/takes 2 loads of iron/.test(found(tile)), `the loads are asked of the stores (${found(tile)})`);
const water = near.find((t) => t >= 0 && w.water[t]);
Stores.put(st, hh, 'metal/iron', 3, 'smelt');
if (water !== undefined) check(found(water) === 'it stands on land', 'the kind tests the tile');
check(found(tile) === true, 'the head founds a shed');
const fac = Rec.at(st, tile);
check(
  fac && fac.id === n0 && fac.stage === 0 && fac.built === null && fac.owner.id === hh.id,
  `the record: ${JSON.stringify(fac)}`,
);
check(Rec.ofOwner(st, me).join() === String(n0), 'indexed by owner');
check(
  Rec.ofKind(st, st.facilities[n0].kind)
    .map((x) => x.id)
    .join() ===
    st.facilities
      .filter((x) => x.kind === st.facilities[n0].kind)
      .map((x) => x.id)
      .join(),
  'indexed by kind, in the order founded',
);
const plan = Projects.projectsOf(st, 'household', hh.id).find((p) => p.what === 'facility');
check(
  plan &&
    plan.steps.length === 2 &&
    plan.steps.every((s) => s.kind === 'raisestage' && s.place === tile) &&
    plan.steps[0].spends['metal/iron'] === 2,
  `the plan's steps are the stages: ${JSON.stringify(plan && plan.steps)}`,
);
check(Stores.reserved(st, hh, 'metal/iron') >= 2, 'the loads are reserved from the founding');
check(/being built/.test(found(tile)), 'one facility a tile: one being built is not founded again');
check(/being built/.test(Fac.view(st, fac).stage), 'the panel names its stage');
check(Fac.stateOf(st, fac) === 'building', 'its state: building');
// the household's hands raise it, stage by stage; the frame takes its iron as it is done
let sawStage = false;
for (let d = 0; d < 30 && fac.built === null; d++) {
  hh.tools = undefined; // sound: no mending takes of the iron counted below
  Sim.advance(st, DAY);
  if (fac.stage === 1) sawStage = true;
}
check(
  fac.built !== null && fac.stage === 2 && fac.done === 0,
  `the shed is built by the household's hands (${JSON.stringify(fac)})`,
);
check(sawStage || fac.built !== null, 'the stages are raised in turn');
// by its ledger: the third bloom may be sold to a neighbour meanwhile (one that means to build a smithy buys iron)
const took = -moved(hh, 'build', 'metal');
check(Math.abs(took - 2) < 1e-9, `the frame took its 2 loads of iron (${took})`);
check(!Projects.projectsOf(st, 'household', hh.id).some((p) => p.what === 'facility'), 'the plan is finished');
let bad = [...checkState(st), ...checkCaches(st)];
check(!bad.length, `invariants: ${bad.slice(0, 3).join('; ')}`);
// it wears in closed form; worn below FACILITIES.mend its upkeep is offered on the planning day and mended by the household
const t0 = st.t;
check(Fac.conditionOf(st, fac) > 0.99, 'built whole');
fac.condAt = t0 - 3 * YEAR; // as if built three years ago (the test's hand on its own record)
check(Math.abs(Fac.conditionOf(st, fac) - 0.4) < 1e-9, `0.2 a year: 0.4 after three (${Fac.conditionOf(st, fac)})`);
check(Fac.stateOf(st, fac) === 'standing', 'its state: standing');
check(/standing, in 40%/.test(Fac.view(st, fac).stage), 'the panel names its condition');
for (let d = 0; d < 40 && fac.condAt < t0; d++) Sim.advance(st, DAY);
check(
  fac.condAt >= t0 && Fac.conditionOf(st, fac) > 0.9,
  `mended on the owner's offer (${Fac.conditionOf(st, fac)}, at ${fac.condAt})`,
);
check(Fac.upkeepWhy(st, fac.id) === 'it is whole' || Fac.conditionOf(st, fac) > 0.9, 'once whole, no upkeep');
// a half-built facility outlives its dropped plan, and is taken up again where it stood
Stores.put(st, hh, 'metal/iron', 3 - Stores.heldOf(hh, 'metal/iron'), 'smelt');
check(found(other) === true, `a second shed (${found(other)})`);
const fac2 = Rec.at(st, other);
for (let h = 0; h < 240 * 10 && !(fac2.done > 0); h++) {
  Sim.advance(st, 0.1); // by the tick: several hands may raise a stage within the hour
  VB['sim/work'].reckonAll(st); // the hours done now, no hand having left or joined
}
const p2 = Projects.projectsOf(st, 'household', hh.id).find((p) => p.facility === fac2.id);
if (p2) issue(st, { actor: hh.holder, verb: 'dropProject', target: hh.id, args: { id: p2.id }, source: 'player' });
{
  // told by what it builds, never by the plan's key: a facility's kind, a mending, and every making
  const told = st.record.filter((e) => e.kind === 'projectDropped').at(-1);
  check(told && / gives up its new test shed: /.test(told.text), `given up by name (${told && told.text})`);
  const { dropWords } = VB['sim/projectplans'],
    words = (what, more) => dropWords(st, { id: 0, holder: me, what, steps: [], ...more }, 'it must')[0];
  check(
    / its mending of the test shed: it must\.$/.test(words('upkeep', { facility: fac2.id })),
    words('upkeep', { facility: fac2.id }),
  );
  check(/ its new tar pit: it must\.$/.test(words('tarpit')), words('tarpit'));
  for (const what of Object.keys(VB['sim/makings'].MAKINGS))
    if (what !== 'heirFarm')
      // its plan is a plot (sim/expansion)
      check(!/tarpit|rebuild|timberhouse|drain|\//.test(words(what)), `${what} has its words (${words(what)})`);
}
check(
  fac2.done > 0 && fac2.built === null && Rec.at(st, other) === fac2,
  `half-built, it stands (${JSON.stringify(fac2)})`,
);
check(Fac.stateOf(st, fac2) === 'left', `its state: left (${Fac.stateOf(st, fac2)})`);
check(/^given up: stage/.test(Fac.view(st, fac2).stage), `the panel says so (${Fac.view(st, fac2).stage})`);
check(Fac.upkeepWhy(st, fac2.id) === 'it was given up half built', 'no upkeep, and why');
const done2 = fac2.done;
check(found(other) === true, 'taken up again');
check(Fac.stateOf(st, fac2) === 'building', 'its state: building again');
const p3 = Projects.projectsOf(st, 'household', hh.id).find((p) => p.facility === fac2.id);
const open2 = [6, 4][fac2.stage]; // the stage it stood at: the frame's 6 hours, or the roof's 4 once the frame was done in one leg
check(
  p3 && Math.abs(p3.steps[0].hours + done2 - open2) < 1e-6 && fac2.id === n0 + 1,
  `its open stage less the hours done (${p3 && p3.steps[0].hours})`,
);
check(st.facilities.length === n0 + 2, 'ids are never reused');
// two mendings under way at one farm, both on its house's tile: the job done mends its own building, whichever is done first
{
  const F = VB['sim/facilityrecords'].FACILITY,
    pair = [];
  for (const kind of ['byre', 'storehouse', 'barn'])
    if (pair.length < 2 && F[kind].upkeep > 0)
      pair.push(Rec.ofFarm(st, f, kind) || Rec.make(st, kind, f.house, f, st.t));
  for (const x of pair) Object.assign(x, { built: st.t, stage: F[x.kind].stages.length, condition: 0.1, condAt: st.t });
  for (const p of [...Projects.projectsOf(st, 'household', hh.id)])
    if (p.what === 'upkeep') VB['sim/projectplans'].dropProject(st, p);
  Fac.offerUpkeep(st, f, hh.holder);
  const posts = [];
  Projects.landProject(st, hh, f, VB['sim/rules'].cal(st.t), (key, site, extra, kind) => {
    if (kind === 'mendfacility') posts.push({ key, kind, site, done: 0, claims: [], owner: me, ...extra });
  });
  check(posts.length === 2 && posts[0].site === posts[1].site, `two mendings on one tile (${posts.map((j) => j.key)})`);
  VB['sim/kinds'].KINDS.mendfacility.done(st, posts[1]);
  const now = pair.map((x) => Math.round(Fac.conditionOf(st, x) * 10) / 10);
  check(now.join() === '0.1,1', `the second job mends the second building (${pair.map((x) => x.kind)}: ${now})`);
  VB['sim/kinds'].KINDS.mendfacility.done(st, posts[0]);
  check(
    pair.every((x) => Fac.conditionOf(st, x) > 0.99),
    'and the first the first',
  );
}
// a village's: its plan, the job posted at the village
const v = st.villages[f.village];
const vt = (() => {
  for (let i = 0; i < w.N; i++) if (!w.water[i] && st.owner[i] === 0 && !Rec.at(st, i) && i !== tile) return i;
  return -1;
})();
const vf = Fac.found(st, 'testhut', vt, { type: 'village', id: v.id });
check(
  vf && vf.owner.type === 'village' && Projects.projectsOf(st, 'village', v.id).some((p) => p.facility === vf.id),
  `a village's (${String(vf)})`,
);
for (let d = 0; d < 3; d++) Sim.advance(st, DAY);
check(
  [...st.jobs.values()].some((j) => j.kind === 'raisestage' && j.owner.type === 'village') ||
    vf.done > 0 ||
    vf.built !== null,
  'its stage is posted at the village',
);
bad = [...checkState(st), ...checkCaches(st)];
check(!bad.length, `invariants: ${bad.slice(0, 3).join('; ')}`);
// the other states (sim/facilities stateOf): a farm's outbuilding raised by its household's plan, and given up; one fallen in, until
// work on it begins again; a church in whose place a larger one stands
{
  const barn = Rec.ofFarm(st, f, 'barn') || Rec.make(st, 'barn', f.house, f, st.t),
    was = { ...barn },
    raising = Projects.projectsOf(st, 'household', hh.id);
  Object.assign(barn, { built: null, stage: 0, done: 0 });
  check(Fac.stateOf(st, barn) === 'left', "a farm's barn no plan names: left");
  const p = { id: -1, what: 'barn', holder: me, facility: barn.id, steps: [], open: 0 };
  st.plans.projects.household.set(hh.id, [...raising, p]);
  check(Fac.stateOf(st, barn) === 'building', "one its household's plan names: building");
  st.plans.projects.household.set(hh.id, raising);
  Object.assign(barn, was);
  Rec.fallIn(st, barn);
  check(Fac.stateOf(st, barn) === 'fallen' && barn.fell === st.t, 'at the end of its structure: fallen');
  check(Fac.view(st, barn).stage === 'it has fallen in', 'the panel says so');
  Rec.workedOn(barn, 1);
  check(Fac.stateOf(st, barn) === 'left' && barn.fell === undefined, 'work begun on it anew: fallen no more');
  Object.assign(barn, was);
  check(Fac.stateOf(st, { ...barn, replaced: 0, built: null }) === 'replaced', 'one replaced');
  check(
    Fac.stateOf(st, { ...barn, replaced: 0, built: null, stage: 0, fell: st.t }) === 'replaced',
    'fallen, then replaced',
  );
}
// a save keeps the records and builds the index again
const back = Sim.load(w, JSON.parse(JSON.stringify(Sim.save(st))));
check(
  JSON.stringify(back.facilities) === JSON.stringify(st.facilities) && Rec.at(back, tile).id === n0,
  'saved and loaded',
);
// the invariants see a broken record
fac.stage = 7;
check(
  checkState(st).some((m) => m.startsWith(`facilities[${n0}]`)),
  'an invariant misses a stage past the kind',
);
if (failed) process.exit(1);
console.log('facilities ok');
