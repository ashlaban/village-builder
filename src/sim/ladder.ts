// @sys sim/ladder [agency]: the main building's rungs (a camp, a shelter, a cottage, a timber house: VB-1664), its stone foundation (a property
//   of the house, not a rung; VB-1663) and the outbuildings (a barn) as data, each what it is built from, needs and gives, read from the
//   rules that build it; the rung a farm stands at (rungOf), derived from its state (but the timber house, stored: farmstead.rung,
//   sim/timberhouse); and the farm's view for the page (farmView): what stands, what is being built, what could follow and why not now
//   (VB-1659); the plan tasks' checks (rungWhy, upgradeWhy, VB-1660; foundationWhy, outWhy, VB-1663; sim/upgrade). Reads only.
import type { State, Household, Farmstead, ProjectPlan, PawnTask } from '../types.ts';
import { BOOTH, BUILD, HERD } from './rules.ts';
import { HOUSE, ROOM, tiled, roofYears } from './house.ts';
import { plansIn, householdPlan } from './steps.ts';
import * as Projects from './projects.ts';
import * as Stores from './stores.ts';
import * as Facilities from './facilityrecords.ts';
import { storehouseWhy } from './storehouse.ts';
import { doneOf } from './progress.ts';
import { roofless } from './building.ts';
import { ROOF, roofWhy, key as roofKey } from './roof.ts';
import * as Stonewalls from './stonewalls.ts';
import { byreWhy } from './byrehouse.ts';
import { timberWhy } from './timberhouse.ts';
import { hallWhy, decorWhy, roundOf, nextRound } from './greathouse.ts';
import { BUILDS, stakedHome } from './camp.ts';
import * as M_sim_sites from './sites.ts';
import { barnWhy } from './projectmenu.ts';

// The site of farm f's own cottage under way (sim/sites farmSite, VB-1937), or null.
const homeSite = (st: State, f: Farmstead) => M_sim_sites.ofFarm(st, f.id);

const sum = (a: readonly number[]) => a.reduce((s: number, x: number) => s + x, 0);
// ---- the tables: later rungs (a timber house) and outbuildings (a byre) are added here, with the rules that build them ----
// Each rung: `from` the rung it is built from (null: the first), `needs` {timber (loads), stone (loads), hours (of work, its stages'
// sum)}, `gives` in the sim's own terms: `roof` (sim/hunger's: 'none' the open sky, 'booth' a booth's roof, 'house'), `sleeps` (the
// house's room, sim/house ROOM: a household over it is crowded), `fire` (the day's firewood over a cottage's),
// `wear` (a year, of its condition 0..1), `standing` (the house's term, sim/house; 0 none).
type Rung = {
  from: string | null;
  needs: { timber: number; stone: number; hours: number };
  gives: { roof: string; sleeps: number; fire?: number; wear: number; standing: number };
};
const RUNGS: Readonly<Record<string, Rung>> = Object.freeze({
  camp: {
    from: null,
    needs: { timber: 0, stone: 0, hours: 0 },
    gives: { roof: 'none', sleeps: 0, wear: 0, standing: 0 },
  },
  // the shelter on the house tile (VB-1666): poles, bark and turf, a booth's cost, roof, room and wear (BOOTH), built up in place
  shelter: {
    from: 'camp',
    needs: { timber: BOOTH.wood, stone: 0, hours: BOOTH.hours },
    gives: { roof: 'booth', sleeps: BOOTH.sleeps, wear: BOOTH.wear, standing: 0 },
  },
  cottage: {
    from: 'shelter',
    needs: { timber: BUILD.timber, stone: 0, hours: sum(Object.values(BUILD.house.cottage)) }, // its timber felled too (VB-2164)
    gives: { roof: 'house', sleeps: ROOM.cottage, fire: 1, wear: HOUSE.wear, standing: HOUSE.term },
  },
  // the timber house (VB-1664): built up from the cottage by a project of its own (the making `timberhouse`, sim/timberhouse), more room
  // and a smaller fire; it wears and stands as a cottage does
  timber: {
    from: 'cottage',
    needs: { timber: BUILD.timberHouse.timber, stone: 0, hours: sum(BUILD.timberHouse.hours) },
    gives: {
      roof: 'house',
      sleeps: ROOM.timber,
      fire: ROOM.timberFire,
      wear: HOUSE.wear,
      standing: HOUSE.term + HOUSE.gain.farmhouse,
    },
  },
  // the great house (sim/greathouse), a hall on a stone cellar, from a farmhouse on stone
  hall: {
    from: 'timber',
    needs: { timber: BUILD.greatHouse.timber, stone: 0, hours: sum(BUILD.greatHouse.hours) },
    gives: {
      roof: 'house',
      sleeps: ROOM.hall,
      fire: ROOM.timberFire,
      wear: HOUSE.wearStone,
      standing: HOUSE.term + HOUSE.gain.farmhouse + HOUSE.gain.stone + HOUSE.gain.hall,
    },
  },
});
// The stone foundation (VB-332; Kim, 24 Nov 2026: "Maybe have the foundation as a separate property. It is also more prestigious"): not
// a rung but a property of the main building (farmstead.grade, 'ground' or 'stone'), laid under a house of any rung from the cottage
// up and kept when it is built up; `gives` its house's wear a year and standing term on stone (sim/house), against the ground's.
const FOUNDATION = Object.freeze({
  from: 'cottage',
  needs: { timber: 0, stone: BUILD.foundationStone, hours: BUILD.foundationHours },
  gives: { wear: HOUSE.wearStone, standing: HOUSE.gain.stone },
});
// The tile roof (VB-369), a part as the foundation is: laid on a house of any rung from the cottage up and kept when it is built up, of
// tiles a potter fires to order (sim/tilery); `gives` what it takes off the house's wear a year and adds to its standing term.
const ROOFING = Object.freeze({
  from: 'cottage',
  needs: { timber: 0, stone: 0, tiles: ROOF.tiles, hours: ROOF.hours },
  gives: { wear: HOUSE.wearTile, standing: HOUSE.gain.tile },
});
// Each outbuilding (VB-1911: one row, a facility of the farm, sim/facilities): `from` the rung the farm must stand at, `name`, `stages`
// its stages' job kinds (their modules': sim/building's barn, sim/byrehouse, sim/storehouse), their hours BUILD's and the walls waiting
// for BUILD's timber (`build`), `gives` in the sim's terms (a storehouse: the grain's spoilage times `loss`, sim/hunger; a barn: the hay's,
// sim/byre). Each is declared a facility of its name, `farm` (it goes with the farm), and given `needs` as a rung's and `kinds` its
// stages' job kinds. The making of the same name (sim/makings) founds it at the farm's house (sim/facilityrecords foundOn), each stage done
// raises it (raiseOn), and the farm reads it standing (sim/facilityrecords standing): sim/upgrade's chain `outbuilding` builds any of them so
// (VB-1663).
const ROWS = {
  // the storehouse (VB-1898): the grain and the food keep in it
  storehouse: {
    from: 'cottage',
    name: 'storehouse',
    build: BUILD.storehouse,
    stages: ['storewalls', 'storeroof'],
    gives: { store: 'grain', loss: BUILD.storehouse.loss },
  },
  barn: {
    from: 'cottage',
    name: 'barn',
    build: BUILD.barn,
    stages: ['barnbase', 'barnwalls', 'barnroof'],
    gives: { store: 'hay', loss: BUILD.barn.loss },
  },
  // the byre (VB-1665): the animals' places through the stall winter (HERD.byre, sim/byre); a farm without one winters them in the open
  byre: {
    from: 'cottage',
    name: 'byre',
    build: BUILD.byre,
    stages: ['byrewalls', 'byreroof'],
    gives: { places: HERD.byre },
  },
};
export type Outbuilding = {
  from: string;
  needs: { timber: number; stone: number; hours: number };
  gives: { store?: string; loss?: number; places?: number };
  kinds: string[];
};
const OUTBUILDINGS: Record<string, Outbuilding> = {}; // a row an outbuilding
for (const [what, R] of Object.entries(ROWS)) {
  const B = R.build,
    walls = R.stages.findIndex((job) => job.endsWith('walls'));
  Facilities.declareFacility(what, {
    name: R.name,
    farm: true,
    may: () => null,
    stages: R.stages.map((job, i) => ({ job, hours: B.hours[i], ...(i === walls ? { timber: B.timber } : {}) })),
  });
  OUTBUILDINGS[what] = Object.freeze({
    from: R.from,
    needs: { timber: B.timber, stone: 0, hours: sum(B.hours) },
    gives: R.gives,
    kinds: [...R.stages],
  });
}
Object.freeze(OUTBUILDINGS);
// ---- the rung a farm stands at, from its state as it is ----
// A farm with no cottage yet (f.rung === 'shelter'): a camp while its household sleeps under the open sky (sim/building roofless: its camp, or its
// shelter being raised or worn to nothing; in a save before VB-1666 its booth staked and not yet raised, or rotted), else a shelter
// (standing; or, in such a save, its booth raised, or the mark of sim/settle's settlers, who slept as in a house). A
// farm with its cottage: a cottage, on the ground or on stone (f.grade: the foundation, a property of the house, VB-1663); or the rung
// stored where it cannot be derived (f.rung: the timber house, VB-1664).
const householdOf = (st: State, f: Farmstead) => (f.household === null ? null : st.households[f.household]);
function rungOf(st: State, f: Farmstead) {
  if (f.camp === true) return 'camp';
  if (f.rung === 'shelter') {
    const hh = householdOf(st, f);
    return hh && roofless(st, hh) ? 'camp' : 'shelter';
  }
  return f.rung || 'cottage';
}
// ---- what is being built now ----
// The hours left of plan p from its open step on, the open step's done hours read from its live job (posted under `key`) or its record.
function hoursLeft(st: State, p: ProjectPlan, key: string) {
  let left = 0;
  // a step with no hours adds NaN, as the sum always did
  for (let i = p.open || 0; i < p.steps.length; i++) left += p.steps[i].hours ?? Number.NaN;
  const s = p.steps[p.open || 0],
    j = key ? st.jobs.get(key) : null;
  return Math.max(0, left - (j ? doneOf(st, j, s.hours ?? Number.NaN) : s.done || 0));
}
// ---- the plan's tasks that cover a part of the farm ----
// Whether a task of a plan of farm f's household's members (VB-1746: the played pawn's plan before) covers rung `what` of farm f: the
// shelter by the farmstead task, a later rung by an upgrade task
// of the house's tile naming it; the stone foundation (`foundation`) by the foundation task of the house's tile, an outbuilding by an
// outbuilding task there naming it (VB-1663).
function planned(st: State, f: Farmstead, what: string) {
  return f.household !== null && plansIn(st, f.household).some((pp) => plannedIn(pp, f, what));
}
function plannedIn(pp: { tasks: PawnTask[] }, f: Farmstead, what: string) {
  if (what === 'shelter') return pp.tasks.some((t) => t.key === undefined && t.kind === 'farmstead');
  if (what === 'foundation')
    return pp.tasks.some((t) => t.key === undefined && t.kind === 'stonebase' && t.site === f.house);
  if (what === 'roof') return pp.tasks.some((t) => t.key === undefined && t.kind === 'tileroof' && t.site === f.house);
  const kind = Object.hasOwn(OUTBUILDINGS, what) ? 'outbuilding' : 'upgrade';
  return pp.tasks.some((t) => t.key === undefined && t.kind === kind && t.site === f.house && t.what === what);
}
// the stone foundation under way: the building step of the household's plan (sim/building buildStep), which a head holding off projects
// has none of (VB-1661: read at once, not at its next review, once the player takes the plan by hand) but for its foundation task
const stoneUnderWay = (st: State, hh: Household | null, f: Farmstead) =>
  f.rung !== 'shelter' &&
  f.grade === 'ground' &&
  !!hh &&
  !!st.plans.households.get(hh.id)?.build &&
  (!Projects.heldOff(st, hh.id) || planned(st, f, 'foundation'));
// The stone foundation under way at farm f: {what: 'foundation', step (its building step's kind, 'raise' once the heap holds the
// stone), hoursLeft (the raising's)}, or null.
function stoneBuilding(st: State, hh: Household | null, f: Farmstead) {
  if (!hh || !stoneUnderWay(st, hh, f)) return null;
  const step = householdPlan(st, hh.id).build,
    heap = Stores.heldOf(hh, 'stone') >= BUILD.foundationStone,
    j = st.jobs.get(`raise:f${f.id}`);
  const done = j ? doneOf(st, j, BUILD.foundationHours) : 0;
  if (heap) return { what: 'foundation', step: 'raise', hoursLeft: BUILD.foundationHours - done };
  if (!step) throw new Error(`farm ${f.id}'s foundation is under way with no building step`);
  return { what: 'foundation', step: step.kind, hoursLeft: BUILD.foundationHours - done };
}
// The tile roof being laid at farm f: {what: 'roof', step, hoursLeft}, or null (its tiles are ordered and fetched before)
function roofBuilding(st: State, f: Farmstead) {
  const j = st.jobs.get(roofKey(f));
  return j ? { what: 'roof', step: j.kind, hoursLeft: ROOF.hours - doneOf(st, j, ROOF.hours) } : null;
}
// Whether a task of a plan of farm f's household's members has the walls of building `what` laid in stone
const wallsPlanned = (st: State, f: Farmstead, what: string) =>
  f.household !== null &&
  plansIn(st, f.household).some((pp) =>
    pp.tasks.some((t) => t.key === undefined && t.kind === 'stonewalls' && t.site === f.house && t.what === what),
  );
// The stone walls of building `what` being laid at farm f: {what, step, hoursLeft}, or null (their stone is fetched before)
function wallsBuilding(st: State, f: Farmstead, what: string) {
  const j = st.jobs.get(Stonewalls.key(f, what)),
    { hours } = Stonewalls.rowOf(f, what);
  return j ? { what: `walls:${what}`, step: j.kind, hoursLeft: hours - doneOf(st, j, hours) } : null;
}
// Why the played pawn id cannot plan stone walls for building `what` of farm f, or null (VB-370): the head, the walls' own check, one
// building at a time.
const stonewallsWhy = (st: State, id: number, f: Farmstead, what: string) => {
  const why = headWhy(st, id, f) || Stonewalls.wallsWhy(st, householdOf(st, f), f, what);
  if (why) return why;
  if (wallsPlanned(st, f, what)) return `stone walls for the ${what} are planned already`;
  const other = Stonewalls.BUILDINGS.find((k) => wallsPlanned(st, f, k));
  return other ? `stone walls for the ${other} are planned: one building at a time` : null;
};
// The farm's buildings that stand, each as it is or may be in stone (farmView's `walls`): {what, stone, needs, gain, ok, why, planned, building}
const wallsView = (st: State, hh: Household | null, f: Farmstead, handPawn: number | null) =>
  Stonewalls.BUILDINGS.filter((what) =>
    what === 'house' ? f.rung !== 'shelter' : Facilities.standing(st, f, what),
  ).map((what) => {
    const why = handPawn !== null ? stonewallsWhy(st, handPawn, f, what) : Stonewalls.wallsWhy(st, hh, f, what),
      { stone, hours, gain } = Stonewalls.rowOf(f, what);
    return {
      what,
      stone: Stonewalls.inStone(st, f, what),
      needs: { timber: 0, stone, hours },
      gain,
      ok: why === null,
      why,
      planned: wallsPlanned(st, f, what),
      building: wallsBuilding(st, f, what),
    };
  });
// Outbuilding `what` under way at farm f (its household's project of that making; the timber house's, the making `timberhouse`, as
// the rung `timber`): {what, step (its open stage's kind), hoursLeft}, or null.
function outBuilding(st: State, hh: Household | null, f: Farmstead, what: string, making = what) {
  const p = hh ? Projects.projectsOf(st, 'household', hh.id).find((q: ProjectPlan) => q.what === making) : null;
  if (!p) return null;
  const s = p.steps[p.open];
  return { what, step: s.kind, hoursLeft: hoursLeft(st, p, `${s.kind}:f${f.id}`) };
}
// What farm f's household is building now, the main building first, then its foundation, then an outbuilding: {what, step (the open
// step's kind), hoursLeft}, or null.
function building(st: State, hh: Household | null, f: Farmstead) {
  if (!hh) return null;
  const s = f.rung === 'shelter' ? f.shelter : null;
  if (s && s.built === null) {
    const j = st.jobs.get(`shelter:f${f.id}`),
      left = BOOTH.hours - (j ? doneOf(st, j, BOOTH.hours) : s.done);
    return {
      what: 'shelter',
      step: !s.cleared ? 'clearsite' : Projects.lacks(s, BOOTH.wood) > 0 ? 'timber' : 'shelter',
      hoursLeft: Math.max(0, left) + (s.cleared ? 0 : BOOTH.clear),
    };
  }
  const b = f.rung === 'shelter' && !s ? stakedHome(st, hh, f) : null;
  if (b) {
    const k = b.steps[b.open || 0].kind;
    return { what: 'shelter', step: k, hoursLeft: hoursLeft(st, b, `${k === 'clearsite' ? k : 'booth'}:o${b.booth}`) };
  }
  const c = homeSite(st, f);
  if (c) {
    const plot = M_sim_sites.plotOf(st, c),
      tr = plot.places[0],
      step = tr.i < tr.steps.length ? tr.steps[tr.i] : plot.steps[plot.open].kind;
    return { what: 'cottage', step, hoursLeft: M_sim_sites.hoursLeft(st, c) };
  }
  const timber = outBuilding(st, hh, f, 'timber', 'timberhouse');
  if (timber) return timber;
  const hall = outBuilding(st, hh, f, 'hall', 'greathouse');
  if (hall) return hall;
  const round = nextRound(f),
    decor = round && outBuilding(st, hh, f, round, 'decoration');
  if (decor) return decor;
  const stone = stoneBuilding(st, hh, f);
  if (stone) return stone;
  const roof = roofBuilding(st, f);
  if (roof) return roof;
  for (const what of Stonewalls.BUILDINGS) {
    const o = wallsBuilding(st, f, what);
    if (o) return o;
  }
  for (const what of Object.keys(OUTBUILDINGS)) {
    const o = outBuilding(st, hh, f, what);
    if (o) return o;
  }
  return null;
}
// ---- why a rung cannot be begun now, in its own checks' words (null: it can) ----
// A check of a rung or an outbuilding: why farm f's household (hh, null when it has none) cannot begin it now, or null when it can.
type Check = (st: State, hh: Household | null, f: Farmstead) => string | null;
// farm f's household is its own (own: none is the reason it is not), narrowing hh
const own = (st: State, hh: Household | null, f: Farmstead) =>
  !hh || f.household !== hh.id ? `farm ${f.id} has no household of its own` : null;
const isOwn = (st: State, hh: Household | null, f: Farmstead): hh is Household => own(st, hh, f) === null;
// a timber house is begun from a cottage by its making (sim/timberhouse timberWhy), one at a time
const timberRule = (st: State, hh: Household) =>
  Projects.underWay(st, hh.id, 'timberhouse') ? `the household has a farmhouse under way` : timberWhy(st, hh);
// a check of the household that needs it to be farm f's own (own), else the reason it is not
const whenOwn =
  (check: (st: State, hh: Household) => string | null): Check =>
  (st, hh, f) =>
    isOwn(st, hh, f) ? check(st, hh) : own(st, hh, f);
const WHY: Record<string, Check> = {
  camp: () => 'a camp is not built',
  // the camp's head places the farmstead (sim/camp, the build menu's farmstead), which begins the shelter on the house tile; one begun
  // (or worn to nothing, and raised again) is raised by its household's work (sim/building), not begun again
  shelter: (st, hh, f) => {
    if (!isOwn(st, hh, f)) return own(st, hh, f);
    if (f.camp === true && !f.shelter) return BUILDS.farmstead.why(st, hh.holder); // the farmstead task's check: planned already
    if (f.shelter || stakedHome(st, hh, f)) return `the shelter at ${f.name} is being raised`;
    return null;
  },
  // a cottage is begun on a farm at its shelter whose household has none under way (sim/sites farmSite)
  cottage: (st, hh, f) => {
    if (!isOwn(st, hh, f)) return own(st, hh, f);
    if (f.rung !== 'shelter') return `${f.name} has a cottage`;
    return homeSite(st, f) ? `the household has a cottage under way` : null;
  },
  // a timber house is begun from a cottage by its making (sim/timberhouse timberWhy), one at a time
  timber: whenOwn(timberRule),
  hall: whenOwn((st, hh) => hallWhy(st, hh)),
};
// the stone foundation's step (sim/building buildStep): a house from the cottage up on the ground, none begun; beside any other project
// (VB-1668)
const stoneWhy = (st: State, hh: Household | null, f: Farmstead) => {
  if (!isOwn(st, hh, f)) return own(st, hh, f);
  if (f.rung === 'shelter') return `${f.name} has no cottage yet`;
  if (f.grade !== 'ground') return `the house at ${f.name} stands on stone`;
  return stoneUnderWay(st, hh, f) ? `the household has a stone foundation under way` : null;
};
// an outbuilding: none built, none under way, and its making's own check (a barn: sim/projectmenu barnWhy)
const OUT_WHY: Record<string, Check> = {
  storehouse: whenOwn(storehouseWhy),
  barn: whenOwn(barnWhy),
  byre: whenOwn(byreWhy),
};
const outRule = (st: State, hh: Household | null, f: Farmstead, what: string) =>
  Facilities.standing(st, f, what)
    ? `${f.name} has a ${what}`
    : hh && Projects.underWay(st, hh.id, what)
      ? `the household has a ${what} under way`
      : OUT_WHY[what](st, hh, f);
// ---- the plan tasks' checks: the played head builds up its farm as tasks of its plan (VB-1660, VB-1663) ----
// The head's check, shared by the tasks: the farm's own household, pawn id its head.
function headWhy(st: State, id: number, f: Farmstead) {
  const hh = householdOf(st, f);
  if (!isOwn(st, hh, f)) return own(st, hh, f);
  return hh.holder !== id ? 'only the head of the household builds up its house' : null;
}
// Why pawn id cannot begin rung `what` of farm f now, or null (sim/upgrade's verb beginCottage): the head of the farm's household; a rung
// of RUNGS that follows the one standing, the farm no longer a camp; the cottage (none under way) and the timber house (its making's
// check, none under way) are built today, a later rung not yet ('not yet').
function rungWhy(st: State, id: number, f: Farmstead | null, what: string) {
  if (!f) throw new Error(`sim/ladder: rung ${what} of no farm (pawn ${id})`);
  const why = headWhy(st, id, f);
  if (why) return why;
  if (roundOf(what)) {
    const hh = householdOf(st, f)!; // headWhy: the farm's own household
    return decorWhy(st, hh) || (what === nextRound(f) ? null : `the great house is decorated a round at a time`);
  }
  if (!Object.hasOwn(RUNGS, what)) return `there is no rung ${what}`;
  const rung = rungOf(st, f);
  if (rung === 'camp')
    return f.camp === true
      ? `${f.name} is still a camp: place the farmstead first`
      : `${f.name} has no roof: raise its shelter first`;
  if (RUNGS[what].from !== rung) return `a ${what} is built from a ${RUNGS[what].from}, and ${f.name} is a ${rung}`;
  if (what === 'timber') {
    const hh = householdOf(st, f);
    return hh ? timberRule(st, hh) : own(st, hh, f);
  }
  if (what === 'hall') {
    const hh = householdOf(st, f);
    return hh ? hallWhy(st, hh, undefined, true) : own(st, hh, f);
  }
  if (what !== 'cottage') return 'not yet';
  return homeSite(st, f) ? `the household has a cottage under way` : null;
}
// Why the played pawn id cannot plan the upgrade of farm f to `what`, or null: rungWhy, and none planned already.
const upgradeWhy = (st: State, id: number, f: Farmstead, what: string) =>
  rungWhy(st, id, f, what) || (planned(st, f, what) ? `the ${what} is planned already` : null);
// Why the played pawn id cannot plan farm f's stone foundation, or null (VB-1663): the head, the step's own check (stoneWhy), none planned.
const foundationWhy = (st: State, id: number, f: Farmstead) =>
  headWhy(st, id, f) ||
  stoneWhy(st, householdOf(st, f), f) ||
  (planned(st, f, 'foundation') ? 'the stone foundation is planned already' : null);
// Why the played pawn id cannot plan a tile roof on farm f's house, or null (VB-369): the head, the roof's own check, none planned.
const tileroofWhy = (st: State, id: number, f: Farmstead) =>
  headWhy(st, id, f) ||
  roofWhy(st, householdOf(st, f), f) ||
  (planned(st, f, 'roof') ? 'the tile roof is planned already' : null);
// Why the played pawn id cannot plan outbuilding `what` at farm f, or null (VB-1663): one of OUTBUILDINGS, the head, none built or
// under way, its making's check, none planned.
function outWhy(st: State, id: number, f: Farmstead | null, what: string) {
  if (!Object.hasOwn(OUTBUILDINGS, what)) return `there is no outbuilding ${what}`;
  if (!f) throw new Error(`sim/ladder: outbuilding ${what} of no farm (pawn ${id})`);
  return (
    headWhy(st, id, f) ||
    outRule(st, householdOf(st, f), f, what) ||
    (planned(st, f, what) ? `the ${what} is planned already` : null)
  );
}
// ---- any of them by one name: a rung, 'foundation', 'roof', 'walls' (the house's, of stone) or an outbuilding (sim/homegoals) ----
// How building `what` is at farm f: 'stands', 'building' or 'planned'; null for none of these
function homeState(st: State, f: Farmstead, what: string) {
  const hh = householdOf(st, f),
    at = (k: string) => Object.keys(RUNGS).indexOf(k),
    rung = Object.hasOwn(RUNGS, what),
    making: Record<string, string> = { timber: 'timberhouse', hall: 'greathouse' };
  const stands = rung
    ? at(rungOf(st, f)) >= at(what)
    : what === 'foundation'
      ? f.grade !== 'ground' && f.rung !== 'shelter'
      : what === 'roof'
        ? tiled(f)
        : what === 'walls'
          ? Stonewalls.inStone(st, f, 'house')
          : !!Facilities.standing(st, f, what);
  if (stands) return 'stands';
  const building =
    what === 'cottage'
      ? homeSite(st, f)
      : what === 'foundation'
        ? stoneBuilding(st, hh, f)
        : what === 'roof'
          ? roofBuilding(st, f)
          : what === 'walls'
            ? wallsBuilding(st, f, 'house')
            : hh && Projects.underWay(st, hh.id, making[what] ?? what);
  if (building) return 'building';
  return (what === 'walls' ? wallsPlanned(st, f, 'house') : planned(st, f, what)) ? 'planned' : null;
}
// Why pawn id cannot plan it now, or null
const homeWhy = (st: State, id: number, f: Farmstead, what: string) =>
  what === 'foundation'
    ? foundationWhy(st, id, f)
    : what === 'roof'
      ? tileroofWhy(st, id, f)
      : what === 'walls'
        ? stonewallsWhy(st, id, f, 'house')
        : Object.hasOwn(OUTBUILDINGS, what)
          ? outWhy(st, id, f, what)
          : upgradeWhy(st, id, f, what);
// What can be built up next at farm f (farmView): the rungs built from the one standing, and a great house's next round of decoration
function nextOf(st: State, f: Farmstead, hh: Household | null, rung: string, handPawn: number | null) {
  const next = Object.keys(RUNGS)
    .filter((k) => RUNGS[k].from === rung)
    .map((what) => {
      const why = handPawn !== null && what !== 'shelter' ? upgradeWhy(st, handPawn, f, what) : WHY[what](st, hh, f);
      return { what, needs: { ...RUNGS[what].needs }, ok: why === null, why, planned: planned(st, f, what) };
    });
  const round = nextRound(f);
  if (!round) return next;
  const why = handPawn !== null ? upgradeWhy(st, handPawn, f, round) : own(st, hh, f) || decorWhy(st, hh!),
    needs = { timber: 0, stone: 0, hours: BUILD.greatHouse.decor.hours };
  return [...next, { what: round, needs, ok: why === null, why, planned: planned(st, f, round) }];
}
// Sim.farmView(st, farmId, pawn): plain data for the page, writing nothing: {rung, building (null, or {what, step, hoursLeft}; what a
// rung, 'foundation' or an outbuilding), next: [{what, needs, ok, why, planned}] (the rungs built from the one standing), foundation:
// {grade, needs, ok, why, planned, building (null, or as building's)}, roof: the same with kind ('turf' or 'tile') and
// years (left of it as the house is kept, null under a shelter), outbuildings: [{what, built, needs, ok, why, planned, building}],
// walls: the buildings that stand, each in stone or not (wallsView)};
// null for no such farm. Asked by `pawn` (the page: the played pawn), the farm's head, ok and why are its plan task's check (what its
// controller may author); asked by no pawn or another, the head's own rule's (VB-1753: keyed by pawn, not by who is played).
function farmView(st: State, id: number, pawn: number | null = null) {
  const f = st.farmsteads[id];
  if (!f) return null;
  const hh = householdOf(st, f),
    rung = rungOf(st, f),
    handPawn: number | null = pawn !== null && hh !== null && hh.holder === pawn ? pawn : null;
  const next = nextOf(st, f, hh, rung, handPawn);
  const fwhy = handPawn !== null ? foundationWhy(st, handPawn, f) : stoneWhy(st, hh, f);
  const foundation = {
    grade: f.grade || 'ground',
    needs: { ...FOUNDATION.needs },
    ok: fwhy === null,
    why: fwhy,
    planned: planned(st, f, 'foundation'),
    building: stoneBuilding(st, hh, f),
  };
  const rwhy = handPawn !== null ? tileroofWhy(st, handPawn, f) : roofWhy(st, hh, f);
  const roof = {
    kind: tiled(f) ? 'tile' : 'turf',
    years: f.rung === 'shelter' ? null : roofYears(st, f),
    needs: { ...ROOFING.needs },
    ok: rwhy === null,
    why: rwhy,
    planned: planned(st, f, 'roof'),
    building: roofBuilding(st, f),
  };
  const outbuildings = Object.keys(OUTBUILDINGS).map((what) => {
    const why = handPawn !== null ? outWhy(st, handPawn, f, what) : outRule(st, hh, f, what);
    return {
      what,
      built: !!Facilities.standing(st, f, what),
      needs: { ...OUTBUILDINGS[what].needs },
      ok: why === null,
      why,
      planned: planned(st, f, what),
      building: outBuilding(st, hh, f, what),
    };
  });
  return {
    rung,
    building: building(st, hh, f),
    next,
    foundation,
    roof,
    outbuildings,
    walls: wallsView(st, hh, f, handPawn),
  };
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['farmView'] as const;
export {
  RUNGS,
  FOUNDATION,
  ROOFING,
  OUTBUILDINGS,
  rungOf,
  rungWhy,
  upgradeWhy,
  foundationWhy,
  tileroofWhy,
  stonewallsWhy,
  outWhy,
  homeState,
  homeWhy,
  farmView,
  X_PAGE as PAGE,
};
