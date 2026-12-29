// @sys sim/service [social]: households short of people: a guardian for orphaned minor heirs, a servant for a holder who lives alone, kin or a
import type { Household, State, Pawn, Obligation, Offer, VerbArgs, Source, Command, PlacePromise } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { MARRIAGE, SHARES, YEAR, DAY, cal, YEAR_DAYS, SEASON_DAYS, ASK, HUNGER } from './rules.ts';
import { issue } from './commands.ts';
import { trustOf } from './ownership.ts';
import {
  takePeopleCheck,
  personEvent,
  log,
  fullName,
  spouseOf,
  childrenOf,
  isHolder,
  kinship,
  kinDegree,
  atHousehold,
  landless,
  played,
} from './records.ts';
import { hoursBetween, withinDay, byLand } from './villagehours.ts';
import { SOCIAL } from './ties.ts';
import { wishOf, moveWhy, askingIn } from './wishes.ts';
import { balance, opinionOf, remember } from './relations.ts';
import * as Stores from './stores.ts';
import * as Obligations from './obligations.ts';
import { floorOf } from './hunger.ts';
import * as Projects from './projects.ts';
import * as Traits from './traits.ts';
import { yearlyRations } from './fieldplans.ts';
import * as Offers from './offers.ts';
import { hasPlot } from './allotment.ts';
import { keepsWard, landed } from './holding.ts';
import { refreshRoles, setGuardian, extinct } from './heirs.ts';
import { atLeast, isHand, ofAge } from './ages.ts';
import { emit } from './events.ts';
import { siteOf } from './sites.ts';
import * as PlaceTerms from './placeterms.ts';
import { toRef } from './party.ts';
// servant for a household of at most one grown member whose ask for food fell short (VB-308), and with nobody to come, kin who hold its farm
// in trust (VB-309); service where labour is short (VB-090), offered and taken as the basis `place` of sim/offers (VB-694)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/service', {
  guardian: { group: 'land' },
  wage: { keep: 'generation' }, // a servant's wage paid, or what was still owed of it lapsed (VB-637)
});

const adult = (st: State, p: Pawn) => p.alive && ofAge(st, p);
// @tunable SERVICE: service: who takes in a servant, and where labour is short
// Service (sim/service; stability review, a slice of VB-090): a holder who lives alone takes in an unmarried adult of ages[0]..ages[1] who
// wants land, if that adult's household keeps keepHands working hands (14 to 59) without them; from the holder's village, or one within
// `hours` walking hours of it, a day's walk, since the servant moves (VB-290; design.md, The round's other acts; it was 15 hex steps).
// Where labour is short (VB-090; Agreed, Kim, 30 Oct): hands per field below `short`, to spare above `spare`.
// The wage (VB-637; design.md, Marriage, nursing and growth: The portion): `wage` rations of grain for a year served, what a year's work
// earns above board (12: a quarter of a year's food); a servant owed more than `unpaid` years' wages by its master leaves at the round.
const SERVICE = { ages: [18, 50], keepHands: 2, hours: 12, short: 1, spare: 1.5, wage: 12, unpaid: 2 };
// @tunable AMBITIOUS (Proposed, 13 Dec 2026; Kim: an ambitious head takes servants to get its projects done and pays well): a head whose
// farm for a child is under way while that child is of `age` or older (its farm late for its marriage), and whose grain is beyond its floor
// and `means` years of need, takes a servant at the round even when not short of hands; it pays SERVICE.wage times (1 + `pay` times its
// ambition (0..1) + `late` a year the child is past `age`, at most `most` years), so a year's wage runs from 12 to about 60 rations.
const AMBITIOUS = { age: 20, means: MARRIAGE.means, pay: 2, late: 0.5, most: 4 };
// a before b, comparing arrays of numbers element by element
const before = (a: number[], b: number[]) => {
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] < b[k];
  return false;
};
const farmOf = (st: State, hh: Household) => st.farmsteads[hh.farmstead];
// a farm by name, with its village's name when it lies in another village than `here` (farm names repeat between villages)
const farmIn = (st: State, hh: Household, here: number | null = null) => {
  const f = farmOf(st, hh);
  return f.village === here ? f.name : `${f.name} in ${st.villages[f.village].name}`;
};
// Working hands of a household: members of 14 to 59 who have not retired (as VB-090 counts them).
const hands = (st: State, hh: Household) =>
  hh.members.filter((id) => {
    const p = st.pawns[id];
    return isHand(st, p);
  }).length;
// Why q, an adult who wants land (landless, refreshed at each moving round), is not free to move, or null.
function boundWhy(st: State, q: Pawn): string | null {
  if (!adult(st, q)) return 'under 18';
  if (q.retired) return 'retired';
  if (q.household === null) return 'has no home';
  if (hasPlot(st, q.id)) return 'has a plot coming';
  if (keepsWard(st, q.id)) return 'keeps a ward';
  return landed(st, q.id) ? 'holds a farm, or is married to its holder' : null;
}

// ---- guardians (stability review) ----
// A minor heir holds in name with a guardian until 18 (sim/heirs), but when no adult is left in the house, a child kept the farm alone and
// mostly starved. Daily, a household with no adult takes in the ward's nearest landless adult relative (by kinship, then the oldest; among those
// within walking reach of the farm's village first, VB-290), with
// their spouse and the minor children who live with them, and that relative becomes the guardian. With no such relative, the children go to
// their nearest kin (or into service in the village) and the farm stands empty, as one that dies out.
function familyOf(st: State, id: number) {
  const p = st.pawns[id],
    out = [id],
    sp = spouseOf(st, id);
  if (sp !== null && st.pawns[sp].alive && st.pawns[sp].household === p.household) out.push(sp);
  for (const q of out.slice())
    for (const c of childrenOf(st, q)) {
      const k = st.pawns[c];
      if (k.alive && !ofAge(st, k) && k.household === p.household && !out.includes(c) && !isHolder(st, c)) out.push(c);
    }
  return out;
}
// The family of id moves to household target (the move command, VB-822): id first, then the spouse with the minor children who follow.
function moveFamily(st: State, id: number, target: number, reason: string) {
  const fam = familyOf(st, id),
    sp = fam.length > 1 && fam[1] === spouseOf(st, id) ? fam[1] : null,
    kids = fam.slice(sp === null ? 1 : 2),
    go = (actor: number, args: VerbArgs['move']) => issue(st, { actor, verb: 'move', target, args, source: 'help' });
  if (sp === null) return go(id, { reason, with: kids });
  go(id, { reason });
  go(sp, { reason, with: kids });
}
function careForOrphans(st: State) {
  // The households whose membership changed since the last round (VB-323); extinction may dissolve one while this round is in progress.
  for (const liveId of takePeopleCheck(st)) careForOrphan(st, st.households[liveId]);
}
// One household with no adult: its kin asked in their order, until one says yes or a played one has still to answer. `after`: the one who
// kept them waiting and said no, a relative asked to come or (`heads`) a head asked to hold the farm: those after it are asked.
function careForOrphan(st: State, hh: Household, after: number | null = null, heads = false) {
  if (hh.dissolved || !hh.members.length || hh.members.some((id) => adult(st, st.pawns[id]))) return;
  const ward = st.pawns[hh.holder],
    f = farmOf(st, hh),
    memo = new Map();
  let r = 'no';
  if (!heads) {
    // each in turn offers to come as guardian (the basis care, due at once: VB-695), by kinship, then the oldest, among those within
    // walking reach of the farm's village only (VB-290; VB-436: nobody is sent over the sea)
    const kin = [];
    for (const id of landless(st)) {
      const q = st.pawns[id];
      if (q.household === null || q.household === hh.id || !fitToCome(st, q, 'guardian')) continue;
      if (!byLand(st, farmOf(st, st.households[q.household]).village, f.village)) continue;
      const k = kinship(st, ward.id, id, memo);
      if (k > 0) kin.push([k, q.born, id]);
    }
    kin.sort((a, b) => b[0] - a[0] || a[1] - b[1] || a[2] - b[2]);
    const rest = kin.slice(kin.findIndex((k) => k[2] === after) + 1);
    for (const [, , id] of rest) if ((r = askCare(st, ward.id, id, 'guardian', hh.id)) !== 'no') break;
  }
  // else the heads of kin who would take the children are asked to hold the farm in trust until the heir is 18 (Kim, 13 Nov;
  // VB-309), else it stands empty
  if (r === 'no') r = askTrust(st, hh, 'is a child with no grown kin to come', ward.id, heads ? after : null);
  if (r === 'no') extinct(st, hh, `its heir ${fullName(ward)} is a child, with no grown kin to keep it`);
  refreshRoles(st);
  st.visualDirty = true;
}

// ---- a servant for the lone (stability review; a slice of VB-090) ----
// At the moving round, after marriages and moves to new land: a holder of 18 or more who lives alone takes in an unmarried adult who wants
// land (landless) as farmhand or maid, if that adult's household keeps at least SERVICE.keepHands working hands without them: from the
// holder's village first, then from the nearest village within SERVICE.hours walking hours; among them, the one whose household
// keeps the most hands, then the oldest. The servant still wants land, as VB-090 has it, and may marry the holder.
// A landless adult goes into service with the holder of household hh (VB-171): the move command's terms, its reason and its words.
function serving(st: State, id: number, hhId: number) {
  const p = st.pawns[id],
    hh = st.households[hhId];
  if (!p || !hh || p.household === null || hh.holder === null) return { reason: 'service' };
  const holder = st.pawns[hh.holder],
    from = farmIn(st, st.households[p.household], farmOf(st, hh).village),
    alone = hh.members.length === 1;
  return {
    reason: 'service',
    other: holder.id,
    event: `Went into service with ${fullName(holder)} at ${farmIn(st, hh)}`,
    line: `${fullName(p)} of ${from} goes into service with ${fullName(holder)} at ${farmIn(st, hh)}, ${
      alone ? 'who lived alone' : 'which was short of hands'
    }`,
  };
}
// The game day of the moving round (autumn's ASK.day) after today: a servant's term.
function termDay(st: State) {
  const c = cal(st.t),
    round = (y: number) => y * YEAR_DAYS + 2 * SEASON_DAYS + ASK.day;
  return round(c.year) > c.day ? round(c.year) : round(c.year + 1);
}
// A servant's contract, made or renewed, gives it a free game day at its term (design.md, Children, lodgers, elders and servants): a
// dated grant of the moving round's whole day on its household's plan (sim/levies grant, by the contract: no goodwill booked).
function freeDay(st: State, id: number) {
  const p = st.pawns[id];
  if (!p || !p.alive || !p.servant || p.household === null) return;
  const day = termDay(st);
  const head = st.households[p.household].holder;
  if (head === null || head === id) return;
  // the head grants it by the contract (args.term: no goodwill booked), through the verb any controller has
  issue(st, {
    actor: head,
    verb: 'grant',
    target: id,
    args: { day, days: 1, from: day * DAY, term: true },
    source: 'round',
  });
}
function serve(st: State, id: number, hhId: number, source: Source) {
  const r = issue(st, { actor: id, verb: 'move', target: hhId, args: serving(st, id, hhId), source });
  if (r === true) freeDay(st, id);
  return r;
}
// Head `from` offers pawn id a place in household hhId (the basis `place` of sim/service, VB-694), due at once, as help (o.help): true
// when it moved in (takeIn, VB-695)
function offerPlace(st: State, from: number, id: number, hhId: number) {
  const args = { basis: 'place', gives: { household: hhId }, due: st.t, help: true };
  issue(st, { actor: from, verb: 'offer', target: id, args, source: 'help' });
  return st.pawns[id].household === hhId;
}
// ---- the basis `care` of sim/offers (VB-695; plan VB-682, section 4.3): kin care asked and answered, due at once, so that a chain of
// asks is one call. {from (the asker: the holder of the household in need, a child heir too, its kin asking in its name; or a member of
// a dissolved household asking for itself), to (the one asked), gives {household (the household in need; for kind 'home', the asked
// head's), kind, why (goToKin's words, kind 'trust')}}. Kinds: 'guardian' (to, a landless grown relative, comes with its family as the
// ward's guardian), 'join' (to, a relative fit to serve, comes with its family to live and work there: VB-308), 'trust' (to, a kin head,
// takes the people in and holds the farm in trust: goToKin with args.trustee, sim/trust) and 'home' (to, a kin head, takes in `from`
// with the minors it keeps). The one asked answers; a child's yes is not asked (the minors follow). A relative says yes while still fit
// as it was chosen and at enmity (SOCIAL.enemy) with none of the household's grown members; a kin head no only when his household's
// mean hunger is HUNGER.marryBelow or more, or when he is at enmity with the asker and their kin degree is over 2. A no is
// SOCIAL.memories.refusedKin, a yes tookUsIn, held of the one asked by each grown member of the household in need and by its child
// holder (a ward) of youth (sim/ages) or more. ----
const CARE_KINDS = ['guardian', 'join', 'trust', 'home'];
// The household a care or place offer is about, or null when it is gone
const offerHome = (st: State, o: Offer) => {
  const h = o.gives && st.households[o.gives.household];
  return h && !h.dissolved ? h : null;
};
// Whether relative q may come for `kind`, asked as it is chosen (careForOrphan, takeIn) and again as it answers: a guardian free to move;
// one to join fit to serve (unfit null), its home keeping two grown members or holding no fields
const fitToCome = (st: State, q: Pawn, kind: string) => {
  if (kind === 'guardian') return boundWhy(st, q) === null;
  if (unfit(st, q) !== null) return false;
  if (q.household === null) return false; // unfit has said no home already
  const from = st.households[q.household];
  return !from.dissolved && (grown(st, from) - 1 >= 2 || !farmOf(st, from).fields.length);
};
const meanHunger = (st: State, hh: Household) => {
  const ps = hh.members.map((id) => st.pawns[id]).filter((p) => p.alive);
  return ps.length ? ps.reduce((s, p) => s + p.hunger, 0) / ps.length : 0;
};
const enemies = (st: State, a: number, b: number) => opinionOf(st, a, b) <= SOCIAL.enemy;
// Why kin head `head` would refuse pawn `asker`, or null: 'hungry' or 'enemy'
function kinRefusal(st: State, head: number, asker: number) {
  const hh = st.pawns[head].household;
  if (hh !== null && meanHunger(st, st.households[hh]) >= HUNGER.marryBelow) return 'hungry';
  if (enemies(st, head, asker) && kinDegree(st, head, asker) > 2) return 'enemy';
  return null;
}
// Why relative q would refuse to come to household hh for `kind`, or null: 'not free' or 'enemy'
function relativeRefusal(st: State, q: Pawn, hh: Household | null, kind: string) {
  if (!fitToCome(st, q, kind)) return 'not free';
  if (!hh) throw new Error(`there is no household for ${fullName(q)} to come to`);
  return hh.members.some((id) => adult(st, st.pawns[id]) && enemies(st, q.id, id)) ? 'enemy' : null;
}
// Those who hold the memory of the answer to care offer o
function careHolders(st: State, o: Offer) {
  if (o.gives.kind === 'home') {
    const from = o.from;
    return atLeast(st, st.pawns[from], 'youth') ? [from] : [];
  }
  const hh = offerHome(st, o);
  if (!hh) return [];
  return hh.members.filter((id: number) => {
    const p = st.pawns[id];
    return p.alive && (ofAge(st, p) || (id === hh.holder && atLeast(st, p, 'youth')));
  });
}
const careMemory = (st: State, o: Offer, key: string, holders = careHolders(st, o)) => {
  const to = Offers.pawnSide(o.to, 'care');
  if (!st.pawns[to].alive) return;
  for (const id of holders) if (id !== to) remember(st, id, to, key);
};
VB.counter('careRefused', 'Kin care offers answered no (sim/service, the basis care; VB-695)');
function careWhy(st: State, o: Offer) {
  const g = o.gives || {},
    hh = offerHome(st, o),
    q = typeof o.to === 'number' && Number.isInteger(o.to) ? st.pawns[o.to] : null;
  if (!CARE_KINDS.includes(g.kind)) return `there is no kind of care ${JSON.stringify(g.kind)}`;
  if (!hh) return `there is no household ${g.household}`;
  if (!q || !q.alive || q.household === null) return `pawn ${o.to} is not a living pawn with a home`;
  if (g.kind === 'home' || g.kind === 'trust') {
    const at = g.kind === 'home' ? hh : st.households[q.household];
    if (at.holder !== o.to) return `pawn ${o.to} is not the head of a household`;
    if (g.kind === 'home' && st.pawns[o.from].household === hh.id) return `pawn ${o.from} lives there already`;
    return {};
  }
  if (q.household === hh.id) return `pawn ${o.to} lives there already`;
  if (g.kind === 'guardian' && !(hh.holder !== null && !ofAge(st, st.pawns[hh.holder]))) return 'its holder is grown';
  return {};
}
function careWhat(st: State, o: Offer) {
  const hh = offerHome(st, o),
    at = hh ? farmOf(st, hh).name : 'a farm gone',
    by = fullName(st.pawns[o.from]);
  return o.gives.kind === 'guardian'
    ? `the care of ${by} at ${at} as guardian`
    : o.gives.kind === 'join'
      ? `the ask of ${by} at ${at} for kin to come`
      : o.gives.kind === 'trust'
        ? `the ask of ${by} of ${at} to be taken in, the farm held in trust`
        : `the ask of ${by} for a home at ${at}`;
}
// The minors pawn id keeps in its own household: its children and its spouse's under 18 who live with it, holding nothing
const keptMinors = (st: State, id: number) => familyOf(st, id).filter((m) => m !== id && !ofAge(st, st.pawns[m]));
// A yes: the moves, by verbs (move, reasons guardian, care and takenIn; goToKin). True, or why it did not hold.
function careSettle(st: State, o: Offer, hh: Household) {
  const k = o.gives.kind,
    asker = o.from,
    q = st.pawns[Offers.pawnSide(o.to, 'care')];
  if (k === 'trust') {
    const ward = hh.holder !== null && !ofAge(st, st.pawns[hh.holder]) ? hh.holder : null,
      args = { why: o.gives.why || 'needs kin to take it in', ward, trustee: q.household };
    return issue(st, { actor: asker, verb: 'goToKin', target: hh.id, args, source: 'help' });
  }
  if (k === 'home') {
    const p = st.pawns[asker],
      kids = ofAge(st, p) ? keptMinors(st, p.id) : [],
      args = { reason: 'takenIn', ...(kids.length ? { with: kids } : {}) };
    return issue(st, { actor: p.id, verb: 'move', target: hh.id, args, source: 'succession' });
  }
  if (!fitToCome(st, q, k)) return `${fullName(q)} can no longer come`;
  if (q.household === null) throw new Error(`${fullName(q)} has no household to come from`);
  const holder = st.pawns[hh.holder],
    f = farmOf(st, hh),
    from = farmIn(st, st.households[q.household], f.village);
  moveFamily(st, q.id, hh.id, k === 'guardian' ? 'guardian' : 'care');
  if (q.household !== hh.id) return `${fullName(q)} did not move`;
  if (k === 'guardian') {
    setGuardian(st, hh, holder.id);
    personEvent(st, q.id, 'guardian', `Became guardian of ${fullName(holder)} at ${f.name}`, false); // recorded below
    log(
      st,
      `${fullName(q)} moves to ${f.name} as guardian of ${fullName(holder)}, who was left there with no grown kin.`,
      {
        kind: 'guardian',
        pawn: q.id,
        other: holder.id,
        ...atHousehold(st, hh),
      },
    );
    return true;
  }
  const text = `to help ${fullName(holder)}, who was short of food and hands`;
  personEvent(st, q.id, 'moved', `Moved to ${farmIn(st, hh)} ${text}`, false); // recorded below
  log(st, `${fullName(q)} of ${from} moves to ${farmIn(st, hh)} ${text}.`, {
    kind: 'moved',
    pawn: q.id,
    other: holder.id,
    ...atHousehold(st, hh),
  });
  return true;
}
// Care offer o came to nothing. One kept for a played pawn's answer held up the asking for an orphan's household hh, which goes on now;
// one answered as it was made did not: its asker asks the next.
function askNext(st: State, o: Offer, hh: Household) {
  if (o.id !== undefined && (o.gives.kind === 'guardian' || o.gives.kind === 'trust'))
    careForOrphan(st, hh, Offers.pawnSide(o.to, 'care'), o.gives.kind === 'trust');
}
Offers.basis('care', {
  books: 'nothing',
  wait: () => MARRIAGE.offerDays,
  check: careWhy,
  answers: (st: State, o: Offer) => [
    { key: ['home', 'trust'].includes(o.gives.kind) ? 'head' : 'self', by: Offers.pawnSide(o.to, 'care'), yes: null },
  ],
  weigh: (st: State, o: Offer) =>
    ['home', 'trust'].includes(o.gives.kind)
      ? kinRefusal(st, Offers.pawnSide(o.to, 'care'), o.from) === null
      : relativeRefusal(st, st.pawns[Offers.pawnSide(o.to, 'care')], offerHome(st, o), o.gives.kind) === null,
  refused: (st: State, o, no) => {
    VB.count.careRefused++;
    careMemory(st, o, 'refusedKin');
    const hh = offerHome(st, o);
    log(st, `${fullName(st.pawns[no.by])} refused ${careWhat(st, o)}.`, {
      kind: 'offerRefused',
      pawn: no.by,
      other: o.from,
      ...(hh ? atHousehold(st, hh) : {}),
    });
    if (hh) askNext(st, o, hh);
  },
  settle: (st: State, o) => {
    const hh = offerHome(st, o);
    if (!hh) return 'the household is gone';
    const holders = careHolders(st, o), // before the people move
      r = careSettle(st, o, hh);
    if (r === true) careMemory(st, o, 'tookUsIn', holders);
    else askNext(st, o, hh);
    return r;
  },
  subject: (st: State, o: Offer) => (o.gives.kind === 'home' ? o.from : o.gives.kind === 'trust' ? null : o.to),
  what: careWhat,
});
// Pawn `from` makes the care offer of `kind` to pawn `to`, due at once: 'yes', 'no' (or it could not be made) or 'open' (a played pawn
// has yet to answer), read from the state it left
function askCare(st: State, from: number, to: number, kind: string, household: number, why: string | null = null) {
  const r = issue(st, {
    actor: from,
    verb: 'offer',
    target: to,
    args: { basis: 'care', gives: { household, kind, ...(why ? { why } : {}) } },
    source: 'help',
  });
  if (r !== true) return 'no';
  if (st.offers.some((o) => o.basis === 'care' && o.from === from && o.to === to)) return 'open';
  if (kind === 'trust') return trustOf(st, household) ? 'yes' : 'no';
  return st.pawns[kind === 'home' ? from : to].household === household ? 'yes' : 'no';
}
// Household hh's holder goes to kin who hold its farm in trust (goToKin, sim/trust: it asks each kin head in turn, or each after head `after`,
// the basis care, kind trust): 'yes', 'no' or 'open' (a played head has still to answer)
function askTrust(st: State, hh: Household, why: string, ward: number | null = null, after: number | null = null) {
  const args = { why, ...(ward !== null ? { ward } : {}), ...(after !== null ? { after } : {}) };
  if (issue(st, { actor: hh.holder, verb: 'goToKin', target: hh.id, args, source: 'help' }) !== true) return 'no';
  if (trustOf(st, hh.id)) return 'yes';
  return st.offers.some((o) => o.basis === 'care' && o.from === hh.holder && o.gives.household === hh.id)
    ? 'open'
    : 'no';
}
// Why q may not go into service at all, or null: it must be free to move, unmarried and of serving age.
function unfit(st: State, q: Pawn) {
  const bound = boundWhy(st, q);
  if (bound !== null) return bound;
  if (spouseOf(st, q.id) !== null) return 'married';
  return q.age > SERVICE.ages[1] || !ofAge(st, q)
    ? `service is for those of ${SERVICE.ages[0]} to ${SERVICE.ages[1]}`
    : null;
}
// The working hands q's household keeps without it; -1 when it has no household to leave (dissolved, or q alone in it).
function handsLeft(st: State, q: Pawn) {
  if (q.household === null) throw new Error(`pawn ${q.id} has no household to leave`);
  const from = st.households[q.household];
  return from.dissolved || from.members.length < 2
    ? -1
    : hands(st, from) - (atLeast(st, q, 'youth') && !atLeast(st, q, 'old') ? 1 : 0);
}
// Those who would serve now, in demand order: fit (unfit null), and not declining by the player's wish (VB-212).
// One who holds an open offer about its future takes part only in that offer's step (VB-692).
const willServe = (st: State) =>
  landless(st).filter(
    (id) => unfit(st, st.pawns[id]) === null && wishOf(st, id, 'serve') !== false && Offers.askOf(st, id) === null,
  );
// The placement every service rule shares (village first, then the nearest village within a day's walk; VB-090, VB-308, VB-290): the
// walking hours between the greens of households a's and b's villages (sim/routes), 0 in one village, or null beyond SERVICE.hours or
// by no route by land. Ranking by it puts the own village first. One table entry.
const reachHours = (st: State, a: Household, b: Household) => {
  const u = farmOf(st, a).village,
    v = farmOf(st, b).village;
  return withinDay(st, u, v, SERVICE.hours) ? hoursBetween(st, u, v) : null;
};
// The whole rations head owes pawn id in goodwill (sim/relations balance), 0 if none: a worker's credit for hours it gave (VB-704)
const owedTo = (st: State, head: number, id: number) => Math.max(0, Math.floor(-balance(st, head, id)));
// The servant for household hh among `available`, or null: one whose household keeps SERVICE.keepHands working hands without it, from
// hh's village first, then the nearest village within SERVICE.hours walking hours; then the one its head owes most in goodwill, whose
// asking for a place is answered by its credit (VB-704); then the household that keeps the most hands, then the oldest.
function servantFor(st: State, hh: Household, available: number[]) {
  let best: Pawn | null = null,
    bs: number[] | null = null;
  for (const id of available) {
    const q = st.pawns[id];
    if (q.household === hh.id) continue;
    if (q.household === null) throw new Error(`pawn ${id} has no household to leave`);
    const left = handsLeft(st, q);
    if (left < SERVICE.keepHands) continue;
    const d = reachHours(st, st.households[q.household], hh);
    if (d === null) continue;
    const s = [d, -owedTo(st, hh.holder, id), -left, q.born];
    if (!bs || before(s, bs)) {
      best = q;
      bs = s;
    }
  }
  return best;
}
// Hands per field: working hands (members of 14 to 59, not retired) over the farm's fields, at least 1 (VB-090).
// A household under SERVICE.short of them is short of hands (sim/service shortOf, VB-694).
const fieldsOf = (st: State, hh: Household) => Math.max(1, farmOf(st, hh).fields.length);
const handsPerField = (st: State, hh: Household) => hands(st, hh) / fieldsOf(st, hh);
// ---- the servant's wage (VB-637; design.md, Marriage, nursing and growth: The portion; Exchange, Obligations) ----
// A household below its floor (its seed and HELP.floorDays of food: what it keeps back from any gift) could not pay a wage.
const belowFloor = (st: State, hh: Household) => Stores.grainOf(hh) < floorOf(st, hh);
VB.counter(
  'wagesWeighed',
  'Members of the households weighed for a servant who has served a year, owed its wage at the moving round (sim/service, ' +
    'oweWages; VB-637)',
);
// At the moving round's first step, before its offers are answered: each servant who has served a year (in service with its master
// since the round a year back, pawn.servedSince) is owed SERVICE.wage rations by the household it serves, as an obligation of the kind
// `wage`: the creditor the servant, as a sibling's share names a person, the enforcer the master's village. One obligation a servant a
// year. The reckoning then pays them (sim/paying payDues), so that a servant who marries at this round brings its year's wage to the home.
function oweWages(st: State) {
  if (!st.liveHouseholds) throw new Error('st.liveHouseholds is not set');
  for (const hid of st.liveHouseholds) {
    const hh = st.households[hid];
    if (hh.dissolved || hh.farmstead === null) continue;
    VB.count.wagesWeighed += hh.members.length;
    for (const id of hh.members) {
      const p = st.pawns[id];
      if (!p.alive || !p.servant || p.servedSince === null || st.t - p.servedSince < YEAR - (ASK.passes + 1) * DAY)
        continue;
      Obligations.create(st, {
        kind: 'wage',
        debtor: toRef('household', hh.id),
        creditor: toRef('pawn', id),
        owes: { rations: p.wage?.household === hh.id ? p.wage.n : wageOf(st, hh) }, // as agreed (sim/placeterms), or custom's
        enforcer: toRef('village', farmOf(st, hh).village),
      });
      freeDay(st, id); // its contract renewed for the year to come
    }
  }
}
// The rations of wages pawn id is owed by household hh (or by any household), still to deliver.
const wagesOwed = (st: State, id: number, hh: number | null = null) =>
  Obligations.due(st, toRef('pawn', id), 'creditor', 'wage')
    .filter((o: Obligation) => hh === null || o.debtor.id === hh)
    .reduce((n: number, o: Obligation) => n + Obligations.left(o), 0);
// The years of wages household hh owes pawn id: each year's wage by the part of it still to deliver, whatever the wage was (wageOf)
const yearsOwed = (st: State, id: number, hh: number) =>
  Obligations.due(st, toRef('pawn', id), 'creditor', 'wage')
    .filter((o: Obligation) => o.debtor.id === hh)
    .reduce((n: number, o: Obligation) => n + Obligations.left(o) / (o.owes.rations ?? SERVICE.wage), 0);
// The servants whose master owes them more than SERVICE.unpaid years' wages, by id: they leave at the round (they ask for a place
// at it, askPlace; first they go home, unpaidLeave).
function unpaid(st: State) {
  const out = [];
  for (const [id] of Obligations.openShares(st, 'wage')) {
    const p = st.pawns[id];
    if (p.alive && p.servant && p.household !== null && yearsOwed(st, id, p.household) > SERVICE.unpaid + 1e-9)
      out.push(id);
  }
  return out;
}
// The servants of `ids` (unpaid) go home: to the household of a living parent, if it will have them (the move's yes), the reason
// 'home'. Returns those with no home to go to, who ask for a place with another master (askPlace, at the round).
function unpaidLeave(st: State, ids: number[]) {
  const left = [];
  for (const id of ids) {
    const p = st.pawns[id];
    if (p.household === null) throw new Error(`pawn ${id} has no household to go home from`);
    const master = st.households[p.household],
      owed = wagesOwed(st, id, master.id);
    const homes = [p.father, p.mother]
      .filter((q): q is number => q !== null && st.pawns[q].alive && st.pawns[q].household !== null)
      .map((q) => st.pawns[q].household)
      .filter(
        (h, k, all): h is number =>
          h !== null && h !== master.id && !st.households[h].dissolved && all.indexOf(h) === k,
      );
    const text = (h: number) =>
      `Went home to ${farmIn(st, st.households[h])}: ${farmIn(st, master)} owed ${owed} rations of wages`;
    const went = homes.some(
      (h) =>
        issue(st, {
          actor: id,
          verb: 'move',
          target: h,
          args: { reason: 'home', text: text(h) },
          source: 'round',
        }) === true,
    );
    if (!went) left.push(id);
  }
  return left;
}

// ---- taken in before it starves (VB-308; design.md, Households short of people) ----
// A household of at most one grown member, with fields, whose seasonal ask for food fell short (sim/help's shareFood names it, the same
// day) is taken in at once. Kin first: the holder's nearest relative among the landless (kinship over 0, then the oldest, as a guardian is chosen),
// fit to come (fitToCome, `join`), from the village or within SERVICE.hours walking hours, moves in as a member with the minor children who
// live with them. Else a servant, as servantFor chooses for this
// household, through the `serve` command. People come to the farm: its owner, holder and fields are unchanged. With nobody to come, its
// people go to kin who hold the farm in trust (trusteeFor, sim/trust; VB-309), else nothing happens. Only a household named searches:
// the landless once with a kinship memo, then the servants' list, then its kin households.
const grown = (st: State, hh: Household) => hh.members.filter((id) => adult(st, st.pawns[id])).length;
VB.counter(
  'takeInWeighed',
  'The landless weighed for a household short of people whose ask for food fell short, as kin and then as servants ' +
    '(sim/service, takeIn; VB-308)',
);
function takeIn(st: State, ids: number[]) {
  let available: number[] | null = null;
  for (const id of ids) {
    const hh = st.households[id];
    // a farm held in trust since it was named (careForOrphans the same day: VB-1224) has its people with kin, who work it
    if (hh.dissolved || hh.holder === null || !farmOf(st, hh).fields.length || grown(st, hh) > 1 || trustOf(st, hh.id))
      continue;
    const holder = st.pawns[hh.holder],
      memo = new Map(),
      kin = [];
    for (const qid of landless(st)) {
      VB.count.takeInWeighed++;
      const q = st.pawns[qid];
      if (q.household === null || q.household === hh.id || !fitToCome(st, q, 'join')) continue;
      const k = kinship(st, holder.id, qid, memo);
      if (k <= 0) continue;
      const from = st.households[q.household];
      if (reachHours(st, from, hh) === null) continue;
      kin.push([k, q.born, qid]);
    }
    // the holder asks each in turn (the basis care, due at once: VB-695), nearest kin first, then the oldest
    kin.sort((x, y) => y[0] - x[0] || x[1] - y[1] || x[2] - y[2]);
    let r = 'no';
    for (const [, , qid] of kin) if ((r = askCare(st, holder.id, qid, 'join', hh.id)) !== 'no') break;
    if (r === 'no') {
      if (!available) available = willServe(st);
      VB.count.takeInWeighed += available.length;
      const s = servantFor(st, hh, available);
      if (s && offerPlace(st, hh.holder, s.id, hh.id)) available = available.filter((x) => x !== s.id);
      else if (askTrust(st, hh, 'was short of food and hands, with nobody to come') === 'no') continue;
    }
    refreshRoles(st);
    st.visualDirty = true;
  }
}
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    placePromised: { servant: number; household: number };
  }
}
// ---- service offered and taken (VB-694; plan VB-682, sections 3 and 4.2; merged back from sim/places, Kim 13 Dec 2026, Principle 16:
// it used 6 functions of this module that nothing else did): the basis `place` of sim/offers; a head short of hands offers a place on
// his own day, an adult whose best open rung is Service asks one; each answers by its own judgement at the moving round, which makes
// the move, reason service (serve) ----

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/service', {
  leftRefused: { group: 'marriage', personal: true }, // left home for service after a head refused the one it courts (VB-036)
});

const { answerOpinion } = Offers;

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

// the adult of a place offer (one saved before VB-694 was the head's, to the adult)
const servantOf = (o: Offer): number =>
  o.servant !== undefined && Number.isInteger(o.servant) ? o.servant : Offers.pawnSide(o.to, 'place');
function placeWhy(st: State, o: Offer, c?: { args?: Pick<Offer, 'anyHands' | 'help' | 'terms'> | null }) {
  const hh = offerHome(st, o);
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
  const out: Pick<Offer, 'servant' | 'home' | 'anyHands' | 'help' | 'terms'> = { servant: id, home: q.household };
  if (c && c.args && c.args.anyHands === true) out.anyHands = true;
  if (c && c.args && c.args.help === true) out.help = true;
  if (c?.args?.terms !== undefined) {
    const why =
      o.from !== hh.holder
        ? 'the head names the terms of a place'
        : PlaceTerms.termsWhy(st, c.args.terms, hh, st.households[q.household]);
    if (why) return why;
    if (st.offers.some((x) => x.basis === 'place' && x.from === hh.holder && servantOf(x) === id))
      return `pawn ${id} has your offer already`;
    out.terms = c.args.terms;
  } else if (id === o.from && hh.holder !== null && played(st, hh.holder))
    out.terms = { wage: wageOf(st, hh), lots: {} }; // it asks a played head: custom's wage, open to bargain
  return out;
}
// What the adult of place offer o reads as it weighs the terms (sim/placeterms)
const placeRead = (st: State, q: Pawn, hh: Household) => ({
  home: leavesShort(st, q),
  hunger: q.household !== null && meanHunger(st, hh) > meanHunger(st, st.households[q.household]),
  liking: hh.holder === null ? 0 : answerOpinion(st, q.id, hh.holder),
});
// Why the adult of place offer o says no, or null (plan, 4.2): it is not fit or wishes no service ('unfit'); a parent lives there
// ('parent'); it is at enmity with the head ('enemy'); its home would be left short of hands without it ('home', its own judgement
// that it is needed; not for o.anyHands); the master's household is hungrier than its own ('hunger'). Where terms are named (a played
// head's: sim/placeterms) these two raise the wage it asks instead, and it says no to too little ('wage').
function placeNo(st: State, o: Offer) {
  const q = st.pawns[servantOf(o)],
    hh = offerHome(st, o);
  if (!hh || !q.alive || q.household === null || unfit(st, q) !== null || wishOf(st, q.id, 'serve') === false)
    return 'unfit';
  if (parentIn(st, q, hh)) return 'parent';
  if (answerOpinion(st, q.id, hh.holder) <= SOCIAL.enemy) return 'enemy';
  if (o.terms) return handsLeft(st, q) < 0 ? 'home' : PlaceTerms.takes(o.terms, placeRead(st, q, hh)) ? null : 'wage';
  if (o.help) return null; // help for a household short of food and hands (takeIn): it comes as a relative would
  if (!o.anyHands && leavesShort(st, q)) return 'home';
  if (meanHunger(st, hh) > meanHunger(st, st.households[q.household])) return 'hunger';
  return null;
}
VB.counter('placeRefused', 'Place offers refused, by either side (sim/service, VB-694)');
VB.counter('placeNoEnemy', 'Place offers the adult refused at enmity with the head (sim/service, VB-694)');
VB.counter(
  'placeNoHome',
  'Place offers the adult refused, its home left short of hands without it (sim/service, VB-694)',
);
VB.counter('placeNoHunger', 'Place offers the adult refused, the master hungrier than its home (sim/service, VB-694)');
VB.counter('placeSettled', 'Place offers said yes to: a move into service (sim/service, VB-694)');
const placeWhat = (st: State, o: Offer) =>
  `a place in service at ${farmOf(st, st.households[o.gives.household]).name} for ${fullName(st.pawns[servantOf(o)])}`;
// The one asked has the terms too low: it names what it would take, and the head answers that; true where it waits for a played one
function placeHaggle(st: State, o: Offer) {
  const hh = offerHome(st, o),
    a = o.answers.find((x) => x.key === 'self');
  if (!hh || !o.terms || !a || a.yes !== null || played(st, a.by) || (o.rounds || 0) >= PlaceTerms.PLACE.rounds)
    return false;
  if (hh.holder === null || !played(st, hh.holder) || placeNo(st, o) !== 'wage') return false;
  o.rounds = (o.rounds || 0) + 1;
  Offers.restate(o, PlaceTerms.counter(o.terms, placeRead(st, st.pawns[a.by], hh)), a.by, 'head');
  return true;
}
Offers.basis('place', {
  books: 'nothing',
  proposal: true, // a played head's or adult's answer is waited for, and its no holds a while
  wait: () => MARRIAGE.offerDays,
  check: placeWhy,
  answers: (st: State, o) => {
    const asks = moveWhy(st, servantOf(o), o.gives.household, 'service');
    if (typeof asks === 'string') throw new Error(`service answers: ${asks}`); // placeWhy let it through
    // who names the terms stands by them
    return asks.map((a) => ({ key: a.key, by: a.by, yes: o.terms && o.from === a.by ? true : null }));
  },
  haggle: placeHaggle,
  bargain: {
    why: (st: State, o, id, t) => {
      const hh = offerHome(st, o),
        q = st.pawns[servantOf(o)];
      if (!o.terms || !hh) return `offer ${o.id} has no terms to bargain over`;
      if (hh.holder !== id) return 'the head names the terms of a place';
      return PlaceTerms.termsWhy(st, t, hh, q.household === null ? null : st.households[q.household]);
    },
    run: (st: State, o, id, t) => {
      Offers.restate(o, t, id, 'self');
      Offers.reopen(st, o, PlaceTerms.PLACE.reply * DAY);
    },
  },
  weigh: (st: State, o, a) => {
    if (a.key === 'self') return placeNo(st, o) === null;
    const hh = offerHome(st, o);
    return !!hh && (o.help || shortOf(st, hh)) && answerOpinion(st, a.by, servantOf(o)) > SOCIAL.enemy;
  },
  settle: (st: State, o) => {
    const hh = offerHome(st, o);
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
      const q = st.pawns[servantOf(o)],
        t: PlaceTerms.PlaceTerms | undefined = o.terms,
        short = t && q.household !== null ? PlaceTerms.give(st, t, hh, st.households[q.household], q.id) : null;
      if (short) return short;
      promise(st, {
        servant: q.id,
        household: hh.id,
        since: st.t,
        ...(o.anyHands ? { anyHands: true } : {}),
        ...(t ? { wage: t.wage } : {}),
      });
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
    if (o.from !== no.by && st.pawns[o.from].alive && st.pawns[no.by].alive)
      remember(st, o.from, no.by, 'refusedPlace');
    const hh = offerHome(st, o);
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
  PlaceTerms.agree(q, hh, e.wage);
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
    hh = offerHome(st, o),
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
  if (farmOf(st, hh).fields.length > 0 && (handsPerField(st, hh) < SERVICE.short || wantsServant(st, hh))) return true;
  return lateFarm(st, hh) > 0 && Stores.grainOf(hh) > floorOf(st, hh) + AMBITIOUS.means * yearlyRations(st, hh);
}
// The years the farm a household builds for a child is late (Kim, 13 Dec 2026: a farm for each child, planned ahead of its marriage): with
// its own plot project under way for a member (sim/projects: the plot's intended), the years that member is past AMBITIOUS.age, from a
// part of a year (at that age) to AMBITIOUS.most; 0 with no such project.
function lateFarm(st: State, hh: Household) {
  const plan = Projects.ownOf(st, hh.id),
    id = plan && plan.what === 'plot' ? plan.intended : undefined;
  if (id === undefined || id === null) return 0;
  const p = st.pawns[id];
  return !p.alive || p.age < AMBITIOUS.age ? 0 : Math.min(AMBITIOUS.most, p.age - AMBITIOUS.age + 1);
}
// A year's wage household hh owes a servant: SERVICE.wage, more for an ambitious head whose farm for a child is late (AMBITIOUS)
const wageOf = (st: State, hh: Household) => {
  const late = lateFarm(st, hh);
  if (late <= 0 || hh.holder === null) return SERVICE.wage;
  return Math.round(SERVICE.wage * (1 + AMBITIOUS.pay * Traits.of(st, hh.holder, 'ambition') + AMBITIOUS.late * late));
};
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
  'Adults weighed by a short head for a place, and households weighed by an adult who asks for one (sim/service, VB-694)',
);
VB.counter('placeMade', 'Place offers made: by a short head, or asked by an adult (sim/service, VB-694)');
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
export {
  SERVICE,
  careForOrphans,
  takeIn,
  hands,
  meanHunger,
  reachHours,
  handsLeft,
  handsPerField,
  unfit,
  oweWages,
  wagesOwed,
  unpaid,
  unpaidLeave,
  shortOf,
  serviceShut,
  headPlace,
  askPlace,
  placeAll,
  placeKey,
  servantOf,
  placeNo,
  placeRead,
  placeReach,
  parentIn,
  promisedOf,
  takePlace,
  dropPlace,
};
