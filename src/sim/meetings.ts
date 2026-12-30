// @sys sim/meetings [agency]: the year's meetings (a village a step, then the cultures and the land meeting), the village's routines and its choice
import { reckonIsland, reckonVillage } from './reckoning.ts';
import { villagePlan, holdsRoutine, routinesOf } from './steps.ts';
import type { Household, Pawn, State, Village, VillagePlan, Settlement, Occasion, Proposal } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import * as Customs from './customs.ts';
import * as Faith from './faith.ts';
import * as Attitudes from './attitudes.ts';
import * as Culture from '../culture.ts';
import { YEAR_DAYS, YEAR, OFFICE, cal, DAY } from './rules.ts';
import { on } from './events.ts';
import { issue, register } from './commands.ts';
import { defineKind, setPresider, ask, actFor } from './questions.ts';
import type { Question } from './questions.ts';
import { drawer } from './rng.ts';
import {
  personEvent,
  log,
  membersOf,
  voiceOf,
  settlementIdOf,
  fullName,
  isHolder,
  notLivingWhy,
  unplanned,
  villageOf,
  meets,
} from './records.ts';
import { opinionOf } from './relations.ts';
import { landMeeting } from './territory.ts';
import { settlePastures } from './grassclaims.ts';
import { PATRON } from './followers.ts';
import { usualRotation } from './rotations.ts';
import * as M_sim_keep from './keep.ts';
import { VILLAGE_STEPS } from './occasions.ts';
import { chooseGathering, settleGatherings } from './gathering.ts';
import * as Enforcement from './enforcement.ts';
import { chooseRoutines } from './routines.ts';
import { VILLAGE_ROUTINES } from './routinekinds.ts';
import * as M_sim_levies from './levies.ts';
import { refreshRoles } from './heirs.ts';
import { setAlderman } from './membership.ts';
import { officeStanding, updateTie, refreshStanding, refreshInterests, hooks } from './society.ts';
import * as M_sim_class from './class.ts';
import { ofAge } from './ages.ts';
import { regard, LEGACY } from './regard.ts';
import { legacyOf } from './dynasty.ts';
// The village fields this module owns, declared beside their code (the shared record is src/types.ts's Village; TypeScript merges them).
declare module '../types.ts' {
  interface Village {
    huntRights?: { year: number; hh: number[] };
  }
}
//   of gathering (sim/gathering) made at its meeting, and the night's drift of attitudes, a settlement a step (split from sim/lifecycle, VB-876)

// The shapes this module reads: a line of the meeting's log; a custom's ballot (sim/questions' decisionLog, kept for a village's meeting
// with a custom's dimension, its index in Customs.DIMS); a dimension of Customs.DIMS; a custom's question, which carries its dimension.
type MeetingLine = { year: number; text: string; close?: boolean };
type Ballot = { dim: number; current: number; chosen: number; support: number[]; need: number };
type Dim = (typeof Customs.DIMS)[number];
type CustomQuestion = Question & { dim: number };

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/meetings', {
  custom: { group: 'custom', notice: 'custom', skip: 'custom', word: 'changes of custom' },
  meetingFailed: { group: 'custom', notice: 'meeting' },
  alderman: {}, // the village's alderman chosen, and the office vacated (VB-314)
  workLeft: { keep: 'short' }, // a village's routine work left undone at its seasons' ends, heard at its meeting (VB-1768)
  proposal: { keep: 'short' }, // a holder's proposal to its village's meeting and its fate (VB-1770)
});

// The year's meetings (VB-278; design.md, A village's meeting): on autumn day 10, each village's meeting on its own 6-minute step from noon,
// in the order of village id from `year mod villages` (villageTurn, as the moving round's villages), then from 18:00 each culture's year,
// and on the next step the
// land meeting, which settles outland between villages. `meetingStage(st, n)`, n the step from noon, is each step's entry point; nothing
// is kept from one step for the next, so nothing is saved: the step of the day says what is due. `holdMeetings` is every village's and the
// cultures' at once, not the land meeting (the drawer's button, the tests).
// A custom's change at a village's meeting (VB-313): a vote, its voices weighed and the margins set by Culture.meeting, which poses it;
// with nothing decided, the practice stands.
defineKind('custom', {
  procedure: 'vote',
  evaluate: (st: State, q) => ({ support: q.support, need: q.need }),
  // a tie with nothing in force goes to the alderman, who takes of the tied options the one his own attitude holds highest (VB-314)
  choose: (st: State, q: CustomQuestion, p: number) => {
    const top = Math.max(...q.support),
      o = Customs.OFF[q.dim];
    let best = -1;
    for (let j = 0; j < q.support.length; j++)
      if (q.support[j] === top && (best < 0 || st.pawns[p].att[o + j] > st.pawns[p].att[o + best])) best = j;
    return best;
  },
  fallback: (st: State, q) => q.current,
});
// The alderman (VB-314; design.md, The alderman): the village's presiding pawn, so that a tie goes to him; none while the office is vacant.
setPresider((st: State, body: number) => {
  const a = st.villages && st.villages[body] ? st.villages[body].alderman : null;
  return a !== undefined && a !== null && st.pawns[a].alive ? a : null;
});
VB.counter(
  'aldermanBallots',
  "Voices times candidates weighed when a village's meeting elects its alderman: once a vacancy, never daily (sim/meetings, VB-314)",
);
// The office is filled by a question of its own: each voice for the holder it thinks most of, by its opinion of him and his standing and
// renown, and a follower's term for its lord (PATRON.ballot, VB-708); the standing the office itself gives its holder, now or before, is not weighed,
// so that he who sits has no start on the others (Kim, 25 Dec 2026)
// (elected), or the farm next in the order of founding (by turns, each farm a year in its turn). A tie at the top, with no alderman to
// decide it, goes to the holder of most standing.
const fame = (st: State, id: number) => regard(st.pawns[id], 'alderman') + LEGACY.alderman * legacyOf(st, st.pawns[id]);
defineKind('alderman', {
  procedure: 'vote',
  evaluate: (st: State, q) => {
    const S = q.cands.map(() => 0);
    const heir = q.by === 'heir' && q.last !== null ? q.farms.indexOf(q.last) : -1; // the old alderman's farm's holder (VB-465)
    if (q.by === 'byTurns') {
      const next = q.last === null ? -1 : q.farms.findIndex((f: number) => f > q.last); // the next farm founded after the last turn's
      S[next < 0 ? 0 : next] = 1;
    } else if (heir >= 0) S[heir] = 1;
    else {
      const own = q.cands.map((c: number) => fame(st, c) - officeStanding(st, st.pawns[c]));
      for (const voice of q.voices) {
        let best = 0,
          top = -Infinity;
        for (let j = 0; j < q.cands.length; j++) {
          const x =
            opinionOf(st, voice, q.cands[j]) +
            OFFICE.weighStanding * own[j] +
            (st.pawns[voice].looksTo === q.cands[j] ? PATRON.ballot : 0); // a follower leans to its lord (VB-708)
          VB.count.aldermanBallots++;
          if (x > top) {
            top = x;
            best = j;
          }
        }
        S[best]++;
      }
    }
    return { support: S, need: S.map(() => 0) };
  },
  fallback: (st: State, q) => {
    let best = 0;
    for (let j = 1; j < q.cands.length; j++) if (fame(st, q.cands[j]) > fame(st, q.cands[best])) best = j;
    return best;
  },
});
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    grantHunt: { households?: any };
    propose: Record<string, any>;
  }
}
// The right to hunt (VB-713): under the culture's rule `leave`, the alderman gives each household of the village leave for the year.
register('grantHunt', {
  name: 'Grant the hunt',
  does: "The alderman gives the village's households leave to hunt this year.",
  check: (st, c) => {
    const v = st.villages[c.target];
    return !v || v.alderman !== c.actor
      ? 'only the alderman gives leave to hunt'
      : Customs.practiceOf(Customs.cultureAt(st, v.id), 'hunting') !== 'leave'
        ? 'the village’s custom is not to ask leave'
        : null;
  },
  run: (st, c) => {
    const v = st.villages[c.target];
    v.huntRights = { year: cal(st.t).year, hh: c.args.households };
    log(
      st,
      `${fullName(st.pawns[c.actor])} gave ${c.args.households.length} households of ${v.name} leave to hunt this year.`,
      {
        kind: 'hunt',
        village: v.id,
        pawn: c.actor,
      },
    );
  },
});
function giveLeave(st: State, s: Settlement) {
  const v = st.villages[s.id];
  if (v.alderman === undefined || v.alderman === null) return;
  if (Customs.practiceOf(Customs.cultureAt(st, s.id), 'hunting') !== 'leave') return;
  const hh = [];
  for (const fid of v.farmsteads) {
    const id = st.farmsteads[fid].household;
    if (id !== null && !st.households[id].dissolved) hh.push(id);
  }
  issue(st, { actor: v.alderman, verb: 'grantHunt', target: v.id, args: { households: hh }, source: 'meeting' });
}
// Village s's office at its autumn meeting: vacated when its holder has died, retired, left the village or, by turns, served his year;
// when vacant, filled from the village's holders, in the order of their farms' founding (village.farmsteads). One question, a vacancy.
function aldermanMeeting(st: State, s: Settlement, people: Pawn[]) {
  const v = st.villages[s.id],
    by = Customs.practiceOf(Customs.cultureAt(st, s.id), 'alderman'),
    a = v.alderman === undefined ? null : v.alderman;
  if (a !== null) {
    const p = st.pawns[a],
      why = !p.alive
        ? 'died'
        : !isHolder(st, a)
          ? 'retired as a holder'
          : settlementIdOf(st, p) !== s.id
            ? 'left the village'
            : by === 'byTurns' && v.aldermanYear !== cal(st.t).year
              ? 'served his year'
              : by === 'term' &&
                  v.aldermanSince !== null &&
                  v.aldermanSince !== undefined &&
                  st.t - v.aldermanSince >= OFFICE.term * YEAR - DAY
                ? 'served his term'
                : null;
    if (why === null) return;
    if (v.aldermanSince === undefined || v.aldermanSince === null)
      throw new Error(`aldermanMeeting: ${s.name} has an alderman with no year of office`);
    const since = Math.round((st.t - v.aldermanSince) / YEAR),
      txt = `${fullName(p)} is alderman of ${s.name} no longer: he ${why} after ${since} ${since === 1 ? 'year' : 'years'}.`;
    setAlderman(st, v, null);
    log(st, txt, { kind: 'alderman', pawn: a, village: s.id, n: since });
  }
  fillOffice(st, s, people);
}
// Village s's office filled, when vacant, from its holders in the order of their farms' founding: at the end of its meeting, and as the
// meeting's first business when it opens with none (VB-2130; Kim, 4 Dec 2026), so that its alderman carries out what it decides.
function fillOffice(st: State, s: Settlement, people: Pawn[], told = true) {
  const v = st.villages[s.id],
    by = Customs.practiceOf(Customs.cultureAt(st, s.id), 'alderman');
  if (v.alderman !== undefined && v.alderman !== null) return;
  const cands = [],
    farms = [];
  for (const fid of v.farmsteads) {
    const hh = st.farmsteads[fid].household === null ? null : st.households[st.farmsteads[fid].household];
    // one who holds a farm here and lives elsewhere (settlers not yet moved in) is no candidate: the next meeting would find him gone
    if (!hh || hh.dissolved || hh.holder === null || !st.pawns[hh.holder].alive) continue;
    if (settlementIdOf(st, st.pawns[hh.holder]) === s.id) {
      cands.push(hh.holder);
      farms.push(fid);
    }
  }
  if (!cands.length) return;
  const voices = people.filter((p: Pawn) => voiceOf(st, p, s) > 0).map((p) => p.id),
    last = v.aldermanFarm === undefined ? null : v.aldermanFarm;
  const k = ask(st, {
    kind: 'alderman',
    body: s.id,
    current: null,
    options: cands.length,
    cands,
    farms,
    by,
    voices,
    last,
  });
  if (k === null)
    throw new Error(`no alderman was chosen for ${s.name} (its fallback names the best-standing candidate)`);
  setAlderman(st, v, cands[k], farms[k]);
  if (!told) return; // chosen before the game's start: no line of its log
  const how =
    by === 'byTurns'
      ? 'in his turn'
      : by === 'heir' && last !== null && farms[k] === last
        ? 'as the heir of the last'
        : by === 'term'
          ? `by the meeting, for ${OFFICE.term} years`
          : 'by the meeting';
  log(st, `${fullName(st.pawns[cands[k]])} is chosen alderman of ${s.name}, ${how}.`, {
    kind: 'alderman',
    pawn: cands[k],
    village: s.id,
  });
}
// Every village's office filled at the start of a game (Kim, 8 Dec 2026), as its meeting would fill it, so that a village has an
// alderman to give leave (a torp's, sim/torp) from the first day, not only from its first autumn meeting. A village with no
// settlement of the culture, or no holder, is left without one.
function seedAldermen(st: State) {
  if (!st.cenv || !st.cenv.settlements) return st;
  for (let v = 0; v < st.villages.length; v++) {
    const s = st.cenv.settlements[v];
    if (s) fillOffice(st, s, membersOf(st, v), false);
  }
  return st;
}
const CULTURE_STEP = VILLAGE_STEPS,
  MEETING_STAGES = VILLAGE_STEPS + 2;
// The villages whose turn is step n of the window (sim/occasions, villageTurn): f(k) for each, in order.
function villagesOfStep(st: State, n: number, f: (v: number) => void) {
  const villages = st.villages.length,
    year = cal(st.t).year,
    at = (j: number) => (((j + year) % villages) + villages) % villages; // the village on slot j (villageSlot's inverse)
  if (villages <= VILLAGE_STEPS) {
    if (n < villages) f(at(n));
    return;
  }
  for (
    let j = Math.ceil((n * villages) / VILLAGE_STEPS);
    j < villages && Math.floor((j * VILLAGE_STEPS) / villages) === n;
    j++
  )
    f(at(j));
}
function meetingStage(st: State, n: number) {
  const env = Customs.cultureEnv(st);
  env.t = st.t / YEAR;
  if (n === 0) {
    // before any village meets: the year's reckoning, the island's part (sim/reckoning), and the island's roles and standing, which
    // every meeting reads
    reckonIsland(st);
    refreshRoles(st);
    refreshStanding(st);
  }
  if (n < VILLAGE_STEPS)
    villagesOfStep(st, n, (v: number) => (villageMeeting(st, v), reckonVillage(st, v))); // its part after
  else if (n === CULTURE_STEP) {
    settleGatherings(st); // VB-294: once every village has chosen, who goes to which gathering this winter
    culturesYear(st);
  } else if (n === CULTURE_STEP + 1) {
    landMeeting(st);
    settlePastures(st); // the farms' claims on each other's pastures (Kim, 30 Dec 2026)
  }
}
VB.counter(
  'meetingWalk',
  "Pawn records walked by a village's meeting: its living, and at village 0's the island's (sim/lifecycle, VB-278)",
);
// The living of no settlement, who join village 0's meeting.
function homeless(st: State) {
  const all: Pawn[] = [];
  if (st.living === undefined) throw new Error('villageMeeting: the living are not built (st.living)');
  VB.count.meetingWalk += st.living.length;
  for (const id of st.living) if (st.pawns[id].household === null) all.push(st.pawns[id]);
  return all;
}
// Village v's meeting: its living's interests, its tie to its culture's centre, the causes its adults take up, and its meeting, whose lines
// go to the head of st.meetingLog. The living of no settlement have their interests and causes with village 0's.
// The causes taken up and let lapse among the pawns `all` at a village's meeting (sim/culture entrepreneurs).
function causesTaken(st: State, hk: ReturnType<typeof hooks>, all: Pawn[]) {
  const starters = Culture.entrepreneurs(
    Customs.cultureEnv(st),
    { ...hk, living: all.map((p) => p.id) },
    drawer(st.rng.culture),
  );
  for (const p of starters) causeTaken(st, p);
  for (const p of starters.lapsed) causeEnded(st, p);
}
// The causes of a village's people whose option has become its practice.
function causesWon(st: State, hk: ReturnType<typeof hooks>, people: Pawn[], dim: number, opt: number) {
  for (const p of people) {
    const a = p.advocate;
    if (!a || a.won || a.dim !== dim || a.opt !== opt) continue;
    a.won = true;
    Culture.endCause(Customs.cultureEnv(st), hk, p, a, 'won');
    causeEnded(st, p);
  }
}
// A custom decided while the village's alderman was away, now carried out (sim/society's decide): told, held to and its causes won, as
// at the meeting when he is at home.
on('customWaited', 'sim/meetings', (st: State, { village, dim, from, to, voices }) => {
  const s = Customs.cultureEnv(st).settlements[village],
    hk = hooks(st),
    d = Customs.DIMS[dim],
    text = `${s.name} carries out what was decided while its alderman was away: ${d.label.toLowerCase()} is now “${d.opts[to][1]}” (was “${d.opts[from][1]}”).`;
  log(st, text, { kind: 'custom', village });
  toMeetingLog(st, [{ year: cal(st.t).year, text }]);
  Culture.holdTo(voices, dim, from, to);
  causesWon(st, hk, membersOf(st, village), dim, to);
});
function villageMeeting(st: State, v: number) {
  const env = Customs.cultureEnv(st),
    s = env.settlements[v],
    c = cal(st.t);
  const people = membersOf(st, v); // its living, in id order (the order of st.living)
  usualRotation(st, st.villages[v]); // its usual rotation, the one most of its farms hold (sim/fields, VB-350)
  VB.count.meetingWalk += people.length;
  const all = people.slice();
  if (v === 0) all.push(...homeless(st));
  refreshInterests(st, all);
  if (s) updateTie(st, v, people);
  const hk = hooks(st);
  causesTaken(st, hk, all);
  if (!s) return;
  fillOffice(st, s, people); // with the office vacant, the meeting chooses its alderman first (VB-2130; Kim, 4 Dec 2026)
  if (!meets(st, st.villages[v])) return noMeeting(st, s, people);
  const out: MeetingLine[] = [];
  const ch = Culture.meeting(env, { ...hk, membersOf: (x) => (x === s ? people : membersOf(st, x.id)) }, s);
  const ballots = ballotsOf(st, s.id);
  for (const x of ch) {
    const d = Customs.DIMS[x.dim],
      b = ballots.find((e) => e.dim === x.dim),
      votes = b ? `, by ${tally(d, b, x.to, false)}` : '',
      txt = `At the ${s.name} meeting: ${d.label.toLowerCase()} is now “${d.opts[x.to][1]}” (was “${d.opts[x.from][1]}”)${votes}.`;
    log(st, txt, { kind: 'custom', village: s.id });
    out.push({ year: c.year, text: txt });
    causesWon(st, hk, people, x.dim, x.to);
  }
  // the customs that came close to changing (VB-082): the meeting log only, not the record, since nothing changed
  for (const b of ballots) {
    const y = leader(b.support),
      x = b.current;
    if (b.chosen !== x || y === x || ch.some((c) => c.dim === b.dim)) continue;
    const need = b.support[x] * (1 + b.need);
    if (need <= 0 || b.support[y] < NEAR * need) continue;
    const d = Customs.DIMS[b.dim];
    out.push({
      year: c.year,
      text: `At the ${s.name} meeting: ${d.label.toLowerCase()} stays “${d.opts[x][1]}”, narrowly: ${tally(d, b, y)}.`,
      close: true,
    });
  }
  // its meeting on its green today (sim/occasions)
  const held = st.occasions.find((o) => o.kind === 'meeting' && o.village === s.id && o.start <= st.t && st.t < o.end);
  holdersPropose(st, s); // the year's review, at the agenda's closing (VB-1770)
  const txt = routinesMeeting(st, s, held, people);
  if (txt) out.push({ year: c.year, text: txt });
  if (people.length) chooseGathering(st, s, quorumAt(st, s, held, people), people); // VB-294: its choice of gathering

  for (const text of Enforcement.hear(st, s, people)) out.push({ year: c.year, text }); // its cases (VB-315), before the office
  officeYear(st, s, people);
  toMeetingLog(st, out);
}
// The office and the year's reckonings, at the meeting's end or in a village that holds none.
function officeYear(st: State, s: Settlement, people: Pawn[]) {
  aldermanMeeting(st, s, people);
  giveLeave(st, s);
  M_sim_keep.meeting(st, st.villages[s.id]); // the keep's days owed to the alderman now in office (VB-463)
  M_sim_class.meeting(st, st.villages[s.id]); // the year's livelihoods reckoned, a village a step (VB-318)
}
// A village of one household holds no meeting (Kim, 10 Dec 2026): no customs voted, no routines, no cases; its head chooses its
// gathering alone, and the office and the year's reckonings go on.
function noMeeting(st: State, s: Settlement, people: Pawn[]) {
  if (people.length) chooseGathering(st, s, true, people);
  officeYear(st, s, people);
}
// A cause's end (VB-1112), told in the pawn's record with the last vote its village's meeting gave it (p.lastCause, Culture.endCause).
const pct = (x: number) => `${Math.round(x * 100)}%`;
// The votes on a custom at a meeting, as the log tells them (VB-082): read from the ballots sim/questions keeps (st.decisionLog), those of
// village v's meeting now (asked on this step, so at st.t), each {dim, current, chosen, support[], need: the share by which the leading
// way had to pass the practice}. A custom whose leading way came within NEAR of the support it needed (95% of it) came close.
const NEAR = 0.95;
const ballotsOf = (st: State, v: number): Ballot[] =>
  (st.decisionLog || []).filter((b) => b.t === st.t && b.kind === 'custom' && b.body === v && b.dim !== null);
const leader = (S: number[]) => S.reduce((y: number, v: number, j: number) => (v > S[y] ? j : y), 0);
// "“Any child” 46% against “Sons first” 31%; needed 25% more": way y against the practice the ballot was put to; without the ways'
// names where the line has named them
function tally(d: Dim, b: Ballot, y: number, named = true) {
  const x = b.current,
    way = (j: number) => (named ? `“${d.opts[j][1]}” ` : '');
  return `${way(y)}${pct(b.support[y])} against ${way(x)}${pct(b.support[x])}; it needed ${pct(b.need)} more`;
}
// A cause a pawn took up of itself (Culture.entrepreneurs), told in its record.
function causeTaken(st: State, p: Pawn) {
  const a = p.advocate;
  if (!a) throw new Error(`causeTaken: pawn ${p.id} argues no cause`);
  const d = Customs.DIMS[a.dim];
  personEvent(st, p.id, 'cause', `Took up the cause: ${d.label.toLowerCase()}, ${d.opts[a.opt][1].toLowerCase()}`, {
    reason: 'natural',
    village: settlementIdOf(st, p),
  });
}
function causeEnded(st: State, p: Pawn) {
  const lc = p.lastCause;
  if (!lc) throw new Error(`causeEnded: pawn ${p.id} has no cause ended`);
  const d = Customs.DIMS[lc.dim],
    years = Math.max(0, Math.round(lc.end - (lc.since ?? 0))),
    name = `${fullName(p)}'s cause, ${d.label.toLowerCase()}: ${d.opts[lc.opt][1].toLowerCase()}`,
    head =
      lc.how === 'won'
        ? `${name}, has won: it is now the practice, after ${years} ${years === 1 ? 'year' : 'years'}`
        : `${name}, has lapsed after ${years} ${years === 1 ? 'year' : 'years'}`;
  const tail =
    lc.sup === null
      ? ''
      : `; at the last meeting it had ${pct(lc.sup)} against ${pct(lc.vs)} for ${d.opts[lc.vsOpt][1].toLowerCase()}` +
        (lc.how === 'won' || lc.need === null ? '' : `, and needed ${pct(lc.need)}`);
  personEvent(st, p.id, 'cause', `${head}${tail}.`, { reason: lc.how, village: settlementIdOf(st, p) });
}
function toMeetingLog(st: State, lines: MeetingLine[]) {
  st.meetingLog.unshift(...lines);
  st.meetingLog.length = Math.min(st.meetingLog.length, 30);
}
// The cultures that fill more than one gathering (VB-296; design.md, Customs drawn together): [{culture, hosts (ids, ascending)}] of the
// cultures whose villages go to two gatherings or more this winter, read from the villages' choices: candidates to split along them.
// Reads only; the split itself is the fission's.
function splitCandidates(st: State) {
  const out: { culture: number; hosts: number[] }[] = [];
  Customs.culturesOf(st).forEach((cu, ci) => {
    const hosts = new Set<number>();
    for (const s of Customs.cultureEnv(st).settlements) {
      const g = s.culture === ci ? st.villages[s.id].gathering : null;
      if (g && g.host !== null && g.host !== undefined) hosts.add(g.host);
    }
    if (hosts.size > 1) out.push({ culture: ci, hosts: [...hosts].sort((a, b) => a - b) });
  });
  return out;
}
VB.counter('splitCandidate', 'Cultures reported at the year as filling more than one gathering (sim/meetings, VB-296)');
// At 18:00, once all the villages have met: each culture's year, and a line when no meeting of this year changed anything.
function culturesYear(st: State) {
  const env = Customs.cultureEnv(st),
    hk = hooks(st),
    c = cal(st.t),
    out = [];
  for (const cu of Customs.culturesOf(st)) {
    const r = Culture.cultureYear(env, hk, cu);
    for (const x of r.changes) {
      // VB-1104: the line says which villages took the new custom up and which kept the old, not that it holds across the culture
      const d = Customs.DIMS[x.dim],
        names = (ids: number[]) => ids.map((id: number) => env.settlements[id].name).join(', '),
        took = x.took.length ? `taken up in ${names(x.took)}` : 'taken up in no village yet',
        kept = x.kept.length ? `; ${names(x.kept)} keeps “${d.opts[x.from][1]}”` : '',
        txt = `The ${cu.name} custom: ${d.label.toLowerCase()} is now “${d.opts[x.to][1]}” (was “${d.opts[x.from][1]}”), ${took}${kept}.`;
      log(st, txt, { kind: 'custom', village: cu.centres[0] });
      out.push({ year: c.year, text: txt });
    }
  }
  for (const x of splitCandidates(st)) {
    const cu = Customs.culturesOf(st)[x.culture],
      names = x.hosts.map((h) => st.villages[h].name).join(' and ');
    VB.count.splitCandidate++;
    log(st, `The ${cu.name} culture fills the gatherings of ${names}: a candidate to split.`, {
      kind: 'custom',
      village: cu.centres[0],
    });
  }
  if (!out.length && !st.meetingLog.some((e) => e.year === c.year && !e.close))
    out.push({ year: c.year, text: 'The meetings changed nothing this year.' });
  toMeetingLog(st, out);
  st.lastMeeting = st.t;
}
// The village's routines for the year (VB-257; design.md section 7, Village routines), at its meeting: with a quorum, at least half of
// those with a voice come to the green (the meeting's occasion, sim/occasions), the meeting chooses from the village work available
// (sim/plans) and sets them by its verb; without one, or when the choice is tied, it does not decide, and its culture's practice says
// what follows: no village work this year ('nothing') or last year's again ('asLastYear'), told in the log as a notable event of the
// village. A village with no one living holds no meeting, and its routines stand. Returns the log's line of a failure, or null.
const QUORUM = 0.5;
// Who of those with a voice came to the meeting o, and whether they make a quorum.
function attendance(st: State, s: Settlement, o: Occasion | undefined, people: Pawn[]) {
  let voices = 0,
    came = 0;
  for (const p of people) if (voiceOf(st, p, s) > 0) voices++;
  if (o) for (const id of o.come) if (st.pawns[id].alive && st.agents[id].occasion === o.id) came++;
  return { voices, came, quorum: voices > 0 && came >= voices * QUORUM };
}
const quorumAt = (st: State, s: Settlement, o: Occasion | undefined, people: Pawn[]) =>
  attendance(st, s, o, people).quorum;
// The meeting hears the work its routines left undone at their seasons' ends since the last (sim/routines plan.routineLeft), as a
// neglected stretch is named: a line in the village's record; the choice weighs it (chooseRoutines).
function neglected(st: State, v: Village) {
  const plan = villagePlan(st, v.id),
    R = plan.routineLeft,
    left = R && R.by === plan.routinesBy + plan.routinesYear ? R.days : {},
    parts = Object.keys(left)
      .filter((k) => left[k] > 0)
      .map((k) => `${left[k]} ${left[k] === 1 ? 'day' : 'days'} of ${VILLAGE_ROUTINES[k].label.toLowerCase()}`);
  if (parts.length)
    log(st, `The meeting of ${v.name} heard of the village's work left undone: ${parts.join('; ')}.`, {
      kind: 'workLeft',
      village: v.id,
    });
}
// ---- a holder proposes (VB-1770; design.md section 15, The meeting decides, a holder proposes) ----
// @state plan.proposed (a village's): [{by (a holder's pawn), year, what: 'routine' | 'lots' | 'churchgoing', value (a routine's key, or an option
//   of the custom of lots or of churchgoing)}], the agenda of the next meeting, one a holder a year; written by the verb `propose` and
//   cleared by the meeting, which tells each and its fate in the record. plan.lotsRule, plan.churchRule: the village's custom of lots, and
//   whether going to the rite is a duty, once its meeting has changed them (sim/customs).
// The meeting weighs a proposal by its procedure (sim/questions): a routine is taken up where the village has the work (the need and
// the work left over, and the holders' words), refused where it has none; the custom of lots by a vote of the households, each for the
// rule under which its own lot of a reference levy is least (the one in force on a tie); a duty to go to the rite likewise, each for it
// where its head holds holy days strictly rather than loosely (sim/faith). The proposal puts the question; no pawn has a ballot.
defineKind('routine', {
  procedure: 'vote',
  evaluate: (st: State, q) => ({ support: q.support, need: [0, 0] }),
  fallback: (st: State, q) => q.current,
});
defineKind('lots', {
  procedure: 'vote',
  evaluate: (st: State, q) => ({ support: q.support, need: q.support.map(() => Customs.PRACTICES.lots.malleability) }),
  fallback: (st: State, q) => q.current,
});
defineKind('churchgoing', {
  procedure: 'vote',
  evaluate: (st: State, q) => ({
    support: q.support,
    need: q.support.map(() => Customs.PRACTICES.churchgoing.malleability),
  }),
  fallback: (st: State, q) => q.current,
});
const CHURCH: string[] = Customs.PRACTICES.churchgoing.opts.map((o) => o[0]);
// @tunable DUTY: a head is for making the rite a duty when it holds holy days above `even`, and puts it to the meeting itself when it is
// `firm` or more from it (both Proposed: heads lie between 0.33 and 0.61, measured in years 1 to 3 on two small islands).
const DUTY = { even: 0.5, firm: 0.03 };
// How strictly the head of household hh holds holy days, 0 to 1, as it acts on it (sim/faith holds).
const devotion = (st: State, hh: Household, vid: number) =>
  hh.holder === null ? 0 : Faith.holds(st, hh.holder, 'holydays', vid);
const LOTS = Customs.PRACTICES.lots.opts.map((o) => o[0]);
const holdersOf = (st: State, vid: number) => {
  const out = [];
  for (const fid of st.villages[vid].farmsteads) {
    const hh = st.farmsteads[fid].household === null ? null : st.households[st.farmsteads[fid].household];
    if (hh && !hh.dissolved && hh.holder !== null && st.pawns[hh.holder].died === null) out.push(hh);
  }
  return out;
};
// Has village v's meeting of this year been held: its routines set since the founders'.
const heldThisYear = (st: State, plan: VillagePlan) =>
  plan.routinesBy !== 'founded' && plan.routinesYear === cal(st.t).year;
// propose(village, {what: 'routine', routine} | {what: 'lots' | 'churchgoing', rule}): a holder of the village puts it on the next meeting's agenda.
register('propose', {
  name: 'Propose',
  does: "Put a routine or a rule on the village meeting's agenda.",
  check: (st, c) => {
    const vid = c.target,
      plan = Number.isInteger(vid) ? st.plans.villages.get(vid) : undefined,
      a = c.args || {};
    if (!plan) return `village ${vid} has no plan`;
    if (notLivingWhy(st, c.actor)) return notLivingWhy(st, c.actor);
    const p = st.pawns[c.actor];
    if (!isHolder(st, c.actor) || p.household === null || villageOf(st, p) !== vid)
      return `pawn ${c.actor} is not a holder of village ${vid}`;
    if (heldThisYear(st, plan)) return `the meeting of ${st.villages[vid].name} has been held this year`;
    const y = cal(st.t).year;
    if ((plan.proposed || []).some((x) => x.by === c.actor && x.year === y)) return 'a holder proposes once a year';
    if (a.what === 'routine')
      return Object.hasOwn(VILLAGE_ROUTINES, a.routine) ? null : `there is no routine ${a.routine}`;
    if (a.what === 'lots') {
      if (!LOTS.includes(a.rule)) return `there is no custom of lots ${a.rule}`;
      return a.rule === Customs.lotsRule(st, vid) ? 'the lots are split so already' : null;
    }
    if (a.what === 'churchgoing') {
      if (!CHURCH.includes(a.rule)) return `there is no rule of churchgoing ${a.rule}`;
      return a.rule === Customs.churchRule(st, vid) ? 'that is the village’s rule already' : null;
    }
    return 'a holder proposes a routine, the lots or churchgoing';
  },
  run: (st, c) => {
    const plan = villagePlan(st, c.target),
      a = c.args;
    if (!a) throw new Error(`propose: no args for village ${c.target}`);
    (plan.proposed = plan.proposed || []).push({
      by: c.actor,
      year: cal(st.t).year,
      what: a.what,
      value: a.what === 'routine' ? a.routine : a.rule,
    });
  },
});
// The lots each household of village vid would bear of a reference levy under each custom, [Map household id -> lot] by option.
function lotsUnder(st: State, vid: number) {
  const D = Math.max(1, holdersOf(st, vid).length * 2),
    split = M_sim_levies.split;
  return LOTS.map((rule) => new Map(split(st, vid, D, rule)[0]));
}
// The default author of each holder's year's review (a decision point, sim/points; its deadline the agenda's closing, as the meeting
// begins): one proposal a holder who has made none, by its own judgement: a routine it needs and lacks hands for (the village's work not
// yet its routine, a farm with more than two fields to each adult), else to make the rite a duty or free again where its head holds holy days
// firmly to either side (DUTY) and is not on its own commands, else the custom of lots under which its lot is lighter by a day.
function holdersPropose(st: State, s: Settlement) {
  const v = st.villages[s.id],
    plan = st.plans.villages.get(s.id),
    y = cal(st.t).year;
  if (!plan || heldThisYear(st, plan)) return;
  let lots: ReturnType<typeof lotsUnder> | null = null;
  for (const hh of holdersOf(st, s.id)) {
    if ((plan.proposed || []).some((x) => x.by === hh.holder && x.year === y)) continue;
    const adults = hh.members.filter((id: number) => st.pawns[id].died === null && ofAge(st, st.pawns[id])).length,
      fields = hh.farmstead === null ? 0 : st.farmsteads[hh.farmstead].fields.length;
    let best: [number, string] | null = null;
    if (fields > 2 * adults)
      for (const k of Object.keys(VILLAGE_ROUTINES)) {
        const R = VILLAGE_ROUTINES[k];
        if (holdsRoutine(plan, k) || !R.available(st, v)) continue;
        const n = R.need(st, v);
        if (n > 0 && (best === null || n > best[0])) best = [n, k];
      }
    const cmd = { actor: hh.holder, verb: 'propose', target: s.id, source: 'pawn' } as const;
    if (best) {
      issue(st, { ...cmd, args: { what: 'routine', routine: best[1] } });
      continue;
    }
    const x = devotion(st, hh, s.id),
      rule = Math.abs(x - DUTY.even) < DUTY.firm ? null : x > DUTY.even ? 'bound' : 'free';
    if (rule && rule !== Customs.churchRule(st, s.id) && !unplanned(st, hh.holder)) {
      issue(st, { ...cmd, args: { what: 'churchgoing', rule } });
      continue;
    }
    const table = (lots = lots || lotsUnder(st, s.id));
    const now = LOTS.indexOf(Customs.lotsRule(st, s.id)),
      own = (j: number) => table[j].get(hh.id) || 0;
    let j = now;
    for (let i = 0; i < LOTS.length; i++) if (own(i) < own(j)) j = i;
    if (j !== now && own(now) - own(j) >= 1) issue(st, { ...cmd, args: { what: 'lots', rule: LOTS[j] } });
  }
}
const CHURCH_WORDS: Record<string, string> = { bound: 'a duty of every household', free: 'as each wishes' };
// A proposal in the record's words.
function proposalWords(x: Proposal) {
  if (x.what === 'routine') return VILLAGE_ROUTINES[x.value].label.toLowerCase();
  if (x.what === 'churchgoing') return `that going to the rite be ${CHURCH_WORDS[x.value]}`;
  return `that levy lots be split: ${Customs.PRACTICES.lots.opts[LOTS.indexOf(x.value)][1].toLowerCase()}`;
}
// The agenda's proposals of this year weighed at the meeting of village s (`decides`: it has a quorum), each told in the record with its
// fate; returns {routine: holders who proposed it} of those taken up, for the choice's weighing. The agenda is cleared.
function weighProposals(st: State, s: Settlement, decides: boolean): Record<string, number> {
  const v = st.villages[s.id],
    plan = villagePlan(st, s.id),
    y = cal(st.t).year,
    list = (plan.proposed || []).filter((x) => x.year === y),
    taken: Record<string, number> = {},
    said = (x: Proposal, fate: string) =>
      log(st, `${fullName(st.pawns[x.by])} proposed to the ${s.name} meeting ${proposalWords(x)}; ${fate}.`, {
        kind: 'proposal',
        village: s.id,
        pawn: x.by,
        what: x.what,
        value: x.value,
      });
  plan.proposed = [];
  for (const x of list) {
    if (!decides) {
      said(x, 'the meeting did not decide');
      continue;
    }
    if (x.what !== 'routine') continue;
    const R = VILLAGE_ROUTINES[x.value],
      n = list.filter((z) => z.what === 'routine' && z.value === x.value).length,
      avail = R.available(st, v),
      left =
        plan.routineLeft && plan.routineLeft.by === plan.routinesBy + plan.routinesYear ? plan.routineLeft.days : {},
      w = avail ? R.need(st, v) + (left[x.value] || 0) + n : 0,
      take = ask(st, { kind: 'routine', body: s.id, current: 0, options: 2, support: [avail ? 0 : n, w] });
    if (take === 1) taken[x.value] = n;
    said(x, take === 1 ? 'the meeting took it up' : 'the meeting refused it: the village has no such work');
  }
  const lotsList = list.filter((x) => x.what === 'lots');
  if (decides && lotsList.length) {
    const lots = lotsUnder(st, s.id),
      now = LOTS.indexOf(Customs.lotsRule(st, s.id)),
      support = LOTS.map(() => 0);
    for (const hh of holdersOf(st, s.id)) {
      let j = now;
      for (let i = 0; i < LOTS.length; i++) if ((lots[i].get(hh.id) || 0) < (lots[j].get(hh.id) || 0)) j = i;
      support[j]++;
    }
    // the question is put once for each rule proposed, the best supported first
    const rules = [...new Set(lotsList.map((x) => LOTS.indexOf(x.value)))].sort(
      (a, b) => support[b] - support[a] || a - b,
    );
    let chosen = now;
    for (const j of rules) {
      const sup = support.map((n, i) => (i === now || i === j ? n : 0));
      if (ask(st, { kind: 'lots', body: s.id, current: now, options: LOTS.length, support: sup }) === j) {
        chosen = j;
        break;
      }
    }
    for (const x of lotsList)
      said(x, LOTS.indexOf(x.value) === chosen ? 'the meeting adopted it' : 'the meeting kept the custom of lots');
    if (chosen !== now) {
      plan.lotsRule = LOTS[chosen];
      log(
        st,
        `At the ${s.name} meeting: levy lots are now split “${Customs.PRACTICES.lots.opts[chosen][1].toLowerCase()}”.`,
        { kind: 'custom', village: s.id },
      );
    }
  }
  if (decides) weighChurch(st, s, list, said);
  return taken;
}
// The proposals on going to the rite weighed: a voice a household, for the duty where its head holds holy days strictly rather than loosely.
function weighChurch(st: State, s: Settlement, list: Proposal[], said: (x: Proposal, fate: string) => void) {
  const asked = list.filter((x) => x.what === 'churchgoing'),
    now = CHURCH.indexOf(Customs.churchRule(st, s.id));
  if (!asked.length) return;
  const support = CHURCH.map(() => 0);
  for (const hh of holdersOf(st, s.id)) support[devotion(st, hh, s.id) > DUTY.even ? CHURCH.indexOf('bound') : 0]++;
  const chosen = ask(st, { kind: 'churchgoing', body: s.id, current: now, options: CHURCH.length, support });
  for (const x of asked)
    said(x, CHURCH.indexOf(x.value) === chosen ? 'the meeting adopted it' : 'the meeting kept its rule');
  if (chosen === now || chosen === null) return;
  Customs.setChurchRule(st, s.id, CHURCH[chosen]);
  log(st, `At the ${s.name} meeting: going to the season’s rite is now ${CHURCH_WORDS[CHURCH[chosen]]}.`, {
    kind: 'custom',
    village: s.id,
  });
}
function routinesMeeting(st: State, s: Settlement, o: Occasion | undefined, people: Pawn[] = membersOf(st, s.id)) {
  const v = st.villages[s.id];
  if (!v || !people.length) return null;
  const { voices, came, quorum } = attendance(st, s, o, people),
    taken = weighProposals(st, s, quorum),
    list = quorum ? chooseRoutines(st, v, false, taken) : null;
  neglected(st, v); // the work the routines left undone, heard before the choice (VB-1768)
  if (list) {
    actFor(st, s.id, { verb: 'routines', args: { routines: list, by: 'meeting' } }); // through its alderman (VB-2130)
    return null;
  }
  const by = Customs.practiceOf(Customs.cultureAt(st, s.id), 'noDecision'),
    plan = villagePlan(st, s.id);
  const kept = by === 'asLastYear' ? routinesOf(plan) : [];
  actFor(st, s.id, { verb: 'routines', args: { routines: kept, by } });
  const why = quorum
    ? "was split evenly over the village's work"
    : `had no quorum (${came} of ${voices} ${voices === 1 ? 'voice' : 'voices'} there)`;
  const work = kept.map((k: string | number) => VILLAGE_ROUTINES[k].label.toLowerCase()).join(', ');
  const then =
    by === 'asLastYear'
      ? kept.length
        ? `the village keeps last year's work: ${work}`
        : "the village keeps last year's work, which was none"
      : v.fence.length
        ? 'no village work this year, and the village fence goes unmended'
        : 'no village work this year';
  const txt = `The ${s.name} meeting ${why} and did not decide: ${then}.`;
  log(st, txt, { kind: 'meetingFailed', village: s.id, n: came, of: voices });
  return txt;
}
function holdMeetings(st: State) {
  for (let n = 0; n <= CULTURE_STEP; n++) meetingStage(st, n);
} // not the land meeting
// The drift of attitudes (VB-201) runs, on its nights (DRIFT_DAYS), over the night's 6-minute steps after midnight, a settlement a step (Rules for cost, 5):
// settlement k of the culture on step 1 + k % NIGHT_STEPS of the day, the living of no settlement on step 1. Nothing is saved: the step of
// the day says what is due, so a run loaded between two steps does the rest.
const NIGHT_STEPS = 40;
// The drift runs on one night in DRIFT_DAYS, a game week, with that many days' step (Kim, 10 Dec 2026: a speed's sake; it cost about
// 6% of a late game day run nightly).
const DRIFT_DAYS = 4;
// Called on steps 1 to NIGHT_STEPS of the day only (sim/clock, CALENDAR: nightCulture).
function nightCulture(st: State, step: number) {
  if (Math.floor(st.t / DAY) % DRIFT_DAYS !== 0) return;
  const env = Customs.cultureEnv(st),
    hk = hooks(st),
    rand = drawer(st.rng.culture),
    dt = DRIFT_DAYS / YEAR_DAYS;
  env.t = st.t / YEAR;
  env.driftMul = st.driftMul;
  if (step === 1) Attitudes.settlementStep(env, hk, dt, rand, null);
  for (let k = step - 1; k < env.settlements.length; k += NIGHT_STEPS)
    Attitudes.settlementStep(env, hk, dt, rand, env.settlements[k]);
}
// When the year's meetings begin (the calendar's, sim/clock): autumn's tenth day at noon, the agenda closing then (VB-1757: the year's
// review, a decision point, sim/points)
const MEETING = Object.freeze({ season: 2, sday: 9, hour: 12 });
const X_PAGE = ['holdMeetings'] as const;
export {
  X_PAGE as PAGE,
  MEETING,
  seedAldermen,
  villagesOfStep,
  holdMeetings,
  meetingStage,
  routinesMeeting,
  weighProposals,
  MEETING_STAGES,
  nightCulture,
  NIGHT_STEPS,
  DRIFT_DAYS,
};
