// @sys sim/facilityrecords [material]: the records of the built things on sites (VB-361, VB-1911): the registry FACILITY of the kinds
import { belongingOf, wearOf, lastsOf, STRUCTURE, FITTED } from './belongings.ts';
import { YEAR } from './rules.ts';
import { tileRand } from './names.ts';
import type { State, Farmstead, Facility, ProjectPlan } from '../types.ts';
import { atLoad, afterLoad, byName } from './registry.ts';
import * as Projects from './projects.ts';
import { key } from './party.ts';
import type { PartyRef } from './party.ts';
// The farmstead fields this module owns, declared beside their code (the shared record is src/types.ts's Farmstead; TypeScript merges them).
declare module '../types.ts' {
  interface Farmstead {
    barn?: any;
    byre?: any;
    storehouse?: any;
  }
}
//   (declareFacility), st.facilities and its index by tile and by owner (at, ofOwner), a new record (make) and the writes to a record's stage and
//   condition (raiseOn, mend, workedOn); a farm's outbuildings (the barn, the byre and the storehouse, kinds declared `farm`), read by
//   standing, begun as their household's making (stepsOn, foundOn), seeded (seedOn), razed at a camp's landing and read from an older
//   save (outbuildingsLoaded). Loaded early, before the modules that read a farm's outbuildings (sim/storehouse, sim/byre ...); the verbs
//   `found` and `upkeep`, the job kinds and the view are sim/facilities'.
// Cost (docs/cost.md, rule 9): facilities are few; they are read by tile and by owner through the index, never all walked but at a load.

// ---- the kinds (declared at load by each craft's module, as sim/makings and sim/commands are) ----
// A kind is {name, stages: [{hours (work hours), loads ({[good]: n}, taken from the owner's stores with the reason `build` as the stage
// is done, reserved from its founding), name (what the stage is called, optional)}], may(st, tile, owner): why the kind may not stand on
// the tile for the owner, or null; can: its capabilities (['grind'], ['smelt'] ...), capacity (what it does at once, in its own unit),
// wear (condition lost a year once built), upkeep (hours to mend it from nothing), small (a small construction, VB-1414: built beside any
// other project), farm (VB-1911: it stands at a farm's house and goes with the farm, its `farm` that farm and owner null, one of the kind a
// farm; founded by foundOn as its household's making, not by the verb `found`, and kept out of the index by tile, as several stand on
// the house tile), laid (VB-2415: its loads are laid at its site as it is begun, sim/projectplans: a workshop's)}. A stage may name its
// job kind (`job`, its module's; raisestage by default) and the timber it waits for at its site
// (`timber`, felled in the village's wood, as a building step's). No kind is declared here: each craft's task declares its own, and
// sim/ladder the farm's outbuildings (OUTBUILDINGS).
export type FacilityStage = {
  hours: number;
  loads?: Record<string, number>;
  name?: string;
  job?: string;
  timber?: number;
};
export type FacilityKind = {
  name: string;
  stages: FacilityStage[];
  may?: (st: State, tile: number, owner: any) => string | null;
  can?: string[];
  capacity?: number;
  wear?: number;
  upkeep?: number;
  small?: boolean;
  farm?: boolean;
  laid?: boolean;
  unseen?: boolean;
  fallsAs?: string;
  fell?: (st: State, fac: Facility) => void;
  stood?: (st: State, fac: Facility) => void;
  worked?: (fac: Facility, dt: number, pawn: number) => void; // each step a pawn works on a stage of it
};
const FACILITY: Record<string, FacilityKind> = {};
afterLoad('sim/facilityrecords', 0, () => byName(FACILITY)); // in the order of the names, never the load order (VB-2123)
function declareFacility(kind: string, F: FacilityKind) {
  atLoad();
  if (FACILITY[kind]) throw new Error('Duplicate facility: ' + kind);
  if (!F || typeof F.name !== 'string' || !Array.isArray(F.stages) || !F.stages.length)
    throw new Error(`Facility ${kind} needs a name and stages`);
  for (const s of F.stages)
    if (
      !(s.hours > 0) ||
      (s.loads && Object.values(s.loads).some((n) => !(n > 0))) ||
      (s.timber !== undefined && !(s.timber > 0))
    )
      throw new Error(`Facility ${kind}: a stage has hours, loads and timber above zero`);
  if (typeof F.may !== 'function') throw new Error(`Facility ${kind} needs may (where it may stand)`);
  // a kind with no wear or upkeep of its own wears and is mended as its belongings row says (sim/belongings, VB-2137: everything wears)
  const upkeep = belongingOf(kind)?.hours ?? 0;
  FACILITY[kind] = Object.freeze({
    can: [],
    capacity: 0,
    wear: wearOf(kind),
    upkeep,
    small: false,
    farm: false,
    ...F,
    kind,
  });
}
// @state st.facilities[]: the built things on sites (VB-361), ids their indexes, never reused: {id, kind (of FACILITY), tile, owner
//   (a party ref, household or village; null for a farm's outbuilding, whose `farm` is the farm it goes with, VB-1911: buildings own
//   nothing, Kim 13 Dec 2026), stage (the index of the stage being
//   raised; its kind's stages.length once built), done (hours worked on that stage, kept while its plan is dropped), condition (0..1
//   at condAt, worn in closed form by its kind's wear; 1 while
//   it is being built), condAt, built (the game hour it was finished, null while it is being built)}. Absent in a save from before it
//   (read as none). Written only here.
const NONE: never[] = [];
const all = (st: State) => st.facilities || NONE;
// @state st.facilityIdx @cache: the cache of st.facilities by tile, by owner and by kind, {tile: Map of a tile to its facility's id (but a
//   farm's outbuildings'), owner: Map of 'type:id' (a farm's: 'farm:id') to its facilities' ids in the order founded, kind: Map of a kind to
//   its facilities, standing or not, in that order}; left out of a save and built again at its
//   first read. Written only here.
const keyOf = (fac: Facility) => (fac.farm !== undefined ? `farm:${fac.farm}` : key(fac.owner as PartyRef));
type FacilityIndex = { tile: Map<number, number>; owner: Map<string, number[]>; kind: Map<string, Facility[]> };
function idx(st: State): FacilityIndex {
  if (st.facilityIdx) return st.facilityIdx;
  const I: FacilityIndex = { tile: new Map(), owner: new Map(), kind: new Map() };
  for (const fac of all(st)) index(I, fac);
  return (st.facilityIdx = I);
}
function index(I: FacilityIndex, fac: Facility) {
  if (fac.farm === undefined) I.tile.set(fac.tile, fac.id);
  const k = keyOf(fac);
  if (!I.owner.has(k)) I.owner.set(k, []);
  const ids = I.owner.get(k);
  if (!ids) throw new Error('Facility index has no owner list for ' + k);
  ids.push(fac.id);
  const same = I.kind.get(fac.kind);
  if (same) same.push(fac);
  else I.kind.set(fac.kind, [fac]);
}
// The facility on tile t, or null; the ids of the owner's facilities (an empty list, never written to, for none). Allocate nothing
// once the index is built.
const at = (st: State, t: number) => {
  const id = idx(st).tile.get(t);
  return id === undefined ? null : st.facilities[id];
};
const ofOwner = (st: State, ref: PartyRef) => idx(st).owner.get(key(ref)) || NONE;
// The island's facilities of a kind, standing or not, in the order founded (never written to): a walk of the few smithies, not of all.
const ofKind = (st: State, kind: string): Facility[] => idx(st).kind.get(kind) || NONE;
// The village that owns facility fac (a mill, a village well), or an error: a farm's or a household's is no village's.
function villageOf(st: State, fac: Facility) {
  if (!fac.owner || fac.owner.type !== 'village') throw new Error(`facility ${fac.id} (${fac.kind}) is no village's`);
  return st.villages[fac.owner.id];
}
// The owner's first facility of one of `kinds` with walls of stone, or null
function stoneOf(st: State, ref: PartyRef, kinds: readonly string[]): Facility | null {
  for (const id of ofOwner(st, ref)) {
    const fac = st.facilities[id];
    if (fac.walls === 'stone' && kinds.includes(fac.kind)) return fac;
  }
  return null;
}
// The ids of farm f's outbuildings, as ofOwner.
const onFarm = (st: State, f: Farmstead) => idx(st).owner.get(`farm:${f.id}`) || NONE;
// A new facility of `kind` on `tile` for owner ref, or farm f's outbuilding, at its first stage (`built`: standing since that hour,
// whole; its structure of an age of its own, between STRUCTURE.seed's bounds by its tile and id, no draw: VB-2137 part 2).
function make(st: State, kind: string, tile: number, of: PartyRef | Farmstead, built: number | null = null) {
  st.facilities ||= [];
  const id = st.facilities.length,
    [s0, s1] = STRUCTURE.seed;
  const fac: Facility =
    'house' in of
      ? { id, kind, tile, owner: null, farm: of.id, stage: 0, done: 0 }
      : { id, kind, tile, owner: { type: of.type, id: of.id }, stage: 0, done: 0 };
  const structure = built === null ? 1 : s0 + (s1 - s0) * tileRand(tile, 0x2137 + id)();
  Object.assign(fac, { condition: 1, condAt: st.t, structure, built: null });
  if (built !== null) Object.assign(fac, { stage: FACILITY[kind].stages.length, built });
  st.facilities.push(fac);
  index(idx(st), fac);
  return fac;
}
// fac passes to another owner (a work whose household is gone, sim/works): the index is made again at its next read.
function handOver(st: State, fac: Facility, to: PartyRef) {
  fac.owner = { type: to.type, id: to.id };
  st.facilityIdx = null;
}
// fac, raised as a gift, stands as `kind` in the hands of `to` (a mill given to its village, sim/millgift).
function become(st: State, fac: Facility, kind: string, to: PartyRef) {
  fac.kind = kind;
  fac.stage = FACILITY[kind].stages.length;
  handOver(st, fac, to);
}
// @state facility.fell: the game hour it fell in at the end of its structure; absent until then, and gone once work on it begins again
//   or it stands. It tells a building fallen in from one given up half built (sim/facilities stateOf). Written only here.
// ---- walls of stone (VB-370): a farm's outbuilding whose timber walls were taken down and laid in stone (sim/stonewalls) ----
// @state facility.walls: 'stone' once they are laid, absent for timber; gone when it falls in. Written only here.
// @tunable WALLED: what stone walls leave of a building's loss of condition a year (`wear`: its roof and doors wear on) and of its
//   structure's (`lasts`: three times the life). Proposed.
const WALLED = Object.freeze({ wear: 0.5, lasts: 1 / 3 });
// ---- ironware (VB-2416): nails, hinges and bands built into it as it was raised (sim/ironware) ----
// @state facility.ironware: true once it stands with them, absent without; gone when it falls in. Written only here.
// The condition fac loses a year, and the structure it loses a year while kept whole
const wearing = (fac: Facility) =>
  (FACILITY[fac.kind]?.wear ?? 0) * (fac.walls === 'stone' ? WALLED.wear : 1) * (fac.ironware ? FITTED : 1);
const ageing = (fac: Facility) => lastsOf(fac.kind) * (fac.walls === 'stone' ? WALLED.lasts : 1);
// The years a building of `kind` stands in timber, kept whole
const livesOf = (kind: string) => 1 / lastsOf(kind);
// A facility's condition now: as it was at condAt, less its wear for the years since once it stands. Allocates nothing.
const soundness = (st: State, fac: Facility) =>
  fac.built === null
    ? (fac.condition ?? 1)
    : Math.max(0, (fac.condition ?? 1) - (wearing(fac) * (st.t - (fac.condAt ?? 0))) / YEAR);
// The facility that plan has raised has ironware in it; false where the plan is of none (a house's)
// @reads plan.facility, st.facilities: the record its own plan names
function fit(st: State, plan: ProjectPlan) {
  if (plan.facility === undefined) return false;
  st.facilities[plan.facility].ironware = true;
  return true;
}
// fac's walls laid anew in stone: whole from now
function wallIn(st: State, fac: Facility) {
  Object.assign(fac, { walls: 'stone', condition: 1, condAt: st.t, structure: 1 });
}
// ---- a record's work: a stage raised, the hours worked on it, a facility mended ----
// A stage of the facility that plan builds is done (sim/facilities' job kind raisestage; a farm's outbuilding's stage job, through
// sim/projects stepEnds' effect): the next opens; after the last it stands, whole, and a farm's is drawn anew. Whether it stands now.
function raiseOn(st: State, plan: ProjectPlan) {
  const fac = plan.facility === undefined ? null : st.facilities[plan.facility];
  if (!fac || fac.built !== null) return false;
  delete fac.fell;
  fac.stage++;
  fac.done = 0;
  const farm = fac.farm !== undefined;
  if (!farm) st.visualDirty = true;
  if (fac.stage < FACILITY[fac.kind].stages.length) return false;
  Object.assign(fac, { built: st.t, condition: 1, condAt: st.t, structure: 1 });
  FACILITY[fac.kind].stood?.(st, fac); // a kind with something to do as it stands (a bridge opened, sim/works)
  if (fac.farm !== undefined) {
    const f = st.farmsteads[fac.farm];
    st.biomeDirty.add(f.house);
    st.farmDirty.add(f.id);
  }
  return true;
}
// The hours done on fac's open stage (sim/facilities worked).
function workedOn(fac: Facility, done: number) {
  fac.done = done;
  if (done > 0) delete fac.fell; // being built anew
}
// fac mended whole (sim/facilities' job kind mendfacility), its structure as it stands now.
function mend(st: State, fac: Facility, structure: number) {
  fac.structure = structure; // its long life carried to the mending's hour (sim/facilities structureOf)
  fac.condition = 1;
  fac.condAt = st.t;
  st.visualDirty = true;
}
// The project plan's steps for fac from its open stage: each stage a step of the job kind raisestage, the open one less the hours done.
// A stage that waits for its timber (a farm's outbuilding's walls) has it brought to the step (`wood`, sim/plans).
const stepsFor = (F: FacilityKind, fac: Pick<Facility, 'tile' | 'stage' | 'done'>) =>
  F.stages.slice(fac.stage).map((s, i: number) => ({
    kind: s.job || 'raisestage',
    place: fac.tile,
    hours: s.hours - (i === 0 ? fac.done : 0),
    ...(s.timber ? { wood: 0, timber: s.timber } : {}),
    ...(s.loads ? { spends: { ...s.loads } } : {}),
  }));
// ---- a farm's outbuildings (VB-1911): kinds declared `farm`, at its house, begun as its household's making ----
// Farm f's facility of `kind`, standing or half-built, or null; `standing`: the one that stands (how sim/byre, sim/storehouse, sim/projectmenu,
// sim/ladder and the page read a farm's barn, byre and storehouse). A farm's few facilities, by the index.
function ofFarm(st: State, f: Farmstead, kind: string) {
  for (const id of onFarm(st, f)) if (st.facilities[id].kind === kind) return st.facilities[id];
  return null;
}
const standing = (st: State, f: Farmstead, kind: string) => {
  const fac = ofFarm(st, f, kind);
  return fac && fac.built !== null ? fac : null;
};
// fac fallen in at the end of its structure (VB-2137 part 2c; Kim, 1 Dec: rebuilt in place): it stands no more and is built again from
// its first stage where it stood, the same record (its id kept, so nothing that names it is moved); its holder takes it up as it would
// a half-built one (stepsOn, foundOn). A kind with its own end (`fell`: a well silts up, sim/wells) is told.
function fallIn(st: State, fac: Facility) {
  delete fac.walls;
  delete fac.ironware;
  Object.assign(fac, { built: null, stage: 0, done: 0, condition: 1, condAt: st.t, structure: 1, fell: st.t });
  FACILITY[fac.kind].fell?.(st, fac);
  if (fac.farm !== undefined) {
    st.biomeDirty.add(fac.tile);
    st.farmDirty.add(fac.farm);
  } else st.visualDirty = true;
}
// The steps of a plan building `kind` from the open stage of fac: by default farm f's (sim/makings begin, also asked for what is left to
// build, sim/upgrade), the half-built one there or a new one at its house; sim/facilities found's own. Writes nothing.
// The stage a plan of `kind` starts from when no facility is given: farm f's half-built one or a new one at its house. A plan with neither
// has nothing to start from.
function stageFrom(st: State, kind: string, f: Farmstead | null) {
  if (!f) throw new Error(`Facility ${kind} has no farm to start from and no facility is given`);
  return ofFarm(st, f, kind) || { tile: f.house, stage: 0, done: 0 };
}
function stepsOn(st: State, kind: string, f: Farmstead | null, fac = stageFrom(st, kind, f)) {
  return { steps: stepsFor(FACILITY[kind], fac) };
}
// The making's plan made (sim/makings made): farm f's `kind` founded at its house, or the half-built one taken up again, and the plan
// names it.
function foundOn(st: State, kind: string, f: Farmstead, plan: ProjectPlan) {
  plan.facility = (ofFarm(st, f, kind) || make(st, kind, f.house, f)).id;
}
// The name of the kind of facility `plan` builds or mends, by the facility it names, else by what it makes; null for no facility.
const facilityName = (st: State, plan: ProjectPlan): string | null =>
  FACILITY[plan.facility === undefined ? plan.what : st.facilities[plan.facility].kind]?.name ?? null;
// The owner's `kind` on `tile` made by its own work, not by stages (a well dug or rebuilt, sim/wells, sim/green): it stands from now,
// whole, the record it had (fallen in) or a new one. A farm's (of: the farm) stands at its house.
function standsWhole(st: State, kind: string, tile: number, of: PartyRef | Farmstead) {
  const had = 'house' in of ? ofFarm(st, of, kind) : at(st, tile),
    fac = had && had.kind === kind ? had : make(st, kind, tile, of);
  delete fac.fell;
  Object.assign(fac, {
    stage: FACILITY[kind].stages.length,
    done: 0,
    built: st.t,
    condition: 1,
    condAt: st.t,
    structure: 1,
  });
  return fac;
}
// Farm f's `kind` standing since hour `built` (the farms at seeding, sim/scenarios; an older save's, outbuildingsLoaded).
const seedOn = (st: State, f: Farmstead, kind: string, built = st.t) =>
  ofFarm(st, f, kind) || make(st, kind, f.house, f, built);
// Farm f's `kind` gone (a camp landed by hand, sim/scenarios landAlone: nothing stands on it): the record taken out, the ids after it
// moved down, the index built again. Rare: at the landing, before any plan names a facility.
function raze(st: State, f: Farmstead, kind: string) {
  const fac = ofFarm(st, f, kind);
  if (!fac) return;
  st.facilities.splice(fac.id, 1);
  st.facilities.forEach((x, i) => (x.id = i));
  st.facilityIdx = null;
}
// A save from before VB-1911: each farm's farmstead.barn, .byre and .storehouse ({built}, or `true` in a save older than that record)
// as a standing facility, whole; a plan of one under way (its steps all its kind's stages) as a half-built one at its open stage; the
// fields taken out. A farm of such a save has the field `byre` (every save this build reads: VB-1665 came before its format) and a
// farm of a later one none of them. `had(f, kind)`: whether the older save's farm with no field of the kind had it standing.
const OLD = ['barn', 'byre', 'storehouse']; // the outbuildings such a save had
function outbuildingsLoaded(st: State, had: (f: Farmstead, kind: string) => boolean = () => false) {
  st.facilities ||= [];
  for (const f of st.farmsteads)
    for (const kind in FACILITY) {
      if (!('byre' in f || 'barn' in f || 'storehouse' in f)) break;
      if (!OLD.includes(kind)) continue;
      const x = kind === 'barn' ? f.barn : kind === 'byre' ? f.byre : f.storehouse;
      if (x === undefined ? had(f, kind) : x) seedOn(st, f, kind, x && typeof x === 'object' ? x.built : st.t);
    }
  for (const f of st.farmsteads) {
    delete f.barn;
    delete f.byre;
    delete f.storehouse;
  }
  for (const hh of st.households) {
    const f = hh.farmstead === null || hh.dissolved ? null : st.farmsteads[hh.farmstead];
    for (const p of f ? Projects.projectsOf(st, 'household', hh.id) : NONE) {
      const F = OLD.includes(p.what) ? FACILITY[p.what] : null;
      if (!f || !F || p.facility !== undefined || ofFarm(st, f, p.what)) continue;
      const fac = make(st, p.what, f.house, f);
      fac.stage = Math.min(p.open, F.stages.length - 1);
      p.facility = fac.id;
    }
  }
}
const X_PAGE = ['standing'] as const;
export {
  fit,
  FACILITY,
  fallIn,
  WALLED,
  wearing,
  ageing,
  livesOf,
  soundness,
  stoneOf,
  become,
  wallIn,
  declareFacility,
  facilityName,
  at,
  ofOwner,
  ofKind,
  onFarm,
  villageOf,
  make,
  handOver,
  raiseOn,
  workedOn,
  mend,
  standing,
  stepsOn,
  foundOn,
  seedOn,
  standsWhole,
  ofFarm,
  raze,
  outbuildingsLoaded,
  X_PAGE as PAGE,
};
