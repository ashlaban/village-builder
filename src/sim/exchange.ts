// @sys sim/exchange [agency]: deals between parties, the gift for now (VB-216): whether one goes ahead (the floor, allowance), and settling it through
import type { Goal } from './methods.ts';
import type { NeedCtx } from './foodneed.ts';
import type {
  Household,
  State,
  Job,
  Agent,
  Offer,
  HouseholdPlan,
  Village,
  CowWant,
  Farmstead,
  OfferSide,
} from '../types.ts';
import type { Cal } from './rules.ts';
import type { Post } from './kinds.ts';
import { onTile } from '../world/grid.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as Norms from './norms.ts';
import * as Deal from './deal.ts';
import { HELP, GOODWILL, HERD, TRAVEL, YEAR_DAYS, stalled, setsOut } from './rules.ts';
import * as M_sim_methods from './methods.ts';
import * as Rules from './registry.ts';
import { emit } from './events.ts';
import { householdPlan } from './steps.ts';
import { issue } from './commands.ts';
import { agentWhy } from './questions.ts';
import { personEvent, atHousehold, holdingOf, age, childrenOf, siblingsOf, log, fullName, leaves } from './records.ts';
import { withinDay, byLand } from './villagehours.ts';
import { passage } from './boating.ts';
import { fetchJourney } from './pose.ts';
import { addTie } from './ties.ts';
import * as M_sim_traits from './traits.ts';
import { book, balance, remember } from './relations.ts';
import { MOOD, level as moodOf, word as moodWord } from './mood.ts';
import { herdsOf, hayHeld, canSpare } from './herds.ts';
import { payInAnimals } from './droving.ts';
import * as Goods from './goods.ts';
import * as Stores from './stores.ts';
import { floorOf, dailyNeed, servedLast } from './hunger.ts';
import { daysOfFood } from './foodneed.ts';
import * as Offers from './offers.ts';
import * as Credit from './credit.ts';
import { jobs } from './tasks.ts';
import { isHand } from './ages.ts';
import { toRef, refOf } from './party.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    askRefused: { asker: number; by: number };
    gift: { giver: number; receiver: number; worth: number };
  }
}
// sim/stores and sim/relations, its worth booked as goodwill between the two holders (VB-217); a household's want of a cow, the deal or
// the start in life that meets it and the job that leads the animal home (VB-390); whom a household deals with first, its kin

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/exchange', {
  gift: { keep: 'generation', personal: true, skip: 'help' },
});

// allowance's goodwill term (design.md, The gift: Allowance), relations' quantity, contributed here because its limit needs the receiving
// household's need: plus what the giver owes the receiver, minus what the receiver owes beyond GOODWILL.limitDays of its household's
// need. Switched on by GOODWILL.acts (VB-220).
// A deal's context (allowance's and dealAllowance's): the two holders and their households (or a village's store).
export type DealCtx = {
  giver: number | null;
  receiver: number | null;
  from: Household | null;
  to: Household | Village | null;
};
const goodwillTerm = (st: State, c: DealCtx) => {
  if (!GOODWILL.acts || c.giver === null || c.receiver === null || c.to === null || !isHousehold(c.to)) return 0;
  const owed = balance(st, c.giver, c.receiver); // > 0: the receiver owes the giver
  return owed < 0 ? -owed : -Math.max(0, owed - GOODWILL.limitDays * dailyNeed(st, c.to));
};
// allowance's opinion term (design.md, The gift: Allowance; Kim, 10 Nov): the giver's opinion of the receiver, -1 to 1, times
// GOODWILL.opinionRations. Coupled with goodwill, which colours opinion (gratitude): a high opinion lets a deal through.
const opinionTerm = (st: State, c: DealCtx) =>
  !GOODWILL.acts || c.giver === null || c.receiver === null
    ? 0
    : GOODWILL.opinionRations * Offers.answerOpinion(st, c.giver, c.receiver);
// A deal's allowance (VB-302; target-v2 5.1 and 5.2): what one side lets a swap cost it toward the other, its goodwill and its opinion
// only, so that between strangers it is near zero (a gift's allowance adds the giver's grain above its floor and its reserve, the size
// of a gift). It may be below zero: a side owed beyond the limit wants a gain. Context as allowance's: {giver, receiver, from, to}.
Rules.declare({ id: 'dealAllowance', owner: 'sim/exchange', combine: 'sum', base: () => 0 });
for (const rule of ['allowance', 'dealAllowance']) {
  const tunables = ['GOODWILL.acts'];
  Rules.contribute({
    rule,
    source: 'sim/exchange',
    key: 'goodwill',
    label: 'Goodwill',
    tunables: [...tunables, 'GOODWILL.limitDays'],
    value: goodwillTerm,
  });
  Rules.contribute({
    rule,
    source: 'sim/exchange',
    key: 'opinion',
    label: 'Opinion of them',
    tunables: [...tunables, 'GOODWILL.opinionRations'],
    value: opinionTerm,
  });
}
// allowance's mood term (VB-875; design.md, Traits, talk and stories: Mood): the giving holder's mood moves what it would give up, by
// MOOD.gives.days of its household's need at the ends of the scale: a holder low in spirits holds on to what it has. Read when a gift,
// an ask or help is weighed, so mood is read where an answer is given and nowhere else (no pass; sim/mood's level allocates nothing).
function moodTerm(st: State, c: DealCtx) {
  const m = c.giver === null ? null : moodOf(st, c.giver);
  return m === null || c.from === null ? 0 : (MOOD.gives.days * (m - MOOD.base) * dailyNeed(st, c.from)) / MOOD.base;
}
Rules.contribute({
  rule: 'allowance',
  source: 'sim/exchange',
  key: 'mood',
  label: 'Mood',
  tunables: ['MOOD.gives.days'],
  value: moodTerm,
});
// A gift {from, to, good, n, source}: from and to are households or villages (a village gives from its store, or takes the yearly
// filling). Sizes are compared with a tolerance, since the size help asks for is reckoned apart from the allowance's sum.
const TOLERANCE = 1e-9;
// Customary worth in rations a unit, until worth is a norm (slice 4; design.md, The gift: Unit and decay).
const WORTH = { grain: 1 };
type Party = Household | Village;
const isHousehold = (x: Party): x is Household => 'farmstead' in x;
const nameOf = (st: State, x: Party) => (isHousehold(x) ? st.farmsteads[x.farmstead].name : x.name);
const ctx: DealCtx = { giver: null, receiver: null, from: null, to: null }; // reused, so allowance's value allocates nothing
// A gift as sim/offers giftOf makes it (or a weighing's own: an ask's, a cow's deal).
// fromKeep, by: a retired pawn's gift from its keep's own (VB-2097): the keep's id, and the pawn who gives.
type GiftTerms = {
  from: Party;
  to: Party;
  n: number;
  source?: string;
  keep?: boolean;
  loan?: boolean;
  fromKeep?: number;
  by?: number;
  good?: string; // absent: grain
};
// A gift is weighed at its size, the customary worth of what is given (rations of grain; design.md, The gift: Acceptance), not by need:
// the giver's allowance already counts the grain it holds above its floor and reserve (sim/hunger's term), so need would count it twice.
const giftValue: Deal.LotValue = (st, hh, lot, sign) => sign * lot.n * WORTH.grain;
const giftLot: Deal.DealLot = { good: 'grain', n: 0 },
  giftSide: Deal.Side = {
    hh: null as unknown as Household,
    gives: [giftLot],
    gets: [],
    allowance: 0,
    floorOk: true,
    value: giftValue,
  };
// Whether household hh gives n rations within its allowance (sim/deal's one check; the floor is assessGift's own, told apart)
function giftWithin(st: State, hh: Household, n: number, allowance: number) {
  giftLot.n = n;
  giftSide.hh = hh;
  giftSide.allowance = allowance;
  return Deal.weigh(st, giftSide).accept;
}
// Whether a gift goes ahead: a giving household keeps its floor and gives no more than its allowance toward the receiver; a village
// store has neither and gives what it holds. The player's pawn passes both (The gift: the player's gift; the warning is VB-221's).
// {floorOk, allowance, accept, why}: why is null when the gift is accepted, else the reason.
function assessGift(st: State, o: GiftTerms) {
  let floorOk: boolean,
    allowance = Infinity;
  // the retired's own is not the household's: the household's floor and allowance do not hold it (sim/offers giftOf bounds it by the
  // keep's own; VB-2097)
  if (o.fromKeep !== undefined) return { floorOk: true, allowance, accept: true, why: null };
  if (isHousehold(o.from)) {
    floorOk = Stores.grainOf(o.from) - o.n >= floorOf(st, o.from) - TOLERANCE;
    ctx.giver = o.from.holder;
    ctx.receiver = isHousehold(o.to) ? o.to.holder : null;
    ctx.from = o.from;
    ctx.to = o.to;
    allowance = Rules.value(st, 'allowance', ctx);
  } else floorOk = o.n <= Stores.grainOf(o.from) + TOLERANCE;
  // the keep is a due of custom: held to the floor, not the allowance; a village store has no allowance
  const player = o.source === 'player',
    within = o.keep === true || !isHousehold(o.from) || giftWithin(st, o.from, o.n, allowance);
  const why =
    !floorOk && (!player || !isHousehold(o.from))
      ? `it would take ${nameOf(st, o.from)} below its floor`
      : !within && !player
        ? `${nameOf(st, o.from)} would give at most ${Math.round(allowance)} rations`
        : null;
  return { floorOk, allowance, accept: why === null, why };
}
// What the player is told before its pawn's household gives n below its floor (VB-221; The gift: the player's gift): null when the
// gift leaves the floor whole, else {below (rations under the floor after it), days (the floor's days of need), hungry (the members
// its feed order serves last, as pawn ids)}. Reads only; the gift itself is the verb's.
function giftWarning(st: State, from: Household, n: number) {
  const below = floorOf(st, from) - (Stores.grainOf(from) - n);
  return below > TOLERANCE ? { below, days: HELP.floorDays, hungry: servedLast(st, from) } : null;
}
// The gift's moves and records, as help made them (help.js, VB-039): the receiver's grain (in the crops the giver's take gave, `parts`)
// and its records (booked).
function receive(
  st: State,
  from: Party | null,
  to: Household,
  n: number,
  fromName: string,
  parts?: Record<string, number>,
  by?: number,
  good = 'grain',
) {
  Stores.put(st, to, good, n, { kind: 'gift', from: fromName }, good === 'grain' ? parts : undefined);
  booked(st, from, to, n, fromName, by, good);
}
// The customary worth of n of a good, in rations (sim/norms: a quantum's worth over its units): a gift's goodwill
const goodsWorth = (good: string, n: number) =>
  good === 'grain' ? n * WORTH.grain : (n * Norms.norm('worth', good)) / Goods.goodOf(good).quantum;
// A gift's records: the receiving holder's event, then the giver's, the tie between the two holders, and the goodwill booked between
// them. Rights move at once (AGENTS.md, the hard rule): a gift that is fetched is booked at the ask, its grain at each arrival (VB-461).
// A village's store gives through its alderman, the village's agent (VB-314): `from` is then the village, and he is the giver booked; with
// no alderman (a village with no holder) nothing is booked, as before.
const giverOf = (st: State, from: Party) =>
  isHousehold(from) ? from.holder : from.alderman != null && st.pawns[from.alderman].alive ? from.alderman : null;
// `by`: the pawn who gives, where it is not the giving party's agent (a retired pawn from its keep's own, VB-2097)
function booked(
  st: State,
  from: Party | null,
  to: Household,
  n: number,
  fromName: string,
  by?: number,
  good = 'grain',
) {
  const ht = to.holder !== null ? st.pawns[to.holder] : null,
    gid = by !== undefined ? by : from ? giverOf(st, from) : null;
  if (ht)
    personEvent(st, ht.id, 'gift', `Received ${Math.round(n)} ${good} from ${fromName}`, {
      n: Math.round(n),
      other: gid,
      ...atHousehold(st, to),
    });
  if (from) {
    const hf = gid !== null ? st.pawns[gid] : null;
    if (hf)
      personEvent(
        st,
        hf.id,
        'gift',
        `Gave ${Math.round(n)} ${good} to ${st.farmsteads[to.farmstead].name}`,
        ht
          ? false
          : {
              n: Math.round(n),
              ...atHousehold(st, to),
            },
      ); // with a receiving holder, recorded above
    const two = hf && ht && hf.id !== ht.id; // one holder of both (a guardian's two, a holder who moved): nothing between them (VB-1362)
    if (two && hf.ties && ht.ties)
      for (const [a, b] of [
        [hf, ht],
        [ht, hf],
      ])
        addTie(st, a.id, b.id, HELP.tieGain);
    if (two) book(st, hf.id, ht.id, goodsWorth(good, n)); // the giver is owed the gift's worth (Who books: the two holders)
    // a household's gift is a deed the village sees, the grain carried across it (VB-705): its giver's standing (sim/society)
    if (two && isHousehold(from)) emit(st, 'gift', { giver: hf.id, receiver: ht.id, worth: goodsWorth(good, n) });
  }
}
VB.counter(
  'giftUncarried',
  'Grain a gift settled at once between two farmsteads, or from a village store to a household: none, by the hard rule (sim/exchange; ' +
    'VB-461)',
);
// Settles an accepted gift between two households of one farmstead, which is one place (the hard rule): what goes between places is
// carried, hauled or fetched (sim/journeys) and booked by `receive` as it arrives (VB-1111). Only the verb `deliver` calls it (tests/commands.js).
function settleGift(st: State, o: GiftTerms) {
  // grain that changes place at once between two farmsteads (VB-461, VB-849: the verb has it fetched or hauled; tests/lib/invariants.js holds this at 0)
  if (!isHousehold(o.to) ? isHousehold(o.from) : !isHousehold(o.from) || o.from.farmstead !== o.to.farmstead)
    VB.count.giftUncarried += o.n;
  if (!isHousehold(o.to))
    Stores.move(st, o.from, o.to, 'grain', o.n, { kind: 'gift', to: 'the village store' }); // the yearly filling
  else if (o.loan) {
    // a loan within one farmstead (VB-312): it changes owner where it lies, and books an obligation (sim/loans), not goodwill
    if (!isHousehold(o.from)) throw new Error("settleGift: a loan within a farmstead is a household's");
    const parts: Record<string, number> = {};
    Stores.take(st, o.from, 'grain', o.n, { kind: 'loan', to: st.farmsteads[o.to.farmstead].name }, parts);
    Stores.put(st, o.to, 'grain', o.n, { kind: 'loan', from: st.farmsteads[o.from.farmstead].name }, parts);
  } else {
    // the giver's grain goes in the proportion it holds its crops (VB-347): taken first, then received
    const parts: Record<string, number> = {},
      good = o.good ?? 'grain',
      fromName = isHousehold(o.from) ? st.farmsteads[o.from.farmstead].name : o.from.name;
    Stores.take(st, o.from, good, o.n, { kind: 'gift', to: st.farmsteads[o.to.farmstead].name }, parts);
    receive(st, o.from, o.to, o.n, fromName, parts, o.by, good);
  }
}
// ---- the goods bases of sim/offers (VB-690): a gift, and an ask ----
// The receiving party a gift's `to` names, as giftOf's target: the household a pawn holds, or a village; or why there is none
type ToOf = number | OfferSide | null;
function receiverOf(st: State, to: ToOf) {
  if (typeof to === 'number' && Number.isInteger(to)) {
    const hh = st.pawns[to] && st.pawns[to].died === null ? holdingOf(st, to) : null;
    return hh ? hh.id : `pawn ${to} holds no household`;
  }
  // a household takes through its head (Kim, 4 Dec 2026, VB-2130): one with none takes nothing
  if (to && typeof to === 'object' && to.type === 'household') return `household ${to.id} has no head to take it`;
  return to;
}
// Who takes a gift into village store `to` ({village}): its alderman (VB-2146; Kim, 4 Dec 2026), or null with the office vacant; a
// household's gift (`to` a household id) is taken by its holder, who answers as the offer's `to`, and is no store's (undefined).
function storeTaker(st: State, to: ToOf | number | string) {
  if (!to || typeof to !== 'object' || to.type !== 'village') return undefined;
  return st.villages[to.id]?.alderman ?? null;
}
// gift: {gives: {good, n, carrier?}}: a household (its holder), or the village store, gives goods; the receiver's holder answers, and
// takes a gift (no rule refuses one yet). The giver weighs it before making it: its floor and its allowance (assessGift; the player's
// pawn passes both). A yes delivers it, carried by gives.carrier or settled where it lies; the worth is booked as goodwill (receive).
Offers.basis('gift', {
  books: 'goodwill',
  wait: () => HELP.answerDays,
  check: (st: State, o: Offer, c) => {
    if (o.wants) return 'a gift wants nothing';
    const t = receiverOf(st, o.to),
      g = typeof t === 'string' ? t : Offers.giftOf(st, o.from, t, o.gives, c.source);
    if (typeof g === 'string') return g;
    if (g.good !== 'grain') return 'only grain is given as a gift'; // a gift's floor and allowance are reckoned in grain
    if (storeTaker(st, t) === null) return 'the village has no alderman to take it'; // no store takes goods without one (VB-2146)
    const why = assessGift(st, g).why;
    if (why) return why;
    return { parties: { from: refOf(g.from), to: refOf(g.to) } };
  },
  // the receiver's holder answers, and for a village's store its alderman (VB-2146)
  answers: (st: State, o) => {
    const by = Number.isInteger(o.to) ? o.to : storeTaker(st, o.to);
    return (by ?? null) === null ? [] : [{ key: 'to', by, yes: null }];
  },
  weigh: () => true,
  settle: (st: State, o: Offer) => {
    const to = o.parties?.to;
    if (!to) throw new Error(`gift ${o.id} has no parties`);
    return issue(st, {
      actor: Offers.pawnSide(o.from, 'gift'), // a household gives through its head (VB-2130)
      verb: 'deliver',
      target: to.type === 'household' ? to.id : to,
      args: o.gives,
      source: 'offer',
    });
  },
});
// ask: {wants: {good, n, store?}}: a pawn asks a holder, or with wants.store a village's alderman for its store (VB-691), for grain for
// its own household. The one asked answers by its floor and allowance (assessGift's; a store by its rule: its grain above the seed of
// its common fields) and gives what they allow, up to n: at least HELP.askLeast, or it says no; a no is remembered only by one who had
// grain above its floor to give (as hands, VB-470: an honest cannot is not resented), and told only then.
// What is given is set aside where it lies and fetched by the asker's household (VB-461): with no one of the asker's free to fetch, the
// yes lapses (VB-861: the verb deliver refuses it); from kin beyond a day's walk by land it is carried by one of the giver's own, a
// back-load at most (VB-291), and with no one free to go the yes lapses. The worth is booked as goodwill, as a gift's.
// The youngest adult of 14 to 59 of household hh who is not on the road (VB-291), or -1: the one who carries a far gift; never the
// last keeper at home with a child under 7, whose carrying a gift away brings the child nothing (VB-1693: sim/records leaves)
// `not`: ids left out.
function carrierOf(st: State, hh: Household, not: number[] = []) {
  if (!setsOut(st.t)) return -1; // no trip sets out after 16:00 (Kim, 19 Dec 2026)
  let best = -1;
  for (const id of hh.members) {
    const p = st.pawns[id];
    if (!isHand(st, p) || not.includes(id) || st.agents[id].away !== undefined) continue;
    if (!leaves(st, id)) continue;
    if (best < 0 || p.age < st.pawns[best].age) best = id;
  }
  return best;
}
// Whether the asked party `from` lies beyond a day's walk of the asker's household `to` (its gift is carried); null when beyond reach by
// land and by boat. Over the sea the asker's household fetches it by its own boat, if one is free to go and none of it is out fetching
// already, else one of the giver's carries it by theirs (sim/boating passage).
function farOf(st: State, from: Party, to: Household) {
  if (!isHousehold(from)) return false;
  const a = st.farmsteads[from.farmstead].village,
    b = st.farmsteads[to.farmstead].village;
  if (withinDay(st, a, b)) return false;
  if (byLand(st, a, b)) return true;
  if (passage(st, to, from.farmstead) && !fetchJourney(st, to)) return false;
  return passage(st, from, to.farmstead) ? true : null;
}
// What `from` (a household or a village store) would give to an ask of n grain by household `to`: what its floor and allowance allow,
// up to n; under ASK.least, 0
function askGives(st: State, from: Party, to: Household, n: number, owed = false) {
  const most = isHousehold(from)
    ? owed
      ? Stores.grainOf(from) - floorOf(st, from) // a debt met (VB-707): the allowance does not hold it back
      : Math.min(assessGift(st, { from, to, n: 0, source: 'ask' }).allowance, Stores.grainOf(from) - floorOf(st, from))
    : Stores.grainOf(from) - Stores.reserved(st, from, 'grain');
  const k = Math.min(n, most);
  return k >= HELP.askLeast - TOLERANCE ? k : 0;
}
// The party asked by offer o (an ask; a loan, sim/loans): village `store`'s store, which answers through its alderman, at home (VB-673),
// or the household pawn o.to holds; else why there is none.
function askedOf(st: State, o: Offer, store: number | undefined) {
  if (store !== undefined) {
    if (!st.villages[store]) return `there is no village ${store}`;
    return agentWhy(st, store, o.to) || st.villages[store];
  }
  const to =
    typeof o.to === 'number' && Number.isInteger(o.to) && st.pawns[o.to] && st.pawns[o.to].died === null
      ? holdingOf(st, o.to)
      : null;
  return !to || to.dissolved ? `pawn ${o.to} holds no household` : to;
}
// Would pawn id's no to the ask o break faith (VB-707): it owes the asker the ask's worth and holds that much above its floor
function debt(st: State, o: Offer, id: number) {
  const from = Offers.sidesOf(st, o).asked;
  if (!isHousehold(from) || !st.pawns[id] || st.pawns[id].household !== from.id) return false;
  const n = o.wants.n;
  return Offers.breaks(st, o, id, n * WORTH.grain, Stores.grainOf(from) - floorOf(st, from) >= n - TOLERANCE);
}
Offers.basis('ask', {
  books: 'goodwill',
  wait: () => HELP.answerDays,
  check: (st: State, o: Offer) => {
    const p = typeof o.from === 'number' && Number.isInteger(o.from) && st.pawns[o.from],
      want = o.wants,
      vid = want && want.store;
    if (!p || p.died !== null) return 'the ask is made by a living pawn';
    if (p.household === null || st.households[p.household].dissolved) return `pawn ${o.from} lives in no household`;
    if (o.gives) return 'an ask gives nothing';
    if (!(want && want.good === 'grain')) return 'only grain is asked for';
    if (!(Number.isFinite(want.n) && want.n > 0)) return `cannot ask for ${want.n}`;
    const to = askedOf(st, o, vid);
    if (typeof to === 'string') return to;
    if (vid === undefined) {
      if (to.id === p.household) return "one cannot ask one's own household";
      if (farOf(st, to, st.households[p.household]) === null)
        return `${nameOf(st, to)} is beyond reach by land and by boat`;
    }
    return { parties: { from: toRef('household', p.household), to: refOf(to) } };
  },
  answers: (st: State, o) => [{ key: 'to', by: o.to, yes: null }],
  // a debtor who could meet the ask above its floor (VB-707) and whose honour weighs the breach meets it, the allowance aside
  weigh: (st: State, o: Offer) => {
    const { asked: from, asker: to } = Offers.sidesOf(st, o);
    if (from.dissolved || to.dissolved) return false;
    if (askGives(st, from, to, o.wants.n) > 0) return true;
    const head = Offers.pawnSide(o.to, 'ask');
    return debt(st, o, head) && Offers.keepsFaith(st, head);
  },
  breach: (st: State, o: Offer, id: number) => debt(st, o, id),
  refused: (st: State, o: Offer, no: { by: number }) => {
    const { asked: from, asker } = Offers.sidesOf(st, o);
    const above = isHousehold(from)
      ? Stores.grainOf(from) - floorOf(st, from)
      : Stores.grainOf(from) - Stores.reserved(st, from, 'grain');
    if (o.from === no.by || above < HELP.askLeast) return; // nothing to give: an honest cannot
    if (debt(st, o, no.by)) Offers.breakFaith(st, o, no.by, o.wants.n * WORTH.grain);
    const by = Offers.pawnSide(o.from, 'ask');
    remember(st, by, no.by, 'refusedUs');
    remember(st, no.by, by, 'refusedThem');
    // could give and would not: a lord who does fails his follower (sim/followers); not the village's store, which is not his to give
    if (isHousehold(from)) emit(st, 'askRefused', { asker: by, by: no.by });
    log(st, `${fullName(st.pawns[no.by])} refused ${Offers.what(st, o)}.`, {
      kind: 'offerRefused',
      pawn: no.by,
      other: by,
      ...atHousehold(st, asker),
    });
  },
  settle: (st: State, o: Offer) => {
    const { asked: from, asker: to } = Offers.sidesOf(st, o),
      far = farOf(st, from, to);
    const n =
      from.dissolved || to.dissolved ? 0 : askGives(st, from, to, o.wants.n, debt(st, o, Offers.pawnSide(o.to, 'ask')));
    if (!(n > 0)) return `${nameOf(st, from)} has nothing to spare now`;
    const args: { good: string; n: number; carrier?: number; store?: number } = { good: o.wants.good, n };
    if (far && isHousehold(from)) {
      const c = carrierOf(st, from);
      if (c < 0) return `no one of ${nameOf(st, from)} is free to carry it`;
      args.carrier = c;
      args.n = Math.min(n, TRAVEL.load);
    }
    if (!isHousehold(from)) args.store = from.id;
    // the grain is set aside where it lies and fetched by the asker's household (VB-461, VB-861), or carried by the giver's man from far
    return issue(st, {
      actor: Offers.pawnSide(o.to, 'ask'), // the one asked: a store's alderman, a household's head (VB-2130)
      verb: 'deliver',
      target: to.id,
      args,
      source: 'offer',
    });
  },
});
// For the panel (VB-218): what giver would give up to receiver (pawn ids) in one deal toward receiver's household, and its parts, as
// Rules.explain returns them; null unless giver holds a household and receiver lives in another. Reads only; its own context.
function explainAllowance(st: State, giver: number, receiver: number) {
  const from = holdingOf(st, giver),
    h = st.pawns[receiver].household,
    to = h !== null ? st.households[h] : null;
  if (!from || !to || to === from || to.dissolved) return null;
  const out = Rules.explain(st, 'allowance', { giver, receiver, from, to }),
    word = M_sim_traits.wordOf(st, giver, 'generosity'); // "own reserve: open-handed" (VB-520; design.md, The twelve traits)
  if (word) for (const q of out.parts) if (q.key === 'reserve') q.label += ': ' + word;
  for (const q of out.parts) if (q.key === 'mood') q.label += ': ' + moodWord(moodOf(st, giver)); // "Mood: low" (VB-875)
  return out;
}
// ---- goods at the fair (VB-299; design.md, The fair: Need and Keeping goods; target-v2 5.1). VB-302's deals read these. ----
// need's term for ale (sim/hunger declares the rule; tar's is sim/tar's, VB-301): ale its worth with an occasion ahead (a wedding, a
// funeral ale, hosting), half otherwise, and no household has an occasion ahead until occasions come (VB-126, VB-305).
const ALE = { noOccasion: 0.5 };
Rules.contribute({
  rule: 'need',
  source: 'sim/exchange',
  key: 'ale',
  label: 'Ale, for an occasion ahead (occasions from VB-126)',
  tunables: ['ALE.noOccasion'],
  value: (st: State, c: NeedCtx) => {
    if (!c.good) throw new Error('need of ale read without a good');
    return c.good.id === 'ale' ? ALE.noOccasion * c.n * Norms.norm('worth', 'ale') : 0;
  },
});
// What custom calls household hh giving a quantum of `give` for one of `take` (a word of Norms.PROPER): within a class ordinary, food
// for an animal admired, an animal (a ware) given for food while hh holds fewer than Norms.NORMS.hardBelowDays of its need a hard
// bargain, land in no deal. A deal is called by the worse of its two sides' words.
const propriety = (st: State, hh: Household, give: string, take: string) =>
  Norms.norm('proper', Goods.goodOf(give).class, Goods.goodOf(take).class, daysOfFood(st, hh));
// households holding a parent, child or sibling of a member, closest first (parents and children before siblings, then by id); food help
// asks them first (sim/help), and so does a household that wants a cow (VB-390)
function kinHouseholds(st: State, hh: Household) {
  const rank = new Map<number, number>();
  const note = (id: number, r: number) => {
    const q = st.pawns[id];
    if (!q.alive || q.household === null || q.household === hh.id || st.households[q.household].dissolved) return;
    rank.set(q.household, Math.min(rank.get(q.household) ?? 9, r));
  };
  for (const id of hh.members) {
    const p = st.pawns[id];
    for (const par of [p.father, p.mother]) if (par !== null) note(par, 1);
    for (const c of childrenOf(st, id)) note(c, 1);
    for (const s of siblingsOf(st, id)) note(s, 2);
  }
  return [...rank].sort((a, b) => a[1] - b[1] || a[0] - b[0]).map((x) => x[0]);
}
// ---- a cow for a household with a meadow and none (VB-390; QUESTION_ARCHIVE.md, VB-284, question 5) ----
// @state plan.want (a household's standing plan; VB-390): {what: 'cow', from (the household that gives it, or null while none is found),
//   kind ('heifer' | 'cow', or null), by ('kin': a start in life at a marriage, 'deal', or null)} while the household has HERD.want.hands
//   working hands or more, holds a meadow and has no cattle; null or absent otherwise. Written only here: at the plan's review (sim/plans
//   calls reviewWant), at a marriage (startInLife) and when the animal is led home (the kind `lead`).
const ASKED: ('heifer' | 'cow')[] = ['heifer', 'cow']; // what a household asks for, the cheaper first
const wantOf = (st: State, hh: Household): CowWant | null => {
  const plan = st.plans.households.get(hh.id);
  return plan && plan.want ? plan.want : null;
};
const hasCattle = (st: State, hh: Household) =>
  hh.herds.some((id) => st.herds[id].species === 'cattle' && st.herds[id].head.length > 0);
// The head's choice of a cow (sim/plans' plan.chosen.cow, its verb `target`; VB-253): 0 none, 1 wanted, null the rule's.
const chosenCow = (st: State, hh: Household) => {
  const plan = st.plans.households.get(hh.id);
  return plan && plan.chosen ? plan.chosen.cow : null;
};
// A household wants a cow while it has HERD.want.hands working hands (14 to 59, not retired, as sim/fields counts them), holds a hay
// meadow and has no cattle; its head's choice comes first (none, or wanted whatever its hands while it holds a meadow and has no cattle).
function cowWanted(st: State, hh: Household) {
  const f = hh.dissolved || hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
    choice = f ? chosenCow(st, hh) : 0;
  if (f === null || choice === 0 || !f.meadows.length || hasCattle(st, hh)) return false;
  if (choice === 1) return true;
  let hands = 0;
  for (const id of hh.members) {
    const p = st.pawns[id],
      a = age(st, p);
    if (p.died === null && a >= 14 && a < 60 && !p.retired && ++hands >= HERD.want.hands) return true;
  }
  return false;
}
// Whether hh can spare an animal of `kind` above its own plan: sim/herds' giveAnimal's rule read ahead (it keeps a cow, so its own want
// is met, and its winter's hay); giveAnimal checks it again when the animal is led away.
function spares(st: State, hh: Household, kind: string) {
  if (hh.dissolved) return false;
  let has = false;
  for (const hd of herdsOf(st, hh)) if (hd.species === 'cattle' && hd.head.some((h) => h.kind === kind)) has = true;
  return has && canSpare(st, hh, kind);
}
const worthOf = (kind: string) => Norms.norm('worth', 'cattle/' + kind); // the one table of customary worth (VB-299)
VB.counter(
  'cowSeek',
  "Households of its village weighed by a household's open want of a cow, on its planning day (sim/exchange; VB-390)",
);
// Whether household hh can pay `from` n rations for an animal: in its grain above its floor and the credit `from` gives it (sim/credit).
const canPay = (st: State, from: Household, hh: Household, n: number) =>
  Math.max(0, Stores.grainOf(hh) - floorOf(st, hh)) + Credit.trusts(st, from, hh) + TOLERANCE >= n;
// A deal for the want: among the households of its village, kin first (kinHouseholds), then the others in the order of its farms, the first
// that spares a heifer, or else a cow, and that the household can pay its customary worth (in spare grain and on credit, sim/credit; Kim,
// 13 Dec 2026) or whose allowance toward it covers that worth (a gift as before). Sets the want's giver, or leaves it open.
function seek(st: State, hh: Household, w: CowWant) {
  const v = st.villages[st.farmsteads[hh.farmstead].village],
    mine = new Set<number>();
  for (const fid of v.farmsteads) {
    const id = st.farmsteads[fid].household;
    if (id !== null && id !== hh.id) mine.add(id);
  }
  const order = kinHouseholds(st, hh).filter((id) => mine.has(id));
  for (const id of mine) if (!order.includes(id)) order.push(id);
  for (const id of order) {
    VB.count.cowSeek++;
    const from = st.households[id];
    for (const kind of ASKED) {
      if (!spares(st, from, kind)) continue;
      if (!(
        canPay(st, from, hh, worthOf(kind)) ||
        assessGift(st, { from, to: hh, n: worthOf(kind) }).allowance + TOLERANCE >= worthOf(kind)
      ))
        break;
      w.from = id;
      w.kind = kind;
      w.by = 'deal';
      return;
    }
  }
}
const open = (w: CowWant) => {
  w.from = null;
  w.kind = null;
  w.by = null;
};
// At each review of the household's standing plan (sim/plans): the want made or dropped by cowWanted; a giver that can no longer spare its
// animal let go; on its planning day (why 'day'), an open want looks for a deal.
function reviewWant(st: State, plan: HouseholdPlan, hh: Household, why: string) {
  if (!cowWanted(st, hh)) {
    if (plan.want) plan.want = null;
    return;
  }
  if (!plan.want) plan.want = { what: 'cow', from: null, kind: null, by: null };
  const w = plan.want;
  if (w.from !== null && (w.kind === null || !spares(st, st.households[w.from], w.kind))) open(w);
  if (w.from === null && why === 'day') seek(st, hh, w);
}
// A marriage (sim/lifecycle): the household `to` the couple lives in wants a cow, and `from`, the old household of the spouse who moved
// in, of the same village, spares a heifer: she is its start in life, given and not booked (as a new household's start, sim/cottage). True
// when promised; the household's own members lead her home.
function startInLife(st: State, to: Household, from: Household | null) {
  const plan = st.plans.households.get(to.id);
  if (!plan || !from || from === to || from.dissolved || !cowWanted(st, to)) return false;
  if (plan.want && plan.want.from !== null) return false;
  if (st.farmsteads[from.farmstead].village !== st.farmsteads[to.farmstead].village || !spares(st, from, 'heifer'))
    return false;
  plan.want = { what: 'cow', from: from.id, kind: 'heifer', by: 'kin' };
  return true;
}
// The animal is home: taken from the giver's herd into the household's (sim/herds; with hay above the giver's winter need), its worth
// paid in a deal (sim/credit settle: spare grain, a promise, goodwill), the want met. The giver that can no longer spare it leaves the want open.
function ledHome(st: State, j: Job, hh: Household) {
  const w = wantOf(st, hh);
  if (!w || w.from === null || w.kind === null || w.from !== j.from) return;
  const from = st.households[w.from],
    kind = w.kind,
    worth = worthOf(kind);
  // a deal is between two living holders: when one has died on the way, it lapses and the want is open again
  if (w.by === 'deal' && [from.holder, hh.holder].some((h) => h !== null && !st.pawns[h].alive)) {
    open(w);
    return;
  }
  if (!(payInAnimals(st, from, hh, worth, [kind], true) > 0)) {
    open(w);
    return;
  }
  const plan = householdPlan(st, hh.id);
  plan.want = null;
  const name = st.farmsteads[from.farmstead].name,
    home = st.farmsteads[hh.farmstead].name;
  if (w.by === 'deal') Credit.settle(st, from, hh, worth); // paid in spare grain, else on credit, else goodwill (sim/credit)
  const kin = w.by === 'kin',
    took = kin ? `Was given a ${kind} from ${name} as a start in life` : `Bought a ${kind} from ${name}`,
    gave = kin ? `Gave a ${kind} to ${home} as a start in life` : `Sold a ${kind} to ${home}`;
  if (hh.holder !== null)
    personEvent(st, hh.holder, kin ? 'share' : 'gift', took, { n: worth, other: from.holder, ...atHousehold(st, hh) });
  if (from.holder !== null)
    personEvent(st, from.holder, kin ? 'share' : 'gift', gave, {
      n: worth,
      other: hh.holder,
      ...atHousehold(st, from),
    });
}
// The kind `lead` (sim/kinds): a member walks to the giver's byre and leads the animal home (no animal appears where it has not walked).
// Posted at the household's farm while its want has a giver and the herds are out of the byre (an animal led home in winter would come to
// a barn without its hay), and, within HERD.want.leadAhead days of the stall, only to a barn that holds its winter's hay (VB-1674).
const KIND = {
  verb: 'Haltering the animal',
  go: 'Going to fetch a cow',
  name: 'Fetch a cow',
  at: ['farm'],
  needs: ['cattle'],
  gives: ['cattle'],
  label: 'Fetching a cow',
  anim: null,
  hours: 0.5,
  hands: 1,
  type: 'husbandry',
  spot: onTile('byreDoor'), // by the giver's byre door
  urgency: (st: State, j: Job, c: Cal, U: Record<string, number>) => U.other,
  available: (st: State, hh: Household, f: Farmstead, c: Cal, post: Post) => {
    const w = wantOf(st, hh);
    if (!w || w.from === null || stalled(c)) return;
    const soon = stalled({ doy: (c.doy + HERD.want.leadAhead) % YEAR_DAYS });
    if (soon && w.kind !== null && hayHeld(st, hh) < HERD.hay[w.kind] * HERD.stallDays) return;
    const from = st.households[w.from];
    if (from.dissolved || from.farmstead === null) return;
    post(`lead:h${hh.id}:${w.from}`, st.farmsteads[from.farmstead].house, { farm: f, from: w.from });
  },
}; // the animals haltered at the site and led home, as a load in hand: set down at the door by the kind's delivery (VB-1750)
M_sim_methods.carry(KIND, 'lead', {
  look: 'cow',
  words: 'Leading the cow home',
  deliver: (st: State, j: Job, hh: Household) => ledHome(st, j, hh), // left at the door (VB-1748): the animal led is paid at the door, not a load made
  name: 'led',
  op: 'halter',
  led: true,
  run: (st: State, j: Job, g, at: number, a: Agent) => {
    a.load = 1;
  },
  met: (st: State, g: Goal) => (g.job.made || 0) > 0,
});

const X_PAGE = ['explainAllowance', 'giftWarning'] as const;
jobs('sim/exchange', { lead: KIND }, { lead: [520, ['farmAfterPlans', 200]] });
export {
  goodsWorth,
  X_PAGE as PAGE,
  carrierOf,
  farOf,
  assessGift,
  settleGift,
  receive,
  booked,
  explainAllowance,
  giftWarning,
  propriety,
  spares,
  ALE,
  kinHouseholds,
  askedOf,
  cowWanted,
  reviewWant,
  startInLife,
};
