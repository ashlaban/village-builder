// @sys sim/tradeparty [agency]: the Decision "Send a trading party" (Kim, 20 Dec 2026, after Gotland's farmer-traders: a household head
//   sends a party to a place when it expects a profit, then waits ten game weeks; Decided 20 Dec: the wait is counted from the return, the
//   household's and the village's apart). The first good is iron (the iron slice, docs/mocks/farmer-trader/iron.md, step 6): a household
//   that wants iron and finds none to buy within a day's walk (sim/woodsale BUY.reach) sends one of its members to a household farther off
//   that spares some. The blooms are set aside at the seller's house as the buyer's and fetched home by the member (sim/gifts setAside,
//   sim/journeys: a fetch, a load at a time); the price goes out with the fetcher as grain, a back load of it at most, and the rest is owed
//   (carryPrice; Kim, 22 Dec 2026), as at a door (sim/credit settle) when no fetcher is on the way.
//   Copper bars are the second good (Kim, 22 Dec 2026: copper reaches villages without it by trading parties): sent for by a household
//   that means to have kettles beaten (sim/copper: a smith with kettles ordered), a bar worth a kettle's share to it.
//   The village's call (tier 2) is to come.
import type { Household, HouseholdPlan, State } from '../types.ts';
import * as VB from '../vb.ts';
import { declareDecision, type Prereq, type Effect } from './decisions.ts';
import { DAY, SPEED, TRAVEL } from './rules.ts';
import { hexSteps } from './hex.ts';
import { hoursBetween } from './villagehours.ts';
import * as Targets from './targets.ts';
import * as Stores from './stores.ts';
import { BUY, takes, spare, unitPrice } from './woodsale.ts';
import { setAside, fetcherOf } from './gifts.ts';
import { openOf, placedOf } from './asks.ts';
import { settle, payInHand } from './credit.ts';
import { carryOut, fetchesSale } from './journeys.ts';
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
}
// @state household.partyBack: the game hour the household's last trading party is reckoned home (its walk there and back by
//   TRAVEL.dayWalk hours a day), absent before its first; the wait (PARTY.wait) counts from it. Written only here.
// @notstock household.partyBack: a time, no quantity of a good

// @tunable PARTY (Proposed, 21 Dec 2026, for the tuning run): near, the door's reach (sim/woodsale BUY.reach: a day's walk), within which
// a seller is fetched from at the door, not by a party; hours, the walking hours over land between the villages within which a party
// looks for a seller (three days' walk, TRAVEL.dayWalk's three times: sim/villagehours, so never across water no road crosses); wait,
// the game hours between a party's return and the next (Kim, 20 Dec 2026: ten game weeks, 40 game days); years, the years of the
// household's wear a party buys for at most (it goes seldom, so it buys for more than a season); choices,
// the most sellers offered at once, nearest first.
const PARTY = { near: BUY.reach, hours: 3 * TRAVEL.dayWalk, wait: 40 * DAY, years: 2, choices: 3 };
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
VB.counter('tradeParties', 'Trading parties sent (sim/tradeparty)');

const headOf = (st: State, id: number): Household | null => {
  const h = st.pawns[id].household;
  const hh = h === null ? null : st.households[h];
  return hh && !hh.dissolved && hh.holder === id && hh.farmstead !== null ? hh : null;
};
const houseOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead as number].house;
// What household hh lacks of a good: its need (iron the mending's, where iron pays it: sim/ironwork; copper its kettles', sim/copper)
// beyond what it holds.
const lack = (st: State, hh: Household, good: string) =>
  Math.max(0, Targets.need(st, hh, good) - Stores.heldOf(hh, good));
// The units of a good a party of household hh buys from household o: its lack, or PARTY.years of its wear where that is more, whole, at
// least one, at most what o spares.
const blooms = (st: State, hh: Household, o: Household, good = 'metal/iron') =>
  Math.min(
    Math.floor(spare(st, o, good) + 1e-9),
    Math.max(1, Math.ceil(Math.max(lack(st, hh, good), PARTY.years * GOODS[good].wear(st, hh)))),
  );
// The walking hours over land from household hh's village to household o's (sim/villagehours; Infinity by no land route), at least the
// walk between the houses as the crow flies; there and back, twice that.
const villageOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead as number].village;
const oneWay = (st: State, hh: Household, o: Household) => {
  const a = villageOf(st, hh),
    b = villageOf(st, o),
    h = Number.isInteger(a) && Number.isInteger(b) ? hoursBetween(st, a, b, 'land') : Infinity;
  return Math.max(h, hexSteps(st.w, houseOf(st, hh), houseOf(st, o)) / SPEED);
};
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
// What holds a household's own party back, registered at load (sim/voyage: its village's voyage for the good, Kim, 23 Dec 2026 Q6)
const HOLD: ((st: State, hh: Household, good: string) => boolean)[] = [];
const holdParty = (fn: (st: State, hh: Household, good: string) => boolean) => HOLD.push(fn);
// The sellers a party of household hh may go to: households beyond a day's walk and within PARTY.hours over land that spare a bloom,
// nearest first; none while it has iron ordered at the gathering (a playtest of 21 Dec 2026: parties sent across water by the crow's
// steps walked for weeks and starved on the road),
// PARTY.choices of them; none while one within a day's walk spares some (the door is nearer: sim/woodsale) or it lacks no iron.
function sellers(st: State, hh: Household, good = 'metal/iron'): Household[] {
  if (!(lack(st, hh, good) > 1e-9) || ordered(st, hh, good) || HOLD.some((held) => held(st, hh, good))) return [];
  const f = st.farmsteads[hh.farmstead as number];
  const near: [number, Household][] = [];
  for (const id of st.liveHouseholds ?? []) {
    const o = st.households[id];
    if (o === hh || o.dissolved || o.farmstead === null) continue;
    const d = hexSteps(st.w, f.house, houseOf(st, o));
    if (!takes(st, o, good)) continue;
    if (d <= PARTY.near) return []; // fetched at the door (sim/woodsale seekGood)
    const h = oneWay(st, hh, o);
    if (h <= PARTY.hours) near.push([h, o]);
  }
  near.sort((a, b) => a[0] - b[0] || a[1].id - b[1].id);
  return near.slice(0, PARTY.choices).map((x) => x[1]);
}
// What a purchase from household o is to household hh: the blooms it would buy (none while it lacks no iron) and the hours of the walk
// there and back (sim/voyage weighs a village voyage by them)
const reckon = (st: State, hh: Household, o: Household, good = 'metal/iron') => ({
  n: lack(st, hh, good) > 1e-9 ? blooms(st, hh, o, good) : 0,
  walk: walk(st, hh, o),
});
// What a party to household o brings household hh, by its head's reckoning (step 3: what a bloom saves its tools, sim/ironwork
// bloomWorth), less the price (custom's worth, as at a door) and the hours of the member's walk at the food an hour of land work brings.
function profit(st: State, hh: Household, o: Household, good = 'metal/iron') {
  const n = blooms(st, hh, o, good);
  return n * (GOODS[good].worth(st, hh) - unitPrice(st, good)) - walk(st, hh, o) * landRate();
}
type Args = { from: number; good?: string };
const goodOf = (args: object) => (args as Args).good ?? 'metal/iron';
const sellerOf = (st: State, args: object) => {
  const o = st.households[(args as Args).from];
  return o && !o.dissolved && o.farmstead !== null ? o : null;
};

declareDecision('tradeparty', {
  label: 'Send a trading party',
  icon: 'metal', // the good the party goes for (a good's icon: page/ui2dec decIcon)
  who: (st, pawn) => headOf(st, pawn) !== null,
  options: (st, pawn) => {
    const hh = headOf(st, pawn);
    return hh ? GOOD_NAMES.flatMap((good) => sellers(st, hh, good).map((o) => ({ from: o.id, good }))) : [];
  },
  title: (st, pawn, args) => {
    const o = sellerOf(st, args);
    return o
      ? `Send for ${GOODS[goodOf(args)].name} to ${st.farmsteads[o.farmstead as number].name}`
      : 'Send a trading party';
  },
  prereqs: (st, pawn, args): Prereq[] => {
    const hh = headOf(st, pawn),
      o = sellerOf(st, args);
    if (!hh || !o) return [{ k: 'seller', sort: 'place', have: 0, need: 1, unit: 'household', met: false }];
    const good = goodOf(args),
      since = hh.partyBack === undefined ? PARTY.wait : st.t - hh.partyBack,
      n = blooms(st, hh, o, good);
    return [
      {
        k: 'wait',
        sort: 'position',
        have: Math.max(0, since) / DAY,
        need: PARTY.wait / DAY,
        unit: 'days',
        met: since >= PARTY.wait,
      },
      { k: 'seller', sort: 'place', have: n, need: 1, unit: GOODS[good].unit, met: n >= 1 && takes(st, o, good) },
      {
        k: 'hand',
        sort: 'social',
        have: fetcherOf(st, hh) >= 0 ? 1 : 0,
        need: 1,
        unit: 'member',
        met: fetcherOf(st, hh) >= 0,
      },
    ];
  },
  // a head not played sends a party when it expects a profit: the more, the surer (0.5 at none, 1 at a profit of the price paid)
  weigh: (st, pawn, args) => {
    const hh = headOf(st, pawn),
      o = sellerOf(st, args);
    if (!hh || !o) return 0;
    const good = goodOf(args),
      p = profit(st, hh, o, good),
      cost = blooms(st, hh, o, good) * unitPrice(st, good);
    return p > 0 && cost > 0 ? Math.min(1, 0.5 + (0.5 * p) / cost) : 0;
  },
  preview: (st, pawn, args): Effect[] | null => {
    const hh = headOf(st, pawn),
      o = sellerOf(st, args);
    const good = goodOf(args);
    return hh && o ? [{ k: 'given', pawn, good, n: blooms(st, hh, o, good) }] : null;
  },
  take: (st, pawn, args) => {
    const hh = headOf(st, pawn) as Household,
      o = sellerOf(st, args) as Household,
      good = goodOf(args),
      G = GOODS[good],
      n = blooms(st, hh, o, good),
      hours = walk(st, hh, o),
      name = st.farmsteads[o.farmstead as number].name;
    const set = setAside(st, o, hh, n, 'sale', good, undefined, true); // held in the seller's store until taken up
    if (set !== true) return `No trading party went to ${name}: ${set}`;
    carryPrice(st, o, hh, n * unitPrice(st, good));
    hh.partyBack = backAt(st, hours);
    VB.count.tradeParties++;
    return `Sent a trading party to ${name} for ${n} ${n === 1 ? G.unit : G.units} of ${G.name}, ${Math.round(hours)} hours' walk there and back`;
  },
});

// The price of a party's goods, n rations, paid (Kim, 22 Dec 2026: the party carries its grain): as much of the buyer's grain to spare as
// one back carries (TRAVEL.load) goes out with its fetcher to the seller's house, handed over there as the goods are taken up (sim/journeys
// fetchStop); the rest is owed (sim/credit). With no fetcher on the way, paid as at a door (sim/credit settle).
function carryPrice(st: State, o: Household, hh: Household, n: number) {
  const house = st.farmsteads[o.farmstead as number].house,
    by = fetcherOf(st, hh);
  if (by < 0 || !fetchesSale(st, by, hh.id, house)) return settle(st, o, hh, n);
  const parts: Record<string, number> = {},
    r = payInHand(st, o, hh, n, TRAVEL.load, parts);
  if (r.paid > 1e-9) carryOut(st, by, hh.id, house, { to: o.id, n: r.paid, parts });
  return r;
}

export { PARTY, sellers, profit, blooms, reckon, carryPrice, holdParty };
