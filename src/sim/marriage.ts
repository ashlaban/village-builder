// @sys sim/marriage [agency]: a marriage (wed, the marry verb's act), the handover in life (the holder's rule for offering it, and the basis
import type { Answer, Betrothal, CommandOf, Household, Offer, Source, State } from '../types.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { MARRIAGE, ASK, HUNGER, HANDOVER, ECON, YEAR, YEAR_DAYS } from './rules.ts';
import { emit, on } from './events.ts';
import { issue, register } from './commands.ts';
import { trustOfHolder } from './ownership.ts';
import * as M_sim_graph from './graph.ts';
import {
  living,
  home,
  personEvent,
  log,
  fullName,
  spouseOf,
  settlementIdOf,
  farmPractice,
  holdingOf,
  atHousehold,
  spokesmanOf,
  matchByOf,
  unplanned,
} from './records.ts';
import { notFreeWhy } from './unwed.ts';
import { byLand } from './villagehours.ts';
import { aboard } from './boating.ts';
import { SOCIAL, raiseTie } from './ties.ts';
import { moveWhy, wishOf } from './wishes.ts';
import { remember, opinionOf } from './relations.ts';
import * as Offers from './offers.ts';
import { startInLife } from './exchange.ts';
import { stayOf } from './pose.ts';
import * as Terms from './terms.ts';
import { clearMatchWish, matchRefused } from './player.ts';
import { wedding } from './occasions.ts';
import { heirRanking } from './heirranking.ts';
import { refreshRoles, membersOf, handOn, heirFor, extinct, setGuardian, transfer } from './heirs.ts';
import { goBack } from './trust.ts';
import { meansOf, sideScore, askerOf, askedOf, askedBy, asksMatch } from './matching.ts';
import * as Courting from './courting.ts';
import { atLeast, ofAge } from './ages.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    betrothed: { man: number; woman: number };
    matchRefused: { by: number; side: number };
    married: { a: number; b: number };
  }
}
// The household fields this module owns, declared beside their code (the shared record is src/types.ts's Household; TypeScript merges them).
declare module '../types.ts' {
  interface Household {
    expected?: any;
  }
}
//   `handover`: the first in line answers, a no passes it on; VB-824), and the basis `match` of sim/offers (VB-690): what may be offered,
//   who answers, what a yes, a no and a lapse do (split from sim/lifecycle, VB-876)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/marriage', {
  married: { group: 'marriage', notice: 'family', skip: 'family', word: 'marriages' },
  offered: { group: 'marriage' },
  matchRefused: { group: 'marriage' },
  marriedAgainst: { group: 'marriage' }, // one who courted another married the one its spokesman chose (VB-693)
  putOff: { keep: 'generation', group: 'marriage' },
});

const { heldBy } = Offers;

// The command an offer's basis check is given (sim/offers offerOf): its source, and the args a match's check reads
type OfferCall = { source: Source; args?: { fancy?: number; terms?: Terms.SetTerms | null } | null };
// The terms the asking side of a match sets: its dowry where the woman's side asks, its morning gift where the man's does (sim/terms)
// What a match offer gains at its check (matchWhy): its village, and the courting, asker, fancy and terms it was made with
type MatchFacts = { village: number | null; courted?: boolean; asker?: string; fancy?: number; set?: Terms.SetTerms };

// A marriage (the marry command, VB-171): the union, both move to the home household, the event, ties, a spouse who held a farm of
// their own hands it on (VB-153), and the wedding is called for the next day (VB-126).
function wed(st: State, mId: number, fId: number, home: number) {
  const m = st.pawns[mId],
    f = st.pawns[fId];
  for (const id of [mId, fId]) {
    const t = trustOfHolder(st, id); // a holder whose farm is held in trust goes back to it first (VB-309)
    if (t) goBack(st, t, 'married', 'round');
  }
  // the home may have gone while the trusts ended (VB-1481): the couple lives where one of them now lives, on a live farm
  if (st.households[home].dissolved) {
    const live = [mId, fId]
      .map((id) => st.pawns[id].household)
      .find((h): h is number => h !== null && !st.households[h].dissolved);
    if (live === undefined) return; // no home to go to: no wedding (the match is made again)
    home = live;
  }
  m.kinPush = f.kinPush = null; // pushed at an earlier village's round, she takes the pull of the round that married her (VB-277)
  st.unions.push({ id: st.unions.length, a: mId, b: fId, start: st.t, end: null, kind: 'marriage' });
  M_sim_graph.wed(st, mId, fId);
  const olds = [mId, fId].map((id) => st.pawns[id].household).filter((h): h is number => h !== null && h !== home);
  for (const id of [mId, fId]) {
    if (st.pawns[id].household !== home)
      issue(st, { actor: id, verb: 'move', target: home, args: { reason: 'marriage' }, source: 'round' });
    personEvent(st, id, 'married', `Married ${fullName(st.pawns[id === mId ? fId : mId])}`, false);
    st.rigDirty.add(id); // recorded below
  }
  emit(st, 'married', { a: mId, b: fId }); // newly married (sim/mood, VB-062)
  const fm = st.farmsteads[st.households[home].farmstead],
    away = [m, f].filter((q) => stayOf(st, q.id)); // from another village: and sets out for it (VB-287)
  const out = away.length
    ? `, and ${away.map((q) => q.given).join(' and ')} ${away.length > 1 ? 'set' : 'sets'} out for it`
    : '';
  log(st, `${fullName(m)} and ${fullName(f)} marry and live at ${fm.name}${out}.`, {
    kind: 'married',
    pawn: mId,
    other: fId,
    ...atHousehold(st, st.households[home]),
  });
  raiseTie(st, mId, fId, 2);
  raiseTie(st, fId, mId, 2);
  clearMatchWish(st, mId, fId);
  for (const id of [mId, fId]) {
    const own2 = holdingOf(st, id);
    if (own2 && own2.id !== home) {
      handOn(st, own2, id, home);
      refreshRoles(st); // the heir came from another household than the wedding's: its roles follow the holder (rare: a holder marries away)
    }
  }
  // a heifer from the old household of the one who moved in, where the home wants a cow (sim/exchange, VB-390)
  for (const h of olds) if (startInLife(st, st.households[home], st.households[h])) break;
  wedding(st, mId, fId, home); // the next day's feast at their farm (sim/occasions, VB-126)
}
// ---- the handover in life (VB-824; design.md, Succession: Handed on, and taken up; plan VB-682, section 4.6) ----
// Household hh's line as its holder would ask it: [{id, no}] (heirRanking's `asked`), the grown only (a minor is not asked), those in
// `passed` (who have said no to this offer) left out.
function lineOf(st: State, hh: Household, passed: number[] | null = null) {
  const asked: { id: number; no: string | null }[] = [];
  heirRanking(st, hh, null, false, null, null, asked);
  return asked.filter((e) => ofAge(st, st.pawns[e.id]) && !(passed && passed.includes(e.id)));
}
// @state household.expected (VB-1314): absent or null, else {heir (the first in line when the custom's time came), since (game hours)}:
//   the custom's time has come and the holder holds out. Set at a weighing (handover) that does not offer, cleared at the next that
//   offers or finds another first in line, and when the holding changes hands ('newHead'). On the household, not the farmstead: a
//   farm outlives its households, and a holding out ends with the household that holds. The heir's grudge is derived from it
//   (sim/relations, opinionAt). Written only here.
// @notstock household.expected: identity, links and membership
const expect = (st: State, hh: Household, heir: number) => {
  if (!hh.expected || hh.expected.heir !== heir) hh.expected = { heir, since: st.t };
};
on('newHead', 'sim/marriage', (st: State, d) => {
  const hh = st.households[d.household];
  if (hh.expected) hh.expected = null;
});
// What farm hh made last calendar year, in rations: its sheaves (the ledger) and its milk and butter (the year's totals); null when it
// has no year behind it on record (its first year, or a constructed state).
function madeLastYear(st: State, hh: Household) {
  const y = Math.floor(st.t / YEAR) - 1;
  let n = 0,
    seen = false;
  for (let i = (hh.totals || []).length - 1; i >= 0 && hh.totals[i].year >= y + 1; i--) {
    const x = hh.totals[i];
    if (x.year !== y + 1) continue;
    seen = true;
    if (x.kind === 'milk' || x.kind === 'butter') n += x.n;
  }
  if (!seen) return null;
  for (const e of hh.ledger || [])
    if (e.kind === 'harvest' && e.good === 'sheaves' && e.n > 0 && Math.floor(e.t / YEAR) === y) n += e.n;
  return n;
}
// The keep's share of what the farm made last year (HANDOVER.keep's keepShare): a ration a day for the holder and its spouse living
// there, over last year's yield, at most 1; 0 with no year on record (nothing to weigh).
function keepShare(st: State, hh: Household) {
  const made = madeLastYear(st, hh);
  if (made === null) return 0;
  const sp = spouseOf(st, hh.holder),
    keep = ECON.ration.adult * YEAR_DAYS * (sp !== null && st.pawns[sp].household === hh.id ? 2 : 1);
  return made > keep ? keep / made : 1;
}
// The holder of hh considers handing it on (Kim, 18 November: the elder chooses; the custom's time is when the village expects it;
// VB-1314, plan VB-1122 section 5): an unplayed holder offers when HANDOVER's weighing reaches HANDOVER.at, the heir being the one it
// expects to take the farm (rank(h)[0], `rank` a ranking function of household ids), grown. The custom's time (`due`) is the heir
// married and living there under 'marriage', the holder at 60 under 'age60', never under 'death'. Nothing offers for the played holder:
// it offers by the verb when it chooses. A holder that does not offer at the custom's time holds out (household.expected), played or
// not. The offer (the basis `handover`) goes to the first in line, due at `due` (the moving round's time; at once when null, at the
// heir's wedding). Considered at a marriage into hh (settleMatch) and on the holder's birthday (sim/asking): one weighing a holder a
// year, and one at a wedding. The new holder if it was handed on at once, else null.
function handover(st: State, hh: Household, rank: (id: number) => number[], due: number | null = null, round = true) {
  if (hh.dissolved || hh.farmstead === null || heldBy(st, hh.holder, 'handover')) return null;
  const f = st.farmsteads[hh.farmstead],
    cu = farmPractice(st, f),
    old = hh.holder,
    po = st.pawns[old],
    heir = rank(hh.id)[0];
  if (heir === undefined || !ofAge(st, st.pawns[heir])) {
    if (hh.expected) hh.expected = null; // nobody grown in line: nothing is expected
    return null;
  }
  const ph = st.pawns[heir],
    sp = spouseOf(st, heir),
    married = sp !== null && ph.household === hh.id,
    time = cu.handover === 'marriage' ? married : cu.handover === 'age60' && atLeast(st, po, 'old');
  if (hh.expected && hh.expected.heir !== heir) hh.expected = null; // another first in line
  if (unplanned(st, old)) {
    if (time) expect(st, hh, heir); // an unplanned holder's controller chooses; holding out costs it the same (VB-1776)
    return null;
  }
  const courts = Number.isInteger(ph.courting),
    wish = married || (courts && holdingOf(st, heir) === null && holdingOf(st, ph.courting) === null) ? 1 : 0,
    w =
      HANDOVER.custom * (time ? 1 : 0) +
      HANDOVER.years * Math.max(0, po.age - HANDOVER.from) +
      HANDOVER.weak * (atLeast(st, po, 'old') ? 1 : 0) +
      HANDOVER.wish * wish +
      HANDOVER.opinion * opinionOf(st, old, heir) -
      HANDOVER.keep * keepShare(st, hh);
  if (w < HANDOVER.at) {
    if (time) expect(st, hh, heir);
    return null;
  }
  hh.expected = null;
  issue(st, {
    actor: old,
    verb: 'offer',
    target: lineOf(st, hh)[0].id,
    args: {
      basis: 'handover',
      gives: { household: hh.id, reason: married ? 'marriage' : 'retirement' },
      ...(due === null ? {} : { due, ...(round ? { round: true } : {}) }),
    },
    source: 'handover',
  });
  return hh.holder !== old ? hh.holder : null;
}
// ---- the basis `handover` of sim/offers (VB-692, VB-824): {from (the holder of gives.household), to (the first in its line not yet
// asked), gives {household, reason ('marriage' or 'retirement': what the holder gives it up for), passed (those in line who have said
// no to it; only a refusal passes it on)}}: the holding, for the holder's keep on the farm for life (retired there). The one asked
// answers: yes, unless its own or its spouse's place has at least as many fields (heirRanking's answers; a betrothal joins them with VB-825). A yes is
// the handOn verb, and the heir's move. A no is told, nobody remembers it, and the holder offers it to the next in line at once. It is
// nobody's `pawn.ask` (no subject): open from the holder's day to the round, it must not keep the holder or an unmarried heir from a
// match; a holder has one open at a time. ----
const reasons = ['marriage', 'retirement'];
function handoverWhy(st: State, o: Offer, c: OfferCall) {
  const g = o.gives || {},
    hh = st.households[g.household],
    p = typeof o.to === 'number' && Number.isInteger(o.to) ? st.pawns[o.to] : null;
  if (!hh || hh.dissolved) return `there is no household ${g.household}`;
  if (hh.holder !== o.from) return `pawn ${o.from} does not hold household ${hh.id}`;
  if (!p || !p.alive || p.id === o.from) return `pawn ${o.to} cannot take the holding`;
  if (!reasons.includes(g.reason)) return `a holding is not handed on for ${JSON.stringify(g.reason)}`;
  if (g.passed !== undefined && !(c && c.source === 'handover')) return 'only a refusal passes a handover on';
  if (heldBy(st, o.from, 'handover')) return `${fullName(st.pawns[o.from])} has offered the holding already`;
  const first = lineOf(st, hh, g.passed)[0];
  if (!first || first.id !== o.to)
    return `the holding is offered to the first in line${first ? `, ${fullName(st.pawns[first.id])}` : ', and there is none'}`;
  const whose = moveWhy(st, p.id, hh.id, 'heir');
  return typeof whose === 'string' ? whose : {};
}
// Why the one asked would not take hh, or null
const heirNo = (st: State, hh: Household, id: number) =>
  (lineOf(st, hh).find((e) => e.id === id) || { no: 'is not in line' }).no;
function refusedHandover(st: State, o: Offer) {
  const from = Offers.pawnSide(o.from, 'handover'),
    to = Offers.pawnSide(o.to, 'handover'),
    hh = st.households[o.gives.household],
    why = hh.dissolved ? null : heirNo(st, hh, to);
  log(
    st,
    `${fullName(st.pawns[to])} would not take over ${st.farmsteads[hh.farmstead].name}${why ? `: ${why}` : ''}.`,
    { kind: 'offerRefused', pawn: to, other: from, ...atHousehold(st, hh) },
  );
  if (hh.dissolved || hh.holder !== from || !st.pawns[from].alive) return;
  const passed = [...(o.gives.passed || []), to],
    next = lineOf(st, hh, passed)[0];
  if (next)
    issue(st, {
      actor: from,
      verb: 'offer',
      target: next.id,
      args: { basis: 'handover', gives: { household: hh.id, reason: o.gives.reason, passed } },
      source: 'handover',
    });
}
Offers.basis('handover', {
  books: 'nothing',
  memory: false,
  wait: () => MARRIAGE.offerDays,
  check: handoverWhy,
  answers: (st: State, o) => [{ key: 'self', by: Offers.pawnSide(o.to, 'handover'), yes: null }], // the holder's yes is the offer
  weigh: (st: State, o: Offer) =>
    heirNo(st, st.households[o.gives.household], Offers.pawnSide(o.to, 'handover')) === null,
  refused: refusedHandover,
  settle: (st: State, o: Offer) => {
    const hh = st.households[o.gives.household];
    if (hh.dissolved || hh.holder !== o.from) return 'the holding has passed';
    const to = Offers.pawnSide(o.to, 'handover'),
      no = heirNo(st, hh, to); // farms are not combined, whoever says yes
    if (no) return `${fullName(st.pawns[to])} ${no}`;
    const r = issue(st, {
      actor: o.from,
      verb: 'handOn',
      target: to,
      args: { household: o.gives.household, reason: o.gives.reason },
      source: 'round',
    });
    if (r === true) {
      // on any day, by whoever's answer: the roles follow the holder, in the households it touched
      // a heir who held a place of its own hands it on first (heirsPlace), and that heir's households were none of these: all roles
      refreshRoles(st);
    }
    return r;
  },
  where: (st: State, o: Offer) => st.farmsteads[st.households[o.gives.household].farmstead].village,
  what: (st: State, o: Offer) =>
    `the handover of ${st.farmsteads[st.households[o.gives.household].farmstead].name} to ${fullName(st.pawns[Offers.pawnSide(o.to, 'handover')])}`,
});
// ---- the basis `inheritance` (VB-1142): at a death the played pawn in line is asked, as it is asked a handover in life. {from, to (the
// heir, the played pawn: its own offer, the one asked), gives {household, from (the dead holder)}}: the farm is its own at once (the
// holder, set by sim/heirs), and it takes it up by walking there (the verb takeUp: its move, reason `heir`, with spouse and children)
// or renounces it (renounce: it falls to the next in line at once). Unanswered, its pawn's judgement answers, a yes (heirRanking has
// said no for those who hold a place). Until then the farm is worked by the members it has. ----
const inheritanceWhy = (st: State, o: Offer) => {
  const g = o.gives || {},
    hh = st.households[g.household];
  if (!hh || hh.dissolved) return `there is no household ${g.household}`;
  if (typeof o.to !== 'number' || o.from !== o.to || !st.pawns[o.to] || !st.pawns[o.to].alive)
    return `pawn ${o.to} cannot take the holding`;
  if (!st.pawns[g.from] || st.pawns[g.from].alive) return `pawn ${g.from} has not died`;
  return hh.holder === o.to || hh.holder === g.from ? {} : `household ${hh.id} is not held by pawn ${o.to}`;
};
const inheritanceCheck = (st: State, c: CommandOf<'takeUp' | 'renounce'>) => {
  const hh = st.households[c.target];
  return !hh || hh.dissolved || hh.holder !== c.actor || st.pawns[c.actor].household === hh.id
    ? `pawn ${c.actor} has no inheritance to answer at household ${c.target}`
    : null;
};
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    marry: { home?: any };
    renounce: { from?: any };
    takeUp: { from?: any };
  }
}
register('takeUp', {
  name: 'Take up the inheritance',
  does: 'An heir takes up the farm of a holder who died.',
  check: inheritanceCheck,
  run: (st: State, c) => {
    const touched = [c.target, st.pawns[c.actor].household];
    transfer(st, st.households[c.target], c.actor, 'death', c.args.from);
    refreshRoles(st, membersOf(st, [...touched, st.pawns[c.actor].household]));
  },
});
register('renounce', {
  name: 'Renounce',
  does: 'An heir gives up the inheritance to the next in line.',
  check: inheritanceCheck,
  run: (st: State, c) => {
    const hh = st.households[c.target],
      dead = c.args.from,
      f = st.farmsteads[hh.farmstead];
    log(st, `${fullName(st.pawns[c.actor])} renounces ${f.name}.`, {
      kind: 'renounced',
      pawn: c.actor,
      other: dead,
      ...atHousehold(st, hh),
    });
    const next = heirFor(st, hh, heirRanking(st, hh), dead);
    if (next === null) {
      hh.holder = dead;
      extinct(st, hh);
      return;
    }
    if (!ofAge(st, st.pawns[next])) setGuardian(st, hh, next);
    const touched = [hh.id, st.pawns[c.actor].household, st.pawns[next].household];
    transfer(st, hh, next, 'death', dead);
    refreshRoles(st, membersOf(st, [...touched, st.pawns[next].household]));
  },
});
Offers.basis('inheritance', {
  books: 'nothing',
  memory: false,
  wait: () => MARRIAGE.offerDays,
  check: inheritanceWhy,
  answers: (st: State, o) => [{ key: 'self', by: Offers.pawnSide(o.to, 'inheritance'), yes: null }],
  weigh: () => true,
  refused: (st: State, o: Offer) => {
    const g = o.gives;
    if (!st.households[g.household].dissolved)
      issue(st, {
        actor: Offers.pawnSide(o.to, 'inheritance'),
        verb: 'renounce',
        target: g.household,
        args: { from: g.from },
        source: 'round',
      });
  },
  settle: (st: State, o: Offer) => {
    const g = o.gives;
    if (st.households[g.household].dissolved) return 'the holding has passed';
    return issue(st, {
      actor: Offers.pawnSide(o.to, 'inheritance'),
      verb: 'takeUp',
      target: g.household,
      args: { from: g.from },
      source: 'round',
    });
  },
  where: (st: State, o: Offer) => st.farmsteads[st.households[o.gives.household].farmstead].village,
  what: (st: State, o: Offer) =>
    `the inheritance of ${st.farmsteads[st.households[o.gives.household].farmstead].name} by ${fullName(st.pawns[Offers.pawnSide(o.to, 'inheritance')])}`,
});
// A courting pair's own offer, an unplayed pawn's answer (VB-275, VB-036): no at enmity or below towards the one it weighs: the other
// one to marry, or, for a spokesman, the other side's spokesman.
function unplayedNo(st: State, answers: Answer[], a: Answer) {
  const other = a.key.startsWith('man') ? 'woman' : 'man',
    side = answers.find((b) => b.key === other + 'Side'),
    them = a.key.endsWith('Side') && side ? side : answers.find((b) => b.key === other);
  if (!them) throw new Error(`sim/marriage: no answer for the ${other} of ${a.key}`);
  return opinionOf(st, a.by, them.by) <= SOCIAL.enemy;
}
// ---- the basis `match` of sim/offers (VB-690, VB-693): an offer {from (the spokesman of the one who asks: the man, or the woman where
// her side asks, `asker` 'woman'), to (the spokesman of the one asked), gives {man, home}, wants {woman}, village (the man's
// settlement), fancy (the asking spokesman's fancy, the score's noise drawn once at the asking: 0..1, absent for its mean)}; and a
// courting pair's own offer (VB-036; plan VB-682, section 4.1), from one of the two to the other, marked `courted` (read from who
// courts whom, not from what the offer says): the two and their spokesmen answer it as any, the means of the home and the two's hunger
// are read where it settles (the round), and a head's no is remembered by both ----
const names = (st: State, o: Offer) => `${fullName(st.pawns[o.gives.man])} and ${fullName(st.pawns[o.wants.woman])}`;
// What may be offered: a man and a woman, living and unmarried, a home for them, made by the spokesman of one to the spokesman of the
// other: the one who asks in no other open match, the one asked asking in none and asked by fewer than ASK.held (VB-823). The offer
// gains the man's village, who asks, and the fancy (or why not)
function matchWhy(st: State, o: Offer, c: OfferCall) {
  const man = o.gives && o.gives.man,
    woman = o.wants && o.wants.woman,
    hh = o.gives && st.households[o.gives.home];
  if (![man, woman].every((id) => Number.isInteger(id) && st.pawns[id] && st.pawns[id].died === null))
    return 'a match is of two living pawns';
  if (st.pawns[man].sex !== 'm' || st.pawns[woman].sex !== 'f') return 'a match is of a man and a woman';
  const bar = notFreeWhy(st, st.pawns[man]) || notFreeWhy(st, st.pawns[woman]);
  if (bar) return bar;
  if (!hh || hh.dissolved) return `there is no household ${o.gives.home}`;
  const courted = st.pawns[man].courting === woman,
    own = courted && ((o.from === man && o.to === woman) || (o.from === woman && o.to === man)),
    his = own || (o.from === spokesmanOf(st, man) && o.to === spokesmanOf(st, woman)),
    hers = !his && o.from === spokesmanOf(st, woman) && o.to === spokesmanOf(st, man);
  if (!his && !hers)
    return 'a match is offered by the spokesman of one to the spokesman of the other, or by one of a courting pair to the other';
  for (const id of [man, woman])
    if (!courted && Number.isInteger(st.pawns[id].courting) && matchByOf(st, st.pawns[id]) !== 'heads')
      return `${fullName(st.pawns[id])} is courting another`;
  const [a, b] = hers ? [woman, man] : [man, woman],
    she = (id: number) => (id === woman ? 'she' : 'he');
  if (heldBy(st, a, 'match') || asksMatch(st, b)) return `${she(heldBy(st, a, 'match') ? a : b)} is in an open offer`;
  if (askedBy(st, b) >= ASK.held) return `${she(b)} is asked by ${ASK.held} open offers already`;
  const fancy = c && c.args ? c.args.fancy : undefined,
    out: MatchFacts = { village: settlementIdOf(st, st.pawns[man]) };
  if (fancy !== undefined && !(Number.isFinite(fancy) && fancy >= 0 && fancy <= 1)) return `a fancy is not ${fancy}`;
  if (fancy !== undefined && c.source !== 'asking' && c.source !== 'round') return 'only an asking draws a fancy';
  if (courted) out.courted = true;
  if (hers) out.asker = 'woman';
  if (fancy !== undefined) out.fancy = fancy;
  // its terms (VB-276): the asking side's own (the played spokesman's, args.terms) checked here, the defaults valued once, in the
  // making (matchAnswers): the check runs twice, as the command's check and its run
  const set = c && c.args ? c.args.terms : undefined,
    bad = Terms.setWhy({ ...o, ...out }, set);
  if (bad) return bad;
  if (set !== undefined && set !== null) out.set = { ...set };
  return out;
}
// The answers a match asks for, all unanswered: the man's and the woman's, and each one's spokesman's where another speaks for them;
// and, where neither is, the head of the home one of them moves to (moveWhy, VB-692: the receiving head's yes, always).
const movers = (st: State, o: Offer) =>
  [o.gives.man, o.wants.woman].filter((id) => st.pawns[id].household !== o.gives.home);
function matchAnswers(st: State, o: Offer & { set?: Terms.SetTerms }) {
  const t = Terms.termsFor(st, o, o.set); // the terms valued, once an offer (two households' movable worth), before any answer
  delete o.set;
  if (typeof t !== 'string') Object.assign(o, t);
  const out = [
    ['man', o.gives.man],
    ['woman', o.wants.woman],
  ].flatMap(([key, id]) => {
    const s = spokesmanOf(st, id),
      own = { key, by: id, yes: null };
    return s === id ? [own] : [own, { key: key + 'Side', by: s, yes: null }];
  });
  for (const id of movers(st, o))
    for (const a of moveWhy(st, id, o.gives.home, 'marriage'))
      if (!out.some((b) => b.by === a.by)) out.push({ key: a.key, by: a.by, yes: null });
  return out;
}
// One of the two who courts another says no to a match arranged for it, unless it holds the spokesman who made it dearer than the one
// it courts: then it yields, and remembers (VB-036; VB-693).
function courtsAnother(st: State, o: Offer, a: Answer) {
  if ((a.key !== 'man' && a.key !== 'woman') || o.courted) return false;
  const c = st.pawns[a.by].courting,
    side = o.answers.find((b) => b.key === a.key + 'Side');
  return Number.isInteger(c) && !(side && opinionOf(st, a.by, side.by) > opinionOf(st, a.by, c));
}
// Whether the home of offer o lacks the means to marry (sim/matching meansOf): the farm cannot feed another mouth
function meansShort(st: State, o: Offer) {
  const hh = st.households[o.gives.home],
    m = hh.dissolved ? null : meansOf(st, hh.id, [o.gives.man, o.wants.woman]); // their portions counted (VB-637)
  return !!m && !m.exempt && m.held < m.asked;
}
// Which of the two answer `a` of offer o speaks or answers for ('man' or 'woman'; null for the head of the home), and whether it
// answers as that one's spokesman: a `Side` answer, or the one to marry where no other speaks for it.
const sideOf = (a: Answer): 'man' | 'woman' | null =>
  a.key.startsWith('man') ? 'man' : a.key.startsWith('woman') ? 'woman' : null;
const speaks = (o: Offer, a: Answer) => a.key.endsWith('Side') || !o.answers.some((b) => b.key === a.key + 'Side');
const speakerOf = (o: Offer, side: 'man' | 'woman') => {
  const a = o.answers.find((b) => b.key === side + 'Side') || o.answers.find((b) => b.key === side);
  if (!a) throw new Error(`sim/marriage: offer ${o.id} has no answer for the ${side}`);
  return a.by;
};
// The score of offer o as the spokesman of `side` reads it (plan VB-682, 4.1): the same terms, his own opinion of the other side's
// spokesman, and the fancy drawn at the asking for the side that asked, the noise at its mean for the side that answers.
function readBy(st: State, o: Offer, side: 'man' | 'woman' | null) {
  if (side === null) throw new Error(`sim/marriage: offer ${o.id} is read by no side`); // speakerOf would find no answer for it
  const asked = (o.asker === 'woman' ? 'woman' : 'man') === side && o.fancy !== undefined;
  return sideScore(
    st,
    st.pawns[o.gives.man],
    st.pawns[o.wants.woman],
    asked && o.fancy !== undefined ? o.fancy : 0.5,
    speakerOf(o, side),
    speakerOf(o, side === 'man' ? 'woman' : 'man'),
  );
}
// Why answer `a` of offer o is a no by its pawn's own judgement, or null for a yes: an unplayed pawn's answer, and the played pawn's
// advice (VB-275, VB-693; plan VB-682, 4.1). The head of the home says no at enmity or below towards one who would move in
// ('enmity'). One to marry says no at enmity or below towards the other, while it courts another unless it yields ('courting'), and
// under "not this year" (its wish ranks staying above a match, sim/wishes: 'wish'). A spokesman, and one who speaks for itself, weighs
// the score as it reads it, which must reach MARRIAGE.minScore ('score'), the means of the home, read now ('means'), and the terms,
// each within TERMS.within of its default (sim/terms; 'terms'). A courting
// pair's own offer asks no score: a spokesman says no to it at enmity or below towards the other side's (unplayedNo), and the means
// and the two's hunger are read where it settles.
function whyNo(st: State, o: Offer, a: Answer) {
  if (a.key === 'head') return movers(st, o).every((id) => opinionOf(st, a.by, id) > SOCIAL.enemy) ? null : 'enmity';
  if (o.courted) return unplayedNo(st, o.answers, a) ? 'enmity' : null;
  const side = sideOf(a);
  if (!a.key.endsWith('Side')) {
    if (opinionOf(st, a.by, side === 'man' ? o.wants.woman : o.gives.man) <= SOCIAL.enemy) return 'enmity';
    if (courtsAnother(st, o, a)) return 'courting';
    if (wishOf(st, a.by, 'match') === false) return 'wish';
  }
  if (!speaks(o, a)) return null;
  return readBy(st, o, side) < MARRIAGE.minScore
    ? 'score'
    : meansShort(st, o)
      ? 'means'
      : !Terms.fair(o)
        ? 'terms'
        : null;
}
const matchYes = (st: State, o: Offer, a: Answer) => whyNo(st, o, a) === null;
const WHY_NO: Partial<Record<string, string>> = {
  enmity: 'for ill will',
  courting: 'courting another',
  wish: 'not this year',
  score: 'the two are ill matched',
  terms: 'the terms are not fair',
};
// A match kept for the player's answer is told.
function toldMatch(st: State, o: Offer) {
  const { man, home } = o.gives,
    woman = o.wants.woman,
    hh = st.households[home];
  for (const id of [man, woman])
    personEvent(st, id, 'offered', `Offered a match with ${fullName(st.pawns[id === man ? woman : man])}`, false);
  log(st, `A match is offered: ${names(st, o)}, to live at ${st.farmsteads[hh.farmstead].name}.`, {
    kind: 'offered',
    pawn: man,
    other: woman,
    ...atHousehold(st, hh),
  });
}
// A yes: the two are betrothed (Kim, 5 Dec 2026, docs/plans/move-chain.md: a yes betroths; they marry by the Decision "Marry and move",
// sim/betrothal), the terms valued now; true, or why it lapsed. A courting pair's gate is read at the answer: hunger and the home's means.
// @state st.betrothals[]: the betrothed pairs, in the order betrothed, each {man, woman (pawn ids), home (the household they will live in),
//   terms (the dowry and the morning gift, as valued at the yes), courted (their own offer: no spokesman's choice to yield to), since (game
//   hours), promise (absent, or the pawn a torp is promised to: the home is then its farm once it holds one)}; written here only, the
//   entry dropped at the wedding or when it lapses (sim/betrothal). Plain data, saved.
function settleMatch(st: State, o: Offer) {
  const hh = st.households[o.gives.home];
  if (o.courted) {
    // the gate's last two lines, read at the answer: the couple waits, courting (hunger postpones the marriage, not the courting)
    for (const id of [o.gives.man, o.wants.woman])
      if (!(st.pawns[id].hunger < HUNGER.marryBelow)) return `${fullName(st.pawns[id])} is too hungry to marry`;
    const m = hh.dissolved ? null : meansOf(st, hh.id, [o.gives.man, o.wants.woman]);
    if (m && !m.exempt && m.held < m.asked) return 'the farm cannot feed another mouth';
  }
  for (const id of [o.gives.man, o.wants.woman]) {
    const bar = notFreeWhy(st, st.pawns[id]);
    if (bar) return bar;
  }
  // the terms (VB-276): an offer kept from before them is valued now
  const terms = o.terms || Terms.defaults(st, o.gives.man, o.wants.woman, o.gives.home);
  const b: Betrothal = {
    man: o.gives.man,
    woman: o.wants.woman,
    home: o.gives.home,
    terms,
    courted: !!o.courted,
    since: st.t,
    ...(Number.isInteger(o.gives.promise) ? { promise: o.gives.promise } : {}),
  };
  (st.betrothals || (st.betrothals = [])).push(b);
  emit(st, 'betrothed', { man: b.man, woman: b.woman }); // a pair not played marries at once (sim/betrothal)
  return true;
}
// Betrothal b ends, unmarried: its entry dropped.
function unbetroth(st: State, b: Betrothal) {
  const all = st.betrothals || [],
    at = all.indexOf(b);
  if (at >= 0) all.splice(at, 1);
}
// The wedding of betrothed pair b (the Decision "Marry and move" taken, sim/betrothal): the marriage, through the marry verb, the terms
// settled, and the handover it brings to its home. True, or why the verb refused; the betrothal ends with the wedding only (what ends
// it unmarried: sim/betrothal betrothalDay).
function wedBetrothed(st: State, b: Betrothal) {
  const torp = b.promise === undefined ? null : holdingOf(st, b.promise);
  if (b.promise !== undefined && !torp) return 'the promised farm is not yet held';
  const home = torp ? torp.id : b.home;
  // one who yields: it courts another, and marries the one its spokesman chose (read before the wedding ends the courtship)
  const yielded = [];
  if (!b.courted)
    for (const [id, sp] of [
      [b.man, b.woman],
      [b.woman, b.man],
    ]) {
      const c = st.pawns[id].courting,
        by = spokesmanOf(st, id);
      if (Number.isInteger(c) && c !== sp && by !== id) yielded.push({ id, sp, by, courted: c });
    }
  const olds = [st.pawns[b.man].household, st.pawns[b.woman].household]; // the households the wedding touches
  const why = issue(st, { actor: b.man, verb: 'marry', target: b.woman, args: { home }, source: 'round' });
  if (why !== true) return why;
  if (spouseOf(st, b.man) !== b.woman) return 'they have no farm to live on';
  // where they live: another farm than the home when that went as a trust ended (wed)
  const lives = st.pawns[b.man].household,
    hh = st.households[st.households[home].dissolved && lives !== null ? lives : home];
  unbetroth(st, b);
  Terms.settle(st, b.man, b.woman, b.terms, olds[1]); // the dowry led and laid, the morning gift booked to her
  for (const y of yielded) {
    const who = fullName(st.pawns[y.courted]),
      sp = fullName(st.pawns[y.sp]);
    if (st.pawns[y.by].alive) remember(st, y.id, y.by, 'marriedAgainst');
    personEvent(st, y.id, 'marriedAgainst', `Married ${sp} against a wish for ${who}`, false);
    log(st, `${fullName(st.pawns[y.id])} married ${sp} against a wish: ${who} was the one courted.`, {
      kind: 'marriedAgainst',
      pawn: y.id,
      other: y.sp,
      ...atHousehold(st, hh),
    });
  }
  // the heir has married: the home's holder considers handing on (the custom 'marriage')
  const handed = handover(st, hh, (h: number) => heirRanking(st, st.households[h]));
  if (handed === null) refreshRoles(st, membersOf(st, [hh.id, ...olds])); // the handover refreshes its own
  return true;
}
// A no (VB-293, VB-693): the refusal is told, by the log and in the lives of the two. A pawn that refuses the match its spokesman
// made costs the spokesman's opinion of it (SOCIAL.memories.refusedMatch). A spokesman of the side asked who refuses (hers, or she
// where she speaks for herself) is remembered by the spokesman who asked (refusedSuit). A home that cannot feed another mouth is no
// refusal of anyone: the couple put it off, nobody remembers it, and it is told as that (the kind `putOff`).
function refusedMatch(st: State, o: Offer, no: Answer) {
  const hh = st.households[o.gives.home],
    at = { pawn: o.gives.man, other: o.wants.woman, ...atHousehold(st, hh) };
  // a head refused a courting pair: each of the two remembers it, and they keep courting (sim/courting, VB-036)
  if (o.courted && st.pawns[o.gives.man].courting === o.wants.woman && no.by !== o.gives.man && no.by !== o.wants.woman)
    Courting.refused(st, o.gives.man, o.wants.woman, no.by);
  // why, by the pawn's own judgement; an unplanned pawn's no is its controller's, and no reason is read into it (VB-1776)
  const why = unplanned(st, no.by) ? null : whyNo(st, o, no);
  if (why === 'means') {
    log(st, `${names(st, o)} put off marrying: the farm cannot feed another mouth.`, {
      kind: 'putOff',
      n: 1,
      ...at,
    });
    return;
  }
  matchRefused(st, o.gives.man, o.wants.woman);
  for (const a of o.answers) {
    const side = a.yes === false && o.answers.find((b) => b.key === a.key + 'Side');
    if (side && side.by !== a.by && st.pawns[side.by].alive) {
      remember(st, side.by, a.by, 'refusedMatch');
      // under the heads a member's no is a slight twice over (VB-826)
      if (matchByOf(st, st.pawns[a.by]) === 'heads') remember(st, side.by, a.by, 'refusedMatch');
      emit(st, 'matchRefused', { by: a.by, side: side.by }); // a story (sim/stories, VB-523)
    }
  }
  const asked = o.asker === 'woman' ? 'man' : 'woman';
  if (
    !o.courted &&
    sideOf(no) === asked &&
    speaks(o, no) &&
    no.by !== o.from &&
    st.pawns[Offers.pawnSide(o.from, 'match')].alive
  )
    remember(st, Offers.pawnSide(o.from, 'match'), no.by, 'refusedSuit');
  const who = fullName(st.pawns[no.by]),
    said = why !== null && WHY_NO[why] ? `: ${WHY_NO[why]}` : '';
  for (const id of [o.gives.man, o.wants.woman])
    personEvent(
      st,
      id,
      'matchRefused',
      `${id === no.by ? 'Refused' : `${who} refused`} the match with ${fullName(st.pawns[id === o.gives.man ? o.wants.woman : o.gives.man])}${said}`,
      false,
    );
  log(st, `${who} refused the match of ${names(st, o)}${said}.`, {
    kind: 'matchRefused',
    by: no.by,
    ...(why ? { reason: why } : {}),
    ...at,
  });
}
function lapsedMatch(st: State, o: Offer, why: string) {
  const at = { pawn: o.gives.man, other: o.wants.woman, ...atHousehold(st, st.households[o.gives.home]) };
  log(st, `The match of ${names(st, o)} lapsed: ${why}.`, { kind: 'offerLapsed', ...at });
}
// When a match falls due (Kim, 7 Dec 2026: the one asked waits a while, then answers best first): every open match it is asked in,
// a courting pair's own first, then by the score as its side reads it, the best first; once it has married the rest lapse.
function answerTogether(st: State, o: Offer) {
  const asked = askedOf(o),
    by = spokesmanOf(st, asked),
    score = (x: Offer) =>
      x.courted
        ? Infinity
        : sideScore(st, st.pawns[x.gives.man], st.pawns[x.wants.woman], 0.5, by, spokesmanOf(st, askerOf(x)));
  const all = st.offers.filter((x) => x.basis === 'match' && askedOf(x) === asked),
    s = new Map(all.map((x) => [x, score(x)]));
  return all.sort((a, b) => (s.get(b) ?? 0) - (s.get(a) ?? 0) || (a.id ?? 0) - (b.id ?? 0));
}
Offers.basis('match', {
  books: 'nothing',
  proposal: true,
  wait: () => Offers.PROPOSAL.marriage, // the played pawn's; the others answer within MARRIAGE.offerDays
  check: matchWhy,
  answers: matchAnswers,
  weigh: matchYes,
  settle: settleMatch,
  refused: refusedMatch,
  lapsed: lapsedMatch,
  opened: toldMatch,
  subject: (st: State, o) => askerOf(o), // the one whose side asks: the man, or the woman (plan VB-682, section 4.1; VB-693)
  where: (st: State, o) => settlementIdOf(st, st.pawns[askedOf(o)]), // the step of the village of the one asked answers (Proposed)
  together: answerTogether,
});
// marry(target, {home}): the actor and the target marry and live in household args.home. The other's consent is a match offered and
// answered yes by all it asks (sim/offers' match basis, matchWhy and matchAnswers), which the round settles (settleMatch): no pawn
// marries by its own command (VB-681)
// Why one of pawns ids cannot come to its home household `to`, or null: over the sea it is rowed there by one with a boat, who is on the
// way with it (sim/ferrying; design.md, Between villages, Over the sea), as for any move there (sim/heirs, the move verb).
function overSea(st: State, ids: number[], to: number) {
  const f = (h: number) => st.farmsteads[st.households[h].farmstead];
  for (const id of ids) {
    const h = st.pawns[id].household;
    if (h !== null && h !== to && !byLand(st, f(h).village, f(to).village) && !aboard(st, f(h).house, f(to).house))
      return `there is no way by land, and no boat, from household ${h} to household ${to}`;
  }
  return null;
}
register('marry', {
  name: 'Marry',
  does: 'Marry another, and set up home.',
  sources: ['round', 'debug'],
  check: (st: State, c) =>
    living(st, c.actor) ||
    living(st, c.target) ||
    (c.actor === c.target
      ? 'one cannot marry oneself'
      : spouseOf(st, c.actor) !== null || spouseOf(st, c.target) !== null
        ? 'one of them is married'
        : !home(st, c.args && c.args.home)
          ? `there is no household ${c.args && c.args.home}`
          : overSea(st, [c.actor, c.target], c.args.home)),
  run: (st: State, c) => wed(st, c.actor, c.target, c.args.home),
});
export { wed, handover, wedBetrothed, unbetroth };
