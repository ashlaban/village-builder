// @sys sim/loans [agency]: grain loans (VB-312; design.md, Loans, obligations and cases: Grain loans, Interest and due, Overdue and default): a
import type { Household, State, Offer, Obligation, Village, CommandOf } from '../types.ts';
import { fetched } from './pose.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { inForce } from './customs.ts';
import { HELP, DAY, YEAR, YEAR_DAYS, SEASON_DAYS, WORK, setsOut } from './rules.ts';
import { CROPS } from './crops.ts';
import { on } from './events.ts';
import { targetOf } from './steps.ts';
import { issue, register } from './commands.ts';
import { agentOf } from './questions.ts';
import { personEvent, log, fullName, atHousehold, holdingOf, unplanned, kinNear } from './records.ts';
import { withinDay, byLand } from './villagehours.ts';
import { opinionOf, remember, balancesOf } from './relations.ts';
import { CROP_LIST } from './goods.ts';
import * as Stores from './stores.ts';
import * as Yields from './yields.ts';
import * as Obligations from './obligations.ts';
import { LOAN } from './credit.ts'; // the terms of every loan, of grain or for goods
import { floorOf, dailyNeed, sownNext, seedPer } from './hunger.ts';
import * as Offers from './offers.ts';
import { askDaysAt, seasonOf } from './help.ts';
import { setAside } from './gifts.ts';
import { askedOf, kinHouseholds } from './exchange.ts';
import { isOpen } from './landyear.ts';
import { toRef, refOf } from './party.ts';
import * as Targets from './targets.ts';
import { spare as spareGood, fuelShort, timberShort, unitPrice } from './woodsale.ts';
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    seedAskedIn?: number;
    seedLent?: any;
    borrowedIn?: number;
    debtsPaidIn?: number;
  }
  interface ObligationBase {
    withheld?: boolean; // a loan its played debtor did not repay at its last harvest though it had grain to spare (Kim, 14 Dec 2026)
  }
}
// household still short of the next harvest after help has gone round borrows, once a season, an offer on the basis `loan` (Kim,
// 16 Nov: the borrower wants grain now and gives a promise) to a lender of its village, its store, then a trade partner; a yes sets the
// grain aside as the borrower's and has it fetched, and books an obligation of kind `loan`, repaid at the end of autumn (the verb
// `repay`), overdue at the first harvest unpaid, defaulted at the second

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/loans', {
  loan: { keep: 'generation' }, // a loan of grain made (VB-312)
  loanRepaid: { keep: 'generation' }, // a loan's repayment at the harvest, in whole or in part (VB-312)
  loanDefaulted: { keep: 'generation' }, // a loan unpaid after its second harvest (VB-312; VB-315 hears it)
});

const AUTUMN = 2;
type Party = Household | Village;
const isHousehold = (x: Party): x is Household => 'farmstead' in x;
const nameOf = (st: State, x: Party) => (isHousehold(x) ? st.farmsteads[x.farmstead].name : x.name + "'s store");
const villageOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead].village;
// The end of autumn after hour t, when the harvest is threshed: a loan's due, at the working day's start of winter day 1 (a repayment's
// fetch sets out only in a day's walking: sim/rules setsOut)
const harvestAfter = (t: number) => {
  const end = (Math.floor(t / YEAR) * YEAR_DAYS + (AUTUMN + 1) * SEASON_DAYS) * DAY + WORK[0];
  return end > t ? end : end + YEAR;
};
VB.counter(
  'loanComing',
  'Journeys looked over for the grain on its way to a household short of the harvest (sim/loans coming, VB-312)',
);
// Grain on its way to household hh: what its members fetch and have not yet brought in (a gift set aside, a loan), and a gift a giver's
// man carries to it from beyond a day (sim/gifts carryGift)
function coming(st: State, hh: Household) {
  let n = 0;
  for (const j of st.away) {
    VB.count.loanComing++;
    const g = j.gift;
    if (!g || g.to !== hh.id) continue;
    if (j.why === 'carry' && !fetched(g)) n += g.n || 0;
    if (j.why !== 'fetch' || !fetched(g)) continue;
    n += g.held || 0;
    for (const s of g.stops) n += s.left;
  }
  return n;
}
// What household hh lacks to reach the next harvest with its floor (help's days to the harvest, sim/help askDaysAt), counting what is
// on its way to it
const lack = (st: State, hh: Household) =>
  floorOf(st, hh) + askDaysAt(st) * dailyNeed(st, hh) - Stores.grainOf(hh) - coming(st, hh);
// What a lender spares: a household its grain above its floor and its own need to the next harvest; a village's store its grain above
// the seed of its common fields
const spareOf = (st: State, x: Party) =>
  Math.max(
    0,
    isHousehold(x)
      ? Stores.grainOf(x) - floorOf(st, x) - askDaysAt(st) * dailyNeed(st, x)
      : Stores.grainOf(x) - Stores.reserved(st, x, 'grain'),
  );
// ---- loans of goods (Kim, 14 Dec 2026: all kinds of goods can be borrowed or lent; a loan of a good is repaid in the same good and
// custom's extra, or, lacking it, in grain at a premium: a value split that gives a reason to trade) ----
// @tunable LEND (Proposed, 14 Dec 2026): goods, the goods lent beside grain (those a household reckons a need of and keeps in its own
// stores, so that what it spares and lacks is known and it can be handed over: firewood, timber, tar, iron and salt; the larder's counted
// foods and ale (Kim, 14 Dec 2026: larder loans, salted butter first; dried fish and salt herring are one store of fish, FISH_STORE);
// animals, tools and cloth not yet); premium, the share above customary worth
// a debtor pays in grain for each unit of a good it owes and does not hold (at the harvest, or as a debt of goods defaulted becomes one
// of grain).
const LEND = Object.freeze({
  goods: Object.freeze([
    'wood',
    'timber',
    'tar',
    'metal/iron',
    'salt',
    'butter',
    'salt meat',
    'dried fish',
    'salt herring',
    'ale',
  ]),
  premium: 0.5,
});
const lendable = (good: unknown): good is string =>
  good === 'grain' || (typeof good === 'string' && LEND.goods.includes(good));
const goodOfLoan = (o: Obligation) => o.good ?? 'grain';
// What household hh holds of `good` (grain: all its grain)
const heldOfGood = (hh: Household, good: string) => (good === 'grain' ? Stores.grainOf(hh) : Stores.heldOf(hh, good));
const FISH_STORE: readonly string[] = ['dried fish', 'salt herring'];
// What party x spares of `good`: grain above its floor and need to the harvest (spareOf); a household's goods above its own need (sim/
// woodsale spare); a village's store lends only grain
function spareIn(st: State, x: Party, good: string) {
  if (good === 'grain') return spareOf(st, x);
  if (!isHousehold(x)) return 0;
  // the fish kept for the winter is one store, its need dried fish's (sim/drying): either kind spared from what is above it, as held
  if (FISH_STORE.includes(good)) return Math.max(0, Math.min(Stores.heldOf(x, good), spareGood(st, x, 'dried fish')));
  return Math.max(0, spareGood(st, x, good));
}
// What household hh lacks of `good`: grain to the harvest (lack); firewood for its season, timber for its buildings; a made good, its
// need beyond what it holds
function shortIn(st: State, hh: Household, good: string) {
  if (good === 'grain') return Math.max(0, lack(st, hh));
  if (good === 'wood') return fuelShort(st, hh);
  if (good === 'timber') return timberShort(st, hh);
  if (FISH_STORE.includes(good)) good = 'dried fish'; // short of the fish store, either kind fills it
  const need = Targets.need(st, hh, good);
  if (good === 'dried fish') return Number.isFinite(need) ? Math.max(0, need - Targets.MADE.get(good).held(st, hh)) : 0;
  return Number.isFinite(need) ? Math.max(0, need - heldOfGood(hh, good)) : 0;
}
// The grain a unit of loan o's good costs a debtor without it: its customary worth and the premium (a grain loan's unit is a ration)
const grainEach = (o: Obligation) => (o.good ? (o.each ?? 1) * (1 + LEND.premium) : 1);
const unpaid = (st: State, hh: Household) =>
  Obligations.due(st, { type: 'household', id: hh.id }, 'debtor', 'loan').length > 0;
// Why lender `from` (answered for by pawn `by`) lends nothing to household `to`, or null
function refuses(st: State, from: Party, by: number, to: Household) {
  if (from.dissolved || to.dissolved) return 'the household is gone';
  if (to.holder !== null && opinionOf(st, by, to.holder) < LOAN.enmity) return 'enmity';
  if (st.farmsteads[to.farmstead].fields.length === 0 && unpaid(st, to)) return 'no field, and a loan unpaid';
  return null;
}
// What lender `from` lends household `to` of the n it lacks: in whole sacks, at most what it spares; 0 when it refuses. Seed
// (VB-1973) is lent in the sacks that cover what is short, a field's seed being of no use in part.
function lends(st: State, from: Party, by: number, to: Household, n: number, seed = false) {
  if (refuses(st, from, by, to)) return 0;
  const most = Math.floor(spareOf(st, from) / LOAN.sack + 1e-9);
  return Math.min(most, seed ? Math.ceil(n / LOAN.sack - 1e-9) : Math.floor(n / LOAN.sack + 1e-9)) * LOAN.sack;
}
// ---- a seed loan (VB-1973; design.md, Loans of seed; Kim, 28 Nov: borrowed as a grain loan, kept for the sowing, repaid in grain at
// the end of autumn) ----
// The hour a crop's sowing window [season, first, last] next closes after hour t, and its asking from the start of the season before
function windowOf(t: number, sow: readonly number[]) {
  const [s, , last] = sow,
    close = (Math.floor(t / YEAR) * YEAR_DAYS + s * SEASON_DAYS + last + 1) * DAY,
    end = close > t ? close : close + YEAR;
  return { end, from: end - (SEASON_DAYS + last + 1) * DAY };
}
// The seed household hh lacks for its sowings to come, those whose asking is open (from the season before the window to its close):
// each crop's seed its fields to be sown want (in stubble or hoed, sown with it next: sim/hunger sownNext; barley's a field the plan's,
// seedPer, as the reserve's) above what it holds of it, less the grain on its way to it; and the hour the last of those windows
// closes. The seed a rotation keeps of a crop no field sows next is not asked for, nor that of more fields of a crop than its hands
// till (the plan's fields.workable, as sim/fieldwork's handsCap). {n, until}
function seedShort(st: State, hh: Household) {
  const fields = st.farmsteads[hh.farmstead].fields,
    F = targetOf(st.plans && st.plans.households.get(hh.id), 'fields'),
    cap = F ? Math.max(1, F.workable) : Infinity;
  let n = 0,
    until = 0;
  const by: Record<string, number> = {}; // the short of each crop (VB-2045): a seed loan names them
  for (const k of CROP_LIST) {
    const C = CROPS[k],
      seed = C.seed ?? 0;
    if (!(seed > 0) || !C.sow) continue;
    const w = windowOf(st.t, C.sow);
    if (st.t < w.from) continue;
    let want = 0,
      m = 0;
    for (const fd of fields)
      if (isOpen(fd) && sownNext(fd) === k && m++ < cap) want += k === 'barley' ? seedPer(st, hh) : seed;
    const short = want - Stores.grainOf(hh, k);
    if (short <= 1e-9) continue;
    n += short;
    by[k] = short;
    until = Math.max(until, w.end);
  }
  return { n: n > 0 ? Math.max(0, n - coming(st, hh)) : 0, until, by };
}
// Of n lent as seed, what each crop short is asked for, in whole rations, at most its short: {crop: rations}; the rest of n is the
// lender's proportion (sim/gifts fetchGift). VB-2045
function cropsFor(by: Record<string, number>, n: number) {
  const out: Record<string, number> = {};
  let left = n;
  for (const k of CROP_LIST) {
    const x = Math.min(left, Math.ceil(by[k] || 0));
    if (x > 0) {
      out[k] = x;
      left -= x;
    }
  }
  return out;
}
// @state household.seedLent: absent, or the seed loan held for the coming sowing: {lent, sown, until}: the rations lent as seed, of
//   them those sown since (the event seedSown, sim/fieldwork), and the hour the last sowing window it was lent for closes. What is
//   lent and not sown is held as seed: the meal and the cook do not eat it (sim/hunger seedKept, sim/pot); from `until` it is the
//   household's grain again (freed at its next review); the loan is repaid in grain at the end of autumn, as a grain loan is. Written
//   only here.
// @notstock household.seedLent: ledgers and statistics of what moved (sim/stores, sim/hunger)
function lendSeed(st: State, hh: Household, n: number, until: number) {
  const r = hh.seedLent;
  if (r) {
    r.lent += n;
    r.until = Math.max(r.until, until);
  } else hh.seedLent = { lent: n, sown: 0, until };
  VB.count.seedLent += n;
}
// A field of household hh sown with n of seed: the loan's seed is sown first
on('seedSown', 'sim/loans', (st: State, { hh, n }) => {
  const r = hh.seedLent;
  if (!r || st.t >= r.until) return;
  const k = Math.min(n, r.lent - r.sown);
  r.sown += k;
  VB.count.seedLentSown += k;
});
// The sowing over (its window closed): what was lent and not sown is the seed of no field
function seedFreed(st: State, hh: Household) {
  const r = hh.seedLent;
  if (!r || st.t < r.until) return;
  VB.count.seedLentFreed += r.lent - r.sown;
  hh.seedLent = undefined;
}
// What household `to` asks of an offer o: the seed it lacks for its sowing (wants.seed), or what it lacks of the next harvest
// what household `to` asks of an offer o: the seed it lacks for its sowing (wants.seed), or what it lacks of the next harvest; of a good
// other than grain, what it asked
const wantOf = (st: State, o: Offer, to: Household) =>
  o.wants.good !== 'grain' ? o.wants.n : Math.min(o.wants.n, o.wants.seed ? seedShort(st, to).n : lack(st, to));
// What lender `from` lends household `to` of good of the n it asks: grain by lends; another good in whole units, at most what it spares
const lendsOf = (st: State, from: Party, by: number, to: Household, good: string, n: number, seed = false) =>
  good === 'grain'
    ? lends(st, from, by, to, n, seed)
    : refuses(st, from, by, to)
      ? 0
      : Math.max(0, Math.min(Math.floor(spareIn(st, from, good) + 1e-9), Math.floor(n + 1e-9)));
VB.counter('loansMade', 'Loans of grain made (sim/loans, VB-312)');
VB.counter('goodsLent', 'Loans of a good other than grain made (sim/loans; Kim, 14 Dec 2026)');
VB.counter('loanLent', 'Grain lent, in rations (sim/loans, VB-312)');
VB.counter(
  'seedAsks',
  'Seed loans asked before a sowing by a household short of seed, once a season (sim/loans, VB-1973)',
);
VB.counter('seedLent', 'Grain lent as seed for a sowing, in rations (sim/loans lendSeed, VB-1973)');
VB.counter('seedLentSown', 'Grain lent as seed and sown, in rations (sim/loans, VB-1973)');
VB.counter(
  'seedLentFreed',
  'Grain lent as seed and not sown by the close of its sowing window, in rations (sim/loans seedFreed, VB-1973)',
);
// ---- the basis `loan` (sim/offers): the borrower's holder wants {good: 'grain', n, store?} and gives its promise ----
Offers.basis('loan', {
  books: 'an obligation',
  wait: () => HELP.answerDays,
  check: (st: State, o: Offer) => {
    const p = typeof o.from === 'number' && Number.isInteger(o.from) && st.pawns[o.from],
      want = o.wants,
      hh = p && p.died === null ? holdingOf(st, Offers.pawnSide(o.from, 'loan')) : null;
    if (!hh || hh.dissolved) return `pawn ${o.from} holds no household`;
    if (o.gives) return 'a loan is asked for with a promise only';
    if (!(want && lendable(want.good))) return `${want && want.good} is not lent`;
    const grain = want.good === 'grain';
    if (!(Number.isFinite(want.n) && want.n >= (grain ? LOAN.sack : 1)))
      return `cannot borrow ${want.n}: ${grain ? 'a sack' : 'one'} at least`;
    if (!grain && (want.store !== undefined || want.seed)) return "a village's store lends only grain";
    const from = askedOf(st, o, want.store);
    if (typeof from === 'string') return from;
    if (want.store === undefined && isHousehold(from)) {
      if (from.id === hh.id) return "one cannot borrow from one's own household";
      const a = villageOf(st, from),
        b = villageOf(st, hh);
      if (a !== b && !(withinDay(st, a, b) && byLand(st, a, b))) return `${nameOf(st, from)} is beyond a day's walk`;
    }
    return { parties: { from: toRef('household', hh.id), to: refOf(from) } };
  },
  answers: (st: State, o) => [{ key: 'to', by: Offers.pawnSide(o.to, 'loan'), yes: null }],
  weigh: (st: State, o: Offer) => {
    const { asked: from, asker: to } = Offers.sidesOf(st, o);
    return lendsOf(st, from, Offers.pawnSide(o.to, 'loan'), to, o.wants.good, wantOf(st, o, to), o.wants.seed) > 0;
  },
  // a no is remembered only where the lender had a sack to spare (an honest cannot is not resented, as an ask's)
  refused: (st: State, o: Offer, no: { by: number }) => {
    const { asked: from, asker } = Offers.sidesOf(st, o);
    if (o.from === no.by || spareIn(st, from, o.wants.good) < (o.wants.good === 'grain' ? LOAN.sack : 1)) return;
    const by = Offers.pawnSide(o.from, 'loan');
    remember(st, by, no.by, 'refusedUs');
    remember(st, no.by, by, 'refusedThem');
    log(st, `${fullName(st.pawns[no.by])} refused ${fullName(st.pawns[by])} a loan of ${o.wants.good}.`, {
      kind: 'offerRefused',
      pawn: no.by,
      other: by,
      ...atHousehold(st, asker),
    });
  },
  what: (st: State, o: Offer) =>
    `a loan of ${Math.round(o.wants.n)} ${o.wants.seed ? 'seed corn' : o.wants.good} to ${fullName(st.pawns[Offers.pawnSide(o.from, 'loan')])}`,
  // a yes: the grain set aside as the borrower's and fetched (the verb deliver, args.loan), and the obligation booked: one or nothing
  settle: (st: State, o: Offer) => {
    const { asked: from, asker: to } = Offers.sidesOf(st, o);
    const borrower = Offers.pawnSide(o.from, 'loan'),
      lender = Offers.pawnSide(o.to, 'loan'),
      seed = o.wants.seed === true,
      good: string = o.wants.good,
      short = seed ? seedShort(st, to) : null,
      n = lendsOf(st, from, lender, to, good, wantOf(st, o, to), seed); // at most what it lacks now (a later yes: others lent meanwhile)
    if (!(n > 0)) return `${nameOf(st, from)} has nothing to lend now`;
    return makeLoan(st, from, to, lender, borrower, good, n, short);
  },
});
// A loan made (a yes to a loan asked, or to one offered: sim/loans lend): n of good lent by `from` (a household, or a village's store:
// grain) to household `to`, its pawns `lender` and `borrower` acting; delivered (the verb deliver, args.loan: set aside and fetched), and
// the obligation booked, custom's extra on it, in its good. A seed loan's short (seedShort) is kept for the sowing. True, or why not.
function makeLoan(
  st: State,
  from: Party,
  to: Household,
  lender: number,
  borrower: number,
  good: string,
  n: number,
  short: ReturnType<typeof seedShort> | null = null,
) {
  const args: { good: string; n: number; loan: boolean; crops?: Record<string, number>; store?: number } = {
    good,
    n,
    loan: true,
  };
  if (short) args.crops = cropsFor(short.by, n); // the crop short, where the lender holds it (VB-2045)
  if (!isHousehold(from)) args.store = from.id;
  const r = issue(st, {
    actor: !isHousehold(from) ? lender : Offers.pawnSide(from.holder ?? lender, 'loan'),
    verb: 'deliver',
    target: to.id,
    args,
    source: 'offer',
  });
  if (r !== true) return r;
  const back = n * (1 + LOAN.adds[inForce(st, 'loans', villageOf(st, to))]);
  Obligations.create(st, {
    kind: 'loan',
    debtor: { type: 'household', id: to.id },
    creditor: isHousehold(from) ? { type: 'household', id: from.id } : { type: 'village', id: from.id },
    owes: good === 'grain' ? { rations: back } : { goods: back },
    enforcer: { type: 'village', id: villageOf(st, to) },
    lent: n,
    ...(good === 'grain' ? {} : { good, each: unitPrice(st, good) }),
  });
  if (good !== 'grain') {
    VB.count.goodsLent++;
  } else {
    VB.count.loansMade++;
    VB.count.loanLent += n;
  }
  if (short) lendSeed(st, to, n, short.until); // kept as seed for the sowing (sim/hunger)
  personEvent(
    st,
    borrower,
    'loan',
    `Borrowed ${n} ${short ? 'seed corn' : good} from ${nameOf(st, from)}, to repay ${Math.round(back)} at the harvest`,
    { n, other: lender, ...atHousehold(st, to) },
  );
  personEvent(st, lender, 'loan', `Lent ${n} ${good} to ${nameOf(st, to)}`, false);
  return true;
}
// ---- the basis `lend` (Kim, 14 Dec 2026: a loan offered; the other head says yes only when short of the good): the lender's holder
// gives {good, n} and wants the borrower's promise; the borrower's holder answers, yes when its household lacks the good. A yes lends
// what it lacks of it, at most what was offered and what the lender spares now: grain in whole sacks, another good in whole units. ----
// What household `to` takes of n of good offered by household `from` (its holder `by` answering): what it lacks, in whole sacks of grain
// or units of a good, at most n; 0 in enmity with the lender's holder
function takesLoan(st: State, from: Household, to: Household, by: number, good: string, n: number) {
  if (from.dissolved || to.dissolved) return 0;
  if (from.holder !== null && opinionOf(st, by, from.holder) < LOAN.enmity) return 0;
  const short = shortIn(st, to, good),
    unit = good === 'grain' ? LOAN.sack : 1;
  return Math.min(Math.floor(n / unit + 1e-9), Math.ceil(short / unit - 1e-9)) * unit;
}
VB.counter('lendsOffered', 'Loans offered by a lender (the basis lend; Kim, 14 Dec 2026)');
Offers.basis('lend', {
  books: 'an obligation',
  wait: () => HELP.answerDays,
  check: (st: State, o: Offer) => {
    const p = typeof o.from === 'number' && Number.isInteger(o.from) && st.pawns[o.from],
      give = o.gives,
      hh = p && p.died === null ? holdingOf(st, Offers.pawnSide(o.from, 'lend')) : null;
    if (!hh || hh.dissolved) return `pawn ${o.from} holds no household`;
    if (o.wants) return 'a loan is offered for a promise only';
    if (!(give && lendable(give.good))) return `${give && give.good} is not lent`;
    const unit = give.good === 'grain' ? LOAN.sack : 1;
    if (!(Number.isFinite(give.n) && give.n >= unit))
      return `cannot lend ${give.n}: ${unit === 1 ? 'one' : 'a sack'} at least`;
    if (spareIn(st, hh, give.good) < unit - 1e-9) return `${nameOf(st, hh)} has no ${give.good} to spare`;
    const q = typeof o.to === 'number' && st.pawns[o.to],
      to = q && q.died === null ? holdingOf(st, o.to as number) : null;
    if (!to || to.dissolved || to.farmstead === null) return 'a loan is offered to the holder of a household';
    if (to.id === hh.id) return "one cannot lend to one's own household";
    const a = villageOf(st, hh),
      b = villageOf(st, to);
    if (a !== b && !(withinDay(st, a, b) && byLand(st, a, b))) return `${nameOf(st, to)} is beyond a day's walk`;
    return { parties: { from: toRef('household', hh.id), to: toRef('household', to.id) } };
  },
  answers: (st: State, o) => [{ key: 'to', by: Offers.pawnSide(o.to, 'lend'), yes: null }],
  memory: false, // a no to a loan not needed is told, and nobody remembers it
  weigh: (st: State, o: Offer) => {
    const { asked: to, asker: from } = Offers.sidesOf(st, o);
    if (!isHousehold(to)) return false;
    return takesLoan(st, from, to, Offers.pawnSide(o.to, 'lend'), o.gives.good, o.gives.n) > 0;
  },
  what: (st: State, o: Offer) =>
    `a loan of ${Math.round(o.gives.n)} ${o.gives.good} from ${fullName(st.pawns[Offers.pawnSide(o.from, 'lend')])}`,
  settle: (st: State, o: Offer) => {
    const { asked: to, asker: from } = Offers.sidesOf(st, o);
    if (!isHousehold(to)) return 'a loan is offered to a household';
    const lender = Offers.pawnSide(o.from, 'lend'),
      borrower = Offers.pawnSide(o.to, 'lend'),
      good: string = o.gives.good,
      unit = good === 'grain' ? LOAN.sack : 1,
      most = Math.floor(spareIn(st, from, good) / unit + 1e-9) * unit,
      n = Math.min(most, takesLoan(st, from, to, borrower, good, o.gives.n));
    if (!(n > 0)) return `${nameOf(st, to)} lacks no ${good} now, or ${nameOf(st, from)} spares none`;
    VB.count.lendsOffered++;
    return makeLoan(st, from, to, lender, borrower, good, n);
  },
});
VB.counter(
  'loanLenders',
  'Households and stores weighed as lenders by a household short after help, once a season, over its village (sim/loans, VB-312)',
);
// ---- borrowing (design.md, Grain loans) ----
// @state household.borrowedIn: the season (game seasons since the start) in which the household's holder last asked to borrow, or
//   absent; written only here. It asks at most once a season.
// @notstock household.borrowedIn: ledgers and statistics of what moved (sim/stores, sim/hunger)
// The households of village v with a farm, in order of what they spare (most first, then by id), each with it
function lenders(st: State, v: number, hh: Household) {
  const out: [number, Household][] = [];
  for (const fid of st.villages[v].farmsteads) {
    const f = st.farmsteads[fid];
    if (f.household === null || f.household === hh.id) continue;
    const k = st.households[f.household];
    VB.count.loanLenders++;
    if (k.dissolved || k.holder === null || !st.pawns[k.holder].alive) continue;
    const n = spareOf(st, k);
    if (n >= LOAN.sack) out.push([n, k]);
  }
  return out.sort((a, b) => b[0] - a[0] || a[1].id - b[1].id).map((x) => x[1]);
}
// The households of the holder's trade partners (those it has a balance of goodwill with, met at a gathering or its fair: sim/relations;
// at most GOODWILL.cap) of another village within a day's walk by land, in order of what they spare
function partners(st: State, by: number, hh: Household) {
  const g = balancesOf(st, by),
    v = villageOf(st, hh),
    out: [number, Household][] = [];
  if (!g) return [];
  for (const [id] of g) {
    const q = st.pawns[id];
    VB.count.loanLenders++;
    if (!q.alive || q.household === null) continue;
    const k = st.households[q.household];
    if (k.dissolved || k.holder !== id) continue;
    const a = villageOf(st, k);
    if (a === v || !withinDay(st, a, v) || !byLand(st, a, v)) continue;
    const n = spareOf(st, k);
    if (n >= LOAN.sack && !out.some((x) => x[1] === k)) out.push([n, k]);
  }
  return out.sort((a, b) => b[0] - a[0] || a[1].id - b[1].id).map((x) => x[1]);
}
// The round of a loan asked by household hh's holder `by` (a grain loan, a seed loan; Kim, 7 Dec: kin, then the village store, then the
// richest): the households of its kin within a day's walk by land, nearest kin first, then its village's store through the alderman,
// then the other households of its village by what they spare, then its trade partners', each while `more()` holds and each lending
// what it spares; ask(party, target, store) asks one (store: the village's id when asked of its store) and counts what it gave.
function kinLenders(st: State, hh: Household) {
  const v = villageOf(st, hh),
    out: Household[] = [];
  for (const id of kinHouseholds(st, hh)) {
    const k = st.households[id];
    VB.count.loanLenders++;
    if (k.dissolved || k.holder === null || !st.pawns[k.holder].alive || k.farmstead === null) continue;
    const a = villageOf(st, k);
    if (a !== v && !(withinDay(st, a, v) && byLand(st, a, v))) continue;
    if (spareOf(st, k) >= LOAN.sack) out.push(k);
  }
  return out;
}
function askRound(
  st: State,
  hh: Household,
  by: number,
  more: () => boolean,
  ask: (party: Party, target: number, store?: number) => void,
) {
  const v = villageOf(st, hh),
    asked = new Set<number>();
  for (const k of kinLenders(st, hh)) {
    if (!more()) return;
    asked.add(k.id);
    ask(k, k.holder as number);
  }
  const alderman = agentOf(st, v);
  if (more() && alderman !== null && spareOf(st, st.villages[v]) >= LOAN.sack) ask(st.villages[v], alderman, v);
  for (const k of lenders(st, v, hh)) {
    if (!more()) return;
    if (asked.has(k.id)) continue;
    asked.add(k.id);
    ask(k, k.holder);
  }
  for (const k of partners(st, by, hh)) {
    if (!more()) return;
    if (asked.has(k.id)) continue;
    ask(k, k.holder);
  }
}
// Household hh's holder asks to borrow, after help has gone round at its plan's review (help's subscriber runs first): while it lacks
// a sack or more of reaching the next harvest with its floor, and has not asked this season, it asks the households of its village by
// what they spare, then its village's store through the alderman, then its trade partners', each for what it still lacks. True when
// it asked.
function borrow(st: State, hh: Household) {
  const season = seasonOf(st.t),
    by = hh.holder;
  if (hh.dissolved || hh.borrowedIn === season || by === null || by === undefined || !st.pawns[by].alive) return false;
  if (unplanned(st, by) || !setsOut(st.t)) return false; // asked in a day's walking: the loan is fetched (no trip after 16:00)
  // help has gone round: it asked this season, or it is below what makes it ask (sim/help askFood); and no ask waits for an answer
  const need = dailyNeed(st, hh);
  if (hh.askedIn !== season && Stores.grainOf(hh) - Stores.reserved(st, hh, 'grain') >= HELP.askBelow * need)
    return false;
  if (st.offers.some((o) => o.basis === 'ask' && o.from === by)) return false;
  let want = lack(st, hh);
  if (want < LOAN.sack) return false;
  if (st.offers.some((o) => o.basis === 'loan' && o.from === by)) return false; // asked already, not yet answered
  hh.borrowedIn = season;
  askRound(
    st,
    hh,
    by,
    () => want >= LOAN.sack,
    (party, target, store) => {
      const before = Stores.grainOf(party),
        wants: { good: string; n: number; store?: number } = { good: 'grain', n: want };
      if (store !== undefined) wants.store = store;
      issue(st, { actor: by, verb: 'offer', target, args: { basis: 'loan', wants }, source: 'planner' });
      want -= Math.max(0, before - Stores.grainOf(party));
    },
  );
  return true;
}
// @state household.seedAskedIn: the season in which the household's holder last asked a seed loan (VB-1973), or absent; written only
//   here. It asks at most once a season.
// @notstock household.seedAskedIn: ledgers and statistics of what moved (sim/stores, sim/hunger)
// Household hh's holder asks a seed loan before its sowing (VB-1973): while the seed it holds is short of its fields to be sown
// (seedShort) by any of it, once a season, of the same lenders as a grain loan, in the same order, each for what is still short. True
// when it asked.
function borrowSeed(st: State, hh: Household) {
  const season = seasonOf(st.t),
    by = hh.holder;
  if (hh.dissolved || hh.seedAskedIn === season || by === null || by === undefined || !st.pawns[by].alive) return false;
  if (hh.farmstead === null || unplanned(st, by) || !setsOut(st.t)) return false; // asked in a day's walking, as borrow
  if (st.offers.some((o) => o.basis === 'loan' && o.from === by)) return false; // a loan asked, not yet answered
  let want = seedShort(st, hh).n;
  if (want <= 1e-9) return false;
  hh.seedAskedIn = season;
  VB.count.seedAsks++;
  askRound(
    st,
    hh,
    by,
    () => want > 1e-9,
    (party, target, store) => {
      const before = Stores.grainOf(party),
        wants: { good: string; n: number; seed: boolean; store?: number } = {
          good: 'grain',
          n: Math.max(LOAN.sack, want),
          seed: true,
        };
      if (store !== undefined) wants.store = store;
      issue(st, { actor: by, verb: 'offer', target, args: { basis: 'loan', wants }, source: 'planner' });
      want -= Math.max(0, before - Stores.grainOf(party));
    },
  );
  return true;
}
VB.reviewStage({
  at: 140,
  owner: 'sim/loans',
  on: ['day', 'store'],
  note: 'seed and grain borrowed, seed lent freed',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id];
    if (hh.seedLent) seedFreed(st, hh);
    borrowSeed(st, hh); // the seed first: what is lent for the sowing is kept for it, and counts in what it lacks
    borrow(st, hh);
    payDefaulted(st, hh);
  },
});
// ---- a debt defaulted, paid down from spare grain (Kim, 14 Dec 2026: a debt left unpaid after two harvests is still paid from grain
// when there is grain to spare; repayments may be partial) ----
// @state household.debtsPaidIn: the year (whole years since the start) in which its holder last paid down its loans defaulted, or
//   absent; written only here. It pays them down once a year, at its first plan review after the harvest (the end of autumn).
// @notstock household.debtsPaidIn: ledgers and statistics of what moved (sim/stores, sim/hunger)
VB.counter(
  'defaultedRepaid',
  'Loans defaulted paid down after a harvest, from spare goods or grain, in rations of worth (sim/loans)',
);
// Refusing to pay is not being unable to pay (Kim, 14 Dec 2026): a loan the played debtor leaves unpaid at a harvest with n it could
// pay is withheld, and a debt withheld is never written off at a hearing (sim/enforcement extendLoan); unable, it is not.
function withhold(o: Obligation, n: number) {
  if (n > 0) o.withheld = true;
  else delete o.withheld;
}
// Household hh's holder pays down its loans defaulted, oldest first, each with what it can of its grain above its floor (canPay), once a
// year after the harvest; a debt so met ends its case and its days owed (sim/enforcement paidDown). The played holder repays by the verb
// as it chooses: what it could pay and did not is withheld. True when it paid any.
function payDefaulted(st: State, hh: Household) {
  const year = Math.floor(st.t / YEAR),
    by = hh.holder;
  if (hh.dissolved || hh.debtsPaidIn === year || by === null || !st.pawns[by].alive) return false;
  if (st.t < harvestAfter(year * YEAR)) return false; // before this year's harvest is in (the end of autumn)
  hh.debtsPaidIn = year;
  const played = unplanned(st, by);
  let paid = false;
  for (const o of Obligations.due(st, toRef('household', hh.id), 'debtor', 'loan')) {
    if (o.status !== 'defaulted') continue;
    const n = canPay(st, hh, o);
    if (played) {
      withhold(o, n + canPayGrain(st, hh, o));
      continue;
    }
    delete o.withheld;
    // a loan of goods: what it spares of the good, then what it can of the rest in grain at the premium (as at the harvest)
    const m =
        n > 0 && issue(st, { actor: by, verb: 'repay', target: o.id, args: { n }, source: 'pawn' }) === true ? n : 0,
      g = canPayGrain(st, hh, o),
      k =
        g > 0 &&
        issue(st, { actor: by, verb: 'repay', target: o.id, args: { n: g, grain: true }, source: 'pawn' }) === true
          ? g
          : 0;
    if (!(m + k > 0)) break;
    VB.count.defaultedRepaid += (m + k) * (o.each ?? 1);
    paid = true;
  }
  return paid;
}
// ---- repayment, overdue and default (design.md, Interest and due; Overdue and default) ----
// The debtor's actor: its holder (a household acts through its head, VB-2130)
const actorOf = (hh: Household) => hh.holder;
const creditorOf = (st: State, o: Obligation) =>
  o.creditor.type === 'village' ? st.villages[o.creditor.id] : st.households[o.creditor.id];
// What household hh can repay now of loan o in its good: its grain above its floor, in whole rations; of a good other than grain, what
// it spares of it, in whole units; at most what is left
const canPay = (st: State, hh: Household, o: Obligation) =>
  Math.min(
    Obligations.left(o),
    Math.max(0, Math.floor((o.good ? spareIn(st, hh, o.good) : Stores.grainOf(hh) - floorOf(st, hh)) + 1e-9)),
  );
// What household hh can repay now of a loan of goods o in grain, in units of its good (a part of one too: what custom adds to a few
// units lent), each at its worth and the premium (grainEach), from its whole rations above its floor; 0 on a loan of grain
const canPayGrain = (st: State, hh: Household, o: Obligation) =>
  !o.good
    ? 0
    : Math.min(
        Obligations.left(o),
        Math.max(0, Math.floor(Stores.grainOf(hh) - floorOf(st, hh) + 1e-9)) / grainEach(o),
      );
// repay(target: a loan's id, {n, grain?}): the debtor household's actor pays n of it from its grain above its floor, or of a loan of
// goods from what it spares of the good, or (grain: true) in grain at the good's worth and the premium; set aside at its house as the
// creditor's and carried back (sim/gifts setAside); booked against the loan at once (a right moves at once)
function repayWhy(st: State, c: CommandOf<'repay'>) {
  const o = st.obligations && st.obligations[c.target],
    n = c.args && c.args.n;
  if (!o || o.kind !== 'loan' || !Obligations.isLive(o)) return `there is no loan ${c.target} unpaid`;
  const hh = st.households[o.debtor.id];
  if (hh.dissolved) return 'the household that owes it is gone';
  const actor = actorOf(hh);
  if (actor === null || c.actor !== actor) return 'a loan is repaid by its debtor';
  if (c.args.grain === true && !o.good) return 'a loan of grain is repaid in grain';
  const most = c.args.grain === true ? canPayGrain(st, hh, o) : canPay(st, hh, o);
  if (!(Number.isFinite(n) && n > 0 && n <= most)) return `cannot repay ${n}`;
  const to = creditorOf(st, o);
  if (!to || (isHousehold(to) && to.dissolved)) return 'the one owed is gone';
  return null;
}
VB.counter('loanRepaid', 'Grain of loans repaid, in rations (sim/loans, VB-312)');
VB.counter(
  'goodsRepaidInGrain',
  'Grain paid for loans of goods the debtor lacked, at worth and the premium, in rations (sim/loans)',
);
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    repay: { n?: any; grain?: any };
  }
}
register('repay', {
  name: 'Repay',
  does: 'Pay back a loan.',
  check: repayWhy,
  run: (st, c) => {
    const o = st.obligations?.[c.target];
    if (!o) throw new Error(`repay: no loan ${c.target}`); // its check found it
    const hh = st.households[o.debtor.id],
      to = creditorOf(st, o),
      n = c.args.n;
    const good = goodOfLoan(o),
      inGrain = c.args.grain === true,
      rations = inGrain ? Math.ceil(n * grainEach(o) - 1e-9) : n;
    const r = inGrain ? setAside(st, hh, to, rations) : setAside(st, hh, to, n, 'loan', good);
    if (r !== true) return r;
    Obligations.fulfil(st, o.id, n, { kind: 'loan', id: o.id });
    if (o.source === 'credit' && isHousehold(to)) {
      Yields.dealt(to, n); // the price of goods, paid late (sim/credit): a deal's food, as at the door
      Yields.dealt(hh, -n);
    }
    if (good === 'grain') {
      VB.count.loanRepaid += n;
    } else if (inGrain) {
      VB.count.goodsRepaidInGrain += rations;
    }
    const left = Obligations.left(o),
      paid = inGrain ? `${rations} grain for ${n} ${good}` : `${n} ${good}`,
      text = `Repaid ${paid} of a loan to ${nameOf(st, to)}${left > 1e-9 ? `, ${Math.round(left)} ${good} still owed` : ''}`;
    if (hh.holder !== null) personEvent(st, hh.holder, 'loanRepaid', text, { n, ...atHousehold(st, hh) });
    else log(st, `${nameOf(st, hh)}: ${text}.`, { kind: 'loanRepaid', pawn: null, ...atHousehold(st, hh) });
    return true;
  },
});
// A party gone: a household's successor on its farm owes, or is owed (design.md, Partial failure); with none the loan lapses. True
// when it still stands.
function successor(st: State, o: Obligation) {
  for (const as of ['debtor', 'creditor'] as const) {
    if (o[as].type !== 'household' || !st.households[o[as].id].dissolved) continue;
    const old = st.households[o[as].id],
      f = old.farmstead === null ? null : st.farmsteads[old.farmstead],
      heir = f && f.household !== null && f.household !== old.id ? st.households[f.household] : null;
    if (heir && !heir.dissolved) Obligations.transfer(st, o.id, { [as]: { type: 'household', id: heir.id } });
    else {
      Obligations.lapse(st, o.id, `the household that ${as === 'debtor' ? 'owed' : 'was owed'} it is gone`);
      return false;
    }
  }
  return true;
}
VB.counter('loanDefaulted', 'Grain of loans defaulted, in rations unpaid after the second harvest (sim/loans, VB-312)');
Obligations.kind('loan', {
  every: null,
  dues: LOAN.dues,
  term: harvestAfter,
  // at its due, the end of autumn: the debtor repays what it can; unpaid, it is overdue and due at the next harvest, or defaulted
  ended: (st: State, o) => {
    if (!successor(st, o)) return 'lapsed';
    const hh = st.households[o.debtor.id],
      n = canPay(st, hh, o);
    // the played holder repays by the verb as it chooses (design.md, Every act is a pawn): unpaid now, it is overdue
    if (hh.holder !== null && unplanned(st, hh.holder)) {
      withhold(o, n + canPayGrain(st, hh, o));
      return 'overdue';
    }
    delete o.withheld;
    if (n > 0) issue(st, { actor: actorOf(hh), verb: 'repay', target: o.id, args: { n }, source: 'pawn' });
    // a loan of goods: what it lacks of the good, in grain at the premium (Kim, 14 Dec 2026: lacking it, one trades for it at a premium)
    const m = canPayGrain(st, hh, o);
    if (m > 0)
      issue(st, { actor: actorOf(hh), verb: 'repay', target: o.id, args: { n: m, grain: true }, source: 'pawn' });
    return 'overdue';
  },
  // lapsed with a party gone and none to take it on (design.md, Partial failure): the creditor's holder remembers the debtor's holder,
  // or, the holder dead (as it is when its household dissolves with none to take it on), the eldest of its living near kin (VB-315)
  lapsed: (st: State, o) => {
    const cr = creditorOf(st, o),
      hh = st.households[o.debtor.id],
      a = cr ? (isHousehold(cr) ? cr.holder : cr.alderman) : null;
    if (a === null || a === undefined || !st.pawns[a].alive || hh.holder === null) return;
    let b: number | null = hh.holder;
    if (!st.pawns[b].alive) {
      b = null;
      for (const q of kinNear(st, hh.holder))
        if (st.pawns[q].alive && q !== a && (b === null || st.pawns[q].born < st.pawns[b].born)) b = q;
    }
    if (b !== null && b !== a) remember(st, a, b, 'debtUnpaid');
  },
  // at the second harvest unpaid: told; it stays live, for its creditor to press, extend or forgive (sim/enforcement, VB-315)
  defaulted: (st: State, o) => {
    const hh = st.households[o.debtor.id],
      left = Math.round(Obligations.left(o)),
      to = creditorOf(st, o),
      text = `efaulted on a loan from ${to ? nameOf(st, to) : 'another'}: ${left} ${goodOfLoan(o)} unpaid after two harvests`;
    VB.count.loanDefaulted += Math.round(Obligations.left(o) * (o.each ?? 1)); // in rations of worth
    if (hh.holder !== null)
      personEvent(st, hh.holder, 'loanDefaulted', `D${text}`, { n: left, ...atHousehold(st, hh) });
    else log(st, `${nameOf(st, hh)} d${text}.`, { kind: 'loanDefaulted', pawn: null, ...atHousehold(st, hh) });
  },
});
// ---- the household's obligations, for the page's Obligations tab (Kim, 14 Dec 2026: repaid from an "Obligations" tab of the pawn menu) ----
// What household hh owes and is owed, live: [{id, kind, as ('debtor' | 'creditor'), with (the other party's name), left, unit ('rations' |
// 'days' | 'hours', or a loan's good), status, due (the hour, or null once defaulted), pay (for a loan it owes: what it can repay now in
// its good; else 0), payGrain (of a loan of goods, the units it can repay in grain), each (the grain a unit so costs)}], what it owes
// first, then the oldest first.
function debtsOf(st: State, hh: Household) {
  if (!hh || hh.dissolved) return [];
  const out = [];
  for (const as of ['debtor', 'creditor'] as const)
    for (const o of Obligations.due(st, { type: 'household', id: hh.id }, as)) {
      if (!Obligations.isLive(o) || Obligations.left(o) <= 1e-9) continue;
      const other = as === 'debtor' ? o.creditor : o.debtor,
        name =
          other.type === 'village'
            ? `${st.villages[other.id].name}'s store`
            : other.type === 'household'
              ? st.households[other.id].farmstead === null
                ? 'a household'
                : st.farmsteads[st.households[other.id].farmstead].name
              : st.pawns[other.id].given;
      out.push({
        id: o.id,
        kind: o.kind,
        source: o.source ?? null,
        as,
        with: name,
        left: Obligations.left(o),
        unit: o.good ?? Obligations.measureOf(o),
        status: o.status,
        due: o.status === 'defaulted' ? null : o.due,
        pay: as === 'debtor' && o.kind === 'loan' ? canPay(st, hh, o) : 0,
        payGrain: as === 'debtor' && o.kind === 'loan' ? canPayGrain(st, hh, o) : 0,
        each: grainEach(o),
      });
    }
  return out;
}
// ---- the loans one could make, for the page's Borrow and Lend lists (Kim, 14 Dec 2026: a list of potential trades, who with, how much,
// at what cost; a tap goes to that household's tile and its act) ----
// Household hh's loans to be had (side 'borrow': of each good it lacks, each household within reach that spares it, and its village's
// store for grain) or to be made (side 'lend': of each good it spares, each household within reach that lacks it): [{side, hh (the
// other household's id, or null for a store), village (the store's, or null), with (its name), tile (its house, or the green), good, n
// (what it would lend or take: the least of the spare and the lack, in whole sacks of grain or units), back (what would be repaid at the
// harvest, custom's extra on it), opinion (the other holder's of hh's holder: who says yes and no is the lender's or the short one's
// weighing), refuses (the lender's reason it would say no, or null)}], the greatest worth first, at most `most`.
function loanChances(st: State, hh: Household, side: 'borrow' | 'lend', most = 12) {
  if (!hh || hh.dissolved || hh.farmstead === null || hh.holder === null) return [];
  const v = villageOf(st, hh),
    me = hh.holder,
    extra = 1 + LOAN.adds[inForce(st, 'loans', v)],
    out = [];
  const others: Party[] = [];
  for (const k of st.households) {
    if (k === hh || k.dissolved || k.holder === null || k.farmstead === null || !st.pawns[k.holder].alive) continue;
    const a = villageOf(st, k);
    if (a === v || (withinDay(st, a, v) && byLand(st, a, v))) others.push(k);
  }
  if (side === 'borrow' && agentOf(st, v) !== null) others.push(st.villages[v]);
  for (const good of ['grain', ...LEND.goods]) {
    const unit = good === 'grain' ? LOAN.sack : 1,
      each = unitPrice(st, good),
      mine = side === 'borrow' ? shortIn(st, hh, good) : spareIn(st, hh, good);
    if (mine < unit - 1e-9) continue;
    for (const x of others) {
      if (!isHousehold(x) && good !== 'grain') continue;
      const theirs = side === 'borrow' ? spareIn(st, x, good) : isHousehold(x) ? shortIn(st, x, good) : 0;
      const n =
        side === 'borrow'
          ? Math.min(Math.floor(theirs / unit + 1e-9), Math.ceil(mine / unit - 1e-9)) * unit
          : Math.min(Math.floor(mine / unit + 1e-9), Math.ceil(theirs / unit - 1e-9)) * unit;
      if (!(n >= unit)) continue;
      const house = isHousehold(x),
        by = house ? x.holder : agentOf(st, (x as Village).id),
        lenderBy = side === 'borrow' ? by : me;
      out.push({
        side,
        hh: house ? x.id : null,
        village: house ? null : (x as Village).id,
        with: nameOf(st, x),
        tile: house ? st.farmsteads[(x as Household).farmstead].house : (x as Village).center,
        good,
        n,
        back: n * extra,
        worth: n * each,
        opinion: by === null || by === undefined ? 0 : opinionOf(st, by, me),
        refuses:
          side === 'borrow'
            ? refuses(st, x, lenderBy as number, hh)
            : isHousehold(x) && x.holder !== null && opinionOf(st, x.holder, me) < LOAN.enmity
              ? 'enmity'
              : null,
      });
    }
  }
  return out.sort((a, b) => b.worth - a.worth || a.tile - b.tile).slice(0, most);
}
const PAGE = ['debtsOf', 'loanChances', 'LOAN', 'LEND', ['loanLack', 'lack']] as const;
export {
  PAGE,
  debtsOf,
  loanChances,
  LOAN,
  LEND,
  lendable,
  spareIn,
  shortIn,
  canPay,
  canPayGrain,
  borrow,
  borrowSeed,
  payDefaulted,
  seedShort,
  windowOf,
  lack,
  spareOf,
  lends,
  refuses,
  harvestAfter,
  coming,
};
