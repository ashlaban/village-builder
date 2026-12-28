// @sys sim/gathering [agency]: the gathering (VB-294; design.md, The gathering): at its autumn meeting a village with a green offers to host and every
import type {
  State,
  Household,
  Farmstead,
  Village,
  Pawn,
  Settlement,
  Claim,
  GatheringBy,
  HouseholdGathering,
  VerbArgs,
} from '../types.ts';
import * as VB from '../vb.ts';
import { villageRegard } from './regard.ts';
import { wordOf } from './goods.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as Customs from './customs.ts';
import { GATHERING, TRAVEL, YEAR, SEASON_DAYS, DAY, WORK, HEALTH, BREW, cal } from './rules.ts';
import { on, emit } from './events.ts';
import { issue, register } from './commands.ts';
import * as Questions from './questions.ts';
import { next as rnd } from './rng.ts';
import { unplanned, fullName, notLivingWhy, log, practice } from './records.ts';
import { freeToWed } from './unwed.ts';
import { hoursBetween, withinDay } from './villagehours.ts';
import * as Traits from './traits.ts';
import { book, opinionOf, recordsOf, balancesOf } from './relations.ts';
import * as Disputes from './disputes.ts';
import * as Territory from './territory.ts';
import * as Stores from './stores.ts';
import { kinHouseholds } from './exchange.ts';
import * as Green from './green.ts';
import { stayOf } from './pose.ts';
import { pourAle } from './feast.ts';
import { call, onEnd, VILLAGE_STEPS } from './occasions.ts';
import type { Gathered } from '../types.ts';
import type { VillageGathering } from '../types.ts';
import { atLeast, ofAge } from './ages.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    gatheringEnds: { host: number; present: number[]; ale: number };
    gatheringSetOut: { pawn: number; household: number | null; until: number };
  }
}
// The village fields this module owns, declared beside their code (the shared record is src/types.ts's Village; TypeScript merges them).
declare module '../types.ts' {
  interface Village {
    gathering?: VillageGathering | null;
  }
}
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    gathered: Gathered | null;
  }
}
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    gathering?: HouseholdGathering;
  }
}
//   village ranks the hosts it would walk to, by effective hours; once all have met, each goes to one gathering that stands (three villages
//   or more, the host among them, lodged by its farms); the district is the villages of one gathering, read from the choice; going there (VB-295): each
//   household's plan of who goes and who
//   stays (the verbs goGathering and stayHome), the lodging of those who come from beyond two hours' walk, their packing the day before,
//   the three days on the host's green (occasions of kind 'gathering') and the ale its holders pour there
// @state village.gathering: null or absent (no choice made yet), else {chosen (the year of the meeting's last choice), by ('meeting' |
//   'asLastYear' | 'nothing'), hosting (the village offers to host that year's gathering), prefs[] (village ids of the hosts it would go to,
//   best first, each with a green and within a day's walk), year (the year of the winter the village's gathering is for), host (the village
//   whose gathering it attends that winter, or null for none; its own id when it hosts one that stands), ale (barrels its holders poured at
//   the gathering it hosted that winter, written at the end of each of its days), cases and matches (the border cases decided and the
//   matches made at the gathering it hosted that winter: 0 until the gathering hears them, VB-297 and VB-298; read by its report)}.
//   The meeting's verb `gathering` writes chosen, by, hosting and prefs (setGathering); the evening's settling writes year, host, ale,
//   cases and matches (settleGatherings); between the two, year and host are last year's.
// @notstock village.gathering: choices of the village's meeting (a decision, not an amount)
// @state household.gathering: absent, or {year (the winter it is for), planned (its head has planned it), go[] (pawn ids of its members who
//   mean to go, in the order they chose), packed (the goers are lodged, and the choice is made), beds[] ([pawn, host household, in the barn] for each
//   goer lodged in the host village, from the
//   lodging until it packs)}: written by the verbs goGathering and stayHome (setGoing), the lodging and the packing, all here
// @notstock household.gathering: a household's plan of who goes to the gathering (a decision, not an amount; VB-295)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/gathering', {
  gathering: { group: 'custom' }, // the villages that go to a host's gathering this winter (VB-294)
  gatheringHeld: { group: 'custom' }, // who was at a host's gathering on its last day, and the ale poured (VB-295)
});

const G = GATHERING;
// The gathering a village goes to this winter, while it is on or ahead (ahead, below).
type Ahead = { host: number; year: number; start: number; end: number; pack: number; days: number };
// A guest to lodge: the pawn, its household and the household's plan.
type Guest = [number, Household, HouseholdGathering];
// Who may make a village's choice (the verb's check).
const BY: readonly unknown[] = ['meeting', 'nothing', 'asLastYear'];

const choiceOf = (st: State, vid: number) => st.villages[vid].gathering || null;
const farmsOf = (st: State, v: Village) => Green.houses(st, v).length; // occupied farms: a household each
// A village that can host: one with a green and people on its farms.
const canHost = (st: State, v: Village) => !!v.green && farmsOf(st, v) > 0;
// The host village h's gathering last winter: was it held (h attended its own), and the ale poured at it.
function lastOf(st: State, h: number, year: number) {
  const g = choiceOf(st, h);
  return g && g.year === year - 1 && g.host === h ? g : null;
}
VB.counter(
  'gatherDisposition',
  "Counterparts of a village's holders read for the pull between villages, at its meeting (sim/gathering, VB-294)",
);
// ---- a village's choice, at its meeting (sim/meetings, villageMeeting) ----
// The pull of each other village on village v's holders, read from what they hold now (design.md, The gathering, Disposition between
// villages; never stored): each holder's opinion of the holders of another village among those it knows (its ties, the memories it holds,
// its goodwill balances: each capped), summed by village and divided by v's holders, so -1 to 1. A Map of village id to it.
function dispositions(st: State, v: Village, holders: number[]) {
  const sum = new Map<number, number>(),
    seen = new Set<number>();
  for (const a of holders) {
    const pa = st.pawns[a];
    seen.clear();
    for (const m of [pa.ties, recordsOf(st, a), balancesOf(st, a)])
      if (m)
        for (const b of m.keys()) {
          if (seen.has(b)) continue;
          seen.add(b);
          VB.count.gatherDisposition++;
          const q = st.pawns[b];
          if (!q.alive || q.household === null) continue;
          const hh = st.households[q.household];
          if (hh.holder !== b) continue;
          const u = st.farmsteads[hh.farmstead].village;
          if (u === v.id) continue;
          sum.set(u, (sum.get(u) || 0) + opinionOf(st, a, b));
        }
  }
  const out = new Map<number, number>();
  for (const [u, s] of sum) out.set(u, Math.max(-1, Math.min(1, s / holders.length)));
  return out;
}
VB.counter(
  'gatherKin',
  "Kin households read for a village's choice of gathering, at its meeting (sim/gathering, VB-294)",
);
// The households of kin of v's households (sim/exchange's kinHouseholds: parents, children, siblings) in other villages, counted by the
// host those villages went to last winter. A Map of host id to the count.
function kinByHost(st: State, v: Village, households: Household[], year: number) {
  const out = new Map<number, number>(),
    seen = new Set<number>();
  for (const hh of households)
    for (const k of kinHouseholds(st, hh)) {
      VB.count.gatherKin++;
      if (seen.has(k)) continue;
      seen.add(k);
      const u = st.farmsteads[st.households[k].farmstead].village,
        g = choiceOf(st, u);
      if (u === v.id || !g || g.year !== year - 1 || g.host === null) continue;
      out.set(g.host, (out.get(g.host) || 0) + 1);
    }
  return out;
}
VB.counter(
  'gatherChoice',
  "Villages weighed as hosts by a village's choice of gathering, at its meeting (sim/gathering, VB-294)",
);
// Village v's effective hours to each village that can host within a day's walk (design.md, The gathering, How a village comes to host):
// the walk between the greens (its own 0), less GATHERING.kin for each household of kin in the villages that went there last winter (at
// most kinMax), less or plus up to `disposition` by the pull between the two villages, less `held` if it was held last winter, less up
// to aleMax for the ale its host poured there, less up to nameMax for the host village's name (sim/villagename).
// The hours added for customs that differ are not counted: opinion carries them (Kim, 12
// Nov; VB-520, chemistry's customs term). [[hours, host id]] of those under TRAVEL.dayWalk, fewest first, then by id. One read of v's
// row of st.villageHours (VB-286); no search.
function rank(st: State, v: Village, people: Pawn[]) {
  const year = cal(st.t).year,
    households: Household[] = [],
    holders: number[] = [];
  for (const p of people) {
    if (p.household === null) continue;
    const hh = st.households[p.household];
    if (hh.holder === p.id) {
      holders.push(p.id);
      households.push(hh);
    }
  }
  const disp = holders.length ? dispositions(st, v, holders) : new Map(),
    kin = kinByHost(st, v, households, year),
    out: [number, number][] = [];
  for (const h of st.villages) {
    VB.count.gatherChoice++;
    if (!withinDay(st, v.id, h.id) || !canHost(st, h)) continue;
    const last = lastOf(st, h.id, year);
    let e = hoursBetween(st, v.id, h.id);
    e -= Math.min(G.kinMax, G.kin * (kin.get(h.id) || 0));
    e -= G.disposition * (disp.get(h.id) || 0);
    if (last) e -= G.held + Math.min(G.aleMax, G.ale * (last.ale || 0));
    e -= Math.min(G.nameMax, G.name * villageRegard(h));
    if (e < TRAVEL.dayWalk) out.push([e, h.id]);
  }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
// The meeting's choice for the coming winter (a question of its own, made as the routines are: QUESTION_ARCHIVE.md, "VB-294"): with a
// quorum (`quorum`), the hosts it would go to, best first, and whether it offers to host, which it does when it has a green and would
// itself go to none but its own; without one, its culture's practice for a meeting that did not decide: no gathering this winter
// ('nothing'), or last year's choice again ('asLastYear'). Set by the meeting's verb `gathering` (sim/commands); until the alderman
// (VB-314) the village's meeting is its actor, as for its routines.
function chooseGathering(st: State, s: Settlement, quorum: boolean, people: Pawn[]) {
  const v = st.villages[s.id];
  if (!v) return;
  let by: GatheringBy = 'meeting',
    prefs: number[] = [],
    hosting = false;
  if (quorum) {
    prefs = rank(st, v, people).map((x) => x[1]);
    hosting = prefs[0] === v.id;
  } else {
    by = Customs.practiceOf(Customs.cultureAt(st, s.id), 'noDecision') === 'asLastYear' ? 'asLastYear' : 'nothing';
    const g = choiceOf(st, v.id);
    if (by === 'asLastYear' && g) {
      prefs = g.prefs.filter((h) => withinDay(st, v.id, h) && canHost(st, st.villages[h]));
      hosting = g.hosting && canHost(st, v);
    }
  }
  // through its alderman (VB-2130); the villages settle this same evening, so with him away or none in office the meeting's word stands at once
  if (Questions.actFor(st, s.id, { verb: 'gathering', args: { hosting, prefs, by } }) !== true)
    setGathering(st, s.id, { hosting, prefs, by, village: s.id });
}
// Why a choice may not be village vid's, or null (the verb's check).
function choiceWhy(st: State, vid: number, a: VerbArgs['gathering'] | undefined) {
  if (!a || typeof a.hosting !== 'boolean' || !Array.isArray(a.prefs))
    return 'a choice is whether to host and a list of hosts';
  if (!BY.includes(a.by)) return `a choice cannot be made by ${a.by}`;
  if (a.hosting && !canHost(st, st.villages[vid])) return `village ${vid} cannot host`;
  if (new Set(a.prefs).size !== a.prefs.length) return 'a host is named twice';
  for (const h of a.prefs) {
    if (!Number.isInteger(h) || !st.villages[h]) return `there is no village ${h}`;
    if (!st.villages[h].green) return `village ${h} has no green`;
    if (!withinDay(st, vid, h)) return `village ${h} is beyond a day's walk`;
  }
  return null;
}
// The choice becomes village vid's (the verb's act; the one writer of chosen, by, hosting and prefs).
function setGathering(st: State, vid: number, a: VerbArgs['gathering']) {
  const v = st.villages[vid],
    was = v.gathering || { year: null, host: null, ale: 0 };
  v.gathering = { ...was, chosen: cal(st.t).year, by: a.by, hosting: a.hosting, prefs: [...a.prefs] };
}
VB.counter(
  'gatherSettle',
  'Hosts named and asked in the settling of the gatherings, once a year (sim/gathering, VB-294)',
);
// ---- the evening's settling, once every village has met (sim/meetings, culture step) ----
// Which villages go to which gathering this winter (design.md, The gathering; the rules of who comes and lodging): each village goes to its
// first host in the running (one that offered this year), and a host lodges GATHERING.lodge guests a farm, GATHERING.expect a household
// of each village beyond homeHours' walk, the nearest first; one it cannot lodge goes to its next host. A gathering stands when its host
// goes to its own and at least `least` villages do. While one does not, the smallest of those (between equals the host village with the
// poorer name, sim/villagename, then the fewer farms, then the higher id; Kim, 28 Dec 2026) is out of the
// running and its villages choose again, each its next host in the running: every village with a green offers and goes first to its own, so
// choosing again only once, among those that already stand, would leave every gathering empty (VB-294's decision). Writes every village's
// year and host; logs each gathering that stands at its host. Work: villages times the hosts each names, a round for each host put out of
// the running.
function settleGatherings(st: State) {
  const year = cal(st.t).year,
    vs = st.villages,
    prefs = new Map<number, number[]>(), // village id -> its hosts that offered, best first
    room = new Map<number, number>(); // host id in the running -> the guests it lodges
  for (const v of vs) {
    const g = choiceOf(st, v.id);
    if (!g || g.chosen !== year) continue;
    const list: number[] = [];
    for (const h of g.prefs) {
      VB.count.gatherSettle++;
      const hg = choiceOf(st, h);
      if (hg && hg.chosen === year && hg.hosting && hg.prefs[0] === h && canHost(st, vs[h])) list.push(h);
    }
    prefs.set(v.id, list);
    if (list[0] === v.id) room.set(v.id, G.lodge * farmsOf(st, vs[v.id]));
  }
  const goers = (v: number) => G.expect * farmsOf(st, vs[v]);
  // what keeps a host in the running beside the villages that come: its name, then its farms, then the lower id
  const weight = (h: number) => [villageRegard(vs[h]), farmsOf(st, vs[h]), -h];
  let at: Map<number, number>;
  for (;;) {
    const lists = new Map<number, number[]>();
    for (const [v, list] of prefs)
      lists.set(
        v,
        list.filter((h) => room.has(h)),
      );
    at = assign(st, lists, room, goers);
    const count = new Map<number, number>();
    for (const h of at.values()) count.set(h, (count.get(h) || 0) + 1);
    let out: number | null = null;
    for (const h of room.keys()) {
      const n = count.get(h) || 0;
      if (at.get(h) === h && n >= G.least) continue;
      if (out === null || givesWay([n, ...weight(h)], [count.get(out) || 0, ...weight(out)])) out = h;
    }
    if (out === null) break;
    room.delete(out);
  }
  const held = new Map<number, number[]>();
  for (const v of vs) {
    const g = choiceOf(st, v.id);
    if (!g) continue;
    const h = at.get(v.id) ?? null;
    g.year = year;
    g.host = h;
    g.ale = 0;
    g.cases = 0;
    g.matches = 0;
    if (h !== null) listAdd(held, h, v.id);
  }
  for (const [h, ids] of [...held].sort((a, b) => a[0] - b[0])) {
    const names = ids.filter((x: number) => x !== h).map((x: number) => vs[x].name);
    log(
      st,
      `${vs[h].name} hosts the gathering this winter: ${names.join(', ')} ${names.length === 1 ? 'goes' : 'go'} there.`,
      { kind: 'gathering', village: h, n: ids.length },
    );
  }
}
// Whether a gives way to b: the smaller at the first place where they differ.
function givesWay(a: number[], b: number[]) {
  const i = a.findIndex((x, k) => x !== b[k]);
  return i >= 0 && a[i] < b[i];
}
// x added to the list of key k in m, begun if it has none.
function listAdd(m: Map<number, number[]>, k: number, x: number) {
  const l = m.get(k);
  if (l) l.push(x);
  else m.set(k, [x]);
}
// Deferred acceptance: each village of `lists` asks its first host left; each host takes those that ask, nearest first, those within
// homeHours free and the others while their goers fit its room; a village turned away asks its next. Ends when none is turned away.
// A Map of village id to the host that took it (villages turned away by all are left out).
function assign(st: State, lists: Map<number, number[]>, room: Map<number, number>, goers: (v: number) => number) {
  const next = new Map<number, number>();
  for (const v of lists.keys()) next.set(v, 0);
  for (;;) {
    const asks = new Map<number, number[]>();
    for (const [v, list] of lists) {
      const i = next.get(v) ?? 0;
      if (i >= list.length) continue;
      listAdd(asks, list[i], v);
    }
    let turned = false;
    const at = new Map<number, number>();
    for (const [h, vsAsk] of asks) {
      vsAsk.sort((a, b) => hoursBetween(st, a, h) - hoursBetween(st, b, h) || a - b);
      let r = room.get(h) ?? 0;
      for (const v of vsAsk) {
        VB.count.gatherSettle++;
        const free = hoursBetween(st, v, h) <= G.homeHours;
        if (free || goers(v) <= r) {
          if (!free) r -= goers(v);
          at.set(v, h);
        } else {
          next.set(v, (next.get(v) ?? 0) + 1);
          turned = true;
        }
      }
    }
    if (!turned) return at;
  }
}
// ---- reads ----
// The district of host h (design.md, The gathering, The district): the villages whose gathering this winter, or the last, is h's, h first.
function district(st: State, h: number): number[] {
  const g = choiceOf(st, h);
  if (!g || g.host !== h) return [];
  const out = [h];
  for (const v of st.villages) {
    const x = choiceOf(st, v.id);
    if (v.id !== h && x && x.year === g.year && x.host === h) out.push(v.id);
  }
  return out;
}
// The gatherings of the latest winter settled: [{host, year, villages (its district)}], by host id.
function gatherings(st: State) {
  const out: { host: number; year: number | null; villages: number[] }[] = [];
  for (const v of st.villages) {
    const g = choiceOf(st, v.id);
    if (g && g.host === v.id) out.push({ host: v.id, year: g.year, villages: district(st, v.id) });
  }
  return out;
}
// When host h's gathering is held in the winter of `year`: [start, end) in game hours. The date is a key of GATHERING.dates, `harvest`
// (winter days 1 to 3, Decided 10 Nov) for every village today; VB-809 makes it the custom of the host's culture (`gatherDay`).
const dateOf = () => G.dates.harvest;
function whenHeld(st: State, h: number, year: number): [number, number] {
  const d = dateOf(),
    start = (year - 1) * YEAR + (d.season * SEASON_DAYS + d.from) * DAY;
  return [start, start + d.days * DAY];
}
// ---- going there (VB-295; design.md, The gathering: Going there, Who goes, Lodging) ----
// The gathering village vid goes to this winter while it is still on or ahead: {host, year, start, end (game hours of its days), pack
// (the day before, at the start of work: its goers set out), days}, else null.
function ahead(st: State, vid: number | null): Ahead | null {
  if (vid === null) return null;
  const g = choiceOf(st, vid),
    year = cal(st.t).year;
  if (!g || g.year !== year || g.host === null) return null;
  const [start, end] = whenHeld(st, g.host, year);
  return st.t < end ? { host: g.host, year, start, end, pack: start - DAY + WORK[0], days: (end - start) / DAY } : null;
}
const villageOf = (st: State, hh: Household) => (hh.farmstead === null ? null : st.farmsteads[hh.farmstead].village);
// Goers of village v sleep at home when it is the host or within GATHERING.homeHours' walk of it.
const sleepsHome = (st: State, v: number, h: number) => v === h || hoursBetween(st, v, h) <= G.homeHours;
const planFor = (hh: Household, year: number) => (hh.gathering && hh.gathering.year === year ? hh.gathering : null);
// The household's plan for the winter's gathering, begun empty if it has none for that year (written only here).
function planOf(hh: Household, year: number): HouseholdGathering {
  return planFor(hh, year) || (hh.gathering = { year, planned: false, packed: false, go: [], beds: [] });
}
// Whether one of household hh's adults (of age, sim/ages) stays at home, with `go` going and pawn `also` with them: the animals
// are tended and the fire kept (design.md, Who goes: never everyone).
function adultStays(st: State, hh: Household, go: number[], also: number | null) {
  for (const m of hh.members) {
    if (m === also || go.includes(m)) continue;
    const q = st.pawns[m];
    if (q.alive && ofAge(st, q)) return true;
  }
  return false;
}
// Why pawn id may not choose to go to its village's gathering this winter, or null (the verb goGathering's check, alike for any pawn):
// its household has a farm and its village a gathering still to pack for; it is old enough and not ill; it does not go already; an adult
// of its household stays; and a household that lodges in the host village sends GATHERING.goers at most.
function goWhy(st: State, id: number) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household];
  if (!hh || hh.dissolved || hh.farmstead === null) return `${fullName(p)} has no home to go out from`;
  const v = st.farmsteads[hh.farmstead].village,
    at = ahead(st, v);
  if (!at || st.t >= at.start) return `${fullName(p)}'s village has no gathering ahead to make ready for`;
  const plan = planFor(hh, at.year),
    go = plan ? plan.go : [];
  if (plan && plan.packed) return `${fullName(p)}'s household has packed for the gathering`;
  if (!atLeast(st, p, 'youth')) return `${fullName(p)} is too young to go`;
  if (p.health < HEALTH.riskBelow) return `${fullName(p)} is too ill to go`;
  if (go.includes(id)) return `${fullName(p)} goes already`;
  if (!adultStays(st, hh, go, id)) return 'an adult of the household stays with the animals and the fire';
  if (!sleepsHome(st, v, at.host) && go.length >= G.goers)
    return `a household lodged at the gathering sends ${G.goers} at most`;
  return null;
}
// Why pawn id may not choose to stay home, or null: it means to go, and its household has not packed yet.
function stayWhy(st: State, id: number) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household],
    at = hh ? ahead(st, villageOf(st, hh)) : null,
    plan = hh && at ? planFor(hh, at.year) : null;
  if (!plan || !plan.go.includes(id)) return `${fullName(p)} is not going to a gathering`;
  return plan.packed ? `${fullName(p)}'s household has packed for the gathering` : null;
}
// Pawn id goes (or stays home): its household's plan names it among the goers, or no more (the verbs' act).
function setGoing(st: State, id: number, go: boolean) {
  const hid = st.pawns[id].household,
    hh = hid === null ? null : st.households[hid],
    at = hh ? ahead(st, villageOf(st, hh)) : null;
  if (!hh || !at) throw new Error(`sim/gathering: pawn ${id} has no gathering ahead to go to or stay home from`);
  const plan = planOf(hh, at.year),
    i = plan.go.indexOf(id);
  if (go && i < 0) plan.go.push(id);
  if (!go && i >= 0) plan.go.splice(i, 1);
}
VB.counter(
  'gatherPlan',
  "Members read by a household's plan of who goes to the gathering, once a year (sim/gathering, VB-295)",
);
// The head plans who goes (design.md, Who goes), on its planning day between the meetings and the packing: the holder, its unmarried
// of marrying age (the eldest first), and by wish the others of youth (sim/ages) or more, at `wish` times (0.5 + sociability), each
// through the verb, whose check keeps an adult at home and the lodged to `goers`. A party to a border case goes too once such a case
// waits for the gathering (VB-297). The played pawn chooses for itself. Members of the household once.
function planGoing(st: State, hh: Household, at: Ahead) {
  const plan = planOf(hh, at.year);
  if (plan.planned) return;
  plan.planned = true;
  const unwed: number[] = [],
    wish: number[] = [];
  for (const m of hh.members) {
    VB.count.gatherPlan++;
    const q = st.pawns[m];
    if (!q.alive || m === hh.holder) continue;
    if (freeToWed(st, q)) unwed.push(m);
    else if (atLeast(st, q, 'youth') && rnd(st.rng.gathering) < G.wish * (0.5 + Traits.of(st, m, 'sociability')))
      wish.push(m);
  }
  unwed.sort((x, y) => st.pawns[x].born - st.pawns[y].born || x - y);
  const ids = hh.holder !== null && st.pawns[hh.holder].alive ? [hh.holder, ...unwed, ...wish] : [...unwed, ...wish];
  for (const id of ids) if (!unplanned(st, id)) issue(st, { actor: id, verb: 'goGathering', source: 'planner' });
}
VB.reviewStage({
  at: 130,
  owner: 'sim/gathering',
  note: 'who goes to the gathering',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id],
      at = hh.dissolved ? null : ahead(st, villageOf(st, hh));
    if (at && st.t < at.pack) planGoing(st, hh, at);
  },
});
// The households of village v with a farm.
function householdsOf(st: State, v: number) {
  const out: Household[] = [];
  for (const fid of st.villages[v].farmsteads) {
    const f = st.farmsteads[fid];
    if (f.household !== null && !st.households[f.household].dissolved) out.push(st.households[f.household]);
  }
  return out;
}
// Its goers still to go: living members of the household, in the order they chose.
const goersOf = (st: State, hh: Household, plan: HouseholdGathering) =>
  plan.go.filter((id: number) => st.pawns[id].alive && st.pawns[id].household === hh.id);
VB.counter('gatherLodge', 'Beds tried for the goers lodged at a gathering, once a year (sim/gathering, VB-295)');
// The lodging for host h's gathering (design.md, Lodging; Agreed, 10 Nov): each goer of a village beyond homeHours, the nearest villages
// first, gets a bed at a farm of the host village whose head will have it: with kin (its household's, sim/exchange kinHouseholds), else
// with a pawn it holds a goodwill balance with (its partner), in the house while its GATHERING.house beds last and then in the barn;
// else in a barn the host village gives (GATHERING.barn a farm), the farms in turn, and once the barns are full in the house beds kin left;
// the farm's GATHERING.lodge in all, the room the settling counted. One with no bed stays home: nobody sleeps outdoors.
// Writes each household's beds. Work: the goers, their kin households and counterparts (each capped), and the farms passed over.
function lodging(st: State, h: number, at: Ahead) {
  const room = new Map<number, [number, number]>();
  for (const hh of householdsOf(st, h)) room.set(hh.id, [G.house, G.barn]);
  const guests: Guest[] = [];
  for (const v of district(st, h).sort((a, b) => hoursBetween(st, a, h) - hoursBetween(st, b, h) || a - b)) {
    if (sleepsHome(st, v, h)) continue;
    for (const hh of householdsOf(st, v)) {
      const plan = planFor(hh, at.year);
      if (!plan) continue;
      plan.beds = [];
      for (const id of goersOf(st, hh, plan)) guests.push([id, hh, plan]);
    }
  }
  const bed = new Set<number>();
  const welcome = (hid: number, id: number) => {
    const head = st.households[hid].holder;
    return head !== null && st.pawns[head].alive && opinionOf(st, head, id) >= 0;
  };
  // a bed for guest g at household hid's farm: in the house first for kin and partners, the barn first for the others
  const place = (g: Guest, hid: number, house: boolean) => {
    VB.count.gatherLodge++;
    const r = room.get(hid);
    if (!r || !welcome(hid, g[0])) return false;
    const [a, b] = house ? [0, 1] : [1, 0],
      k = r[a] > 0 ? a : r[b] > 0 ? b : -1;
    if (k < 0) return false;
    r[k]--;
    const plan = g[2];
    plan.beds.push([g[0], hid, k === 1]);
    bed.add(g[0]);
    return true;
  };
  for (const g of guests) for (const k of kinHouseholds(st, g[1])) if (place(g, k, true)) break;
  for (const g of guests) {
    const m = balancesOf(st, g[0]);
    if (bed.has(g[0]) || !m) continue;
    for (const b of m.keys()) {
      const q = st.pawns[b];
      if (q.alive && q.household !== null && place(g, q.household, true)) break;
    }
  }
  const farms = [...room.keys()],
    full = (hid: number) => (room.get(hid) || [0, 0]).every((n) => n === 0);
  let i = 0;
  for (const g of guests) {
    if (bed.has(g[0])) continue;
    while (i < farms.length && full(farms[i])) i++;
    for (let k = i; k < farms.length; k++) if (place(g, farms[k], false)) break;
  }
  for (const [id] of guests) if (!bed.has(id)) setGoing(st, id, false); // no bed: it stays home
}
// The packing (the day before the gathering, from the start of work; sim/clock): at the first step every household not yet planned plans
// and the goers of each gathering are lodged, the choice made (packed); then a village a step, the farthest first, its lodged goers pack (provisions
// for the days
// away, from the household's grain above its seed, sim/journeys's pack) and walk to their beds, and one whose household cannot spare its
// pack stays home; at the last step each gathering's days are called on its host's green, for those who go from home and those lodged.
// The goods a household means to exchange are the fair's (VB-302): its dealer loads them as it sets out ('gatheringSetOut').
function packStep(st: State, n: number) {
  const year = cal(st.t).year,
    hosts = gatherings(st).filter((g) => g.year === year && st.t < whenHeld(st, g.host, year)[1]);
  if (!hosts.length) return;
  if (n === 0) {
    for (const g of hosts) {
      const at = surely(st, g.host);
      for (const v of g.villages) for (const hh of householdsOf(st, v)) planGoing(st, hh, at);
      lodging(st, g.host, at);
      for (const v of g.villages)
        for (const hh of householdsOf(st, v)) {
          const plan = planOf(hh, at.year);
          plan.packed = true;
        }
    }
    return;
  }
  const far: [number, number][] = [];
  for (const g of hosts) for (const v of g.villages) if (!sleepsHome(st, v, g.host)) far.push([v, g.host]);
  far.sort((a, b) => hoursBetween(st, b[0], b[1]) - hoursBetween(st, a[0], a[1]) || a[0] - b[0]);
  if (n <= VILLAGE_STEPS) {
    far.forEach(([v, h], j) => {
      if (Math.floor((j * VILLAGE_STEPS) / Math.max(far.length, VILLAGE_STEPS)) === n - 1) pack(st, v, surely(st, h));
    });
    return;
  }
  for (const g of hosts) callDays(st, g.host, surely(st, g.host));
}
// Village v's lodged goers pack and set out for their beds (the verb lodge, sim/journeys: a guest in the host's house or barn until the
// morning after the last day, on a pack for the nights away and the day home).
// The gathering of host h, held this winter and not yet over (packStep's hosts).
function surely(st: State, h: number) {
  const at = ahead(st, h);
  if (!at) throw new Error(`sim/gathering: host ${h} has no gathering ahead`);
  return at;
}
function pack(st: State, v: number, at: Ahead) {
  for (const hh of householdsOf(st, v)) {
    const plan = planFor(hh, at.year);
    if (!plan) continue;
    const set: number[] = []; // those of hh who set out now: an adult left the household since it planned, so one stays (design.md, Who goes)
    for (const [id, host, barn] of plan.beds) {
      const ok =
        st.pawns[id].alive &&
        st.pawns[id].household === hh.id &&
        adultStays(st, hh, set, id) &&
        issue(st, {
          actor: id,
          verb: 'lodge',
          target: st.farmsteads[st.households[host].farmstead].house,
          args: {
            why: 'gathering',
            days: at.days + 2,
            host,
            barn,
            until: at.end + WORK[0],
            walk: hoursBetween(st, v, at.host),
          },
          source: 'planner',
        }) === true;
      if (ok) set.push(id);
      else setGoing(st, id, false); // its dealer loads as its stay opens, at its house (lodged, below; VB-1175)
    }
    plan.beds = [];
  }
}
// Host h's days, one occasion a day on its green: each goer is asked, from home (the host's own and those within homeHours, their walk
// by the table of walking hours) or from its bed in the host village (an hour's walk at most).
function callDays(st: State, h: number, at: Ahead) {
  const ids: number[] = [],
    hours: number[] = [];
  for (const v of district(st, h)) {
    const home = sleepsHome(st, v, h);
    for (const hh of householdsOf(st, v)) {
      const plan = planFor(hh, at.year);
      if (!plan) continue;
      for (const id of goersOf(st, hh, plan)) {
        const s = home ? null : stayOf(st, id);
        if (!home && !(s && s.why === 'gathering')) continue;
        ids.push(id);
        hours.push(home ? hoursBetween(st, v, h) : 1);
        // from home each day; not one away on another stay (a fetch's journey: its load would ride along, the 40-year save, year 36)
        if (home && !stayOf(st, id)) emit(st, 'gatheringSetOut', { pawn: id, household: hh.id, until: at.end });
      }
    }
  }
  if (!ids.length) return;
  const c = st.villages[h].center,
    place = { village: h, farm: null, tile: c, x: st.w.hx[c], y: st.w.hy[c] + 6 };
  for (let k = 0; k < at.days; k++) call(st, 'gathering', at.start + k * DAY, place, ids, hours, []);
}
// ---- the border cases (VB-297; design.md, The gathering, Borders) ----
// At the end of the last day the gathering hears the border cases its villages left waiting (sim/territory settleOutland): the holders
// present from the villages that are not party to a case decide it, a ballot each, under the Disputed claims custom most of the
// district's villages hold (the first in the custom's order between equals). Under 'meeting' a judge gives his voice to the party whose
// holders he thinks more of; under the other rules every judge gives it to the claim the rule picks. A tie (no judge present, or the
// voices split) leaves the tile with the older claim. The played pawn, if a judge, gives the answer put through Questions.answer under
// the key `border:TILE` (the option is the claim's place among the claims, the oldest first), else his own judgement.
VB.counter('borderBallots', "Judges' ballots cast at the gathering on border cases (sim/gathering, VB-297)");
Questions.defineKind('border', {
  procedure: 'vote',
  evaluate: (st: State, q) => {
    const S = q.claims.map(() => 0),
      pick = q.claims.indexOf(Disputes.settle(st, q.claims, q.rule, {}));
    for (const id of q.judges) {
      VB.count.borderBallots++;
      const said = Questions.answered(st, id, 'border:' + q.t);
      let k = said !== null && said < S.length ? said : pick;
      if (said === null && q.rule === 'meeting') {
        let best = -Infinity;
        q.claims.forEach((c: Claim, i: number) => {
          const e = esteem(st, id, c.by.id);
          if (e > best + 1e-9) ((best = e), (k = i));
        });
      }
      S[k]++;
    }
    return { support: S, need: S.map(() => 0) };
  },
  fallback: () => 0, // the oldest claim
});
// How much pawn id thinks of the holders of village vid's farms (their mean, 0 for none)
function esteem(st: State, id: number, vid: number) {
  let sum = 0,
    n = 0;
  for (const hh of householdsOf(st, vid)) {
    if (hh.holder === null || !st.pawns[hh.holder].alive) continue;
    sum += opinionOf(st, id, hh.holder);
    n++;
  }
  return n ? sum / n : 0;
}
// The custom most of the district's villages hold for Disputed claims (the first of the custom's options between equals)
function districtRule(st: State, villages: number[]) {
  const count = new Map<string, number>(),
    n = (r: string) => count.get(r) || 0;
  for (const v of villages) count.set(practice(st, v).dispute, n(practice(st, v).dispute) + 1);
  let best: string | null = null;
  for (const r of Disputes.DISPUTE) if (count.has(r) && (best === null || n(r) > n(best))) best = r;
  return best;
}
// The border cases host h's gathering decides on its last day, `present` being the pawns on its green. Returns the number decided.
function hearBorders(st: State, h: number, present: number[]) {
  const villages = district(st, h);
  if (!villages.length) return 0;
  const cases = Territory.casesFor(st, villages);
  if (!cases.length) return 0;
  const rule = districtRule(st, villages),
    judges: [number, number][] = [];
  for (const id of present) {
    const p = st.pawns[id];
    if (!p.alive || p.household === null) continue;
    const hh = st.households[p.household],
      v = villageOf(st, hh);
    if (hh.holder === id && v !== null && villages.includes(v)) judges.push([id, v]);
  }
  for (const k of cases) {
    const claims = k.claims,
      q = {
        kind: 'border',
        body: h,
        current: null,
        options: claims.length,
        t: k.t,
        claims,
        rule,
        judges: judges.filter(([, v]) => !k.villages.includes(v)).map(([id]) => id),
      };
    const won = Questions.ask(st, q);
    if (won === null) throw new Error('a border case was left undecided (its fallback names the oldest claim)');
    Territory.hearCase(st, k, { win: claims[won], rule }, h);
  }
  return cases.length;
}
// The end of a day on the green (sim/occasions' end of kind 'gathering'): the host village's holders pour their ale for those present,
// those with most first, a barrel for each BREW.guests (sim/feast's pourAle: each guest remembers the pourer, the pourer's standing
// counts it); after the last day, each lodged guest who is not kin of its host books a gift of a ration a night to the host's holder
// (the start of a partnership), and the log tells who came.
function dayEnd(st: State, o: { village: number }, present: number[]) {
  const h = o.village,
    g = choiceOf(st, h),
    farms: [number, Farmstead][] = [];
  for (const hh of householdsOf(st, h)) farms.push([Stores.aleOf(st, hh), st.farmsteads[hh.farmstead]]);
  farms.sort((a, b) => b[0] - a[0] || a[1].id - b[1].id);
  let dry = present.length, // those no host has poured for yet
    barrels = 0;
  for (const [n, f] of farms) {
    if (dry <= 0 || n <= 0) break;
    const k = pourAle(st, f, present, Infinity, dry);
    dry -= k * BREW.guests;
    barrels += k;
  }
  if (g) g.ale = (g.ale || 0) + barrels;
  if (st.occasions.some((x) => x.kind === 'gathering' && x.village === h)) return;
  if (g) g.cases = (g.cases || 0) + hearBorders(st, h, present);
  const [a, b] = whenHeld(st, h, cal(st.t).year),
    nights = (b - a) / DAY + 1; // the night before and each of its days
  const from = new Set<number | null>();
  for (const id of present) {
    const p = st.pawns[id];
    if (p.household === null) continue;
    from.add(villageOf(st, st.households[p.household]));
    const s = stayOf(st, id);
    if (!s || s.why !== 'gathering' || s.host === undefined) continue;
    const host = st.households[s.host],
      mine = st.households[p.household];
    if (host.dissolved || host.holder === null || mine.holder === null || mine.holder === host.holder) continue;
    if (!st.pawns[host.holder].alive || !st.pawns[mine.holder].alive || kinHouseholds(st, mine).includes(host.id))
      continue;
    book(st, host.holder, mine.holder, nights);
  }
  matches(st, h, present);
  log(st, report(st, h, present.length, from), { kind: 'gatheringHeld', village: h, n: present.length });
}
// @state pawn.gathered: null, or {host (the village whose gathering it was at), year (that winter's year)}: the last gathering the pawn was
//   at, written on the last day of each (matches), here only; two pawns of one host within MARRIAGE.gatheredYears count as visited for the
//   round's pool and their score gains MARRIAGE.gathered (sim/matching metAt; VB-298). Kept by the married and the dead: it is a past.
// The last day's end (VB-298): who is there is on the pawn's record, and the matches are made by the round's acts (sim/asking, on this
// event, whose matches are the unions that it adds): the gathering's second purpose, design.md, The gathering, Marriages between villages.
function matches(st: State, h: number, present: number[]) {
  const year = cal(st.t).year,
    d = { host: h, present, ale: choiceOf(st, h)?.ale || 0 },
    unions = st.unions.length;
  for (const id of present) {
    const p = st.pawns[id];
    if (p.alive && p.household !== null) p.gathered = { host: h, year };
  }
  emit(st, 'gatheringEnds', d);
  const g = choiceOf(st, h);
  if (g) g.matches = (g.matches || 0) + st.unions.length - unions;
}
// The gathering's report (VB-303; design.md, The gathering, What the player sees), the log's line at the end of its last day: who
// hosted, which villages came (those of the people there that day), how many were there, the border cases decided and the matches made
// (when there are any: VB-297 and VB-298 count them),
// who dealt at its fair and what changed hands (sim/fair's count of the fair, st.fair: read, never written here; the fair has no line of
// its own), what failed for want of change, the hard bargains, and the ale poured. Reads only.
function report(st: State, h: number, n: number, from: Set<number | null>) {
  const g = choiceOf(st, h),
    year = cal(st.t).year,
    list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`),
    count = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const came = [...from].filter((v): v is number => v !== null && v !== h).sort((a, b) => a - b),
    fair = st.fair && st.fair.fairs.find((r) => r.host === h && r.year === year);
  const moved = fair
      ? Object.keys(fair.worth)
          .map((x) => `${wordOf(x)} ${Math.round(fair.worth[x])}`)
          .join(', ')
      : '',
    deals = fair
      ? `; at the fair ${count(fair.dealers, 'came', 'came')} to deal, ${count(fair.deals, 'deal', 'deals')} made` +
        `${moved ? ` (rations' worth: ${moved})` : ''}, ${fair.noChange} failed for want of change, ` +
        `${count(fair.hard, 'hard bargain', 'hard bargains')}`
      : '; no fair was held',
    cases = (g && g.cases) || 0,
    matches = (g && g.matches) || 0,
    heard = [
      cases && count(cases, 'border case', 'border cases') + ' decided',
      matches && count(matches, 'match', 'matches') + ' made',
    ]
      .filter(Boolean)
      .join(', '),
    ale = g && g.ale ? `; ${g.ale === 1 ? 'a barrel' : g.ale + ' barrels'} of ale poured` : '';
  return (
    `The gathering at ${st.villages[h].name} ends: hosted by ${st.villages[h].name}` +
    `${came.length ? `, with ${list(came.map((v) => st.villages[v].name))}` : ''}; ${n} were there on its last day` +
    `${heard ? `; ${heard}` : ''}${deals}${ale}.`
  );
}
onEnd('gathering', {
  end: (st: State, o: { village: number }, pre: unknown, present: number[]) => dayEnd(st, o, present),
});
// A goer's stay at the gathering opens (sim/journeys's lodge, at its house: VB-1175): its dealer loads there (sim/fair, VB-302), until the
// gathering's end (its stay's until is the morning after).
on('lodged', 'sim/gathering', (st: State, s) => {
  if (s.why !== 'gathering') return;
  emit(st, 'gatheringSetOut', { pawn: s.pawn, household: st.pawns[s.pawn].household, until: s.until! - WORK[0] });
  // one who packed at home after its household planned (sent home to pack, sim/journeys packed) may find that the adult who was to stay
  // has died or left meanwhile: then it turns for home, as homeLeft turns one already lodged (VB-2088: the 40-year save, year 18)
  const hid = st.pawns[s.pawn].household,
    hh = hid === null ? null : st.households[hid];
  if (hh && !hh.dissolved) homeLeft(st, hh, null);
});
// A death at home, or an adult gone to another household (sim/heirs' move: 'rehoused'), while household hh's goers lodge at the
// gathering: if no adult is left at home, the first adult lodged there turns for home (the news is known at once: knowledge moves
// without a carrier). `gone`: the pawn who is no longer at home.
function homeLeft(st: State, hh: Household, gone: number | null) {
  const plan = planFor(hh, cal(st.t).year);
  if (!plan || !plan.go.length) return;
  let home = false,
    back: number | null = null;
  for (const m of hh.members) {
    const q = st.pawns[m];
    if (m === gone || !q.alive || !ofAge(st, q)) continue;
    const s = stayOf(st, m);
    if (!s || s.why !== 'gathering' || s.back) home = true;
    else if (back === null) back = m;
  }
  if (!home && back !== null) issue(st, { actor: back, verb: 'comeHome', source: 'pawn' });
}
on('died', 'sim/gathering', (st: State, d) => {
  if (st.answers) delete st.answers[d.pawn]; // an answer put for a pawn who has died (sim/questions, VB-297)
  const p = st.pawns[d.pawn];
  if (p.household !== null) homeLeft(st, st.households[p.household], d.pawn);
});
on('rehoused', 'sim/gathering', (st: State, d) => {
  if (d.old && !d.old.dissolved && d.old !== d.hh) homeLeft(st, d.old, d.a ? d.a.id : null);
});
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    gathering: { by: GatheringBy; hosting: boolean; prefs: number[]; village: number };
    goGathering: Record<string, any>;
    stayHome: Record<string, any>;
  }
}
// goGathering: go to the village's gathering this winter (VB-295): named among the household's goers, who pack the day before
register('goGathering', {
  name: 'Go to the gathering',
  does: "Go to the village's gathering this winter.",
  check: (st: State, c) => notLivingWhy(st, c.actor) || goWhy(st, c.actor),
  run: (st: State, c) => setGoing(st, c.actor, true),
});
// stayHome: stay at home from the village's gathering this winter (VB-295), until the household packs
register('stayHome', {
  name: 'Stay home',
  does: "Stay home from the village's gathering this winter.",
  check: (st: State, c) => notLivingWhy(st, c.actor) || stayWhy(st, c.actor),
  run: (st: State, c) => setGoing(st, c.actor, false),
});
// gathering({offer, prefs, by}): the village's choice of gathering this year (VB-294): whether it offers to host, and the hosts it
// would go to, best first; made by its meeting (by 'meeting') or, when it did not decide, by its culture's practice (sim/gathering)
// gathering({hosting, prefs, by, village}): the village's choice, carried out by its alderman (VB-2130)
register('gathering', {
  name: 'Choose the gathering',
  does: 'The village chooses whether to host a gathering and where it would go.',
  check: (st: State, c) =>
    (st.villages[c.args.village]
      ? Questions.agentWhy(st, c.args.village, c.actor)
      : `there is no village ${c.args.village}`) || choiceWhy(st, c.args.village, c.args),
  run: (st: State, c) => setGathering(st, c.args.village, c.args),
});
export {
  chooseGathering,
  choiceWhy,
  setGathering,
  settleGatherings,
  district,
  gatherings,
  whenHeld,
  rank,
  canHost,
  ahead,
  packStep,
  goWhy,
  hearBorders,
};
