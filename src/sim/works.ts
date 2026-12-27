// @sys sim/works [material]: the great gifts of a rich farm (Kim, 26 Dec 2026, "try out"): a bridge over a river, and a small wooden church, given
import type { Job, Household, Pawn, State, Village, Farmstead, Facility, PlanStep } from '../types.ts';
import * as VB from '../vb.ts';
import { YEAR } from './rules.ts';
import { SOIL } from '../world/terrain.ts';
import { KIND } from '../world/rivers.ts';
import * as Records from './facilityrecords.ts';
import { upkeepArea, structureWorn, lastsOf } from './belongings.ts';
import { costChanged, reachCosts } from './routes.ts';
import { SPEED, SEASON_DAYS } from './rules.ts';
import { hexSteps } from './hex.ts';
import { hoursBetween } from './villagehours.ts';
import { freeFor } from './territory.ts';
import { declareMaking } from './makings.ts';
import { onTile } from '../world/grid.ts';
import * as Land from './land.ts';
import { turnGate, noYard } from './entrances.ts';
import { opens } from './walking.ts';
import { jobs } from './tasks.ts';
import { log, fullName, atHousehold, ancestorsOf, personEvent } from './records.ts';
import * as Projects from './projects.ts';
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
  }
}
M_sim_eventkinds.eventKinds('sim/works', {
  workGiven: { group: 'land', keep: 'generation' }, // a bridge or a church given stands
  workEnlarged: { group: 'land', keep: 'generation' }, // a church enlarged by an heir of its giver
  workLost: { group: 'land' }, // a bridge closed or fallen, a church fallen in
});
// @tunable WORKS: `on`, the works that may be given; `term`, the standing a whole one gives (Proposed: a bridge as a sound limestone, a wide one as a
// marble, a church more than an office); `line`, the generations of descent it is remembered in (as MEMORIAL); `closed`, the condition
// under which nobody crosses a bridge (Kim, 12 Nov); `near`, the steps from the green a bridge is sought in; `least`, the hours a year it
// must save the village to be thought of; `payback`, the years over which its saving is set against its hours; `trips`, the walks a year a
// head reckons with (to a field or meadow of the village, for each of its farms to its wood and to a neighbouring green); `day`, how far a
// neighbouring green may lie, in hours; `parish`, the hours within which one church serves (Kim, 7 Dec); `flock`, the people without a church within
// that reach that make one worth raising (a parish of the time held some 300; a village here is a fifth of one); `beside`, the steps from the
// giver's house it stands within (Kim, 27 Dec: up to 8, for higher ground and off the roads); `site`, how its places are weighed: `metre`,
// the hours of its people's walk that a metre above the land within `round` steps is worth, at most `most` metres counted, and `way`, the
// stage of wear (w.worn) it is not raised on (Proposed); `enlarge`, a church enlarged by an heir (Kim, 27 Dec: a porch, shingled walls and a
// bell frame): its hours and loads of timber, the standing it gives, and the condition the church must be in (Proposed: a quarter of the
// church's work and a third of its standing).
const WORKS = {
  on: { bridge: true, church: true } as Record<'bridge' | 'church', boolean>,
  term: { bridge: 0.04, 'bridge/wide': 0.08, church: 0.4 } as Record<string, number>,
  line: 4,
  closed: 0.2,
  near: 14,
  least: 4,
  payback: 5,
  trips: { field: 24, wood: 40, green: 6 },
  day: 4,
  parish: 2,
  flock: 60,
  beside: 8,
  site: { metre: 0.03, most: 10, round: 3, way: 2 },
  enlarge: { hours: 500, timber: 12, term: 0.13, sound: 0.5 },
};
const BRIDGES = ['bridge', 'bridge/wide'],
  KINDS = [...BRIDGES, 'church'];
const isWork = (kind: string) => KINDS.includes(kind);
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
// @state st.facilities[].enlarged: of a church an heir has enlarged alone: {by: the pawn who gave it, at: the game hour}; gone as the
//   church falls in. Written only here.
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
const NAMES: Record<string, string> = { bridge: 'a bridge', 'bridge/wide': 'a long bridge', church: 'a church' };
// A given work's last stage raised (sim/facilityrecords raiseOn)
function stands(st: State, fac: Facility) {
  if (isBridge(fac.kind)) open(st, fac, true);
  if (fac.giver === undefined || fac.from === undefined) return;
  const p = st.pawns[fac.giver],
    f = st.farmsteads[fac.from],
    text = `${fullName(p)} of ${f.name} has given ${NAMES[fac.kind]} to ${st.villages[f.village].name}.`;
  log(st, text, { kind: 'workGiven', pawn: p.id, farm: f.id, village: f.village });
  personEvent(st, p.id, 'workGiven', text, false);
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
// A small wooden church is 3.5 man-years (Stige's estimate for Rødven, felling to tarring), and a man's year in the game is 48 days of 12
// hours: about 2,000 hours, of which its 48 loads of timber take some 400.
Records.declareFacility('church', {
  name: 'church',
  stages: [
    { hours: 250, name: 'laying the sills' },
    { hours: 350, timber: 16, name: 'raising the frame' },
    { hours: 350, timber: 16, name: 'raising the walls' },
    { hours: 350, timber: 16, name: 'raising the roof' },
    { hours: 300, name: 'laying the floor and tarring' },
  ],
  may: (st: State, t: number) => (st.w.water[t] || st.w.river[t] || Records.at(st, t) ? 'the tile is taken' : null),
  stood: stands,
});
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
const conditionOf = (st: State, fac: Facility) =>
  fac.built === null
    ? 0
    : Math.max(0, (fac.condition ?? 1) - ((Records.FACILITY[fac.kind].wear ?? 0) * (st.t - (fac.condAt ?? 0))) / YEAR);
function structureOf(st: State, fac: Facility) {
  const hours = Math.max(0, st.t - (fac.condAt ?? 0)),
    area = upkeepArea(fac.condition ?? 1, (Records.FACILITY[fac.kind].wear ?? 0) / YEAR, hours);
  return structureWorn(fac.structure ?? 1, hours, area, lastsOf(fac.kind));
}
const all = (st: State) => KINDS.flatMap((k) => Records.ofKind(st, k));
// Once a season (sim/clock): a bridge too far gone is closed, one mended is open again, a work at the end of its structure falls in, and
// one whose household is gone passes to whoever holds the farm it was given from, who may keep it up.
VB.counter('worksRead', 'Given works read for their condition, once a season each (sim/works season)');
function season(st: State) {
  for (const fac of all(st)) {
    VB.count.worksRead++;
    const o = fac.owner ? st.households[fac.owner.id] : null,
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
    Records.fallIn(st, fac);
    delete fac.enlarged;
  }
}
function lost(st: State, fac: Facility, how: string) {
  const f = st.farmsteads[fac.from as number];
  log(st, `The ${Records.FACILITY[fac.kind].name} given by ${fullName(st.pawns[fac.giver as number])} ${how}.`, {
    kind: 'workLost',
    farm: f.id,
    village: f.village,
  });
}
// ---- the name ----
// What the works given give pawn p's standing now: its own, and as the head of the house that keeps one, a forebear's; each by how it is kept.
// A church's enlargement is a gift of its own, by its own giver.
function nameTerm(st: State, p: Pawn) {
  // @reads st.facilities: none yet, asked for every standing reckoned
  if (!st.facilities) return 0;
  let sum = 0,
    line: Set<number> | null = null;
  const names = (fac: Facility, giver: number) => {
    if (giver === p.id) return true;
    const hh = st.households[(fac.owner as { id: number }).id];
    if (hh.dissolved || hh.holder !== p.id) return false;
    line ??= ancestorsOf(st, [p.id], WORKS.line);
    return line.has(giver);
  };
  for (const kind of KINDS)
    for (const fac of Records.ofKind(st, kind)) {
      if (fac.built === null || fac.giver === undefined || !fac.owner) continue;
      let term = names(fac, fac.giver) ? WORKS.term[kind] : 0;
      if (fac.enlarged && names(fac, fac.enlarged.by)) term += WORKS.enlarge.term;
      if (term > 0) sum += term * conditionOf(st, fac);
    }
  return sum;
}
// The standing a work of this kind (or 'enlarge') gives while it is whole, in hundredths, as the page shows standing
const standingOf = (what: string) => Math.round(100 * (what === 'enlarge' ? WORKS.enlarge.term : WORKS.term[what]));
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
// Whether a church, standing or begun, serves village v: one within WORKS.parish hours
const served = (st: State, v: number) =>
  Records.ofKind(st, 'church').some(
    (fac) => hoursBetween(st, v, st.farmsteads[fac.from as number].village, 'land') <= WORKS.parish,
  );
// The people of village u's farms
const peopleOf = (st: State, u: Village) =>
  u.farmsteads.reduce((n, id) => {
    const hh = st.farmsteads[id].household;
    return hh === null ? n : n + st.households[hh].members.length;
  }, 0);
// The people within WORKS.parish hours of village v whom no church serves
function unserved(st: State, v: number) {
  let n = 0;
  for (const u of st.villages)
    if (hoursBetween(st, v, u.id, 'land') <= WORKS.parish && !served(st, u.id)) n += peopleOf(st, u);
  return n;
}
// The metres tile t stands above the mean of the land round it, WORKS.site.round steps about, among `land`
function riseOf(st: State, t: number, land: number[]) {
  const { he, metres } = st.w,
    round = land.filter((i) => i !== t && hexSteps(st.w, i, t) <= WORKS.site.round);
  return round.length ? (he[t] - round.reduce((a, i) => a + he[i], 0) / round.length) * metres : 0;
}
// Why a church given from farm f may not stand on tile t, or null: one rule for a head's search and a player's choice.
// @reads w.worn, w.soil: the tiles near one house, in one head's yearly look or the page's marks
function siteWhy(st: State, f: Farmstead, t: number) {
  const w = st.w,
    n = hexSteps(w, t, f.house);
  if (w.water[t] || w.river[t]) return 'a church stands on dry land';
  if (n < 2) return `it is too near the house of ${f.name}`;
  if (n > WORKS.beside) return `it is more than ${WORKS.beside} tiles from ${f.name}`;
  if (Records.at(st, t) || st.used.has(t)) return 'the land there is in use';
  if (!freeFor(st, t, f.village)) return 'the land there is claimed';
  if (w.trees[t]) return 'trees stand there';
  if (w.soil[t] === SOIL.ROCK || w.soil[t] === SOIL.PEAT) return 'there is no earth for graves';
  return w.worn[t] >= WORKS.site.way ? 'a road runs there' : null;
}
// Why the household of farm f may give no church at all, or null
const churchWhy = (st: State, f: Farmstead) =>
  served(st, f.village) ? `a church stands within ${WORKS.parish} hours' walk` : null;
// Where a church given from farm f would stand (Kim, 27 Dec 2026): free, open ground with earth for graves, within WORKS.beside steps of its
// house and off the trodden ways, by the walk of the people it would serve from their greens, less what its height above the land round it
// is worth; -1 for none, or where a church serves its village or too few people would be served (WORKS.flock).
VB.counter('churchSites', "Tiles weighed for a church, by a rich head's yearly look (sim/works churchFor)");
function churchFor(st: State, f: Farmstead) {
  if (churchWhy(st, f) || unserved(st, f.village) < WORKS.flock) return -1;
  const w = st.w,
    land: number[] = [],
    sites: number[] = [];
  for (let t = 0; t < w.N; t++) {
    const n = hexSteps(w, t, f.house);
    if (n > WORKS.beside + WORKS.site.round || w.water[t]) continue;
    land.push(t);
    if (siteWhy(st, f, t) === null) sites.push(t);
  }
  if (!sites.length) return -1;
  const walk = sites.map(() => 0),
    far = 2 * WORKS.parish * SPEED;
  let people = 0;
  for (const u of st.villages) {
    if (hoursBetween(st, f.village, u.id, 'land') > WORKS.parish) continue;
    const n = peopleOf(st, u);
    people += n;
    reachCosts(w, u.center, far, sites).forEach((c, i) => (walk[i] += (n * (c ?? far)) / SPEED));
  }
  let best = -1,
    least = Infinity;
  sites.forEach((t, i) => {
    VB.count.churchSites++;
    const { most, metre } = WORKS.site,
      cost = walk[i] / people - metre * Math.max(-most, Math.min(most, riseOf(st, t, land)));
    if (cost < least) [best, least] = [t, cost];
  });
  return best;
}
// A work household hh has begun and left half built, or null
const begun = (st: State, hh: Household) =>
  Records.ofOwner(st, { type: 'household', id: hh.id })
    .map((id) => st.facilities[id])
    .find((fac) => isWork(fac.kind) && fac.built === null && fac.giver !== undefined) ?? null;
// The making: the household's head gives the work of `kind` at `tile`, or takes up one it left half built. A large project, offered by the
// head's menu (sim/projectmenu).
declareMaking('work', {
  name: 'gift to the village',
  why: (st: State, hh: Household, f: Farmstead, args) => {
    const K =
      args && Object.hasOwn(Records.FACILITY, args.kind) && isWork(args.kind) ? Records.FACILITY[args.kind] : null;
    if (!K) return 'no such work';
    const there = Records.at(st, args.tile);
    if (there)
      return there === begun(st, hh) && !Projects.planAt(st, 'household', hh.id, 'raisestage', there.tile, undefined)
        ? null
        : 'something stands there';
    if (args.kind === 'church') return churchWhy(st, f) ?? siteWhy(st, f, args.tile);
    if (args.kind !== bridgeKind(st, args.tile)) return `the river there takes ${NAMES[bridgeKind(st, args.tile)]}`;
    return hexSteps(st.w, args.tile, st.villages[f.village].center) > WORKS.near
      ? `it is more than ${WORKS.near} tiles from the village green`
      : mayBridge(st, args.tile);
  },
  begin: (st: State, hh: Household, f: Farmstead, args) => {
    const there = Records.at(st, args.tile),
      fac = there || Records.make(st, args.kind, args.tile, { type: 'household', id: hh.id });
    if (!there && args.kind === 'church') hallow(st, args.tile, st.villages[f.village].center);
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
// `worth` the walking it saves over WORKS.payback years against its hours, at most 1; and, for a head who is `rich`, its forebear's church
// enlarged and a church of its own. `lean`: which side of the head's nature weighs it.
type Gift = { what: string; lean: 'begun' | 'bridge' | 'church'; worth: number; tile?: number; work?: string };
function offers(st: State, hh: Household, f: Farmstead, rich: boolean): Gift[] {
  const half = begun(st, hh);
  if (half) return [{ what: 'work', lean: 'begun', worth: 1, tile: half.tile, work: half.kind }];
  const out: Gift[] = [],
    b = WORKS.on.bridge ? bridgeFor(st, st.villages[f.village]) : null;
  if (b) {
    const work = bridgeKind(st, b.tile),
      worth = Math.min(1, (b.saves * WORKS.payback) / Records.FACILITY[work].stages[0].hours);
    out.push({ what: 'work', lean: 'bridge', worth, tile: b.tile, work });
  }
  if (!WORKS.on.church || !rich) return out;
  if (churchToEnlarge(st, hh)) out.push({ what: 'enlarge', lean: 'church', worth: 1 });
  const tile = churchFor(st, f);
  if (tile >= 0) out.push({ what: 'work', lean: 'church', worth: 1, tile, work: 'church' });
  return out;
}
// The work household hh may give at tile t: its own half-built one's kind, 'enlarge' at a church it keeps, else by the ground a bridge's or
// 'church'; and the steps it takes from the first stage left. Reads only.
function workAt(st: State, hh: Household, t: number): string | null {
  const there = Records.at(st, t);
  if (there) {
    if (!isWork(there.kind) || there.owner?.type !== 'household' || there.owner.id !== hh.id) return null;
    return there.built === null ? there.kind : there.kind === 'church' ? 'enlarge' : null;
  }
  return st.w.river[t] && !st.w.water[t] ? bridgeKind(st, t) : st.w.water[t] ? null : 'church';
}
const workSteps = (st: State, t: number, what: string): PlanStep[] =>
  what === 'enlarge'
    ? enlargeSteps(t)
    : Records.stepsOn(st, what, null, (Records.at(st, t) ?? { tile: t, stage: 0, done: 0 }) as Facility).steps;
// The works as a report reads them (a trial's measure).
const view = (st: State) =>
  all(st).map((fac) => ({
    kind: fac.kind,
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
  isBridge,
  churchWhy,
  savingOf,
  workAt,
  workSteps,
  standingOf,
  season,
  nameTerm,
  bridgeFor,
  bridgeKind,
  churchFor,
  offers,
  view,
  NAMES,
};
