// @sys sim/places [social]: service offered and taken (VB-694; plan VB-682, sections 3 and 4.2): the basis `place` of sim/offers; a head
import type { Command, Household, State, Pawn, Offer, PlacePromise } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { MARRIAGE, cal } from './rules.ts';
import { issue } from './commands.ts';
import { emit } from './events.ts';
import { trustOf } from './ownership.ts';
import { personEvent, log, fullName, kinship, atHousehold } from './records.ts';
import { hoursBetween, withinDay } from './villagehours.ts';
import { SOCIAL } from './ties.ts';
import { wishOf, moveWhy, askingIn } from './wishes.ts';
import { remember } from './relations.ts';
import * as Stores from './stores.ts';
import { floorOf } from './hunger.ts';
import * as Offers from './offers.ts';
import { refreshRoles } from './heirs.ts';
import { siteOf } from './sites.ts';
import { SERVICE, unfit, handsLeft, hands, handsPerField, serve, reachHours } from './service.ts';
import { ofAge } from './ages.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    placePromised: { servant: number; household: number };
  }
}
//   short of hands offers a place on his own day, an adult whose best open rung is Service asks one; each answers by its own judgement at
//   the moving round, which makes the move, reason service (sim/service serve)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/places', {
  leftRefused: { group: 'marriage', personal: true }, // left home for service after a head refused the one it courts (VB-036)
});

const { answerOpinion } = Offers;

const adult = (st: State, p: Pawn) => p.alive && ofAge(st, p);
const farmOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead];
const fieldsOf = (st: State, hh: Household) => Math.max(1, farmOf(st, hh).fields.length);
// A household below its floor (its seed and HELP.floorDays of food) could not pay a wage (VB-637).
const belowFloor = (st: State, hh: Household) => Stores.grainOf(hh) < floorOf(st, hh);
// a before b, comparing arrays of numbers element by element
const before = (a: number[], b: number[]) => {
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] < b[k];
  return false;
};
// ---- the basis `place` of sim/offers (VB-694; plan VB-682, sections 2 and 4.2): a head short of hands offers a place in his household
// gives.household to an adult (from the head, to the adult), or the adult asks him for one (from the adult, to the head; its own
// future, so it holds it as pawn.ask). `servant` is the adult either way, `home` its household when the offer was made (a move since
// lapses it: sim/asking staleWhy), `anyHands` true for one who leaves whatever the hands at home, `help` for a place
// offered at once to a household short of food and hands (sim/service takeIn, VB-695: the head does not weigh his floor nor the adult
// its home's hands or the hunger, as a relative asked to come would not). Those whose yes the move needs
// answer (moveWhy: the adult and the head; the head of the home left is not asked, Kim's second answer; the played pawn as it likes).
// The adult weighs placeNo, the head that he is still short and not at enmity. A yes is the move, reason service (which sets the
// servant's flag and servedSince, VB-634); a no is SOCIAL.memories.refusedPlace of the one who made it of the one who refused. Due
// at the moving round, answered at the master's village's step, each adult's best first by its order (placeKey).
const placeHome = (st: State, o: Offer) => {
  const h = o.gives && st.households[o.gives.household];
  return h && !h.dissolved ? h : null;
};
// the adult of a place offer (one saved before VB-694 was the head's, to the adult)
const servantOf = (o: Offer): number =>
  o.servant !== undefined && Number.isInteger(o.servant) ? o.servant : Offers.pawnSide(o.to, 'place');
function placeWhy(st: State, o: Offer, c?: { args?: Pick<Offer, 'anyHands' | 'help'> | null }) {
  const hh = placeHome(st, o);
  if (!hh || hh.holder === null) return `there is no household ${o.gives && o.gives.household} with a head`;
  const id = o.from === hh.holder ? o.to : o.to === hh.holder ? o.from : null;
  if (id === null) return `neither pawn ${o.from} nor pawn ${o.to} is the head of the household`;
  const q = typeof id === 'number' && Number.isInteger(id) ? st.pawns[id] : null;
  if (typeof id !== 'number' || !q || !q.alive || q.household === null)
    return `pawn ${id} is not a living pawn with a home`;
  if (q.household === hh.id) return `pawn ${id} lives there already`;
  // one who holds an offer about its own future takes part only in that offer's step (VB-692)
  if (id === o.to && Offers.askOf(st, q.id) !== null) return `pawn ${id} holds an open offer about its future already`;
  if (promisedOf(st, id)) return `pawn ${id} has a place promised already`;
  const whose = moveWhy(st, q.id, hh.id, 'service');
  if (typeof whose === 'string') return whose;
  const out: Pick<Offer, 'servant' | 'home' | 'anyHands' | 'help'> = { servant: id, home: q.household };
  if (c && c.args && c.args.anyHands === true) out.anyHands = true;
  if (c && c.args && c.args.help === true) out.help = true;
  return out;
}
// The mean hunger of household hh's living members (0 with none), read when the adult answers.
const meanHunger = (st: State, hh: Household) => {
  let n = 0,
    s = 0;
  for (const id of hh.members)
    if (st.pawns[id].alive) {
      n++;
      s += st.pawns[id].hunger;
    }
  return n ? s / n : 0;
};
// Why the adult of place offer o says no, or null (plan, 4.2): it is not fit or wishes no service ('unfit'); a parent lives there
// ('parent'); it is at enmity with the head ('enemy'); its home would be left short of hands without it ('home', its own judgement
// that it is needed; not for o.anyHands); the master's household is hungrier than its own ('hunger').
function placeNo(st: State, o: Offer) {
  const q = st.pawns[servantOf(o)],
    hh = placeHome(st, o);
  if (!hh || !q.alive || q.household === null || unfit(st, q) !== null || wishOf(st, q.id, 'serve') === false)
    return 'unfit';
  if (parentIn(st, q, hh)) return 'parent';
  if (answerOpinion(st, q.id, hh.holder) <= SOCIAL.enemy) return 'enemy';
  if (o.help) return null; // help for a household short of food and hands (takeIn): it comes as a relative would
  if (!o.anyHands && leavesShort(st, q)) return 'home';
  if (meanHunger(st, hh) > meanHunger(st, st.households[q.household])) return 'hunger';
  return null;
}
VB.counter('placeRefused', 'Place offers refused, by either side (sim/places, VB-694)');
VB.counter('placeNoEnemy', 'Place offers the adult refused at enmity with the head (sim/places, VB-694)');
VB.counter(
  'placeNoHome',
  'Place offers the adult refused, its home left short of hands without it (sim/places, VB-694)',
);
VB.counter('placeNoHunger', 'Place offers the adult refused, the master hungrier than its home (sim/places, VB-694)');
VB.counter('placeSettled', 'Place offers said yes to: a move into service (sim/places, VB-694)');
const placeWhat = (st: State, o: Offer) =>
  `a place in service at ${farmOf(st, st.households[o.gives.household]).name} for ${fullName(st.pawns[servantOf(o)])}`;
Offers.basis('place', {
  books: 'nothing',
  wait: () => MARRIAGE.offerDays,
  check: placeWhy,
  answers: (st: State, o) => {
    const asks = moveWhy(st, servantOf(o), o.gives.household, 'service');
    if (typeof asks === 'string') throw new Error(`service answers: ${asks}`); // placeWhy let it through
    return asks.map((a) => ({ key: a.key, by: a.by, yes: null }));
  },
  weigh: (st: State, o, a) => {
    if (a.key === 'self') return placeNo(st, o) === null;
    const hh = placeHome(st, o);
    return !!hh && (o.help || shortOf(st, hh)) && answerOpinion(st, a.by, servantOf(o)) > SOCIAL.enemy;
  },
  settle: (st: State, o) => {
    const hh = placeHome(st, o);
    if (!hh) return 'the household is gone';
    // a grown heir whose farm kin hold in trust goes back to it with the servant (VB-309)
    if (trustOf(st, hh.id)) {
      const back: Command = {
        actor: hh.holder,
        verb: 'goBack',
        target: hh.id,
        args: { why: 'servant' },
        source: 'round',
      };
      if (issue(st, back) !== true) return 'the farm stays in trust';
    }
    VB.count.placeSettled++;
    // help for a household short of food and hands comes at once, as a relative would (sim/service takeIn); a place in service is
    // promised, and the adult moves by the Decision "Move to …" (sim/moving; Kim, 8 Dec 2026)
    if (!o.help) {
      promise(st, { servant: servantOf(o), household: hh.id, since: st.t, ...(o.anyHands ? { anyHands: true } : {}) });
      return true;
    }
    const r = serve(st, servantOf(o), hh.id, 'help');
    if (r === true && o.id !== undefined) refreshRoles(st); // answered after the round's step, which refreshes its own
    return r;
  },
  refused: (st: State, o, no) => {
    VB.count.placeRefused++;
    if (no.key === 'self') {
      const why = placeNo(st, o);
      if (why === 'enemy') {
        VB.count.placeNoEnemy++;
      } else if (why === 'home') {
        VB.count.placeNoHome++;
      } else if (why === 'hunger') {
        VB.count.placeNoHunger++;
      }
    }
    if (o.from !== no.by && st.pawns[Offers.pawnSide(o.from, 'place')].alive && st.pawns[no.by].alive)
      remember(st, Offers.pawnSide(o.from, 'place'), no.by, 'refusedPlace');
    const hh = placeHome(st, o);
    log(st, `${fullName(st.pawns[no.by])} refused ${placeWhat(st, o)}.`, {
      kind: 'offerRefused',
      pawn: no.by,
      other: o.from,
      ...(hh ? atHousehold(st, hh) : {}),
    });
  },
  subject: (st: State, o) => (o.from === servantOf(o) ? o.from : null),
  where: (st: State, o) => farmOf(st, st.households[o.gives.household]).village,
  what: placeWhat,
});
// ---- a place promised (Kim, 8 Dec 2026: moving is a Decision): the yes to a place offer promises it; the adult moves into service by
// the Decision "Move to …" (sim/moving), which takes it (takePlace) ----
// @state st.places[]: the places promised and not yet taken, in the order promised, each {servant (the adult), household (its master's),
//   since (game hours), anyHands (true for one who leaves whatever the hands at home)}; written here only, the entry dropped when the
//   adult moves in (takePlace) or the promise lapses (dropPlace, sim/moving's daily read). Plain data, saved; absent until the first.
function promise(st: State, e: PlacePromise) {
  (st.places || (st.places = [])).push(e);
  emit(st, 'placePromised', { servant: e.servant, household: e.household }); // one not played moves at once (sim/moving)
}
const promisedOf = (st: State, id: number) => (st.places ? st.places.find((e) => e.servant === id) || null : null);
function dropPlace(st: State, e: PlacePromise) {
  if (st.places) st.places = st.places.filter((x) => x !== e);
}
// Place e is taken: the adult moves into service (sim/service serve, reason service), and the promise ends. True, or why not.
function takePlace(st: State, e: PlacePromise) {
  const hh = st.households[e.household];
  dropPlace(st, e);
  const r = serve(st, e.servant, hh.id, 'round');
  if (r !== true) return r;
  const q = st.pawns[e.servant];
  if (e.anyHands && Number.isInteger(q.courting))
    personEvent(st, q.id, 'leftRefused', `Left home: the match with ${fullName(st.pawns[q.courting])} was refused`, {
      other: q.courting,
      village: farmOf(st, hh).village,
    });
  refreshRoles(st);
  return true;
}
// The adult's order of the place offers it holds (plan, 4.2, from its side): kin first, then its opinion of the head, then the
// nearer, then the fewest hands a field; keyed by the adult first, so that each answers the best it holds first (sim/round answerDue).
function placeKey(st: State, o: Offer) {
  const id = servantOf(o),
    hh = placeHome(st, o),
    q = st.pawns[id];
  if (!hh || hh.holder === null || !q.alive || q.household === null) return [id, 2, 0, 0, 0, o.id || 0];
  const d = reachHours(st, st.households[q.household], hh);
  return [
    id,
    kinship(st, id, hh.holder, new Map()) > 0 ? 0 : 1,
    -answerOpinion(st, id, hh.holder),
    d === null ? Infinity : d,
    handsPerField(st, hh),
    o.id || 0,
  ];
}
// ---- who is short, and who may serve (VB-694; plan VB-682, sections 3 and 4.2; VB-090) ----
// Hands per field: working hands (members of 14 to 59, not retired) over the farm's fields, at least 1. A household is short (shortOf)
// when its grown head lives alone, or it has fields and under SERVICE.short hands a field (or a season of its year does not fit its
// labour budget: VB-1778), and is not below its floor (it could not pay a wage, VB-637); a grown heir whose farm kin hold in trust
// counts as one who lives alone (VB-309), whatever its store. One rule for the lone holder and the short household (plan, 4.2).
// Whether household hh would take a servant at this year's moving round, a season of its year not fitting its labour budget (sim/levies
// fit, VB-1778: plan.fit's servant, the year of the round it wants one at).
const wantsServant = (st: State, hh: Household) => {
  const plan = st.plans && st.plans.households.get(hh.id);
  return !!plan && !!plan.fit && plan.fit.servant === cal(st.t).year;
};
const parentIn = (st: State, q: Pawn, hh: Household) =>
  [q.father, q.mother].some((id) => id !== null && st.pawns[id].alive && st.pawns[id].household === hh.id);
function shortOf(st: State, hh: Household) {
  if (!hh || hh.dissolved || hh.holder === null || !adult(st, st.pawns[hh.holder])) return false;
  if (trustOf(st, hh.id)) return true;
  if (belowFloor(st, hh)) return false;
  if (hh.members.length === 1) return true;
  return farmOf(st, hh).fields.length > 0 && (handsPerField(st, hh) < SERVICE.short || wantsServant(st, hh));
}
// Whether q's home would be left short of hands without it: its holder alone, or under SERVICE.short hands a field; one alone in its
// household has none to leave.
function leavesShort(st: State, q: Pawn) {
  if (q.household === null) throw new Error(`leavesShort: pawn ${q.id} has no household`);
  const from = st.households[q.household],
    left = handsLeft(st, q);
  if (left < 0) return true;
  if (from.holder !== null && from.holder !== q.id && from.members.length === 2) return true;
  return left / fieldsOf(st, from) < SERVICE.short;
}
// Why Service is shut to q (plan, section 3), or null: it is not fit, wishes no service, or its home would be left short without it.
// A servant's home is its master's: one whose house would not be left short has Service open elsewhere, as before (VB-634).
const serviceShut = (st: State, q: Pawn) =>
  unfit(st, q) ||
  (wishOf(st, q.id, 'serve') === false ? 'it wishes to take no service' : null) ||
  (leavesShort(st, q) ? 'its household cannot spare its hands' : null) ||
  (siteOf(st, q.id) ? 'it is of a party building a new farm' : null); // it waits for the move (sim/sites)
// The open place offer household hh's head holds, or null (a head holds one). The queue is short: a head's and a seeker's a year.
const heldPlace = (st: State, hh: Household) =>
  st.offers.find((o) => o.basis === 'place' && o.gives.household === hh.id && o.from === hh.holder) || null;
VB.counter(
  'placeWeighed',
  'Adults weighed by a short head for a place, and households weighed by an adult who asks for one (sim/places, VB-694)',
);
VB.counter('placeMade', 'Place offers made: by a short head, or asked by an adult (sim/places, VB-694)');
// The villages within SERVICE.hours of village v, v first: [{w, h}]
function placeReach(st: State, v: number) {
  const out = [{ w: v, h: 0 }];
  for (let w = 0; w < st.villages.length; w++)
    if (w !== v && withinDay(st, v, w, SERVICE.hours)) out.push({ w, h: hoursBetween(st, v, w) });
  return out;
}
// The head's asking (plan, 4.2): on his own day (his birthday, sim/asking), the head of household hh, short and holding no open place
// offer, offers a place, due at `due`, to one adult of his village or within SERVICE.hours whose wish has Service open (serviceShut
// null; of the asking queue's part of each village: those who seek), holding no offer of its own, not one he is at enmity with nor one
// whose parent lives with him: kin first, then by his opinion of them, then the nearer, then the home that keeps the most hands.
// `not`: one who has just refused him; `pool`: the ids weighed instead of the queue's (a constructed state's). 'made', or why not.
function headPlace(
  st: State,
  hh: Household,
  due: number,
  { not = null, pool = null, round = true }: { not?: number | null; pool?: number[] | null; round?: boolean } = {},
) {
  if (!shortOf(st, hh)) return 'not short';
  if (heldPlace(st, hh)) return 'held';
  const head = hh.holder,
    memo = new Map(),
    v = farmOf(st, hh).village;
  let best = null,
    bs = null;
  const ofReach = pool
    ? [{ w: null, h: 0, ids: pool }]
    : placeReach(st, v).map((r) => ({ ...r, ids: askingIn(st, r.w).map((e) => e.pawn) }));
  for (const r of ofReach)
    for (const qid of r.ids) {
      const q = st.pawns[qid];
      VB.count.placeWeighed++;
      const h = pool ? (q.household === null ? null : reachHours(st, st.households[q.household], hh)) : r.h;
      if (h === null) continue;
      if (q.id === not || q.id === head || !q.alive || q.household === null || q.household === hh.id) continue;
      if (Offers.askOf(st, q.id) !== null || serviceShut(st, q) !== null || parentIn(st, q, hh)) continue;
      const op = answerOpinion(st, head, q.id);
      if (op <= SOCIAL.enemy) continue;
      const s = [kinship(st, head, q.id, memo) > 0 ? 0 : 1, -op, h, -handsLeft(st, q), q.id];
      if (!bs || before(s, bs)) {
        best = q;
        bs = s;
      }
    }
  if (!best) return 'nobody';
  return makePlace(st, head, best.id, hh.id, due, false, round);
}
// The adult's asking (plan, 4.2): pawn id, whose best open rung is Service, asks a short head of its village or within SERVICE.hours
// (not of its own household, not where a parent lives, not one it is at enmity with, nor one who holds an open place offer), due at
// `due`: kin first, then its opinion of the head, then the nearer, then the fewest hands a field. `anyHands`: it leaves whatever the
// hands at home (one a head refused, VB-036, or whose master did not pay, VB-637). `not`: a head who has just refused it. 'made', or
// why not.
function askPlace(
  st: State,
  id: number,
  due: number,
  { not = null, anyHands = false, round = true }: { not?: number | null; anyHands?: boolean; round?: boolean } = {},
) {
  const q = st.pawns[id];
  if (!q.alive || q.household === null) return 'gone';
  if (Offers.askOf(st, q.id) !== null) return 'held';
  if (anyHands ? unfit(st, q) || wishOf(st, id, 'serve') === false : serviceShut(st, q)) return 'shut';
  const memo = new Map(),
    home = q.household;
  let best = null,
    bs = null;
  for (const { w, h } of placeReach(st, farmOf(st, st.households[home]).village))
    for (const f of st.villages[w].farmsteads) {
      const hid = st.farmsteads[f].household;
      if (hid === null || hid === home) continue;
      const hh = st.households[hid];
      VB.count.placeWeighed++;
      if (hh.holder === not || hh.holder === id || !shortOf(st, hh) || parentIn(st, q, hh) || heldPlace(st, hh))
        continue;
      const op = answerOpinion(st, id, hh.holder);
      if (op <= SOCIAL.enemy) continue;
      const s = [kinship(st, id, hh.holder, memo) > 0 ? 0 : 1, -op, h, handsPerField(st, hh), hh.id];
      if (!bs || before(s, bs)) {
        best = hh;
        bs = s;
      }
    }
  if (!best) return 'nobody';
  return makePlace(st, id, best.holder, best.id, due, anyHands, round);
}
// Pawn `from` makes the place offer in household hhId to pawn `to`, due at `due` (at the round, or at once; `round` false: answered
// within its days, whenever asked: Kim, 9 Dec 2026).
function makePlace(st: State, from: number, to: number, hhId: number, due: number, anyHands = false, round = true) {
  const r = issue(st, {
    actor: from,
    verb: 'offer',
    target: to,
    args: {
      basis: 'place',
      gives: { household: hhId },
      due,
      ...(round && due > st.t ? { round: true } : {}),
      ...(anyHands ? { anyHands: true } : {}),
    },
    source: round ? 'round' : 'asking',
  });
  if (r !== true) return typeof r === 'string' ? r : 'refused';
  VB.count.placeMade++;
  return 'made';
}
// Each short household's head makes his place offer, due at `due`, in household order: what the heads' own days would offer through
// a year, at once (sim/round askAll, the world's debug verb; and the tests, `pool` the adults weighed). Due now, the unplayed
// answer at once.
function placeAll(st: State, due = st.t, pool: number[] | null = null) {
  if (st.liveHouseholds === undefined) throw new Error('placeAll: st.liveHouseholds is not set');
  for (const hid of [...st.liveHouseholds]) {
    const hh = st.households[hid];
    if (!hh.dissolved) headPlace(st, hh, due, { pool });
  }
  refreshRoles(st);
  st.visualDirty = true;
}
export { shortOf, serviceShut, headPlace, askPlace, placeAll, placeKey, servantOf, promisedOf, takePlace, dropPlace };
