// @sys sim/visits [agency]: the suitor's visit, planned (VB-289; design.md, Between villages: The suitor's visit): on its own
//   day of a season (sim/round matchDay) a pawn of either sex, free to marry and held by no match, chooses the nearest village beyond a
//   day's walk that holds one it could marry (seekVisit) and plans a visit there by the verb `visit`: a journey in its household's plan
//   (sim/journeyplan), set out in the household's spare time as one of sim/journeys; the villages any pawn might visit (visitChoices), a
//   visit's state for its sheet and the played pawn's order for one (VB-292)
import type { State, Household, Pawn } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { DAY, YEAR, SEASON_DAYS, YEAR_DAYS, WORK, HUNGER, MARRIAGE, ASK, TRAVEL } from './rules.ts';
import { on } from './events.ts';
import { issue, register } from './commands.ts';
import { callOff, journey, journeyOf, planJourney } from './journeyplan.ts';
import { byHand, startsAt } from './steps.ts';
import { hasRoute } from './routes.ts';
import {
  notLivingWhy,
  leaves,
  log,
  personEvent,
  age,
  spouseOf,
  wasWidowed,
  settlementIdOf,
  practice,
  fullName,
  atHousehold,
  spokesmanOf,
} from './records.ts';
import { freeToWed, notFreeWhy } from './unwed.ts';
import { hoursBetween } from './villagehours.ts';
import { wishOf, askingIn, askBy } from './wishes.ts';
import * as Stores from './stores.ts';
import { dailyNeed } from './hunger.ts';
import { spare } from './spare.ts';
import { pressed } from './levies.ts';
import { rationOf } from './ages.ts';
import { travelling, stayOf, placeOf, tileAt } from './pose.ts';
import { visit, visitDays } from './journeys.ts';
import { passageTo, wayFrom } from './boating.ts';
import { boatUse } from './drying.ts';
import { command } from './controller.ts';
import * as M_sim_gathering from './gathering.ts';
import { kinOk, matchScore, matchRules, meansOf, visitOf } from './matching.ts';
import * as Road from './roadpots.ts';
// The pawn fields this module owns, declared beside their code (the shared record is src/types.ts's Pawn; TypeScript merges them).
declare module '../types.ts' {
  interface Pawn {
    visited: any;
  }
  interface PawnTask {
    village?: number; // a visit's: the village visited
  }
}

/** A visit planned and not yet set out, read off its task in the plan (sim/journeyplan): who goes, where, the game time it sets out, and
 *  the household it planned it from. */
export interface VisitPlan {
  pawn: number;
  village: number;
  due: number;
  household: number;
}

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/visits', {
  visited: { group: 'marriage' }, // a suitor's visit to another village (VB-289)
  visitOff: { keep: 'generation', group: 'marriage' }, // kept home by the farm's food
});

const BUSY = 2; // the days a visit is put off at a time while the farm needs its hands
// The visit pawn id has planned in its household's plan, or null: at most one a pawn
function planned(st: State, id: number): VisitPlan | null {
  const hid = st.pawns[id].household,
    s = hid === null || st.households[hid].dissolved ? null : journeyOf(st, hid, 'visit', id);
  return hid === null || !s ? null : { pawn: id, village: s.what.goal.village, due: startsAt(s), household: hid };
}
// Whether household hh has no time to spare for courting (Kim, 25 Dec 2026: "Courting is a spare time activity"): a crop stands ripe, or
// its hands fall short of the season's work
const busy = (st: State, hh: Household) =>
  pressed(st, hh) || st.farmsteads[hh.farmstead].fields.some((fd) => fd.stage === 'ripe');
// Whether household hh can give `rations` for a visit: from its grain above its seed (the pack is taken there, sim/journeys provide), and
// keeping the means to marry (sim/matching meansOf: a home of fewer than two adults is asked for none).
function spares(st: State, hh: Household, rations: number) {
  const grain = rations / Road.packRate(st, null); // a rough meal on the road at least (sim/roadpots)
  if (spare(st, hh, 'eat') + 1e-9 < grain) return false;
  const m = meansOf(st, hh.id);
  return m.exempt || m.held - grain / (YEAR_DAYS * (dailyNeed(st, hh) + st.ECON.ration.adult)) >= m.asked;
}
// The hours from household hh's to village v: on foot, else by its boat over the sea now (sim/boating passageTo), or Infinity
const onFoot = (st: State, hh: Household, v: number) => hoursBetween(st, st.farmsteads[hh.farmstead].village, v);
const hoursFrom = (st: State, hh: Household, v: number) => {
  const h = onFoot(st, hh, v);
  return h < Infinity ? h : (passageTo(st, hh, v)?.hours ?? Infinity);
};
// The days a visit there takes; over the sea with the boat out or the way shut, as a day's way there and one back
const daysTo = (st: State, hh: Household, v: number) => {
  const h = hoursFrom(st, hh, v);
  return visitDays(h < Infinity ? h : TRAVEL.dayWalk);
};
// Why pawn id cannot plan a visit to village v now (the verb `visit`'s check, which holds for any pawn), or null: it is free to
// marry (sim/unwed), in no service, of a household that has a farm (it may be out on an errand now);
// the village lies beyond a day's walk and within
// walking reach; it has planned no visit and made none within the last year; and its
// household can spare the visit's food above its seed and its means.
function visitWhy(st: State, id: number, v: number) {
  const p = st.pawns[id],
    nm = fullName(p),
    hh = p.household === null ? null : st.households[p.household];
  const bar = notFreeWhy(st, p);
  if (bar) return bar;
  if (p.servant) return `${nm} is in service`;
  if (!hh || hh.dissolved || hh.farmstead === null) return `${nm} has no home to go out from`;
  if (!Number.isInteger(v) || !st.villages[v]) return `there is no village ${v}`;
  const hours = hoursFrom(st, hh, v);
  if (!(hours < Infinity)) return `${st.villages[v].name} lies beyond reach, on foot and by boat`;
  if (!(onFoot(st, hh, v) > TRAVEL.dayWalk))
    return `${st.villages[v].name} lies within a day's walk: it needs no visit`;
  if (planned(st, id)) return `${nm} has planned a visit already`;
  if (visitOf(st, p) !== null) return `${nm} has made this year's visit`;
  if (!spares(st, hh, visitDays(hours) * rationOf(st, p)))
    return `${st.farmsteads[hh.farmstead].name} cannot spare the food for the visit`;
  return null;
}
// Pawn id plans a visit to village v (the verb `visit`, its only caller): it waits in the household's plan for a morning with time to spare.
function planVisit(st: State, id: number, v: number) {
  const hid = st.pawns[id].household;
  if (hid === null) throw new Error(`pawn ${id} plans a visit with no household to go out from`);
  const goal = { kind: 'visit', site: st.villages[v].center, village: v };
  planJourney(st, hid, id, goal, byHand(st, hid));
}
// Pawn id's visit is called off (Kim, 25 Dec 2026: until it sets out)
const dropVisit = (st: State, id: number) => void callOff(st, st.pawns[id].household!, 'visit', id);
// The log's line for a pawn kept home by its household's food (as it seeks a visit, or on its morning).
function keptHome(st: State, p: Pawn, hh: Household, v: number) {
  const farm = st.farmsteads[hh.farmstead].name;
  log(
    st,
    `${fullName(p)} of ${farm} stays home: the farm cannot spare the food for a visit to ${st.villages[v].name}.`,
    { kind: 'visitOff', pawn: p.id, ...atHousehold(st, hh) },
  );
}
VB.counter(
  'visitWalk',
  "Entries of the asking queue read for the unmarried of the other sex beyond a day's walk, a visit sought (sim/visits seekVisit, VB-289)",
);
// Those pawn p of household hh in village v might marry who live beyond a day's walk of it, within reach on foot or by boat, the nearest village first: the
// free to marry of the other sex, fed, not wishing otherwise, each {f (the pawn), fv (its village), h (the hours)}.
// Read from the queue's part of each village beyond a day's walk (askingIn), the nearest village first, the pawns of one by id, village
// by village as asked for, so that a visit found at the nearest is the only one read; `counted`: a visit sought on its own day (visitWalk).
function* farSingles(st: State, p: Pawn, hh: Household, v: number, counted: boolean) {
  const far: { w: number; h: number }[] = [];
  for (let w = 0; w < st.villages.length; w++) {
    if (w === v || hoursBetween(st, v, w) <= TRAVEL.dayWalk) continue;
    const h = hoursFrom(st, hh, w);
    if (h < Infinity) far.push({ w, h });
  }
  far.sort((a, b) => a.h - b.h || a.w - b.w);
  for (const { w: fv, h } of far) {
    const cands: { f: Pawn; fv: number; h: number }[] = [];
    for (const e of askingIn(st, fv)) {
      if (counted) {
        VB.count.visitWalk++;
      }
      const f = st.pawns[e.pawn];
      if (f.sex === p.sex || !freeToWed(st, f) || f.household === null || f.hunger >= HUNGER.marryBelow) continue;
      if (f.wish && wishOf(st, f.id, 'match') === false) continue;
      cands.push({ f, fv, h });
    }
    cands.sort((a, b) => a.f.id - b.f.id);
    yield* cands;
  }
}
// Whether pawns p and q, a man and a woman, could be matched by the matching's rules but for the way between them: the kin limit of the
// man's village's custom; a home under the residence custom; the score, its noise at the mean, reaching MARRIAGE.minScore.
type MatchRules = ReturnType<typeof matchRules>;
function suits(st: State, p: Pawn, q: Pawn, rules: MatchRules) {
  const [m, f] = p.sex === 'm' ? [p, q] : [q, p],
    cu = practice(st, settlementIdOf(st, m));
  if (!kinOk(st, m.id, f.id, cu) || rules.homeFor(m, f, cu, rules.place(m.id)) === null) return false;
  const widowed = wasWidowed(st, m.id) || wasWidowed(st, f.id);
  return matchScore(st, { ...m, age: age(st, m) }, { ...f, age: age(st, f) }, 0.5, widowed) >= MARRIAGE.minScore;
}
// What a boat would bring household hh (sim/drying boatUse): a member free to marry has nobody to marry in any village on foot, and
// somebody over the sea.
boatUse('match', (st, hh, shore) => {
  const v = st.farmsteads[hh.farmstead].village,
    rules = matchRules(st),
    has = (p: Pawn, w: number) =>
      askingIn(st, w).some((e) => {
        const q = st.pawns[e.pawn];
        return q.sex !== p.sex && freeToWed(st, q) && q.household !== null && suits(st, p, q, rules);
      });
  for (const id of hh.members) {
    const p = st.pawns[id];
    if (p.servant || !freeToWed(st, p)) continue;
    const ids = st.villages.map((x) => x.id),
      land = ids.filter((w) => w === v || hoursBetween(st, v, w) < Infinity);
    if (land.some((w) => has(p, w))) continue;
    if (ids.some((w) => !land.includes(w) && wayFrom(st, shore, w) && has(p, w)))
      return `${fullName(p)} has nobody to marry on foot`;
  }
  return null;
});
// Pawn id, on its own day of a season (sim/round matchDay), free to marry and held by no match: the nearest village beyond a day's walk
// that holds one it could marry (farSingles, suits), and its plan to visit it, by the verb. One whose household cannot spare the food
// stays, and the log says so. `rules`: the matching's memos of homes and heirs (sim/matching matchRules).
function seekVisit(st: State, id: number, rules = matchRules(st)) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household],
    v = settlementIdOf(st, p);
  if (!hh || v === null || p.servant || !freeToWed(st, p) || planned(st, id)) return;
  if (visitOf(st, p) !== null || busy(st, hh)) return;
  for (const { f, fv } of farSingles(st, p, hh, v, true)) {
    if (!suits(st, p, f, rules)) continue;
    if (!spares(st, hh, daysTo(st, hh, fv) * rationOf(st, p))) return keptHome(st, p, hh, fv);
    const head = spokesmanOf(st, id);
    // a son or daughter of the house goes at its head's sending (VB-1168), the head weighing the hands it keeps at home
    if (head === id) issue(st, { actor: id, verb: 'visit', target: fv, source: 'round' });
    else issue(st, { actor: head, verb: 'sendVisit', target: id, args: { village: fv }, source: 'round' });
    return;
  }
}
// The villages pawn id might visit (VB-292; what sim/opportunities lists, for any pawn): those beyond a day's walk and within walking
// reach that hold one it could marry (farSingles, suits), the nearest first, at most VISIT_CHOICES, each {village, days (away, there and
// back and as a guest), rations (its pack, from its household's grain)}: the pawn's own reckoning of the way (principle "The future is someone's
// estimate"). None for
// one married, under age or of no household. Read-only, and not counted: it is asked for a view, never by a step.
const VISIT_CHOICES = 5;
type Choice = { village: number; days: number; rations: number };
function visitChoices(st: State, id: number) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household],
    v = settlementIdOf(st, p),
    out: Choice[] = [];
  if (!freeToWed(st, p) || !hh || hh.dissolved || hh.farmstead === null || v === null) return out;
  const seen = new Set();
  let rules: MatchRules | null = null;
  for (const { f, fv } of farSingles(st, p, hh, v, false)) {
    if (seen.has(fv) || !suits(st, p, f, rules || (rules = matchRules(st)))) continue;
    seen.add(fv);
    const days = daysTo(st, hh, fv);
    out.push({ village: fv, days, rations: days * rationOf(st, p) });
    if (out.length >= VISIT_CHOICES) break;
  }
  return out;
}
// Pawn id's visit, as its sheet shows it (VB-292): null, or {village, state: 'planned', due (the game time it sets out)}, or {village,
// state: 'away', daysLeft: the days its pack still feeds it but for the spare (TRAVEL.spare), which is the visitor's own estimate of the
// days until it is home}.
function visitState(st: State, id: number) {
  const e = planned(st, id);
  if (e) return { village: e.village, state: 'planned', due: e.due };
  const a = st.agents[id],
    j = a && a.away !== undefined ? stayOf(st, id) : null;
  if (!j || j.why !== 'visit' || j.village === undefined) return null;
  return {
    village: j.village,
    state: 'away',
    daysLeft: Math.max(1, Math.ceil(j.food / rationOf(st, st.pawns[id]) - TRAVEL.spare - 1e-9)),
  };
}
// Why head `actor` cannot send pawn id to village v (the verb `sendVisit`'s check, which holds for any pawn): it speaks for id, an
// unmarried son or daughter of its house; another grown hand stays at home, home and not retired; and id's own visit is possible.
function sendWhy(st: State, actor: number, id: number, v: number | null) {
  const q = st.pawns[id],
    h = st.pawns[actor];
  if (!q) return `there is no pawn ${id}`;
  if (id === actor || spokesmanOf(st, id) !== actor) return `${fullName(h)} does not speak for ${fullName(q)}`;
  if (v === null) return planned(st, id) ? null : `${fullName(q)} has planned no visit`;
  const a = (m: number) => st.agents[m];
  if (h.household === null) throw new Error(`${fullName(h)} speaks for ${fullName(q)} but has no household`);
  const hands = st.households[h.household].members.filter((m: number) => {
    const x = st.pawns[m];
    return m !== id && x.alive && !x.retired && age(st, x) >= MARRIAGE.womenFrom && a(m) && a(m).away === undefined;
  });
  if (hands.length < 1) return `${fullName(h)} cannot spare ${fullName(q)}: no other hand would stay at home`;
  return visitWhy(st, id, v);
}
// Pawn `pawn` plans a visit (VB-292, by the acting pawn VB-1846; design.md, Between villages), for itself or, where it speaks
// for an unmarried son or daughter of its house (sim/records spokesmanOf), for that one: the visit is the visitor's own act, by the
// verb `visit`, whose check holds for any pawn; at once, not queued (a plan takes no time); through Sim.command's door, recorded for a
// replay (VB-1757); with no village (null), the visit planned is called off. True, or why not.
function orderVisit(st: State, pawn: number, who: number, v: number | null) {
  const q = st.pawns[who];
  if (!st.pawns[pawn]) return `there is no pawn ${pawn}`;
  if (!q) return `there is no pawn ${who}`;
  if (who !== pawn && spokesmanOf(st, who) !== pawn)
    return `${fullName(st.pawns[pawn])} does not speak for ${fullName(q)}`;
  if (who !== pawn)
    return command(st, { actor: pawn, verb: 'sendVisit', target: who, args: { village: v }, source: 'player' });
  return command(st, { actor: who, verb: 'visit', target: v, source: 'player' });
}
VB.counter(
  'visitNoRoute',
  "Visits that did not set out: no route within the search's reach from where the visitor stood (sim/visits; VB-436)",
);
// The visit as a journey of the plan. It is put off while the farm needs its hands (busy). A man whose
// village goes to a gathering soon goes there first (VB-298): the gathering's
// matches (sim/gathering) may marry him; he sets out two days after it ends, the guests being home. It is called off where he is free to
// marry no longer (sim/unwed), is the last keeper at home of a small child (VB-1693), is hungry, the food cannot be spared, or no way
// leads there now: the table's hours are green to green, and from where he stands it may lie beyond the route search's reach (VB-436).
journey('sim/visits', 'visit', 2074, {
  noun: 'visit',
  name: 'Visit a village',
  icon: 'good:courting',
  same: (s, who) => s.who[0] === who,
  off: 'Did not go visiting',
  goer: () => -1, // the visitor's own: another cannot go for it
  hours: (st, hh, who, goal) => daysTo(st, hh, goal.village!) * TRAVEL.dayWalk,
  later: (st, hh, who) => {
    if (who < 0) return null;
    const going = M_sim_gathering.ahead(st, st.farmsteads[hh.farmstead].village);
    if (!freeToWed(st, st.pawns[who])) return null;
    if (busy(st, hh)) return Math.floor(st.t / DAY) + BUSY;
    if (!going) return null;
    VB.count.visitLater++;
    return Math.floor(going.end / DAY) + 2;
  },
  setOut: (st, hh, who, goal) => {
    const p = st.pawns[who],
      a = st.agents[who],
      v = st.villages[goal.village!],
      land = onFoot(st, hh, v.id),
      over = land < Infinity ? null : passageTo(st, hh, v.id),
      hours = over ? over.hours : land,
      bar = notFreeWhy(st, p);
    if (bar) return bar;
    if (p.servant) return 'in service now';
    if (travelling(a)) return 'on the road already';
    if (!leaves(st, who)) return 'a small child would be left alone';
    if (!(land > TRAVEL.dayWalk)) return `the way to ${v.name} has changed`;
    if (!(hours < Infinity)) return `no boat can go to ${v.name} now`;
    if (!over && !hasRoute(st, tileAt(st, ...placeOf(st, a)), v.center)) {
      VB.count.visitNoRoute++;
      return `no way leads to ${v.name} now`;
    }
    if (!(p.hunger < HUNGER.marryBelow)) return 'too hungry for the way';
    if (!spares(st, hh, visitDays(hours) * rationOf(st, p)))
      return `${st.farmsteads[hh.farmstead].name} cannot spare the food for a visit to ${v.name}`;
    visit(st, a, v.id, over);
    return null;
  },
});
VB.counter('visitLater', "Visits put off until after the gathering of the man's village (sim/visits, VB-298)");
VB.counter('visits', 'Visits arrived at the village visited (sim/visits, VB-289)');
// @state pawn.visited: null, or {village, t}: the village the pawn last visited, and the game time it came there; it counts for a
//   year (sim/matching visitOf); overwritten by the next visit, cleared at its marriage and its death
// The visitor has arrived at the other village's green (sim/journeys): the visit is his, and on his record.
on('visited', 'sim/visits', (st: State, d) => {
  // one married while on the road (the round's match, made while away) arrives a guest, but courts no more (the invariant: no
  // visited kept by one married)
  if (spouseOf(st, d.pawn) === null) st.pawns[d.pawn].visited = { village: d.village, t: st.t };
  const hh = st.households[st.pawns[d.pawn].household!];
  askBy(st, d.pawn, Math.floor(st.t / DAY) + daysTo(st, hh, d.village) - 1);
  VB.count.visits++;
  const name = st.villages[d.village].name;
  personEvent(st, d.pawn, 'visited', `Visited ${name}, its guest for a day`, { village: d.village });
});
on('married', 'sim/visits', (st: State, d) => {
  st.pawns[d.a].visited = st.pawns[d.b].visited = null;
});
on('died', 'sim/visits', (st: State, d) => {
  st.pawns[d.pawn].visited = null;
});
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    sendVisit: { village?: any };
    visit: Record<string, any>;
  }
}
// visit(village) (VB-289; design.md, Between villages: The suitor's visit): an unmarried pawn plans a visit to a village beyond
// a day's walk, there and back on its household's food; it sets out on a morning with time to spare (sim/visits); with no
// village (null), the visit planned is called off
register('visit', {
  name: 'Go visiting',
  does: "An unmarried person plans a visit to a village beyond a day's walk.",
  check: (st: State, c) =>
    notLivingWhy(st, c.actor) ||
    (c.target !== null
      ? visitWhy(st, c.actor, c.target)
      : planned(st, c.actor)
        ? null
        : `${fullName(st.pawns[c.actor])} has planned no visit`),
  run: (st: State, c) => (c.target === null ? dropVisit(st, c.actor) : planVisit(st, c.actor, c.target)),
});
// sendVisit(son or daughter; args.village) (VB-1168): a head sends an unmarried child of its house on a visit: the head's
// choice, which a head makes on the child's own day of a season while it is free (seekVisit); the visit is then planned as the child's own;
// village null: called off
register('sendVisit', {
  name: 'Send on a visit',
  does: 'A head sends an unmarried child of the house on a visit.',
  check: (st: State, c) => notLivingWhy(st, c.actor) || sendWhy(st, c.actor, c.target, c.args.village),
  run: (st: State, c) => (c.args.village === null ? dropVisit(st, c.target) : planVisit(st, c.target, c.args.village)),
});
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['orderVisit', 'visitState'] as const;
export {
  visitWhy,
  sendWhy,
  planVisit,
  seekVisit,
  planned as visitPlanOf,
  visitChoices,
  visitState,
  orderVisit,
  X_PAGE as PAGE,
};
