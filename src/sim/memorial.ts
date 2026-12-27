// @sys sim/memorial [material]: the memorial stone (VB-745): an heir who took over a farm at its holder's death raises a carved stone for the
import type { JobKind, GoalKind } from './kinds.ts';
import type { Household, State, Job, Pawn, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import { onTile } from '../world/grid.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as Norms from './norms.ts';
import { YEAR, TRAVEL } from './rules.ts';
import { emit, on } from './events.ts';
import { log, personEvent, fullName, atHousehold, villageOf, ancestorsOf } from './records.ts';
import { atLeast, ofAge } from './ages.ts';
import * as Workmanship from './workmanship.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import { kind, jobs, goals } from './tasks.ts';
import { reachTiles } from './walking.ts';
import { LANDMARK, BONUS, kindAt, nameOf } from '../world/landmarks.ts';
import { regard } from './regard.ts';
import { HOUSE } from './house.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    memorial: { heir: number; farm: number };
  }
}
// The farmstead fields this module owns, declared beside their code (the shared record is src/types.ts's Farmstead; TypeScript merges them).
declare module '../types.ts' {
  interface Farmstead {
    memorials?: Memorial[];
  }
}
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    inherited?: any;
  }
}
// dead, at home, from a load on the heap; the stone is set on the farm's tile and gives the heir a term of standing that fades. Since
// Kim's 12 Dec 2026 answer, for a notable death only (a head or an old member of standing, notable), and the head of a household whose
// notable old member died has the claim too; a heap with no load gets one fetched (sim/building wantsStone, wantsLoad).
// Design: design.md, The metals and the stones (the memorial stone, the one carved good before the church); docs/plans/VB-702.md, 8 and 13 (a graded
// good: the piece's grade is drawn by the maker's skill at stonework, VB-761); standing as a deed of VB-705 (sim/society).
// Cost (docs/cost.md, rule 3): the term is read in closed form from when the stone was raised, nothing is walked; a farm keeps at most
// MEMORIAL.most that have not faded; the job is offered by a household's own look at its members, once a round of the farm's asks.

/** The kinds of stone a memorial is carved from: the kinds of the good 'memorial' (sim/memorial). */
export type StoneKind = 'granite' | 'sandstone' | 'limestone' | 'soapstone' | 'marble';
/** A memorial stone raised on a farm (sim/memorial): its kind, its grade (VB-761), the game hour it was made, the pawn who raised it and the dead pawn it
 *  remembers. */
export interface Memorial {
  kind: StoneKind;
  grade: number;
  made: number;
  heir: number;
  dead: number;
  /** the tile of the erratic boulder it was carved on (a rune stone in place, world/landmarks BONUS), absent for a stone set at the farm */
  boulder?: number;
}

M_sim_eventkinds.eventKinds('sim/memorial', { memorial: { group: 'land' } });

// The kinds of the good 'memorial', in the order declared (the registry's, sim/goods): the stones of the plan.
const STONE_KINDS: StoneKind[] = ['granite', 'sandstone', 'limestone', 'soapstone', 'marble'];
// @tunable MEMORIAL: the memorial stone (VB-745; all Proposed by the plan of VB-702, from general reading, none checked by search).
// within: the years after taking over a farm in which its heir may raise a stone; most: the stones a farm keeps that have not faded; fade: the years in which
// a stone's term fades to none (straight, read from when it was raised); cap: the most the well-kept house and the stones give a holder
// together (the house's term first, 0.25 for the finest, sim/house HOUSE.gain); term: the standing a sound stone of each kind gives, by custom's
// worth (granite plain, marble the finest), times custom's multiplier for its grade; hours: the carving of each kind (granite coarse and
// long, soapstone cut with a knife); urgency: a side craft's, below the hewing of a quern.
const MEMORIAL = {
  within: 3,
  most: 3,
  fade: 30,
  cap: 0.3,
  term: { granite: 0.02, sandstone: 0.03, limestone: 0.04, soapstone: 0.05, marble: 0.08 },
  hours: { granite: 40, sandstone: 24, limestone: 20, soapstone: 12, marble: 30 },
  urgency: 0.4,
};
// @state farmstead.memorials: absent until a stone is raised, then a list, at most MEMORIAL.most of them not faded, of {kind (a kind of the good 'memorial'),
//   grade (0 to 4, VB-761), made (game hours), heir (the pawn who raised it), dead (the pawn it remembers)}; the stones set on the farm's
//   tile (or carved on an erratic boulder near it: boulder, its tile), never changed once set, read in closed form (termOf). Written only here.
// @state pawn.inherited: absent until a pawn takes over a farm at its holder's death, then {t (game hours), farm, dead (the old holder)}; the
//   claim to raise a stone for the dead for MEMORIAL.within years, ended when the stone is raised. Written by sim/heirs (inherit) and here.
const NONE = Object.freeze([]);
const memorialsOf = (f: Farmstead) => f.memorials || NONE;
// Whether dead pawn p was notable (Kim, 12 Dec 2026: stones for notable deaths): its household's head (`head`: it held the farm handed
// on), or old (sim/ages), and of a regard (sim/regard) at least the middle of its village's living adults' (its last, as it died).
function notable(st: State, p: Pawn, head = false) {
  if (p.household === null) return false;
  const hh = st.households[p.household];
  if (hh.dissolved || hh.farmstead === null || (!head && hh.holder !== p.id && !atLeast(st, p, 'old'))) return false;
  const v = villageOf(st, p),
    S: number[] = [];
  for (const q of st.pawns)
    if (q && q.alive && q.household !== null && ofAge(st, q) && !st.households[q.household].dissolved) {
      const h = st.households[q.household];
      if (h.farmstead !== null && st.farmsteads[h.farmstead].village === v) S.push(regard(q, 'stone'));
    }
  if (!S.length) return true;
  S.sort((a, b) => a - b);
  return regard(p, 'stone') >= S[Math.floor((S.length - 1) / 2)];
}
// A claim to raise a stone: pawn heir's, for the dead pawn dead, on farm f, where it holds none already.
function claim(st: State, heir: number, f: Farmstead, dead: number) {
  const h = st.pawns[heir];
  if (dead === heir || !h.alive || claimOf(st, h)) return;
  h.inherited = { t: st.t, farm: f.id, dead };
  VB.count.memorialClaims++;
}
// An heir's claim: set when pawn heir takes over farm f at the death of pawn dead, a notable (sim/heirs, transfer).
function inherit(st: State, heir: number, f: Farmstead, dead: number) {
  if (notable(st, st.pawns[dead], true)) claim(st, heir, f, dead);
}
// A notable old member's death (not the head's: its heir's claim is set at the handover, inherit): its household's head's claim.
on('died', 'sim/memorial', (st: State, d) => {
  const p = st.pawns[d.pawn],
    hh = p.household === null ? null : st.households[p.household];
  if (!hh || hh.holder === null || hh.holder === p.id || hh.farmstead === null || !notable(st, p)) return;
  claim(st, hh.holder, st.farmsteads[hh.farmstead], p.id);
});
VB.counter('memorialClaims', 'Claims to raise a memorial stone, for a notable death (sim/memorial; Kim, 12 Dec 2026)');
const claimOf = (st: State, p: Pawn) => {
  const c = p.inherited;
  return c && p.alive && st.t - c.t <= MEMORIAL.within * YEAR ? c : null;
};
// The standing term of one stone, at its grade (custom's multiplier), fading straight to none over MEMORIAL.fade years.
// A stone carved on an erratic boulder gives BONUS.stone times as much (world/landmarks).
const stoneTerm = (st: State, m: Memorial) =>
  Math.max(0, 1 - (st.t - m.made) / (MEMORIAL.fade * YEAR)) *
  MEMORIAL.term[m.kind] *
  (m.boulder === undefined ? 1 : BONUS.stone) *
  Norms.norm('workmanship', m.grade);
// What a sound stone on a boulder gives: a stone of the heap must give more to be carved in its stead.
const ON_BOULDER = MEMORIAL.term.granite * BONUS.stone;
const LINE = 4; // the generations a stone is remembered by those descended of the dead or of its raiser (as sim/eventline's line)
// Whether a stone of household hh's farm gives pawn p standing: the one who raised it, and each later head of the farm of the blood of
// the dead or of the raiser (Kim, 26 Dec 2026: it matters to the bloodline). A stranger who takes the farm has none of it.
function honours(st: State, m: Memorial, p: Pawn, hh: Household) {
  if (m.heir === p.id) return true;
  if (hh.holder !== p.id) return false;
  const line = ancestorsOf(st, [p.id], LINE);
  return line.has(m.dead) || line.has(m.heir);
}
// The raw term pawn p has from the stones it raised on its household's farm (before the cap, read by sim/society), closed form.
function termOf(st: State, p: Pawn) {
  if (p.household === null) return 0;
  const hh = st.households[p.household];
  if (hh.dissolved || hh.farmstead === null) return 0;
  const ms = memorialsOf(st.farmsteads[hh.farmstead]);
  let sum = 0;
  for (let i = 0; i < ms.length; i++) if (honours(st, ms[i], p, hh)) sum += stoneTerm(st, ms[i]);
  return sum;
}
// The standing a stone term and a house term give together under the one cap: what is left to the stones after the house's (roomFor). A
// great house and its decoration (sim/greathouse) count as the finest farmhouse here, so that its stones still say something.
const FINEST = HOUSE.term + HOUSE.gain.farmhouse + HOUSE.gain.stone + HOUSE.gain.tar + HOUSE.gain.tile;
const roomFor = (house: number) => MEMORIAL.cap - Math.min(house, FINEST);
const capped = (term: number, house: number) => Math.min(term, roomFor(house));
// The rock of the best stone the household's heap holds a free load of, by the kind's term, or null.
function loadOf(st: State, hh: Household): StoneKind | null {
  let best: StoneKind | null = null;
  for (const k of STONE_KINDS) {
    const kind: StoneKind = k;
    if (
      (hh.stone[k] || 0) - Stores.reserved(st, hh, 'stone/' + k) >= 1 - 1e-9 &&
      (best === null || MEMORIAL.term[kind] > MEMORIAL.term[best])
    )
      best = kind;
  }
  return best;
}
// The stones of farm f that have not faded yet: those that count toward MEMORIAL.most.
const fresh = (st: State, f: Farmstead) =>
  memorialsOf(f).reduce((n, m) => n + (st.t - m.made < MEMORIAL.fade * YEAR ? 1 : 0), 0);
// The heir of household hh who may raise a stone now, or null: a living member with a claim, the farm holding fewer than most. The
// stone is raised where the household lives now: a household moved since the death keeps its claim (the claim's farm is where it began).
function heirOf(st: State, hh: Household, f: Farmstead) {
  if (f.memorials && fresh(st, f) >= MEMORIAL.most) return null;
  for (const id of hh.members) if (claimOf(st, st.pawns[id])) return id;
  return null;
}
// Whether erratic boulder tile t bears a carving already (one to a boulder): any farm's stone carved on it.
function carved(st: State, t: number) {
  for (const f of st.farmsteads) {
    const ms = memorialsOf(f);
    for (let i = 0; i < ms.length; i++) if (ms[i].boulder === t) return true;
  }
  return false;
}
// The erratic boulder farm f may carve its memorial on: the nearest within BONUS.stoneReach walking steps of its house with no carving
// yet (world/landmarks), or -1.
function boulderOf(st: State, f: Farmstead) {
  if (f.house === null || f.house < 0) return -1;
  const tiles = reachTiles(st.w, f.house, BONUS.stoneReach);
  for (let n = 0; n < tiles.length; n++)
    if (kindAt(st.w, tiles[n]) === LANDMARK.BOULDER && !carved(st, tiles[n])) return tiles[n];
  return -1;
}
// The stone household hh would carve now for its heir: its kind and where, a free erratic boulder in reach (as granite, world/landmarks
// BONUS) unless a finer stone lies on the heap (Kim, 26 Dec 2026), else at the house; or null with neither.
function stoneOf(st: State, hh: Household, f: Farmstead): { kind: StoneKind; site: number } | null {
  const own = loadOf(st, hh),
    b = own !== null && MEMORIAL.term[own] > ON_BOULDER ? -1 : boulderOf(st, f);
  if (b >= 0) return { kind: 'granite', site: b };
  return own === null ? null : { kind: own, site: f.house };
}
const stoneKey = (hid: number) => `raiseStone:h${hid}`;
// What the player is told before the act (Kim, 26 Dec 2026): the stone pawn id's household may raise, or null for none: the claim's heir
// and dead, the hours it has left, and once there is a stone to carve (`stone`, else null) its kind, its place, its hours of carving and
// the terms it may give, from the poorest to the best of the grades that pawn id's hand makes one time in ten or more.
const LIKELY = 0.1;
function stoneView(st: State, id: number) {
  const hh = st.pawns[id].household === null ? null : st.households[st.pawns[id].household];
  if (!hh || hh.dissolved || hh.farmstead === null) return null;
  const f = st.farmsteads[hh.farmstead],
    heir = heirOf(st, hh, f);
  if (heir === null) return null;
  const c = claimOf(st, st.pawns[heir]),
    s = stoneOf(st, hh, f),
    skill = Workmanship.skillFor(st, id, 'stonework'),
    likely = Workmanship.WORKMANSHIP.grades.map((_, g) => g).filter((g) => Workmanship.oddsAt(skill, g) >= LIKELY),
    term = (kind: StoneKind, site: number, g: number) =>
      stoneTerm(st, { kind, grade: g, made: st.t, heir, dead: c.dead, ...(site === f.house ? {} : { boulder: site }) });
  return {
    heir,
    dead: c.dead as number,
    left: c.t + MEMORIAL.within * YEAR - st.t,
    house: f.house,
    key: stoneKey(hh.id),
    stone: s && {
      ...s,
      hours: MEMORIAL.hours[s.kind],
      terms: [likely[0], likely[likely.length - 1]].map((g) => term(s.kind, s.site, g)),
    },
  };
}
// Whether a rock can be carved into a memorial stone (a kind of the good 'memorial'): the test of the load sim/building fetches for one.
const carvable = (rock: string) => (STONE_KINDS as string[]).includes(rock);
// Whether household hh's heap lacks the load of stone a stone its heir may raise wants (sim/building gathers one, as for a quern).
function wantsLoad(st: State, hh: Household) {
  if (hh.dissolved || hh.farmstead === null) return false;
  const f = st.farmsteads[hh.farmstead];
  return heirOf(st, hh, f) !== null && loadOf(st, hh) === null && boulderOf(st, f) < 0;
}
// The stone raised (by pawn `by`, whose skill at stonework draws its grade): the load off the heap, the record on the farm, the log and
// the dead pawn's history; the heir's standing at once (sim/society). Carved at `site`, a free erratic boulder, it takes no load and is
// granite. False with no heir, no load or no room.
function raise(st: State, hh: Household, by = null, site = -1) {
  if (hh.dissolved || hh.farmstead === null) return false;
  const f = st.farmsteads[hh.farmstead],
    heir = heirOf(st, hh, f),
    rune = site >= 0 && kindAt(st.w, site) === LANDMARK.BOULDER && !carved(st, site),
    kind: StoneKind | null = heir === null ? null : rune ? 'granite' : loadOf(st, hh);
  if (kind === null) return false;
  const c = st.pawns[heir].inherited;
  if (!rune) Stores.take(st, hh, 'stone/' + kind, 1, 'memorial');
  const grade = by === null ? Workmanship.SOUND : Workmanship.draw(st, by, 'stonework');
  if (!f.memorials) f.memorials = [];
  f.memorials.push(
    rune
      ? { kind, grade, made: st.t, heir, dead: c.dead, boulder: site }
      : { kind, grade, made: st.t, heir, dead: c.dead },
  );
  st.pawns[heir].inherited = undefined;
  const hp = st.pawns[heir],
    dp = st.pawns[c.dead],
    g = Workmanship.WORKMANSHIP.grades[grade];
  const said = rune
    ? `${fullName(hp)} carves a ${g} rune stone for ${fullName(dp)} on ${nameOf(st.w, site)}.`
    : `${fullName(hp)} raises a ${g} ${kind} stone for ${fullName(dp)} at ${f.name}.`;
  log(st, said, {
    kind: 'memorial',
    pawn: heir,
    other: c.dead,
    stone: kind,
    grade,
    ...atHousehold(st, hh),
  });
  personEvent(st, c.dead, 'memorial', `A ${kind} stone was raised for them at ${f.name} by ${fullName(hp)}`, false);
  emit(st, 'memorial', { heir, farm: f.id });
  st.visualDirty = true;
  return true;
}
const KINDS: Record<string, JobKind> = {
  raiseStone: kind({
    words: {
      verb: 'Carving a memorial stone',
      go: 'Going home to carve the stone',
      name: 'Carve a memorial stone',
      label: 'Memorial stone',
    },
    where: {
      at: ['house'],
      needs: ['stone'],
      gives: ['memorial'],
      anim: 'mallet',
      spot: onTile('memorial'),
    },
    work: {
      hours: MEMORIAL.hours.granite,
      hands: 1,
      type: 'upkeep',
      craft: 'stonework',
    },
    find: {
      // while an heir within MEMORIAL.within years of taking over has a stone to carve (stoneOf; the kind sets the hours)
      available: (st: State, hh: Household, f: Farmstead, c: Cal, post) => {
        if (hh.dissolved || hh.stone === undefined || heirOf(st, hh, f) === null) return;
        const s = stoneOf(st, hh, f);
        if (s) post(stoneKey(hh.id), s.site, { farm: f, hours: MEMORIAL.hours[s.kind] });
      },
    },
    value: {
      urgency: () => MEMORIAL.urgency,
    },
    ends: {
      done: (st: State, j: Job, hh: Household, c: Cal, by) => {
        raise(st, hh, by, kindAt(st.w, j.site) === LANDMARK.BOULDER ? j.site : -1);
      },
    },
  }),
};
// The memorial stone as a good, graded (VB-761), its kinds the stones of the plan; custom's worth (norms) is its labour in rations.
Goods.declareGood({
  id: 'memorial',
  kind: 'memorial',
  class: 'wares',
  unit: 'stone',
  quantum: 1,
  lump: 'memorial',
  rations: 0,
  weight: TRAVEL.load,
  perish: null,
  keeping: false,
  material: 'stone',
  kinds: STONE_KINDS,
  reads: [],
  graded: { work: [] },
});
// The stone as a task of the plan at the house (the death card's and the house's act): it waits while no stone is home, and is kept until
// the stone is raised or the claim ends. Its job is its own by key.
const stoneGoal: GoalKind = {
  noun: 'memorial stone',
  mark: null,
  kinds: ['raiseStone'],
  which: ['raised', 'gone'],
  keyed: true,
  at: (st: State, hid: number, tile: number) => {
    const hh = st.households[hid],
      f = hh.dissolved || hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
    return f && f.house === tile ? { f, hh } : null;
  },
  none: (tile: number) => `a memorial stone is raised at the household's house, not at ${tile}`,
  why: (st: State, { f, hh }) => (heirOf(st, hh, f) === null ? 'the household has nobody to raise a stone for' : null),
  steps: (st: State, hid: number, { f, hh }) => {
    const s = stoneOf(st, hh, f),
      hours = MEMORIAL.hours[s ? s.kind : 'granite'];
    return heirOf(st, hh, f) === null
      ? []
      : [{ kind: 'raiseStone', hours, n: 1, from: -Infinity, keys: [stoneKey(hid)] }];
  },
  // a claim that lapsed is still on its heir; one the stone was raised for is not (raise)
  gone: (st: State, { f, hh }) => {
    if (heirOf(st, hh, f) !== null) return null;
    return hh.members.some((id: number) => st.pawns[id].inherited) ? 'gone' : 'raised';
  },
  deadline: (st: State, hid: number | null, { f, hh }) => {
    // told in its last year only: the plan writes a deadline as a day of the year
    const heir = heirOf(st, hh, f),
      t = heir === null ? Infinity : st.pawns[heir].inherited.t + MEMORIAL.within * YEAR;
    return t - st.t > YEAR ? null : { t, what: 'the right to raise it ends' };
  },
  hold: (st: State, hid: number, { f, hh }) => (stoneOf(st, hh, f) ? null : ['carving']),
  ask: (st: State, hid: number, task) => {
    const hh = st.households[hid];
    return !!task && !st.jobs.has(stoneKey(hid)) && stoneOf(st, hh, st.farmsteads[hh.farmstead]) !== null;
  },
};
const X_PAGE = ['memorialsOf', 'stoneView', 'stoneTerm'] as const;
jobs('sim/memorial', KINDS, { raiseStone: [660, ['farmAfterPlans', 240]] });
goals('sim/memorial', { raiseStone: stoneGoal });
export {
  X_PAGE as PAGE,
  MEMORIAL,
  KINDS,
  inherit,
  memorialsOf,
  stoneView,
  claimOf,
  stoneTerm,
  termOf,
  capped,
  roomFor,
  loadOf,
  heirOf,
  raise,
  notable,
  wantsLoad,
  carvable,
  boulderOf,
};
