// @sys sim/records [kernel]: person and household records, membership and service, live indexes, family queries, culture lookups; the
import type { Household, State, Village, Pawn, PawnRecord, Farmstead, Union, OfferSide } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as Customs from './customs.ts';
import { inForce } from './customs.ts';
import { DAY, YEAR_DAYS, YEAR, ECON, HEALTH, MALE, FEMALE, patronym } from './rules.ts';
import * as M_sim_roles from './roles.ts';
import * as M_sim_events from './events.ts';
import * as Crowding from './crowding.ts';
import * as Graph from './graph.ts';
import type { Kit } from './scenarios.ts';
import { atLeast, AGES, ofAge } from './ages.ts';
import { formed } from './forms.ts';
import { PAWN_OFFSET } from '../world/grid.ts';
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    household: number | null;
    role: string;
    servant: boolean;
    servedSince: number | null;
    events: number[];
    minder?: number | null;
  }
}
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    members: any[];
  }
}
// record of events, a pawn's events as positions in it, and the yearly fold of its routine events (VB-199)

// ---- the record of events (VB-075) ----
// st.record: every event, appended in play: {t, kind, pawn, other, household, farm, village, n, text, self, cold, tile, reason,
// fromFarm, by}, the fields that do not apply absent (cold: a death in a cold house, VB-327; tile: where a pawn died on the road,
// VB-287; fromFarm: the farm a `joined` pawn left, VB-1027; by: the pawn who refused a match, VB-693, its `reason` why; gains: what came of an
// act for its household, sim/feast Gains). log and
// personEvent write their event as they write their text; `false` for ev says another call records the event.
// A pawn's own events (pawn.events) are positions in it, not copies (VB-199). A slot is never removed, so a position stays good: a
// routine event, once folded, becomes the index of its count in st.recordYears.
const FIELDS = [
  'pawn',
  'other',
  'household',
  'farm',
  'village',
  'n',
  'text',
  'self',
  'cold',
  'tile',
  'reason',
  'fromFarm',
  'by',
  'gains',
];
// An event as its maker gives it: its kind and any of FIELDS (absent, null or undefined: not recorded).
type EventIn = { kind: string; [field: string]: unknown };
function record(st: State, ev: EventIn, t = st.t) {
  if (!Object.hasOwn(EVENTS, ev.kind)) throw new Error(`an event of kind ${ev.kind} has no record (sim/eventkinds)`);
  const e: Record<string, unknown> = { t, kind: ev.kind };
  for (const k of FIELDS) if (ev[k] !== undefined && ev[k] !== null) e[k] = ev[k];
  st.record.push(e);
  return e;
}
// How many years each kind of event stays on the record in full, from its record (sim/eventkinds, VB-1946): the routine ones are folded
// into one count per kind, village and year once that old, SHORT years or a GENERATION.
const {
  KEEP: { short: SHORT, generation: GENERATION },
  keepOf,
  EVENTS,
} = M_sim_eventkinds;

// @state pawn.role @cache, pawn.events: described with st.pawns[] (sim/scenarios); written here
// @state st.recordYears[]: {year (Math.floor(t / YEAR) of its events), kind, village (absent for events of none), tally}: the routine
//   events folded, one count per kind, village and year; a folded slot of st.record holds its count's index. tally counts record
//   events, so a gift between two holders counts twice. Appended only, by foldHistory.
// @state st.recordFold: {shortAt, longAt, pass}: how far through st.record the fold has come, as positions, for the kinds kept SHORT
//   years and those kept a generation; pass, while one runs: {shortEnd, longEnd, shortNext, longNext (how far this pass has folded each
//   end), made (the counts made in this pass, by "kind|village|year")}, else null.
// At the year's turn the fold marks the events old enough (appended in time order, so it stops at the first that is not), and folds
// them over the year's first FOLD_DAYS days, a slice of the slots a day (rule 5). Each slot is passed once by each end to mark it and
// once to fold it, never once a village; it touches st.record only, never the pawns.
const FOLD_DAYS = 4;
VB.counter('recordFold', 'Record slots passed by the yearly fold of routine events (sim/records, VB-199)');
// The year's start (sim/clock's CALENDAR) begins a pass, unless one is under way; foldHistory, daily, folds a slice of it.
function startFold(st: State) {
  const F = st.recordFold,
    R = st.record;
  if (F.pass) return;
  const start = Math.floor(st.t / YEAR) * YEAR,
    upTo = (i: number, limit: number) => {
      for (; i < R.length; i++) {
        VB.count.recordFold++;
        if (typeof R[i] === 'object' && R[i].t >= limit) break;
      }
      return i;
    };
  const shortEnd = upTo(F.shortAt, start - SHORT * YEAR),
    longEnd = upTo(F.longAt, start - GENERATION * YEAR);
  if (shortEnd > F.shortAt || longEnd > F.longAt)
    F.pass = { shortEnd, longEnd, shortNext: F.shortAt, longNext: F.longAt, made: {} };
}
function foldHistory(st: State) {
  const F = st.recordFold,
    R = st.record,
    P = F.pass;
  if (!P) return;
  const fold = (from: number, to: number, short: boolean) => {
    for (let i = from; i < to; i++) {
      const e = R[i];
      VB.count.recordFold++;
      if (typeof e !== 'object') continue;
      const years = keepOf(e.kind);
      if (!years || (years === SHORT) !== short) continue;
      const year = Math.floor(e.t / YEAR),
        key = `${e.kind}|${e.village === undefined ? '' : e.village}|${year}`;
      let k = P.made[key];
      if (k === undefined) {
        k = P.made[key] = st.recordYears.length;
        st.recordYears.push(
          e.village === undefined
            ? { year, kind: e.kind, tally: 0 }
            : { year, kind: e.kind, village: e.village, tally: 0 },
        );
      }
      st.recordYears[k].tally++;
      R[i] = k;
    }
  };
  const slice = (at: number, end: number, next: number) => Math.min(end, next + Math.ceil((end - at) / FOLD_DAYS));
  const s = slice(F.shortAt, P.shortEnd, P.shortNext),
    l = slice(F.longAt, P.longEnd, P.longNext);
  fold(P.shortNext, s, true);
  fold(P.longNext, l, false);
  P.shortNext = s;
  P.longNext = l;
  if (s >= P.shortEnd && l >= P.longEnd) {
    F.shortAt = P.shortEnd;
    F.longAt = P.longEnd;
    F.pass = null;
  }
}
// Pawn id's own events gain the event at position `at` of the record (a birth or a death, which the log's line records).
function lifeEvent(st: State, id: number, at: number) {
  st.pawns[id].events.push(at);
}
// where an event of household hh or farm f happened
const atHousehold = (st: State, hh: Household) => ({
  household: hh.id,
  farm: hh.farmstead,
  village: st.farmsteads[hh.farmstead].village,
});
const atFarm = (f: Farmstead) => ({ household: f.household, farm: f.id, village: f.village });
// A line of the village log: its event goes on the record, and the log is a view of the record (sim/notable, villageLog; VB-099).
// Every line names its event (tests/record.js checks each call), or false when another call records the same happening. It gives the
// event's position on the record, or -1.
const log = (st: State, text: string, ev: EventIn | false | undefined) => {
  if (ev === undefined) throw new Error(`log without an event: ${text}`);
  if (!ev) return -1;
  record(st, { ...ev, text: ev.text !== undefined ? ev.text : text });
  return st.record.length - 1;
};
// @state st.living @cache: sorted ids of living pawns; a cache owned here; derived, not saved (`sim/saves` DERIVED).
// @state st.liveHouseholds @cache: sorted ids of undissolved households; a cache owned here; derived, not saved (`sim/saves` DERIVED).
// Rebuilt once at seed/load, including older format-1 saves. In play only creation and ending a record change them.
function rebuildLiving(st: State) {
  st.living = st.pawns.filter((p) => p.died === null).map((p) => p.id);
  st.liveHouseholds = st.households.filter((h) => !h.dissolved).map((h) => h.id);
  Crowding.rebuild(st);
  Graph.migrate(st); // the membership graph, built from the records at a seed or from an older save's (VB-043)
  if (!st.peopleCheck) st.peopleCheck = st.liveHouseholds.slice(); // a new run, or an older save: every household is checked once
}
// @state st.peopleCheck: ids of households whose membership lost a member, or took in a minor, since sim/service last asked whether
//   an adult is left (VB-323); no duplicates; owned here, emptied by takePeopleCheck
function notePeopleCheck(st: State | Kit, hh: Household) {
  if (st.peopleCheck && !hh.dissolved && !st.peopleCheck.includes(hh.id)) st.peopleCheck.push(hh.id);
}
// The noted households in ascending id, the queue emptied.
function takePeopleCheck(st: State) {
  const q = (st.peopleCheck ?? []).sort((a, b) => a - b);
  st.peopleCheck = [];
  return q;
}
function noteDeath(st: State, id: number) {
  Graph.died(st, id);
  const L = st.living ?? [],
    i = L.indexOf(id);
  if (i >= 0) L.splice(i, 1);
}
function noteDissolved(st: State, hh: Household) {
  const H = st.liveHouseholds ?? [],
    i = H.indexOf(hh.id);
  if (i >= 0) H.splice(i, 1);
  Crowding.ended(st, hh);
  Graph.dissolved(st, hh);
  const C = st.peopleCheck,
    j = C ? C.indexOf(hh.id) : -1;
  if (C && j >= 0) C.splice(j, 1);
}
// A pawn's dress (sim/dress): its worth, the hour it was dressed, and its grade.
type Dress = { worth: number; at: number; grade: number };
// @tunable FIRST_DRESS (VB-363): the worth the first people's dress starts at, from a look of 0 to the highest
const FIRST_DRESS = { from: 0.3, to: 1 };
const firstDress = (look: number) => FIRST_DRESS.from + ((FIRST_DRESS.to - FIRST_DRESS.from) * look) / 1e9;
const NO_DRESS: Dress | null = null; // a made person has none until the household mends it
// A person on record. Patronymics come from the recorded father, or from a name known only from the patronymic.
type Maker = {
  pawns: PawnRecord[];
  rand: () => number;
  t?: number;
  living?: number[] | false;
  pickGiven?: (sex: string) => string;
  pickFather?: () => string;
};
export type PersonIn = {
  sex: Pawn['sex'];
  age: number;
  given?: string;
  father?: number | null;
  fatherName?: string;
  mother?: number | null;
  diedYearsAgo?: number;
  servant?: boolean;
};
function person(R: Maker, o: PersonIn) {
  const father = o.father !== undefined && o.father !== null ? R.pawns[o.father] : null;
  let fatherName: string;
  if (father) fatherName = father.given;
  else if (o.fatherName) fatherName = o.fatherName;
  else {
    if (!R.pickFather) throw new Error('person: a father is not named, and the kit has no names to draw from');
    fatherName = R.pickFather();
  }
  let given = o.given;
  if (!given) {
    if (!R.pickGiven) throw new Error('person: no given name, and the kit has no names to draw from');
    given = R.pickGiven(o.sex);
  }
  const p = formed('pawn', {
    id: R.pawns.length,
    given,
    sex: o.sex,
    born: -(o.age * YEAR + ((R.rand() * YEAR_DAYS) | 0) * DAY),
    age: o.age, // read by sim/ages before the first day sets it (sim/lifecycle dailyLife)
    died: o.diedYearsAgo !== undefined ? -o.diedYearsAgo * YEAR - ((R.rand() * YEAR_DAYS) | 0) * DAY : null,
    father: father ? father.id : null,
    mother: o.mother !== undefined ? o.mother : null,
    fatherName,
    patronym: patronym(fatherName, o.sex),
    founder: !father && (o.mother === undefined || o.mother === null),
    household: null,
    role: 'child',
    servant: !!o.servant,
    servedSince: o.servant ? R.t || 0 : null,
    retired: false,
    look: (R.rand() * 1e9) >>> 0,
    events: [],
    pregnantUntil: null,
    pregnantBy: null,
    nursingUntil: null,
    nursling: null,
    hunger: 0,
    hungerLog: [],
    health: 100,
    kinPush: null,
    visited: null,
    gathered: null,
    dress: NO_DRESS,
  });
  // sim/dress (VB-363): the first people's dress is drawn from their look (no stream draw; FIRST_DRESS); a made person has none until
  // the household mends it from its cloth (nothing appears)
  p.dress = { worth: R.t ? 0 : firstDress(p.look), at: R.t || 0, grade: 1 };
  R.rand(); // the draw that was pawn.buffer's (VB-216), now generosity's (VB-520): kept, so the stream goes on as before
  if (p.died !== null) {
    p.born = p.died - o.age * YEAR;
  }
  R.pawns.push(p);
  if (R.living && p.died === null) R.living.push(p.id);
  return p.id;
}
function marry(R: State | Kit, a: number, b: number, yearsAgo: number, endYearsAgo?: number) {
  R.unions.push({
    id: R.unions.length,
    a,
    b,
    start: -yearsAgo * YEAR,
    end: endYearsAgo !== undefined ? -endYearsAgo * YEAR : null,
    kind: 'marriage',
  });
  Graph.wed(R, a, b, -yearsAgo * YEAR); // a scenario's kit, before the graph: nothing (migrate reads the unions)
}
function nameKit(rand: () => number) {
  const usedM = new Set<string>(),
    usedF = new Set<string>(),
    usedFather = new Set<string>();
  const take = (list: string[], s: Set<string>) => {
    const free = list.filter((n) => !s.has(n));
    const n = (free.length ? free : list)[(rand() * (free.length || list.length)) | 0];
    s.add(n);
    return n;
  };
  return {
    rand,
    pickGiven: (sex: string) => take(sex === 'm' ? MALE : FEMALE, sex === 'm' ? usedM : usedF),
    pickFather: () => take(MALE, usedFather),
  };
}
// A new household's counted goods by name (household.goods, sim/stores): its woodpile's start and none of the rest (the others absent
// until their first put).
const startGoods = (): Record<string, number> => ({
  ...{ meals: 0, flour: 0, wood: ECON.startWood, hay: 0, peat: 0 },
  ...{ clay: 0, tar: 0, hide: 0, wool: 0, fish: 0 },
});
// The body of pawn id, idle indoors, its stride and its place beside the others drawn from `rand`.
const newAgent = (id: number, rand: () => number) =>
  formed('agent', {
    id,
    x: 0,
    y: 0,
    path: null,
    seg: 0,
    journey: null,
    job: null,
    inside: true,
    hand: null,
    face: 1,
    stride: rand() * 6,
    ox: (rand() - 0.5) * 2 * PAWN_OFFSET.x,
    oy: (rand() - 0.5) * 2 * PAWN_OFFSET.y,
    idleUntil: 0,
    talk: null,
    occasion: null,
  });
function makeHousehold(R: State | Kit, id: number, f: Farmstead, members: number[], holder: number) {
  const hh = formed('household', {
    id,
    farmstead: f.id,
    members: [...members],
    holder,
    grain: { barley: ECON.startGrain },
    whetstone: null, // the whetstone in use, {kind, grade, made} (VB-743, sim/whetstone)
    whetstones: {}, // the spare whetstones by kind (VB-743; sim/stores)
    grindstone: null, // the grindstone (VB-743, sim/whetstone)
    quern: null, // the hand quern (VB-009, sim/quern); a household of the scenario's start is given one there
    stone: {}, // the stone heap by rock (VB-332, VB-733; sim/stores)
    ore: {}, // the ore heap by kind (VB-736; sim/stores)
    metal: {}, // the metal by kind (Kim, 21 Dec 2026; sim/stores)
    ledger: [],
    totals: [],
    hungryDays: 0,
    seedSeason: -1,
    hunger: 0,
    cold: 0,
    coldLog: [],
    dissolved: false,
    herds: [],
    goods: startGoods(),
    haySpoilt: 0,
    boat: null,
    tarPit: null, // the household's tar pit (sim/tar; VB-301)
    carts: [],
    cartMiss: 0, // carts, cartMiss: sim/carts; rack, boat: VB-300 (sim/drying)
    larder: [],
    fresh: [],
    aleSour: 0, // the souring ale's tally (sim/stores spoilAle)
    aleTried: null, // the day an ale evening was last tried in vain (sim/venues)
    poured: [],
    manure: 0,
    spoilt: 0,
  });
  if (R.liveHouseholds) R.liveHouseholds.push(id);
  f.household = id;
  f.line = holder;
  noteLine(R, f);
  for (const m of members) R.pawns[m].household = id;
  Graph.made(R, hh, f.village);
  Crowding.founded(R, hh);
  if (f.fence) for (const s of f.fence) s.owner.id = id;
  return hh;
}
// @state pawn.household @cache, pawn.servant, household.members @cache: membership and service, written only here, as caches of the membership graph
//   (sim/graph): each move writes its edge with them (VB-043).
// The pawns whose role a handover may have changed (VB-1369): joins, leaves, service, holder changes and retirement note them while a
// tracking runs (trackRoles), so that a death or retirement refreshes those and no others.
let roleTouched: Set<number> | null = null;
function noteRoles(id: number | null | undefined) {
  if (roleTouched !== null && id !== null && id !== undefined) roleTouched.add(id);
}
function trackRoles(st: State, ids: number[], fn: () => void) {
  if (roleTouched !== null) return fn(); // nested: the outer one refreshes
  roleTouched = new Set(ids);
  try {
    fn();
    return roleTouched;
  } finally {
    roleTouched = null;
  }
}
function joinHousehold(R: State | Kit, hh: Household, id: number, servant = R.pawns[id].servant) {
  noteRoles(id);
  if (!hh.members.includes(id)) {
    hh.members.push(id);
    Graph.link(R, id, hh.id, 'resides');
    Crowding.moved(R, hh, 1);
  }
  if (R.pawns[id].age < AGES.adult) notePeopleCheck(R, hh); // a minor may be all a household has
  R.pawns[id].household = hh.id;
  setServant(R, id, servant);
  if (R.agents && R.living) nameMinder(R, id); // a dependant joining a household is in the charge of its keeper (VB-1693)
}
// Death keeps the last household and service on the historical person record.
function leaveHousehold(st: State, id: number, historical = false) {
  noteRoles(id);
  const p = st.pawns[id],
    hh = p.household !== null ? st.households[p.household] : null;
  if (hh) {
    const had = hh.members.length;
    hh.members = hh.members.filter((m) => m !== id);
    Crowding.moved(st, hh, hh.members.length - had);
    notePeopleCheck(st, hh);
    Graph.leave(st, id, hh.id, !historical);
  }
  if (!historical) p.household = null;
  if (st.agents && st.living) passCharges(st, id); // its charges pass (VB-1693)
}
function clearMembers(st: State, hh: Household) {
  for (const m of hh.members) noteRoles(m);
  Crowding.moved(st, hh, -hh.members.length);
  if (st.edges) Graph.end(st, Graph.liveTo(st, 'resides', hh.id)); // kept on their records (VB-043)
  hh.members = [];
} // an empty household is skipped by the check, so it is not noted
// @state pawn.servedSince: the game hour a pawn entered service (null outside it), kept with pawn.servant (VB-634).
function setServant(st: State | Kit, id: number, servant: boolean) {
  noteRoles(id);
  const p = st.pawns[id];
  if (servant && !p.servant) Graph.link(st, id, p.household, 'service');
  else if (!servant && p.servant && st.edges) Graph.end(st, Graph.liveFrom(st, 'service', id), true);
  if (servant && !p.servant) p.servedSince = st.t || 0;
  else if (!servant) p.servedSince = null;
  p.servant = servant;
}
function settlementIdOf(st: State, p: Pawn) {
  const hh = p.household !== null ? st.households[p.household] : null;
  if (!hh) return null;
  return st.farmsteads[hh.farmstead].village;
}
const kinNear = (st: State, id: number) => {
  const p = st.pawns[id],
    out = new Set<number>();
  if (p.father !== null) out.add(p.father);
  if (p.mother !== null) out.add(p.mother);
  for (const c of childrenOf(st, id)) out.add(c);
  for (const s of siblingsOf(st, id)) out.add(s);
  const sp = spouseOf(st, id);
  if (sp !== null) out.add(sp);
  return [...out];
};
// Indexes over the records, built on first use and caught up with new pawns, unions, households and farmsteads on each read (records are
// only appended); the places that end a union, change a holder or set a farm's line call noteUnionEnd, noteHolder and noteLine.
// @state st.idx: {children: Map of pawn id to child ids, spouse: Map of pawn id to current spouse id, holds: Map of pawn id to the ids of
//   households it holds, lines: Map of pawn id to the ids of farmsteads whose line it is or was (VB-224), union: Map of pawn id to active
//   union id, widowed: Set of pawn ids with an ended union; seen: counts of pawns, unions, households and farmsteads already indexed};
//   derived from the records, see sim/records; null until its first use; derived, not saved (`sim/saves` DERIVED)
function index(st: State) {
  if (!st.idx)
    st.idx = {
      children: new Map(),
      spouse: new Map(),
      union: new Map(),
      widowed: new Set(),
      spouses: new Map(),
      holds: new Map(),
      lines: new Map(),
      np: 0,
      nu: 0,
      nh: 0,
      nf: 0,
    };
  const x = st.idx;
  for (; x.np < st.pawns.length; x.np++) {
    const p = st.pawns[x.np];
    for (const parent of p.father === p.mother ? [p.father] : [p.father, p.mother]) {
      if (parent === null) continue;
      const l = x.children.get(parent);
      if (l) l.push(p.id);
      else x.children.set(parent, [p.id]);
    }
  }
  for (; x.nu < st.unions.length; x.nu++) {
    const u = st.unions[x.nu];
    for (const [i, j] of [
      [u.a, u.b],
      [u.b, u.a],
    ]) {
      const l = x.spouses.get(i);
      if (l) l.push(j);
      else x.spouses.set(i, [j]);
    }
    if (u.end !== null) {
      x.widowed.add(u.a);
      x.widowed.add(u.b);
    }
    if (u.end === null && u.start <= st.t) {
      if (!x.spouse.has(u.a)) {
        x.spouse.set(u.a, u.b);
        x.union.set(u.a, u.id);
      }
      if (!x.spouse.has(u.b)) {
        x.spouse.set(u.b, u.a);
        x.union.set(u.b, u.id);
      }
    }
  }
  while (x.nh < st.households.length) addHolder(x, st.households[x.nh++]);
  while (x.nf < st.farmsteads.length) addLine(x, st.farmsteads[x.nf++]);
  return x;
}
function noteHolder(st: State, hh: Household) {
  if (roleTouched !== null) {
    noteRoles(hh.holder);
    for (const m of hh.members) noteRoles(m);
  }
  Graph.single(st, 'holder', hh.id, hh.holder);
  if (st.idx && hh.id < st.idx.nh) addHolder(st.idx, hh);
} // households not yet indexed are added by index()
// The index's lists by holder and by line (index, st.idx).
type Lists = { holds: Map<number, number[]>; lines: Map<number, number[]> };
function addHolder(x: Lists, hh: Household) {
  if (hh.holder === null || hh.holder === undefined) return;
  addTo(x.holds, hh.holder, hh.id);
}
// One sorted list of ids under a key, an id at most once (the holds and lines indexes).
function addTo(m: Map<number, number[]>, key: number, id: number) {
  const l = m.get(key);
  if (!l) m.set(key, [id]);
  else if (!l.includes(id)) {
    l.push(id);
    l.sort((a: number, b: number) => a - b);
  }
}
// A farm keeps an entry under every line it has had; householdsOfLine reads only those whose line is still that pawn.
function noteLine(st: State | Kit, f: Farmstead) {
  Graph.single(st, 'line', f.id, f.line);
  if (st.idx && f.id < st.idx.nf) addLine(st.idx, f);
} // farmsteads not yet indexed are added by index()
function addLine(x: Lists, f: Farmstead) {
  if (f.line === null || f.line === undefined) return;
  addTo(x.lines, f.line, f.id);
}
// The ids of the live households whose farm's line is pawn `id`, or, on a farm with no line, whose holder it is: those whose direct
// heirs are its descendants (heirRanking's lineOf), in farmstead order, then holdings.
function householdsOfLine(st: State, id: number) {
  const x = index(st),
    out = [];
  for (const k of x.lines.get(id) || []) {
    const f = st.farmsteads[k];
    if (f.line !== id || f.household === null || f.household === undefined) continue;
    if (!st.households[f.household].dissolved) out.push(f.household);
  }
  for (const k of x.holds.get(id) || []) {
    const h = st.households[k],
      line = st.farmsteads[h.farmstead].line;
    if (!h.dissolved && h.holder === id && (line === null || line === undefined)) out.push(k);
  }
  return out;
}
function noteUnionEnd(st: State, u: Union) {
  Graph.unwed(st, u.a, u.b);
  const x = st.idx;
  if (!x) return;
  x.widowed.add(u.a);
  x.widowed.add(u.b);
  if (x.spouse.get(u.a) === u.b) {
    x.spouse.delete(u.a);
    x.union.delete(u.a);
  }
  if (x.spouse.get(u.b) === u.a) {
    x.spouse.delete(u.b);
    x.union.delete(u.b);
  }
}
const unionOf = (st: State, id: number) => {
  const uid = index(st).union.get(id);
  return uid === undefined ? null : st.unions[uid];
};
// Everyone pawn id has been married to, in order of marriage (an ended union too: affinity outlives death).
const spousesOf = (st: State, id: number) => index(st).spouses.get(id) || [];
const wasWidowed = (st: State, id: number) => index(st).widowed.has(id);
const holdingOf = (st: State, id: number) => {
  for (const k of index(st).holds.get(id) || []) {
    const h = st.households[k];
    if (!h.dissolved && h.holder === id) return h;
  }
  return null;
};
const isHolder = (st: State, id: number) => holdingOf(st, id) !== null;
// The household pawn `id` lives in and heads, or null (a dead pawn, or a party to an offer that is no pawn, heads none); farmerOf: the
// same where it has a farm. holdingOf is wider: a household it holds, though it may live in another.
function headedBy(st: State, id: number | OfferSide): Household | null {
  const p = typeof id === 'number' ? st.pawns[id] : undefined,
    hh = p && p.alive && p.household !== null ? st.households[p.household] : null;
  return hh && !hh.dissolved && hh.holder === id ? hh : null;
}
const farmerOf = (st: State, id: number | OfferSide) => {
  const hh = headedBy(st, id);
  return hh && hh.farmstead !== null ? hh : null;
};
// Who speaks for pawn id in a match (design.md, Marriage as a negotiation: Who negotiates; VB-293): the holder of its household when it
// lives there as a son or daughter of the house (a child of the holder, of the holder's spouse or of the holder's parent, not in service,
// and not the holder); otherwise the pawn itself. O(1): the holder, its spouse and its two parents.
// One who grew up in the house is a son or daughter of it, whoever the parents were (VB-2444).
// Under the custom `matchBy` (VB-826) 'couple' in the pawn's village every pawn speaks for itself.
// Whether pawn id has lived in household hh since before it was of age: a stepchild, a niece, an orphan taken in (VB-2444). By its live
// edge of residence, so one who moved out grown and came back is a guest.
const grewUpIn = (st: State, id: number, hh: number) =>
  Graph.liveFrom(st, 'resides', id).some((k) => {
    const e = st.edges![k];
    return e.to === hh && e.since < st.pawns[id].born + AGES.adult * YEAR;
  });
const matchByOf = (st: State, p: Pawn) => inForce(st, 'matchBy', settlementIdOf(st, p));
function spokesmanOf(st: State, id: number) {
  const p = st.pawns[id];
  if (p.household === null || p.servant) return id;
  if (matchByOf(st, p) === 'couple') return id;
  const hh = st.households[p.household],
    h = hh.holder;
  if (hh.dissolved || h === null || h === id) return id;
  const hp = st.pawns[h],
    sp = spouseOf(st, h),
    of = (q: number | null) => q !== null && (q === h || q === sp || q === hp.father || q === hp.mother);
  return of(p.father) || of(p.mother) || grewUpIn(st, id, hh.id) ? h : id;
}
// Every custom in force at a settlement, by key (one object a call: for the readers that read several at once).
const practice = (st: State, settlementId: number | null) => {
  const out: Record<string, ReturnType<typeof inForce>> = {};
  for (const d of Customs.DIMS) out[d.key] = inForce(st, d.key, settlementId);
  return out;
};
const farmPractice = (st: State, f: Farmstead) => practice(st, f.village);
// An event of pawn id in its own words: one event on the record, and its position on the pawn (VB-199). With `false` for ev another
// call records the happening, and this is the pawn's own telling of it (`self`), which only the pawn's life reads.
function personEvent(st: State, id: number, kind: string, text: string, ev: Record<string, unknown> | false = {}) {
  record(
    st,
    ev
      ? { kind, pawn: id, text, ...ev }
      : { kind, pawn: id, text, village: settlementIdOf(st, st.pawns[id]), self: true },
  );
  st.pawns[id].events.push(st.record.length - 1);
}
const age = (st: State, p: Pawn, t = st.t) => Math.floor((t - p.born) / YEAR);
VB.counter(
  'childMinded',
  'Times one about to leave home weighed what its going costs the dependants it would leave with no keeper at home (a day ' +
    'without water each) against what the going brings them, and stayed: a lodger at a site, a carrier, a fetcher or hauler of ' +
    'a gift, a suitor (sim/records leaves; VB-1602, VB-1693)',
);
VB.counter(
  'chargePassed',
  'Living pawns read to name or pass the charge of a dependant: a minder died, fell ill or left its household, or one with no ' +
    'keeper at home was named one beyond it (sim/records passCharges, minderFor; VB-1693)',
);
// The health pawn p loses a day: to its hunger now, and to a day a dependant is left with no keeper at home, nobody to give it its drink
// and its food (one reckoning, read by sim/hunger updateHealth and by leaveCost, VB-1693: what a minder's going costs its charge).
const frailOf = (st: State, p: Pawn) => {
  const a = age(st, p);
  return a < 5 || a >= 60 ? HEALTH.frail : 1;
};
const hungerLoss = (st: State, p: Pawn) => (p.hunger > 0 ? HEALTH.drain * p.hunger * p.hunger * frailOf(st, p) : 0);
const untendedLoss = (st: State, p: Pawn) => HEALTH.untended * frailOf(st, p);
// ---- a dependant's charge (VB-1693; design.md, Principles: Whoever cannot keep itself is someone's charge) ----
// A dependant: a living child under AGES.child (7, sim/ages), who cannot see to its own food and drink, or a pawn ill in bed
// (pawn.ill, sim/deaths). A keeper: living, of 7 or over, not ill. Every dependant has a named minder, a keeper: by custom its mother,
// else its father, if they keep and live in its household; else its household's eldest keeper; with none, its nearest kin that keeps
// (a parent elsewhere, a grandparent, then a sibling), else the eldest keeper of its village, else of the island.
const dependant = (st: State, p: Pawn) => p.died === null && (!atLeast(st, p, 'child') || p.ill !== undefined);
const keeps = (st: State, q: Pawn) => q.died === null && q.ill === undefined && atLeast(st, q, 'child');
function minderFor(st: State, id: number) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household],
    ok = (q: number | null | undefined): q is number =>
      q !== null && q !== undefined && q !== id && keeps(st, st.pawns[q]);
  if (hh) {
    for (const q of [p.mother, p.father]) if (ok(q) && hh.members.includes(q)) return q;
    let best = null;
    for (const m of hh.members) if (ok(m) && (best === null || st.pawns[m].born < st.pawns[best].born)) best = m;
    if (best !== null) return best;
  }
  const kin = [p.mother, p.father];
  for (const q of [p.mother, p.father]) if (q !== null) kin.push(st.pawns[q].mother, st.pawns[q].father);
  for (const q of [p.mother, p.father]) if (q !== null) kin.push(...childrenOf(st, q));
  for (const q of kin) if (ok(q)) return q;
  const v = settlementIdOf(st, p);
  let best = null,
    near = false;
  for (const q of st.living ?? []) {
    VB.count.chargePassed++;
    if (!ok(q)) continue;
    const here = v !== null && settlementIdOf(st, st.pawns[q]) === v;
    if (best === null || (here && !near) || (here === near && st.pawns[q].born < st.pawns[best].born)) {
      best = q;
      near = here;
    }
  }
  return best;
}
// @state pawn.minder: the id of the keeper in whose charge a dependant is (VB-1693), named by minderFor when it becomes one (born or
//   joining a household: joinHousehold; falling ill: on 'fellIll'), and passed at once when its minder dies, falls ill or leaves its
//   household (passCharges); null with no keeper on the island. Read only while the pawn is a dependant: one grown or recovered keeps
//   the last it had. The invariant: every dependant has a living minder (tests/lib/invariants.js).
function nameMinder(st: State, id: number) {
  const p = st.pawns[id];
  if (dependant(st, p)) p.minder = minderFor(st, id);
}
// The charges of pawn id pass (Nothing is left to no one): each dependant whose minder it is gets a new one by custom, if id no longer
// keeps, or has left the dependant's household while that household has a keeper.
function passCharges(st: State, id: number) {
  const m = st.pawns[id];
  for (const d of st.living ?? []) {
    VB.count.chargePassed++;
    const p = st.pawns[d];
    if (p.minder !== id || d === id || !dependant(st, p)) continue;
    if (!keeps(st, m) || m.household !== p.household) nameMinder(st, d);
  }
}
// Every dependant with no minder that keeps named, at the seeding and at a save's loading (a save from before VB-1693 has none).
function nameAll(st: State) {
  for (const p of st.pawns) {
    const m = p.minder;
    if (dependant(st, p) && !(m !== undefined && m !== null && m >= 0 && keeps(st, st.pawns[m]))) nameMinder(st, p.id);
  }
}
M_sim_events.on('fellIll', 'sim/records', (st: State, d) => {
  if (st.pawns[d.pawn] === undefined) return;
  nameMinder(st, d.pawn);
  passCharges(st, d.pawn);
});
// The health a day that pawn id's going away from home costs the dependants of its household it would leave at home with no keeper
// there (untendedLoss), 0 when another keeper stays or it is away already. A minder may leave: the
// one who goes weighs this against what its going brings them (leaves), never a verb's check (VB-1693, replacing VB-1602's ban).
function leaveCost(st: State, id: number) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household];
  if (!hh || hh.dissolved || !p.alive || !st.agents[id] || st.agents[id].away !== undefined || !keeps(st, p)) return 0;
  let cost = 0;
  for (const m of hh.members) {
    const q = st.pawns[m];
    if (m === id || !q.alive || !st.agents[m] || st.agents[m].away !== undefined) continue;
    if (keeps(st, q)) return 0;
    cost += untendedLoss(st, q);
  }
  return cost;
}
// Whether pawn id, weighing its going, goes: what it costs the dependants it would leave (leaveCost, health a day) is no more than
// `worth`, what its going brings them (health a day, reckoned the same way; 0 for a going that brings them nothing).
function leaves(st: State, id: number, worth = 0) {
  if (leaveCost(st, id) <= worth) return true;
  VB.count.childMinded++;
  return false;
}
const birthYear = (p: Pawn) => Math.floor(p.born / YEAR) + 1;
const fullName = (p: Pawn) => `${p.given} ${p.patronym}`;
function spouseOf(st: State, id: number, t = st.t) {
  if (t === st.t) {
    const sp = index(st).spouse.get(id);
    return sp === undefined ? null : sp;
  }
  const u = st.unions.find((u) => (u.a === id || u.b === id) && u.start <= t && (u.end === null || u.end > t));
  return u ? (u.a === id ? u.b : u.a) : null;
}
const childrenOf = (st: State, id: number) => [...(index(st).children.get(id) || [])];
// The ancestors of `ids`, one to `generations` up (VB-224); each is reached first at its nearest generation, and walked from there.
function ancestorsOf(st: State, ids: number[], generations: number) {
  const out = new Set<number>();
  for (let up = 0, gen = ids; up < generations && gen.length; up++) {
    const next: number[] = [];
    for (const id of gen)
      for (const q of [st.pawns[id].father, st.pawns[id].mother])
        if (q !== null && !out.has(q)) {
          out.add(q);
          next.push(q);
        }
    gen = next;
  }
  return out;
}
const siblingsOf = (st: State, id: number) => {
  const p = st.pawns[id];
  if (p.father === null && p.mother === null) return [];
  const ids = new Set([
    ...(p.father !== null ? childrenOf(st, p.father) : []),
    ...(p.mother !== null ? childrenOf(st, p.mother) : []),
  ]);
  ids.delete(id);
  return [...ids].sort((a, b) => a - b);
};
// Malécot's kinship coefficient: probability that genes drawn at random from a and b are identical by descent.
function kinship(st: State, a: number | null, b: number | null, memo = new Map<string, number>()): number {
  if (a === null || b === null) return 0;
  const k = a < b ? a + ':' + b : b + ':' + a,
    hit = memo.get(k);
  if (hit !== undefined) return hit;
  let v: number;
  const pa = st.pawns[a],
    pb = st.pawns[b];
  if (a === b) v = 0.5 * (1 + kinship(st, pa.father, pa.mother, memo));
  else {
    const young = pa.born > pb.born ? pa : pb,
      other = young === pa ? b : a;
    v =
      young.father === null && young.mother === null
        ? 0
        : 0.5 * (kinship(st, young.father, other, memo) + kinship(st, young.mother, other, memo));
  }
  memo.set(k, v);
  return v;
}
// Civil degree of kin: for each common ancestor add the generations up from each person; the smallest sum.
// 0 for a direct line, Infinity when no common ancestor is on record.
function kinDegree(st: State, a: number, b: number) {
  if (a === b) return 0;
  const up = (id: number) => {
    // ancestor id -> fewest generations up from id, id itself 0
    const m = new Map([[id, 0]]);
    let front = [id];
    for (let g = 1; front.length; g++) {
      const next = [];
      for (const x of front)
        for (const q of [st.pawns[x].father, st.pawns[x].mother])
          if (q !== null && !m.has(q)) {
            m.set(q, g);
            next.push(q);
          }
      front = next;
    }
    return m;
  };
  const ua = up(a),
    ub = up(b);
  let best = Infinity;
  for (const [id, ga] of ua) {
    const gb = ub.get(id);
    if (gb === undefined) continue;
    if (ga === 0 || gb === 0) return 0;
    best = Math.min(best, ga + gb);
  }
  return best;
}
const villageOf = (st: State, p: Pawn) => {
  if (p.household === null) throw new Error(`pawn ${p.id} has no household`);
  return st.farmsteads[st.households[p.household].farmstead].village;
};
// The live households of village v's farms, in its farms' order.
function householdsIn(st: State, v: Village) {
  const out = [];
  for (const id of v.farmsteads) {
    const f = st.farmsteads[id],
      hh = f.household === null ? null : st.households[f.household];
    if (hh && !hh.dissolved) out.push(hh);
  }
  return out;
}
// Whether village v holds a meeting (Kim, 10 Dec 2026: no village meeting until it has two households; a lone settler's 'meeting'
// had no quorum, 0 of 1 voice): read by the meeting's call to the green (sim/occasions) and the meeting itself (sim/meetings).
const MEETING_HOUSEHOLDS = 2;
const meets = (st: State, v: Village) => householdsIn(st, v).length >= MEETING_HOUSEHOLDS;
// The living pawns of settlement sid (a village and its households), in id order.
function membersOf(st: State, sid: number | null) {
  const out: Pawn[] = [];
  for (const id of st.liveHouseholds ?? []) {
    const hh = st.households[id];
    if (st.farmsteads[hh.farmstead].village === sid)
      for (const m of hh.members) {
        const p = st.pawns[m];
        if (p.alive && p.household === hh.id) out.push(p);
      }
  }
  return out.sort((a, b) => a.id - b.id);
}
// How much p's voice counts at the meeting of settlement s, by its practice of the custom "voice": 0 or 1.
function voiceOf(st: State, p: Pawn, s: { id: number }) {
  if (!p.alive || !ofAge(st, p)) return 0;
  const v = inForce(st, 'voice', s.id);
  if (v === 'adults') return 1;
  const holder = isHolder(st, p.id);
  if (holder) return 1;
  if (v === 'heads') {
    const sp = spouseOf(st, p.id);
    return sp !== null && isHolder(st, sp) ? 1 : 0;
  }
  return 0;
}
// Lookups on the register, for the commands' checks (VB-228): whether id is a living pawn, and why it is not, or null; whether id is a live
// household.
const isLiving = (st: State, id: number) => !!st.pawns[id] && st.pawns[id].died === null && !!st.agents[id];
const notLivingWhy = (st: State, id: number) => (isLiving(st, id) ? null : `pawn ${id} is not a living pawn`);
const home = (st: State, id: number) => Number.isInteger(id) && st.households[id] && !st.households[id].dissolved;
// Lookups on a pawn against its controller (pawn.control; sim/controller writes it, VB-1745): the planner's sites ask these two
// (docs/review-life.md, section 2). commanded: a command of its controller's is queued or under way for the pawn, so nothing else moves
// it. unplanned: that, or its automatic behaviour is off, so the planner gives it no work.
const commanded = (st: State, id: number) => {
  const c = st.pawns[id] && st.pawns[id].control; // its controller (sim/controller, VB-1745), any pawn's
  return !!c && c.queue.length > 0;
};
const unplanned = (st: State, id: number) => {
  const c = st.pawns[id] && st.pawns[id].control;
  return !!c && (c.queue.length > 0 || !c.auto);
};
// played: it has a controller at all, automatic or not: its Decisions, and its own wedding and move among them, wait for that
// controller (Kim, 25 Dec 2026), whatever its automatic behaviour does with its days.
const played = (st: State, id: number | null) => id !== null && !!st.pawns[id].control;
// Why a command's actor names no settlement, or null
const noSettlementWhy = (st: State, c: { actor?: { settlement: number } | null }) =>
  c.actor && st.cenv && st.cenv.settlements[c.actor.settlement]
    ? null
    : `there is no settlement ${c.actor && c.actor.settlement}`;
VB.migration(50, nameAll); // a save from before the charge names every dependant's minder (VB-1693)
const X_PAGE = [
  'age',
  'birthYear',
  'fullName',
  'spouseOf',
  'childrenOf',
  'siblingsOf',
  'spousesOf',
  'kinship',
  'kinDegree',
  'villageOf',
  'practice',
  'farmPractice',
  'isHolder',
  'holdingOf',
  'settlementIdOf',
  'membersOf',
  'voiceOf',
] as const;
// The grown who want a farm and have none in prospect, in id order
// @asks st.demand: written by sim/heirs and the claims, which load after most who ask
const landless = (st: State): readonly number[] => st.demand ?? [];
export {
  landless,
  X_PAGE as PAGE,
  newAgent,
  noSettlementWhy,
  commanded,
  unplanned,
  played,
  isLiving,
  notLivingWhy,
  home,
  rebuildLiving,
  notePeopleCheck,
  takePeopleCheck,
  noteDeath,
  noteDissolved,
  person,
  marry,
  nameKit,
  makeHousehold,
  joinHousehold,
  leaveHousehold,
  clearMembers,
  setServant,
  personEvent,
  log,
  record,
  startFold,
  foldHistory,
  lifeEvent,
  atHousehold,
  atFarm,
  age,
  leaveCost,
  leaves,
  nameAll,
  dependant,
  frailOf,
  hungerLoss,
  untendedLoss,
  keeps,
  birthYear,
  fullName,
  spouseOf,
  childrenOf,
  siblingsOf,
  kinship,
  kinDegree,
  kinNear,
  villageOf,
  householdsIn,
  meets,
  MEETING_HOUSEHOLDS,
  settlementIdOf,
  isHolder,
  headedBy,
  farmerOf,
  membersOf,
  voiceOf,
  holdingOf,
  noteHolder,
  trackRoles,
  noteRoles,
  noteUnionEnd,
  unionOf,
  wasWidowed,
  spousesOf,
  index,
  practice,
  farmPractice,
  noteLine,
  householdsOfLine,
  ancestorsOf,
  spokesmanOf,
  matchByOf,
};
