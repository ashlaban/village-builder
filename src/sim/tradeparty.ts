// @sys sim/tradeparty [agency]: the Decision "Send a trading party" (Kim, 20 Dec 2026, after Gotland's farmer-traders: a household head
//   sends a party to a place when it expects a profit, then waits ten game weeks; Decided 20 Dec: the wait is counted from the return, the
//   household's and the village's apart). The first good is iron (the iron slice, docs/mocks/farmer-trader/iron.md, step 6): a household
//   that wants iron and finds none to buy within a day's walk (sim/woodsale BUY.reach) sends one of its members to a household farther off
//   that spares some. The blooms are set aside at the seller's house as the buyer's and fetched home by the member (sim/gifts setAside,
//   sim/journeys: a fetch, a load at a time); the price goes out with the fetcher as grain, a back load of it at most, and the rest is owed
//   (Kim, 22 Dec 2026).
//   Copper bars are the second good (Kim, 22 Dec 2026: copper reaches villages without it by trading parties): sent for by a household
//   that means to have kettles beaten (sim/copper: a smith with kettles ordered), a bar worth a kettle's share to it.
//   One party, with invitations (Kim, 23 Dec 2026: "trading parties with optional invitations"): whoever sends one invites the households
//   of its village that want the same good from the same seller; each that joins stakes grain for its share of the price and gets the
//   goods by its stake; one carrier a back load, the biggest stake first, its food paid from the others' stakes; the price carried out as
//   grain by the first. The alderman's call (tier 2, Kim, 20 and 23 Dec 2026) is a party in the village's name with an invitation to
//   every household, called when PARTY.least of them want the good from one seller. While a party of its village is called or under way
//   for a good no household sends one of its own for it: it joins. Over land; a voyage is the big boat's, later.
//   A party is a journey of the plan (sim/journeyplan; Kim, 25 Dec 2026): each household that joined has it in its plan with what it
//   staked for, the carriers named and kept free, and leaves it by removing it until it sets out.
//   The goods are held in the seller's store for the party from its call until its carrier takes them up there (sim/targets holds).
import type { Household, HouseholdPlan, State } from '../types.ts';
import * as VB from '../vb.ts';
import { declareDecision, DECIDE, type Prereq, type Effect } from './decisions.ts';
import { issue } from './commands.ts';
import { on } from './events.ts';
import { eventKinds } from './eventkinds.ts';
import { personEvent, farmerOf, leaves } from './records.ts';
import { atLeast, rationOf } from './ages.ts';
import * as Road from './roadpots.ts';
import { journey, planJourney, type Member, type Outcome } from './journeyplan.ts';
import * as Steps from './steps.ts';
import * as Goods from './goods.ts';
import { DAY, TRAVEL, WORK } from './rules.ts';
import { hoursApart, stepsApart } from './farmways.ts';
import * as Targets from './targets.ts';
import * as Stores from './stores.ts';
import { BUY, sells, takes, spare, unitPrice } from './woodsale.ts';
import { setAside, fetcherOf, worth } from './gifts.ts';
import { openOf, placedOf } from './asks.ts';
import { payInHand } from './credit.ts';
import { carryOut, tagSale } from './journeys.ts';
import { bloomWorth, yearBlooms } from './ironwork.ts';
import { KETTLE, kettleWorth } from './copper.ts';
import * as Norms from './norms.ts';
import { landRate } from './crops.ts';

// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges
// them).
declare module '../types.ts' {
  interface Household {
    partyBack?: number;
  }
  interface Village {
    partyBack?: number;
  }
  interface PawnTask {
    party?: number; // a trading party's: its id (st.tradeParties); `n`, the units the household staked for
  }
  interface State {
    tradeParties?: TradeParty[];
  }
}
// A party: its village, who sent it (a household, or null: the village, called by its alderman), the seller, the good, the game hour it
// sets out (departs), and from its setting out the units still owed each household (due) and the hour it is reckoned home (back).
export type TradeParty = {
  id: number;
  village: number;
  by: number | null;
  seller: number;
  good: string;
  departs: number;
  due?: Record<string, number>;
  back?: number;
};
// @state st.tradeParties: the trading parties called and not yet shared out, absent before the first; written only here.
// @notstock st.tradeParties: claims on a purchase held at the seller or on its way, no good held (the goods are the seller's, then the carrier's)
// @state village.partyBack: the game hour the village's last called party is reckoned home, absent before its first; the village's wait
//   (PARTY.wait) counts from it. Written only here.
// @notstock village.partyBack: a time, no quantity of a good
// @state household.partyBack: the game hour the household's last trading party is reckoned home (its walk there and back by
//   TRAVEL.dayWalk hours a day), absent before its first; set only for a party it sent (one it joined sets none); the wait (PARTY.wait) counts from it.
//   Written only here.
// @notstock household.partyBack: a time, no quantity of a good

// @tunable PARTY (Proposed, 21 Dec 2026, for the tuning run): near, the door's reach (sim/woodsale BUY.reach: a day's walk), within which
// a seller is fetched from at the door, not by a party; hours, the walking hours over land between the villages within which a party
// looks for a seller (three days' walk, TRAVEL.dayWalk's three times: sim/villagehours, so never across water no road crosses); wait,
// the game hours between a party's return and the next (Kim, 20 Dec 2026: ten game weeks, 40 game days); years, the years of the
// household's wear a party buys for at most (it goes seldom, so it buys for more than a season); choices,
// the most sellers offered at once, nearest first; least, the households wanting a good from one seller for the alderman's call (Kim,
// 23 Dec 2026); notice, the game hours from a call or an invitation to the setting out (the invited answer meanwhile; Proposed); late,
// the game hours past its reckoned return after which a party whose loads never came in is given up (Proposed).
const PARTY = {
  near: BUY.reach,
  hours: 3 * TRAVEL.dayWalk,
  wait: 40 * DAY,
  years: 2,
  choices: 3,
  least: 3,
  notice: 2 * DAY,
  late: 12 * DAY,
};
// The goods a party goes for: each its unit, what a unit is worth to the buyer's head (iron: what a bloom saves its tools, sim/ironwork
// bloomWorth; copper: a kettle's share, the kettle worth to it or custom's worth of one, what its orders pay, whichever is more), and the
// units of its wear a party buys for beyond its lack (PARTY.years of it; copper wears in no tool).
type PartyGood = {
  unit: string;
  units: string;
  name: string;
  worth: (st: State, hh: Household) => number;
  wear: (st: State, hh: Household) => number;
};
const GOODS: Record<string, PartyGood> = {
  'metal/iron': { unit: 'bloom', units: 'blooms', name: 'iron', worth: bloomWorth, wear: yearBlooms },
  'metal/copper': {
    unit: 'bar',
    units: 'bars',
    name: 'copper',
    worth: (st: State, hh: Household) => Math.max(kettleWorth(st, hh), Norms.norm('worth', 'kettle')) / KETTLE.copper,
    wear: () => 0,
  },
};
const GOOD_NAMES = Object.keys(GOODS);
VB.counter('tradeParties', 'Trading parties that set out (sim/tradeparty)');
VB.counter('partiesCalled', "Trading parties called by an alderman in the village's name (sim/tradeparty)");
eventKinds('sim/tradeparty', { partyOut: { keep: 'generation' } }); // the alderman's own history: the party it called set out

const houseOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead as number].house;
// What household hh lacks of a good: its need (iron the mending's, where iron pays it: sim/ironwork; copper its kettles', sim/copper)
// beyond what it holds; none where only its savings lack it (sim/targets saves), which are worth no journey.
const lack = (st: State, hh: Household, good: string) =>
  Targets.saves(st, hh, good) ? 0 : Math.max(0, Targets.need(st, hh, good) - Stores.heldOf(hh, good));
// What a back carries of a good, in its units, by its weight (sim/goods)
const backOf = (good: string) => Goods.bears(good);
// The units of a good a party of household hh buys from household o: its lack, or PARTY.years of its wear where that is more, whole, at
// least one, at most what o spares and a back load (each household sends one carrier at most).
const blooms = (st: State, hh: Household, o: Household, good = 'metal/iron') =>
  Math.min(
    Math.floor(spare(st, o, good) + 1e-9),
    backOf(good),
    Math.max(1, Math.ceil(Math.max(lack(st, hh, good), PARTY.years * GOODS[good].wear(st, hh)))),
  );
// The walking hours over land from household hh's house to household o's (sim/farmways); there and back, twice that.
const villageOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead as number].village;
const oneWay = (st: State, hh: Household, o: Household) =>
  hoursApart(st, st.farmsteads[hh.farmstead as number], st.farmsteads[o.farmstead as number]);
const walk = (st: State, hh: Household, o: Household) => 2 * oneWay(st, hh, o);
const backAt = (st: State, hours: number) => st.t + Math.ceil(hours / TRAVEL.dayWalk) * DAY;
// Whether household hh has iron ordered that can come by the next gathering (sim/asks: makers work to order, Kim, 21 Dec 2026): the
// maker is live, its head has read the orders and placed iron, and the ask is younger than a year (openOf). Then no party goes, so iron
// is not bought twice. An order a maker has not taken up does not hold a party back: most iron asks go unmet (pottery thread, 21 Dec).
// @reads agent.maker: an open ask's maker (sim/asks AskOpen), read only when a party is weighed
const live = (st: State, id: number) => !!st.households[id] && !st.households[id].dissolved;
const ordered = (st: State, hh: Household, good: string) =>
  openOf(st, good).some((a) => {
    if (a.household !== hh.id || a.maker === null || !live(st, a.maker)) return false;
    return placedOf(st.plans.households.get(a.maker) as HouseholdPlan, good) > 0;
  });
// ---- the party's record ----
// The party of village v for a good still calling (invitations open, not yet set out): while it calls, its households join it rather than
// send their own, and no second is called; once it has set out, any household may send its own again (23 Dec 2026)
const villageParty = (st: State, v: number, good: string) =>
  (st.tradeParties ?? []).find((x) => x.village === v && x.good === good && x.due === undefined);
// The households with party `id` in their plan, each its step; of village v, when said
function members(st: State, id: number, v?: number): Member[] {
  const out: Member[] = [];
  for (const hid of st.liveHouseholds ?? []) {
    const hh = st.households[hid];
    if (v !== undefined && (!live2(hh) || villageOf(st, hh) !== v)) continue;
    const s = stakeOf(st, hh, id);
    if (s) out.push({ hh, s });
  }
  return out;
}
// Household hh's step of party `id`, or undefined
const stakeOf = (st: State, hh: Household, id: number) =>
  Steps.taskSteps(st, hh.id).find((s) => s.what.goal.kind === 'party' && s.what.goal.party === id);
// The households joined to party x before it sets out, and the units each staked for
const joinedOf = (st: State, x: TradeParty) =>
  members(st, x.id, x.village).map(({ hh, s }) => ({ hh: hh.id, n: s.what.goal.n as number }));
const stakes = (st: State, x: TradeParty) => joinedOf(st, x).reduce((n, j) => n + j.n, 0);
const partyById = (st: State, id: number) => (st.tradeParties ?? []).find((x) => x.id === id);
// A party's id: the hour of its call, its village and its good, never reused (one party a village and good at a time), so a load that
// comes in after its party was given up is never shared into a later one
const nextId = (st: State, v: number, good: string) =>
  (Math.floor(st.t) * st.villages.length + v) * GOOD_NAMES.length + GOOD_NAMES.indexOf(good);
// The units household o holds for the parties called to it and not yet set out (one hold from the call until bought, Kim, 23 Dec 2026):
// from the setting out the same hold is its carriers' fetch stops' (sim/journeys) until they take the goods up at its door
const promised = (st: State, o: Household, good: string) =>
  (st.tradeParties ?? []).reduce(
    (n, x) => (x.seller === o.id && x.good === good && x.due === undefined ? n + stakes(st, x) : n),
    0,
  );
Targets.holds((st, hh, good, grade) => (grade === undefined && GOODS[good] ? promised(st, hh, good) : 0));

// The sellers a party of household hh may go to: households beyond a day's walk and within PARTY.hours over land that spare a unit,
// nearest first; none while it has the good ordered at the gathering (a playtest of 21 Dec 2026: parties sent across water by the crow's
// steps walked for weeks and starved on the road), PARTY.choices of them; none while one within a day's walk spares some (the door is
// nearer: sim/woodsale) or it lacks none; none while a party of its village for the good is calling (it joins that one).
function sellers(st: State, hh: Household, good = 'metal/iron'): Household[] {
  if (!(lack(st, hh, good) > 1e-9) || ordered(st, hh, good) || villageParty(st, villageOf(st, hh), good)) return [];
  return reachable(st, hh, good);
}
function reachable(st: State, hh: Household, good: string): Household[] {
  const f = st.farmsteads[hh.farmstead as number];
  const near: [number, Household][] = [];
  for (const id of st.liveHouseholds ?? []) {
    const o = st.households[id];
    if (o === hh || o.dissolved || o.farmstead === null) continue;
    const d = stepsApart(st, f, st.farmsteads[o.farmstead]);
    if (!sells(st, o, good)) continue;
    if (d <= PARTY.near) return []; // fetched at the door (sim/woodsale seekGood)
    const h = oneWay(st, hh, o);
    if (h <= PARTY.hours) near.push([h, o]);
  }
  near.sort((a, b) => a[0] - b[0] || a[1].id - b[1].id);
  return near.slice(0, PARTY.choices).map((x) => x[1]);
}
// What a party to household o brings household hh, by its head's reckoning (step 3: what a bloom saves its tools, sim/ironwork
// bloomWorth), less the price (custom's worth, as at a door) and the hours of the walk at the food an hour of land work brings: all of
// it for the one who sends it, a share of it, among PARTY.least at the least, for one that joins.
function profit(st: State, hh: Household, o: Household, good = 'metal/iron', shared = 1) {
  const n = blooms(st, hh, o, good);
  return n * (GOODS[good].worth(st, hh) - unitPrice(st, good)) - (walk(st, hh, o) * landRate()) / shared;
}
// What a party to household o would bring household hh, and what it costs it, as its head is shown it before it decides: the price, and
// the walk and the walker's food of one member (whoever joins may go with it, and shares them)
function brings(st: State, hh: Household, pawn: number, o: Household, good: string): Effect[] {
  const n = blooms(st, hh, o, good),
    hours = walk(st, hh, o),
    who = fetcherOf(st, hh);
  return [
    { k: 'given', pawn, good, n },
    {
      k: 'trip',
      pawn,
      hours,
      food: Math.max(1, Math.ceil(hours / TRAVEL.dayWalk)) * rationOf(st, st.pawns[who >= 0 ? who : pawn]),
      pay: n * unitPrice(st, good),
    },
  ];
}
// A head not played takes a party when it expects a profit: the more, the surer (0.5 at none, 1 at a profit of the price paid)
function weightOf(st: State, hh: Household, o: Household, good: string, shared = 1) {
  const p = profit(st, hh, o, good, shared),
    cost = blooms(st, hh, o, good) * unitPrice(st, good);
  return p > 0 && cost > 0 ? Math.min(1, 0.5 + (0.5 * p) / cost) : 0;
}
type Args = { from: number; good?: string };
const goodOf = (args: object) => (args as Args).good ?? 'metal/iron';
const sellerOf = (st: State, args: object) => {
  const o = st.households[(args as Args).from];
  return o && !o.dissolved && o.farmstead !== null ? o : null;
};
const waitFrom = (st: State, back: number | undefined) => (back === undefined ? PARTY.wait : st.t - back);
const waitPrereq = (since: number, open = true): Prereq => ({
  k: 'wait',
  sort: 'position',
  have: Math.max(0, since) / DAY,
  need: PARTY.wait / DAY,
  unit: 'days',
  met: since >= PARTY.wait && open,
});

declareDecision('tradeparty', {
  label: 'Send a trading party',
  icon: 'metal', // the good the party goes for (a good's icon: page/ui2dec decIcon)
  who: (st, pawn) => farmerOf(st, pawn) !== null,
  options: (st, pawn) => {
    const hh = farmerOf(st, pawn);
    return hh ? GOOD_NAMES.flatMap((good) => sellers(st, hh, good).map((o) => ({ from: o.id, good }))) : [];
  },
  title: (st, pawn, args) => {
    const o = sellerOf(st, args);
    return o
      ? `Send for ${GOODS[goodOf(args)].name} to ${st.farmsteads[o.farmstead as number].name}`
      : 'Send a trading party';
  },
  prereqs: (st, pawn, args): Prereq[] => {
    const hh = farmerOf(st, pawn),
      o = sellerOf(st, args);
    if (!hh || !o) return [{ k: 'seller', sort: 'place', have: 0, need: 1, unit: 'household', met: false }];
    const good = goodOf(args),
      n = blooms(st, hh, o, good),
      hand = fetcherOf(st, hh) >= 0 ? 1 : 0;
    return [
      waitPrereq(
        waitFrom(st, hh.partyBack),
        !(st.tradeParties ?? []).some((x) => x.by === hh.id && x.due === undefined),
      ),
      { k: 'seller', sort: 'place', have: n, need: 1, unit: GOODS[good].unit, met: n >= 1 && takes(st, o, good) },
      { k: 'hand', sort: 'social', have: hand, need: 1, unit: 'member', met: hand > 0 },
    ];
  },
  weigh: (st, pawn, args) => {
    const hh = farmerOf(st, pawn),
      o = sellerOf(st, args);
    return hh && o ? weightOf(st, hh, o, goodOf(args)) : 0;
  },
  preview: (st, pawn, args): Effect[] | null => {
    const hh = farmerOf(st, pawn),
      o = sellerOf(st, args);
    const good = goodOf(args);
    return hh && o ? brings(st, hh, pawn, o, good) : null;
  },
  // the party is called with the sender joined; the households of its village that want the good from the seller are invited, and it
  // sets out once they have answered (PARTY.notice), else the next morning
  take: (st, pawn, args) => {
    const hh = farmerOf(st, pawn) as Household,
      o = sellerOf(st, args) as Household,
      good = goodOf(args),
      G = GOODS[good],
      n = blooms(st, hh, o, good),
      name = st.farmsteads[o.farmstead as number].name,
      { asked } = call(st, villageOf(st, hh), hh, o, good, n);
    return asked
      ? `Called a trading party to ${name} for ${n} ${n === 1 ? G.unit : G.units} of ${G.name}; ${asked} households of the village invited`
      : `Planned a trading party to ${name} for ${n} ${n === 1 ? G.unit : G.units} of ${G.name}, ${Math.round(walk(st, hh, o))} hours' walk there and back`;
  },
});
// The party of village v, sent by household `by` with a stake for n (null: the village's), to seller o for a good; the households of the
// village that may join it are invited (`asked` of them): with any, it sets out PARTY.notice after the morning of its call, and the heads
// not played answer now (the player's household answers by the Decision before it sets out); with none, the next morning.
function call(st: State, v: number, by: Household | null, o: Household, good: string, n = 0) {
  if (!st.tradeParties) st.tradeParties = [];
  const today = Math.floor(st.t / DAY) * DAY + WORK[0],
    x: TradeParty = {
      id: nextId(st, v, good),
      village: v,
      by: by && by.id,
      seller: o.id,
      good,
      departs: today >= st.t ? today : today + DAY,
    };
  st.tradeParties.push(x);
  const asked = householdsOf(st, v).filter((hh) => hh !== by && joinable(st, hh, x));
  if (asked.length) x.departs = today + PARTY.notice;
  if (by) join(st, by, x, n);
  for (const hh of asked) {
    const head = hh.holder as number;
    if (st.pawns[head].control || joinWeight(st, hh, x) < DECIDE.take) continue;
    issue(st, { actor: head, verb: 'choose', args: { key: 'joinparty', args: { party: x.id } }, source: 'planner' });
  }
  crew(st, x);
  return { x, asked: asked.length };
}
// Household hh joins party x with a stake for n units: a task of its plan, on the party's day
function join(st: State, hh: Household, x: TradeParty, n: number) {
  const site = houseOf(st, st.households[x.seller]);
  planJourney(st, hh.id, -1, { kind: 'party', site, party: x.id, n }, Steps.byHand(st, hh.id), dayOf(x));
}
const dayOf = (x: TradeParty) => Math.floor(x.departs / DAY);

// ---- the alderman's call: a party in the village's name, every household invited ----
const live2 = (hh: Household | undefined): hh is Household =>
  !!hh && !hh.dissolved && hh.farmstead !== null && hh.holder !== null;
// The village pawn id is alderman of, or null
function officeOf(st: State, id: number) {
  for (const v of st.villages) if (v.alderman === id && st.pawns[id]?.alive) return v.id;
  return null;
}
const householdsOf = (st: State, v: number) =>
  (st.liveHouseholds ?? []).map((id) => st.households[id]).filter((hh) => live2(hh) && villageOf(st, hh) === v);
// The far sellers village v's households want a good from, each with the households that want it, most wanted first
function wanted(st: State, v: number, good: string) {
  const by = new Map<number, number[]>();
  for (const hh of householdsOf(st, v))
    for (const o of sellers(st, hh, good)) by.set(o.id, [...(by.get(o.id) ?? []), hh.id]);
  return [...by.entries()].sort((a, b) => b[1].length - a[1].length || a[0] - b[0]);
}
type CallArgs = { from: number; good?: string };

declareDecision('callparty', {
  label: 'Call a trading party for the village',
  icon: 'metal',
  who: (st, pawn) => officeOf(st, pawn) !== null,
  options: (st, pawn) => {
    const v = officeOf(st, pawn);
    if (v === null) return [];
    return GOOD_NAMES.flatMap((good) =>
      wanted(st, v, good)
        .filter(([, hs]) => hs.length >= PARTY.least)
        .slice(0, PARTY.choices)
        .map(([from]) => ({ from, good })),
    );
  },
  title: (st, pawn, args) => {
    const o = sellerOf(st, args);
    return o
      ? `Call a party for ${GOODS[goodOf(args)].name} to ${st.farmsteads[o.farmstead as number].name}`
      : 'Call a trading party for the village';
  },
  prereqs: (st, pawn, args): Prereq[] => {
    const v = officeOf(st, pawn),
      o = sellerOf(st, args),
      good = goodOf(args);
    if (v === null || !o) return [{ k: 'seller', sort: 'place', have: 0, need: 1, unit: 'household', met: false }];
    const want = (wanted(st, v, good).find(([from]) => from === o.id)?.[1] ?? []).length,
      sells = takes(st, o, good) ? 1 : 0;
    return [
      waitPrereq(waitFrom(st, st.villages[v].partyBack), !villageParty(st, v, good)),
      { k: 'households', sort: 'social', have: want, need: PARTY.least, unit: 'household', met: want >= PARTY.least },
      { k: 'seller', sort: 'place', have: sells, need: 1, unit: 'household', met: sells > 0 },
    ];
  },
  // an alderman not played calls one whenever enough of the village want it: the office serves the village
  weigh: () => 0.9,
  take: (st, pawn, args) => {
    const v = officeOf(st, pawn) as number,
      o = sellerOf(st, args) as Household,
      { x } = call(st, v, null, o, goodOf(args));
    VB.count.partiesCalled++;
    const to = st.farmsteads[o.farmstead as number].name;
    return `Called a trading party for ${GOODS[x.good].name} to ${to}: ${joinedOf(st, x).length} households joined so far`;
  },
});

// ---- joining ----
// Whether household hh may join party x: of its village, not set out, not joined, and wanting the good from its seller
function joinable(st: State, hh: Household, x: TradeParty) {
  const o = st.households[x.seller];
  return (
    x.due === undefined &&
    villageOf(st, hh) === x.village &&
    !stakeOf(st, hh, x.id) &&
    live2(o) &&
    lack(st, hh, x.good) > 1e-9 &&
    blooms(st, hh, o, x.good) >= 1
  );
}
const joinWeight = (st: State, hh: Household, x: TradeParty) =>
  weightOf(st, hh, st.households[x.seller], x.good, Math.max(PARTY.least, joinedOf(st, x).length + 1));
type JoinArgs = { party: number };

declareDecision('joinparty', {
  label: 'Join the trading party',
  icon: 'metal',
  who: (st, pawn) => farmerOf(st, pawn) !== null,
  options: (st, pawn) => {
    const hh = farmerOf(st, pawn);
    return hh ? (st.tradeParties ?? []).filter((x) => joinable(st, hh, x)).map((x) => ({ party: x.id })) : [];
  },
  title: (st, pawn, args) => {
    const x = partyById(st, (args as JoinArgs).party),
      o = x && st.households[x.seller];
    return x && o && o.farmstead !== null
      ? `Join the party for ${GOODS[x.good].name} to ${st.farmsteads[o.farmstead].name}`
      : 'Join the trading party';
  },
  prereqs: (st, pawn, args): Prereq[] => {
    const hh = farmerOf(st, pawn),
      x = partyById(st, (args as JoinArgs).party);
    const ok = !!hh && !!x && joinable(st, hh, x);
    return [{ k: 'party', sort: 'social', have: ok ? 1 : 0, need: 1, unit: 'party', met: ok }];
  },
  weigh: (st, pawn, args) => {
    const hh = farmerOf(st, pawn),
      x = partyById(st, (args as JoinArgs).party);
    return hh && x ? joinWeight(st, hh, x) : 0;
  },
  preview: (st, pawn, args): Effect[] | null => {
    const hh = farmerOf(st, pawn),
      x = partyById(st, (args as JoinArgs).party);
    return hh && x ? brings(st, hh, pawn, st.households[x.seller], x.good) : null;
  },
  lapses: (st, pawn, args) => partyById(st, (args as JoinArgs).party)?.departs ?? null,
  take: (st, pawn, args) => {
    const hh = farmerOf(st, pawn) as Household,
      x = partyById(st, (args as JoinArgs).party) as TradeParty,
      G = GOODS[x.good],
      n = blooms(st, hh, st.households[x.seller], x.good);
    join(st, hh, x, n);
    return `Joined the trading party for ${n} ${n === 1 ? G.unit : G.units} of ${G.name}`;
  },
});

// ---- setting out (sim/journeyplan, the morning it is due) ----
// Whether pawn id of household hh is at home to carry a party's load: 14 or more, and leaving no small child alone
const carries = (st: State, hh: Household, id: number) => {
  const p = st.pawns[id];
  return (
    p.alive &&
    p.household === hh.id &&
    atLeast(st, p, 'youth') &&
    st.agents[id]?.away === undefined &&
    leaves(st, id, worth(st, hh))
  );
};
// The one of household hh free to carry now, when its plan names nobody, or -1
const freeOf = (st: State, hh: Household) => {
  const id = fetcherOf(st, hh);
  return id >= 0 && st.agents[id].away === undefined ? id : -1;
};
const loadsOf = (n: number, good: string) => Math.ceil(n / backOf(good));
// The carriers of party x, one a back load (backOf), the biggest stake first, are named in their
// households' plans before its day, and so sent on no other errand; those named already stay. The day is the party's: a household's
// task moved to another is set back.
function crew(st: State, x: TradeParty) {
  const all = members(st, x.id, x.village).sort((a, b) => b.s.what.goal.n - a.s.what.goal.n || a.hh.id - b.hh.id);
  for (const { s } of all) {
    if (Math.floor(Steps.startsAt(s) / DAY) !== dayOf(x)) Steps.openFrom(s, dayOf(x));
  }
  let left = loadsOf(stakes(st, x), x.good) - all.filter(({ s }) => s.who.length).length;
  for (const { hh, s } of all) {
    if (left <= 0) return;
    if (s.who.length) continue;
    const by = freeOf(st, hh);
    if (by < 0) continue;
    Steps.handStep(s, by);
    left--;
  }
}
// Party x sets out: the purchase is what the joined staked for, at most what the seller still has, each household's share in whole units,
// the biggest stake first; the carriers, one a back load, those named in the plans first, else of the biggest stakes with a hand free; the
// goods held at the seller until taken up there (sim/gifts setAside, held); the price carried out by the first (sim/journeys carryOut), a
// back load at most, the rest owed (sim/credit); the carriers' food for the way paid them from the others' stakes. The household that
// sent it waits PARTY.wait from its return, or the village for its called party; those who joined do not. With no seller, nothing
// left or no carrier it does not (Outcome).
function setOut(st: State, x: TradeParty): Outcome {
  const o = st.households[x.seller];
  if (!live2(o)) return 'the seller has left the farm';
  const share = shares(st, x),
    total = share.reduce((s, j) => s + j.n, 0),
    loads = loadsOf(total, x.good);
  if (total < 1) return `${st.farmsteads[o.farmstead as number].name} has no ${GOODS[x.good].name} left`;
  const named = share.filter((j) => j.who >= 0 && carries(st, j.hh, j.who)).map((j) => ({ ...j, by: j.who })),
    others = share
      .filter((j) => !named.some((c) => c.hh === j.hh))
      .map((j) => ({ ...j, by: freeOf(st, j.hh) }))
      .filter((j) => j.by >= 0),
    carriers = [...named, ...others].slice(0, loads);
  if (carriers.length < loads) return { away: 'nobody was free to carry the load' };
  const house = houseOf(st, o),
    days = Math.ceil(walk(st, carriers[0].hh, o) / TRAVEL.dayWalk) + TRAVEL.spare;
  x.due = Object.fromEntries(share.map((j) => [String(j.hh.id), j.n])); // out: the hold is its carriers' stops' from here
  x.back = st.t + days * DAY;
  let rest = total;
  carriers.forEach((c, i) => {
    const k = Math.min(backOf(x.good), rest);
    rest -= k;
    if (setAside(st, o, c.hh, k, { kind: 'sale', good: x.good, hold: true, carrier: c.by }) !== true) return; // held in the seller's store until taken up
    tagSale(st, c.by, c.hh.id, house, { party: x.id });
    if (i === 0) payOut(st, x, o, share, c.by, c.hh, house);
    feedCarrier(st, share, carriers, c.hh, (days * rationOf(st, st.pawns[c.by])) / Road.packRate(st, null), total);
  });
  VB.count.tradeParties++;
  if (x.by !== null) {
    st.households[x.by].partyBack = x.back; // only the sender waits; those it invited may send their own when they need to
    return null;
  }
  const v = st.villages[x.village];
  v.partyBack = x.back;
  if (v.alderman != null && st.pawns[v.alderman]?.alive)
    personEvent(
      st,
      v.alderman,
      'partyOut',
      `The village's trading party set out for ${st.farmsteads[o.farmstead as number].name}`,
      false,
    );
  return null;
}
// A party in the plans of the households that joined it: it sets out as one on its day, waits as one for its carriers, and when it is
// called off each is told why (sim/journeyplan)
journey('sim/tradeparty', 'party', 2075, {
  noun: 'trading party',
  name: 'Trading party',
  icon: 'metal',
  off: 'Got nothing from the trading party',
  same: (s, _who, goal) => s.what.goal.party === goal.party,
  // the walk of the one who carries; a household that only stakes has none
  hours: (st, hh, _who, goal) => {
    const x = partyById(st, goal.party!),
      o = x && st.households[x.seller];
    return o && live2(o) ? Math.ceil(walk(st, hh, o) / TRAVEL.dayWalk) * TRAVEL.dayWalk : 0;
  },
  shared: {
    members: (st, goal) => members(st, goal.party!),
    setOut: (st, goal) => {
      const x = partyById(st, goal.party!);
      if (!x || x.due !== undefined) return 'the party is gone';
      if (Math.floor(st.t / DAY) < dayOf(x)) return { away: 'its day never came' }; // a task moved before the party's day (crew)
      const out = setOut(st, x);
      if (typeof out === 'string') lapse(st, x);
      return out;
    },
    missed: (st, hh, goal) => (partyById(st, goal.party!)?.due?.[String(hh.id)] ? null : 'too little was left to buy'),
  },
});
// What each joined household of party x buys: its stake, the biggest first, as far as the seller has it besides its other holds (the
// goods are the party's from its call: a need of the seller's own that grew since does not take them back), and the one its plan
// names to carry (-1: nobody)
function shares(st: State, x: TradeParty) {
  const o = st.households[x.seller];
  let left = Math.floor(Stores.heldOf(o, x.good) - Targets.heldFor(st, o, x.good) + stakes(st, x) + 1e-9);
  return members(st, x.id, x.village)
    .sort((a, b) => b.s.what.goal.n - a.s.what.goal.n || a.hh.id - b.hh.id)
    .map(({ hh, s }) => {
      const n = Math.min(s.what.goal.n as number, left);
      left -= n;
      return { hh, n, who: (s.who[0] ?? -1) as number };
    })
    .filter((j) => j.n >= 1);
}
type Share = { hh: Household; n: number };
// The price: as much of each household's grain to spare as the first carrier's back holds goes out with it (Kim, 22 Dec 2026: the party
// carries its grain), handed over at the seller's door as the goods are taken up (sim/journeys); the rest is owed by each (sim/credit)
function payOut(st: State, x: TradeParty, o: Household, share: Share[], by: number, carrier: Household, house: number) {
  const price = unitPrice(st, x.good),
    parts: Record<string, number> = {};
  const ware: { good: string; n: number }[] = [];
  let paid = 0,
    room = TRAVEL.load;
  for (const j of share) {
    const got = payInHand(st, o, j.hh, j.n * price, room, parts);
    paid += got.grain;
    room -= got.grain + got.ware.reduce((w, x) => w + x.n * Goods.weightOf(x.good), 0);
    ware.push(...got.ware);
  }
  if (paid > 1e-9 || ware.length)
    carryOut(st, by, carrier.id, house, { to: o.id, n: paid, parts, ...(ware.length ? { ware } : {}) });
}
// A carrier's food for the way, `food` rations of grain, paid it by the households joined that carry nothing, by their stakes
function feedCarrier(st: State, share: Share[], carriers: Share[], to: Household, food: number, total: number) {
  for (const j of share) {
    if (carriers.some((q) => q.hh === j.hh)) continue;
    const got: Record<string, number> = {},
      n = Stores.takeSpare(st, j.hh, (food * j.n) / total, 'party', got);
    if (n > 1e-9) Stores.put(st, to, 'grain', n, 'party', got);
  }
}
function lapse(st: State, x: TradeParty) {
  st.tradeParties = (st.tradeParties ?? []).filter((y) => y !== x);
}
// Each morning a party called has its carriers named; one that a household sent and all have left, one nobody joined by its day, and one
// whose loads never came in by PARTY.late past its reckoned return, is given up
function partyDay(st: State) {
  for (const x of [...(st.tradeParties ?? [])]) {
    if (x.due === undefined) {
      crew(st, x);
      if ((x.by !== null || st.t >= x.departs) && !members(st, x.id).length) lapse(st, x);
    } else if (x.back !== undefined && st.t > x.back + PARTY.late) lapse(st, x);
  }
}
// Whether any party is called or under way (sim/clock runs partyDay only then)
const called = (st: State) => !!(st.tradeParties && st.tradeParties.length);
// A party's load in at its carrier's: the carrier's own share kept, the rest handed to the others owed, biggest first (they live in the
// one village: the carrier hands it over at their doors), and the party over once nothing is owed
on('partyIn', 'sim/tradeparty', (st: State, d) => {
  const x = partyById(st, d.party);
  if (!x || !x.due) return;
  let n = d.n;
  const own = Math.min(n, x.due[String(d.hh.id)] ?? 0);
  if (own > 0) x.due[String(d.hh.id)] -= own;
  n -= own;
  for (const [id, owed] of Object.entries(x.due).sort((a, b) => b[1] - a[1])) {
    const hh = st.households[+id];
    if (!(n > 1e-9) || !(owed > 1e-9) || !live2(hh)) continue;
    const k = Math.min(n, owed);
    Stores.take(st, d.hh, d.good, k, { kind: 'party', to: st.farmsteads[hh.farmstead as number].name });
    Stores.put(st, hh, d.good, k, { kind: 'party', from: st.farmsteads[d.hh.farmstead as number].name });
    x.due[id] -= k;
    n -= k;
  }
  if (Object.values(x.due).every((k) => !(k > 1e-9))) lapse(st, x);
});

export { PARTY, sellers, profit, blooms, partyDay, called, wanted, officeOf, joinedOf };
