// @sys sim/fostering [social]: the Decision "Send … to …" (send; design 04, Sent away to be raised; docs/plans/VB-2249.md; Kim, 25 Dec
//   2026): a head sends a child of its own, of 7 to 13, to live in another house within a day's walk, to be raised there or to learn a
//   craft from its best hand. The other head is asked (the basis `foster` of sim/offers) and the child is not. It lives there as one of the
//   house: it takes its values from those who raise it, by the years (sim/traits), and learns at the best hand's side (sim/skills). A
//   teacher is paid by the year; for upbringing nothing is. It keeps its place in its parents' line (sim/heirranking), and comes home at
//   14, a pupil at 18 (Kim, 25 Dec 2026), or sooner: called home (the Decision callHome), its house hungry, the two heads enemies, its
//   teacher unpaid for a year.
import type { State, Household, Offer } from '../types.ts';
import * as VB from '../vb.ts';
import { YEAR, YEAR_DAYS, MARRIAGE, HUNGER } from './rules.ts';
import { on } from './events.ts';
import { issue } from './commands.ts';
import { SOCIAL } from './ties.ts';
import { opinionOf, remember } from './relations.ts';
import { declareDecision, type Effect, type Prereq } from './decisions.ts';
import * as Offers from './offers.ts';
import * as Obligations from './obligations.ts';
import * as Traits from './traits.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { SKILLS, level, craftTrait, taughtBy, wordOf } from './skills.ts';
import { payable } from './spare.ts';
import { trustOf, trustOfHolder } from './ownership.ts';
import { toRef } from './party.ts';
import { AGES, ageOf, ofAge, stage } from './ages.ts';
import { SERVICE, hands, meanHunger, reachHours, wagesOwed } from './service.ts';
import { away, fosterOf, sent, dropped, type Fosterling } from './fosterlings.ts';
import { atHousehold, childrenOf, fullName, headedBy, householdsIn, log, personEvent } from './records.ts';

// @reads st.fosters: this module's own rules; the record stands apart only so that the line and the crafts may ask it without these rules

M_sim_eventkinds.eventKinds('sim/fostering', {
  sentAway: { group: 'life', personal: true }, // a child sent to another house, to be raised or taught
  cameHome: { group: 'life', personal: true }, // and home again
});
Object.assign(SOCIAL.memories, {
  // between the two heads, as the child is sent: of the one who takes it in, and of the one who trusts it with a child
  tookMyChild: { label: 'Took my child in', v: 0.15, cap: 0.3, days: 5 * YEAR_DAYS },
  trustedMe: { label: 'Trusted me with a child', v: 0.1, cap: 0.2, days: 5 * YEAR_DAYS },
  // between the child and the head who raised it, once it has lived there a year (FOSTER.known)
  raisedMe: { label: 'Raised me', v: 0.3, cap: 0.3, days: 10 * YEAR_DAYS },
  raisedThem: { label: 'Grew up in my house', v: 0.3, cap: 0.3, days: 10 * YEAR_DAYS },
});
// @tunable FOSTER (Proposed, starting values): most: the houses put before a head for a child; better: how much better a hand must be than
//   the best of the child's own house to be a teacher worth going to (0 to 1, the crafts' scale); pay: the rations of grain a teacher is
//   paid for a year, what a servant earns in one; known: the game hours after which the child and its raiser remember each other;
//   ill: the opinion of the asker below which a head takes in no child of its;
//   mark: how much more or less of a value a house must have for the page to say so; hours: the hours a year a pupil is reckoned to learn
//   beside its teacher, when the page says what it could come home with (measured, 60 to 126 at a craft worked in earnest: VB-2249).
const FOSTER = { most: 4, better: 0.15, pay: SERVICE.wage, known: YEAR, ill: -0.1, mark: 0.1, hours: 60 };
// @tunable SENDING (Proposed, starting values): how a head not played weighs sending a child (taken from DECIDE.take, 0.5): base, plus
//   learn times what there is to learn (the teacher's lead over the child's own house, times 0.5 to 1.5 by the child's gift), plus values
//   times how much more the other house has of the values the head holds dear, plus hunger times the hunger of its own house, plus
//   opinion times what it thinks of the other head; less last where no other child of its own would be left at home.
const SENDING = { base: -0.05, learn: 0.5, values: 2, hunger: 0.4, opinion: 0.2, last: 0.25 };

type Sending = { to: number; house: number; craft: string | null };
const standing = (st: State, id: number): Household | null => {
  const hh = Number.isInteger(id) ? st.households[id] : null;
  return hh && !hh.dissolved && hh.holder !== null && hh.farmstead !== null && !trustOf(st, id) ? hh : null;
};
const farmName = (st: State, hh: Household) => st.farmsteads[hh.farmstead].name;
// The best grown hand of household hh at a craft, and its level: {id, level}, id null where none knows it.
function bestAt(st: State, hh: Household, craft: string) {
  let id: number | null = null,
    top = 0;
  for (const q of hh.members) {
    if (!ofAge(st, st.pawns[q])) continue;
    const l = level(st, q, craft);
    if (l > top) [id, top] = [q, l];
  }
  return { id, level: top };
}
// The children head id could send: its own, of its house, from 7 to 13; not one whose own farm the house holds in trust, who lives with
// its trustee until it goes back (sim/trust).
const sendable = (st: State, id: number, hh: Household) =>
  childrenOf(st, id).filter((c) => {
    const p = st.pawns[c];
    return p.alive && p.household === hh.id && stage(st, p) === 'child' && !trustOfHolder(st, c);
  });
// How much more house b has than house a of the values head id holds dear: the values' difference, each weighed by the head's own (0 to 1).
function dearer(st: State, id: number, a: Household, b: Household, child: number) {
  const mine = Traits.valuesOf(st, Traits.raisersIn(st, a, child)),
    theirs = Traits.valuesOf(st, Traits.raisersIn(st, b, child));
  if (!mine || !theirs) return 0;
  let sum = 0,
    own = 0;
  Traits.VALUES.forEach((k, i) => {
    const w = Traits.of(st, id, k);
    sum += w * (theirs[i] - mine[i]);
    own += w;
  });
  return own > 0 ? sum / own : 0;
}
// The values a child grows toward in house b rather than in its own, a: those of b's raisers that differ from its own raisers' by FOSTER.mark.
function marksOf(st: State, a: Household, b: Household, child: number) {
  const mine = Traits.valuesOf(st, Traits.raisersIn(st, a, child)),
    theirs = Traits.valuesOf(st, Traits.raisersIn(st, b, child));
  if (!mine || !theirs) return [];
  return Traits.VALUES.flatMap((trait, i) => {
    const d = theirs[i] - mine[i];
    return Math.abs(d) < FOSTER.mark ? [] : [{ trait, high: d > 0, word: `${d > 0 ? 'more' : 'less'} ${trait}` }];
  });
}
// The word for a child's level at a craft if it stays with teacher t until 18: FOSTER.hours a year beside it, at about a child's rate.
const comes = (st: State, child: number, t: { level: number }, craft: string) =>
  wordOf(taughtBy(st, child, craft, FOSTER.hours, Math.max(0, AGES.adult - ageOf(st, st.pawns[child])), t.level));
VB.counter('fosterHouses', 'Houses read as a place to send a child to (sim/fostering, VB-2258)');
// The houses within a day's walk by land (SERVICE.hours) that could take a child of household hh.
function housesNear(st: State, hh: Household) {
  const out: Household[] = [];
  for (const v of st.villages)
    for (const o of householdsIn(st, v)) {
      if (o.id === hh.id || !standing(st, o.id) || !ofAge(st, st.pawns[o.holder])) continue;
      if (reachHours(st, hh, o) === null) break; // one village, one distance
      VB.count.fosterHouses++;
      out.push(o);
    }
  return out;
}
// The places put before head id for each child it could send, at most FOSTER.most a child: the best teacher near of each craft that its own
// house does not teach as well, those with most to teach the child first; then the houses that have most of the values the head holds
// dear, more than its own. Among equals the head it thinks more of.
function placesFor(st: State, id: number): Sending[] {
  const hh = headedBy(st, id)!,
    kids = sendable(st, id, hh),
    pays = payable(st, hh) >= FOSTER.pay;
  if (!kids.length) return [];
  const near = housesNear(st, hh).sort(
      (a, b) => opinionOf(st, id, b.holder) - opinionOf(st, id, a.holder) || a.id - b.id,
    ),
    teachers: { craft: string; house: number; lead: number }[] = [];
  for (const craft of SKILLS.crafts) {
    const own = bestAt(st, hh, craft).level;
    let top = null as { craft: string; house: number; lead: number } | null;
    for (const o of near) {
      const lead = bestAt(st, o, craft).level - own;
      if (lead >= FOSTER.better && (!top || lead > top.lead)) top = { craft, house: o.id, lead };
    }
    if (top) teachers.push(top);
  }
  return kids.flatMap((to) => {
    const learns = teachers
        .map((t) => ({ to, house: t.house, craft: t.craft as string | null, w: t.lead * giftFor(st, to, t.craft) }))
        .sort((a, b) => b.w - a.w)
        .slice(0, FOSTER.most - 1),
      raises = near
        .filter((o) => !pays || !learns.some((x) => x.house === o.id)) // it is raised where it is taught
        .map((o) => ({ to, house: o.id, craft: null as string | null, w: dearer(st, id, hh, o, to) }))
        .filter((x) => x.w > 0)
        .sort((a, b) => b.w - a.w)
        .slice(0, FOSTER.most - learns.length);
    return [...learns, ...raises].map(({ to, house, craft }) => ({ to, house, craft }));
  });
}
// What a child's gift makes of teaching: 0.5 to 1.5 by the trait the craft is learnt by.
const giftFor = (st: State, child: number, craft: string) => 0.5 + Traits.of(st, child, craftTrait(craft));
const one = (k: string, sort: Prereq['sort'], have: number, need = 1, unit = ''): Prereq => ({
  k,
  sort,
  have,
  need,
  unit,
  met: have >= need,
});
// What sending asks for: a child of its own, of 7 to 13, at home; no offer about it open; a house in reach, with a better hand at the craft
// where it goes to learn one; and there, a year's pay in grain above what the house must keep.
function needs(st: State, id: number, a: Sending): Prereq[] {
  const hh = headedBy(st, id),
    o = standing(st, a.house),
    mine = !!hh && sendable(st, id, hh).includes(a.to),
    near = !!hh && !!o && o.id !== hh.id && reachHours(st, hh, o) !== null,
    out = [
      one('a child of 7 to 13 at home', 'position', mine ? 1 : 0),
      one('nothing asked for it already', 'social', mine && Offers.askOf(st, a.to) === null ? 1 : 0),
    ];
  if (a.craft === null) return [...out, one('a house within a day', 'place', near ? 1 : 0)];
  const better =
    near &&
    bestAt(st, o!, a.craft).level - bestAt(st, hh!, a.craft).level >= FOSTER.better &&
    SKILLS.crafts.some((c) => c === a.craft);
  return [
    ...out,
    one('a better hand within a day', 'place', better ? 1 : 0),
    one("a year's pay", 'material', hh ? payable(st, hh) : 0, FOSTER.pay, 'grain'),
  ];
}
// Why the head of house o would not take in a child of head `by`: its table is hungry, it has as many children of others as it has hands, or
// it thinks ill of the one who asks.
function houseNo(st: State, o: Household, by: number): 'hungry' | 'full' | 'ill' | null {
  if (meanHunger(st, o) >= HUNGER.marryBelow) return 'hungry';
  if (away(st).filter((e) => e.house === o.id).length >= hands(st, o)) return 'full';
  return Offers.answerOpinion(st, o.holder, by) < FOSTER.ill ? 'ill' : null;
}

// ---- the basis `foster` of sim/offers: the head who sends, to the head asked; gives {household (the house asked), child, craft} ----
VB.counter('childrenSent', 'Children sent to another house, to be raised or taught (sim/fostering)');
VB.counter('pupilsSent', 'Of them, those sent to learn a craft (sim/fostering)');
const asSending = (o: { gives: any }): Sending => ({
  to: o.gives.child,
  house: o.gives.household,
  craft: o.gives.craft,
});
const aimOf = (craft: string | null) => (craft === null ? 'to be raised' : `to learn ${craft}`);
Offers.basis('foster', {
  books: 'nothing',
  proposal: true,
  wait: () => MARRIAGE.offerDays,
  check: (st, o) => {
    const a = o.gives ? asSending(o) : null;
    if (!a || !headedBy(st, o.from)) return `pawn ${o.from} is not a head with a child to send`;
    const unmet = needs(st, o.from, a).filter((x) => !x.met);
    if (unmet.length) return `not yet: ${unmet.map((x) => x.k).join(', ')}`;
    return st.households[a.house].holder === o.to ? {} : `pawn ${o.to} is not the head of household ${a.house}`;
  },
  answers: (_st, o) => [{ key: 'head', by: Offers.pawnSide(o.to, 'foster'), yes: null }],
  weigh: (st, o) => {
    const hh = standing(st, o.gives.household);
    return !!hh && houseNo(st, hh, o.from) === null;
  },
  settle: (st, o) => {
    const by = o.from,
      a = asSending(o);
    if (!headedBy(st, by)) return 'the one who asked is no head now';
    const unmet = needs(st, by, a).filter((x) => !x.met && x.k !== 'nothing asked for it already');
    return unmet.length ? `there is no longer ${unmet[0].k}` : send(st, by, a);
  },
  subject: (_st, o) => o.gives.child,
  where: (st, o) => st.farmsteads[st.households[o.gives.household].farmstead].village,
  what: (st, o) =>
    `the place of ${fullName(st.pawns[o.gives.child])} at ${farmName(st, st.households[o.gives.household])}, ${aimOf(o.gives.craft)}`,
});
// Head `by` sends the child: it moves in as one of the house. True, or why not.
function send(st: State, by: number, a: Sending): true | string {
  const home = headedBy(st, by)!,
    o = st.households[a.house],
    aim = aimOf(a.craft),
    r = issue(st, {
      actor: a.to,
      verb: 'move',
      target: o.id,
      args: { reason: 'foster', text: `Went to ${farmName(st, o)}, ${aim}` },
      source: 'pawn',
    });
  if (r !== true) return String(r);
  const teacher = a.craft === null ? null : bestAt(st, o, a.craft).id;
  sent(st, { child: a.to, home: home.id, by, house: o.id, craft: a.craft, teacher, since: st.t, paid: st.t });
  VB.count.childrenSent++;
  if (a.craft !== null) {
    VB.count.pupilsSent++;
  }
  remember(st, by, o.holder, 'tookMyChild');
  remember(st, o.holder, by, 'trustedMe');
  log(st, `${fullName(st.pawns[by])} sends ${fullName(st.pawns[a.to])} to ${farmName(st, o)}, ${aim}.`, {
    kind: 'sentAway',
    pawn: a.to,
    other: by,
    ...atHousehold(st, o),
  });
  return true;
}

// ---- the teacher's pay ----
VB.counter('teachingOwed', "Rations of teachers' pay laid as owed (sim/fostering)");
// The rations still to lay of the pay of child e's teacher: by the time since it was last laid, or (`whole`) for all of the year of its stay
// now begun.
function payLeft(st: State, e: Fosterling, whole = false) {
  const laid = (e.paid - e.since) / YEAR,
    stay = (st.t - e.since) / YEAR;
  return Math.round(FOSTER.pay * ((whole ? Math.max(1, Math.ceil(stay)) : stay) - laid));
}
// That pay is owed as a wage (sim/paying) by the house the child would go home to.
function owePay(st: State, e: Fosterling, whole = false) {
  const home = homeNow(st, e),
    rations = payLeft(st, e, whole);
  if (e.teacher === null || !st.pawns[e.teacher].alive || !home || rations < 1) return;
  VB.count.teachingOwed += rations;
  Obligations.create(st, {
    kind: 'wage',
    debtor: toRef('household', home.id),
    creditor: toRef('pawn', e.teacher),
    owes: { rations },
    enforcer: toRef('village', st.farmsteads[home.farmstead].village),
  });
}
// At the year's reckoning (sim/reckoning), before it is paid: a teacher still owed a year's pay from the last sends the child home; the
// others are owed for the time since.
function oweTeachers(st: State) {
  for (const e of [...away(st)]) {
    const home = homeNow(st, e);
    if (e.teacher === null || !home || !teaches(st, e)) continue;
    // what one house owes one teacher is for all its children there
    const there = away(st).filter((x) => x.teacher === e.teacher && homeNow(st, x)?.id === home.id).length,
      unpaid = wagesOwed(st, e.teacher, home.id) >= FOSTER.pay * there;
    if (unpaid && comeHome(st, e, 'its teaching unpaid')) continue;
    owePay(st, e);
    sent(st, { ...e, paid: st.t });
  }
}

// ---- home again ----
// The house child e goes home to: the one its parent who sent it lives in now, else its other parent's, else the one it left; or null.
function homeNow(st: State, e: Fosterling): Household | null {
  const p = st.pawns[e.child],
    parents = [e.by, p.father, p.mother].filter((q): q is number => q !== null && st.pawns[q].alive);
  for (const h of [...parents.map((q) => st.pawns[q].household), e.home]) {
    const hh = h === null ? null : standing(st, h);
    if (hh && hh.id !== e.house) return hh;
  }
  return null;
}
VB.counter('childrenHome', 'Children home from another house (sim/fostering)');
// Child e comes home, `why` told; `whole`: its teacher is owed all of the year begun. False where it has no home to go to, or cannot: it stays.
function comeHome(st: State, e: Fosterling, why: string, whole = false): boolean {
  const to = homeNow(st, e),
    from = st.households[e.house],
    child = fullName(st.pawns[e.child]);
  if (!to) return false;
  dropped(st, e.child);
  const words = `Came home from ${farmName(st, from)}: ${why}`,
    r = issue(st, {
      actor: e.child,
      verb: 'move',
      target: to.id,
      args: { reason: 'home', text: words },
      source: 'pawn',
    });
  if (r !== true) {
    sent(st, e);
    return false;
  }
  VB.count.childrenHome++;
  owePay(st, e, whole);
  if (st.t - e.since >= FOSTER.known && from.holder !== null && st.pawns[from.holder].alive) {
    remember(st, e.child, from.holder, 'raisedMe');
    remember(st, from.holder, e.child, 'raisedThem');
  }
  log(st, `${child} comes home to ${farmName(st, to)} from ${farmName(st, from)}: ${why}.`, {
    kind: 'cameHome',
    pawn: e.child,
    other: to.holder,
    ...atHousehold(st, to),
  });
  return true;
}
// Whether the teacher of pupil e still lives in the house with it.
const teaches = (st: State, e: Fosterling) =>
  e.teacher !== null && st.pawns[e.teacher].alive && st.pawns[e.teacher].household === e.house;
// Whether pupil e still has its teacher, and something to learn from it.
const taught = (st: State, e: Fosterling) =>
  teaches(st, e) && level(st, e.teacher!, e.craft!) > level(st, e.child, e.craft!);
// Why child e comes home today, or null: of age, or 14 and no pupil; its teacher gone; the two heads enemies; its house hungry, and its home less so.
function homeWhy(st: State, e: Fosterling): string | null {
  const age = ageOf(st, st.pawns[e.child]),
    o = st.households[e.house],
    to = homeNow(st, e);
  if (age >= AGES.adult) return 'grown';
  if (age >= AGES.youth && !taught(st, e)) return e.craft === null ? 'raised' : 'its teaching done';
  if (!to) return null;
  if (e.teacher !== null && !teaches(st, e)) return 'its teacher gone';
  if (opinionOf(st, o.holder, to.holder) <= SOCIAL.enemy || opinionOf(st, to.holder, o.holder) <= SOCIAL.enemy)
    return 'the houses fell out';
  const hunger = meanHunger(st, o);
  return hunger >= HUNGER.marryBelow && hunger > meanHunger(st, to) ? 'hunger there' : null;
}
VB.counter('fosterWalk', 'Children away read each day, for their coming home (sim/fostering)');
function fosterDay(st: State) {
  for (const e of [...away(st)]) {
    VB.count.fosterWalk++;
    if (st.pawns[e.by].alive && st.pawns[e.by].household === e.house) {
      dropped(st, e.child); // its parent lives there too now: it is at home
      continue;
    }
    const why = homeWhy(st, e);
    if (why === null) continue;
    if (!comeHome(st, e, why) && ageOf(st, st.pawns[e.child]) >= AGES.adult) dropped(st, e.child); // grown, with no home: one of that house now
  }
}
// A child away who moves by another act (it inherits, its house breaks up, kin take it in) is away no more; what its teacher earned is owed.
on('rehoused', 'sim/fostering', (st: State, d) => {
  const e = fosterOf(st, d.a.id);
  if (!e || d.hh.id === e.house) return;
  dropped(st, e.child);
  owePay(st, e);
});
on('died', 'sim/fostering', (st: State, { pawn }) => {
  const e = fosterOf(st, pawn);
  if (!e) return;
  dropped(st, e.child);
  owePay(st, e);
});

// ---- the Decisions ----
declareDecision('send', {
  label: 'Send a child away',
  icon: 'people',
  standing: true,
  title: (st, _id, a: any) =>
    `Send ${st.pawns[a.to].given} to ${fullName(st.pawns[st.households[a.house].holder])}, ${aimOf(a.craft)}`,
  who: (st, id) => {
    const hh = headedBy(st, id);
    return !!hh && hh.farmstead !== null && sendable(st, id, hh).length > 0;
  },
  options: (st, id) => placesFor(st, id),
  prereqs: (st, id, a: any) => needs(st, id, a),
  preview: (st, id, a: any) => {
    const o = standing(st, a.house),
      hh = headedBy(st, id);
    if (!o || !hh || !st.pawns[a.to]) return null;
    const E: Effect[] = [{ k: 'raised', pawn: a.to, by: o.holder, until: AGES.youth, marks: marksOf(st, hh, o, a.to) }];
    if (a.craft === null) return E;
    const t = bestAt(st, o, a.craft);
    if (t.id === null) return null;
    E.unshift({
      k: 'taught',
      pawn: a.to,
      by: t.id,
      craft: a.craft,
      until: AGES.adult,
      word: comes(st, a.to, t, a.craft),
    });
    E.push({ k: 'pays', pawn: t.id, n: FOSTER.pay, good: 'grain' });
    return E;
  },
  // a head not played, by its own judgement (SENDING); it does not ask where it knows the answer, unless a player gives it
  weigh: (st, id, a: any) => {
    const hh = headedBy(st, id)!,
      o = st.households[a.house],
      S = SENDING;
    if (!st.pawns[o.holder].control && houseNo(st, o, id) !== null) return 0;
    const lead = a.craft === null ? 0 : bestAt(st, o, a.craft).level - bestAt(st, hh, a.craft).level,
      learn = a.craft === null ? 0 : lead * giftFor(st, a.to, a.craft),
      left = childrenOf(st, id).some((c) => c !== a.to && st.pawns[c].alive && st.pawns[c].household === hh.id);
    return (
      S.base +
      S.learn * learn +
      S.values * dearer(st, id, hh, o, a.to) +
      S.hunger * meanHunger(st, hh) +
      S.opinion * opinionOf(st, id, o.holder) -
      (left ? 0 : S.last)
    );
  },
  take: (st, id, a: any) => {
    const o = st.households[a.house],
      child = fullName(st.pawns[a.to]),
      to = fullName(st.pawns[o.holder]);
    issue(st, {
      actor: id,
      verb: 'offer',
      target: o.holder,
      args: { basis: 'foster', gives: { household: o.id, child: a.to, craft: a.craft } },
      source: 'pawn',
    });
    if (fosterOf(st, a.to)) return `Sent ${child} to ${to}, ${aimOf(a.craft)}`;
    return Offers.askOf(st, a.to) !== null ? `Asked ${to} to take in ${child}` : `${to} would not take in ${child}`;
  },
});
declareDecision('callHome', {
  label: 'Call a child home',
  icon: 'home',
  standing: true,
  title: (st, _id, a: any) => `Call ${st.pawns[a.to].given} home`,
  who: (st, id) => away(st).some((e) => calls(st, id, e)),
  options: (st, id) =>
    away(st)
      .filter((e) => calls(st, id, e))
      .map((e) => ({ to: e.child })),
  prereqs: (st, id, a: any) => {
    const e = fosterOf(st, a.to);
    return [one('a child of its own away', 'position', e && calls(st, id, e) ? 1 : 0)];
  },
  preview: (st, _id, a: any) => {
    const e = fosterOf(st, a.to);
    if (!e || e.teacher === null) return [];
    const n = payLeft(st, e, true);
    return n < 1 ? [] : [{ k: 'pays', pawn: e.teacher, n, good: 'grain', once: true }];
  },
  take: (st, _id, a: any) => {
    const child = fullName(st.pawns[a.to]);
    return comeHome(st, fosterOf(st, a.to)!, 'called home', true)
      ? `Called ${child} home`
      : `could not call ${child} home`;
  },
});
// Whether pawn id may call child e home: the head of the house it would come home to.
const calls = (st: State, id: number, e: Fosterling) => homeNow(st, e)?.holder === id;

export { FOSTER, SENDING, placesFor, houseNo, oweTeachers, fosterDay };
