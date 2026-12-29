// @sys sim/hireahead [agency]: a hand of a farm planned by hand is hired only with its head's yes, a day ahead (design.md section 7, Grain buys hours)
import type { Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import { DAY, WORK } from './rules.ts';
import * as Board from './board.ts';
import type { Hand, WorkKind } from './board.ts';
import * as Hands from './hands.ts';
import * as Days from './days.ts';
import * as Offers from './offers.ts';
import { issue } from './commands.ts';
import { byHand, householdTasks } from './steps.ts';
import { illNow } from './deaths.ts';
import { wedsToday, weddingDay } from './unwed.ts';
import { toRef } from './party.ts';
import { atHousehold, fullName, holdingOf, log } from './records.ts';
import { eventKinds } from './eventkinds.ts';
// The morning's hiring (sim/hiring) sends a hand where it is paid best that same day. A player's plan would lose it without a word (Kim, 29 Dec
// 2026: "there should be at least one day of fore warning"), so from a household planned by hand nobody goes so: the hirer still short once
// the others are hired asks the head for one of its people another day, and a yes stands in the plan (sim/ahead). A no, or no answer by then,
// and nobody goes.

// @tunable HIREAHEAD (Proposed, 29 Dec 2026): `notice`, the days ahead a hand is asked for
const HIREAHEAD = { notice: 1 };
declare module '../types.ts' {
  interface Household {
    hiredOut?: HiredOut[];
  }
}
// A day's work agreed to: member `pawn` works for household `to` on game day `day`, `hours` of it after `walk` hours there and back
export type HiredOut = {
  pawn: number;
  day: number;
  to: number;
  work: WorkKind;
  hours: number;
  walk: number;
  rate: number;
};
// @state household.hiredOut: HiredOut[]: the days' work its head has agreed to for its members, until each day's morning; absent with none.
//   Written only here.
// @notstock household.hiredOut: days promised, no quantity held
eventKinds('sim/hireahead', { hireOff: {} });
VB.counter('hireAsked', 'Hands asked for a day ahead of the head of a household planned by hand (sim/hireahead)');
const today = (st: State) => Math.floor(st.t / DAY);
// Whether pawn id is hired by its head's yes, not off the board
const asksFirst = (st: State, id: number) => byHand(st, st.pawns[id].household);
// The days' work pawn id is promised for, from today
function promisedOf(st: State, id: number): HiredOut[] {
  const hid = st.pawns[id].household;
  return hid === null ? [] : (st.households[hid].hiredOut ?? []).filter((x) => x.pawn === id && x.day >= today(st));
}
const offerOf = (hh: Household, home: Household, h: Hand, work: WorkKind, day: number) => ({
  basis: 'hire',
  gives: { good: 'grain', n: Hands.projectWage(h.hours, h.rate), rate: h.rate },
  wants: { pawn: h.id, day, work, hours: h.hours, walk: h.walk },
  from: hh.holder,
  to: home.holder,
});
// Household hh asks for the first of `hands` it may ask for its `work`: one ask at a time stands to a head
function ask(st: State, hh: Household, work: WorkKind, hands: Hand[]) {
  const day = today(st) + HIREAHEAD.notice;
  for (const h of hands) {
    const home = st.households[st.pawns[h.id].household!],
      o = offerOf(hh, home, h, work, day);
    if (st.offers.some((x) => x.basis === 'hire' && x.to === home.holder)) continue;
    if (Offers.turnedDown(st, o) || !free(st, h.id, day)) continue;
    VB.count.hireAsked++;
    const { basis, gives, wants } = o;
    issue(st, { actor: hh.holder, verb: 'offer', target: home.holder, args: { basis, gives, wants }, source: 'pawn' });
    return;
  }
}
// Whether pawn id is promised to nobody on game day `day`, nor to be wed
const free = (st: State, id: number, day: number) =>
  !promisedOf(st, id).some((x) => x.day === day) && weddingDay(st, id) !== day;
const working = (st: State, id: number) => st.pawns[id].alive && !st.pawns[id].retired;
Offers.basis('hire', {
  books: 'nothing',
  memory: false,
  proposal: true,
  wait: (st, o) => Math.max(0, o.wants.day - st.t / DAY), // until the day begins
  check(st: State, o) {
    const hh = holdingOf(st, o.from),
      w = o.wants,
      g = o.gives,
      p = Number.isInteger(w?.pawn) ? st.pawns[w.pawn] : null,
      home = p && p.household !== null ? st.households[p.household] : null;
    if (!hh || hh.dissolved || hh.holder !== o.from) return 'hands are hired by the head of a household';
    if (!p || !home || home === hh || home.holder !== o.to) return 'a hand is asked of the head of its own household';
    if (!working(st, p.id)) return `${fullName(p)} does no work`;
    if (!Number.isInteger(w.day) || w.day <= today(st)) return 'a hand is asked for a day ahead';
    if (!(w.hours >= Hands.HANDS.least) || !(w.walk >= 0) || !(g?.rate > 0))
      return 'a hand is hired for hours, at a wage';
    if (!free(st, p.id, w.day)) return `${fullName(p)} is promised that day`;
    return { parties: { from: toRef('household', hh.id), to: toRef('household', home.id) } };
  },
  answers: (st: State, o) => [{ key: 'head', by: Offers.pawnSide(o.to, 'hire'), yes: null }],
  // its pawn's judgement: yes, but for one the head has given work of its own (the wage beats an hour's worth at home already: sim/daywork)
  weigh(st: State, o) {
    const hid = st.pawns[o.wants.pawn].household,
      own = hid === null ? null : householdTasks(st, hid, false);
    return !own?.steps.some((s) => s.who.includes(o.wants.pawn));
  },
  what: (st: State, o) => `a day's work by ${fullName(st.pawns[o.wants.pawn])} for ${o.gives.n} rations`,
  settle(st: State, o) {
    const w = o.wants,
      hh = holdingOf(st, o.from),
      p = st.pawns[w.pawn];
    if (!hh || p.household === null || !working(st, p.id)) return 'things have changed';
    const home = st.households[p.household];
    if (home.holder !== o.to) return 'things have changed';
    if (w.day < today(st) || !free(st, p.id, w.day)) return 'the day is taken';
    home.hiredOut = home.hiredOut ?? [];
    home.hiredOut.push({
      pawn: p.id,
      day: w.day,
      to: hh.id,
      work: w.work,
      hours: w.hours,
      walk: w.walk,
      rate: o.gives.rate,
    });
    return true;
  },
});
// The morning of the day: each member promised for it goes, at the wage agreed, to the work it was asked for, or other paid work its hirer
// has then, or its field work though its own hands would do it in time (`fieldLeft`: the hours of it left): the hirer's word holds too. With
// none of these, or where it cannot go, it stays at home and its head is told.
function sendPromised(st: State, fieldLeft: (hh: Household) => number) {
  const d = today(st);
  for (const id of st.liveHouseholds ?? []) {
    const home = st.households[id];
    if (!home.hiredOut) continue;
    for (const x of home.hiredOut.filter((y) => y.day === d)) {
      const p = st.pawns[x.pawn],
        hh = st.households[x.to];
      if (!p.alive || p.household !== id) continue;
      const works = hh.dissolved || hh.holder === null ? [] : Board.work(st, hh),
        work =
          (works.find((y) => y.kind === x.work) ?? works[0])?.kind ??
          (!hh.dissolved && fieldLeft(hh) >= Hands.HANDS.least ? 'field' : null),
        why =
          illNow(st, p.id) ||
          st.agents[p.id].away !== undefined ||
          Days.on(st, p.id) !== null ||
          Hands.lentToday(st, p.id) ||
          wedsToday(st, p.id)
            ? 'cannot go'
            : work === null
              ? 'is not needed there after all'
              : null;
      if (why === null) Hands.hireFor(st, hh, work!, p.id, Math.min(x.hours, WORK[1] - WORK[0] - x.walk), x.rate);
      else
        log(st, `${fullName(p)} was to work for ${st.farmsteads[hh.farmstead].name} today, but ${why}.`, {
          kind: 'hireOff',
          pawn: p.id,
          other: home.holder,
          ...atHousehold(st, home),
        });
    }
    const left = home.hiredOut.filter((y) => y.day > d);
    home.hiredOut = left.length ? left : undefined;
  }
}
export { HIREAHEAD, asksFirst, promisedOf, ask, sendPromised };
