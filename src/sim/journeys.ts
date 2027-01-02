// @sys sim/journeys [agency]: a stay whose bed is where its leg ends (VB-287; design.md, Between villages: A journey, Provisions and the season):
import { fireSeason } from './climate.ts';
import * as Hand from './hand.ts';
import type {
  Household,
  Village,
  State,
  Agent,
  Stay,
  Consignment,
  Gift,
  GiftStop,
  FetchedGift,
  CarriedGift,
  Pawn,
  Job,
  Booth,
  VerbArgs,
  SaleRound,
  SmithTrip,
} from '../types.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { cal, DAY, WORK, SPEED, TRAVEL, HEALTH, BOOTH, RITE, setsOut } from './rules.ts';
import type { Asked } from './occasions.ts';
import { journey, journeyGoals, planJourney } from './journeyplan.ts';
import type { Outcome } from './journeyplan.ts';
import { byHand } from './steps.ts';
import { CHILD } from './roles.ts';
import { on, emit } from './events.ts';
import { issue, register } from './commands.ts';
import { hexSteps } from './hex.ts';
import { personEvent, age, isLiving, notLivingWhy, fullName } from './records.ts';
import { hoursBetween } from './villagehours.ts';
import { driveHome, leaveHerds } from './grazing.ts';
import * as Lying from './lying.ts';
import { dealtIn } from './credit.ts';
import * as Stores from './stores.ts';
import * as Yields from './yields.ts';
import * as Targets from './targets.ts';
import { passed } from './traffic.ts';
import * as Road from './roadpots.ts';
import { receive } from './exchange.ts';
import { placeOf, tileAt, travelling, stayOf, stayIn, fetched, endTile, underWay, boatJourney } from './pose.ts';
import {
  placeAtHome,
  restOnRoad,
  walkLeg,
  turnTo,
  setDown,
  stop,
  waitIndoors,
  standBy,
  release,
  goHome,
  free,
} from './agents.ts';
import { askBed, hostWhy } from './hosting.ts';
import { goingHome, restingOnRoad } from './standing.ts';
import { atLeast, AGES, rationOf } from './ages.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { route, routeCost, hasRoute } from './routes.ts';
import { BOATS, canCross, islandOf } from './sea.ts';
import { boatWith, seaShore } from './drying.ts';
import type { Passage } from './boating.ts';
import { boatLeft, passage, aboard } from './boating.ts';
import * as Kin from './records.ts';
import { restsToday } from './worn.ts';
import { ate, nightCost } from './hunger.ts';
import { spare } from './spare.ts';
import * as M_sim_building from './building.ts';
import * as Sites from './sites.ts';
import type { StakedSite } from './sites.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    leftDay: { pawn: number; why?: string }; // why: the stay's, when a stay opened (open)
    lodged: Stay;
    // a maker on its round stands at a buyer's door (sim/selling hands over, and sets stay.to to the next, or home)
    sellerArrives: { stay: Stay };
    ferryArrives: { rower: number; brings: number };
    // a load of grain bought is taken up, n of it, for the goods brought and the days of work promised (sim/foodbuy)
    fetchPaid: {
      buyer: Household;
      seller: Household;
      n: number;
      lots: { good: string; n: number; grade?: number }[];
      days: number;
    };
    sellerHome: { stay: Stay }; // the round is over: what was paid and what is unsold go into the seller's stores
    smithReached: { stay: Stay }; // the one with a household's tools, or come for them, stands at the smithy (sim/mending)
    smithDone: { stay: Stay }; // and is home again
    smithFell: { stay: Stay }; // or died on the way
    packShort: { stay: Stay; need: number; give: (rations: number) => void }; // a pack short of the day's meal (sim/journeys' carry)
    partyIn: { party: number; hh: Household; good: string; n: number }; // a trading party's load put in its carrier's store (sim/tradeparty shares it)
  }
}
// The agent fields this module owns, declared beside their code (the shared record is src/types.ts's Agent; TypeScript merges them).
declare module '../types.ts' {
  interface Agent {
    away?: number;
    packing?: any;
  }
}
// The nights a pawn spends away from its household's house (VB-783; merged back from sim/journeys, Kim 13 Dec 2026, Principle 16: only
// journeys opened, provisioned and closed them): the open stays (a journey's, a bed where its leg ends, and a lodger's, a bed at a place
// or a guest's in another house), their packs and meals; a lodger's stay by the verbs lodge and comeHome, its day away, and its
// judgement to stake a booth at its bed (VB-1172). A guest's bed is sim/hosting's.

// @tunable AWAY: sleeping away from home (VB-783; design.md, Sleeping away from home): pack, the rations a pawn away carries at most (12 days of the
// 30 rations a back carries, the rest of the load being tools and seed); walk, the walking hours there and back over which a place is
// worked from a bed there rather than from home (a third of the working day); yard, the steps from its house within which a pawn is at
// home and packs from its barn (VB-1175: the house and the tiles about it, where the barn and the woodpile stand)
const AWAY = { pack: 12, walk: 4, yard: 1 };
// ---- cooking on the road (Kim, 22 Dec 2026: travellers cook a rough meal; with a pot in the pack a full one) ----
// A spare pot of household hh's to stay j's pack, where the pack has none: what the pack holds then feeds as far as the pot cooks it
function packPot(st: State, j: Stay, hh: Household | undefined) {
  if (!Road.registered() || j.pot || !hh || hh.dissolved) return;
  for (const r of Road.ROAD) {
    const pot = r.lend(st, hh);
    if (!pot) continue;
    j.food *= Road.rate(pot) / Road.rate(null);
    j.pot = pot;
    return;
  }
}
// Stay j's pot broken on the road: the rest of its pack is cooked on the fire, and feeds that much less
function potBroken(st: State, j: Stay) {
  if (!Road.registered() || !j.pot) return;
  j.food *= Road.rate(null) / Road.rate(j.pot);
  delete j.pot;
}
// Stay j's pot home to household hh's store
function potHome(st: State, j: Stay, hh: Household) {
  const r = j.pot && Road.roadPot(j.pot);
  if (r && j.pot && !hh.dissolved) r.back(st, hh, j.pot);
  delete j.pot;
}
// Acts this module's pawns choose (going home, coming home from a stay, work at it) go through the verbs (AGENTS.md, Every act is a pawn's).

// ---- the stays (design.md, Moving to new land, Sleeping away from home) ----
// @state st.away[]: the open stays, in the order they began (by id), each {id, pawn, why, bed, roof, food, from, to}: why 'move', 'carry',
//   'fetch', 'haul' or 'visit' for a journey (VB-287, VB-291, VB-461, VB-849, VB-289), else the lodger's (the caller's word: 'work', 'visit'); bed the
//   tile it sleeps at, null on the road (a journey's bed is where its leg ends, sim/agents' bed); roof 'none', 'booth', 'house' (a
//   guest's) or 'barn' (a guest's in its host's barn, VB-295); food the rations of its pack, parts the grain it was taken as, by crop (VB-962: home as
//   grain, or lying where it fell);
//   from the farm it left (a lodger's household's), or null; to the tile it walks to (a journey:
//   the house of the pawn's household, a carrier's receiver's, a fetcher's stop; a lodger: its bed). A journey's carrier or fetcher
//   also holds its gift and back (VB-291, VB-461: fetchGift); a lodger its jobs (the keys of the tasks it is away for), walk (the hours
//   from its house to its bed, its estimate when it set out), host (a guest's: the household whose house or barn it sleeps in), back (true
//   once it has turned for home), carry (absent, or {good: n}: what it made away and brings home at the stay's end, a salt trip's salt; sim/saltpan)
//   and, for a stay at an occasion (VB-295: the gathering), until (the game hour from which it turns for
//   home: it takes no work, and waits at its bed to be asked to the occasion's days). A journey's course by its kind is read from
//   JOURNEYS (below, VB-1409), keyed by why; a stay keeps only the word. Plain data, saved; a save with st.journeys loads them as stays.
//   When a journey's legs start and stop is its pawn's (st.legDue, VB-473): a walk that stops for the night, a wait on the road until
//   6:00. A visit (VB-289) also holds
//   village (the one visited), back (false until it has arrived there), stay (the days it has still to stay as a guest) and guest
//   (true while it is there).
// @state st.awaySeq: number; the next stay's id; ids are never reused (a save's journeySeq)
// @state agent.away @cache: the id of the pawn's open stay, absent when it is at home: st.away's index, a cache written only here
// A pawn's stay begins: it is in st.away, and its agent knows it.
function open(st: State, s: Stay) {
  st.away.push(s);
  st.agents[s.pawn].away = s.id;
  // a stay opened (a lodge, a journey or a visit: sim/journeys) ends any walk home to pack for another (VB-2088: the 40-year save, year 20)
  st.agents[s.pawn].packing = undefined;
  emit(st, 'leftDay', { pawn: s.pawn, why: s.why }); // its tasks at home to the others (sim/day; VB-1758)
}
// The game hour by which pawn id, away now, is reckoned home, or null when it is at home: its stay's own end where it has one, else as long
// as the food it took lasts, as its pack was measured for the trip.
function homeBy(st: State, id: number) {
  const s = st.agents[id].away === undefined ? undefined : st.away.find((x) => x.pawn === id);
  return s ? Math.max(st.t + 1, s.until ?? st.t + Math.max(0.5, s.food) * DAY) : null;
}
// A new stay's id (st.awaySeq): ids are never reused.
const nextStay = (st: State) => st.awaySeq++;
// ---- consignments (Kim, 25 Dec 2026: heads may ask at any hour, "as long as the physical travel is done within the plan and within
// working hours"): a fetch, a haul or a gift carried that was agreed outside a day's walking (sim/rules setsOut). Its goods are set aside
// at once, as on a journey, and its bearer stays at home, at work or asleep; the trip is a journey of the household's plan, which sets it
// out at 6:00 (sendOut) ----
// @state st.consignments[]: the consignments agreed and not yet set out, in the order they were agreed, each {id (from st.awaySeq), pawn
//   (who is to go), why ('fetch', 'haul' or 'carry', as its stay's will be), from (its household), to (the household of its gift), dest
//   ({village, farm} it goes to, farm null for a village's store; null for its own village's green), hours (the way there), sea (whether it
//   was agreed to go by boat), gift (as a stay's)}. Written here only: made by consign, gone as it sets out (leaveOn) or is let go
//   (dropConsignment). Plain data, saved.
type Dest = Consignment['dest'];
// The way of household hh's bearer to `dest` now: its hours by land, or with no way by land the passage its boat gives to the farmstead
function wayTo(st: State, hh: Household, dest: Dest): { hours: number; boat?: Stay['boat'] } {
  if (dest === null) return { hours: 1 };
  const hours = hoursBetween(st, st.farmsteads[hh.farmstead].village, dest.village),
    over = Number.isFinite(hours) || dest.farm === null ? null : passage(st, hh, dest.farm);
  return over ?? { hours };
}
const whyOf = (gift: Gift) => (fetched(gift) ? (gift.haul ? 'haul' : 'fetch') : 'carry');
function consign(st: State, pawn: number, from: Household, to: Household, dest: Dest, gift: Gift): Consignment {
  const { hours, boat } = wayTo(st, from, dest),
    e: Consignment = {
      id: nextStay(st),
      pawn,
      why: whyOf(gift),
      from: from.id,
      to: to.id,
      dest,
      hours,
      sea: !!boat,
      gift,
    };
  st.consignments.push(e);
  return e;
}
const consignmentOf = (st: State, id: number | undefined) => st.consignments.find((e) => e.id === id) ?? null;
// The fetch pawn `pawn` is named for in its own household's plan: one it was named for in a household it has left is another's to make
const consignedTo = (st: State, pawn: number) =>
  st.consignments.find((e) => e.pawn === pawn && e.why === 'fetch' && e.from === st.pawns[pawn].household);
// Consignment e sets out now with pawn a, at home
function leaveOn(st: State, e: Consignment, a: Agent): Outcome {
  const { hours, boat } = wayTo(st, st.households[e.from], e.dest);
  if (!boat && !Number.isFinite(hours)) return { away: 'no way over the sea was open' }; // the ice, or its boat is out: it waits
  setDown(st, a);
  st.consignments.splice(st.consignments.indexOf(e), 1);
  setOut(st, a, st.households[e.from], st.households[e.to], false, hours, e.gift, boat);
  return null;
}
// Consignment e will not be made: what was set aside for it goes back, or lies for the hands of the one it is owed to (unfetched)
function dropConsignment(st: State, e: Consignment) {
  st.consignments.splice(st.consignments.indexOf(e), 1);
  letGo(st, st.households[e.from], e.gift);
}
// Gift g, which household hh was to bear or fetch, goes nowhere
function letGo(st: State, hh: Household, g: Gift) {
  if (fetched(g)) return unfetched(st, g);
  const f = st.farmsteads[hh.farmstead],
    why = { kind: 'gift', back: st.farmsteads[st.households[g.to].farmstead].name };
  putBack(st, hh.dissolved ? st.villages[f.village] : hh, g, g.n, f.house, why, g.parts);
}
// Pawn a of household `old` sets out to `dest` with, or for, `gift` of household `to`: now, within a day's walking (sim/rules setsOut)
// and not on its day of rest, else as a journey of its household's plan at the next 6:00, what it is for being set aside at once (consign).
// With no way there, by land or by its boat, nobody goes (it would wait on the shore and starve): what was set aside is let go. Who asks looks for a way first.
function sendOut(st: State, a: Agent, old: Household, to: Household, dest: Dest, gift: Gift) {
  const { hours, boat } = wayTo(st, old, dest);
  if (!boat && !Number.isFinite(hours)) return letGo(st, old, gift);
  if (setsOut(st.t) && !restsToday(st, a.id)) {
    setDown(st, a);
    setOut(st, a, old, to, false, hours, gift, boat);
    return;
  }
  const e = consign(st, a.id, old, to, dest, gift),
    site = !fetched(gift)
      ? st.farmsteads[to.farmstead].house
      : gift.village !== undefined
        ? st.villages[gift.village].center
        : gift.stops[0].at;
  planJourney(st, old.id, a.id, { kind: 'errand', site, consignment: e.id }, byHand(st, old.id));
}
declare module '../types.ts' {
  interface PawnTask {
    consignment?: number; // a consignment's: its id in st.consignments (sim/journeys)
  }
}
// The walking hours of consignment e: there and back to each place, a load at a time; a gift carried, there and back
function carryHours(st: State, e: Consignment) {
  const g = e.gift;
  if (!fetched(g)) return 2 * e.hours;
  const home = st.farmsteads[st.households[e.from].farmstead].house,
    far = (at: number) => 2 * Math.max(e.hours, hexSteps(st.w, home, at) / SPEED);
  if (g.village !== undefined) return far(st.villages[g.village].center) * loads(g.stops[0].left);
  return g.stops.reduce((h, s) => h + far(s.at) * loads(s.left), 0);
}
const loads = (n: number) => Math.max(1, Math.ceil(n / TRAVEL.load - 1e-9));
// Who of household hh makes a consignment whose goer cannot, or -1 (sim/gifts, a later module, gives the question at load)
let bearer: (st: State, hh: Household, fetching: boolean) => number = () => -1;
const onBearer = (fn: typeof bearer) => (bearer = fn);
journey('sim/journeys', 'errand', 2075, {
  noun: 'errand',
  name: 'Fetch or bring goods',
  icon: 'walk',
  same: (s, _who, goal) => s.what.goal.consignment === goal.consignment,
  any: true,
  off: 'The goods were not fetched or brought',
  goer: (st, hh, goal) => bearer(st, hh, consignmentOf(st, goal.consignment)?.why === 'fetch'),
  hours: (st, hh, who, goal) => {
    const e = consignmentOf(st, goal.consignment);
    return e ? carryHours(st, e) : 0;
  },
  setOut: (st, hh, who, goal) => {
    const e = consignmentOf(st, goal.consignment),
      a = st.agents[who];
    if (!e) return 'nothing is left to fetch';
    if (a.fetching !== undefined) return 'a small child is to be fetched home first';
    return leaveOn(st, e, a);
  },
});
// After the hour's journeys have set out (sim/clock): a consignment whose journey has left its household's plan, called off or taken out
// of it, or whose household is gone, is not made, and what was set aside for it is let go
function strayConsignments(st: State) {
  for (const e of [...st.consignments])
    if (
      st.households[e.from].dissolved ||
      !journeyGoals(st, e.from, 'errand').some((goal) => goal.consignment === e.id)
    )
      dropConsignment(st, e);
}
// Stay `stay`'s bed is tile `bed` (null: on the road) under `roof`, a guest of household `host` (absent: no one's guest).
function bedAt(stay: Stay, bed: null | number, roof: string, host?: number) {
  if (host !== undefined) stay.host = host;
  stay.bed = bed;
  stay.roof = roof;
  if (host === undefined) delete stay.host;
}
// Stay `stay` has turned for home (`back` true), or not yet.
const turn = (stay: Stay, back: boolean) => {
  stay.back = back;
};
// A lodger's stay becomes a journey: what was the lodger's goes (its tasks, walk, host, turn and occasion).
function unlodge(stay: Stay) {
  delete stay.jobs;
  delete stay.walk;
  delete stay.host;
  delete stay.back;
  delete stay.until;
}
// @state st.away[].boat: absent, or {hh, home, far}: the journey goes by household hh's boat, kept on shore tile `home`, and lands at
//   `far`, the landing by the village it goes to (Kim, 25 Dec 2026: boats between islands; sim/boating). The boat is out for as long as
//   the journey is, on the side of the water its rower is, and is not fished from (sim/drying). Set as the journey opens (setOut).
// @state st.away[].ferry: absent, or {home, far}: the shores of the boat another rows this pawn over in, to its new home (moved) or to a
//   site over the sea and home again (crewOut)
// @state st.away[].brings: absent, or, on a journey 'ferry' on its way out, the pawn it is to bring back (sim/ferrying)
// Stay `stay`'s pawn, rowed by another until now, has the boat itself.
function takeOver(stay: Stay, boat: NonNullable<Stay['boat']>) {
  stay.boat = boat;
  delete stay.ferry;
}
// Stay s ends: out of st.away and the index.
function close(st: State, s: Stay) {
  const next = crewOf(st, s).find((x) => x !== s);
  if (s.boat && next)
    takeOver(next, s.boat); // the boat is with the rest of its crew
  else boatLeft(st, s);
  st.away.splice(st.away.indexOf(s), 1);
  st.agents[s.pawn].away = undefined;
}
// Stay j's pack topped up to `want` rations from the grain above the seed of the households `from`, in turn (cooked on the road: a
// ration away costs 1 / packRate of grain), with a spare pot of the first's when it has one.
function provide(st: State, j: Stay, from: Household[], want: number) {
  packPot(st, j, from[0]);
  const R = 1 / Road.packRate(st, j);
  for (const src of from) {
    const n = Math.min(want - j.food, spare(st, src, 'eat') / R);
    if (n > 1e-9) {
      if (!j.parts) j.parts = {};
      Stores.takeSpare(st, src, n * R, { kind: 'away', pawn: j.pawn }, j.parts);
      j.food += n;
    }
  }
}
// Journey j's pack for `days` on the road, and TRAVEL.spare more against delay as far as there is grain to spare: what is not eaten goes
// home (packHome). A lodger's pack has none (lodge): its days are its stay's length.
function provision(st: State, j: Stay, from: Household[], days: number) {
  if (days > 0) provide(st, j, from, (days + TRAVEL.spare) * rationOf(st, st.pawns[j.pawn]));
}
// What is left of stay j's pack as grain, by crop (VB-962): the crops it was taken as, in the same mix, for the rations left (each cost
// 1 / packRate of grain). Null when none is left (or an old save's pack, which has no crops).
function packLeft(st: State, j: Stay) {
  const n = j.food / Road.packRate(st, j),
    parts: Record<string, number> = {};
  const have = j.parts || {};
  let sum = 0;
  for (const c in have) sum += have[c];
  if (!(n > 1e-9) || !(sum > 0)) return null;
  for (const c in j.parts) parts[c] = (j.parts[c] * n) / sum;
  return { n, parts };
}
// What is left of the pack goes into the store of the household it came from, as the grain it was (home: the household's barn; with the
// household gone, its village's), not into meals: no grain becomes meals without a cook.
function packHome(st: State, j: Stay, hh: Household) {
  const g = packLeft(st, j); // at its pot's rate, so before the pot goes
  potHome(st, j, hh);
  if (!g) return;
  const at = hh.dissolved ? st.villages[st.farmsteads[hh.farmstead].village] : hh;
  Stores.put(st, at, 'grain', g.n, { kind: 'away', pawn: j.pawn }, g.parts);
}
VB.counter(
  'awayMeals',
  'Meals eaten from a pack by the pawns away from home, on a journey or lodging, a meal a day each (sim/journeys feedAway; VB-783)',
);
// The day's meal away (sim/clock, after the households' meals): each pawn away eats from its pack, a ration a day (half below 14). A
// lodger whose stay is over by its meal (stayOver) comes home.
// Its night has the cold of its roof (VB-785, sim/hunger nightCost): a booth's fire burns once for all who sleep in it.
function feedAway(st: State) {
  const { season } = cal(st.t - 1),
    fires = new Map();
  for (const j of st.away) {
    VB.count.awayMeals++;
    const p = st.pawns[j.pawn],
      need = rationOf(st, p);
    const r = j.pot && Road.roadPot(j.pot);
    if (r && j.pot && r.breaks(st, j.pot)) potBroken(st, j);
    // a carrier whose pack is short eats from the grain it carries (Kim, 12 Dec 2026; sim/journeys takes it from the gift)
    if (j.food < need - 1e-9) emit(st, 'packShort', { stay: j, need: need - j.food, give: (n) => (j.food += n) });
    const eat = Math.min(j.food, need);
    j.food = Math.max(0, j.food - eat);
    let fire = 0;
    const booth = j.roof === 'booth' ? M_sim_building.boothAt(st, j.bed) : null;
    if (booth) {
      if (!fires.has(booth)) fires.set(booth, M_sim_building.burnBooth(st, booth, fireSeason(st, j.bed ?? -1, season)));
      fire = fires.get(booth);
    }
    const cold = nightCost(st, j.bed ?? -1, season, j.roof, j.host == null ? null : st.households[j.host], fire);
    ate(st, p, eat, need, cold); // its drink it finds on its way (Kim, 26 Dec 2026: water is no task)
    if (j.bed !== null && !j.back && stayOver(st, j, eat < need - 1e-9))
      issue(st, { actor: j.pawn, verb: 'comeHome', source: 'pawn' });
  }
}
// Whether the boat `over` names (lodge's arg) is kept on its shore, fit for the sea
const boatAt = (st: State, over: NonNullable<VerbArgs['lodge']['over']>) =>
  !!st.households[over.hh] && seaShore(st, st.households[over.hh]) === over.home;
// ---- a lodger: a stay at a bed, by the verbs lodge and comeHome (design: Sleeping away from home) ----
// The walking hours between two tiles, by the route a pawn would take (its estimate of the walk).
const walkHours = (st: State, from: number, to: number) =>
  from === to
    ? 0
    : islandOf(st.w, from) !== islandOf(st.w, to) && !hasRoute(st, from, to)
      ? (BOATS.pace * hexSteps(st.w, from, to) + BOATS.put) / SPEED // over the sea, by a boat
      : routeCost(st.w, route(st, from, to)) / SPEED;
const houseOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead].house;
// The pack for `days` planned away: a ration a day, at most AWAY.pack.
const packOf = (st: State, p: Pawn, days: number) => Math.min(days, AWAY.pack) * rationOf(st, p);
// Why pawn id cannot lodge at tile `at` (args {why, days, jobs, host, barn, until, walk}), or null: it is at home with a household that has a farm, the
// household can spare the whole pack from its food above its seed (one with nothing to spare sends nobody), and a guest's bed is in a
// house of another household whose head says yes (it does not dislike the guest).
function lodgeWhy(st: State, id: number, at: number, args: VerbArgs['lodge'] | undefined) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household],
    o: VerbArgs['lodge'] = args || {};
  if (st.agents[id].away !== undefined) return `pawn ${id} is away from home already`;
  if (!hh || hh.dissolved || hh.farmstead === null) return `pawn ${id} has no home to go out from`;
  if (typeof o.why !== 'string' || !o.why) return 'a stay names why the pawn is away';
  if (!(Number.isInteger(o.days) && o.days >= 1)) return 'a stay plans a whole number of days, one or more';
  if (o.jobs !== undefined && !Array.isArray(o.jobs)) return 'the tasks of a stay must be a list';
  if (o.until !== undefined && !(o.until > st.t)) return 'a stay for an occasion ends after now';
  if (o.walk !== undefined && !(o.walk >= 0)) return 'a walk is a number of hours';
  if (o.barn && (o.host === undefined || o.host === null)) return "a bed in a barn is in a host's barn";
  if (o.host !== undefined && o.host !== null) {
    const host = st.households[o.host];
    if (host && host.id === hh.id) return `there is no other household ${o.host} to stay with`;
    const why = hostWhy(st, id, host);
    if (why) return why;
  } else if (o.over && !boatAt(st, o.over)) return 'there is no boat to go over the sea by';
  else if (!(Number.isInteger(at) && at >= 0 && at < st.w.N)) return `there is no tile ${at}`;
  else {
    // a booth's bed (VB-784): for its household and whom its maker let in, BOOTH.sleeps at most
    const b = M_sim_building.boothAt(st, at);
    if (b) {
      if (!M_sim_building.boothOpenTo(st, b, id)) return `the booth at tile ${at} is not for pawn ${id}`;
      if (st.away.filter((s) => s.bed === at && s.roof === 'booth').length + packingFor(st, b, at) >= BOOTH.sleeps)
        return `the booth at tile ${at} sleeps ${BOOTH.sleeps}, and its beds are taken`;
    }
  }
  const R = 1 / Road.packRate(st, null),
    food = spare(st, hh, 'eat') / R;
  return food + 1e-9 < packOf(st, p, o.days) ? `the household has no food to spare for the pack` : null;
}
// The pawns booth b is open to that walk home to pack for a bed at tile `at` (agent.packing, VB-1175): its beds are theirs already.
function packingFor(st: State, b: Booth, at: number) {
  let n = 0;
  if (b.by === null) throw new Error(`booth at tile ${b.tile} has no household`);
  for (const id of [...st.households[b.by].members, ...b.guests]) {
    const t = st.agents[id] && st.agents[id].packing;
    if (t && t.at === at && (t.args.host === undefined || t.args.host === null)) n++;
  }
  return n;
}
// The roof over a bed on tile b: a standing booth's (VB-784), else the open sky.
const roofAt = (st: State, b: number) => {
  return M_sim_building.boothAt(st, b) ? 'booth' : 'none';
};
// The booth at tile t is gone (sim/building's rot): the stays that slept under it are under the open sky.
const unroof = (st: State, t: number) => {
  for (const s of st.away) if (s.bed === t && s.roof === 'booth') s.roof = 'none';
};
// Booth b is raised (sim/building): the stays at its tile under the open sky that it is open to sleep under its roof, BOOTH.sleeps at most.
function roofOver(st: State, b: Booth) {
  let n = st.away.filter((s) => s.bed === b.tile && s.roof === 'booth').length;
  for (const s of st.away)
    if (n < BOOTH.sleeps && s.bed === b.tile && s.roof === 'none' && M_sim_building.boothOpenTo(st, b, s.pawn)) {
      s.roof = 'booth';
      n++;
    }
}
// A lodger's own judgement (VB-1172; design: a stay of more than a night or two wants a booth): one that will sleep under the open sky
// at its bed for more than BOOTH.worth nights, where no booth stands or is staked, stakes one there (the verb raiseBooth, as the played
// pawn may), and works its wood and its raising before the tasks it came for. The played pawn's own rule is the player's while it is
// commanded or its automatic behaviour is off (unplanned).
function stakeIfRough(st: State, a: Agent, days: number) {
  const s = stayOf(st, a.id);
  // a lodger's (a journey's bed is no bed under the open sky)
  if (!s || !s.jobs || s.roof !== 'none' || s.host !== undefined || s.bed === null || !(days > BOOTH.worth)) return;
  if (Kin.unplanned(st, a.id) || M_sim_building.stakedAt(st, s.bed)) return;
  const bid = st.boothSeq;
  if (issue(st, { actor: a.id, verb: 'raiseBooth', target: s.bed, source: 'pawn' }) === true)
    s.jobs.unshift(`clearsite:o${bid}`, `timber:o${bid}`, `timber:o${bid}b`, `booth:o${bid}`);
}
// Pawn a lodges (the verb `lodge`, its only caller): it lets go of what it has in hand, takes its pack from its household's food above
// the seed, and its stay is open; the verb walks it to its bed (sim/agents' goHome reads the bed). With args.host its bed is that
// household's house, roof 'house'; else tile `at`, under the open sky until a booth is built there.
function lodge(st: State, a: Agent, at: number, args: VerbArgs['lodge']) {
  const p = st.pawns[a.id];
  if (p.household === null) throw new Error(`pawn ${a.id} has no household to lodge from`);
  const hh = st.households[p.household],
    host = args.host === undefined || args.host === null ? null : st.households[args.host],
    b = host ? houseOf(st, host) : at,
    s: Stay = {
      id: nextStay(st),
      pawn: a.id,
      why: args.why,
      bed: b,
      roof: host ? 'house' : roofAt(st, b),
      food: 0,
      from: hh.farmstead,
      to: b,
      jobs: [...(args.jobs || [])],
      walk: args.walk === undefined ? walkHours(st, houseOf(st, hh), b) : args.walk,
    };
  if (host) s.host = host.id;
  if (host && args.barn) s.roof = 'barn';
  if (args.until !== undefined) s.until = args.until;
  if (args.over) {
    const { home, far } = args.over;
    if (boatJourney(st, st.households[args.over.hh])) s.ferry = { home, far };
    else s.boat = args.over; // the first of the crew has the boat
  }
  setDown(st, a);
  provide(st, s, [hh], packOf(st, p, args.days));
  open(st, s);
  emit(st, 'lodged', s); // its stay is open, its pack taken at the house (sim/gathering: its dealer loads, VB-302)
}
// @state agent.packing: absent, or {at, args}: the lodge it was asked to make while away from its house (VB-1175, from VB-302): it walks
//   home, and packs there (the verb lodge again, from its door). Its household's store is in its barn, so the pack and a dealer's load
//   are taken where the household's goods are, never from where the pawn happened to stand.
// Whether pawn a stands at its household's house, or in its yard (AWAY.yard).
const atHouse = (st: State, a: Agent) => {
  const hid = st.pawns[a.id].household;
  if (hid === null) throw new Error(`pawn ${a.id} has no household to be at the house of`);
  return hexSteps(st.w, tileAt(st, ...placeOf(st, a)), houseOf(st, st.households[hid])) <= AWAY.yard;
};
// Pawn a, asked to lodge while away from its house, will pack at home first (the verb lodge walks it there: no stay is open yet).
function homeToPack(st: State, a: Agent, at: number, args: VerbArgs['lodge']) {
  setDown(st, a);
  a.packing = { at, args };
}
// Pawn a is home with a lodge to pack for: it lodges now, from its door, if it still may (else it stays home).
function packed(st: State, a: Agent) {
  const t = a.packing;
  a.packing = undefined;
  if (!t || !st.pawns[a.id].alive) return;
  issue(st, { actor: a.id, verb: 'lodge', target: t.at, args: t.args, source: 'pawn' });
}
// Why pawn id cannot come home from a stay, or null: it lodges away and has not turned for home yet.
function comeHomeWhy(st: State, id: number) {
  const s = stayOf(st, id);
  return s && s.bed !== null && !s.back ? null : `pawn ${id} is not lodging away from home`;
}
// Pawn a turns for home (the verb `comeHome`, its only caller): its bed is its household's house again; the verb walks it there, now in
// the working hours, else when its day starts (dayAway). Its stay ends when it is home (atBed).
// Those who went over the sea in one boat go home in it together.
function comeHome(st: State, a: Agent) {
  const s = stayIn(st, a.id);
  turn(s, true);
  for (const x of crewOf(st, s)) turn(x, true);
}
// ---- the crew of a site over the sea (sim/sites, its `landing`): rowed over in one boat, lodging there, and home again in it ----
// The stays of the crew of stay s, its own among them; none for a stay on foot. Those of one household out to a rite are a crew too (outing).
const crewOf = (st: State, s: Stay) =>
  s.boat || s.ferry
    ? st.away.filter(
        (x) =>
          (x.boat || x.ferry) &&
          (s.why === 'rite' ? x.why === 'rite' && x.from === s.from : x.why === 'site' && x.bed === s.bed),
      )
    : [];
// The crew of stay s sets out for home once all of it is free, while the sea is open and the day long enough (sim/agents goHome).
function crewHome(st: State, s: Stay) {
  const crew = crewOf(st, s),
    busy = (a: Agent) => !!a.job || !!a.path || travelling(a);
  if (crew.some((x) => busy(st.agents[x.pawn]))) return;
  for (const x of crew) issue(st, { actor: x.pawn, verb: 'goHome', source: 'pawn' });
}
// The workers of site s over the sea set out, once a day: those of its party who live with the boat, are free at home and are spared, in one
// boat, for as long as its work wants, their packs last and the sea stays open in a normal winter.
function crewOut(st: State, s: StakedSite, day: number) {
  const hid = st.pawns[s.leader].household,
    hh = hid === null ? null : st.households[hid],
    crew = s.party.all.filter((id) => {
      const a = st.agents[id];
      return (
        st.pawns[id].household === hid &&
        s.tried[id] !== day &&
        Sites.worksAt(st, s, id) &&
        !Kin.unplanned(st, id) &&
        a.away === undefined &&
        a.occasion === null &&
        !travelling(a) &&
        !a.job &&
        atHouse(st, a) &&
        Kin.leaves(st, id)
      );
    });
  if (!hh || !crew.length) return;
  const days = siteDays(st, s, crew.length),
    over = Sites.passageOver(st, s, days);
  for (const id of crew) s.tried[id] = day;
  if (!over) return;
  const args = { why: 'site', days, jobs: Sites.jobKeys(s), walk: over.hours, over: over.boat };
  for (const id of crew) issue(st, { actor: id, verb: 'lodge', target: s.booth, args, source: 'pawn' });
}
// The days a site's work wants of `workers`, at most a pack's
const siteDays = (st: State, s: StakedSite, workers: number) =>
  Math.max(1, Math.min(AWAY.pack, Math.ceil(Sites.hoursLeft(st, s) / (workers * (WORK[1] - WORK[0])))));
// Whether lodger s's stay is over at its meal: its household changed (it wed, its head died: from is no longer its farm), it went hungry
// (`hungry`: its pack fell short) or is ill (health below HEALTH.riskBelow), or its pack is down to the walk home's ration (none for a walk
// home within the day: it eats at home that night).
function stayOver(st: State, s: Stay, hungry: boolean) {
  const p = st.pawns[s.pawn],
    hh = p.household === null ? null : st.households[p.household];
  if (!hh || hh.dissolved || hh.farmstead !== s.from) return true;
  if (hungry || p.health < HEALTH.riskBelow) return true;
  if (s.walk === undefined) return false; // no walk named: its pack is never down to the walk home's ration
  return s.food <= rationOf(st, p) * (Math.ceil(s.walk / TRAVEL.dayWalk) - 1) + 1e-9;
}
// The working day of the pawns away (sim/clock, before the household's day): of the free pawns `idle`, each lodger takes the first open
// task of those its stay names, and no other (no chore of its house, no help, no idling about); one with none left, or turned for home,
// walks home. The others, for the household's day; `idle` itself when none is away.
function dayAway(st: State, idle: Agent[]) {
  let rest: Agent[] | null = null;
  for (let i = 0; i < idle.length; i++) {
    const a = idle[i];
    if (a.away === undefined || travelling(a)) {
      if (rest) rest.push(a);
      continue;
    }
    const s = stayIn(st, a.id);
    if (!s.jobs && s.until === undefined) {
      // a journey's stay (a carrier's, a fetcher's: no tasks named) between its legs, as one opened this very step: its course is the
      // journey's (sim/journeys), not a lodger's day (the extended tier's bands, 27 Nov 2026: market tiny seed 7 threw here)
      if (rest) rest.push(a);
      continue;
    }
    if (!rest) rest = idle.slice(0, i);
    if (s.back) {
      if (s.boat || s.ferry) crewHome(st, s);
      else issue(st, { actor: a.id, verb: 'goHome', source: 'pawn' });
      continue;
    }
    if (s.until !== undefined) {
      // at an occasion's bed (VB-295): it waits to be asked to its days, and turns for home once they are over
      if (st.t >= s.until) issue(st, { actor: a.id, verb: 'comeHome', source: 'pawn' });
      continue;
    }
    let got = false;
    for (const key of s.jobs ?? []) {
      const j = st.jobs.get(key);
      if (j && issue(st, { actor: a.id, verb: 'work', target: key, source: 'planner' }) === true) {
        got = true;
        break;
      }
    }
    // its work is done, or none is open; one whose booth is staked at its bed waits for its wood and its raising to be posted (VB-1172),
    // but not for another household's
    const staked = M_sim_building.stakedAt(st, s.bed);
    if (got || (staked && (s.why !== 'salt' || s.jobs?.includes(`booth:o${staked.booth}`)))) continue;
    // over the sea: not while one of the crew still works, nor too late in the day to row home (it sleeps there once more)
    const crew = crewOf(st, s);
    if (crew.some((x) => st.agents[x.pawn].job) || (crew.length && (st.t % DAY) + (s.walk ?? 0) > WORK[1])) continue;
    issue(st, { actor: a.id, verb: 'comeHome', source: 'pawn' });
  }
  return rest || idle;
}
// The site workers' lodging (VB-787; design.md, Settling in steps, 3): of the free pawns `idle` in the first hours of the working day, a
// member of a site's party who works there (sim/sites worksAt), its trail blazed, whose walk there and back is over AWAY.walk, lodges at
// the site's booth tile with a pack for the days its work wants (AWAY.pack at most), the site's jobs its stay's: there it stakes and
// raises its booth (stakeIfRough) and works; with none open it comes home (dayAway). Tried once a day a pawn (site.tried), so one whose
// household cannot spare the pack stays and works at home. One near enough works there from home, as any job. The pawns not set out.
function siteLodgers(st: State, idle: Agent[], c: Cal) {
  if (!st.sites.length || c.hour < WORK[0] || c.hour >= WORK[0] + 2) return idle;
  const day = Math.floor(st.t / DAY);
  let out: Agent[] | null = null;
  for (let i = 0; i < idle.length; i++) {
    const mine = Sites.siteOf(st, idle[i].id);
    if (mine && mine.landing !== undefined && mine.stage === 'building' && mine.booth !== null) crewOut(st, mine, day);
  }
  for (let i = 0; i < idle.length; i++) {
    const a = idle[i],
      s = a.away === undefined && !travelling(a) ? Sites.siteOf(st, a.id) : null,
      keep = () => out && out.push(a);
    if (a.away !== undefined && Sites.siteOf(st, a.id)?.landing !== undefined && stayOf(st, a.id)?.why === 'site') {
      out ||= idle.slice(0, i); // just rowed out (crewOut)
      continue;
    }
    if (
      !s ||
      restsToday(st, a.id) ||
      s.landing !== undefined ||
      s.stage !== 'building' ||
      s.booth === null ||
      s.tried[a.id] === day ||
      !Sites.worksAt(st, s, a.id)
    ) {
      keep();
      continue;
    }
    s.tried[a.id] = day;
    const hid = st.pawns[a.id].household,
      hh = hid === null ? null : st.households[hid],
      walk = hh && hh.farmstead !== null ? walkHours(st, houseOf(st, hh), s.booth) : 0;
    if (2 * walk <= AWAY.walk) {
      keep();
      continue;
    }
    const days = siteDays(st, s, s.party.all.filter((id: number) => Sites.worksAt(st, s, id)).length);
    const args = { why: 'site', days, jobs: Sites.jobKeys(s), walk };
    if (!Kin.leaves(st, a.id)) {
      keep(); // the last keeper at home with a child under 7 weighs the stay, which brings the child nothing, and walks (VB-1693)
      continue;
    }
    if (issue(st, { actor: a.id, verb: 'lodge', target: s.booth, args, source: 'pawn' }) === true)
      out ||= idle.slice(0, i);
    else keep();
  }
  return out || idle;
}
// A pawn away has come to its bed (sim/agents' arrived): one that turned for home is home, and its stay ends; what is left of its pack
// goes into its household's meals, and the herds it brought home are by the farm.
function atBed(st: State, a: Agent) {
  const s = stayOf(st, a.id);
  if (!s || !s.back || s.bed === null) return;
  const hid = st.pawns[a.id].household;
  if (hid === null) throw new Error(`pawn ${a.id} has no household to go home to`);
  const hh = st.households[hid];
  close(st, s);
  packHome(st, s, hh);
  madeHome(st, s, hh);
  driveHome(st, hh, a.id, true);
}
// What stay s's pawn made away and carried home into household hh's store (a salt trip's salt, sim/saltpan)
function madeHome(st: State, s: Stay, hh: Household) {
  for (const good in s.carry) Stores.put(st, hh, good, s.carry[good], good === 'salt' ? 'saltboil' : 'away');
}
// What sim/agents tells of the pawns away (sim/events): one away is at its bed; a booth over beds is gone or raised.
on('atBed', 'sim/journeys', atBed);
// A pawn away made a good there (sim/saltpan: a salt trip's boiling): it carries it, to bring home at its stay's end.
function carryAway(st: State, e: { stay: Stay; good: string; n: number }) {
  const stay = e.stay;
  if (!stay.carry) stay.carry = {};
  stay.carry[e.good] = (stay.carry[e.good] || 0) + e.n;
}
on('carryAway', 'sim/journeys', carryAway);
on('homeToPack', 'sim/journeys', packed); // VB-1175: home, with a lodge to pack for
on('boothGone', 'sim/journeys', unroof); // VB-784: a booth rotted away
on('boothRaised', 'sim/journeys', roofOver); // VB-1172: a booth raised where pawns lodge
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    comeHome: Record<string, any>;
    lodge: {
      over?: { hh: number; home: number; far: number };
      barn?: any;
      days?: any;
      host?: any;
      jobs?: string[];
      until?: any;
      walk?: any;
      why?: any;
    };
  }
}
// lodge(tile, {why, days, jobs, host}) (VB-783; design.md, Sleeping away from home): walk to the tile and sleep there, working only
// the tasks `jobs` names, on a pack of a ration a day for `days` (at most AWAY.pack) from the household's food above its seed; with
// `host`, a guest in that household's house (in its barn with `barn`), with its head's yes (lodgeWhy); with `until`, at an
// occasion's bed until that hour (VB-295); `walk`, the hours there by the walker's estimate, else by its route
register('lodge', {
  name: 'Lodge away',
  does: 'Go out to work away from home for some days, on a pack of food, as a guest or in a booth.',
  check: (st: State, c) => free(st, c.actor) || lodgeWhy(st, c.actor, c.target, c.args),
  run: (st: State, c) => {
    const a = st.agents[c.actor];
    if (!atHouse(st, a)) {
      homeToPack(st, a, c.target, c.args); // it packs at its house (VB-1175, from VB-302)
      return goHome(st, a);
    }
    lodge(st, a, c.target, c.args);
    stakeIfRough(st, a, c.args.days);
    goHome(st, a); // to its bed
  },
});
// comeHome: a pawn lodging away turns for home, now in the working hours or when it is outdoors, else at 6:00; its stay ends at home
register('comeHome', {
  name: 'Come home',
  does: 'A person lodging away turns for home.',
  check: (st: State, c) => notLivingWhy(st, c.actor) || comeHomeWhy(st, c.actor),
  run: (st: State, c) => {
    const a = st.agents[c.actor],
      h = cal(st.t).hour,
      s = stayIn(st, a.id);
    comeHome(st, a);
    if (s.boat || s.ferry) return; // with its crew, once all are free (dayAway)
    if (a.inside && (h < WORK[0] || h >= WORK[1])) return; // it walks when its day starts (dayAway)
    release(st, a);
    goHome(st, a);
  },
});
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    visited: { pawn: number; village: number };
  }
}
// The agent fields this module owns, declared beside their code (the shared record is src/types.ts's Agent; TypeScript merges them).
declare module '../types.ts' {
  interface Agent {
    fetching?: any;
    awaits?: any;
  }
}
// ---- journeys: setting out, the legs and their rests, arrival and the change of home (moved, a child born away, a small child fetched:
// VB-1240), a gift carried, fetched or hauled (VB-291, VB-461), the suitor's visit there and back (VB-289), and JOURNEYS, what each kind
// does of its own (VB-1409) ----

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/journeys', {
  setOut: { keep: 'generation' }, // a journey to a new home in another village (VB-287)
  arrived: { keep: 'generation' }, // the journey's end (VB-287)
  carrierAte: { keep: 'short' }, // a carrier ate from the grain it carried (Kim, 12 Dec 2026)
});

// The household of pawn id, which a pawn on a journey has (it walks to it, or for it).
function homeOf(st: State, id: number): Household {
  const h = st.pawns[id].household;
  if (h === null) throw new Error(`pawn ${id} has no household`);
  return st.households[h];
}
// The gift of a fetch or a haul (fetchStop, haulStop), and of a carry (delivered): each such journey holds one of its kind.
function fetchedOf(j: Stay): FetchedGift {
  const g = j.gift;
  if (!fetched(g)) throw new Error(`stay ${j.id} holds no fetched gift`);
  return g;
}
function carriedOf(j: Stay): CarriedGift {
  const g = j.gift;
  if (!g || fetched(g)) throw new Error(`stay ${j.id} holds no carried gift`);
  return g;
}
// Pawn `pawn`, already fetching (sim/gifts goFetch) or about to, fetches at `stop` too: false when it is on no fetch. A stop over the sea
// from where its journey goes is let go instead, as sendOut lets one with no way go: on foot it would wait for a boat until it starved.
// One away on another journey (a way to the smithy) has the stop added to the fetch that waits for it at home.
function addFetchStop(st: State, pawn: number, stop: GiftStop) {
  const away = stayOf(st, pawn),
    stay = away && fetched(away.gift) ? away : consignedTo(st, pawn);
  if (!stay || !fetched(stay.gift)) return false;
  const near = (tile: number) => hasRoute(st, tile, stop.at),
    far = 'dest' in stay ? (stay.sea ? stay.gift.stops[0].at : null) : (stay.boat?.far ?? null);
  if (near(houseOf(st, homeOf(st, pawn))) || (far !== null && near(far))) stay.gift.stops.push(stop);
  else unfetched(st, { ...stay.gift, stops: [stop] });
  return true;
}
// Pawn `pawn`, setting out to its new home in another village (a move's journey, not yet turned back), bears `stops` there (VB-675: a
// start in life lies where it was taken, and is carried): its journey becomes a fetch for household `to`, first to the place the
// first stop lies, a load at a time. False when it is not on such a journey.
// `farm`: only on the way from that farm; one more piece then goes beside what it is already to take up there (sim/heirlooms).
function bear(st: State, pawn: number, to: number, stops: GiftStop[], farm?: number) {
  const j = stayOf(st, pawn);
  if (j && farm !== undefined) {
    if (j.from !== farm) return false;
    const g = j.gift;
    if (j.why === 'fetch' && fetched(g) && g.to === to && g.stops[0]?.at === stops[0].at)
      return stops.every((s) => addFetchStop(st, pawn, s));
  }
  if (!j || j.why !== 'move' || j.back || j.to !== st.farmsteads[st.households[to].farmstead].house) return false;
  j.why = 'fetch';
  j.gift = { to, held: 0, parts: {}, stops };
  turn(j, false);
  j.to = stops[0].at;
  turnTo(st, st.agents[pawn], j.to);
  return true;
}
// ---- journeys (VB-287; design.md, Between villages: A journey, Provisions and the season): a stay whose bed is where its leg ends ----
// A pawn who dies away: its stay ends where it fell. A bearer's grain is put down there (VB-850; sim/lying), for the household it is the
// gift of to fetch; what lies at the stops goes back.
function dropStay(st: State, a: Agent) {
  const j = stayOf(st, a.id);
  if (!j) return;
  const k = kindOf(j);
  if (k.fall) k.fall(st, a, j);
  layPack(st, a, j);
  close(st, j);
}
// What is left of a pack, and what the pawn made away, lies where its bearer fell (sim/lying), for the household it came from to fetch (as
// a gift's grain is laid).
function layPack(st: State, a: Agent, j: Stay) {
  const g = packLeft(st, j),
    hh = st.pawns[a.id].household;
  if (g && hh !== null) layGift(st, a, g.n, g.parts, hh);
  if (hh !== null) for (const good in j.carry) layGift(st, a, j.carry[good], {}, hh, undefined, { good });
  if (hh !== null) potHome(st, j, st.households[hh]); // its pot to its household (not left lying: Proposed)
}
// A bearer who dies on the road lays n of grain (by crop, `parts`) down where he fell: the household `to`'s (its village's, if it is gone),
// a carried or fetched gift's receiver; a quarter hauled to the green is still its giver's (`to`) until it is in the store, but a loan's
// repayment hauled there is the store's (village `store`) once set aside (VB-1732).
function layGift(
  st: State,
  a: Agent,
  n: number,
  parts: Record<string, number>,
  to: number,
  store?: number,
  what: { good?: string; grade?: number } = {}, // another good than grain, and its grade
) {
  const hh = st.households[to],
    [x, y] = placeOf(st, a),
    at = tileAt(st, x, y);
  const owner =
    store !== undefined
      ? { type: 'village', id: store }
      : hh.dissolved
        ? { type: 'village', id: st.farmsteads[hh.farmstead].village }
        : { type: 'household', id: to };
  Lying.leaveGoods(st, { good: what.good, grade: what.grade, parts }, n, at, owner, { x, y });
}
// Walking hours from village `from` (null: the village whose centre is nearest tile `at`) to village v, by the table of walking hours
// (sim/routes); with no table, or no route by land within reach, the straight line from `at` at SPEED.
function hoursTo(st: State, from: number | null, at: number, v: number) {
  if (from === null && at >= 0)
    for (const u of st.villages)
      if (from === null || hexSteps(st.w, at, u.center) < hexSteps(st.w, at, st.villages[from].center)) from = u.id;
  const h = from !== null && st.villageHours ? hoursBetween(st, from, v) : Infinity;
  return Number.isFinite(h) ? h : (at >= 0 ? hexSteps(st.w, at, st.villages[v].center) : 0) / SPEED;
}
// Pawn a changed household (sim/heirs' moveTo), from household `old` (or none) to hh: it is released from its job and goes to its new
// home on foot. To another village (from no household: further than TRAVEL.dayWalk hours), on a journey; within one, home to the new
// door at once (one indoors at night walks when its day starts, at 6:00). A pawn already on the road walks on to the new home; one
// lodging away turns for home with its pack, from its bed. `carry` false: its provisions come from the new household (settlers, who walk
// on their stakes).
function moved(st: State, a: Agent, old: Household | null, hh: Household, carry = true) {
  const f = st.farmsteads[hh.farmstead];
  if (old) driveHome(st, old, a.id); // the old household's herds it had out are left by that farm (its herder is no longer a member)
  leaveHerds(st, a.id);
  if (travelling(a)) return retarget(st, a, f.house);
  if (a.fetching) {
    // fetching a small child of the household it joins, it walks home with it (VB-1240); a fetch of another household's is let go
    const f2 = a.fetching;
    if (
      f2.led
        ? goingHome(a) && a.path && endTile(st, a) === f.house
        : hh.members.some((m) => st.agents[m] && st.agents[m].awaits === a.id)
    )
      return;
    a.fetching = undefined;
  }
  const from = old ? st.farmsteads[old.farmstead] : null,
    boat = settlersBoat(st, a.id, old, hh) ?? aboard(st, from ? from.house : tileAt(st, ...placeOf(st, a)), f.house);
  if (Hand.held(a) > 0 && a.job && !boat) {
    // a hand with a load on its way home brings it in first, and then goes (VB-581: the load is carried, not booked from the road)
    if (!a.moving) a.moving = { old: old ? old.id : null, carry };
    return;
  }
  setDown(st, a);
  const s = stayOf(st, a.id);
  if (s) turn(s, true); // lodging away: it goes to the new home from its bed (VB-783)
  const at = tileAt(st, ...placeOf(st, a));
  if (from ? from.village !== f.village : hoursTo(st, null, at, f.village) > TRAVEL.dayWalk)
    return setOut(
      st,
      a,
      old,
      hh,
      carry,
      hoursTo(st, from ? from.village : null, at, f.village),
      null,
      boat ?? undefined,
    );
  const h = cal(st.t).hour,
    same = from !== null && from.id === f.id && !s;
  // a child under 7 does not go on its own: one of its new household of 7 or over takes it, or the first of them to join it (VB-1240)
  if (!same && young(st, a)) return void (fetch(st, a, hh) || wait(st, a, -1));
  // in its own house it is home already; indoors elsewhere at night, it walks at 6:00
  if (a.inside && (same || h < WORK[0] || h >= WORK[1])) waitIndoors(st, a, same);
  else issue(st, { actor: a.id, verb: 'goHome', source: 'pawn' });
  if (!young(st, a))
    for (const m of hh.members)
      if (st.agents[m] && st.agents[m].awaits === -1)
        issue(st, { actor: a.id, verb: 'fetchChild', target: m, source: 'pawn' });
}
// The boat a party moves over the sea by, from household `old` to its new one, hh, at its site (sim/sites `landing`): the old household's,
// which goes with them and is theirs from now, the first of them at its oars and the rest rowed in it. Null for any other move.
function settlersBoat(
  st: State,
  id: number,
  old: Household | null,
  hh: Household,
): Stay['boat'] | Stay['ferry'] | null {
  const s = Sites.siteOf(st, id);
  if (!old || !s || s.landing === undefined || st.farmsteads[hh.farmstead].house !== s.house) return null;
  const far = boatWith(st, old.id, hh.id, s.landing);
  if (far >= 0) return { hh: hh.id, home: s.landing, far };
  const out = boatJourney(st, hh)?.boat;
  return out ? { home: out.home, far: out.far } : null;
}
// @state st.away[].why, to, from, gift, village, stay, guest: a stay's journey fields, written here (st.away[], above)
// @state agent.moving @open: absent, or {old (the household it left, or null), carry}: a move it was told of with a load on its way home, made when
//   the load is in (VB-581); the pawn's household is already the new one.
function finishMove(st: State, a: Agent) {
  const { old, carry } = a.moving;
  a.moving = undefined;
  moved(st, a, old === null ? null : st.households[old], homeOf(st, a.id), carry);
}
// A child born to a mother away from home (VB-425; no teleporting): it is where she is, outdoors, and walks to its home as she does.
function placeBorn(st: State, a: Agent, mother: number, hh: Household) {
  const m = st.agents[mother];
  if (m.away === undefined) return waitIndoors(st, a, true);
  standBy(st, a, m);
  setOut(st, a, null, hh, false, hoursTo(st, null, tileAt(st, a.x, a.y), st.farmsteads[hh.farmstead].village));
}
// A journey starts: provisions from the household it leaves, its record, and the first leg now if a day's walking is left (6:00 to
// 16:00), else at the next 6:00, from where it stands. A fetch (VB-461) sets out from its own home, for the first place its gift lies.
// A lodger's stay becomes the journey, with what is left of its pack.
function setOut(
  st: State,
  a: Agent,
  old: Household | null,
  hh: Household,
  carry: boolean,
  hours: number,
  gift: Gift | null = null,
  boat?: Stay['boat'] | Stay['ferry'], // the boat it goes by to another island (sim/boating passage), or is rowed over in (aboard)
) {
  const p = st.pawns[a.id],
    f = st.farmsteads[hh.farmstead],
    fetch = fetched(gift),
    was = stayOf(st, a.id),
    to = fetch ? gift.stops[0].at : f.house,
    why = gift ? whyOf(gift) : 'move',
    from = old ? old.farmstead : null;
  const j: Stay = was || { id: nextStay(st), pawn: a.id, food: 0, to, why, bed: null, roof: 'none', from };
  if (was) {
    was.to = to;
    was.why = why;
    bedAt(was, null, 'none');
    was.from = from;
    unlodge(was);
  }
  if (gift) {
    j.gift = gift; // VB-291: {to (household), n (grain), parts (by crop)}; null from its arrival on, the pawn walking home
    turn(j, false);
  }
  if (boat) 'hh' in boat ? (j.boat = boat) : (j.ferry = boat);
  // provisions (design: Provisions and the season): a ration (half below 14) a day of walking, from the grain above the seed of the
  // household it leaves, never of the one it joins (VB-676: nothing is carried from a store the pawn has not reached); with none to give
  // it goes unprovisioned, and hungry. Settlers (carry false) walk on the stakes booked to their new household. A gift's bearer walks
  // there and back, and takes at least a day's meal (VB-461: a pawn working away from home carries its meal). Each takes TRAVEL.spare more
  const days = Math.ceil(hours / TRAVEL.dayWalk);
  provision(
    st,
    j,
    gift ? givers(old) : carry ? (old && !old.dissolved ? [old] : []) : [hh],
    gift ? Math.max(1, 2 * days) : days,
  );
  const left = old ? st.farmsteads[old.farmstead].name : 'where it stood';
  personEvent(
    st,
    a.id,
    'setOut',
    `Set out from ${left} for ${fetch ? gift.stops[0].name : f.name}, ${Math.round(hours)} hours' ${boat ? 'way by boat' : 'walk'}`,
    false,
  );
  stop(st, a); // a walk in hand (to a task it was released from) ends where it has come to: the journey sets out from there
  if (!was) open(st, j);
  startLeg(st, a, j);
}
// The household a gift's bearer sets out from, which provides his meal (sim/gifts: a carrier's, a fetcher's, a hauler's own).
function givers(old: Household | null) {
  if (!old) throw new Error('a gift is borne from a household');
  return [old];
}
// ---- the suitor's visit (VB-289; design.md, Between villages: The suitor's visit, Provisions and the season) ----
// The days away on a visit to a village `hours` off: there and back at a day for each TRAVEL.dayWalk hours, and TRAVEL.stay as a guest.
const visitDays = (hours: number) => 2 * Math.ceil(hours / TRAVEL.dayWalk) + TRAVEL.stay;
// Pawn a sets out on a visit to village v (sim/visits' due step, its only caller, carrying out the plan made by the verb `visit`): a
// journey to its green and back, on a ration a day
// away from its household's grain above the seed.
// by boat over the sea (`over`, sim/boating passageTo)
function visit(st: State, a: Agent, v: number, over: Passage | null = null) {
  const p = st.pawns[a.id],
    hh = homeOf(st, a.id),
    f = st.farmsteads[hh.farmstead],
    hours = over ? over.hours : hoursBetween(st, f.village, v),
    j: Stay = {
      id: nextStay(st),
      pawn: a.id,
      why: 'visit',
      bed: null,
      roof: 'none',
      food: 0,
      from: f.id,
      village: v,
      to: st.villages[v].center,
      back: false,
      stay: TRAVEL.stay,
    };
  if (over) j.boat = over.boat;
  setDown(st, a);
  provision(st, j, [hh], visitDays(hours));
  personEvent(
    st,
    a.id,
    'setOut',
    `Set out from ${f.name} to visit ${st.villages[v].name}, ${Math.round(hours)} hours' ${over ? 'way by boat' : 'walk'}`,
    false,
  );
  stop(st, a);
  open(st, j);
  startLeg(st, a, j);
}
// Pawn a rows over the sea to farmstead `to` of another island and back (sim/ferrying, its only caller): with one who moves there
// beside it, or to bring back pawn `brings`.
function ferry(st: State, a: Agent, to: number, over: Passage, brings?: number) {
  const hh = homeOf(st, a.id),
    f = st.farmsteads[hh.farmstead],
    j: Stay = {
      id: nextStay(st),
      pawn: a.id,
      why: 'ferry',
      bed: null,
      roof: 'none',
      food: 0,
      from: f.id,
      to: st.farmsteads[to].house,
      back: false,
      boat: over.boat,
      ...(brings === undefined ? {} : { brings }),
    };
  setDown(st, a);
  provision(st, j, [hh], 2 * Math.ceil(over.hours / TRAVEL.dayWalk));
  const text = brings === undefined ? 'with one who moves there' : `for ${fullName(st.pawns[brings])}`;
  personEvent(st, a.id, 'setOut', `Rowed from ${f.name} to ${st.farmsteads[to].name}, ${text}`, false);
  stop(st, a);
  open(st, j);
  startLeg(st, a, j);
}
// Pawn a goes with its household's boat to occasion o in a church over the sea (Kim, 29 Dec 2026; sim/occasions attend, by the event rowsOut):
// the first of them has the boat, the rest are rowed over in it. A day's outing: home the same evening, the legs going on past the end of work.
function outing(st: State, { a, to, village, over }: { a: Agent; to: number; village: number; over: Asked['boat'] }) {
  if (!over) return;
  const hh = homeOf(st, a.id),
    f = st.farmsteads[hh.farmstead],
    { home, far } = over,
    j: Stay = {
      id: nextStay(st),
      pawn: a.id,
      why: 'rite',
      bed: null,
      roof: 'none',
      food: 0,
      from: f.id,
      to,
      back: false,
      village,
      lasts: RITE.hour + RITE.hours + RITE.row + 1,
      ...(boatJourney(st, hh) ? { ferry: { home, far } } : { boat: { hh: hh.id, home, far } }),
    };
  provision(st, j, [hh], 1);
  personEvent(st, a.id, 'setOut', `Rowed from ${f.name} to the rite at ${st.villages[village].name}`, false);
  stop(st, a);
  open(st, j);
  startLeg(st, a, j);
}
// The rite is over: one who came to it over the sea sets out for home
function outingOver(st: State, { a }: { a: Agent }) {
  const j = stayOf(st, a.id);
  if (j && j.why === 'rite' && j.back && restingOnRoad(a)) startLeg(st, a, j);
}
on('rowsOut', 'sim/journeys', outing);
on('occasionOver', 'sim/journeys', outingOver);
// Pawn a sets out on a round with `sell` to the tile `to`, its first buyer's (sim/selling), `hours` of walking in all
const sellRound = (st: State, a: Agent, sell: SaleRound, to: number, hours: number) =>
  onRound(st, a, 'sell', { sell }, 'to sell', to, hours);
// Pawn a sets out to the smithy at tile `to`, with its household's worn tools or for the mended ones (sim/mending)
const smithTrip = (st: State, a: Agent, smith: SmithTrip, to: number, hours: number) =>
  onRound(st, a, 'smith', { smith }, smith.fetch ? 'for the mended tools' : 'to the smithy', to, hours);
// Pawn a sets out on a round of kind `why`, which comes back to the farm it left: a ration a day away from its household's grain above the
// seed.
function onRound(
  st: State,
  a: Agent,
  why: string,
  what: Pick<Stay, 'sell' | 'smith'>,
  words: string,
  to: number,
  hours: number,
) {
  const hh = homeOf(st, a.id),
    f = st.farmsteads[hh.farmstead],
    j: Stay = {
      id: nextStay(st),
      pawn: a.id,
      why,
      bed: null,
      roof: 'none',
      food: 0,
      from: f.id,
      to,
      back: false,
      ...what,
    };
  setDown(st, a);
  provision(st, j, [hh], Math.max(1, Math.ceil(hours / TRAVEL.dayWalk)));
  personEvent(st, a.id, 'setOut', `Set out from ${f.name} ${words}, ${Math.round(hours)} hours' walk`, false);
  stop(st, a);
  open(st, j);
  startLeg(st, a, j);
}
// A round walks on from a door: to tile `to`, the next buyer's, or (`back`) home
function walkOn(stay: Stay, to: number, back: boolean) {
  turn(stay, back);
  stay.to = to;
}
// The visitor arrives at the other village's green: the visit is his (sim/visits writes pawn.visited), and he rests there, its guest,
// until he walks home.
function visited(st: State, a: Agent, j: Stay) {
  const hh = homeOf(st, a.id),
    v = j.village;
  if (v === undefined) throw new Error(`visit ${j.id} has no village`);
  emit(st, 'visited', { pawn: a.id, village: v });
  turn(j, true);
  j.guest = true;
  j.to = st.farmsteads[hh.farmstead].house;
  const host = askBed(st, a.id, v);
  if (host) {
    // a guest in the host's house (roof 'house', the host's fire): he stands at its door for his nights there
    const house = st.farmsteads[host.farmstead].house;
    bedAt(j, house, 'house', host.id);
    return walkLeg(st, a, house);
  }
  restOnRoad(st, a);
}
// A guest's nights at the host's house are over: his bed is the road again.
function leaveHost(j: Stay) {
  bedAt(j, null, 'none');
}
// A journey's rest is over at 6:00: a guest with days to stay stays one more (he takes no work there), else the next leg sets out.
function legDue(st: State, a: Agent) {
  const j = stayIn(st, a.id),
    k = kindOf(j);
  if (k.morning && k.morning(st, a, j)) return;
  delete j.guest;
  if (j.host !== undefined) leaveHost(j);
  walkLeg(st, a, j.to);
}
// The first leg now if a day's walking is left (6:00 to 16:00), else at the next 6:00, from where the pawn stands (a wait on the road).
function startLeg(st: State, a: Agent, j: Stay) {
  const h = cal(st.t).hour;
  if (h >= WORK[0] && h < WORK[1] - 2) return walkLeg(st, a, j.to);
  restOnRoad(st, a);
}
// n of a gift's good `x` put into the store of `at`, by its grade; a village stores grain alone, so that another good, whose household is
// gone, is left lying at tile `tile` for the village's hands
function putBack(
  st: State,
  at: Household | Village,
  x: { good?: string; grade?: number },
  n: number,
  tile: number,
  why: { kind: string; [detail: string]: any },
  parts?: Record<string, number>,
) {
  if (x.good !== undefined && x.good !== 'grain' && !('members' in at))
    Lying.leaveGoods(st, x, n, tile, { type: 'village', id: at.id });
  else Stores.put(st, at, x.good ?? 'grain', n, x.grade === undefined ? why : { ...why, grade: x.grade }, parts);
}
// Pawn `by`, on its way to fetch for household `to`, carries `pay` out to the sale it fetches at tile `at` (sim/tradeparty): put on that
// stop, handed over there (paid). False when it fetches no such sale.
function carryOut(st: State, by: number, to: number, at: number, pay: NonNullable<GiftStop['pay']>) {
  return tagSale(st, by, to, at, { pay });
}
// The sale pawn `by` fetches at tile `at` for household `to` tagged (a price carried to it, the trading party it is fetched for:
// sim/tradeparty); false when it fetches no such sale not yet paid for.
function tagSale(st: State, by: number, to: number, at: number, tag: Pick<GiftStop, 'pay' | 'party'>) {
  const stop = saleStop(st, by, to, at);
  if (!stop) return false;
  Object.assign(stop, tag);
  return true;
}
// The stop of the sale at tile `at` that pawn `by` is on its way to fetch for household `to`, with no price carried to it yet, or undefined
function saleStop(st: State, by: number, to: number, at: number) {
  const j = underWay(st).find((x) => x.pawn === by && x.why === 'fetch' && x.gift?.to === to),
    g = j && fetched(j.gift) ? j.gift : null;
  return g ? [...g.stops].reverse().find((s) => s.at === at && s.as === 'sale' && !s.pay) : undefined;
}
// The one of household `to` who has just left to fetch its orders at tile `at` carries `pay` out: on the first of them it takes up there
// (sim/asks); false when none is on its way to one
function payFor(st: State, to: number, at: number, pay: NonNullable<GiftStop['pay']>) {
  for (const j of underWay(st)) {
    if (j.why !== 'fetch' || !fetched(j.gift) || j.gift.to !== to) continue;
    const stop = j.gift.stops.find((s) => s.at === at && s.as === 'sale' && !s.pay);
    if (stop) return !!Object.assign(stop, { pay });
  }
  return false;
}
// Whether pawn `by` is on its way to fetch a sale at tile `at` for household `to` (sim/tradeparty carries its price out with it)
const fetchesSale = (st: State, by: number, to: number, at: number) => saleStop(st, by, to, at) !== undefined;
// The grain fetcher's household `buyer` carried out to stop s handed over: into the store of the household it pays (into its village's
// once it is gone), the price of what lies there (Kim, 22 Dec 2026: a trading party carries its grain).
function paid(st: State, s: GiftStop, buyer: Household, n: number) {
  const pay = s.pay;
  delete s.pay;
  if (pay && pay.lots)
    emit(st, 'fetchPaid', { buyer, seller: st.households[pay.to], n, lots: pay.lots, days: pay.days ?? 0 });
  if (!pay) return;
  const seller = st.households[pay.to],
    f = st.farmsteads[seller.farmstead],
    at = seller.dissolved ? st.villages[f.village] : seller;
  for (const x of pay.ware ?? [])
    putBack(st, at, x, x.n, f.house, { kind: 'sale', from: st.farmsteads[buyer.farmstead].name });
  if (!(pay.n > 1e-9)) return;
  Stores.put(st, at, 'grain', pay.n, { kind: 'sale', from: st.farmsteads[buyer.farmstead].name }, pay.parts);
}
VB.counter(
  'fetchTrips',
  'Journeys looked over for one of a household already on its way to fetch (sim/journeys outFetching)',
);
// Whether one of household hh is out to fetch something already, or about to be: what he carries out went with him as he left home, or is
// packed for it (sim/foodbuy)
function outFetching(st: State, hh: Household) {
  for (const j of underWay(st)) {
    VB.count.fetchTrips++;
    if (j.why === 'fetch' && j.gift?.to === hh.id) return true;
  }
  return false;
}
// A price carried out for what was never taken up (the fetch cut off, or nothing left there to take): the buyer's again, at its house
// (its village's store's, with the household gone)
function payLeft(st: State, s: GiftStop, buyer: Household) {
  const pay = s.pay,
    f = st.farmsteads[buyer.farmstead],
    at = buyer.dissolved ? st.villages[f.village] : buyer,
    why = { kind: 'sale', back: f.name };
  delete s.pay;
  // goods for grain never taken up: the grain goes back to its seller (unfetched), so the goods are still the buyer's, and no day is owed
  // (and the metal a client brought its smith is its own still)
  for (const x of [...(pay?.lots ?? []), ...(pay?.ware ?? [])] as { good: string; n: number; grade?: number }[])
    putBack(st, at, x, x.n, f.house, why);
  if (pay?.ware) dealtIn(st.households[pay.to], buyer, pay.ware, -1);
  // the price in grain is a held sale's: its goods never left the seller's store (unfetched), and the food dealt is unbooked (sim/credit)
  if (!pay || !(pay.n > 1e-9)) return;
  Stores.put(st, at, 'grain', pay.n, why, pay.parts);
  Yields.dealt(st.households[pay.to], -pay.n);
  Yields.dealt(buyer, pay.n);
}
// Nothing was left of held sale s as its fetcher came for it: the price he carries is for the next of the sales at that house (sim/asks
// puts one price for them all on the first), or, with none, the buyer's again
function payOn(st: State, g: FetchedGift, s: GiftStop, buyer: Household) {
  const next = g.stops.find((x) => x !== s && x.at === s.at && x.hold && !x.pay);
  if (!next) return payLeft(st, s, buyer);
  next.pay = s.pay;
  delete s.pay;
}
// What still lies of gift g goes back to the stores it lies in, its giver's again (a dissolved giver's to its village's store); a loan's
// grain lies there for the one it is owed to (VB-312, VB-1732).
// A sale held in its seller's store (stop.hold) is bought as its fetcher takes it up: what the seller still holds of it, at most what is
// held, is taken from its store now, and the hold let go
function bought(st: State, g: FetchedGift, buyer: Household) {
  const s = g.stops[0];
  if (!s.hold) return;
  delete s.hold;
  const o = s.from === null ? null : st.households[s.from],
    good = s.good ?? 'grain',
    has = !o || o.dissolved ? 0 : s.grade === undefined ? Stores.heldOf(o, good) : Stores.gradeHeld(o, good, s.grade),
    n = Math.min(s.left, has),
    graded = s.grade === undefined ? {} : { grade: s.grade };
  if (n > 1e-9)
    Stores.take(st, o!, good, n, { kind: s.as ?? 'sale', to: st.farmsteads[buyer.farmstead].name, ...graded }, s.parts);
  if (o) passed(st, o, buyer, good, n);
  s.left = n;
}
// What household hh holds in its store for the fetchers on their way to take it up (stop.hold), of a good (of one grade, given one)
Targets.holds((st, hh, good, grade) => {
  let n = 0;
  for (const list of [st.away, st.consignments])
    for (const { why, gift } of list) {
      if (why !== 'fetch' || !gift || !('stops' in gift)) continue;
      for (const s of gift.stops)
        if (s.hold && s.from === hh.id && (s.good ?? 'grain') === good && (grade === undefined || s.grade === grade))
          n += s.left;
    }
  return n;
});
function unfetched(st: State, g: FetchedGift) {
  const why = { kind: 'gift', back: st.farmsteads[st.households[g.to].farmstead].name };
  for (const s of g.stops) {
    if (s.pay) payLeft(st, s, st.households[g.to]);
    if (s.hold) continue; // never taken from its seller's store: the hold is let go with the stop, nothing to put back
    if (s.stake !== undefined && s.farm !== undefined) {
      stakeBack(st, s.stake, s.farm, s.left, { kind: 'provisions', back: s.name });
      continue;
    }
    const hh = s.from === null ? null : st.households[s.from];
    // a repayment hauled to a store is the store's once set aside (VB-1732): cut off on its way, it lies for the village's hands
    if (g.haul && g.loan && g.village !== undefined) {
      Lying.leave(st, 'leftGrain', s.left, s.at, { type: 'village', id: g.village }, { of: { parts: s.parts } });
      continue;
    }
    // a loan's grain or goods, lent or repaid, are no longer the one's they lie at (VB-312): they lie there for the fetcher's household's hands
    // so is a start in life's over the sea, which its household fetches another day by its boat (sim/gifts fetchLeft)
    // and a piece given with a match or as a share is its owner's already (sim/heirlooms)
    if (
      (s.loan || (s.as === 'share' && s.good !== undefined) || (s.start && startOver(st, g, s))) &&
      !st.households[g.to].dissolved
    ) {
      Lying.leaveGoods(st, s, s.left, s.at, { type: 'household', id: g.to });
      continue;
    }
    putBack(st, hh && !hh.dissolved ? hh : st.villages[s.village ?? villageOf(st, hh)], s, s.left, s.at, why, s.parts);
  }
  g.stops = [];
}
const startOver = (st: State, g: FetchedGift, s: GiftStop) =>
  islandOf(st.w, s.at) !== islandOf(st.w, st.farmsteads[st.households[g.to].farmstead].house);
// A part of pawn id's stake, n of it, at farmstead f: its own again where it lies; a dead pawn's (its title passed at its death, sim/lifecycle
// leaveStake) passes as its stake did, to the household there, else to the village's store (VB-1696).
function stakeBack(st: State, id: number, f: number, n: number, why: { kind: string; [detail: string]: any }) {
  if (!(n > 1e-9)) return;
  const p = st.pawns[id];
  if (p.alive) {
    Stores.putStakeAt(st, p, f, n, why);
    return;
  }
  const h = st.farmsteads[f].household,
    to = h !== null && !st.households[h].dissolved ? st.households[h] : st.villages[st.farmsteads[f].village];
  Stores.put(st, to, 'grain', n, { kind: 'handingOn', estate: true, pawn: id }, { [Stores.STAKE_CROP]: n });
}
// The village of a stop's household, whose store takes what lay there when it is gone (unfetched): a stop of no household names its
// store's village.
function villageOf(st: State, hh: Household | null) {
  if (!hh) throw new Error('a stop of no household names its village');
  return st.farmsteads[hh.farmstead].village;
}
// The hauler at the end of a walk: at the house he takes up a load and walks to the green; at the green it goes into the store, and he
// goes home for the next while any lies and he is still of the household; else the journey ends at his home.
function haulStop(st: State, a: Agent, j: Stay) {
  const g = fetchedOf(j),
    from = st.households[g.to];
  if (g.village === undefined) throw new Error(`haul ${j.id} has no village store`);
  const v = st.villages[g.village];
  if (g.held === 0) {
    loadUp(g);
    j.to = v.center;
    return startLeg(st, a, j);
  }
  Stores.put(
    st,
    v,
    g.good ?? 'grain',
    g.held,
    { kind: g.loan ? 'loan' : 'gift', from: st.farmsteads[from.farmstead].name },
    g.parts,
  );
  dropped(st, a, j, g, from, v.center);
}
// A load (TRAVEL.load at most) taken up at gift g's first stop, which is passed when nothing is left there; the stop is returned.
function loadUp(g: FetchedGift) {
  const s = g.stops[0];
  g.held = Math.min(TRAVEL.load, s.left);
  g.parts = takeUp(g, g.held);
  if (s.good !== undefined) g.good = s.good;
  else delete g.good;
  if (s.grade !== undefined) g.grade = s.grade;
  else delete g.grade;
  if (s.party !== undefined) g.party = s.party;
  else delete g.party;
  if (!(s.left > 1e-9)) g.stops.shift();
  return s;
}
// A load put down at tile `here` (the hauler's green, the fetcher's house): the walker goes for the next while any lies and it is
// still a member of household hh, fed for the trip; else the gift is done and it walks home, or is there.
// @tunable FETCH (playtest 21 Dec 2026, starting value): rest, the health below which a fetcher back at his house goes on no more: the
// stops left lie for his household's hands (unfetched), fetched as work from home, nights at home between. A fetch of many far stops
// walked on for weeks, a night under the open sky each, until he died on the road.
const FETCH = { rest: 85 };
function dropped(st: State, a: Agent, j: Stay, g: FetchedGift, hh: Household, here: number) {
  g.held = 0;
  g.parts = {};
  const fit =
    here !== st.farmsteads[hh.farmstead].house ||
    (st.pawns[a.id].health >= FETCH.rest &&
      // by boat, not if the sea is about to shut
      (!j.boat ||
        !g.stops.length ||
        islandOf(st.w, here) === islandOf(st.w, g.stops[0].at) ||
        !!canCross(st, j.boat, here, g.stops[0].at, BOATS.ahead)));
  if (g.stops.length && fit && !hh.dissolved && st.pawns[a.id].household === hh.id) {
    // his meals for the next trip, there and back, as a carrier's at the start (setOut): with one meal only, a far stop's load was eaten
    // on the way home and the fetcher walked on hungry (playtest 21 Dec 2026: repayments of many debtors, carriers starved on the road)
    const days = Math.ceil(walkHours(st, here, g.stops[0].at) / TRAVEL.dayWalk);
    provision(st, j, [hh], Math.max(1, 2 * days));
    j.to = g.stops[0].at;
    return startLeg(st, a, j);
  }
  unfetched(st, g);
  j.gift = null;
  turn(j, true);
  const home = st.farmsteads[homeOf(st, a.id).farmstead].house;
  if (home === here) return endJourney(st, a);
  j.to = home;
  startLeg(st, a, j);
}
// A load of n of the grain at gift g's first stop taken up, by crop: the rest of its crops stays.
function takeUp(g: FetchedGift, n: number) {
  const s = g.stops[0];
  if (n >= s.left - 1e-9) {
    s.left = 0;
    return s.parts;
  }
  const parts: Record<string, number> = {},
    k = n / s.left;
  for (const c in s.parts) {
    parts[c] = s.parts[c] * k;
    s.parts[c] -= parts[c];
  }
  s.left -= n;
  return parts;
}
// The fetcher at the end of a walk: at a stop, he takes up a load (TRAVEL.load at most) and walks home; at home with a load, it is his
// household's, and he goes for the next while any lies and he is still its member; else the journey ends at his home.
function fetchStop(st: State, a: Agent, j: Stay): void {
  const g = fetchedOf(j),
    to = st.households[g.to],
    house = st.farmsteads[to.farmstead].house;
  if (g.held === 0 && j.to === house && g.stops.length && g.stops[0].at !== house)
    // home empty-handed with stops still to fetch, its load eaten on the way (eatenUp): fed here for the next trip, and on to it
    return dropped(st, a, j, g, to, house);
  if (g.held === 0) {
    // at home empty-handed, or at a stop found empty (what lay there taken up, less than a crumb left): on to the next stop, or the
    // fetch is over (a 150-year founders run, seed 5, year 141: a stop emptied, then a load taken up at home from none)
    if (!g.stops.length || !(g.stops[0].left > 1e-9)) {
      if (g.stops.length) g.stops.shift();
      return dropped(st, a, j, g, to, j.to);
    }
    bought(st, g, to);
    if (g.stops[0].pay && !(g.stops[0].left > 1e-9)) payOn(st, g, g.stops[0], to);
    // a held sale its seller has no more of: nothing to carry home, so on at once to the next lot here, or to the next stop
    if (!(g.stops[0].left > 1e-9)) {
      g.stops.shift();
      return g.stops[0]?.at === j.to ? fetchStop(st, a, j) : dropped(st, a, j, g, to, j.to);
    }
    const s = loadUp(g);
    if (s.pay) paid(st, s, to, g.held); // the price carried out is handed over as the load is taken up (sim/tradeparty)
    g.from = s.name;
    g.keep = s.keep === true;
    g.start = s.start === true;
    g.loan = s.loan === true;
    if (s.as)
      g.as = s.as; // present only for a rent or a share (VB-1960, VB-1175)
    else delete g.as;
    if (s.stake !== undefined)
      g.stake = s.stake; // a load of a pawn's stake (VB-1696)
    else delete g.stake;
    j.to = house;
    return startLeg(st, a, j);
  }
  if (g.stake !== undefined) {
    stakeBack(st, g.stake, to.farmstead, g.held, { kind: 'provisions', from: g.from }); // it lies at this house now
    return dropped(st, a, j, g, to, house);
  }
  const at = to.dissolved ? st.villages[st.farmsteads[to.farmstead].village] : to;
  const kind = g.start ? 'provisions' : g.keep ? 'keep' : g.as ? g.as : g.loan ? 'loan' : 'gift';
  putBack(st, at, g, g.held, house, { kind, from: g.from }, g.parts);
  if (g.party !== undefined && !to.dissolved)
    emit(st, 'partyIn', { party: g.party, hh: to, good: g.good ?? 'grain', n: g.held });
  dropped(st, a, j, g, to, house);
}
// A pawn's household changed again on the road (a death at home, a handover): it walks to the new home, turning back if need be.
function retarget(st: State, a: Agent, to: number) {
  const j = stayIn(st, a.id),
    k = kindOf(j);
  if (k.rehome && k.rehome(st, a, j)) return;
  if (j.to === to) return;
  j.to = to;
  turnTo(st, a, to);
}
// A carrier arrives with his gift: the receiving household books it (its village's store, if the household is gone) and he turns for home.
// The giver is the household of the farm he set out from, not his own: his household may have changed on the road (into service, or
// a handover, at the very farm he carries to), and he walks home to the one he has, or is there.
function delivered(st: State, a: Agent, j: Stay) {
  if (j.from === null) throw new Error(`carry ${j.id} has no giver's farm`);
  const g = carriedOf(j),
    gave = st.farmsteads[j.from].household,
    from = gave === null ? null : st.households[gave],
    to = st.households[g.to],
    f = st.farmsteads[to.farmstead];
  j.gift = null;
  turn(j, true);
  const good = g.good ?? 'grain';
  if (to.dissolved) Stores.put(st, st.villages[f.village], good, g.n, { kind: 'gift', from: f.name }, g.parts);
  else if (g.n > 1e-9)
    // nothing of it left, eaten on the road (eatFromLoad): no gift is given
    receive(
      st,
      from && !from.dissolved && from !== to ? from : null,
      to,
      g.n,
      st.farmsteads[j.from].name,
      g.parts,
      undefined,
      good,
    );
  personEvent(st, a.id, 'arrived', `Arrived at ${f.name} with ${Math.round(g.n)} ${good}`, false);
  const home = st.farmsteads[homeOf(st, a.id).farmstead].house;
  if (home === f.house) return endJourney(st, a);
  j.to = home;
  startLeg(st, a, j);
}
// A carrier whose pack is short eats from the grain it carries (Kim, 12 Dec 2026: nobody starves with grain on his back): the rations it
// lacks, taken from the gift as grain cooked on the road (1 / packRate a ration, sim/roadpots), its crops in their mix; the gift arrives that much
// lighter, and the giver's head is told. Carried gifts and fetched loads in hand alike.
function eatFromLoad(
  st: State,
  { stay: j, need, give }: { stay: Stay; need: number; give: (rations: number) => void },
) {
  const g = j.gift;
  if (!g || (g.good ?? 'grain') !== 'grain') return; // salt, pots and other goods are no meal
  const held = fetched(g) ? g.held : g.n,
    grain = Math.min(held, need / Road.packRate(st, j));
  if (!(grain > 1e-9)) return;
  // a load eaten whole leaves none of a crop, not a rounding's hair below it (populous small, seed 11, year 8: the store refused it)
  for (const c in g.parts) g.parts[c] = grain < held ? g.parts[c] - (g.parts[c] * grain) / held : 0;
  if (fetched(g)) g.held -= grain;
  else g.n -= grain;
  give(grain * Road.packRate(st, j));
  if (fetched(g) && !(g.held > 1e-9)) eatenUp(st, j, g);
  const gave = j.from === null ? null : st.farmsteads[j.from].household,
    head = gave === null ? null : st.households[gave].holder;
  if (head !== null && head !== j.pawn && isLiving(st, head))
    personEvent(
      st,
      head,
      'carrierAte',
      `${fullName(st.pawns[j.pawn])} ate ${Math.round(grain)} of the grain carried, the pack run out`,
      false,
    );
}
on('packShort', 'sim/journeys', eatFromLoad);
// A fetcher or hauler that has eaten all of the load in hand is empty-handed on the road: it turns for the next stop, as one that has
// put a load down does (dropped), or, with none left, the fetch is over and it walks home. It does not walk on to the house and take up
// a load there from a stop far away (Extended checks from 13 Dec: small-y40, day 552, a fetch holding 0 bound for its house).
function eatenUp(st: State, j: Stay, g: FetchedGift) {
  g.held = 0;
  g.parts = {};
  const a = st.agents[j.pawn],
    home = st.farmsteads[homeOf(st, j.pawn).farmstead].house;
  // with a meal left in the pack, on to the next stop; with none, home first, to be fed for it there (dropped): never on hungry
  if (g.stops.length && j.food >= rationOf(st, st.pawns[j.pawn]) - 1e-9) {
    j.to = g.stops[0].at;
    return turnTo(st, a, j.to);
  }
  if (g.stops.length) {
    if (j.to === home) return;
    j.to = home;
    return turnTo(st, a, home);
  }
  j.gift = null;
  turn(j, true);
  if (j.to === home) return;
  j.to = home;
  turnTo(st, a, home);
}
// A fetcher or hauler with empty hands and no way to its next stop (over the sea with no boat, or the ice gone) gives that stop up, where it
// can reach home: what lies there is fetched no more (unfetched), and it goes for the next it can reach, or home. It waited on the road
// for the way to open, and starved an hour from its house (25 Dec 2026: populous seed 5).
function noWayOn(st: State, a: Agent) {
  const j = stayIn(st, a.id),
    g = j.gift;
  if (!fetched(g) || g.held > 0 || !g.stops.length || j.to !== g.stops[0].at) return;
  const at = tileOf(st, a),
    home = st.farmsteads[homeOf(st, a.id).farmstead].house,
    near = (tile: number) => tile === at || hasRoute(st, at, tile);
  if (!near(home)) return; // cut off from home too: it wades on, or waits (sim/agents walkLeg)
  while (g.stops.length && !near(g.stops[0].at)) unfetched(st, { ...g, stops: [g.stops.shift()!] });
  if (g.stops.length) j.to = g.stops[0].at;
  else {
    j.gift = null;
    turn(j, true);
    if (home === at) return endJourney(st, a);
    j.to = home;
  }
  startLeg(st, a, j);
}
// ---- a journey's kinds (VB-1409): what each does of its own; sim/kinds' KINDS in spirit ----
// A journey's kind is its stay's why, and its course is read here, never saved (a stay keeps only the word). Each hook is optional: one
// a kind does not name, or a hook that answers false, leaves the common course (a move's). arrive(st, a, j): the leg's end, in
// endJourney; morning(st, a, j): its rest on the road is over, in legDue; fall(st, a, j): its pawn died away, in dropStay, before its
// pack is laid down; rehome(st, a, j): its pawn's household changed on the road, in retarget, true to walk on to where it goes. What is
// state, not kind (back, gift, stay), each hook tests itself: a carrier who has delivered ends as a move does.
// A lodger's stay shares st.away and may carry the same word (a caller's 'visit'), and is told from a journey as it was before the table:
// arrive, morning and rehome are reached only by a pawn on the road (agent.journey 'walk' or 'rest', sim/pose travelling), which only a
// journey's legs set; fall by any stay, but a lodger holds no gift, and a visit's fall is none.
type Hook = (st: State, a: Agent, j: Stay) => boolean;
type JourneyKind = { arrive?: Hook; morning?: Hook; fall?: (st: State, a: Agent, j: Stay) => void; rehome?: Hook };
const fetching: JourneyKind = {
  // a fetcher or hauler who dies: the load he held lies where he fell, and what lies at the stops goes back
  fall: (st, a, j) => {
    const g = j.gift;
    if (!fetched(g)) return;
    if (g.held > 0) layGift(st, a, g.held, g.parts, g.to, g.haul && g.loan ? g.village : undefined, g);
    unfetched(st, g);
  },
  // a fetcher brings his load in first (fetchStop), and then walks to the home he has; on his way out, what lies there is fetched no more
  rehome: (st, a, j) => {
    const g = j.gift;
    if (!fetched(g)) return false;
    if (g.held > 0) return true;
    unfetched(st, g);
    j.gift = null;
    turn(j, true);
    return false;
  },
};
// A round is back at the farm it left: on to the home its pawn has by now, or false where it is there
function homeward(st: State, a: Agent, j: Stay) {
  const home = st.farmsteads[homeOf(st, a.id).farmstead].house;
  if (home === j.to) return false;
  j.to = home;
  startLeg(st, a, j);
  return true;
}
const JOURNEYS: Record<string, JourneyKind> = {
  move: {},
  carry: {
    arrive: (st, a, j) => !j.back && (delivered(st, a, j), true),
    fall: (st, a, j) => {
      const g = j.gift;
      if (g && !fetched(g) && !j.back) layGift(st, a, g.n, g.parts, g.to, undefined, g);
    },
    rehome: (st, a, j) => !j.back, // a carrier delivers first, and then walks to the home he has
  },
  fetch: { ...fetching, arrive: (st, a, j) => !!j.gift && (fetchStop(st, a, j), true) },
  haul: { ...fetching, arrive: (st, a, j) => !!j.gift && (haulStop(st, a, j), true) },
  // one who rows another over to its new home (sim/ferrying): there, and home again, with the one it came for beside it
  ferry: {
    arrive: (st, a, j) => {
      if (j.back) return false;
      const brings = j.brings;
      delete j.brings;
      turn(j, true);
      j.to = st.farmsteads[homeOf(st, a.id).farmstead].house;
      if (brings !== undefined) emit(st, 'ferryArrives', { rower: a.id, brings });
      startLeg(st, a, j);
      return true;
    },
    rehome: (st, a, j) => {
      turn(j, true);
      delete j.brings;
      return false;
    },
  },
  // a maker's round with ordered goods (sim/selling): from buyer to buyer, and back to the farm it left, whatever its own home is by then
  sell: {
    arrive: (st, a, j) => {
      if (!j.sell) return false;
      if (!j.back) {
        emit(st, 'sellerArrives', { stay: j });
        startLeg(st, a, j);
        return true;
      }
      emit(st, 'sellerHome', { stay: j });
      delete j.sell;
      return homeward(st, a, j);
    },
    // what he carried lies where he fell, his household's
    fall: (st, a, j) => {
      const s = j.sell;
      if (!s) return;
      for (const x of [...s.stops.flatMap((q) => q.lots), ...s.unsold, ...(s.got ?? [])])
        layGift(st, a, x.n, {}, s.seller, undefined, x);
      if (s.grain > 1e-9) layGift(st, a, s.grain, s.parts, s.seller);
    },
    rehome: (st, a, j) => !!j.sell,
  },
  // to the smithy with the worn tools, or for the mended ones, and back to the farm it left (sim/mending)
  smith: {
    arrive: (st, a, j) => {
      if (!j.smith) return false;
      if (!j.back) {
        const from = st.farmsteads[j.from!].house;
        emit(st, 'smithReached', { stay: j });
        walkOn(j, from, true);
        startLeg(st, a, j);
        return true;
      }
      emit(st, 'smithDone', { stay: j });
      delete j.smith;
      return homeward(st, a, j);
    },
    // the grain he carried lies where he fell, the smith's; the tools and the iron are sim/mending's
    fall: (st, a, j) => {
      const s = j.smith;
      if (!s) return;
      if (s.grain > 1e-9 && s.to !== null) layGift(st, a, s.grain, s.parts, s.to);
      if (s.to !== null) for (const x of s.ware ?? []) layGift(st, a, x.n, {}, s.to, undefined, x);
      emit(st, 'smithFell', { stay: j });
    },
    rehome: (st, a, j) => !!j.smith,
  },
  // over the sea to a rite and home the same evening (outing): there it stands till the rite is over, or turns at once when it is late
  rite: {
    arrive: (st, a, j) => {
      if (j.back) return false;
      turn(j, true);
      j.to = st.farmsteads[homeOf(st, a.id).farmstead].house;
      if (a.occasion === null) startLeg(st, a, j);
      else restOnRoad(st, a);
      return true;
    },
    rehome: (st, a, j) => {
      turn(j, true);
      return false;
    },
  },
  visit: {
    // he arrives at the village he visits; later, a guest of a house, at his host's door (VB-1151), where he rests
    arrive: (st, a, j) => {
      if (!j.back) visited(st, a, j);
      else if (j.bed !== null) restOnRoad(st, a);
      else return false;
      return true;
    },
    // a guest with days to stay stays one more (he takes no work there)
    morning: (st, a, j) => {
      if (!(j.back && j.stay !== undefined && j.stay > 0)) return false;
      j.stay--;
      restOnRoad(st, a);
      return true;
    },
    // his home changed on the way (VB-289): the visit is over, and he walks to the home he has
    rehome: (st, a, j) => {
      turn(j, true);
      j.stay = 0;
      delete j.guest;
      if (j.host !== undefined) leaveHost(j);
      return false;
    },
  },
};
const NONE: JourneyKind = {};
const kindOf = (j: Stay) => (Object.hasOwn(JOURNEYS, j.why) ? JOURNEYS[j.why] : NONE);
// ---- a small child taken to its new home (VB-1240: an act with no pawn, sim/journeys moved): within a day's walk a child under
// AGES.child (sim/ages) does not walk to its new home alone; one of its new household of that age or over fetches it, and they walk home together ----
// @state agent.fetching: absent, or {at (the tile it walks to for a child), led (true from when it has the child: it walks it home)}:
//   the pawn fetches the children of its household who await it (the verb fetchChild); cleared when it is home. Written here only.
// @state agent.awaits: absent, or the pawn id of the one of its household fetching it, or -1 (none yet: the first of AGES.child or over to
//   join its household fetches it): a child under AGES.child waits where it is until fetched; cleared when it is led home, or at the
//   day's end when nobody came (it goes home alone). Written here only.
const young = (st: State, a: Agent) => !atLeast(st, st.pawns[a.id], 'child');
const tileOf = (st: State, a: Agent) => tileAt(st, ...placeOf(st, a));
// Who of household hh fetches child k: of AGES.child or over, alive, at home in the village (on no road, away at no bed, at no
// occasion), not leading another child home; one where the child is first, else the nearest. Null when none can.
function fetcherFor(st: State, k: Agent, hh: Household) {
  const at = tileOf(st, k);
  let best: number | null = null,
    d = Infinity;
  for (const m of hh.members) {
    const b = st.agents[m];
    if (m === k.id || !b || !isLiving(st, m) || young(st, b) || b.away !== undefined || b.occasion !== null) continue;
    if (b.fetching && (b.fetching.led || b.fetching.at !== at)) continue;
    const e = hexSteps(st.w, tileOf(st, b), at);
    if (e < d) [best, d] = [m, e];
  }
  return best;
}
// Child k, moved to household hh, is fetched: true when one of its household takes it (the verb fetchChild), else false (it goes alone).
function fetch(st: State, k: Agent, hh: Household) {
  const m = fetcherFor(st, k, hh);
  return m !== null && issue(st, { actor: m, verb: 'fetchChild', target: k.id, source: 'pawn' }) === true;
}
// Child a waits where it is for `by`, the one of its household fetching it, or -1: the first of 7 or over to join its household.
function wait(st: State, a: Agent, by: number) {
  stop(st, a);
  a.awaits = by;
  issue(st, { actor: a.id, verb: 'idle', args: { until: st.t + DAY }, source: 'pawn' });
}
// The fetcher b has the children who await it (it stands where they are): it walks home, and they with it.
function lead(st: State, b: Agent) {
  b.fetching.led = true;
  issue(st, { actor: b.id, verb: 'goHome', source: 'pawn' });
  for (const id of homeOf(st, b.id).members) {
    const a = st.agents[id];
    if (!a || a.awaits !== b.id) continue;
    a.awaits = undefined;
    issue(st, { actor: id, verb: 'goHome', source: 'pawn' });
  }
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    fetchChild: Record<string, any>;
  }
}
// fetchChild: pawn actor goes for the child `target` of its household, under AGES.child, and takes it home: the child waits where it is
// until fetched; one at the child's place leads it home at once
register('fetchChild', {
  name: 'Fetch a child',
  does: 'Go for a young child of the household and bring it home.',
  check: (st: State, c) => {
    const no = notLivingWhy(st, c.actor) || notLivingWhy(st, c.target);
    if (no) return no;
    const a = st.agents[c.actor],
      k = st.agents[c.target],
      hh = st.pawns[c.actor].household;
    if (hh === null || st.pawns[c.target].household !== hh) return 'the child is not of its household';
    if (young(st, a)) return `a child under ${AGES.child} fetches no one`;
    if (!young(st, k)) return `pawn ${c.target} is ${AGES.child} or over and walks alone`;
    if (travelling(a) || a.away !== undefined) return `pawn ${c.actor} is away`;
    if (travelling(k) || k.away !== undefined) return `pawn ${c.target} is away`;
    if (a.fetching && (a.fetching.led || a.fetching.at !== tileOf(st, k))) return `pawn ${c.actor} is fetching another`;
    return null;
  },
  run: (st: State, c) => {
    const a = st.agents[c.actor],
      k = st.agents[c.target],
      at = tileOf(st, k);
    wait(st, k, a.id);
    if (a.fetching) return { fetch: k.id };
    setDown(st, a);
    a.fetching = { at, led: false };
    if (tileOf(st, a) === at) lead(st, a);
    else issue(st, { actor: a.id, verb: 'walkTo', target: at, args: { x: k.x, y: k.y }, source: 'pawn' });
    return { fetch: k.id };
  },
  active: (st: State, c) => st.agents[c.target].awaits === c.actor,
});
// A fetcher's walk has ended (sim/legs, a leg changed with no walk in hand): at the children's place it leads them home; home, it is done.
function fetchLeg(st: State, a: Agent) {
  const f = a.fetching;
  if (!f || a.path) return;
  if (f.led) {
    if (a.inside) a.fetching = undefined;
  } else if (tileOf(st, a) === f.at) lead(st, a);
}
// At the day's end (sim/clock): true while a fetch goes on, and the pawn is left to it. One whose fetch was broken off (its fetcher
// sent elsewhere or dead) is let go: a child is fetched again, by another if need be, or goes home alone; a fetcher goes home.
function fetchGoesOn(st: State, a: Agent) {
  if (a.fetching) {
    if (a.path && (a.fetching.led ? goingHome(a) : a.errand)) return true;
    a.fetching = undefined;
    return false;
  }
  if (a.awaits === undefined) return false;
  const b = a.awaits >= 0 ? st.agents[a.awaits] : null;
  if (b && st.pawns[b.id].alive && b.fetching && !b.fetching.led) return true;
  a.awaits = undefined;
  const hid = st.pawns[a.id].household;
  return hid !== null && !st.households[hid].dissolved && fetch(st, a, st.households[hid]);
}
// Arrival: the journey ends, what is left of its provisions goes into the new home's meals, and the pawn is at home.
function endJourney(st: State, a: Agent) {
  const j = stayIn(st, a.id),
    k = kindOf(j);
  if (k.arrive && k.arrive(st, a, j)) return;
  const hh = homeOf(st, a.id);
  close(st, j);
  packHome(st, j, hh);
  madeHome(st, j, hh);
  placeAtHome(st, a);
  personEvent(st, a.id, 'arrived', `Arrived at ${st.farmsteads[hh.farmstead].name}`, false);
}
// What sim/agents tells of the pawns on a journey (sim/events): a journey's leg has arrived; its rest on the road is over and the next
// leg sets out; one away has died; a move it was told of with a load in hand is made.
on('legEnd', 'sim/journeys', endJourney);
on('legDue', 'sim/journeys', legDue);
on('noWayOn', 'sim/journeys', noWayOn);
on('stillAway', 'sim/journeys', dropStay);
on('moveOn', 'sim/journeys', finishMove);
// A pawn's household changed (sim/heirs' moveTo); a child is born (sim/births).
on('rehoused', 'sim/journeys', (st: State, d) => moved(st, d.a, d.old, d.hh, d.carry));
on('placeBorn', 'sim/journeys', (st: State, d) => placeBorn(st, d.a, d.mother, d.hh));
on('legChanged', 'sim/journeys', fetchLeg);
export {
  FETCH,
  moved,
  fetchGoesOn,
  placeBorn,
  setOut,
  addFetchStop,
  sendOut,
  onBearer,
  strayConsignments,
  bear,
  visit,
  visitDays,
  ferry,
  sellRound,
  smithTrip,
  walkOn,
  walkHours,
  AWAY,
  carryOut,
  outFetching,
  payFor,
  tagSale,
  fetchesSale,
  potBroken,
  feedAway,
  dayAway,
  siteLodgers,
  lodgeWhy,
  open,
  nextStay,
  homeBy,
};
