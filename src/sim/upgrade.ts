// @sys sim/upgrade [agency]: the main building built up a rung as a task of the player's plan (VB-1660; Kim, 24 Nov 2026: "It should then be
import type { Command, Household, State, ProjectPlan, Farmstead, PlanStep, PawnTask } from '../types.ts';
import type { GoalStep } from './kinds.ts';
import type { FarmSite } from './sites.ts';
import * as VB from '../vb.ts';
import { BUILD, ECON, cal } from './rules.ts';
import { crowded, decorOf, tiled } from './house.ts';
import { taskAt, householdTasks, startsAt } from './steps.ts';
import { register, issue } from './commands.ts';
import { notLivingWhy } from './records.ts';
import { fillFromHome, stoneSource } from './building.ts';
import { cutHeld } from './cutting.ts';
import * as Projects from './projects.ts';
import { stoneKey } from './churchstone.ts';
import { makingOf } from './makings.ts';
import * as Stores from './stores.ts';
import { hands } from './targets.ts';
import * as Facilities from './facilityrecords.ts';
import { COTTAGE, cottageSteps } from './cottageplan.ts';
import * as M_sim_expansion from './expansion.ts';
import { byreWhy } from './byrehouse.ts';
import { wantsMore } from './cowgoal.ts';
import { timberWhy } from './timberhouse.ts';
import * as Camp from './camp.ts';
import * as M_sim_sites from './sites.ts';
import { KINDS, headCmd } from './kinds.ts';
import { ROOF, GOOD as TILES, roofWhy, askedFor as tilesAsked, key as roofKey } from './roof.ts';
import * as Stonewalls from './stonewalls.ts';
import { stepEstimate } from './estimate.ts';
import { rungWhy, foundationWhy, tileroofWhy, stonewallsWhy, outWhy, OUTBUILDINGS } from './ladder.ts';
import { goals } from './tasks.ts';
import { roundOf, hallWhy } from './greathouse.ts';
//   possible to upgrade the main building"): the goal `upgrade` (the shelter to a cottage today), declared as goal kinds (sim/tasks goals, VB-1777) at
//   load; the head's verb that begins the cottage (beginCottage: its plan made as sim/settle and sim/scenarios make it); and the timber
//   held at home taken into the walls of a cottage so begun before any is fetched; a camp's household left to itself placing its
//   farmstead and beginning its cottage by its head's own rule (ownRung, VB-1658); the house set on stone and an outbuilding built as
//   tasks of the plan (VB-1663: the goals `foundation`, its review asked at once, and `outbuilding`, the timber at home first); a tile
//   roof as a task (VB-369: the goal `tileroof`, its tiles ordered of a potter); a farm
//   with animals and no byre building one by its head's own rule (ownByre, VB-1665); the cottage built up to a timber house (VB-1664) as a
//   task of the plan (the goal `upgrade`, what 'timber': the making `timberhouse`, sim/timberhouse, the timber at home first) and by a
//   crowded household's head's own rule (ownTimber)

const { projectsOf, lacks, stoneShort } = Projects;

// The `g` of an upgrade or an outbuilding goal: the rung or outbuilding to build (`what`).
type WhatArg = { what?: string | null; site?: number };
// The place of the upgrade goal (its `at`): the farm, its household, the house's tile, the rung the task builds, the cottage's site
// once begun (or null) and the timber house's project once begun (or null).
type UpgradeWhere = {
  f: Farmstead;
  hh: Household;
  tile: number;
  what: string | undefined; // a task without one reads as none
  on?: number; // the hex chosen for its great house
  cottage: FarmSite | null;
  project: ProjectPlan | null;
};
// The place of the foundation goal: the farm, its household, the house's tile, the building step of its plan (or null).
type FoundationWhere = {
  f: Farmstead;
  hh: Household;
  tile: number;
  step: { tile: number; kind: string | null } | null;
};
// The place of an outbuilding goal: the farm, its household, the house's tile, the outbuilding (or null), its project once begun.
type OutWhere = { f: Farmstead; hh: Household; tile: number; what: string | null; project: ProjectPlan | null };

// The site of household hid's farm's own cottage (sim/sites farmSite, VB-1937), or null.
const siteOfHome = (st: State, hid: number): FarmSite | null => {
  const f = farmOf(st, hid);
  return f ? M_sim_sites.ofFarm(st, f.id) : null;
};

const WALLS = COTTAGE.indexOf('walls');
// The farm of household hid while it lives, or null.
const farmOf = (st: State, hid: number | null) => {
  const hh = hid === null || hid === undefined ? null : st.households[hid];
  return hh && !hh.dissolved && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null;
};
// ---- the verb: the head begins its cottage ----
// beginCottage(tile): the head of a household living in its shelter (VB-1666) begins its cottage at its house (`tile`): its farm's own
// site (sim/sites farmSite, VB-1937: one way to build a new farm's cottage, a site's), its work its household's (farmWork), and the
// timber held at home taken into its walls. A verb, not the making registry: the cottage is the household's one main building, not a
// small construction beside others; the plan's chain reaches it as the farmstead's placing.
function beginWhy(st: State, id: number, tile: number) {
  const p = st.pawns[id],
    f = p ? farmOf(st, p.household) : null;
  if (!f) return `pawn ${id} has no household`;
  if (f.house !== tile) return `the household's house is not at ${tile}`;
  return rungWhy(st, id, f, 'cottage');
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    beginCottage: Record<string, any>;
  }
}
register('beginCottage', {
  name: 'Begin a cottage',
  does: "Begin raising a cottage in place of the household's hut.",
  check: (st: State, c) => notLivingWhy(st, c.actor) || beginWhy(st, c.actor, c.target),
  run: (st: State, c) => {
    const hid = st.pawns[c.actor].household;
    if (hid === null) throw new Error('sim/upgrade: beginCottage for a pawn with no household');
    const hh = st.households[hid],
      f = st.farmsteads[hh.farmstead],
      s = M_sim_sites.farmSite(st, f);
    fillFromHome(st, hh, { site: M_sim_sites.wallsOf(st, s), need: BUILD.timber }); // the timber at home first
  },
});
VB.counter('campLook', 'Households read each working hour for a camp left to itself (sim/upgrade ownRung, VB-1658)');
// ---- the head's own rule (VB-1658): a camp left to itself gets its roof ----
// Each working hour, every household whose farm was landed as a camp (sim/camp; f.camp set) and whose head does not hold off projects
// (sim/projects heldOff: automatic behaviour on, or a head not played) builds up by its own rule, by the verbs a player's plan issues:
// from a camp with no shelter begun it places the farmstead (sim/camp placeOwn); once the shelter stands (camp false, f.rung === 'shelter') it begins
// its cottage (beginCottage), as the solo start without `hand` makes it at the landing (sim/scenarios landAlone). Few farms are camps;
// the rest are passed over at one read each (the work counter campLook).
function ownRung(st: State) {
  const live = st.liveHouseholds;
  if (!live) throw new Error('sim/upgrade: no liveHouseholds to read (sim/records rebuildLiving has not run)');
  for (const hid of live) {
    VB.count.campLook++;
    const f = farmOf(st, hid);
    ownPlanned(st, st.households[hid]);
    if (f && !Facilities.standing(st, f, 'byre') && f.rung !== 'shelter') ownByre(st, st.households[hid]);
    if (f && f.rung !== 'shelter' && f.rung !== 'timber' && f.rung !== 'hall') ownTimber(st, st.households[hid]);
    if (!f || f.camp === undefined || f.rung !== 'shelter' || Projects.heldOff(st, hid)) continue;
    const hh = st.households[hid];
    if (f.camp === true) Camp.placeOwn(st, hh, f);
    else if (hh.holder !== null && !siteOfHome(st, hid))
      issue(st, { actor: hh.holder, verb: 'beginCottage', target: f.house, source: 'pawn' });
  }
}
// The rungs its player planned (VB-2371): a played head with automatic behaviour on begins each upgrade task of its plan from its day
// on, by the task's own act, as the plan's feeder (sim/controller) does with it off.
function ownPlanned(st: State, hh: Household) {
  const id = hh.holder;
  if (id === null || !st.pawns[id].control?.auto) return;
  const view = householdTasks(st, hh.id, false);
  if (!view) return;
  view.tasks.forEach((t, i) => {
    if (t.kind !== 'upgrade' || t.site === undefined || startsAt(view.steps[i]) > st.t) return;
    const where = upgrade.at(st, hh.id, t.site, t),
      act = where && upgrade.act(st, id, where, t.site);
    if (act) issue(st, act as Command);
  });
}
// The byre (VB-1665; one rule for every household, Kim): a head not held off projects whose farm has its cottage, no byre, and animals, or
// a meadow made for the cows it aims for (sim/cowgoal; Kim, 27 Dec 2026),
// begins one (the making `byre`, sim/byrehouse, under byreWhy) as soon as its hands are free of any other large project (its prudence,
// its own choice and not a refusal, VB-1668), before its first winter if it can: its animals winter in the open until it stands.
function ownByre(st: State, hh: Household) {
  if (hh.holder === null || Projects.heldOff(st, hh.id) || Projects.ownOf(st, hh.id)) return;
  if (!hh.herds.length && !(st.farmsteads[hh.farmstead].meadows.length && wantsMore(st, hh))) return;
  if (byreWhy(st, hh) !== null) return;
  issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'byre' }, source: 'pawn' });
}
// The timber house (VB-1664; one rule for every household, Kim): a head not held off projects whose household is crowded in its cottage
// (sim/house crowded: more members than ROOM.cottage) begins its timber house (the making `timberhouse`, by the verb `project`, as the
// plan's task does) in winter, when the fields and the hay are in (not the summer's slack: the haymaking's hands), with
// BUILD.timberHouse.hands working hands or more, and the making's check (timberWhy). The head's own choice, not the check's: it
// waits while another of its large projects is under way (Projects.ownOf); a played head's plan does not (the check has no such
// refusal). The crowding read first: one comparison a household an hour.
function ownTimber(st: State, hh: Household) {
  if (hh.holder === null || !crowded(st, hh) || Projects.heldOff(st, hh.id) || cal(st.t).season !== 3) return;
  if (hands(st, hh) < BUILD.timberHouse.hands || Projects.ownOf(st, hh.id)) return;
  if (timberWhy(st, hh) !== null) return;
  issue(st, { actor: hh.holder, verb: 'project', target: hh.id, args: { what: 'timberhouse' }, source: 'pawn' });
}
// ---- the goal: upgrade ----
// At the house's tile of the household's farm: {f, hh, tile, what (the task's rung, 'cottage' before it is planned), cottage (its plan
// once begun, or null), project (the timber house's, once begun, or null)}. Its act begins the cottage (beginCottage); then its stages
// at the house, the walls' timber trips before the walls while they lack it (their jobs stand at the wood: found by their keys); it
// leaves when the roof is on ('roof'), or when the household or its house is gone ('gone'). The timber house (what 'timber', VB-1664):
// its act begins the making `timberhouse` by the head's verb `project`, as an outbuilding task's does, then its stages as theirs, the
// timber at home first (sim/building drawHome); it leaves when it is finished.
// The making a rung is built by, where it is one ('timberhouse', 'greathouse', a round of 'decoration'), or null (the cottage: a site's)
const MAKING: Record<string, string> = { timber: 'timberhouse', hall: 'greathouse' };
const makingFor = (what: string | null | undefined) =>
  roundOf(what) ? 'decoration' : what && Object.hasOwn(MAKING, what) ? MAKING[what] : null;
// Whether rung `what` stands at farm f
const stands = (f: Farmstead, what: string | undefined) =>
  roundOf(what)
    ? decorOf(f) >= roundOf(what)
    : what === 'hall'
      ? f.rung === 'hall'
      : what === 'timber'
        ? f.rung === 'timber' || f.rung === 'hall'
        : f.rung !== 'shelter';
const trips = (lack: number) => Math.max(1, Math.ceil(lack / ECON.woodPerTrip - 1e-9));
// Whether the great house of a plan waits for its land: the hex its head chose (any, where none is) can be planned on but not taken yet
const landWaits = (st: State, { hh, what, on, project }: UpgradeWhere) =>
  what === 'hall' && !project && hallWhy(st, hh, on) !== null && hallWhy(st, hh, on, true) === null;
const upgrade = {
  noun: 'upgrade',
  // its act on the tile ring and in the plan (page/ui2land, page/ui2plan; sim/kinds TileAct)
  tileAct: {
    name: 'Build up the house',
    icon: 'act:build',
    offer: 'Build',
    done: 'the next building raised until it is finished',
    recipe: { at: ['house'], needs: ['timber'], gives: ['house'] },
  },
  mark: null,
  kinds: [
    'fell',
    'grub',
    'foundation',
    'timber',
    'walls',
    'hearth',
    'roof',
    'timberframe',
    'timberroof',
    'hallcellar',
    'hallframe',
    'hallroof',
    'halldecor',
  ],
  which: ['roof', 'gone'],
  // `what`: the rung to build, one that follows the one standing: the cottage or the timber house
  args: (g: WhatArg, st: State, id: number) => {
    if (g.what === undefined || g.what === null) return 'name the rung to build (what)';
    const why = rungWhy(st, id, farmOf(st, st.pawns[id].household), g.what);
    if (why !== null) return why;
    if (g.what !== 'hall' || g.site === undefined) return { what: g.what };
    // the hex its great house is to stand on, where the head names one (sim/court)
    return hallWhy(st, st.households[st.pawns[id].household!], g.site, true) ?? { what: g.what, on: g.site };
  },
  at: (st: State, hid: number, tile: number, task?: PawnTask): UpgradeWhere | null => {
    const f = farmOf(st, hid);
    if (!f || f.house !== tile || f.household !== hid) return null;
    const t = task && task.kind === 'upgrade' ? task : taskAt(st, hid, 'upgrade', tile);
    const what = t ? t.what : 'cottage';
    return {
      f,
      hh: st.households[hid],
      tile,
      what,
      on: t?.on,
      cottage: siteOfHome(st, hid),
      project: openMaking(st, hid, what),
    };
  },
  none: (tile: number) => `the household's house is not at ${tile}`,
  why: (st: State, { what, cottage }: UpgradeWhere) =>
    what === 'cottage' && cottage ? `the household has a cottage under way` : null,
  // the cottage plan's stages left (all of them before it is begun), the timber trips its walls lack before the walls: before it is
  // begun, what the timber at home will not cover
  steps: (st: State, hid: number, { f, hh, what, cottage: p, project }: UpgradeWhere): GoalStep[] => {
    const making = makingFor(what);
    if (making) return f.rung === 'shelter' || stands(f, what) ? [] : makingSteps(st, f, hh, making, project);
    if (f.rung !== 'shelter') return [];
    const Sites = M_sim_sites,
      plot = p ? Sites.plotOf(st, p) : null,
      tr = plot ? plot.places[0] : { tile: f.house, kind: 'house', steps: Sites.houseSteps(st, f.house), i: 0 },
      clearing = tr.steps
        .slice(tr.i)
        .map((k: string, n: number) => ({ kind: k, hours: M_sim_expansion.stepHours(st, { ...tr, i: tr.i + n }) })),
      list = [...clearing, ...(plot ? plot.steps.slice(plot.open) : cottageSteps(f.house))],
      lack =
        p && plot
          ? plot.open > WALLS
            ? 0
            : Projects.lacks(Sites.wallsOf(st, p), BUILD.timber)
          : Math.max(0, BUILD.timber - timberHome(st, hh)),
      key = `timber:s${p ? p.id : st.siteSeq}`,
      out: GoalStep[] = [];
    for (const s of list) {
      if (s.kind === 'walls' && lack > 0)
        out.push({
          kind: 'timber',
          hours: KINDS.timber.hours,
          n: trips(lack),
          from: -Infinity,
          keys: [key, `${key}b`],
        });
      out.push({ kind: s.kind, hours: s.hours, n: 1, from: -Infinity });
    }
    return out;
  },
  // a great house whose land still bears its crop or its hay waits for it
  hold: (st: State, hid: number, where: UpgradeWhere) => (landWaits(st, where) ? ['court'] : null),
  gone: (st: State, { f, what }: UpgradeWhere) => (stands(f, what) ? 'roof' : null),
  deadline: () => null,
  act: (st: State, id: number, where: UpgradeWhere, tile: number) =>
    makingFor(where.what)
      ? !where.project && where.f.rung !== 'shelter' && !stands(where.f, where.what) && !landWaits(st, where)
        ? headCmd(id, where.hh.id, {
            what: makingFor(where.what)!,
            // the hex chosen, while it can still be taken; else the head's own pick
            ...(where.on !== undefined && hallWhy(st, where.hh, where.on) === null ? { site: where.on } : {}),
          })
        : null
      : !where.cottage && where.f.rung === 'shelter' && where.what === 'cottage'
        ? { actor: id, verb: 'beginCottage', target: tile, args: null, source: 'player' }
        : null,
};
goals('sim/upgrade', { upgrade: [upgrade, 2120] }); // declared at load, before the first seed (VB-1660)
// ---- the goal: stonebase, the house set on stone (VB-1663) ----
// How the household of farm f gets its stone: as its building step says, else, before one opens, as it will (sim/building stoneSource), so
// that a plan's time is the same before it is made and after; picked where there is none in reach
const stoneBy = (st: State, f: Farmstead, step: { kind: string | null } | null) =>
  ((step ?? stoneSource(st, f, null)).kind ?? 'pick') as 'pick' | 'quarry';
// The house set on stone as a task of the plan: the head's own building step (sim/building buildStep, opened at a review of its plan),
// which a head holding off projects opens for this task alone; the plan asks its head for that review at once (`ask`,
// the event planAsks), as a firewood task asks for its cutting (VB-1661). Then the stone's loads as the step posts them (stoneWork:
// picked or quarried, two trips at a time, found by their keys at the source), and the raising at the house, outside the slack of the
// year as the cottage's stages are (VB-1660: the plan says when): the task is a step its controller authored, and it stands, whoever
// the controller (VB-1753; it was the played head with automatic behaviour off, any other raising in the slack). It leaves when the
// house stands on stone ('raised') or the household or its house is gone ('gone').
const foundation = {
  noun: 'stone foundation',
  // its act on the tile ring and in the plan (page/ui2land, page/ui2plan; sim/kinds TileAct)
  tileAct: {
    name: 'Lay a stone foundation',
    icon: 'good:stone',
    offer: 'Build',
    done: 'stone gathered and the house raised onto it',
    recipe: { at: ['house'], needs: ['stone'], gives: ['house'] },
  },
  mark: null,
  kinds: ['pick', 'quarry', 'raise'],
  which: ['raised', 'gone'],
  at: (st: State, hid: number, tile: number): FoundationWhere | null => {
    const f = farmOf(st, hid);
    if (!f || f.house !== tile || f.household !== hid) return null;
    const plan = st.plans.households.get(hid);
    return { f, hh: st.households[hid], tile, step: (plan && plan.build) || null };
  },
  none: (tile: number) => `the household's house is not at ${tile}`,
  why: (st: State, { f }: FoundationWhere, tile: number, id: number) => foundationWhy(st, id, f),
  // the loads the heap lacks (stoneBy), then the raising
  steps: (st: State, hid: number, { f, hh, step }: FoundationWhere): GoalStep[] => {
    if (f.rung === 'shelter' || f.grade !== 'ground') return [];
    const lack = Math.max(0, BUILD.foundationStone - Stores.heldOf(hh, 'stone')),
      out: GoalStep[] = [];
    if (lack > 0) {
      const kind = stoneBy(st, f, step);
      out.push({
        kind,
        hours: KINDS[kind].hours,
        n: lack,
        from: -Infinity,
        keys: [`${kind}:h${hid}`, `${kind}:h${hid}b`],
      });
    }
    out.push({
      kind: 'raise',
      hours: BUILD.foundationHours,
      n: 1,
      from: -Infinity,
      keys: [`raise:f${f.id}`],
    });
    return out;
  },
  gone: (st: State, { f }: FoundationWhere) => (f.grade === 'stone' ? 'raised' : null),
  deadline: () => null,
  // the household's rule that holds the stone back: no source in reach of the house (VB-1663)
  hold: (st: State, hid: number, where: FoundationWhere, y: GoalStep) =>
    y.kind !== 'raise' && where.step && where.step.tile < 0 ? ['stone'] : null,
  // no building step open yet: the plan asks its head for a review (at most one a day, sim/stores)
  ask: (st: State, hid: number) => {
    const f = farmOf(st, hid),
      plan = st.plans.households.get(hid);
    return !!f && f.rung !== 'shelter' && f.grade === 'ground' && !!plan && !plan.build && !plan.dirty;
  },
};
goals('sim/upgrade', { stonebase: [foundation, 2130] });
// ---- the goal: tileroof, a roof of tiles (VB-369) ----
// Tiles laid on the house as a task of the plan. While the head's plan holds it the household wants the tiles (sim/roof wants), so its
// review orders them of a potter (sim/asks), a back load at a time; the laying is posted once all are home, outside the slack of the year
// as the foundation's raising is. It leaves when the roof is on ('laid') or the household or its house is gone ('gone').
type RoofWhere = { f: Farmstead; hh: Household; tile: number };
const tileroof = {
  noun: 'tile roof',
  // its act on the tile ring and in the plan (page/ui2land, page/ui2plan; sim/kinds TileAct)
  tileAct: {
    name: 'Lay a tile roof',
    icon: 'good:rooftile',
    offer: 'Build',
    done: 'tiles ordered of a potter, fetched and laid on the house',
    recipe: { at: ['house'], needs: ['rooftile'], gives: ['house'] },
  },
  mark: null,
  kinds: ['laytiles'],
  which: ['laid', 'gone'],
  at: (st: State, hid: number, tile: number): RoofWhere | null => {
    const f = farmOf(st, hid);
    return !f || f.house !== tile || f.household !== hid ? null : { f, hh: st.households[hid], tile };
  },
  none: (tile: number) => `the household's house is not at ${tile}`,
  why: (st: State, { f }: RoofWhere, tile: number, id: number) => tileroofWhy(st, id, f),
  steps: (st: State, hid: number, { f, hh }: RoofWhere): GoalStep[] =>
    roofWhy(st, hh, f) ? [] : [{ kind: 'laytiles', hours: ROOF.hours, n: 1, from: -Infinity, keys: [roofKey(f)] }],
  gone: (st: State, { f }: RoofWhere) => (tiled(f) ? 'laid' : null),
  deadline: () => null,
  // the household's rule that holds the laying back: its tiles not all home
  hold: (st: State, hid: number, { hh }: RoofWhere) => (Stores.heldOf(hh, TILES) < ROOF.tiles ? ['tiles'] : null),
  // none asked for yet: the plan asks its head for a review (at most one a day, sim/stores), which asks for them; an ask no potter has
  // taken looks for one again each season by itself (sim/asks)
  ask: (st: State, hid: number) => {
    const f = farmOf(st, hid),
      hh = st.households[hid],
      plan = st.plans.households.get(hid);
    return (
      !!f &&
      !roofWhy(st, hh, f) &&
      Stores.heldOf(hh, TILES) < ROOF.tiles &&
      !tilesAsked(st, hh) &&
      !Facilities.standing(st, f, 'tilekiln') &&
      !!plan &&
      !plan.dirty
    );
  },
};
goals('sim/upgrade', { tileroof: [tileroof, 2135] });
// ---- the goal: stonewalls, the walls of a building laid in stone (VB-370) ----
// A building that stands at the farm (`what`, the task's: the house or one beside it, sim/stonewalls BUILDINGS) given walls of stone as a
// task of the plan, one building at a time. While the head's plan holds it the building step brings its stone home (sim/building
// buildStep), as the foundation's; the laying is posted once all of it is, outside the slack of the year. It leaves when the walls are laid
// ('laid') or the building or its household is gone ('gone').
type WallsWhere = {
  f: Farmstead;
  hh: Household;
  tile: number;
  what: string;
  step: { kind: string | null; tile: number } | null;
};
const wallsShort = (hh: Household, f: Farmstead, what: string) =>
  Math.max(0, Stonewalls.rowOf(f, what).stone - Stores.heldOf(hh, 'stone'));
const stonewalls = {
  noun: 'stone walls',
  // its act on the tile ring and in the plan (page/ui2land, page/ui2plan; sim/kinds TileAct)
  tileAct: {
    name: 'Lay stone walls',
    icon: 'good:stone',
    offer: 'Build',
    done: 'stone gathered and the building walled in it',
    recipe: { at: ['house'], needs: ['stone'], gives: ['house'] },
  },
  mark: null,
  kinds: ['pick', 'quarry', 'wallstone'],
  which: ['laid', 'gone'],
  args: (g: WhatArg, st: State, id: number) => {
    if (g.what === undefined || g.what === null) return 'name the building to wall in stone (what)';
    const f = farmOf(st, st.pawns[id].household);
    if (!f) return 'the household has no farm';
    const why = stonewallsWhy(st, id, f, g.what);
    return why === null ? { what: g.what } : why;
  },
  at: (st: State, hid: number, tile: number, task?: PawnTask): WallsWhere | null => {
    const f = farmOf(st, hid);
    if (!f || f.house !== tile || f.household !== hid) return null;
    const t = task && task.kind === 'stonewalls' ? task : taskAt(st, hid, 'stonewalls', tile),
      what = t?.what ?? 'house';
    if (t && what !== 'house' && !Facilities.standing(st, f, what)) return null; // fallen in meanwhile
    return { f, hh: st.households[hid], tile, what, step: st.plans.households.get(hid)?.build || null };
  },
  none: (tile: number) => `the household's house is not at ${tile}`,
  why: () => null,
  // the loads the heap lacks (stoneBy), then the laying
  steps: (st: State, hid: number, { f, hh, what, step }: WallsWhere): GoalStep[] => {
    if (Stonewalls.wallsWhy(st, hh, f, what) !== null) return [];
    const lack = wallsShort(hh, f, what),
      out: GoalStep[] = [];
    if (lack > 0) {
      const kind = stoneBy(st, f, step);
      out.push({
        kind,
        hours: KINDS[kind].hours,
        n: lack,
        from: -Infinity,
        keys: [`${kind}:h${hid}`, `${kind}:h${hid}b`],
      });
    }
    out.push({
      kind: 'wallstone',
      hours: Stonewalls.rowOf(f, what).hours,
      n: 1,
      from: -Infinity,
      keys: [Stonewalls.key(f, what)],
    });
    return out;
  },
  gone: (st: State, { f, what }: WallsWhere) => (Stonewalls.inStone(st, f, what) ? 'laid' : null),
  deadline: () => null,
  // the household's rule that holds the stone back: no source in reach of the house
  hold: (st: State, hid: number, { step }: WallsWhere, y: GoalStep) =>
    y.kind !== 'wallstone' && step && step.tile < 0 ? ['stone'] : null,
  // no building step open yet: the plan asks its head for a review (at most one a day, sim/stores)
  ask: (st: State, hid: number) => {
    const f = farmOf(st, hid),
      hh = st.households[hid],
      plan = st.plans.households.get(hid),
      what = f ? Stonewalls.askedOf(st, hh, f) : null;
    return !!f && !!what && !!plan && !plan.build && !plan.dirty && Stonewalls.stoneShort(st, hh, f) > 0;
  },
};
goals('sim/upgrade', { stonewalls: [stonewalls, 2137] });
// ---- the goal: outbuilding (VB-1663) ----
// Any outbuilding of sim/ladder's OUTBUILDINGS (`what`, the task's: a storehouse, a barn, a byre) built as a task of the plan: its act begins it by the
// head's verb `project` and the making of its name (sim/makings; a barn: sim/projectmenu, under barnWhy), as the head's own rule would; then its
// stages at the house, the timber trips a stage that carries timber lacks before it (their jobs at the wood, found by their keys), the
// timber held at home first (sim/building drawHome, as the cottage's walls take it, VB-1660). It leaves when the farm has it ('built'), or when the
// household or its house is gone ('gone'). One task an outbuilding, several at a house side by side (VB-1668): each read for its task.
const openMaking = (st: State, hid: number, what: string | undefined) => {
  const making = makingFor(what);
  return making ? openOut(st, hid, making) : null;
};
function openOut(st: State, hid: number, what: string) {
  for (const p of projectsOf(st, 'household', hid)) if (p.what === what) return p;
  return null;
}
// The steps a making of `what` begins at farm f (sim/makings begin); one that does not exist, or that has no steps, is a crash.
function beginSteps(st: State, hh: Household, f: Farmstead, what: string): PlanStep[] {
  const making = makingOf(what);
  if (!making) throw new Error(`sim/upgrade: there is no making ${what}`);
  const plan = making.begin(st, hh, f);
  if (!plan) throw new Error(`sim/upgrade: the making ${what} gives no steps`);
  return plan.steps;
}
// The timber at home that a building may draw on: not what a planned cutting has reserved (sim/cutting)
const timberHome = (st: State, hh: Household) => Stores.heldOf(hh, 'timber') - cutHeld(st, hh);
// The stages left of making `what`'s project p at farm f (all of them before it is begun, as its making would begin it), each that
// carries timber after the trips it lacks: before it opens, what the timber at home will not cover (an outbuilding's; the timber house's).
const makingSteps = (st: State, f: Farmstead, hh: Household, what: string, p: ProjectPlan | null): GoalStep[] =>
  withTrips(st, f, hh, p ? p.steps.slice(p.open) : beginSteps(st, hh, f, what), p);
// The steps `list` of project p at farm f (null: not begun) as a goal's, the timber trips before each that lacks its timber.
function withTrips(st: State, f: Farmstead, hh: Household, list: PlanStep[], p: ProjectPlan | null): GoalStep[] {
  const out: GoalStep[] = [];
  let home = timberHome(st, hh);
  list.forEach((s, i: number) => {
    if (s.timber) {
      const open = !!p && i === 0;
      let lack = open ? lacks(s, s.timber) : s.timber;
      if (!open) {
        const h = Math.min(home, lack);
        lack -= h;
        home -= h;
      }
      if (lack > 0)
        out.push({
          kind: 'timber',
          hours: KINDS.timber.hours,
          n: trips(lack),
          from: -Infinity,
          keys: p ? [`timber:b${f.id}.${p.id}`, `timber:b${f.id}.${p.id}b`] : [],
        });
    }
    const stone = stoneShort(s);
    if (stone > 0)
      out.push({
        kind: 'churchstone',
        hours: KINDS.churchstone.hours,
        n: stone,
        from: -Infinity,
        keys: p ? [stoneKey(f.id, p), `${stoneKey(f.id, p)}b`] : [],
      });
    out.push({ kind: s.kind, hours: s.hours, n: 1, from: -Infinity });
  });
  return out;
}
const outbuilding = {
  noun: 'outbuilding',
  // its act on the tile ring and in the plan (page/ui2land, page/ui2plan; sim/kinds TileAct)
  tileAct: {
    name: 'Build an outbuilding',
    icon: 'act:build',
    offer: 'Build',
    done: 'the storehouse, the barn or the byre built until it stands',
    recipe: { at: ['farm'], needs: ['timber'], gives: [] },
  },
  mark: null,
  kinds: ['timber', ...new Set(Object.values(OUTBUILDINGS).flatMap((o) => o.kinds))],
  which: ['built', 'gone'],
  // `what`: one of OUTBUILDINGS, none built, under way or planned, under its making's check
  args: (g: WhatArg, st: State, id: number) => {
    if (g.what === undefined || g.what === null) return 'name the outbuilding to build (what)';
    const why = outWhy(st, id, farmOf(st, st.pawns[id].household), g.what);
    return why === null ? { what: g.what } : why;
  },
  at: (st: State, hid: number, tile: number, task?: PawnTask): OutWhere | null => {
    const f = farmOf(st, hid);
    if (!f || f.house !== tile || f.household !== hid) return null;
    const t = task && task.kind === 'outbuilding' ? task : taskAt(st, hid, 'outbuilding', tile),
      what = t ? (t.what ?? null) : null;
    return { f, hh: st.households[hid], tile, what, project: what ? openOut(st, hid, what) : null };
  },
  none: (tile: number) => `the household's house is not at ${tile}`,
  why: () => null,
  // its stages left (all of them before it is begun, as its making would begin it), each that carries timber after the trips it lacks:
  // before it opens, what the timber at home will not cover
  steps: (st: State, hid: number, { f, hh, what, project: p }: OutWhere): GoalStep[] =>
    !what || Facilities.standing(st, f, what) ? [] : makingSteps(st, f, hh, what, p),
  gone: (st: State, { f, what }: OutWhere) => (what && Facilities.standing(st, f, what) ? 'built' : null),
  deadline: () => null,
  act: (st: State, id: number, where: OutWhere) =>
    where.what && !where.project && !Facilities.standing(st, where.f, where.what)
      ? headCmd(id, where.hh.id, { what: where.what })
      : null,
  // the household's rule that holds its timber back: no wood to fell it in (VB-1663)
  hold: (st: State, hid: number, where: OutWhere, y: GoalStep) =>
    y.kind === 'timber' && !st.villages[where.f.village].wood.length ? ['wood', where.what] : null,
};
goals('sim/upgrade', { outbuilding: [outbuilding, 2140] });
// The hours of one hand that building steps `list` are to pawn id, done by its household (sim/estimate stepEstimate): their work, and the
// loads they lack fetched first (withTrips), less the timber at home but for what is felled on the spot (`spot`). For what no goal of the
// plan says yet (sim/whogoes whoOffer): a building that waits for something, a new farm, a work of the village's. Reads only.
function buildWork(st: State, id: number, list: PlanStep[], spot = false) {
  const hid = st.pawns[id].household,
    hh = hid === null ? null : st.households[hid],
    f = farmOf(st, hid);
  if (!hh || !f) return list.reduce((n, s) => n + (s.hours ?? 0), 0);
  const fetched = spot
    ? list.map((s) => (s.timber ? { ...s, timber: s.timber + Math.max(0, timberHome(st, hh)) } : s))
    : list;
  return withTrips(st, f, hh, fetched, null).reduce(
    (n, x) =>
      n + stepEstimate(st, id, hid, f.house, { kind: x.kind, hours: x.hours ?? 0, n: x.n, job: null }, null, [id]).mid,
    0,
  );
}
export { ownRung, withTrips, buildWork, stoneBy };
