// @sys sim/works [material]: the great gifts of a rich farm (Kim, 26 Dec 2026, "try out"): a bridge over a river, and a wooden church of three sizes, given
import type { Job, Household, Pawn, State, Village, Farmstead, Facility, PlanStep, ProjectPlan } from '../types.ts';
import * as VB from '../vb.ts';
import { YEAR } from './rules.ts';
import { SOIL } from '../world/terrain.ts';
import { KIND } from '../world/rivers.ts';
import * as Records from './facilityrecords.ts';
import { atLoad, afterLoad, byName } from './registry.ts';
import { upkeepArea, structureWorn } from './belongings.ts';
import { costChanged, reachCosts } from './routes.ts';
import { SPEED, SEASON_DAYS } from './rules.ts';
import { hexSteps, cutsOff, rimFull } from './hex.ts';
import { hoursBetween } from './villagehours.ts';
import { freeFor } from './territory.ts';
import { declareMaking } from './makings.ts';
import { onTile } from '../world/grid.ts';
import * as Land from './land.ts';
import { turnGate, noYard } from './entrances.ts';
import { opens, cutTests } from './walking.ts';
import { jobs } from './tasks.ts';
import { log, fullName, atHousehold, ancestorsOf, personEvent } from './records.ts';
import * as Projects from './projects.ts';
import * as Stone from './churchstone.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
// to its village by one household and kept up by it. Such a work gives its giver standing while it stands, by how well it is kept, and after
// the giver's death the head of the giver's house who descends from it (as a memorial stone, sim/memorial): sim/society reads nameTerm. Left
// to rot, it closes and then falls in, and the name goes with it.
// The work is a facility (sim/facilities: its stages, its hired hands, its upkeep); this module holds where one may stand, what a head
// reckons it is worth, and what it does while it stands. Design: docs/design 02 (Built ways: the bridge's cost and wear, Kim 12 Nov) and 11
// (Large works: a rich farmer's wooden church, Kim 27 Nov). A trial: nothing here is Decided but those two rows.
declare module '../types.ts' {
  interface Facility {
    giver?: number;
    from?: number;
    ford?: number;
    enlarged?: { by: number; at: number };
    replaced?: number;
    hands?: Record<number, number>;
    walledBy?: { by: number; from: number };
  }
}
M_sim_eventkinds.eventKinds('sim/works', {
  workGiven: { group: 'land', keep: 'generation' }, // a bridge or a church given stands
  workEnlarged: { group: 'land', keep: 'generation' }, // a church enlarged by an heir of its giver
  workLost: { group: 'land' }, // a bridge closed or fallen, a church fallen in
});
// @tunable WORKS: `on`, the works that may be given; `term`, the standing a whole one gives (Proposed: a bridge as a sound limestone, a wide one as a
// marble, a church more than an office); `stone`, the share of its term that a church's walls of stone give beside it, to whoever gave
// or laid them (15, 30 and 60 for the three sizes in stone, 10, 20 and 40 in timber: Proposed); `line`, the generations of descent it is
// remembered in (as MEMORIAL); `closed`, the condition
// under which nobody crosses a bridge (Kim, 12 Nov); `near`, the steps from the green a bridge is sought in; `least`, the hours a year it
// must save the village to be thought of; `payback`, the years over which its saving is set against its hours; `trips`, the walks a year a
// head reckons with (to a field or meadow of the village, for each of its farms to its wood and to a neighbouring green); `day`, how far a
// neighbouring green may lie, in hours; `parish`, the hours within which a church of each size serves (Kim, 7 Dec: 2; a chapel its own village and one
// close by); `flock`, the people within that reach that make one of each size worth raising (a parish of the time held some 300; a village
// here is a fifth of one); `grain`, the rations to spare a head wants before it gives each size (Proposed: the customary pay, 0.375 an hour,
// of a fifth of its hours, about the share neighbours were hired for); `beside`, the steps from the
// giver's house it stands within (Kim, 27 Dec: up to 8, for higher ground and off the roads); `site`, how its places are weighed: `metre`,
// the hours of its people's walk that a metre above the land within `round` steps is worth, at most `most` metres counted, and `way`, the
// stage of wear (w.worn) it is not raised on (Proposed); `enlarge`, a church enlarged by an heir (Kim, 27 Dec: a porch, shingled walls and a
// bell frame): its hours and loads of timber, the standing it gives, and the condition the church must be in (Proposed: a quarter of the
// church's work and a third of its standing).
const WORKS = {
  on: { bridge: true, church: true } as Record<'bridge' | 'church', boolean>,
  term: {
    bridge: 0.04,
    'bridge/wide': 0.08,
    chapel: 0.1,
    'church/small': 0.2,
    church: 0.4,
    mill: 0.08,
    windmill: 0.16,
    millwalls: 0.05,
  } as Record<string, number>,
  stone: 0.5,
  line: 4,
  closed: 0.2,
  near: 14,
  least: 4,
  payback: 5,
  trips: { field: 24, wood: 40, green: 6 },
  day: 4,
  parish: { chapel: 0.5, 'church/small': 2, church: 2 } as Record<string, number>,
  flock: { chapel: 15, 'church/small': 30, church: 60 } as Record<string, number>,
  grain: { chapel: 37, 'church/small': 75, church: 150, mill: 25, windmill: 60, millwalls: 10 } as Record<
    string,
    number
  >,
  beside: 8,
  site: { metre: 0.03, most: 10, round: 3, way: 2 },
  enlarge: { hours: 500, timber: 12, term: 0.13, sound: 0.5 },
};
const BRIDGES = ['bridge', 'bridge/wide'],
  CHURCHES = ['chapel', 'church/small', 'church'], // the smallest first: a larger one may be raised in a smaller one's yard
  KINDS = [...BRIDGES, ...CHURCHES],
  MILLS = ['mill', 'windmill'];
// The kind a gift stands as: a mill is raised as another than the village's own, 'mill/given' (sim/millgift)
const standsAs = (kind: string) => kind.replace('/given', '');
// ---- the gifts another module declares (sim/millgift: the mills), beside the bridges and churches here ----
// `why`: why household hh's farm f may not give one (at tile t), or null; `offer`: what a rich head's menu has of it, or null; `raise`: the kind of
// facility it is while it is raised by the giver, absent for one with a making of its own; `steps`: that making's; `late`: why one left
// half built is not gone on with, or null; `done`: whether it stands at t.
type GiftKind = {
  why: (st: State, hh: Household, f: Farmstead, t?: number) => string | null;
  offer: (st: State, hh: Household, f: Farmstead, grain: number) => Gift | null;
  done: (fac: Facility) => boolean;
  late?: (st: State, f: Farmstead) => string | null;
  steps?: (st: State, t: number) => PlanStep[];
};
const GIVEN: Record<string, GiftKind> = {};
function declareGift(kind: string, G: GiftKind) {
  atLoad();
  GIVEN[kind] = G;
}
afterLoad('sim/works', 0, () => byName(GIVEN));
// Whether a gift `what` is a making of its own, on a building that stands (a church enlarged, a mill walled in stone)
const onStanding = (what: string) => what === 'enlarge' || what === Stone.WHAT || !!GIVEN[what]?.steps;
const isMillGift = (what: string) => Object.hasOwn(GIVEN, what);
const isWork = (kind: string) => KINDS.includes(kind) || (Object.hasOwn(GIVEN, kind) && !onStanding(kind));
const isChurch = (kind: string) => CHURCHES.includes(kind);
const rank = (kind: string) => CHURCHES.indexOf(kind);
const isBridge = (kind: string) => BRIDGES.includes(kind);
// The kind of bridge river tile t takes: the wide over the widest kind of river
const bridgeKind = (st: State, t: number) => (st.w.river[t] >= KIND.stream ? 'bridge/wide' : 'bridge');
// Whether a bridge at t would join two banks: dry land on two sides of it or more, apart
function joins(st: State, t: number) {
  const { nb, water, river } = st.w,
    dry = (k: number) => {
      const j = nb[t * 6 + (k % 6)];
      return j >= 0 && !water[j] && !river[j];
    };
  let arcs = 0;
  for (let k = 0; k < 6; k++) if (dry(k) && !dry(k + 5)) arcs++;
  return arcs >= 2;
}
const mayBridge = (st: State, t: number) =>
  st.w.water[t] || st.w.river[t] < KIND.brook || st.w.crossing[t] === 2 || !joins(st, t)
    ? 'a bridge joins the two banks of a river too deep to wade'
    : Records.at(st, t)
      ? 'something stands there'
      : null;
// @state st.facilities[].giver, from, ford: of a given work alone: the pawn who gave it, the farm it was given from, and how its tile was
//   crossed before a bridge (0 not at all, 1 a ford), given back as it closes. Written only here.
// @state st.facilities[].walledBy: of a village's mill whose walls of stone a farm gave alone: {by: the pawn who gave them, from: its farm};
//   gone as the mill falls in. Written only here.
// @state st.facilities[].enlarged: of a church an heir has enlarged alone: {by: the pawn who gave it, at: the game hour}; gone as the
//   church falls in. Written only here.
// @state st.facilities[].replaced: of a church a larger one stands in the place of alone: the larger one's id. It is kept as the record of a
//   gift, stands no more, and is never raised again. Written only here.
// @state st.facilities[].hands: of a church a village raises together alone (sim/parish): {pawn id: hours it worked on its stages}, who share
//   the standing it gives. Written only here.
// A given bridge opened or closed to walkers: the river's crossing and what it costs.
// @of-owner w.crossing: a bridge built in play
function open(st: State, fac: Facility, on: boolean) {
  const to = on ? 2 : (fac.ford ?? 0);
  if (st.w.crossing[fac.tile] === to) return;
  if (on) fac.ford = st.w.crossing[fac.tile];
  st.w.crossing[fac.tile] = to; // lint-allow: owner a bridge built or fallen
  costChanged(st, fac.tile);
  st.visualDirty = true;
}
const NAMES: Record<string, string> = {
  bridge: 'a bridge',
  'bridge/wide': 'a long bridge',
  chapel: 'a chapel',
  'church/small': 'a small church',
  church: 'a big church',
  mill: 'a water mill',
  windmill: 'a windmill',
};
// The churches standing or being raised, but those a larger one has replaced.
const churches = (st: State) =>
  CHURCHES.flatMap((k) => Records.ofKind(st, k)).filter((fac) => fac.replaced === undefined);
// The village a church was given to
const parishOf = (st: State, fac: Facility) =>
  fac.from === undefined ? (fac.owner as { id: number }).id : st.farmsteads[fac.from].village;
// Pawn id worked dt hours on a stage of fac: kept of a village's own church alone, whose name is all of theirs
function lentHand(fac: Facility, dt: number, id: number) {
  if (fac.owner?.type === 'village') Object.assign(fac, { hands: { ...fac.hands, [id]: (fac.hands?.[id] ?? 0) + dt } });
}
// A smaller church taken down as the larger one round it stands: its record stays, for the name of its giver.
function replace(st: State, old: Facility, by: Facility) {
  Object.assign(old, { replaced: by.id, built: null });
  Stone.leave(st, old, by);
}
// A given work's last stage raised (sim/facilityrecords raiseOn)
function stands(st: State, fac: Facility) {
  if (isBridge(fac.kind)) open(st, fac, true);
  else for (const old of churches(st)) if (old !== fac && old.tile === fac.tile) replace(st, old, fac);
  if (fac.giver === undefined || fac.from === undefined) return;
  const p = st.pawns[fac.giver],
    f = st.farmsteads[fac.from],
    text = `${fullName(p)} of ${f.name} has given ${NAMES[standsAs(fac.kind)]} to ${st.villages[f.village].name}.`;
  log(st, text, { kind: 'workGiven', pawn: p.id, farm: f.id, village: f.village });
  personEvent(st, p.id, 'workGiven', text, false);
}
// The village's mill walled in stone by household hh, as its head's gift (sim/millgift)
function wallsGiven(st: State, hh: Household, id: number) {
  if (hh.holder === null || hh.farmstead === null) return;
  const fac = st.facilities[id],
    p = st.pawns[hh.holder],
    f = st.farmsteads[hh.farmstead],
    text = `${fullName(p)} of ${f.name} has given the mill of ${st.villages[f.village].name} walls of stone.`;
  fac.walledBy = { by: p.id, from: f.id };
  log(st, text, { kind: 'workGiven', pawn: p.id, farm: f.id, village: f.village });
  personEvent(st, p.id, 'workGiven', text, false);
}
// A mill fallen in: the names of those who gave it and its walls go with it.
function forget(st: State, id: number) {
  const fac = st.facilities[id];
  delete fac.giver;
  delete fac.from;
  delete fac.walledBy;
}
Records.declareFacility('bridge', {
  name: 'bridge',
  stages: [{ hours: 40, timber: 6, name: 'raising the bridge' }],
  may: mayBridge,
  stood: stands,
});
Records.declareFacility('bridge/wide', {
  name: 'long bridge',
  stages: [{ hours: 80, timber: 12, name: 'raising the bridge' }],
  may: mayBridge,
  stood: stands,
});
// The big church is 3.5 man-years (Stige's estimate for Rødven, felling to tarring), and a man's year in the game is 48 days of 12
// hours: about 2,000 hours, of which its 48 loads of timber take some 400. The two smaller by their walls and roof against its (Kim, 27 Dec
// 2026; Proposed): a small stave church of 9.5 m half of it, a chapel of one room, 5 by 4 m, a quarter.
const mayChurch = (st: State, t: number) => {
  const there = Records.at(st, t);
  return st.w.water[t] || st.w.river[t] || (there && !isChurch(there.kind)) ? 'the tile is taken' : null;
};
const churchKind = (kind: string, name: string, hours: number[], timber: number) =>
  Records.declareFacility(kind, {
    name,
    stages: [
      { hours: hours[0], name: 'laying the sills' },
      { hours: hours[1], timber, name: 'raising the frame' },
      { hours: hours[1], timber, name: 'raising the walls' },
      { hours: hours[1], timber, name: 'raising the roof' },
      { hours: hours[2], name: 'laying the floor and tarring' },
    ],
    may: mayChurch,
    stood: stands,
    worked: lentHand,
  });
churchKind('chapel', 'chapel', [60, 90, 70], 4);
churchKind('church/small', 'small church', [125, 175, 150], 8);
churchKind('church', 'big church', [250, 350, 300], 16);
// The churchyard: the church's tile is taken as a house's is (sim/land), closed to other uses and to passers-by, and entered by one gate.
// The church stands across the north half with its door to the south, so the gate is never on a northern side while another opens.
const NORTH = [1, 2], // the sides of a hex over its upper edges, as w.nb numbers them
  SOUTHERLY: Record<number, number[]> = { 1: [0, 5, 4, 3], 2: [3, 4, 5, 0] }; // instead of each, the nearest first
function hallow(st: State, t: number, green: number) {
  Land.take(st, t);
  Land.raise(st, t, green);
  noYard(st.w, t);
  // @reads w.gate: the gate just made, turned or not
  const side = st.w.gate[t],
    to = NORTH.includes(side) ? SOUTHERLY[side].find((d) => opens(st.w, t, d)) : undefined;
  if (to === undefined) return;
  turnGate(st.w, t, to);
  costChanged(st, t);
}
// ---- its condition ----
const conditionOf = (st: State, fac: Facility) => (fac.built === null ? 0 : Records.soundness(st, fac));
function structureOf(st: State, fac: Facility) {
  const hours = Math.max(0, st.t - (fac.condAt ?? 0)),
    area = upkeepArea(fac.condition ?? 1, Records.wearing(fac) / YEAR, hours);
  return structureWorn(fac.structure ?? 1, hours, area, Records.ageing(fac));
}
const all = (st: State) => [...KINDS, ...Object.keys(GIVEN)].flatMap((k) => Records.ofKind(st, k));
// Once a season (sim/clock): a bridge too far gone is closed, one mended is open again, a work at the end of its structure falls in, and
// one whose household is gone passes to whoever holds the farm it was given from, who may keep it up.
VB.counter('worksRead', 'Given works read for their condition, once a season each (sim/works season)');
function season(st: State) {
  for (const fac of all(st)) {
    if (fac.replaced !== undefined) continue;
    VB.count.worksRead++;
    const o = fac.owner?.type === 'household' ? st.households[fac.owner.id] : null,
      heir = fac.from === undefined ? null : st.farmsteads[fac.from].household;
    if (o && o.dissolved && heir !== null && heir !== o.id) Records.handOver(st, fac, { type: 'household', id: heir });
    if (fac.built === null) continue;
    const fell = structureOf(st, fac) <= 0;
    if (isBridge(fac.kind)) {
      const was = st.w.crossing[fac.tile] === 2,
        now = !fell && conditionOf(st, fac) >= WORKS.closed;
      open(st, fac, now);
      if (was && !now) lost(st, fac, fell ? 'has fallen in' : 'is rotten, and nobody crosses it');
    } else if (fell) lost(st, fac, 'has fallen in');
    if (!fell) continue;
    if (isChurch(fac.kind)) Stone.fallen(st, fac.id);
    Records.fallIn(st, fac);
    delete fac.enlarged;
  }
}
function lost(st: State, fac: Facility, how: string) {
  if (fac.from === undefined) {
    const v = st.villages[parishOf(st, fac)];
    log(st, `The ${Records.FACILITY[fac.kind].name} of ${v.name} ${how}.`, { kind: 'workLost', village: v.id });
    return;
  }
  const f = st.farmsteads[fac.from];
  log(st, `The ${Records.FACILITY[fac.kind].name} given by ${fullName(st.pawns[fac.giver as number])} ${how}.`, {
    kind: 'workLost',
    farm: f.id,
    village: f.village,
  });
}
// ---- the name ----
// What the works given give pawn p's standing now: its own, and as the head of the house that keeps one, a forebear's; each by how it is kept.
// Of a church its village raised together, its share by the hours it worked on it.
// A church's enlargement is a gift of its own, by its own giver, and so are its walls of stone, or the work of the village that laid them.
const sumOf = (by: Record<number, number>) => {
  let n = 0;
  for (const id in by) n += by[id];
  return n;
};
function nameTerm(st: State, p: Pawn) {
  // @reads st.facilities: none yet, asked for every standing reckoned
  if (!st.facilities) return 0;
  let sum = 0,
    line: Set<number> | null = null;
  // whether p has the name of what `giver` gave: himself, or as the head of household `id`, who keeps it
  const names = (giver: number, id: number | null) => {
    if (giver === p.id) return true;
    const hh = id === null ? null : st.households[id];
    if (!hh || hh.dissolved || hh.holder !== p.id) return false;
    line ??= ancestorsOf(st, [p.id], WORKS.line);
    return line.has(giver);
  };
  // p's part in the walls of stone of fac: all of a gift, or its share of the hours its village laid them in
  const wallShare = (fac: Facility) =>
    fac.walled
      ? +names(fac.walled.by, st.farmsteads[fac.walled.from].household)
      : (fac.masons?.[p.id] ?? 0) / (sumOf(fac.masons ?? {}) || 1);
  for (const kind of KINDS)
    for (const fac of Records.ofKind(st, kind)) {
      const giver = fac.giver,
        hours = fac.hands?.[p.id];
      if ((giver === undefined && hours === undefined && !fac.walled && !fac.masons) || !fac.owner) continue;
      let now = fac; // what stands of it: itself, or the larger church in its place
      while (now.replaced !== undefined) now = st.facilities[now.replaced];
      if (now.built === null) continue;
      // the household that keeps the name of a gift: the work's owner, or for one a larger church has replaced that of the farm it came from
      const keeps =
        fac.replaced === undefined || fac.from === undefined ? fac.owner.id : st.farmsteads[fac.from].household;
      let term = giver !== undefined && names(giver, keeps) ? WORKS.term[kind] : 0;
      if (fac.hands && hours) term = (WORKS.term[kind] * hours) / sumOf(fac.hands);
      if (fac.enlarged && names(fac.enlarged.by, keeps)) term += WORKS.enlarge.term;
      if (fac.walls === 'stone') term += WORKS.stone * WORKS.term[kind] * wallShare(fac);
      if (term > 0) sum += term * conditionOf(st, now);
    }
  // a mill is its village's own: its giver's name goes with the farm it came from
  const holds = (from?: number) => (from === undefined ? null : st.farmsteads[from].household);
  for (const kind of MILLS)
    for (const fac of Records.ofKind(st, kind)) {
      if (fac.built === null) continue;
      let term = fac.giver !== undefined && names(fac.giver, holds(fac.from)) ? WORKS.term[kind] : 0;
      if (fac.walledBy && names(fac.walledBy.by, holds(fac.walledBy.from))) term += WORKS.term.millwalls;
      if (term > 0) sum += term * Records.soundness(st, fac);
    }
  return sum;
}
// The standing a work of this kind (or 'enlarge') gives while it is whole, in hundredths, as the page shows standing
// (of walls of stone: for church `fac`).
const standingOf = (what: string, fac?: Facility | null) =>
  Math.round(
    100 *
      (what === 'enlarge'
        ? WORKS.enlarge.term
        : what === Stone.WHAT
          ? WORKS.stone * WORKS.term[fac?.kind ?? 'chapel']
          : WORKS.term[standsAs(what)]),
  );
// ---- what a head reckons ----
VB.counter('bridgeSites', "River tiles weighed for a bridge, by a rich head's yearly look (sim/works bridgeFor)");
// The walks a head of village v reckons its village makes in a year: [tile, walks], from its green
function walksOf(st: State, v: Village): [number, number][] {
  const out: [number, number][] = [],
    farms = v.farmsteads.map((id) => st.farmsteads[id]).filter((f) => f.household !== null);
  for (const f of farms) {
    for (const x of f.fields) out.push([x.tile, WORKS.trips.field]);
    for (const x of f.meadows) out.push([x.tile, WORKS.trips.field]);
  }
  const wood = v.wood.slice(0, 6);
  for (const t of wood) out.push([t, (WORKS.trips.wood * farms.length) / wood.length]);
  for (const u of st.villages)
    if (u.id !== v.id && hoursBetween(st, v.id, u.id, 'land') <= 2 * WORKS.day)
      out.push([u.center, WORKS.trips.green * farms.length]);
  return out;
}
// The walking hours a year a bridge at a tile would save village v: a function of the tile, null where the green does not reach it.
function savingOf(st: State, v: Village) {
  const w = st.w,
    walks = walksOf(st, v),
    to = walks.map((x) => x[0]),
    far = 4 * WORKS.day * SPEED,
    now = reachCosts(w, v.center, far, to);
  return (t: number): number | null => {
    VB.count.bridgeSites++;
    const D = reachCosts(w, t, far, [v.center, ...to]),
      home = D[0];
    if (home === null) return null;
    let saves = 0;
    walks.forEach(([, n], i) => {
      const d = D[i + 1];
      // a tile reached in no other way is not counted: nobody walks there today
      if (d !== null && now[i] !== null) saves += (n * Math.max(0, (now[i] as number) - (home + d))) / SPEED;
    });
    return saves;
  };
}
// The best site for a bridge by village v's green, and the walking hours it would save the village a year; null for none worth it.
function bridgeFor(st: State, v: Village): { tile: number; saves: number } | null {
  // one at a time: a bridge begun near by may be the one wanted
  for (const kind of BRIDGES)
    for (const fac of Records.ofKind(st, kind))
      if (fac.built === null && hexSteps(st.w, fac.tile, v.center) <= WORKS.near) return null;
  const w = st.w,
    sites: number[] = [];
  for (let t = 0; t < w.N; t++)
    if (w.river[t] >= KIND.brook && hexSteps(w, t, v.center) <= WORKS.near && mayBridge(st, t) === null) sites.push(t);
  if (!sites.length) return null;
  const at = savingOf(st, v);
  let best: { tile: number; saves: number } | null = null;
  for (const t of sites) {
    const saves = at(t);
    if (saves !== null && saves >= WORKS.least && (!best || saves > best.saves)) best = { tile: t, saves };
  }
  return best;
}
// Whether a church of another village than `but`, standing or begun, lies within the reach of one of `kind` from village v. A chapel does not
// stand in the way of a church.
const served = (st: State, v: number, kind: string, but = -1) =>
  churches(st).some(
    (fac) =>
      parishOf(st, fac) !== but &&
      (kind === 'chapel' || fac.kind !== 'chapel') &&
      hoursBetween(st, v, parishOf(st, fac), 'land') <= WORKS.parish[kind],
  );
// The church of village v that a larger one would replace, standing or being raised, or null
const churchOf = (st: State, v: number) =>
  churches(st).reduce<Facility | null>(
    (best, x) => (parishOf(st, x) === v && (!best || rank(x.kind) > rank(best.kind)) ? x : best),
    null,
  );
// The church each village has standing, its largest: what sim/venues gathers its people at
function churchesStanding(st: State) {
  const at = new Map<number, Facility>();
  for (const fac of churches(st)) {
    const v = parishOf(st, fac),
      was = at.get(v);
    if (fac.built !== null && (!was || rank(fac.kind) > rank(was.kind))) at.set(v, fac);
  }
  return at;
}
// The people of village u's farms
const peopleOf = (st: State, u: Village) =>
  u.farmsteads.reduce((n, id) => {
    const hh = st.farmsteads[id].household;
    return hh === null ? n : n + st.households[hh].members.length;
  }, 0);
// The people a church of `kind` given to village v would serve: those within its reach whom no other village's church serves
function unserved(st: State, v: number, kind: string) {
  let n = 0;
  for (const u of st.villages)
    if (hoursBetween(st, v, u.id, 'land') <= WORKS.parish[kind] && !served(st, u.id, kind, v)) n += peopleOf(st, u);
  return n;
}
// The metres tile t stands above the mean of the land round it, WORKS.site.round steps about, among `land`
function riseOf(st: State, t: number, land: number[]) {
  const { he, metres } = st.w,
    round = land.filter((i) => i !== t && hexSteps(st.w, i, t) <= WORKS.site.round);
  return round.length ? (he[t] - round.reduce((a, i) => a + he[i], 0) / round.length) * metres : 0;
}
// Where a church is given from: a farm's house, or a village's green when the village raises it together (sim/parish).
type From = { at: number; name: string; village: number };
const fromFarm = (f: Farmstead): From => ({ at: f.house, name: `the house of ${f.name}`, village: f.village });
const fromVillage = (v: Village): From => ({ at: v.center, name: 'the green', village: v.id });
// Why a church given from there may not stand on tile t, or null: one rule for a head's search, a player's choice and a village's.
// @reads village.green, w.worn, w.soil: the tiles near one house, in one head's yearly look or the page's marks
function siteWhy(st: State, from: From, t: number) {
  const w = st.w,
    n = hexSteps(w, t, from.at);
  if (w.water[t] || w.river[t]) return 'a church stands on dry land';
  if (n < 2) return `it is too near ${from.name}`;
  if (n > WORKS.beside) return `it is more than ${WORKS.beside} tiles from ${from.name}`;
  if (Records.at(st, t) || st.used.has(t)) return 'the land there is in use';
  if (!freeFor(st, t, from.village)) return 'the land there is claimed';
  if (w.trees[t]) return 'trees stand there';
  if (w.soil[t] === SOIL.ROCK || w.soil[t] === SOIL.PEAT) return 'there is no earth for graves';
  if (w.worn[t] >= WORKS.site.way) return 'a road runs there';
  // no route crosses a churchyard: it closes neither a way nor the green in, as a house (sim/hex)
  const { shut, end: house } = cutTests(w),
    v = st.villages[from.village];
  return cutsOff(w, t, shut, house) || (v.green && rimFull(w, v.center, t, house))
    ? 'a churchyard there would close a way'
    : null;
}
// Why no church of `kind` may be given from there, or null: one within reach in another village; its own village's as large already, or
// still being raised.
function churchWhy(st: State, from: From, kind: string) {
  const own = churchOf(st, from.village);
  if (churches(st).some((x) => x.built === null && parishOf(st, x) === from.village))
    return 'a church is being raised already';
  if (own && Stone.planOf(st, own)) return `the walls of ${NAMES[own.kind]} are being laid in stone`;
  if (own && rank(own.kind) >= rank(kind)) return `${NAMES[own.kind]} stands in the village already`;
  if (!served(st, from.village, kind, from.village)) return null;
  return `a church stands within ${WORKS.parish[kind] < 1 ? "half an hour's" : `${WORKS.parish[kind]} hours'`} walk`;
}
// Why one of `kind` may not be given at tile t, or anywhere with no tile, or null: a larger church takes the place of the village's
// smaller one, whoever keeps that
// (Kim, 27 Dec 2026: churches start small and can grow), and the first has a site of its own.
const placeWhy = (st: State, farm: Farmstead, kind: string, t?: number) =>
  GIVEN[kind]
    ? farm.household === null
      ? 'nobody holds the farm'
      : GIVEN[kind].why(st, st.households[farm.household], farm, t)
    : placeFrom(st, fromFarm(farm), kind, t);
function placeFrom(st: State, f: From, kind: string, t?: number) {
  const why = churchWhy(st, f, kind);
  if (why || t === undefined) return why;
  const own = churchOf(st, f.village);
  if (!own) return siteWhy(st, f, t);
  return own.tile === t ? null : `it takes the place of ${NAMES[own.kind]} the village has`;
}
// Where a church given from there would stand (Kim, 27 Dec 2026): free, open ground with earth for graves, within WORKS.beside steps of the
// giver's house or the green and off the trodden ways, by the walk of the people it would serve from their greens, less what its height
// above the land round it
// is worth; -1 for none, or where no church of `kind` may be given or too few people would be served (WORKS.flock).
// A larger one stands where the village's smaller does.
VB.counter('churchSites', "Tiles weighed for a church, by a rich head's yearly look (sim/works churchFor)");
const churchFor = (st: State, f: Farmstead, kind = 'church') => churchSite(st, fromFarm(f), kind);
function churchSite(st: State, from: From, kind: string) {
  if (churchWhy(st, from, kind) || unserved(st, from.village, kind) < WORKS.flock[kind]) return -1;
  const own = churchOf(st, from.village);
  if (own) return own.tile;
  const w = st.w,
    land: number[] = [],
    sites: number[] = [];
  for (let t = 0; t < w.N; t++) {
    const n = hexSteps(w, t, from.at);
    if (n > WORKS.beside + WORKS.site.round || w.water[t]) continue;
    land.push(t);
    if (siteWhy(st, from, t) === null) sites.push(t);
  }
  if (!sites.length) return -1;
  const walk = walksTo(st, from.village, kind, sites);
  let best = -1,
    least = Infinity;
  sites.forEach((t, i) => {
    VB.count.churchSites++;
    const { most, metre } = WORKS.site,
      cost = walk[i] - metre * Math.max(-most, Math.min(most, riseOf(st, t, land)));
    if (cost < least) [best, least] = [t, cost];
  });
  return best;
}
// The hours on foot to each of `sites` for one of the people a church of `kind` of village v would serve, from their greens, on average
function walksTo(st: State, v: number, kind: string, sites: number[]) {
  const far = 4 * SPEED,
    from = st.villages
      .filter((u) => hoursBetween(st, v, u.id, 'land') <= WORKS.parish[kind])
      .map((u) => ({ n: peopleOf(st, u), costs: reachCosts(st.w, u.center, far, sites) })),
    people = from.reduce((n, x) => n + x.n, 0);
  return sites.map((_, i) => from.reduce((sum, x) => sum + (x.n * (x.costs[i] ?? far)) / SPEED, 0) / people);
}
// Where village v would raise one of `kind` together, or -1
const villageSite = (st: State, v: Village, kind: string) => churchSite(st, fromVillage(v), kind);
// Why it may not raise one of `kind` at tile t, or anywhere with no tile, or null
const villageWhy = (st: State, v: Village, kind: string, t?: number) =>
  placeFrom(st, fromVillage(v), kind, t) ??
  (unserved(st, v.id, kind) < WORKS.flock[kind] ? 'too few people live near enough to come to it' : null);
// The project by which village v raises a church together, or lays its walls in stone, or null (sim/parish)
const churchPlan = (st: State, v: Village) =>
  Projects.projectsOf(st, 'village', v.id).find(
    (plan) =>
      (plan.what === 'facility' || plan.what === Stone.WHAT) &&
      plan.facility !== undefined &&
      isChurch(st.facilities[plan.facility].kind),
  ) ?? null;
// The church village v raises by project `plan` on tile t: its record, and its churchyard where it is the first there
function raiseTogether(st: State, v: Village, plan: ProjectPlan, kind: string, t: number) {
  const first = !Records.at(st, t);
  plan.facility = Records.make(st, kind, t, { type: 'village', id: v.id }).id;
  if (first) hallow(st, t, v.center);
  st.visualDirty = true;
}
// A work household hh has begun and left half built, or null
const begun = (st: State, hh: Household) =>
  Records.ofOwner(st, { type: 'household', id: hh.id })
    .map((id) => st.facilities[id])
    .find(
      (fac) => isWork(fac.kind) && fac.built === null && fac.giver !== undefined && Records.at(st, fac.tile) === fac,
    ) ?? null;
// The making: the household's head gives the work of `kind` at `tile`, or takes up one it left half built. A large project, offered by the
// head's menu (sim/projectmenu).
declareMaking('work', {
  name: 'gift to the village',
  why: (st: State, hh: Household, f: Farmstead, args) => {
    const K =
      args && Object.hasOwn(Records.FACILITY, args.kind) && isWork(args.kind) ? Records.FACILITY[args.kind] : null;
    if (!K) return 'no such work';
    const there = Records.at(st, args.tile);
    if (there && !(isChurch(args.kind) && isChurch(there.kind) && there.built !== null))
      return there === begun(st, hh) && !Projects.planAt(st, 'household', hh.id, 'raisestage', there.tile, undefined)
        ? (GIVEN[args.kind]?.late?.(st, f) ?? null)
        : 'something stands there';
    if (isChurch(args.kind)) return placeWhy(st, f, args.kind, args.tile);
    if (GIVEN[args.kind]) return GIVEN[args.kind].why(st, hh, f, args.tile);
    if (args.kind !== bridgeKind(st, args.tile)) return `the river there takes ${NAMES[bridgeKind(st, args.tile)]}`;
    return hexSteps(st.w, args.tile, st.villages[f.village].center) > WORKS.near
      ? `it is more than ${WORKS.near} tiles from the village green`
      : mayBridge(st, args.tile);
  },
  begin: (st: State, hh: Household, f: Farmstead, args) => {
    const there = Records.at(st, args.tile),
      fac =
        there && there.built === null
          ? there
          : Records.make(st, args.kind, args.tile, { type: 'household', id: hh.id });
    if (!there && isChurch(args.kind)) hallow(st, args.tile, st.villages[f.village].center);
    if (fac.giver === undefined) Object.assign(fac, { giver: hh.holder, from: f.id });
    return { ...Records.stepsOn(st, args.kind, null, fac), facility: fac.id };
  },
});
// ---- a church enlarged ----
// The church household hh may enlarge now, or why not: one it keeps, given by a forebear and not by its head itself, whole enough and not
// yet enlarged.
function enlargeOf(st: State, hh: Household): Facility | string {
  const fac = Records.ofOwner(st, { type: 'household', id: hh.id })
    .map((id) => st.facilities[id])
    .find((x) => x.kind === 'church' && x.built !== null && !x.enlarged);
  if (!fac) return 'the household keeps no church to enlarge';
  if (fac.giver === hh.holder) return 'its giver has given it: an heir may enlarge it';
  if (conditionOf(st, fac) < WORKS.enlarge.sound) return 'the church is to be mended first';
  return Projects.underWay(st, hh.id, 'enlarge') ? 'the church is being enlarged' : fac;
}
const enlargeSteps = (tile: number) => {
  const { hours, timber } = WORKS.enlarge;
  return [{ kind: 'enlargechurch', place: tile, hours, wood: 0, timber }];
};
const churchToEnlarge = (st: State, hh: Household) => {
  const x = enlargeOf(st, hh);
  return typeof x === 'string' ? null : x;
};
declareMaking('enlarge', {
  name: 'larger church',
  why: (st: State, hh: Household) => {
    const x = enlargeOf(st, hh);
    return typeof x === 'string' ? x : null;
  },
  begin: (st: State, hh: Household) => {
    const fac = churchToEnlarge(st, hh);
    return fac && { steps: enlargeSteps(fac.tile), facility: fac.id };
  },
});
function enlarged(st: State, hh: Household, tile: number) {
  const fac = Records.at(st, tile);
  if (!fac || fac.built === null || hh.holder === null) return; // fallen in meanwhile
  fac.enlarged = { by: hh.holder, at: st.t };
  st.visualDirty = true;
  const p = st.pawns[hh.holder],
    text = `${fullName(p)} has enlarged the church ${fullName(st.pawns[fac.giver as number])} gave, with a porch, shingled walls and a bell frame.`;
  log(st, text, { kind: 'workEnlarged', pawn: p.id, ...atHousehold(st, hh) });
  personEvent(st, p.id, 'workEnlarged', text, false);
}
// ---- a church's walls in stone, a farm's gift (sim/churchstone) ----
// Why household hh may not give the church on tile t walls of stone now, or null: the church of its village, whoever gave it
function stoneWhy(st: State, f: Farmstead, t: number) {
  const fac = Records.at(st, t);
  return fac && isChurch(fac.kind) && parishOf(st, fac) !== f.village
    ? 'it is the church of another village'
    : Stone.wallsWhy(st, fac, f.village);
}
declareMaking(Stone.WHAT, {
  name: 'church in stone',
  why: (st: State, hh: Household, f: Farmstead, args) => stoneWhy(st, f, args?.tile),
  begin: (st: State, hh: Household, f: Farmstead, args) => {
    const fac = Records.at(st, args.tile);
    return fac && { steps: Stone.steps(fac), facility: fac.id };
  },
});
const JOBS = {
  enlargechurch: {
    at: ['site'],
    needs: [],
    gives: [],
    verb: 'Enlarging the church',
    go: 'Going to enlarge the church',
    name: 'Enlarge the church',
    label: 'Church',
    anim: 'lift',
    hours: WORKS.enlarge.hours,
    hands: Infinity,
    type: 'wood',
    craft: 'building',
    project: true,
    spot: onTile('front'),
    done: (st: State, j: Job) =>
      Projects.stepEnds(
        st,
        j,
        j.owner && j.owner.type === 'household' ? st.households[j.owner.id] : null,
        (_s, _j, hh, plan, step) => enlarged(st, hh, step.place as number),
      ),
  },
};
jobs('sim/works', JOBS, { enlargechurch: 991 });
// What a head may give its village now, for its menu (sim/projectmenu): the work it left half built, alone; else the best bridge, its
// `worth` the walking it saves over WORKS.payback years against its hours, at most 1; and, for a head with `grain` rations to
// spare, its forebear's church enlarged and the largest church it has the grain and the village the people for, or the village's church in
// stone. `lean`: which side of the
// head's nature weighs it.
type Gift = { what: string; lean: 'begun' | 'bridge' | 'church' | 'mill'; worth: number; tile?: number; work?: string };
function offers(st: State, hh: Household, f: Farmstead, grain: number): Gift[] {
  const half = begun(st, hh);
  if (half && !GIVEN[half.kind]?.late?.(st, f))
    return [{ what: 'work', lean: 'begun', worth: 1, tile: half.tile, work: half.kind }];
  const out: Gift[] = [],
    b = WORKS.on.bridge ? bridgeFor(st, st.villages[f.village]) : null;
  if (b) {
    const work = bridgeKind(st, b.tile),
      worth = Math.min(1, (b.saves * WORKS.payback) / Records.FACILITY[work].stages[0].hours);
    out.push({ what: 'work', lean: 'bridge', worth, tile: b.tile, work });
  }
  for (const kind in GIVEN) {
    const o = grain < WORKS.grain[standsAs(kind)] ? null : GIVEN[kind].offer(st, hh, f, grain);
    if (o) out.push(o);
  }
  if (!WORKS.on.church || grain <= 0) return out;
  if (churchToEnlarge(st, hh)) out.push({ what: 'enlarge', lean: 'church', worth: 1 });
  for (const work of [...CHURCHES].reverse()) {
    if (grain < WORKS.grain[work]) continue;
    const tile = churchFor(st, f, work);
    if (tile < 0) continue;
    out.push({ what: 'work', lean: 'church', worth: 1, tile, work });
    return out;
  }
  // no larger church to give: walls of stone for the one that stands
  const own = churchOf(st, f.village);
  if (own && Stone.due(st, own) && grain >= Stone.CHURCHSTONE[own.kind].grain && !stoneWhy(st, f, own.tile))
    out.push({ what: Stone.WHAT, lean: 'church', worth: 1, tile: own.tile, work: own.kind });
  return out;
}
// The works household hh may give at tile t: its own half-built one's kind; by the ground a bridge's, or each size of church that may stand
// there, the largest first (with none, the big one, for its reason why); 'enlarge' at a big church it keeps, and
// walls of stone for its village's church. And the steps of one from the
// first stage left. Reads only.
function worksAt(st: State, hh: Household, t: number): string[] {
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
    own = ownAt(st, hh, t),
    given = f ? Object.keys(GIVEN).filter((k) => GIVEN[k].why(st, hh, f, t) === null) : [];
  if (!f || !given.length || Records.at(st, t)) return [...own, ...given];
  // what the ground names only for its reason why gives way to a mill that may stand there
  return [...own.filter((k) => (isChurch(k) ? placeWhy(st, f, k, t) : mayBridge(st, t)) === null), ...given];
}
function ownAt(st: State, hh: Household, t: number): string[] {
  const there = Records.at(st, t),
    f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
    mine = there?.owner?.type === 'household' && there.owner.id === hh.id;
  if (there && (there.built === null || !isChurch(there.kind)))
    return mine && isWork(there.kind) && there.built === null ? [there.kind] : [];
  if (!there && (st.w.water[t] || st.w.river[t])) return st.w.water[t] ? [] : [bridgeKind(st, t)];
  const fit = f ? CHURCHES.filter((k) => placeWhy(st, f, k, t) === null).reverse() : [];
  if (there) {
    const by = Stone.planOf(st, there)?.holder;
    if (by?.type === 'household' && by.id === hh.id) return [Stone.WHAT]; // its own under way
    const big = mine && there.kind === 'church',
      stone = f && !stoneWhy(st, f, t) ? [Stone.WHAT] : [];
    return big && (!stone.length || churchToEnlarge(st, hh)) ? ['enlarge', ...stone] : [...fit, ...stone];
  }
  return fit.length ? fit : ['church'];
}
// Whether the gift `what` stands whole at t
function isDone(st: State, what: string, t: number) {
  const fac = Records.at(st, t);
  if (!fac || fac.built === null) return false;
  if (what === Stone.WHAT) return fac.walls === 'stone';
  return what === 'enlarge' ? !!fac.enlarged : GIVEN[what] ? GIVEN[what].done(fac) : fac.kind === what;
}
const workAt = (st: State, hh: Household, t: number): string | null => worksAt(st, hh, t)[0] ?? null;
// The half-built work of kind `what` at t, or its site as it would be begun
function siteOf(st: State, t: number, what: string) {
  const there = Records.at(st, t);
  return there && there.kind === what && there.built === null ? there : ({ tile: t, stage: 0, done: 0 } as Facility);
}
const workSteps = (st: State, t: number, what: string): PlanStep[] =>
  what === 'enlarge'
    ? enlargeSteps(t)
    : what === Stone.WHAT
      ? Stone.steps(Records.at(st, t) as Facility)
      : GIVEN[what]?.steps
        ? GIVEN[what].steps!(st, t)
        : Records.stepsOn(st, what, null, siteOf(st, t, what)).steps;
// The works as a report reads them (a trial's measure).
const view = (st: State) =>
  all(st).map((fac) => ({
    kind: fac.kind,
    replaced: fac.replaced,
    walls: fac.walls,
    masons: fac.masons && Object.keys(fac.masons).length,
    walled: fac.walled?.by,
    giver: fac.giver,
    from: fac.from,
    owner: fac.owner?.id,
    tile: fac.tile,
    stage: fac.stage,
    done: Math.round(fac.done),
    built: fac.built === null ? null : +((fac.built as number) / YEAR).toFixed(1),
    cond: +conditionOf(st, fac).toFixed(2),
    // @reads w.wear: the walkers over a work, for a report
    wear: Math.round(st.w.wear[fac.tile]),
    open: st.w.crossing[fac.tile] === 2,
  }));
export {
  WORKS,
  isWork,
  onStanding,
  isMillGift,
  standsAs,
  GIVEN,
  isDone,
  declareGift,
  wallsGiven,
  forget,
  stands,
  isBridge,
  isChurch,
  parishOf,
  CHURCHES,
  churchOf,
  churchesStanding,
  placeWhy,
  savingOf,
  workAt,
  worksAt,
  workSteps,
  standingOf,
  season,
  nameTerm,
  bridgeFor,
  bridgeKind,
  churchFor,
  villageSite,
  villageWhy,
  walksTo,
  churchPlan,
  raiseTogether,
  offers,
  view,
  NAMES,
};
