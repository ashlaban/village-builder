// @sys sim/occasions [agency]: occasions (VB-126): a gathering at a place from a start to an end in game hours, of those asked: the village meeting
import type { Household, State, Agent, Farmstead, Occasion, OccasionKind } from '../types.ts';
import * as VB from '../vb.ts';
import * as Hand from './hand.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as M_sim_rules from './rules.ts';
import { DAY, SPEED, WORK, TICKS, cal, ALE_EVENING, RITE, EVENING, GATHERING, WORK as WORK_HOURS } from './rules.ts';
import { on, emit } from './events.ts';
import { issue, register } from './commands.ts';
import { next as rnd } from './rng.ts';
import * as Due from './due.ts';
import { findRoute, routeCost, reachCosts } from './routes.ts';
import { kinNear, membersOf, voiceOf, fullName, log, atFarm, unplanned, played, commanded, meets } from './records.ts';
import { betrothedOf, freeToWed, notFreeWhy } from './unwed.ts';
import { SOCIAL, tieOf } from './ties.ts';
import { unbound, stayOf, boatOf, boatJourney, tileAt, travelling } from './pose.ts';
import { seaBetween } from './sea.ts';
import { passageTo } from './boating.ts';
import { startsNow } from './legs.ts';
import { release, walkTo, idle, free } from './agents.ts';
import { pourAle, showTreasures, feast, surplus, warmth, FEAST } from './feast.ts';
import type { Gains } from './feast.ts';
import { goingHome } from './standing.ts';
import { cultureEnv } from './customs.ts';
import { afterLoad, byName } from './registry.ts';
import { atLeast } from './ages.ts';
import * as Holy from './holytime.ts';
// The agent fields this module owns, declared beside their code (the shared record is src/types.ts's Agent; TypeScript merges them).
declare module '../types.ts' {
  interface Agent {
    occasion: number | null;
  }
}
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    called?: number;
  }
}
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    harvestIn?: number;
  }
}
//   on the green (at its village's turn), the wedding feast and the funeral ale at a farm, a call at a farm (VB-1119: the verb `call`, a
//   pawn's evening at another household's), and the kinds sim/venues calls (the ale evening, the season's rite, the evening on the
//   green); who is asked, who sets out, and the due-queue that sends and ends them; the villages' turns of the meetings and the moving
//   round. What the host lays out is sim/feast's.
// @state pawn.called: written here (see st.occasions)
// @state st.occasions[]: the occasions called and not yet over, sorted by `due` (after those due at the same time), each {id, kind
//   ('meeting' | 'wedding' | 'funeral' | 'harvest' | 'ale' | 'rite' | 'evening' | 'call' | 'gathering': a day of it, VB-295), for[] (pawn
//   ids it is held for: the couple, the dead, an ale evening's host; empty for a meeting, a rite and an evening on the green), village,
//   farm (farmstead id, or null on a green), church (the kind of the church it is held at, absent elsewhere), tile, x, y (the spot, map
//   units), start, end (game hours), overrides (work stops for it), asked[] ({id, leave (the game hour it sets out), hours (its walk
//   there)}, in order of leave, each taken off once it sets out or cannot come), come[] (the ids that set out), due (game hours: the next
//   time the step looks at it), fresh (a day of the gathering: {pawn id: new contacts made that day}, VB-296)}. Plain data, saved; ended
//   ones are dropped.
// @state st.occasionSeq: number; the next occasion's id; ids are never reused
// @state household.harvestIn: absent, or the game year (cal's year) in which the household last called a harvest home: one a year, whatever
//   the planning days; no later than this year (tests/lib/invariants.js). Written only here.
// @notstock household.harvestIn: ledgers and statistics of what moved (sim/stores, sim/hunger)
// @state agent.occasion: the id of the occasion the pawn set out for and stands at until its end or a command sends it elsewhere, or null

/** Where an occasion is held: its village, its farm (null on a green or at a church), its tile and spot (map units), and at a church its kind. */
export interface OccasionPlace {
  village: number;
  farm: number | null;
  tile: number;
  x: number;
  y: number;
  church?: string;
}
/** One asked to an occasion: the game hour it sets out, and its walk there in hours. */
export interface Asked {
  id: number;
  leave: number;
  hours: number;
  boat?: { hh: number; home: number; far: number }; // it goes over the sea, by its household's boat (sim/venues rowers)
  told?: boolean; // told to go by the player: it leaves its work for it when its hour comes
}

// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    rowsOut: { a: Agent; to: number; village: number; over: Asked['boat'] };
    occasionOver: { a: Agent };
    gathered: { present: number[] }; // an occasion is over: who was there to its end
    // the people of these villages have met: what is to be told them is read out (`read`: the couples named, filled by sim/betrothal)
    parishMet: { villages: number[]; present: number[]; where: string; read?: [number, number][] };
  }
}
// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/occasions', {
  wedding: { keep: 'generation', group: 'marriage' },
  funeralAle: { keep: 'generation', group: 'life' },
});

const dueKey = (e: Occasion) => e.due; // its order (sim/due): by due, after those due at the same time

// @tunable CALL: a call at a farm: how long it lasts, how often, and the strangers met
// A call at a farm (VB-1119; design.md, Where pawns meet): a pawn walks to another household's farm within a day's walk and stays from the
// end of work to `until`; those at home meet it there as at an occasion, with `mix` the floor for strangers among the partners drawn
// (sim/encounters). `every`: a pawn calls at most once in so many game hours (a week), the cost's bound; `rung`: an unplayed pawn whose
// asking found nobody calls at a farm of another village (sim/asking, calls).
const CALL = { until: 22, mix: 0.5, every: 7 * DAY };
// The occasions (Kim, 10 Nov; QUESTION_ARCHIVE.md, "VB-126"): their hours in the day, and whether work stops for them. A village's
// meeting is held on its own 6-minute step from noon (sim/lifecycle, VB-278): its people stand about the green from two hours before it
// until the step after it, so `from` and `to` are the hours of the first village's, and a later village's are its turn later.
const OCCASIONS: Record<OccasionKind, { from: number; to: number; overrides: boolean; at: string; go: string }> = {
  meeting: {
    from: 10,
    to: 12 + 1 / TICKS,
    overrides: true,
    at: 'At the village meeting',
    go: 'Walking to the village meeting',
  },
  wedding: { from: 16, to: 21, overrides: false, at: 'At a wedding', go: 'Walking to a wedding' },
  funeral: { from: 16, to: 21, overrides: true, at: 'At a funeral ale', go: 'Walking to a funeral ale' },
  harvest: { from: 16, to: 21, overrides: false, at: 'At a harvest home', go: 'Walking to a harvest home' },
  // the ale evening (VB-522): from the end of work to ALE_EVENING.until; the season's rite: at RITE.hour for RITE.hours, a holy day: who
  // goes leaves its work for it (Kim, 28 Dec 2026). What a parish teaches of holy days can change both (sim/faith; call's `stops`).
  ale: {
    from: WORK_HOURS[1],
    to: ALE_EVENING.until,
    overrides: false,
    at: 'At an ale evening',
    go: 'Walking to an ale evening',
  },
  // a call at a farm (VB-1119): from the end of work to CALL.until, at another household's farm within a day's walk
  call: {
    from: WORK_HOURS[1],
    to: CALL.until,
    overrides: false,
    at: 'On a call at a farm',
    go: 'Walking to call at a farm',
  },
  rite: {
    from: RITE.hour,
    to: RITE.hour + RITE.hours,
    overrides: true,
    at: 'At the rite',
    go: 'Walking to the rite',
  },
  // the village evening (Kim, 27 Dec 2026; sim/venues calls it), on the green or at the village's church: on the last day of a game week, after work
  evening: {
    from: EVENING.hour,
    to: EVENING.hour + EVENING.hours,
    overrides: false,
    at: 'At the village evening',
    go: 'Walking to the village evening',
  },
  // a day of the gathering on its host's green (VB-295; sim/gathering calls its days): from GATHERING.from to the end of work
  gathering: {
    from: GATHERING.from,
    to: WORK_HOURS[1],
    overrides: true,
    at: 'At the gathering',
    go: 'Walking to the gathering',
  },
};
// The villages' turns (VB-277, VB-278): the moving round and the meetings hold a village a 6-minute step from noon, in the order of
// village id, in a window of VILLAGE_STEPS steps. The first turns by the year (VB-280): the window starts at village `year mod n` and goes
// on in id order, wrapping, so village k holds slot j = (k - year) mod n, on step j while n is at most VILLAGE_STEPS, else floor(j * steps / n).
const VILLAGE_STEPS = 60;
const villageSlot = (k: number, n: number, year: number) => (((k - year) % n) + n) % n;
const villageTurn = (k: number, n: number, year: number) => {
  const j = villageSlot(k, n, year);
  return n <= VILLAGE_STEPS ? j : Math.floor((j * VILLAGE_STEPS) / n);
};
const REACH = 12; // a day's walk, in hours (design.md, Between villages: Near and far): kin further away are not asked
const dayOf = (t: number) => Math.floor(t / DAY) * DAY;
// The occasion o goes into the queue at its due time, after those due at the same time.
function enqueue(st: State, o: Occasion) {
  Due.append(st.occasions, o, o.due, dueKey);
}
// When one `hours` away sets out for what begins at `start`: in time, not before the day's work begins.
const leaveAt = (start: number, hours: number) => Math.max(dayOf(start) + WORK[0], start - Math.floor(hours));
// Where an occasion held at no farm is, in words: on its village's green, or at its church
const whereOf = (st: State, o: Occasion) =>
  `${o.church === undefined ? 'on the green' : o.church === 'chapel' ? 'at the chapel' : 'at the church'} of ${st.villages[o.village].name}`;
// Calls an occasion of `kind` at a tile and spot, on the day that begins at `day`, for the pawns `ids` with their walking hours; the
// asked set out, each, `hours` before the start (not before the day's work begins), so that the far arrive in time.
function call(
  st: State,
  kind: OccasionKind,
  day: number,
  place: OccasionPlace,
  ids: number[],
  hours: number[],
  forIds: number[],
  later = 0,
  stops = OCCASIONS[kind].overrides,
) {
  const K = OCCASIONS[kind],
    start = day + K.from + later,
    asked: Asked[] = [];
  ids.forEach((id: number, n: number) => asked.push({ id, leave: leaveAt(start, hours[n]), hours: hours[n] }));
  asked.sort((a, b) => a.leave - b.leave || a.id - b.id);
  const o: Occasion = {
    id: st.occasionSeq++,
    kind,
    for: forIds,
    village: place.village,
    farm: place.farm,
    tile: place.tile,
    x: place.x,
    y: place.y,
    ...(place.church ? { church: place.church } : {}),
    start,
    end: day + K.to + later,
    overrides: stops,
    asked,
    come: [],
    due: asked.length ? asked[0].leave : day + K.to,
  };
  enqueue(st, o);
  return o;
}
VB.counter('gatherMet', 'New contacts made at the gathering (sim/encounters, VB-296)');
// A talk of two strangers on the green at a day of the gathering (VB-296) is a new contact for each, counted in o.fresh against the day's
// cap (GATHERING.contacts; sim/encounters takes strangers out of the draw at the cap).
// A farm's holder changes (a death, a retirement, an heir taking up the farm) while its ale evening is called or under way: the
// evening stays the farm's, held now for its new holder.
on('newHead', 'sim/occasions', (st: State, { household }) => {
  const hh = st.households[household];
  if (hh.farmstead === null || hh.holder === null || hh.holder === undefined) return;
  for (const o of st.occasions) if (o.kind === 'ale' && o.farm === hh.farmstead) o.for = [hh.holder];
});
on('talked', 'sim/occasions', (st: State, e) => {
  const x = st.agents[e.a].occasion;
  if (!e.fresh || x === null || x !== st.agents[e.b].occasion) return;
  const o = st.occasions.find((y) => y.id === x);
  if (o?.kind === 'rite') (o.met ||= []).push([e.a, e.b]); // told on the rite's card (sim/venues lastRite)
  if (!o || o.kind !== 'gathering') return;
  const fresh = o.fresh || (o.fresh = {});
  fresh[e.a] = (fresh[e.a] || 0) + 1;
  fresh[e.b] = (fresh[e.b] || 0) + 1;
  VB.count.gatherMet++;
});
// The walking hours from household hh's house to tile `to`, or Infinity beyond a day's walk; one bounded search (ROUTE's costs are in
// meadow steps, walked at SPEED an hour), kept in `memo` for the household's other members.
function hoursFrom(st: State, hh: Household, to: number, memo: Map<number, number>) {
  const was = memo.get(hh.id);
  if (was !== undefined) return was;
  if (hh.farmstead === null) throw new Error(`sim/occasions: household ${hh.id} has no farm to walk from`);
  const from = st.farmsteads[hh.farmstead].house,
    p = findRoute(st.w, from, to, REACH * SPEED);
  const h = p ? routeCost(st.w, p) / SPEED : Infinity;
  memo.set(hh.id, h);
  return h;
}
VB.counter(
  'occasionAsked',
  "Pawns weighed as guests of an occasion: a village's people at its meeting, kin and housemates at a wedding or a death " +
    '(sim/occasions, VB-126), the adults asked to an ale evening and to the rite (VB-522)',
);
// The guests of a farm's occasion: the living of `ids` (in order, each once), old enough, with a home within a day's walk of the farm.
// The walking hours to every guest's home come from one bounded search from the farm's house (sim/routes reachCosts: the step costs are
// the same both ways), not one search from each home.
function guests(st: State, f: Farmstead, ids: number[], skip: number | null = null) {
  const out: number[] = [],
    hours: number[] = [],
    seen = new Set<number>(),
    homes: number[] = [];
  VB.count.occasionAsked += ids.length;
  const asked = (id: number) => {
    if (seen.has(id) || id === skip) return null;
    seen.add(id);
    const p = st.pawns[id];
    if (!p.alive || !atLeast(st, p, 'child') || p.household === null) return null;
    return st.households[p.household];
  };
  const rows: [number, Household][] = [];
  for (const id of ids) {
    const hh = asked(id);
    if (!hh) continue;
    rows.push([id, hh]);
    if (hh.farmstead === f.id) continue;
    if (hh.farmstead === null) throw new Error(`sim/occasions: household ${hh.id} has no farm to walk from`);
    homes.push(st.farmsteads[hh.farmstead].house);
  }
  const far = homes.length ? reachCosts(st.w, f.house, REACH * SPEED, homes) : [],
    at = new Map<number, number>();
  for (let i = 0; i < homes.length; i++) {
    const c = far[i];
    at.set(homes[i], c === null || c === undefined ? Infinity : c / SPEED);
  }
  for (const [id, hh] of rows) {
    const h = hh.farmstead === f.id ? 0 : (at.get(st.farmsteads[hh.farmstead as number].house) as number);
    if (h <= REACH) {
      out.push(id);
      hours.push(h);
    }
  }
  return { ids: out, hours };
}
// A farm's occasion is held in its yard, before the house.
const yard = (st: State, f: Farmstead) => ({
  village: f.village,
  farm: f.id,
  tile: f.house,
  x: st.w.hx[f.house] + 2,
  y: st.w.hy[f.house] + 20,
});
// Of those who heard a betrothal read out (Kim, 29 Dec 2026), who comes to the wedding: the BANNS_GUESTS best acquainted with either of the two.
const BANNS_GUESTS = 10; // Proposed
const wellKnown = (st: State, heard: number[], m: number, f: number) =>
  heard
    .filter((id) => st.pawns[id].alive)
    .map((id) => ({ id, tie: Math.max(tieOf(st, id, m), tieOf(st, id, f)) }))
    .filter((x) => x.tie > 0)
    .sort((a, b) => b.tie - a.tie || a.id - b.id)
    .slice(0, BANNS_GUESTS)
    .map((x) => x.id);
// A wedding (sim/marriage wed), at the couple's farm, for the couple, their household, the near kin of both and acquaintances who heard it
// read out: on the day named for it,
// where both are there that morning (sim/betrothal), else the day after they marry.
function wedding(st: State, m: number, f: number, home: number) {
  const hh = st.households[home],
    farm = st.farmsteads[hh.farmstead];
  const heard = wellKnown(st, betrothedOf(st, m)?.read ?? [], m, f),
    g = guests(st, farm, [m, f, ...hh.members, ...kinNear(st, m), ...kinNear(st, f), ...heard]);
  const day = dayOf(st.t),
    named = betrothedOf(st, m)?.wed === day / DAY && st.t <= day + WORK[0] + 1e-9,
    there = [m, f].every((id) => st.agents[id].away === undefined);
  if (g.ids.length) call(st, 'wedding', named && there ? day : day + DAY, yard(st, farm), g.ids, g.hours, [m, f]);
}
// A funeral ale (sim/lifecycle, killPawn, before the dead leaves its household): the day after, at the farm of the dead, its household
// and its near kin. Two deaths of one farm on one day have one ale.
function funeral(st: State, id: number) {
  const p = st.pawns[id];
  if (p.household === null) return;
  const hh = st.households[p.household],
    farm = st.farmsteads[hh.farmstead],
    day = dayOf(st.t) + DAY;
  const same = st.occasions.find(
    (o) => o.kind === 'funeral' && o.farm === farm.id && o.start === day + OCCASIONS.funeral.from,
  );
  if (same) {
    same.for.push(id);
    return;
  }
  const g = guests(st, farm, [...hh.members, ...kinNear(st, id)], id);
  if (g.ids.length) call(st, 'funeral', day, yard(st, farm), g.ids, g.hours, [id]);
}
// ---- the harvest home (VB-459; design.md, The gift: The harvest home) ----
// The strongest ties whose households are looked at for guests, after the kin's: a bound on the route searches a host makes.
const HARVEST_TIES = 30;
// Whether farm f's grain is in: it has a field reaped this year, none still ripe, and none of a spring sowing still growing (a field sown
// since the autumn began is next year's).
function grainIn(st: State, f: Farmstead) {
  const c = cal(st.t);
  if (c.season < 2) return false;
  const year0 = c.day - c.doy,
    autumn = year0 + 2 * M_sim_rules.SEASON_DAYS;
  let reapedNow = false;
  for (const fd of f.fields) {
    if (fd.stage === 'ripe' || (fd.stage === 'sown' && (fd.sown ?? 0) < autumn)) return false;
    if (fd.reaped !== undefined && (fd.reaped ?? 0) >= year0) reapedNow = true;
  }
  return reapedNow;
}
// The guests of household hh's harvest home on the day that begins at `day`: its own members, then the kin households (the members of
// the holder's kin's households), then the households of the pawns the holder is tied to most strongly, nearest first, until
// HARVEST_GUESTS outside the host's are asked; those within a day's walk by land (guests), and none already bound for an occasion
// that day.
const HARVEST_GUESTS = 20; // ale's number (BREW.guests)
function harvestGuests(st: State, hh: Household, day: number) {
  const f = st.farmsteads[hh.farmstead],
    bound = new Set<number>();
  for (const o of st.occasions)
    if (dayOf(o.start) === day) {
      for (const g of o.asked) bound.add(g.id);
      for (const id of o.come) bound.add(id);
    }
  const near = (ids: number[]) => {
    const mates: number[] = [];
    for (const id of ids) {
      const p = st.pawns[id];
      if (p.household === null || p.household === hh.id) continue;
      for (const m of st.households[p.household].members) mates.push(m);
    }
    return mates;
  };
  const kin = near(kinNear(st, hh.holder)),
    tied = [...st.pawns[hh.holder].ties]
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .slice(0, HARVEST_TIES)
      .map((e) => e[0]);
  const own = guests(st, f, hh.members),
    k = guests(st, f, kin),
    t = guests(st, f, tied.length ? near(tied) : []);
  const ids: number[] = [],
    hours: number[] = [],
    seen = new Set<number>();
  let n = 0;
  const take = (g: { ids: number[]; hours: number[] }, order: boolean, mine = false) => {
    const rows = g.ids.map((id: number, i: number) => [id, g.hours[i]]);
    if (order) rows.sort((a: number[], b: number[]) => a[1] - b[1]); // stable: nearest first, the strongest tie first among the equal
    for (const [id, h] of rows) {
      if (n >= HARVEST_GUESTS) return;
      if (seen.has(id) || bound.has(id)) continue;
      seen.add(id);
      ids.push(id);
      hours.push(h);
      if (!mine) n++;
    }
  };
  take(own, false, true);
  take(k, false);
  take(t, true);
  return { ids, hours, n };
}
VB.counter('harvestCalled', 'Harvest homes called (sim/occasions harvestHome, VB-459)');
// Household hh calls its harvest home, if its grain is in, it stands above the feast's threshold and it has not held one this year: for
// the evening FEAST.notice days ahead. Returns the occasion or null.
function harvestHome(st: State, hh: Household) {
  const year = cal(st.t).year;
  if (hh.dissolved || hh.farmstead === null || hh.harvestIn === year) return null;
  const f = st.farmsteads[hh.farmstead];
  if (!grainIn(st, f) || !(surplus(st, hh) > 0)) return null;
  const day = dayOf(st.t) + FEAST.notice * DAY,
    g = harvestGuests(st, hh, day);
  if (g.n === 0) return null; // nobody free to ask today: a later planning day may find some
  hh.harvestIn = year;
  VB.count.harvestCalled++;
  return call(st, 'harvest', day, yard(st, f), g.ids, g.hours, [hh.holder]);
}
// A holder's planning day (sim/plans' planReviewed, why 'day'), after harvest: it may call its harvest home. The played pawn decides alone.
VB.reviewStage({
  at: 110,
  owner: 'sim/occasions',
  on: ['day'],
  note: 'after harvest: the harvest home called',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id],
      id = hh.holder;
    if (id === null || id === undefined || !st.pawns[id].alive || unplanned(st, id)) return;
    harvestHome(st, hh);
  },
});
// The day of the meetings (autumn day 10, at midnight; sim/clock): each village calls the people with a voice to its green, for its turn.
function callMeetings(st: State) {
  const day = dayOf(st.t),
    n = st.villages.length;
  for (const v of st.villages) {
    const s = cultureEnv(st).settlements[v.id];
    if (!s || !meets(st, v)) continue; // a village of one household holds no meeting (Kim, 10 Dec)
    const people = membersOf(st, v.id),
      ids: number[] = [];
    VB.count.occasionAsked += people.length;
    for (const p of people) if (voiceOf(st, p, s) > 0) ids.push(p.id);
    if (!ids.length) continue;
    const c = v.center;
    call(
      st,
      'meeting',
      day,
      { village: v.id, farm: null, tile: c, x: st.w.hx[c], y: st.w.hy[c] + 6 },
      ids,
      ids.map(() => 0),
      [],
      villageTurn(v.id, n, cal(st.t).year) / TICKS,
    );
  }
}
// Pawn a is held at another occasion than o, or is at o already. The one an occasion is held for (a spouse, at its wedding) leaves
// another for it: two siblings may marry on one round.
const held = (a: Agent, o: Occasion) => a.occasion === o.id || (a.occasion !== null && !o.for.includes(a.id));
// Why household hh's boat cannot take one more of it now to occasion o, or null: it can put out, or one of them puts out with it to the same
// occasion this very step.
function boardWhy(st: State, hh: Household, o: Occasion) {
  const out = boatJourney(st, hh);
  if (!out) return passageTo(st, hh, o.village, o.tile) ? null : 'no boat can go there now';
  const rower = st.agents[out.pawn];
  return rower.occasion === o.id && startsNow(st, rower) ? null : 'the boat has put out';
}
// Why pawn id may not set out for occasion oid, or null.
function cannotAttend(st: State, id: number, oid: number) {
  const o = st.occasions.find((x) => x.id === oid),
    a = st.agents[id];
  if (!o) return `there is no occasion ${oid}`;
  if (st.t >= o.end) return `occasion ${oid} is over`;
  if (held(a, o)) return `pawn ${id} is at occasion ${a.occasion}`;
  const g = o.asked.find((x) => x.id === id);
  if (g?.told && g.leave > st.t) return `it sets out at ${String(cal(g.leave).hour).padStart(2, '0')}:00`;
  if (Hand.held(a) > 0) return `pawn ${id} is carrying a load home`;
  if (g?.boat) return boardWhy(st, st.households[g.boat.hh], o);
  if (seaBetween(st, tileAt(st, a.x, a.y), o.tile)) return 'the sea lies between'; // asked before it moved to another island
  return null;
}
// Pawn id is told by the player to go to occasion oid: too early, it goes on with its day and sets out in time to come as it begins, as
// one asked does (Kim, 26 Dec 2026). False when its hour has come.
function goInTime(st: State, id: number, oid: number) {
  const o = st.occasions.find((x) => x.id === oid)!,
    hid = st.pawns[id].household,
    f = hid === null ? null : st.households[hid].farmstead;
  let g = o.asked.find((x) => x.id === id);
  if (!g) {
    if (f === null) return false;
    const hours = hoursFrom(st, st.households[hid!], o.tile, new Map());
    if (!Number.isFinite(hours)) return false;
    g = { id, hours, leave: leaveAt(o.start, hours) };
  }
  if (g.leave <= st.t) return false;
  g.told = true;
  if (!o.asked.includes(g)) {
    o.asked.push(g);
    o.asked.sort((a, b) => a.leave - b.leave || a.id - b.id);
  }
  if (g.leave < o.due) {
    o.due = g.leave;
    st.occasions.splice(st.occasions.indexOf(o), 1);
    enqueue(st, o);
  }
  return true;
}
// Pawn a sets out for occasion oid (the attend verb, which then walks it there and has it stand about until the end): where it stands,
// somewhere in a ring about the spot, close enough for talk (sim/relations), and until when. [tile, x, y, until]
function join(st: State, a: Agent, oid: number) {
  const o = st.occasions.find((x) => x.id === oid);
  if (!o) throw new Error(`sim/occasions: there is no occasion ${oid}`);
  const th = rnd(st.rng.occasions) * 2 * Math.PI,
    r = 5 + rnd(st.rng.occasions) * 9;
  a.occasion = o.id;
  if (!o.come.includes(a.id)) o.come.push(a.id); // it may have left and come again
  Holy.went(st, a.id, o);
  return [o.tile, o.x + Math.cos(th) * r, o.y + Math.sin(th) * r * 0.6, o.end];
}
// A pawn sent elsewhere by a command (sim/agents' walkTo, goHome, work) is at its occasion no longer: it has no part in its end, no
// voice at its meeting. A walk on the occasion's own tile does not leave it.
on('leaves', 'sim/occasions', (st: State, { a, to }) => {
  const o = st.occasions.find((x) => x.id === a.occasion);
  if (o && o.tile !== to) Holy.left(st, a.id, o.id);
  if (!o || o.tile !== to) a.occasion = null;
});
// Whether pawn a can go now: not on the player's hands, not held at another occasion, at home or lodging for it (a gathering's goer at
// its bed in the host village, VB-295); for an occasion that stops work, anyone not carrying a load home; else only those with no work in hand.
// One told by the player goes whatever it is at, and so does a played pawn to what is held for it (its own ale evening, wedding, harvest
// home), its automatic behaviour off or not (Kim, 26 Dec 2026: the host was away from its own evening).
// An order the player queued by hand goes first.
const hosts = (st: State, id: number, o: Occasion) =>
  played(st, id) && o.for.includes(id) && !st.pawns[id].control?.queue.some((c) => !c.plan);
const canGo = (st: State, a: Agent, o: Occasion, told = false) =>
  (told || !unplanned(st, a.id) || hosts(st, a.id, o)) &&
  !held(a, o) &&
  !(Hand.held(a) > 0) &&
  (a.away === undefined || lodgedFor(st, a, o)) && // on the road (VB-287), or lodging away (VB-783)
  (told || o.overrides || hosts(st, a.id, o) || (!a.job && (unbound(a) || goingHome(a))));
// Pawn a lodges in the host village for the gathering whose day o is (sim/gathering's stays: why 'gathering', until its end).
function lodgedFor(st: State, a: Agent, o: Occasion) {
  if (o.kind !== 'gathering' || travelling(a)) return false;
  const s = stayOf(st, a.id);
  return !!s && s.why === 'gathering' && s.bed !== null && !s.back;
}
// Those who go in one boat put out together: it waits for each of them for an hour, and then goes with those who can.
const crewReady = (st: State, o: Occasion, g: Asked) =>
  !g.boat ||
  st.t >= g.leave + 1 ||
  o.asked.every((x) => x.boat?.hh !== g.boat!.hh || !st.pawns[x.id].alive || canGo(st, st.agents[x.id], o, x.told));
// The occasion o's turn: those whose time to set out has come go if they can; one who cannot yet is looked at again in an hour (at the
// next step if it is carrying a load home), while it
// could still arrive an hour before the end. At the end, o is over.
function visit(st: State) {
  const o = st.occasions[0];
  if (st.t >= o.end) {
    finish(st, o);
    return;
  }
  let again = Infinity;
  for (let i = 0; i < o.asked.length && o.asked[i].leave <= st.t;) {
    const g = o.asked[i],
      a = st.agents[g.id];
    if (!st.pawns[g.id].alive || st.t + g.hours > o.end - 1) {
      o.asked.splice(i, 1);
      continue;
    }
    if (
      canGo(st, a, o, g.told) &&
      crewReady(st, o, g) &&
      issue(st, { actor: g.id, verb: 'attend', target: o.id, source: 'occasion' }) === true
    ) {
      o.asked.splice(i, 1);
      continue;
    }
    // one carrying a load home is looked at again at the next step, when the load may be down (VB-466: looked at each hour, a hauler
    // whose trips took the hour was on the road with a load every time, and a village of one voice had no quorum)
    again = Math.min(again, st.t + (Hand.held(a) > 0 || g.boat ? 1 / TICKS : 1));
    i++;
  }
  const nextLeave = o.asked.find((g) => g.leave > st.t);
  o.due = Math.min(again, nextLeave ? nextLeave.leave : Infinity, o.end);
  st.occasions.splice(st.occasions.indexOf(o), 1);
  enqueue(st, o);
}
// What each kind's end does (VB-1006), one row a kind: {before(st, o) (read before those present are freed; its value is passed on),
// end(st, o, pre, present, far)}. The meeting's, the call's and the farm's occasions are declared here, the ale evening's and the rite's
// by sim/venues at load; a new kind adds a row, not a branch. Not state.
type End = {
  before?: (st: State, o: Occasion) => unknown;
  end: (st: State, o: Occasion, pre: any, present: number[], far: number) => void;
};
const ENDS: Partial<Record<OccasionKind, End>> = {};
afterLoad('sim/occasions', 0, () => byName(ENDS)); // in the order of the names, never the load order (VB-2123)
const onEnd = (kind: OccasionKind, h: End) => {
  if (!OCCASIONS[kind]) throw new Error(`sim/occasions: no occasion kind ${kind}`);
  ENDS[kind] = h;
};
// a call: those present are free, nothing more; at the meeting, the news is read out too
const freed = { end: () => {} };
onEnd('meeting', {
  end: (st: State, o, pre, present) => {
    if (present.length)
      emit(st, 'parishMet', {
        villages: [o.village],
        present,
        where: `at the meeting of ${st.villages[o.village].name}`,
      }); // it stands for the autumn's rite
  },
});
onEnd('call', freed);
// a farm's occasion (the wedding, the funeral ale): the host household pours its ale for those present and may lay out a feast, and
// `tell` writes the log's line of who came
// `tell`'s line: the occasion, its farm, how many came, the words of who came, and the farm's place on the record
type Tell = (
  st: State,
  o: Occasion,
  f: Farmstead,
  n: number,
  came: string,
  at: ReturnType<typeof atFarm> & { gains?: Gains },
) => void;
const farmEnd = (tell: Tell): End => ({
  end: (st: State, o, pre, present, far) => {
    if (o.farm === null) throw new Error(`sim/occasions: occasion ${o.id} is held at no farm`);
    const f = st.farmsteads[o.farm],
      n = o.come.length,
      hh = f.household === null ? null : st.households[f.household],
      after = hh && !hh.dissolved ? warmth(st, hh, present) : null,
      barrels = pourAle(st, f, present),
      laid = feast(st, f, present, barrels),
      treasures = after && hh ? showTreasures(st, hh, present) : 0,
      gains = after && after({ barrels, food: laid ? laid.rations : 0, goodwill: laid ? laid.booked : 0, treasures });
    const ale = barrels ? `; ${barrels === 1 ? 'a barrel' : barrels + ' barrels'} of ale poured` : '';
    tell(st, o, f, n, `${n} came${far ? `, ${far} of them from other villages` : ''}${ale}`, {
      ...atFarm(f),
      ...(gains ? { gains } : {}),
    });
  },
});
onEnd(
  'wedding',
  farmEnd((st: State, o, f: Farmstead, n: number, came, at) =>
    log(
      st,
      `The wedding of ${fullName(st.pawns[o.for[0]])} and ${fullName(st.pawns[o.for[1]])} at ${f.name}: ${came}.`,
      { kind: 'wedding', pawn: o.for[0], other: o.for[1], n, ...at },
    ),
  ),
);
onEnd(
  'funeral',
  farmEnd((st: State, o, f: Farmstead, n: number, came, at) => {
    const names = o.for.map((id: number) => fullName(st.pawns[id])).join(' and ');
    log(st, `The funeral ale for ${names} at ${f.name}: ${came}.`, { kind: 'funeralAle', pawn: o.for[0], n, ...at });
  }),
);
onEnd(
  'harvest',
  farmEnd((st: State, o, f: Farmstead, n: number, came, at) =>
    log(st, `The harvest home of ${fullName(st.pawns[o.for[0]])} at ${f.name}: ${came}.`, {
      kind: 'harvest',
      pawn: o.for[0],
      n,
      ...at,
    }),
  ),
);
// The occasion ends: those who came are free; outside working hours those outdoors go home; then its kind's end (ENDS).
function finish(st: State, o: Occasion) {
  const end = ENDS[o.kind];
  if (!end) throw new Error(`sim/occasions: occasion kind ${o.kind} has no end`);
  const pre = end.before ? end.before(st, o) : null; // read while those present still stand there (the rite's leader)
  st.occasions.splice(st.occasions.indexOf(o), 1);
  const h = cal(st.t).hour,
    late = h >= WORK[1] || h < WORK[0];
  let far = 0;
  const present: number[] = [];
  for (const id of o.come) {
    const a = st.agents[id];
    if (a.occasion !== o.id) continue;
    a.occasion = null;
    present.push(id);
    emit(st, 'occasionOver', { a }); // one who came over the sea rows home (sim/journeys outing)
    if (
      o.village !== null &&
      st.pawns[id].household !== null &&
      st.farmsteads[st.households[st.pawns[id].household].farmstead].village !== o.village
    )
      far++;
    // one with its automatic behaviour off too, unless an order waits: it was sent here, so it is sent home
    if (late && !a.inside && st.pawns[id].alive && !commanded(st, id))
      issue(st, { actor: id, verb: 'goHome', source: 'occasion' });
  }
  end.end(st, o, pre, present, far);
  emit(st, 'gathered', { present });
}
// Each six-minute step (sim/clock): the occasions due, each staying in the queue while its turn is taken (the attend verb finds it
// there). Only the first one's due time is read, so nothing is polled (Rules for cost, 4).
function occasionsDue(st: State) {
  while (st.occasions.length && st.occasions[0].due <= st.t) visit(st);
}
// What the pawn is doing there, for its card (sim/agents describe), or null.
function occasionLabel(st: State, a: Agent) {
  if (a.occasion === null) return null;
  const o = st.occasions.find((x) => x.id === a.occasion);
  if (o && a.path && boatOf(st, a.id)) return 'Rowing to the rite';
  return o ? OCCASIONS[o.kind][a.path ? 'go' : 'at'] : null;
}
// Why pawn id may not call at farm fid now (the verb `call`, which holds for any pawn), or null: it is free to marry (sim/unwed), in no
// service, of a household; the farm is another household's, within a day's walk, and holds one of the other sex it
// might marry; and it called no more than CALL.every ago.
function cannotCall(st: State, id: number, fid: number) {
  const p = st.pawns[id],
    f = st.farmsteads[fid],
    hh = p.household === null ? null : st.households[p.household];
  const bar = notFreeWhy(st, p);
  if (bar) return bar;
  if (p.servant) return `${fullName(p)} is in service`;
  if (!hh || hh.dissolved || hh.farmstead === null) return `${fullName(p)} has no home to go out from`;
  if (!f || f.household === null || f.household === hh.id) return `there is no other household's farm ${fid}`;
  if (p.called !== undefined && st.t - p.called < CALL.every) return `${fullName(p)} called on someone this week`;
  const host = st.households[f.household],
    one = host.members.some((m) => {
      const q = st.pawns[m];
      return q.sex !== p.sex && freeToWed(st, q);
    });
  if (!one) return `${f.name} holds nobody ${fullName(p)} might marry`;
  return hoursFrom(st, hh, f.house, new Map()) <= REACH ? null : `${f.name} lies beyond a day's walk`;
}
// The call by pawn id at farm fid (the verb, its check passed): tomorrow evening, the caller and the farm's household are asked to its
// yard, the caller from as far as it walks.
function callAt(st: State, id: number, fid: number) {
  const f = st.farmsteads[fid];
  if (f.household === null) throw new Error(`sim/occasions: farm ${fid} has no household to call on`);
  const host = st.households[f.household],
    g = guests(st, f, [id, ...host.members]);
  st.pawns[id].called = st.t;
  call(st, 'call', dayOf(st.t) + DAY, yard(st, f), g.ids, g.hours, [id]);
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    attend: Record<string, any>;
    callAt: Record<string, any>;
  }
}
// callAt(farmstead): walk to another household's farm within a day's walk and stay the evening (VB-1119)
register('callAt', {
  name: 'Call at a farm',
  does: "Walk to another household's farm and spend the evening.",
  check: (st: State, c) => free(st, c.actor) || cannotCall(st, c.actor, c.target),
  run: (st: State, c) => callAt(st, c.actor, c.target),
});
// attend(occasion): set out for the occasion with id `target` (sim/occasions; source 'occasion'), leaving the work in hand, walk to a spot
// about it and stand there until its end; told by the player before its hour, it sets out in time (goInTime)
register('attend', {
  name: 'Attend',
  does: 'Set out for an occasion and stand there until it ends.',
  check: (st: State, c) => free(st, c.actor) || cannotAttend(st, c.actor, c.target),
  run: (st: State, c) => {
    const a = st.agents[c.actor];
    if (c.source === 'player' && goInTime(st, c.actor, c.target)) return;
    const o = st.occasions.find((q) => q.id === c.target)!,
      over = o.asked.find((g) => g.id === a.id)?.boat;
    release(st, a);
    const [tile, x, y, until] = join(st, a, c.target);
    if (over) return emit(st, 'rowsOut', { a, to: tile, village: o.village, over }); // its journey there and home (sim/journeys outing)
    walkTo(st, a, tile, x, y);
    idle(st, a, until);
  },
});
export {
  OCCASIONS,
  REACH,
  VILLAGE_STEPS,
  villageTurn,
  wedding,
  funeral,
  harvestHome,
  harvestGuests,
  callMeetings,
  cannotAttend,
  join,
  occasionsDue,
  occasionLabel,
  call,
  yard,
  dayOf,
  onEnd,
  whereOf,
};
