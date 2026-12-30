// @sys sim/venues [agency]: the village's gatherings by custom (VB-522; split from sim/occasions, VB-1270): the ale evening a holder opens its house
import type { Household, Occasion, State, Village } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as Customs from './customs.ts';
import { DAY, YEAR, SEASON_DAYS, WEEK_DAYS, BREW, ALE_EVENING, RITE, EVENING, cal } from './rules.ts';
import { emit } from './events.ts';
import { issue, register } from './commands.ts';
import { next as rnd } from './rng.ts';
import { fullName, log, atFarm, age, unplanned } from './records.ts';
import { hoursBetween } from './villagehours.ts';
import { SOCIAL, addTie } from './ties.ts';
import * as Traits from './traits.ts';
import * as Encounters from './encounters.ts';
import { opinionOf, remember } from './relations.ts';
import { seaBetween, islandOf } from './sea.ts';
import { passageTo } from './boating.ts';
import { seen } from './finery.ts';
import * as Stores from './stores.ts';
import { free } from './agents.ts';
import { pourAle, showTreasures, owing, bookAll, warmth } from './feast.ts';
import type { Asked } from './occasions.ts';
import { OCCASIONS, call, yard, dayOf, onEnd, whereOf } from './occasions.ts';
import { atLeast, ofAge } from './ages.ts';
import { regard } from './regard.ts';
import { taughtAt, faithOf, faithAt } from './faith.ts';
import { churchesStanding } from './works.ts';
import { seasonKey } from './grants.ts';
import * as Holy from './holytime.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    spoke: { by: number; heard: number[]; said?: Said[] }; // said: filled by sim/stories with the story told
  }
}
// A story told to all: whom it is about, and what it did, in words
type Said = { about: number; what: string };
// The last rite held in a village (@state village.lastRite), for the card that tells of it: when it ended, who led it, those who came, the
// story told, the couples read out and the pairs who met there for the first time.
export interface LastRite {
  t: number;
  by: number;
  church?: string;
  came: number[];
  said: Said[];
  read: [number, number][];
  met: [number, number][];
}
// The village fields this module owns, declared beside their code (the shared record is src/types.ts's Village; TypeScript merges them).
declare module '../types.ts' {
  interface Village {
    lastRite?: LastRite;
    riteDays?: number[];
  }
}
//   for (its check, its asking, the holder's choice at its planning day, what its end pours and books) and the season's rite on the green
//   (its day, its asking, its leader and the ties to it), and the evening on the green of every game week (Kim, 27 Dec 2026), led as
//   the rite is; sim/occasions calls, sends and ends them
// @state village.riteDays: [spring, summer, winter] days (0-based) of a village's own rites, each within RITE.spread days after the season's day;
//   drawn when first asked, absent before (VB-775)
// @notstock village.riteDays: identity, links and membership

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/venues', {
  aleEvening: { keep: 'short', group: 'custom' }, // a holder's open house on a barrel of its ale (VB-522)
  rite: { keep: 'generation', group: 'custom' }, // the season's rite on a village green, and who led it (VB-522)
  missedRite: { keep: 'short', group: 'custom' }, // a household bound to go to the rite that kept everyone home (Kim, 28 Dec 2026)
  greenEvening: { keep: 'short', group: 'custom' }, // a game week's evening on a village green, and who led it (Kim, 27 Dec 2026)
});

// ---- the ale evening (VB-522; design.md, Where pawns meet: The ale evening) ----
// @state household.aleTried: the game hour at which the day began when its holder last asked to an ale evening and nobody could come (one
//   asking a day; Kim, 26 Dec 2026), or null; written only here
// @notstock household.aleTried: a date, no quantity held
declare module '../types.ts' {
  interface Household {
    aleTried: number | null;
  }
}
// The barrels household hh holds that no occasion called at its farm needs: those called keep a barrel for each BREW.guests asked or
// come (at least one). The occasions called are few (live only), so the walk is short.
function spareAle(st: State, hh: Household) {
  let kept = 0;
  for (const o of st.occasions)
    if (o.farm === hh.farmstead) kept += Math.max(1, Math.ceil((o.asked.length + o.come.length) / BREW.guests));
  return Stores.aleOf(st, hh) - kept;
}
// The ale evening called today in village v, or null.
function aleToday(st: State, v: number) {
  const day = dayOf(st.t);
  for (const o of st.occasions) if (o.kind === 'ale' && o.village === v && dayOf(o.start) === day) return o;
  return null;
}
// Why pawn id may not open its house for an ale evening now (the verb callAle), or null: it holds its household's farm, its
// household holds a barrel no occasion at its farm needs, the working day is not over, and no other farm of its village has one tonight.
function cannotCallAle(st: State, id: number) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household];
  if (!hh || hh.dissolved || hh.holder !== id) return "only a household's holder opens its house";
  const f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
  if (!f || f.household !== hh.id) return 'its household holds no farm of its own';
  if (cal(st.t).hour >= OCCASIONS.ale.from)
    return 'too late in the day: an ale evening is called before the end of work';
  if (Stores.aleOf(st, hh) < 1) return 'its household holds no barrel of ale';
  if (spareAle(st, hh) < 1) return 'its ale is kept for an occasion at its farm';
  if (hh.aleTried === dayOf(st.t)) return 'nobody could come when asked today';
  const o = aleToday(st, f.village);
  if (o) {
    if (o.farm === null) throw new Error(`sim/venues: the ale evening ${o.id} is held at no farm`);
    return `${st.farmsteads[o.farm].name} holds the village's ale evening tonight`;
  }
  return null;
}
// The ale evening as the page offers it at the holder's own house: why it may not be called now, or null, and, when it may be called,
// what to expect of it (Kim, 26 Dec 2026: costs and gains told before): `asked`
// (the neighbours who may come), `guests` (how many of them come on the average), `nobody` (the chance that none does), `goodwill`
// (the rations' worth their households would owe, a barrel's grain shared by all who drink), `status` (what that many guests add to the
// holder's standing), `treasures` (what each thinks better of the holder for the hangings it sees, 0 with none). It draws nothing.
function aleView(st: State, id: number) {
  const hid = st.pawns[id].household,
    why = cannotCallAle(st, id),
    hh = hid === null ? null : st.households[hid];
  if (why !== null || hh === null) return { why, expect: null };
  const { own, may } = mayCome(st, id, hh);
  let guests = 0,
    nobody = 1;
  for (const g of may) {
    guests += g.chance;
    nobody *= 1 - Math.min(1, g.chance);
  }
  guests = Math.min(guests, ALE_EVENING.guests);
  const goodwill = guests > 0 ? (BREW.grain * guests) / (guests + own.length) : 0;
  return {
    why,
    expect: { asked: may.length, guests, nobody, goodwill, status: guests * BREW.standing, treasures: seen(st, hh) },
  };
}
// How many of other households have said they come to the ale evening at farm f today, or null with none called there.
function aleGuests(st: State, f: number) {
  const o = st.occasions.find((x) => x.kind === 'ale' && x.farm === f && dayOf(x.start) === dayOf(st.t));
  if (!o) return null;
  return [...o.asked.map((x) => x.id), ...o.come].filter((id) => st.pawns[id].household !== st.farmsteads[f].household)
    .length;
}
VB.counter('aleCalled', 'Ale evenings called, each one pass over the live households (sim/occasions callAle, VB-522)');
// Who may come to holder id's ale evening tonight: `own`, its household's members old enough, and `may`, the adults of its village and of
// the villages within ALE_EVENING.reach walking hours of it (the table of walking hours), the near villages first, each with its walk and
// its chance to come by its own wish. A pawn on a journey or hungry at 0.5 or more stays at home. One pass over the live households.
function mayCome(st: State, id: number, host: Household) {
  const E = ALE_EVENING,
    f = st.farmsteads[host.farmstead],
    v = f.village,
    walk = new Map([[v, 0]]);
  if (st.villageHours)
    for (const u of st.villages) {
      const h = u.id === v ? 0 : hoursBetween(st, v, u.id);
      if (h < E.reach) walk.set(u.id, h);
    }
  const hoursTo = (u: number) => {
    const h = walk.get(u);
    if (h === undefined) throw new Error(`sim/venues: village ${u} is out of reach of village ${v}`);
    return h;
  };
  const by = new Map(); // village id to its households, in id order
  if (st.liveHouseholds === undefined) throw new Error('sim/venues: st.liveHouseholds is not built');
  for (const k of st.liveHouseholds) {
    const hh = st.households[k],
      u = hh.farmstead === null ? null : st.farmsteads[hh.farmstead].village;
    if (u === null || !walk.has(u) || hh === host) continue;
    if (!by.has(u)) by.set(u, []);
    by.get(u).push(hh);
  }
  const own = host.members.filter((m) => st.pawns[m].alive && atLeast(st, st.pawns[m], 'child')),
    may: { id: number; hours: number; chance: number }[] = [];
  const order = [...by.keys()].sort((a, b) => hoursTo(a) - hoursTo(b) || a - b);
  for (const u of order) {
    const h = hoursTo(u);
    for (const hh of by.get(u))
      for (const m of hh.members) {
        const p = st.pawns[m];
        if (!p.alive || !ofAge(st, p)) continue;
        VB.count.occasionAsked++;
        if (p.hunger >= 0.5 || st.agents[m].away !== undefined) continue;
        const chance =
          E.come * (0.5 + Traits.of(st, m, 'sociability')) * (1 + opinionOf(st, m, id)) * (1 - h / E.reach);
        may.push({ id: m, hours: h, chance });
      }
  }
  return { own, may };
}
// The holder id opens its house tonight (the verb callAle, its check passed): each who may come (mayCome) is asked in turn, a draw each,
// until ALE_EVENING.guests have said yes; the household's own come. One at work when it should set out stays too (canGo). Called only
// when someone said yes; returns the occasion or null.
function callAle(st: State, id: number) {
  const hid = st.pawns[id].household;
  if (hid === null) throw new Error(`sim/venues: pawn ${id} has no household to open`);
  const host = st.households[hid],
    f = st.farmsteads[host.farmstead],
    { own, may } = mayCome(st, id, host),
    ids = [...own],
    hours = own.map(() => 0);
  for (const g of may) {
    if (ids.length - own.length >= ALE_EVENING.guests) break;
    if (!(rnd(st.rng.occasions) < g.chance)) continue;
    ids.push(g.id);
    hours.push(g.hours);
  }
  if (ids.length === own.length) {
    host.aleTried = dayOf(st.t);
    return null;
  }
  VB.count.aleCalled++;
  return call(st, 'ale', dayOf(st.t), yard(st, f), ids, hours, [id]);
}
// A holder decides at its planning day's review (sim/plans' planReviewed, why 'day'; no pass of its own) whether to open its house: while
// its household holds a barrel, at ALE_EVENING.call × (0.5 + sociability) × (0.5 + ambition) a day, for the days its reviews are apart.
// The played pawn decides for itself (the verb, from the action bar).
VB.reviewStage({
  at: 120,
  owner: 'sim/venues',
  on: ['day'],
  note: 'an ale evening at the house',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id],
      id = hh.holder;
    if (id === null || id === undefined || !st.pawns[id].alive || unplanned(st, id)) return;
    if (Stores.aleOf(st, hh) < 1) return;
    const days = Math.max(1, Math.round((d.plan.nextReview - st.t) / DAY)),
      day = Math.min(
        1,
        ALE_EVENING.call * (0.5 + Traits.of(st, id, 'sociability')) * (0.5 + Traits.of(st, id, 'ambition')),
      );
    if (rnd(st.rng.occasions) >= 1 - (1 - day) ** days) return;
    if (cannotCallAle(st, id) === null) issue(st, { actor: id, verb: 'callAle', source: 'occasion' });
  },
});
// An ale evening ends: if a guest of another household came, the host pours its one barrel for those present (pourAle: the guests'
// memory, the host's standing), and each guest household owes the host's holder what its members drank, at its grain, as a feast books
// it (owing, bookAll). Told in the log.
function aleEnds(st: State, o: Occasion, present: number[], far: number) {
  if (o.farm === null) throw new Error(`sim/venues: the ale evening ${o.id} is held at no farm`);
  const f = st.farmsteads[o.farm],
    host = f.household === null ? null : st.households[f.household];
  if (!host) return;
  const guests = present.filter((id: number) => st.pawns[id].household !== host.id);
  if (!guests.length) return;
  const before = warmth(st, host, present),
    barrels = pourAle(st, f, present, 1);
  if (!barrels) return;
  const owed = new Map(),
    each = (barrels * BREW.grain) / present.length;
  for (const id of present) {
    const g = owing(st, host, st.pawns[id]);
    if (g) owed.set(g, (owed.get(g) || 0) + each);
  }
  const goodwill = bookAll(st, host, owed),
    treasures = showTreasures(st, host, present);
  const by = st.pawns[host.holder],
    from = far ? `, ${far} of them from other villages` : '';
  log(st, `${fullName(by)} opened ${f.name} for an ale evening: ${guests.length} came${from}.`, {
    kind: 'aleEvening',
    pawn: by.id,
    n: guests.length,
    gains: before({ barrels, food: 0, goodwill, treasures }),
    ...atFarm(f),
  });
}
// ---- the season's rite (VB-522; design.md, Where pawns meet: The season's rite) ----
// The days a rite may fall on: a season's day of RITE.days, and RITE.spread days after it (VB-775).
const riteDay = (c: Cal) => RITE.days.some((d) => c.season === d[0] && c.sday >= d[1] && c.sday <= d[1] + RITE.spread);
// A village's own three rite days (VB-775; design.md, The season's rite: On a village's own days), drawn once, the first time it is
// asked about, from the occasions stream: one within RITE.spread days after each of RITE.days. Plain data on the village.
function riteDaysOf(st: State, v: Village) {
  // lint-allow: owner sim/venues draws its villages' rite days
  if (!v.riteDays) v.riteDays = RITE.days.map((d) => d[1] + Math.floor(rnd(st.rng.occasions) * (RITE.spread + 1)));
  return v.riteDays;
}
// Does the culture of village v keep its own rite days (PRACTICES.riteDays), or the same days everywhere (VB-522 as built)?
function keepsOwnDays(st: State, v: Village) {
  return Customs.practiceOf(Customs.cultureAt(st, v.id), 'riteDays') === 'own';
}
// Does village v hold its rite today (c = the calendar day)?
function heldToday(st: State, v: Village, c: Cal) {
  const i = RITE.days.findIndex((d) => d[0] === c.season);
  return i >= 0 && c.sday === (keepsOwnDays(st, v) ? riteDaysOf(st, v)[i] : RITE.days[i][1]);
}
// ---- where the people gather (Kim, 27 Dec 2026: on the green until the first church is built, and in the church from then on) ----
type Churches = ReturnType<typeof churchesStanding>;
// Where village v gathers: at its church, of any size, before the door; on its green until one stands. The one door for it.
function commonPlace(st: State, v: Village, churches: Churches) {
  const fac = churches.get(v.id),
    tile = fac ? fac.tile : v.center;
  return {
    village: v.id,
    farm: null,
    tile,
    x: st.w.hx[tile] - (fac ? 4 : 0),
    y: st.w.hy[tile] + (fac ? 12 : 6),
    ...(fac ? { church: fac.kind } : {}),
  };
}
const gathers = (v: Village, churches: Churches) => !!v.green || churches.has(v.id);
const oneFaith = (st: State, a: number, b: number) => faithAt(st, a) === faithAt(st, b);
// In whose village the people of v keep their rites (Kim, 6 and 27 Dec 2026): their own with a church larger than a chapel; else the
// nearest that has one within RITE.reach walking hours; else their own, at the chapel or on the green; null with none of these. Only a
// church of their own faith counts (Kim, 30 Dec 2026; sim/faith).
function riteSeat(st: State, v: Village, churches: Churches) {
  const large = [...churches].filter(([id, fac]) => fac.kind !== 'chapel' && oneFaith(st, id, v.id)).map(([id]) => id);
  if (large.includes(v.id)) return v.id;
  let best = null,
    least = RITE.reach;
  if (st.villageHours)
    for (const id of large) {
      const h = hoursBetween(st, v.id, id);
      if (h < least || (h === least && (best === null || id < best))) [best, least] = [id, h];
    }
  return best ?? (gathers(v, churches) ? v.id : null);
}
// By village id, the village where its people keep their rites (riteSeat): those of one seat are a parish (sim/faith)
function parishes(st: State) {
  const churches = churchesStanding(st);
  return st.villages.map((v) => riteSeat(st, v, churches));
}
VB.counter('riteCalled', "Rites called on the villages' greens, three days a year (sim/occasions callRites, VB-522)");
// Whether the people of village v keep their rites anywhere
const keepsRites = (st: State, v: number) => riteSeat(st, st.villages[v], churchesStanding(st)) !== null;
// What lies ahead for the people of village v, for the page: the next evening of the week and the next rite of its parish, each with where
// it is, the days until it (0: today) and whether work rests for it. Reads only: a village whose own days are not drawn yet has no rite told.
function gatheringsAhead(st: State, vid: number) {
  const v = st.villages[vid],
    churches = churchesStanding(st),
    seat = riteSeat(st, v, churches),
    holy = taughtAt(st, vid, 'holydays'),
    out: { kind: 'evening' | 'rite'; village: number; church?: string; days: number; rest: boolean }[] = [];
  if (gathers(v, churches))
    out.push({
      kind: 'evening',
      village: vid,
      church: commonPlace(st, v, churches).church,
      days: WEEK_DAYS - 1 - (cal(st.t).sday % WEEK_DAYS),
      rest: holy > 1,
    });
  const at = seat === null ? null : st.villages[seat];
  if (at && (at.riteDays || !keepsOwnDays(st, at)))
    for (let days = 0; days < YEAR / DAY; days++)
      if (heldToday(st, at, cal(st.t + days * DAY))) {
        out.push({
          kind: 'rite',
          village: at.id,
          church: commonPlace(st, at, churches).church,
          days,
          rest: riteRests(st, at.id),
        });
        break;
      }
  return out;
}
// As a season begins (sim/clock), once each parish has settled what it teaches: the holy days of the season for which work rests laid on
// each village's plan (sim/holytime), its parish's rite and, held strictly, its own weekly evenings. The households' plans set the hours aside.
function planHolyDays(st: State) {
  const churches = churchesStanding(st),
    c = cal(st.t),
    first = c.day - c.sday;
  for (const v of st.villages) {
    const holy = taughtAt(st, v.id, 'holydays'),
      seat = riteSeat(st, v, churches),
      days: Holy.HolyDay[] = [];
    if (seat !== null && riteRests(st, seat)) {
      const i = RITE.days.findIndex((d) => d[0] === c.season),
        at = st.villages[seat],
        walk = seat === v.id ? 0 : hoursBetween(st, v.id, seat);
      if (i >= 0)
        days.push({
          day: first + (keepsOwnDays(st, at) ? riteDaysOf(st, at)[i] : RITE.days[i][1]),
          kind: 'rite',
          seat,
          hours: Holy.hoursOf(RITE.hour, RITE.hour + RITE.hours, walk),
        });
    }
    if (holy > 1 && gathers(v, churches))
      for (let d = WEEK_DAYS - 1; d < SEASON_DAYS; d += WEEK_DAYS)
        days.push({
          day: first + d,
          kind: 'evening',
          seat: v.id,
          hours: Holy.hoursOf(EVENING.hour - EVENING.holy, EVENING.hour, 0),
        });
    Holy.plan(st, v.id, seasonKey(c), days);
  }
}
// Whether work stops for the rite held in village vid: its parish's teaching (sim/faith), as a rule yes; and wherever its meeting has
// voted going to it a duty (sim/customs churchRule).
const riteRests = (st: State, vid: number) => taughtAt(st, vid, 'holydays') > 0 || Holy.isBound(st, vid);
// The households of those asked (`ids`) to the rite of village v who are bound to send someone: its own parish's, of a village that has
// voted it a duty, where a grown person is left to keep the house.
function boundTo(st: State, v: Village, ids: number[], seats: (number | null)[]) {
  const out = new Set<number>();
  for (const id of ids) {
    const hid = st.pawns[id].household,
      hh = hid === null ? null : st.households[hid],
      vid = !hh || hh.farmstead === null ? null : st.farmsteads[hh.farmstead].village;
    if (!hh || vid === null || seats[vid] !== v.id || !Holy.isBound(st, vid)) continue;
    if (hh.members.filter((m) => st.pawns[m].alive && ofAge(st, st.pawns[m])).length > 1) out.add(hh.id);
  }
  return [...out];
}
VB.counter('riteMissed', 'Households bound to go to a rite none of whom came (sim/venues missed)');
// The rite is over: whoever led it thinks a little less of the head of each household bound to send someone (o.bound) that kept everyone
// home, unless the sea lies between (Kim, 28 Dec 2026).
function missed(st: State, o: Occasion, leader: number) {
  for (const hid of o.bound ?? []) {
    const hh = st.households[hid];
    if (hh.dissolved || hh.holder === null || hh.farmstead === null || hh.holder === leader) continue;
    if (hh.members.some((m) => o.come.includes(m))) continue;
    if (seaBetween(st, st.farmsteads[hh.farmstead].house, o.tile)) continue;
    VB.count.riteMissed++;
    remember(st, leader, hh.holder, 'missedRite');
    log(
      st,
      `Nobody came to the rite from the household of ${fullName(st.pawns[hh.holder])}, though it is a duty there.`,
      {
        kind: 'missedRite',
        pawn: hh.holder,
        other: leader,
      },
    );
  }
}
VB.counter(
  'riteRowAsk',
  'Households with a boat asked to a rite in a church over the sea, each way found (sim/venues rowers)',
);
// Those who go by boat to the rite in a church larger than a chapel over the sea (Kim, 29 Dec 2026: up to RITE.row hours, a day's outing): of
// each household with a boat whose village keeps its rites in no such church, to the nearest of those held today its boat comes to; its adults by
// their wish as to their own, RITE.boat of them at most, one left to keep the house, none already going to a rite today (`going`). Whole hours,
// so that they are there by noon.
function rowers(st: State, held: Village[], churches: Churches, seats: (number | null)[], going: Set<number>) {
  const out = new Map<number, { id: number; hours: number; boat: NonNullable<Asked['boat']> }[]>(),
    large = (vid: number | null) => vid !== null && churches.has(vid) && churches.get(vid)!.kind !== 'chapel',
    to = held.filter((v) => large(v.id));
  if (!to.length) return out;
  for (const k of st.liveHouseholds ?? []) {
    const hh = st.households[k],
      f = hh.farmstead === null ? null : st.farmsteads[hh.farmstead];
    if (!f || !hh.boat || large(seats[f.village])) continue;
    let best = null;
    for (const v of to) {
      if (!oneFaith(st, v.id, f.village)) continue;
      const at = churches.get(v.id)!.tile;
      if (islandOf(st.w, at) === islandOf(st.w, f.house)) continue;
      VB.count.riteRowAsk++;
      const over = passageTo(st, hh, v.id, at);
      if (over && over.hours <= RITE.row && (!best || over.hours < best.over.hours)) best = { v, over };
    }
    if (!best) continue;
    const grown = hh.members.filter((m) => st.pawns[m].alive && ofAge(st, st.pawns[m])),
      crew = grown
        .filter((m) => faithOf(st.pawns[m]) === faithAt(st, best.v.id))
        .filter((m) => !going.has(m) && st.agents[m].away === undefined && st.pawns[m].hunger < 0.5)
        .filter((m) => rnd(st.rng.occasions) < Holy.comes(st, m, 'rite', f.village))
        .slice(0, Math.min(RITE.boat, grown.length - 1));
    if (!out.has(best.v.id)) out.set(best.v.id, []);
    for (const id of crew) {
      going.add(id);
      out.get(best.v.id)!.push({ id, hours: Math.ceil(best.over.hours), boat: best.over.boat });
    }
  }
  return out;
}
// Aa village id to the rites its adults may go to: [the village that holds it, walking hours, the share of their wish], their own first
function ritesFor(st: State, held: Village[], seats: (number | null)[]) {
  const to = new Map<number, [number, number, number][]>();
  for (const v of st.villages) {
    const own = keepsOwnDays(st, v),
      seat = seats[v.id],
      list: [number, number, number][] = [];
    for (const g of held) {
      if ((g.id !== seat && !own && seat !== null) || !oneFaith(st, g.id, v.id)) continue;
      const h = g.id === v.id ? 0 : st.villageHours ? hoursBetween(st, v.id, g.id) : Infinity;
      if (h <= RITE.reach) list.push([g.id, h, own && g.id !== seat ? 1 - h / RITE.reach : 1]);
    }
    list.sort((a, b) => Number(b[0] === seat) - Number(a[0] === seat) || a[1] - b[1] || a[0] - b[0]);
    if (list.length) to.set(v.id, own ? list : list.slice(0, 1));
  }
  return to;
}
// On a rite's day, at midnight (sim/clock): each village that keeps rites (riteSeat) and whose day it is calls one; the adults whose rite
// it is come, each at RITE.come + RITE.piety × its piety, however far they walk. Under 'common' days, those of a village with no place of
// its own (a lone farm) within RITE.reach walking hours of a rite go to the nearest. Under 'own' days, the adults of any other village
// within RITE.reach come too, at that chance times (1 - walk / RITE.reach), to one rite a day (their own first). One pass over the live
// households.
function callRites(st: State) {
  const c = cal(st.t),
    days = st.villages.filter((v) => heldToday(st, v, c));
  if (!days.length) return;
  const churches = churchesStanding(st),
    seats = st.villages.map((v) => riteSeat(st, v, churches)),
    held = days.filter((v) => seats[v.id] === v.id);
  if (!held.length) return;
  const asked = new Map(), // a village to {ids, hours}
    going = new Set<number>(),
    to = ritesFor(st, held, seats);
  const ask = (g: number, m: number, home: number, h: number, scale: number) => {
    const p = st.pawns[m];
    if (!p.alive || !ofAge(st, p) || going.has(m) || faithOf(p) !== faithAt(st, g)) return;
    VB.count.occasionAsked++;
    if (!(rnd(st.rng.occasions) < Holy.comes(st, m, 'rite', home) * scale)) return;
    going.add(m);
    if (!asked.has(g)) asked.set(g, { ids: [], hours: [] });
    asked.get(g).ids.push(m);
    asked.get(g).hours.push(h);
  };
  if (st.liveHouseholds === undefined) throw new Error('sim/venues: st.liveHouseholds is not built');
  for (const k of st.liveHouseholds) {
    const hh = st.households[k],
      vid = hh.farmstead === null ? null : st.farmsteads[hh.farmstead].village,
      list = vid === null ? null : to.get(vid);
    if (!list) continue;
    for (const m of hh.members)
      for (const [g, h, share] of list) {
        ask(g, m, vid as number, h, share);
        if (going.has(m)) break;
      }
  }
  const day = dayOf(st.t),
    over = rowers(st, held, churches, seats, going);
  for (const v of held) {
    const rows = over.get(v.id) ?? [],
      a = asked.get(v.id) ?? (rows.length ? { ids: [], hours: [] } : null);
    if (!a) continue;
    for (const r of rows) {
      a.ids.push(r.id);
      a.hours.push(r.hours);
    }
    VB.count.riteCalled++;
    const rests = riteRests(st, v.id),
      o = call(st, 'rite', day, commonPlace(st, v, churches), a.ids, a.hours, [], 0, rests),
      bound = rests ? boundTo(st, v, a.ids, seats) : [];
    if (bound.length) o.bound = bound;
    for (const r of rows) o.asked.find((g) => g.id === r.id)!.boat = r.boat;
    Holy.lay(st, o);
  }
}
// The rite's leader: of those standing at it, the holder highest in piety × regard (sim/regard; read now, stored nowhere but in its event); with
// no holder there, whoever stands highest. Null when nobody stands there; else {id, heard (Encounters.said: all present but it)}.
function lead(st: State, o: Occasion) {
  let best = null,
    bv = -Infinity;
  for (const id of Encounters.present(st, o.id)) {
    const p = st.pawns[id],
      holder = p.household !== null && st.households[p.household].holder === id,
      v = (holder ? 1e6 : 0) + Traits.of(st, id, 'piety') * regard(p, 'rite');
    if (v > bv) {
      bv = v;
      best = id;
    }
  }
  return best === null ? null : { id: best, heard: Encounters.said(st, o.id, best) };
}
// What is led ends (the rite, the evening on the green): those who heard the leader each gain SOCIAL.ties.rite to it, one way and to it
// only; told in the log as `kind`, in `words`.
const ledEnds =
  (kind: 'rite' | 'greenEvening', words: string) =>
  (st: State, o: Occasion, led: ReturnType<typeof lead>, present: number[], far: number, said?: Said[]) => {
    if (!led) return;
    for (const id of led.heard) if (st.pawns[id].alive) addTie(st, id, led.id, SOCIAL.ties.rite);
    emit(st, 'spoke', { by: led.id, heard: led.heard, said }); // what the leader says is known to all who heard (sim/stories, VB-523)
    const v = st.villages[o.village],
      by = st.pawns[led.id],
      from = far ? `, ${far} of them from other villages` : '';
    log(st, `${words} ${whereOf(st, o)}, led by ${fullName(by)}: ${present.length} came${from}.`, {
      kind,
      pawn: by.id,
      n: present.length,
      village: v.id,
    });
  };
// ---- the village evening (Kim, 27 Dec 2026; design.md, Where pawns meet: The evening on the green) ----
// The day of the evening: the last day of a game week.
const eveningDay = (c: Cal) => c.sday % WEEK_DAYS === WEEK_DAYS - 1;
VB.counter('eveningCalled', "Evenings called on the villages' greens, one a game week (sim/venues callEvenings)");
// On the last day of a game week, at midnight (sim/clock): each village with a green or a church calls its evening there (commonPlace);
// its adults come, each at EVENING.come × (0.5 + its sociability). Those of a village with neither (a lone farm) go to the nearest within
// EVENING.reach walking hours. One pass over the live households.
function callEvenings(st: State) {
  const churches = churchesStanding(st),
    greens = st.villages.filter((v) => gathers(v, churches));
  if (!greens.length) return;
  const to = new Map<number, [number, number] | null>(); // a village id to [the village it gathers in, walking hours], or null
  const greenOf = (vid: number) => {
    let at = to.get(vid);
    if (at !== undefined) return at;
    at = gathers(st.villages[vid], churches) ? [vid, 0] : null;
    if (!at && st.villageHours)
      for (const g of greens) {
        const h = hoursBetween(st, vid, g.id);
        if (h <= EVENING.reach && (!at || h < at[1])) at = [g.id, h];
      }
    to.set(vid, at);
    return at;
  };
  if (st.liveHouseholds === undefined) throw new Error('sim/venues: st.liveHouseholds is not built');
  const asked = new Map<number, { ids: number[]; hours: number[] }>(); // a village to those who come
  for (const k of st.liveHouseholds) {
    const hh = st.households[k],
      at = hh.farmstead === null ? null : greenOf(st.farmsteads[hh.farmstead].village);
    if (!at) continue;
    for (const m of hh.members) {
      const p = st.pawns[m];
      if (!p.alive || !ofAge(st, p)) continue;
      VB.count.occasionAsked++;
      if (!(rnd(st.rng.occasions) < Holy.comes(st, m, 'evening', at[0]))) continue;
      let a = asked.get(at[0]);
      if (!a) asked.set(at[0], (a = { ids: [], hours: [] }));
      a.ids.push(m);
      a.hours.push(at[1]);
    }
  }
  const day = dayOf(st.t);
  for (const v of greens) {
    const a = asked.get(v.id);
    if (!a) continue;
    VB.count.eveningCalled++;
    // where its parish holds holy days strictly it begins before the day's work is done, and who goes leaves the work
    const holy = taughtAt(st, v.id, 'holydays') > 1;
    const place = commonPlace(st, v, churches);
    Holy.lay(st, call(st, 'evening', day, place, a.ids, a.hours, [], holy ? -EVENING.holy : 0, holy));
  }
}
onEnd('ale', { end: (st: State, o, pre, present, far) => aleEnds(st, o, present, far) });
const riteEnds = ledEnds('rite', 'The rite');
onEnd('rite', {
  before: lead,
  end: (st: State, o, led: ReturnType<typeof lead>, present, far) => {
    const said: Said[] = [],
      read: [number, number][] = [];
    riteEnds(st, o, led, present, far, said);
    if (!led) return;
    missed(st, o, led.id);
    const villages = parishes(st).flatMap((seat, v) => (seat === o.village ? [v] : []));
    emit(st, 'parishMet', { villages, present, where: `at the rite ${whereOf(st, o)}`, read });
    st.villages[o.village].lastRite = {
      t: st.t,
      by: led.id,
      church: o.church,
      came: present,
      said,
      read,
      met: o.met ?? [],
    };
  },
});
onEnd('evening', { before: lead, end: ledEnds('greenEvening', 'The village evening') });
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    callAle: Record<string, any>;
  }
}
// callAle: the actor, its household's holder, opens its house tonight for an ale evening on a barrel no occasion at its farm needs
// (sim/occasions, VB-522); its village and the villages within reach are asked
register('callAle', {
  name: 'Call an ale evening',
  does: 'Open the house tonight for an ale evening on a barrel spare.',
  check: (st: State, c) => free(st, c.actor) || cannotCallAle(st, c.actor),
  run: (st: State, c) => callAle(st, c.actor),
});
const X_PAGE = ['aleView', 'aleGuests', 'gatheringsAhead'] as const;
export {
  keepsRites,
  X_PAGE as PAGE,
  aleView,
  aleGuests,
  spareAle,
  cannotCallAle,
  callAle,
  riteDay,
  callRites,
  eveningDay,
  gatheringsAhead,
  callEvenings,
  parishes,
  planHolyDays,
};
