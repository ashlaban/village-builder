// @sys sim/parish [agency]: a church a village raises together (Kim, 27 Dec 2026: "Village together, or a rich farm"): the question at its yearly
import type { State, Village, PlanStep, ProjectPlan, Facility } from '../types.ts';
import type { Post } from './kinds.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { cal, ECON } from './rules.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { ask, defineKind } from './questions.ts';
import { issue } from './commands.ts';
import { log } from './records.ts';
import { of as traitOf } from './traits.ts';
import { margin } from './spare.ts';
import { OUTER } from './days.ts';
import { fetchTimber, TRIP_HOURS } from './building.ts';
import { sharedRule } from './tasks.ts';
import { declareRoutine } from './routinekinds.ts';
import type { ProjectSpec } from './projectplans.ts';
import * as Projects from './projects.ts';
import * as Records from './facilityrecords.ts';
import * as Works from './works.ts';
import * as Stone from './churchstone.ts';
// meeting, the routine by which its alderman lays the church out and its farms owe days of work on it, and the timber fetched to it. Where a
// church may stand, its sizes, its cost and the standing it gives are sim/works'; a farm rich enough may still give one alone.
declare module '../types.ts' {
  interface Village {
    parish?: { kind: string; year: number };
  }
}
M_sim_eventkinds.eventKinds('sim/parish', { churchVote: {}, churchCalled: {} }); // the meeting's vote on raising a church; its alderman's own call
// @tunable PARISH: `farms`, the occupied farms a village has before the question is put; `years`, the years its farms' days of work (a routine's
// lots at the most a season, OUTER.lotMax) may take, which sets the largest size put to the vote; `piety`, the piety from which a holder
// speaks for it (all Proposed).
const PARISH = { farms: 3, years: 2, piety: 0.4 };
const SEASONS = 4;
// @state village.parish: the church its meeting has agreed to raise: {kind (a size of sim/works CHURCHES, or sim/churchstone's WHAT: its
// own church's walls in stone), year (of cal, the vote's)}, absent
//   when none is agreed or it stands. Written only here.
// @notstock village.parish: a decision, no quantity

// ---- the meeting's question ----
defineKind('church', {
  procedure: 'vote',
  evaluate: (st: State, q) => ({ support: q.support, need: [0, 0] }),
  fallback: (st: State, q) => q.current,
});
const farmsOf = (st: State, v: Village) =>
  v.farmsteads.flatMap((id) => {
    const hh = st.farmsteads[id].household;
    return hh === null || st.households[hh].dissolved ? [] : [st.households[hh]];
  });
// The hours of work of `steps`, the felling and carrying of the timber they still lack, and the breaking of the stone, with them.
const hoursOf = (steps: PlanStep[]) =>
  steps.reduce(
    (n, s) =>
      n +
      (s.hours ?? 0) +
      (Projects.lacks(s, s.timber) / ECON.woodPerTrip) * TRIP_HOURS +
      Projects.stoneShort(s) * Stone.LOAD,
    0,
  );
const stagesOf = (st: State, kind: string, tile: number) =>
  Records.stepsOn(st, kind, null, { tile, stage: 0, done: 0 } as Facility).steps;
// The hours its farms' days of work come to in PARISH.years
const handsOf = (st: State, v: Village) => PARISH.years * SEASONS * OUTER.lotMax * OUTER.hours * farmsOf(st, v).length;
// The largest church village v has the people for, a place for, and the hands to raise in PARISH.years, or null.
function sizeFor(st: State, v: Village) {
  const hours = handsOf(st, v);
  for (const kind of [...Works.CHURCHES].reverse())
    if (hoursOf(stagesOf(st, kind, v.center)) <= hours && Works.villageSite(st, v, kind) >= 0) return kind;
  return null;
}
// The church village v raised, once it has stood a while in timber, where its farms' days would lay its walls in stone in PARISH.years;
// null for none, or one no stone is near.
function stoneFor(st: State, v: Village) {
  const own = Works.churchOf(st, v.id);
  if (!own || own.from !== undefined || !Stone.due(st, own) || Stone.wallsWhy(st, own, v.id)) return null;
  return hoursOf(Stone.steps(own)) <= handsOf(st, v) ? own : null;
}
// Village vi's part of its yearly meeting, after its year's reckoning (sim/reckoning): the question of a church, while it could raise one and has
// agreed to none. A holder speaks for it who is pious enough and whose household has grain beyond its own need, since its people give
// their days; for walls of stone, grain beyond two years' need, as stone is for a village that does well (Proposed); more for than against decides it.
function meeting(st: State, v: Village) {
  if (!v || v.dissolved || v.parish || Works.churchPlan(st, v)) return;
  const hhs = farmsOf(st, v);
  if (hhs.length < PARISH.farms) return;
  const kind = sizeFor(st, v) ?? (stoneFor(st, v) ? Stone.WHAT : null);
  if (!kind) return;
  const S = [0, 0],
    keep = kind === Stone.WHAT ? 'sell' : 'hire';
  for (const hh of hhs) {
    if (hh.holder === null) continue;
    S[traitOf(st, hh.holder, 'piety') >= PARISH.piety && margin(st, hh, keep) > 0 ? 1 : 0]++;
  }
  const yes = ask(st, { kind: 'church', body: v.id, current: 0, options: 2, support: S }) === 1,
    what = kind === Stone.WHAT ? 'lay the walls of its church in stone' : `raise ${Works.NAMES[kind]} together`,
    text = `The ${v.name} meeting ${yes ? 'agrees to' : 'will not'} ${what}, ${S[1]} to ${S[0]}.`;
  log(st, text, { kind: 'churchVote', village: v.id, n: S[1] });
  if (yes) v.parish = { kind, year: cal(st.t).year };
}
// ---- the alderman's own call (Kim, 28 Dec 2026: "Alderman plans a church") ----
// Why the alderman of village v may not have it raise a church of `kind` now, at tile t where he names one, or lay the walls of its own in stone
// (Stone.WHAT), or null: a size its farms can raise as the meeting reckons it (the people, the place, the hands), no vote asked. What a farm
// gave is walled by a farm.
function callWhy(st: State, v: Village, kind: string, t?: number): string | null {
  const farms = farmsOf(st, v).length,
    own = Works.churchOf(st, v.id),
    stone = kind === Stone.WHAT;
  if (!stone && !Works.CHURCHES.includes(kind)) return `there is no church called ${kind}`;
  if (farms < PARISH.farms) return `a village of ${PARISH.farms} farms or more raises a church together`;
  if (Works.churchPlan(st, v)) return 'the village is at work on its church already';
  if (stone && own && own.from !== undefined) return 'a farm gave the church, and a farm gives its walls';
  const why = stone ? Stone.wallsWhy(st, own, v.id) : Works.villageWhy(st, v, kind, t);
  if (why) return why;
  const hours = hoursOf(stone && own ? Stone.steps(own) : stagesOf(st, kind, t ?? own?.tile ?? v.center));
  return hours > handsOf(st, v) ? `it is more than ${farms} farms can do in ${PARISH.years} years` : null;
}
// ---- the work ----
// The church agreed to, as its alderman would lay it out, or the one he calls for himself (`kind`, at tile `at` or where the village would
// have it): none while one is under way or it has no place now
function project(st: State, v: Village, at = -1, kind?: string): ProjectSpec | null {
  if (kind !== undefined) {
    const t = at >= 0 || kind === Stone.WHAT ? at : Works.villageSite(st, v, kind);
    if ((t < 0 && kind !== Stone.WHAT) || callWhy(st, v, kind, t < 0 ? undefined : t)) return null;
    return kind === Stone.WHAT
      ? { what: Stone.WHAT, started: st.t, steps: Stone.steps(Works.churchOf(st, v.id)!) }
      : { what: 'facility', started: st.t, steps: stagesOf(st, kind, t) };
  }
  if (!v.parish || Works.churchPlan(st, v)) return null;
  if (v.parish.kind === Stone.WHAT) {
    const own = stoneFor(st, v);
    return own && { what: Stone.WHAT, started: st.t, steps: Stone.steps(own) };
  }
  const tile = Works.villageSite(st, v, v.parish.kind);
  return tile < 0 ? null : { what: 'facility', started: st.t, steps: stagesOf(st, v.parish.kind, tile) };
}
// Its plan made; what the meeting had agreed to is done with, whichever the alderman began
function begun(st: State, v: Village, plan: ProjectPlan, called?: string) {
  const kind = called ?? v.parish?.kind;
  if (!kind) throw new Error(`parish: ${v.name} has agreed to no church`);
  if (called && v.parish?.kind !== called) {
    const what =
      called === Stone.WHAT ? 'lay the walls of its church in stone' : `raise ${Works.NAMES[called]} together`;
    log(st, `The alderman of ${v.name} has the village ${what}.`, { kind: 'churchCalled', village: v.id });
  }
  if (kind === Stone.WHAT) plan.facility = Records.at(st, Projects.workStep(plan.steps[0]).place)?.id;
  else Works.raiseTogether(st, v, plan, kind, Projects.workStep(plan.steps[0]).place);
  v.parish = undefined;
}
// The village's routine: the days its farms owe are laid by it (sim/levies). The meeting agrees to a church by a vote of its own, or its alderman
// calls for it, so he may begin it whatever else the village does this year; weighed over the others, so a church begun is finished.
declareRoutine('church', 50, {
  label: 'Raising a church',
  meeting: true,
  kinds: Object.freeze([]),
  available: (st: State, v: Village) => !!v.parish || !!Works.churchPlan(st, v),
  need: (st: State, v: Village) => farmsOf(st, v).length + 1,
  left: (st: State, v: Village) => {
    const plan = Works.churchPlan(st, v);
    return plan ? hoursOf(plan.steps.slice(plan.open)) : 0;
  },
  ownCall: () => true,
  layout: {
    name: 'church',
    project,
    why: (st: State, v: Village, at = -1, kind?: string) =>
      kind === undefined ? null : callWhy(st, v, kind, at < 0 ? undefined : at),
    made: begun,
  },
  review: (st, chosen, plan, v, a) => {
    if (a === null || !v.parish) return;
    // what stood in the way since the vote (a church given by a farm, the people gone): the meeting asks again
    if (!project(st, v)) v.parish = undefined;
    else issue(st, { actor: a, verb: 'layOut', target: v.id, args: { what: 'church' }, source: 'pawn' });
  },
});
// The timber the open stage waits for, felled in the village's wood by whoever of the village takes the trip (sim/building). A village with
// no wood finds none, and its church waits.
function timberWork(st: State, v: Village, at: unknown, c: Cal, post: Post) {
  const plan = Works.churchPlan(st, v),
    s = plan && plan.steps[plan.open];
  if (!plan || !s || !s.timber) return;
  const owner = { type: 'village' as const, id: v.id };
  fetchTimber(v, { key: `timber:v${v.id}.p${plan.id}`, site: s, need: s.timber, dest: s.place, owner }, post);
}
sharedRule('sim/parish', 'village', 90, timberWork);
export { PARISH, meeting, sizeFor, callWhy, hoursOf };
