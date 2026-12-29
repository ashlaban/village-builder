// @sys sim/offers [social]: offer and answer (VB-690; principle "Every act is a pawn's"): every crossing between households is an offer one pawn
import type {
  Household,
  Agent,
  State,
  Village,
  Offer,
  CommandOf,
  OfferSide,
  Answer,
  Source,
  VerbArgs,
  Command,
  KeepObligation,
} from '../types.ts';
import * as VB from '../vb.ts';
import * as Hand from './hand.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as M_sim_norms from './norms.ts';
import { DAY, YEAR, TRAVEL } from './rules.ts';
import * as M_sim_events from './events.ts';
import { register } from './commands.ts';
import { agentWhy } from './questions.ts';
import * as Due from './due.ts';
import {
  notLivingWhy,
  played,
  unplanned,
  log,
  fullName,
  holdingOf,
  atHousehold,
  settlementIdOf,
  childrenOf,
  siblingsOf,
} from './records.ts';
import * as Ties from './ties.ts';
import * as M_sim_traits from './traits.ts';
import * as Relations from './relations.ts';
import { grainOf, heldOf } from './stores.ts';
import { freePieces } from './heirlooms.ts';
import * as GoodsReg from './goods.ts';
import * as Obligations from './obligations.ts';
import { afterLoad, byName } from './registry.ts';
import { isHand } from './ages.ts';
import { regard, villageRegard, LEGACY, VILLAGE_NAME } from './regard.ts';
import { legacyOf } from './dynasty.ts';
import { finish } from './rests.ts';
import type { Rests } from './rests.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    faithBroken: { by: number; creditor: number; worth: number };
  }
}
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    ask?: number | null;
  }
}
//   makes and another answers, yes or no, once, when it falls due, by its basis's rule (the played pawn as it likes, its pawn's judgement
//   shown as advice); a yes settles by the basis's verbs (the right at once, goods carried by the one who gives), a no is a memory
// @state st.offers[]: the open offers, sorted by due (after those due at the same time), each {id, from (a pawn id), to (a pawn id, or the
//   village whose store a gift goes to), basis (a key of BASES), gives, wants (the basis's terms, plain data, or null: a want with nothing
//   given is an ask, a gift wants nothing), made, due (game hours), answers[] ({key, by (a pawn id), yes: null | true | false}: who must
//   say yes, the asked first), and the basis's own fields (the parties of goods, {from, to} refs; a match's village, its `asker` where the
//   woman's side asks, the asking spokesman's `fancy`, and its `terms` {dowry, gift} in rations of customary worth and, where bargained
//   over, `goods`, the lots of each; with `norms`, the defaults, once other terms stand, `before`, the terms the last ones changed, and
//   `rounds`, how often unplayed heads named new ones: sim/bargain)}.
//   An offer is kept only while an answer is owed past the moment it was made: one answered
//   at once never enters and takes no id, so with no player and nothing due later the queue stays empty. Plain data, saved; an answered
//   or lapsed offer leaves it.
// @state st.saidNo[]: the proposals a played pawn has said no to, or let lapse, {key (noKey: whose, to whom, for what), until (game hours)}:
//   till then an unplayed pawn does not make the same one again (PROPOSAL.again). Plain data, saved.
// @state st.offerSeq: number; the next kept offer's id; ids are never reused
// @state pawn.ask (VB-692): absent or null, else the id of the one open offer about the pawn's own future it holds (the basis's subject: the
//   one a match would marry for the man's side, the claimant, the leader of a party, the servant, the heir); written when such an offer
//   is kept and cleared when it closes, so a pawn holds at most one (plan VB-682, section 2, Caps). Plain data, saved with the pawn.

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/offers', {
  offerLapsed: { group: 'marriage', keep: 'generation' },
  offerRefused: { keep: 'generation' }, // goods offered or asked for, refused (VB-690)
  faithBroken: {}, // a debt it could meet refused (VB-707); kept for good
});
// The command `offer` describes an offer by (offerOf): its actor a pawn, its target a pawn or, for a gift, a village's store.
export type OfferCommand = {
  actor: number;
  target?: Command['target']; // untyped in Command: a pawn or a party, or none
  args?: VerbArgs['offer'] | null;
  source: Source;
};
// An offer drafted, before its answers are drawn up (offerOf).
type Draft = Omit<Offer, 'answers'> & { answers?: Answer[] };
// The goods a gift or an ask names (giftOf), and the args they are read from.
export type Goods = {
  from: Household | Village;
  to: Household | Village;
  good: string;
  n: number;
  source: string;
  keep?: boolean;
  loan?: boolean;
  crops?: Record<string, number>;
  carrier?: number;
  fromKeep?: number;
  by?: number;
};
type GoodsArgs = {
  n?: number;
  store?: number;
  good?: string;
  keep?: boolean;
  loan?: boolean;
  crops?: Record<string, number>;
  carrier?: number;
  fromKeep?: boolean;
} | null;
// Whom a command names as the giver (giftOf refuses any but a pawn), and to whom (a household, or a village's store).
type Giver = number | OfferSide | { settlement: number } | null;
type Receiver = number | OfferSide | null;
// @tunable PROPOSAL (Proposed, 26 Dec 2026): the game days a proposal stands for a played pawn: `days` for goods, land and work, `marriage`
// for a match; `again`, the game days in which one it said no to, or left unanswered, is not made again by the same pawn. A game day is 48
// real seconds at 1x and 5 at 10x, and the game does not stop for a proposal (Kim, 26 Dec 2026).
const PROPOSAL = { days: 4, marriage: 12, again: 12 };
const dueKey = (e: Offer) => e.due; // its order (sim/due): by due, after those due at the same time

const { remember } = Relations,
  { SOCIAL } = Ties;

const home = (st: State, id: number) => Number.isInteger(id) && !!st.households[id] && !st.households[id].dissolved;
const alive = (st: State, id: number | OfferSide): id is number =>
  typeof id === 'number' && Number.isInteger(id) && !!st.pawns[id] && st.pawns[id].died === null;
// The pawn asked by an offer (its `to`), or an error: a gift may go to a village's store, which is no pawn
const pawnSide = (side: number | OfferSide, why: string): number => {
  if (typeof side !== 'number') throw new Error(`${why}: ${JSON.stringify(side)} is no pawn`);
  return side;
};
const onRoad = (a: Agent) => a.away !== undefined; // away from home (sim/journeys's agent.away, VB-783), as on the road
// The household or village a side names, or null
const partyOf = (st: State, ref: OfferSide | undefined): Household | Village | null =>
  ref && ref.type === 'household'
    ? st.households[ref.id] || null
    : ref && ref.type === 'village'
      ? st.villages[ref.id] || null
      : null;
// The two sides of goods offer o (an ask's, a loan's; its check set them): the party asked (a household, or a village's store) and
// the asking household.
function sidesOf(st: State, o: Offer) {
  const asked = o.parties ? partyOf(st, o.parties.to) : null,
    asker = o.parties ? partyOf(st, o.parties.from) : null;
  if (asked === null || asker === null || !('farmstead' in asker))
    throw new Error(`sidesOf: offer ${o.id} has no parties`);
  return { asked, asker };
}
const nameOf = (st: State, x: Household | Village | null) =>
  x ? ('farmstead' in x ? st.farmsteads[x.farmstead].name : x.name) : 'no one';

// ---- the table of bases (VB-690): a row a basis, contributed by the module whose rules weigh it, before the first seed. A row:
// books ('goodwill', 'an obligation' or 'nothing': what a yes books), wait (st => days the played pawn has to answer), check ((st, o, c)
// => why the offer may not be made, or the basis's own fields to add to it ({} or null for none): what may be offered and wanted), answers ((st, o) =>
// [{key, by, yes: null}]: who must say yes), weigh ((st, o, a) => the unplayed pawn's answer, and the played pawn's advice), settle
// ((st, o) => true, or why it lapsed: what a yes does, by verbs), and optionally refused ((st, o, no): what a no leaves; by default a
// memory of both), lapsed ((st, o, why)) and opened ((st, o): told when it is kept); and for an offer about a life (VB-692) subject
// ((st, o) => the pawn whose own future it is, who holds it as pawn.ask), where ((st, o) => the village whose step of the moving round
// answers it), what ((st, o) => its words, as `what`), memory (false: a no is told, and nobody remembers it) and together ((st, o) =>
// the open offers answered with o when it falls due, in their order). The rows: gift and
// ask (sim/exchange), match and handover (sim/marriage), land (sim/farmclaims), party (sim/settle) and place (sim/service). An offer
// made with args.round is due at the moving round: sim/round answers it there, or it lapses when the round ends.
// `proposal`: true for a trade or a marriage (Kim, 26 Dec 2026): a played pawn answers it itself, its automatic plan on or not, and one
// it never answers lapses, with no hard feelings (nobody remembers it). `ready`: whether a yes can be carried out now; until it can, a
// proposal agreed to stays open (a swap, till the two stand together again). A row may name the
// word it is asked for (`asked`: 'leave', sim/voice; 'hands', sim/hands' help): an offer on it is made by the verb ask, never offer. ----
export type OfferBasis = {
  books: string;
  wait: (st: State, o: Offer) => number;
  proposal?: boolean;
  ready?(st: State, o: Offer): boolean;
  asked?: string;
  check(st: State, o: any, c?: any): any; // o: the offer as drafted, before it is made
  answers(st: State, o: any): Answer[]; // o: as offerOf returns it (make)
  weigh(st: State, o: Offer, a?: any): any;
  settle(st: State, o: Offer): any;
  refused?(st: State, o: Offer, no: Answer): void;
  lapsed?(st: State, o: Offer, why: string): void;
  opened?(st: State, o: any): void;
  subject?(st: State, o: any): any;
  where?(st: State, o: Offer): number | null;
  what?(st: State, o: Offer): string;
  memory?: boolean;
  breach?(st: State, o: Offer, id: number): boolean;
  haggle?(st: State, o: Offer): boolean; // o has fallen due: its unplayed heads name other terms; true where it then waits for a played one
  /** pawn id names terms `t` for the open o (the verb bargain, sim/bargain): why it may not, and what is done */
  bargain?: {
    why(st: State, o: Offer, id: number, t: any): string | null;
    run(st: State, o: Offer, id: number, t: any): void;
  };
  together?(st: State, o: Offer): Offer[]; // when o falls due: the open offers answered with it, in order (o among them)
};
const BASES: Record<string, OfferBasis> = {}; // a row a key, declared at load
afterLoad('sim/offers', 0, () => byName(BASES)); // in the order of the names, never the load order (VB-2123)
function basis(name: string, row: OfferBasis) {
  if (BASES[name]) throw new Error(`basis ${name} is declared twice`);
  BASES[name] = row;
}
// A sentence's object for offer o: "the match of A and B", "a gift of 40 grain from X", "an ask of 40 grain by X"
function what(st: State, o: Offer) {
  const B = BASES[o.basis];
  if (B.what) return B.what(st, o);
  if (o.basis === 'match')
    return `the match of ${fullName(st.pawns[o.gives.man])} and ${fullName(st.pawns[o.wants.woman])}`;
  const t = o.gives || o.wants || {},
    gift = o.basis === 'gift',
    by = nameOf(st, partyOf(st, o.parties && o.parties.from));
  return `${gift ? 'a gift' : `an ${o.basis}`} of ${Math.round(t.n)} ${t.good} ${gift ? 'from' : 'by'} ${by}`;
}
// A refusal (the default): both remember it (SOCIAL.memories refusedUs and refusedThem; not for a row with memory false), and opinion
// follows; nothing else
function refused(st: State, o: Offer, no: Answer) {
  if (BASES[o.basis].memory !== false && alive(st, o.from) && alive(st, no.by) && o.from !== no.by) {
    remember(st, o.from, no.by, 'refusedUs');
    remember(st, no.by, o.from, 'refusedThem');
  }
  const at = partyOf(st, o.parties && o.parties.to);
  log(st, `${fullName(st.pawns[no.by])} refused ${what(st, o)}.`, {
    kind: 'offerRefused',
    pawn: no.by,
    other: o.from,
    ...(at && 'farmstead' in at ? atHousehold(st, at) : {}),
  });
}
function lapsed(st: State, o: Offer, why: string) {
  const at = partyOf(st, o.parties && o.parties.to),
    w = what(st, o);
  log(st, `${w.charAt(0).toUpperCase() + w.slice(1)} lapsed: ${why}.`, {
    kind: 'offerLapsed',
    pawn: o.from,
    other: Number.isInteger(o.to) ? o.to : null,
    ...(at && 'farmstead' in at ? atHousehold(st, at) : {}),
  });
}

// ---- goods: what a gift or an ask names ----
// The store of village vid, given by `actor`, or why he may not give from it: he is its alderman, at home (VB-673).
function storeOf(st: State, actor: number, vid: number) {
  if (!st.villages[vid]) return `there is no village ${vid}`;
  return agentWhy(st, vid, actor) || st.villages[vid];
}
// The gift a giver's actor, target and terms describe, {from, to (households or villages), good, n, source, carrier?}, or why there is
// none: the actor is the giving household's holder, or a village's alderman, at home, for its
// store (args.store, the village's id; VB-673: a village never acts but through him); the target a
// household, or {village} for the yearly filling; with a carrier (VB-291), an adult of the giving household free to set out, to another
// farmstead (a farmstead is one place: nothing is carried within it), with at most a back-load (TRAVEL.load; VB-1111: a physical bound,
// which help and the good-year gift already kept; a larger gift is fetched, a load a trip).
// The keep a retired pawn gives from (VB-2097: the grain set aside as its own in the store of the household that keeps it), or why none
function keepGiven(st: State, actor: Giver) {
  if (typeof actor !== 'number' || !alive(st, actor)) return 'a keep is given from by its living pawn';
  const kept = Obligations.keepOf(st, actor);
  if (!kept) return `pawn ${actor} has no keep`;
  return st.pawns[actor].household !== kept.debtor.id ? 'the retired gives from its keep where it is kept' : kept;
}
// Gift g from keep `kept` by its pawn `by` to `to`, marked as the keep's, or why not: to a household holding a child, grandchild or
// sibling of the retired (the design's kin in another household), fetched, no more than its own: its marks {fromKeep, by}, or why not
function keepTerms(
  st: State,
  kept: KeepObligation,
  by: number,
  to: Household | Village,
  n: number,
  args: NonNullable<GoodsArgs>,
) {
  if (!('farmstead' in to)) return 'a keep gives to kin, not to a village store';
  const kin = new Set(siblingsOf(st, by));
  for (const c of childrenOf(st, by)) {
    kin.add(c);
    for (const gc of childrenOf(st, c)) kin.add(gc);
  }
  if (!to.members.some((id) => kin.has(id))) return 'a keep gives to the household of its kin';
  const own = Obligations.ownOf(st, kept);
  if (n > own + 1e-9) return `its keep holds ${Math.floor(own)} grain of its own`;
  if (args.carrier !== undefined) return 'a gift from a keep is fetched';
  return { fromKeep: kept.id, by };
}
function giftOf(st: State, actor: Giver, target: Receiver, args: GoodsArgs | undefined, source: string) {
  const n = args && args.n;
  let from: Household | Village | string | null;
  let kept: KeepObligation | null = null;
  if (args && args.fromKeep === true) {
    const k = keepGiven(st, actor);
    if (typeof k === 'string') return k;
    kept = k;
    from = st.households[k.debtor.id];
  } else if (args && args.store !== undefined) {
    if (typeof actor !== 'number') return 'a village store is given by its alderman';
    from = storeOf(st, actor, args.store);
    if (typeof from === 'string') return from;
  } else if (typeof actor === 'number' && Number.isInteger(actor)) {
    if (!alive(st, actor) || !st.agents[actor]) return `pawn ${actor} is not a living pawn`;
    from = holdingOf(st, actor);
    if (!from || from.dissolved) return `pawn ${actor} holds no household`;
  } else if (actor && typeof actor === 'object' && 'type' in actor && actor.type === 'village')
    return 'a village gives through its alderman';
  else return 'there is no giver';
  const to =
    typeof target === 'number'
      ? home(st, target)
        ? st.households[target]
        : null
      : target && target.type === 'village' && st.villages[target.id]
        ? st.villages[target.id]
        : null;
  if (!to) return `there is no household or village ${JSON.stringify(target)}`;
  if (to === from) return 'one cannot give to oneself';
  const good = args ? args.good : undefined;
  if (!args || typeof good !== 'string' || !GoodsReg.GOODS.has(good)) return `there is no good ${JSON.stringify(good)}`;
  if (good !== 'grain' && args.crops !== undefined) return 'only grain is given by crop';
  if (!args || n === undefined || n === null || !(Number.isFinite(n) && n > 0)) return `cannot give ${n}`;
  const g: Goods = { from, to, good, n, source };
  if (args.keep === true) g.keep = true; // the alderman's keep (VB-463): a due of custom, answered yes in the making
  if (args.loan === true) g.loan = true; // a loan (VB-312, sim/loans): set aside and fetched, an obligation booked, not goodwill
  if (args.crops !== undefined) g.crops = args.crops; // a seed loan names its crops (VB-2045: sim/loans cropsFor)
  const kt = kept ? keepTerms(st, kept, actor as number, to, n, args) : null;
  if (typeof kt === 'string') return kt;
  if (kt) {
    g.fromKeep = kt.fromKeep;
    g.by = kt.by;
  }
  if (args.carrier !== undefined) {
    const p = st.pawns[args.carrier],
      a = p && st.agents[p.id];
    if (!('farmstead' in from) || !('farmstead' in to)) return 'only a household carries a gift to a household';
    if (!p || !isHand(st, p) || p.household !== from.id || !a || onRoad(a) || Hand.held(a) > 0)
      return `pawn ${args.carrier} cannot carry the gift`;
    if (from.farmstead === to.farmstead) return 'nothing is carried within a farmstead';
    if (n > TRAVEL.load + 1e-9) return `one pawn carries at most ${TRAVEL.load} rations: a larger gift is fetched`;
    g.carrier = p.id;
  }
  return g;
}
// The goods a command `deliver` hands over (what a yes settles), as giftOf's gift, or why not: the gift, and the goods still there
function delivery(st: State, c: CommandOf<'deliver'>) {
  const g = giftOf(st, c.actor, c.target, c.args, c.source);
  if (typeof g === 'string') return g;
  const held =
    g.good === 'grain'
      ? grainOf(g.from)
      : g.good === 'hanging' && 'farmstead' in g.from
        ? freePieces(st, g.from) // a wife's own is not the household's to give
        : heldOf(g.from, g.good);
  return held < g.n - 1e-9 ? `${nameOf(st, g.from)} has no longer ${Math.round(g.n)} ${g.good}` : g;
}

// ---- offers ----
// The offer a command `offer` describes (actor from, target to; args {basis, gives, wants, due}), or why there is none. The basis's
// check may add its own fields (the parties of goods, a match's village).
function offerOf(st: State, c: OfferCommand) {
  const a = c.args || {},
    B = BASES[a.basis];
  if (!B) return `there is no basis ${JSON.stringify(a.basis)}`;
  const due = a.due === undefined ? st.t : a.due;
  if (!(Number.isFinite(due) && due >= st.t && due <= st.t + YEAR)) return `cannot be due at ${due}`;
  const o: Draft = {
    from: c.actor,
    to: c.target,
    basis: a.basis,
    gives: a.gives === undefined ? null : a.gives,
    wants: a.wants === undefined ? null : a.wants,
    made: st.t,
    due,
  };
  if (a.round === true) o.round = true;
  const r = B.check(st, o, c);
  if (typeof r === 'string') return r;
  if (B.proposal && c.source !== 'player' && turnedDown(st, o))
    return 'it was turned down a short while ago, or another asks the same now';
  Object.assign(o, r);
  const s = B.subject ? B.subject(st, o) : null,
    held = Number.isInteger(s) && st.pawns[s] ? st.pawns[s].ask : null;
  return held !== null && held !== undefined ? `pawn ${s} holds an open offer about its future already` : o;
}
// The offer a command `offer` describes, with who answers it, not made and not kept; or why there is none. Reads only (the page's table
// of an ask not yet made: sim/table).
function drafted(st: State, c: OfferCommand): Offer | string {
  const o = offerOf(st, c);
  return typeof o === 'string' ? o : Object.assign(o, { answers: BASES[o.basis].answers(st, o) });
}
// The pawn whose own future offer o is (its basis's subject), or null
const subjectOf = (st: State, o: Offer) => {
  const B = BASES[o.basis],
    s = B && B.subject ? B.subject(st, o) : null;
  return Number.isInteger(s) && st.pawns[s] ? s : null;
};
// Why the actor's offer cannot be made, or null
const cannotOffer = (st: State, c: OfferCommand) => {
  const o = offerOf(st, c);
  return typeof o === 'string' ? o : null;
};
VB.counter('offerWeighed', 'Answers to an offer weighed by the pawn asked, at the due time (sim/offers, VB-690)');
VB.counter('answerYesTie', 'Answers given yes, by the basis `tie` of the opinion (sim/offers, VB-706)');
VB.counter('answerYesStanding', 'Answers given yes, by the basis `standing` of the opinion (sim/offers, VB-706)');
VB.counter('answerNoTie', 'Answers given no, by the basis `tie` of the opinion (sim/offers, VB-706)');
VB.counter('answerNoStanding', 'Answers given no, by the basis `standing` of the opinion (sim/offers, VB-706)');
// The answer `a` of offer o by its pawn's own judgement: the basis's rule (one evaluation; VB.count.offerWeighed)
function judge(st: State, o: Offer, a: Answer) {
  VB.count.offerWeighed++;
  seen.clear();
  const yes = !!BASES[o.basis].weigh(st, o, a);
  // the answer's basis (VB-706): on standing if it read a stranger's standing, else on a tie (or on none read)
  if (seen.size) {
    if (yes) {
      VB.count.answerYesStanding++;
    } else {
      VB.count.answerNoStanding++;
    }
  } else if (yes) {
    VB.count.answerYesTie++;
  } else {
    VB.count.answerNoTie++;
  }
  return yes;
}
// What a thinks of b for an answer to an offer (VB-706; sim/offers): opinion where there is a tie (a tie, a bond or a memory), else b's regard
// (its standing and renown, sim/regard), above the base of a member, times SOCIAL.standing.weight (times .far from another village), -1..1.
// Read as the offer is answered: no pass, no state. VB.count.answerOpinion(Standing) count the two.
const seen = new Set<string>(); // the bases the answers since it was cleared read (sim/offers judge, answerOpinion.basis)
VB.counter('answerOpinionTie', 'Answers whose opinion of the asker rests on a tie (sim/offers answerOpinion, VB-706)');
VB.counter(
  'answerOpinionStanding',
  'Answers whose opinion of the asker rests on its standing, no tie (sim/offers answerOpinion, VB-706)',
);
const answerOpinion = Object.assign(
  (st: State, a: number, b: number) => {
    const pa = st.pawns[a];
    if (Ties.tieOf(st, a, b) > 0 || Relations.recordsOf(st, a)?.has(b) || Relations.bond(st, a, b)) {
      VB.count.answerOpinionTie++;
      return Relations.opinionOf(st, a, b);
    }
    VB.count.answerOpinionStanding++;
    seen.add('standing');
    const pb = st.pawns[b],
      S = SOCIAL.standing,
      home = settlementIdOf(st, pb),
      near = settlementIdOf(st, pa) === home,
      task = near ? 'stranger' : 'afar',
      village = near || home === null ? 0 : VILLAGE_NAME.afar * villageRegard(st.villages[home]),
      known = regard(pb, task) + LEGACY[task] * legacyOf(st, pb) + village, // its own, its dynasty's and its village's
      o = Relations.opinionOf(st, a, b) + (near ? 1 : S.far) * S.weight * (known - S.base);
    return Math.max(-1, Math.min(1, o));
  },
  { basis: seen },
);
// ---- faith (VB-707): a debtor's refusal ----
// Would pawn `by`'s no to the ask o of `worth` rations, which it could meet (`can`: above its floor), break faith: it owes the asker at
// least that worth in goodwill, and custom (sim/norms 'proper', food for food) does not excuse it.
function breaks(st: State, o: Offer, by: number, worth: number, can: boolean) {
  if (!can || !alive(st, o.from) || !alive(st, by) || o.from === by) return false;
  const hh = st.pawns[by].household;
  if (hh === null || st.households[hh].dissolved) return false;
  if (Relations.balance(st, o.from, by) < worth) return false; // what `by` owes the asker, now
  const w = M_sim_norms.norm('proper', 'food', 'food', 0); // grain for nothing, within a class: ordinary unless custom says none
  return w !== 'none' && w !== 'hard';
}
// Does pawn `by` meet a debt it could meet: its honour's weight of the breach (TRAITS.acts.honour.breach, 0.5 to 1.5) at least 1,
// that is, an honour from half up
const keepsFaith = (st: State, by: number) => M_sim_traits.act(st, by, 'honour', 'breach') >= 1;
VB.counter(
  'faithBroken',
  'Refusals of an ask by one who owed the asker its worth and could have met it (sim/offers, VB-707)',
);
// The deed: standing (sim/society), the creditor's memory, the record
function breakFaith(st: State, o: Offer, by: number, worth: number) {
  VB.count.faithBroken++;
  const from = o.from;
  remember(st, from, by, 'brokeFaith');
  M_sim_events.emit(st, 'faithBroken', { by, creditor: from, worth });
  log(st, `${fullName(st.pawns[by])} broke faith with ${fullName(st.pawns[from])}, refusing ${what(st, o)} it owed.`, {
    kind: 'faithBroken',
    pawn: by,
    other: from,
  });
}
// The warning to a played pawn about to say no to an ask o it would break faith by, or null (the basis's `breach`)
function warning(st: State, o: Offer, id: number) {
  const B = BASES[o.basis];
  return B.breach && o.answers.some((a) => a.by === id && a.yes === null) && B.breach(st, o, id)
    ? `${fullName(st.pawns[id])} owes ${fullName(st.pawns[o.from])} this and could give it: a no breaks faith.`
    : null;
}
// Does pawn id answer an offer of basis row B itself, as its controller chooses: a proposal always (Kim, 26 Dec 2026), any other offer
// while its automatic behaviour is off
const answersItself = (st: State, B: OfferBasis, id: number) => unplanned(st, id) || (!!B.proposal && played(st, id));
// Whether o is a proposal a played pawn has still to answer
const waiting = (st: State, o: Offer) =>
  !!BASES[o.basis].proposal && o.answers.some((a) => a.yes === null && played(st, a.by));
// What proposal o is, for not being made again: whose match, or from whom to whom and for what good
const noKey = (o: Pick<Offer, 'basis' | 'from' | 'to' | 'gives' | 'wants'>) =>
  o.basis === 'match'
    ? `match|${o.gives.man}|${o.wants.woman}`
    : `${o.basis}|${o.from}|${o.to}|${(o.wants && o.wants.good) || ''}`;
const noteNo = (st: State, o: Offer) => {
  st.saidNo = (st.saidNo || []).filter((x) => x.until > st.t);
  st.saidNo.push({ key: noKey(o), until: st.t + PROPOSAL.again * DAY });
};
// May this not be proposed to the pawn asked, a played one, now: it has said no to it lately, or left it unanswered; or it is still
// thinking of the same from another (one order of tar at a time, not every neighbour's: a pawn that answers at once has settled the first
// before the second asks). A match is its own; a swap is held to the same where it is proposed (sim/fair propose). The one who would
// propose it asks somebody else.
const turnedDown = (st: State, o: Pick<Offer, 'basis' | 'from' | 'to' | 'gives' | 'wants'>) => {
  const good = o.wants && o.wants.good;
  if (o.basis !== 'match' && o.basis !== 'swap')
    for (const x of st.offers)
      if (x.basis === o.basis && x.to === o.to && (x.wants && x.wants.good) === good && waiting(st, x)) return true;
  if (!st.saidNo || !st.saidNo.length) return false;
  const key = noKey(o);
  return st.saidNo.some((x) => x.key === key && x.until > st.t);
};
// Whether an offer of `basis` whose gives are `is` stands for a played pawn's answer: what it offers is kept for that one meanwhile, neither
// given up nor offered to another
const stands = (st: State, basis: string, is: (gives: any, o: Offer) => boolean) =>
  st.offers.some((o) => o.basis === basis && is(o.gives, o) && waiting(st, o));
// Keep offer o in the queue, in order of due time (after those due at the same time)
function keep(st: State, o: Offer) {
  const kept = Object.assign(o, { id: st.offerSeq++ });
  Due.append(st.offers, kept, o.due, dueKey);
  const s = subjectOf(st, o);
  if (s !== null) st.pawns[s].ask = o.id;
}
// Make the offer of command c (the verb `offer`, and `give` for a gift), checked. Its answers are drawn up; `given` lists the keys said
// yes in the making (the maker's own wish). Due at once, each pawn's judgement answers now but an unplanned one's (sim/records: its
// automatic behaviour off, or a command queued), whose controller answers: that offer is kept for the basis's wait (VB-1776); one
// due later is kept until then. A no closes it, all yes settles it. Returns 'open', 'yes', 'no' or 'lapsed'.
function make(st: State, c: OfferCommand, given: string[] = []) {
  const d = offerOf(st, c);
  if (typeof d === 'string') throw new Error(`sim/offers: ${d}`);
  const B = BASES[d.basis],
    o: Offer = Object.assign(d, { answers: B.answers(st, d) });
  for (const a of o.answers) if (given.includes(a.key)) a.yes = true;
  if (o.due <= st.t && B.haggle) B.haggle(st, o);
  if (o.due <= st.t)
    for (const a of o.answers) if (a.yes === null && !answersItself(st, B, a.by)) a.yes = judge(st, o, a);
  if (!o.answers.some((a) => a.yes === false) && o.answers.some((a) => a.yes === null)) {
    const at = Math.max(o.due, st.t);
    if (!o.round && waiting(st, o)) {
      o.judged = at; // the others answer at their own time once the played pawn has
      o.due = Math.max(at, st.t + B.wait(st, o) * DAY);
    } else if (o.due <= st.t) o.due = st.t + B.wait(st, o) * DAY;
    keep(st, o);
    if (B.opened) B.opened(st, o);
    return 'open';
  }
  return close(st, o);
}
// Offer o closes: at a no, the basis's refusal; else its settling, or, if that is refused (one has died, the goods are gone), it lapses.
function close(st: State, o: Offer) {
  const at = st.offers.findIndex((x) => x === o);
  if (at >= 0) st.offers.splice(at, 1);
  const s = o.id === undefined ? null : subjectOf(st, o);
  if (s !== null && st.pawns[s].ask === o.id) st.pawns[s].ask = null;
  const B = BASES[o.basis],
    no = o.answers.find((a) => a.yes === false);
  if (no) {
    if (B.proposal && played(st, no.by)) noteNo(st, o);
    (B.refused || refused)(st, o, no);
    return 'no';
  }
  const r = B.settle(st, o);
  if (r === true) return 'yes';
  (B.lapsed || lapsed)(st, o, r);
  return 'lapsed';
}
// The open offers of id `from` and later, oldest first (st.offers is in the order they fall due): what a run ahead has yet to tell.
const offersFrom = (st: State, from: number) => st.offers.filter((o) => o.id >= from).sort((a, b) => a.id - b.id);
const openOffer = (st: State, id: number) => st.offers.find((o) => o.id === id) || null;
// Why pawn id may not answer offer `offerId`, or null: the offer is open and the pawn has an answer in it still to give.
function cannotAnswer(st: State, id: number, offerId: number) {
  const o = openOffer(st, offerId);
  if (!o) return `there is no open offer ${offerId}`;
  return o.answers.some((a) => a.by === id && a.yes === null)
    ? null
    : `pawn ${id} has no answer to give to offer ${offerId}`;
}
// Pawn id answers offer `offerId` (the verb answer), all its answers in it at once; it closes at the first no, or when all have said yes.
function answer(st: State, id: number, offerId: number, yes: boolean) {
  const o = openOffer(st, offerId);
  if (!o) throw new Error(`sim/offers: there is no open offer ${offerId}`);
  for (const a of o.answers) if (a.by === id && a.yes === null) a.yes = !!yes;
  if (o.answers.some((a) => a.yes === false)) close(st, o);
  else if (o.answers.every((a) => a.yes === true)) {
    const B = BASES[o.basis];
    if (!B.ready || B.ready(st, o)) close(st, o); // else it stands, agreed, till it can be carried out (agreed)
  } else if (o.judged !== undefined && !waiting(st, o)) {
    // the played pawn has said yes: the others answer at the time they had
    st.offers.splice(st.offers.indexOf(o as (typeof st.offers)[number]), 1);
    o.due = Math.max(st.t, o.judged);
    o.judged = undefined;
    Due.append(st.offers, o, o.due, dueKey);
  }
}
// The proposals of `basis` agreed to that wait till they can be carried out: each that can now, is.
function agreed(st: State, basis: string) {
  const { ready } = BASES[basis];
  for (const o of st.offers.filter((x) => x.basis === basis && x.answers.every((a) => a.yes === true)))
    if (!ready || ready(st, o)) close(st, o);
}
// What pawn id's own judgement would answer to the open offer o, as advice to the player (principle "The future is someone's estimate": that pawn's
// estimate): true
// (yes), false (no), or null when it has no answer to give. Reads only.
function advice(st: State, o: Offer, id: number) {
  const mine = o.answers.filter((a) => a.by === id && a.yes === null);
  return mine.length ? mine.every((a) => !!BASES[o.basis].weigh(st, o, a)) : null;
}
// At the day's end: the offers due close, each unanswered answer given by its pawn's judgement. Only the first offer's due time is read
// (Rules for cost, 4).
const dueOffers = (st: State) => finish(offerSteps(st));
// The same, a rest after each offer answered with those beside it (sim/rests).
function* offerSteps(st: State): Rests {
  while (st.offers.length && st.offers[0].due <= st.t) {
    const o = st.offers[0],
      B = BASES[o.basis];
    if (!B.together) {
      conclude(st, o);
      yield;
      continue;
    }
    // the basis answers o with the others open to the same one, in its order (a match: the one asked, best first; Kim, 7 Dec 2026)
    // (but not one that still stands for a played pawn to answer)
    for (const x of B.together(st, o))
      if (st.offers.some((y) => y === x) && (x === o || x.due <= st.t || !waiting(st, x))) conclude(st, x);
    yield;
  }
}
// The open offer o is answered now, out of its time (a courting pair's offer of the round, their child on the way: VB-555): due now
// and no longer at the round, each unanswered answer given by its pawn's judgement but an unplanned pawn's, as when it is made due at
// once; one an unplanned pawn has still to give keeps it open for the basis's wait. 'open', 'yes', 'no' or 'lapsed'.
function answerNow(st: State, o: Offer) {
  if (waiting(st, o) && !o.round) return 'open'; // it stands for a played pawn already, for its own time
  const at = st.offers.findIndex((x) => x === o);
  if (at >= 0) st.offers.splice(at, 1);
  delete o.round;
  o.due = st.t;
  BASES[o.basis].haggle?.(st, o);
  for (const a of o.answers) if (a.yes === null && !answersItself(st, BASES[o.basis], a.by)) a.yes = judge(st, o, a);
  if (!o.answers.some((a) => a.yes === false) && o.answers.some((a) => a.yes === null)) {
    if (waiting(st, o)) o.judged = st.t;
    o.due = st.t + BASES[o.basis].wait(st, o) * DAY;
    Due.append(st.offers, o, o.due, dueKey);
    return 'open';
  }
  return close(st, o);
}
// The open offer o ends now (VB-692): each unanswered answer given by its pawn's judgement (once each), and it closes; or, given `why`
// (the moving round ended with it open), it lapses unanswered. 'yes', 'no' or 'lapsed'. `early`: it is answered out of its time
// (answerNow), and may stay open for an unplanned pawn ('open').
function conclude(st: State, o: Offer, why: null | string = null, early = false) {
  if (early) return answerNow(st, o);
  if (why === null && waiting(st, o)) {
    noteNo(st, o);
    why = 'nobody answered it';
  }
  if (why === null) {
    if (BASES[o.basis].haggle?.(st, o)) {
      reopen(st, o);
      return 'open';
    }
    for (const a of o.answers) if (a.yes === null) a.yes = judge(st, o, a);
    return close(st, o);
  }
  const at = st.offers.findIndex((x) => x === o);
  if (at >= 0) st.offers.splice(at, 1);
  const s = subjectOf(st, o);
  if (s !== null && st.pawns[s].ask === o.id) st.pawns[s].ask = null;
  (BASES[o.basis].lapsed || lapsed)(st, o, why);
  return 'lapsed';
}
// The kept offer o, its terms changed, stands open again: `reply` hours for unplayed pawns to answer it; where a played one has an answer
// to give, for the basis's days, the others' hours counted from its yes (answer), and it is told as when it was made
function reopen(st: State, o: Offer, reply = 0) {
  const at = st.offers.findIndex((x) => x === o),
    B = BASES[o.basis],
    asks = waiting(st, o);
  if (at >= 0) st.offers.splice(at, 1);
  delete o.round;
  o.judged = asks ? st.t + reply : undefined;
  o.due = st.t + (asks ? B.wait(st, o) * DAY : reply);
  Due.append(st.offers, o, o.due, dueKey);
  if (asks && B.opened) B.opened(st, o);
}
// New terms stand in offer o, named by pawn `by`: its answers are yes, and the one of key `again`,
// another's, is to be given again (sim/bargain); `norms`, custom's terms for the home they name, where that is another
function restate(
  o: Offer,
  terms: NonNullable<Offer['terms']>,
  by: number,
  again: string,
  norms: Offer['terms'] = o.norms || o.terms,
) {
  o.norms = norms;
  o.before = o.terms;
  o.terms = terms;
  for (const a of o.answers)
    if (a.by === by) a.yes = true;
    else if (a.key === again) a.yes = null;
}
// Is pawn id held by an open offer of `basis`: one of the two a match would marry, else the one who made it
// The open offer about its future pawn id holds (pawn.ask, this module's: VB-823), or null.
const askOf = (st: State, id: number): number | null => {
  const a = st.pawns[id].ask;
  return typeof a === 'number' && Number.isInteger(a) ? a : null;
};
const heldBy = (st: State, id: number, basis: string) =>
  st.offers.some(
    (o) => o.basis === basis && (basis === 'match' ? o.gives.man === id || o.wants.woman === id : o.from === id),
  );
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    answer: { yes?: any };
    ask: { basis?: any; wants?: any; due?: number };
    offer: { basis?: any; due?: any; fancy?: any; given?: any; gives?: any; round?: any; terms?: any; wants?: any };
  }
}
// ---- offers (VB-690): one pawn offers another a crossing between households, the other answers (sim/offers' BASES) ----
// offer(target, {basis, gives, wants, due, given}): the actor offers pawn `target` the terms of `basis`; due at args.due (game hours,
// within a year; at once when absent); `given` (the round only) the answer keys the played pawn's own wish has said yes to
register('offer', {
  name: 'Offer',
  does: 'Offer another person terms between households.',
  check: (st: State, c) =>
    notLivingWhy(st, c.actor) ||
    (c.args && c.args.given && c.args.given.length && c.source !== 'round'
      ? 'only the round makes an offer with answers given'
      : c.args && BASES[c.args.basis] && BASES[c.args.basis].asked
        ? `${BASES[c.args.basis].asked} is asked, by the verb ask`
        : cannotOffer(st, c)),
  run: (st: State, c) => make(st, c, (c.args && c.args.given) || []),
});
// ask(target, {basis, wants, due}) (VB-1756; docs/plans/four-scales/README.md, 3.6): the actor asks pawn `target` for what `basis`
// names, a word a row of the table is asked for (`asked`: leave, hands); an offer on that row, made and answered as any, under its
// check, the same for every pawn. The default authors: a member's own ask of leave (sim/voice), a head short of hands (sim/hands).
const askedOf = (word: string) => Object.keys(BASES).find((b) => BASES[b].asked === word) || null;
const asOffer = (c: CommandOf<'ask'>) => ({
  ...c,
  verb: 'offer',
  args: { basis: askedOf(c.args.basis), wants: c.args.wants, due: c.args.due },
});
register('ask', {
  name: 'Ask',
  does: 'Ask another household for something.',
  check: (st: State, c) =>
    notLivingWhy(st, c.actor) ||
    (!c.args || typeof c.args.basis !== 'string' || askedOf(c.args.basis) === null
      ? `one asks for ${Object.values(BASES)
          .filter((B) => B.asked)
          .map((B) => B.asked)
          .join(' or ')}, not ${JSON.stringify(c.args && c.args.basis)}`
      : cannotOffer(st, asOffer(c))),
  run: (st: State, c) => make(st, asOffer(c)),
});
// answer(target, {yes}): the actor answers the open offer `target`, all its answers in it at once; the offer closes at a no, or when
// all have said yes (an unplayed pawn answers by its own judgement when the offer falls due: sim/offers)
register('answer', {
  name: 'Answer',
  does: 'Answer an open offer, yes or no.',
  check: (st: State, c) =>
    notLivingWhy(st, c.actor) ||
    (!(c.args && typeof c.args.yes === 'boolean')
      ? `cannot answer ${JSON.stringify(c.args && c.args.yes)}`
      : cannotAnswer(st, c.actor, c.target)),
  run: (st: State, c) => answer(st, c.actor, c.target, c.args.yes),
});
export {
  offerSteps,
  BASES,
  PROPOSAL,
  agreed,
  waiting,
  stands,
  turnedDown,
  basis,
  make,
  cannotOffer,
  answer,
  openOffer,
  cannotAnswer,
  reopen,
  restate,
  drafted,
  advice,
  breaks,
  keepsFaith,
  breakFaith,
  warning,
  dueOffers,
  conclude,
  heldBy,
  askOf,
  answerOpinion,
  giftOf,
  delivery,
  partyOf,
  sidesOf,
  what,
  refused,
  lapsed,
  pawnSide,
  offersFrom,
};
