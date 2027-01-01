// @sys sim/lifecycle [agency]: deaths (the day's death rolls, killPawn), retirement, and the daily life step (ages, a holder's birthday told as the
import type { State, Pawn, Household, Village } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { TRAITS, DAY, YEAR } from './rules.ts';
import { emit } from './events.ts';
import { register } from './commands.ts';
import { trustOfHolder } from './ownership.ts';
import {
  holdingOf,
  notLivingWhy,
  trackRoles,
  spouseOf,
  leaveHousehold,
  unionOf,
  noteDeath,
  log,
  age,
  fullName,
  noteUnionEnd,
  atHousehold,
  lifeEvent,
  isHolder,
} from './records.ts';
import { dropTies } from './ties.ts';
import { setAtAge, yearRaised } from './traits.ts';
import { forget, dailyTies, endGoodwill } from './relations.ts';
import * as Stores from './stores.ts';
import { dayOfDeath, CAUSES, COLD } from './deaths.ts';
import { tileAt, placeOf, travelling } from './pose.ts';
import { stillAtDeath } from './agents.ts';
import { playerDied, clearMatchWish } from './player.ts';
import { funeral } from './occasions.ts';
import { heirRanking, successorOf } from './heirranking.ts';
import { transfer, heirFor, succession, comeOfAge, refreshRoles, setGuardian } from './heirs.ts';
import { closeTrust, wardsOfAge, inheritedHeld } from './trust.ts';
import { careForOrphans } from './service.ts';
import { conclude } from './offers.ts';
import { refreshStanding, standingSteps } from './society.ts';
import { finish } from './rests.ts';
import type { Rests } from './rests.ts';
import { atLeast, ofAge } from './ages.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    died: { pawn: number };
    holderYear: { pawn: number };
  }
}
//   event holderYear, coming of age, orphans, ties);
//   the village meetings are sim/meetings, the moving round sim/round, marriage and its offers sim/marriage (VB-876)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/lifecycle', {
  died: { group: 'life', notice: 'family', skip: 'family', word: 'deaths' },
});

// VB-1476: a dead pawn's grain stake is title, and passes at once (design.md, Title moves at once) where it lies (VB-1696): each part
// to the household of the house it lies at, the pawn's own or another's, else, with no household there, to that village's store.
function leaveStake(st: State, p: Pawn) {
  for (const [f, n] of Stores.stakeParts(p)) {
    const h = st.farmsteads[f].household,
      to = h !== null && !st.households[h].dissolved ? st.households[h] : st.villages[st.farmsteads[f].village];
    Stores.takeStakeAt(st, p, f, { kind: 'handingOn', estate: true, pawn: p.id });
    Stores.put(st, to, 'grain', n, { kind: 'handingOn', estate: true, pawn: p.id }, { [Stores.STAKE_CROP]: n });
  }
}
// The death hands its farm on and refreshes the roles of the pawns the handover touched only (VB-1369; sim/records trackRoles).
const killPawn = (st: State, id: number, cause = 'killed') => finish(deathOf(st, id, cause));
function* deathOf(st: State, id: number, cause: string): Rests {
  if (!st.pawns[id].alive) return;
  const sp = spouseOf(st, id),
    touched = trackRoles(st, sp !== null ? [sp] : [], () => killNow(st, id, cause));
  if (touched) refreshRoles(st, touched);
  yield;
  yield* standingSteps(st);
}
// A ward's dead guardian id is replaced by the next one in the house, or none (VB-1983)
function replaceGuardian(st: State, id: number) {
  if (!st.liveHouseholds)
    throw new Error(`replaceGuardian: no live households index for pawn ${id} (built at seed and load)`);
  for (const hid of st.liveHouseholds) {
    const g = st.households[hid];
    if (g.guardian !== id) continue;
    if (g.ward != null && st.pawns[g.ward]?.alive && !ofAge(st, st.pawns[g.ward])) setGuardian(st, g, g.ward);
    else g.guardian = null;
  }
}
// A farm dead pawn id was asked to take up and had not answered for (the basis `inheritance`, sim/marriage) was its own already: the
// offer lapses, and the farm falls to the next in line.
function unansweredHeir(st: State, id: number) {
  for (const o of st.offers.filter((x) => x.basis === 'inheritance' && x.to === id)) {
    const hh = st.households[o.gives.household];
    conclude(st, o, `${fullName(st.pawns[id])} has died`);
    if (!hh.dissolved && hh.holder === id) succession(st, hh, 'death');
  }
}
function killNow(st: State, id: number, cause: string) {
  const p = st.pawns[id];
  p.died = st.t;
  p.alive = false;
  emit(st, 'died', { pawn: id }); // its kin grieve (sim/mood, VB-062), before the death ends its union
  p.kinPush = null; // the round's pushes are cleared on the living only (VB-277)
  p.interest = null; // and its interests, which the village's meeting refreshes for the living only (VB-278)
  noteDeath(st, id);
  const a = st.agents[id],
    road = travelling(a) ? tileAt(st, ...placeOf(st, a)) : null; // it dies where it fell on the road (VB-287)
  stillAtDeath(st, a);
  clearMatchWish(st, id, id);
  playerDied(st, id, successorOf); // the player's pawn: its farm, spouse and friends are noted before the death erases them (VB-213)
  const u = unionOf(st, id);
  if (u) {
    u.end = st.t;
    noteUnionEnd(st, u);
  }
  dropTies(st, id);
  if (p.rel) forget(st, id);
  // a death in a cold house is told so (VB-327); the cause is the cause, the cold having lowered the health the hazard reads
  const cold = p.household !== null && st.households[p.household].cold > 0;
  lifeEvent(
    st,
    id,
    log(
      st,
      `${fullName(p)} of ${p.household !== null ? st.farmsteads[st.households[p.household].farmstead].name : 'the island'} ` +
        `${CAUSES[cause].log}${cold ? COLD : ''}, aged ${p.age}${road !== null ? ', on the road' : ''}.`,
      {
        kind: 'died',
        pawn: id,
        text: cause,
        ...(cold ? { cold: true } : {}),
        ...(p.household !== null ? atHousehold(st, st.households[p.household]) : {}),
        ...(road !== null ? { tile: road } : {}),
      },
    ),
  );
  funeral(st, id); // the next day's funeral ale, at the farm it leaves (sim/occasions, VB-126)
  const hh = p.household !== null ? st.households[p.household] : null;
  leaveStake(st, p);
  if (hh) {
    leaveHousehold(st, id, true);
    if (hh.holder === id) succession(st, hh, 'death');
  }
  const held = trustOfHolder(st, id); // a farm held in trust for it (VB-309): the trust ends, and succession as today
  if (held) {
    closeTrust(st, held, 'death');
    succession(st, st.households[held.household], 'death');
  }
  unansweredHeir(st, id);
  inheritedHeld(st);
  if (st.demand.includes(id)) st.demand = st.demand.filter((q) => q !== id); // the living who want out only (VB-1983)
  replaceGuardian(st, id);
  endGoodwill(st, id); // after succession, which passes a holder's share on
  if (u) st.rigDirty.add(u.a === id ? u.b : u.a); // the widowed's rig (VB-442); a farm left empty or inherited asks for its own redraw (sim/heirs)
}
// The heir a holder who retires hands the farm to, as at any handover (sim/heirs heirFor), or null
const retiresTo = (st: State, hh: Household) => heirFor(st, hh, heirRanking(st, hh), hh.holder);
function retireHolder(st: State, hhId: number) {
  const hh = st.households[hhId];
  if (!hh || hh.dissolved) return false;
  const heir = retiresTo(st, hh);
  if (heir === null) return false;
  const touched = trackRoles(st, [], () => {
    if (!ofAge(st, st.pawns[heir])) setGuardian(st, hh, heir);
    transfer(st, hh, heir, 'retirement');
    inheritedHeld(st);
  });
  if (touched) refreshRoles(st, touched);
  refreshStanding(st);
  return true;
}

VB.counter('walkDaily', 'Pawn records walked by dailyLife and Attitudes.settlementStep');
function dailyLife(st: State) {
  if (!st.living) throw new Error('dailyLife: no living index (built at seed and load)');
  VB.count.walkDaily += st.living.length;
  let holders: number[] | null = null,
    grown: number[] | null = null;
  for (const id of st.living) {
    const p = st.pawns[id];
    p.age = age(st, p);
    if (p.role === 'child' && atLeast(st, p, 'youth')) (grown || (grown = [])).push(id); // a child's role ends on its birthday (VB-1685)
    if (typeof p.leanDays === 'number' && atLeast(st, p, 'youth')) setAtAge(st, id); // its values set for good (sim/traits, VB-519)
    if ((st.t - p.born) % YEAR < DAY) {
      if (isHolder(st, id)) (holders || (holders = [])).push(id);
      if (!atLeast(st, p, 'youth')) yearRaised(st, id); // who raised it this year (sim/traits, VB-2257)
    }
  }
  // a holder's birthday: its day to consider handing the farm on (sim/asking, VB-824)
  if (grown) refreshRoles(st, grown);
  if (holders) for (const id of holders) emit(st, 'holderYear', { pawn: id });
  comeOfAge(st);
  wardsOfAge(st); // a ward of 18 goes back to the farm held in trust for it (sim/trust, VB-309)
  careForOrphans(st); // a household with no adult left takes in a guardian (sim/service)
  dailyTies(st);
}
// The day's death rolls, after the season's fading of relations (sim/clock, CALENDAR: dailyDeaths, while st.naturalDeaths).
// It may rest within a death, its farm handed on and its people's standing not yet all reckoned again, and after each (sim/rests).
const dailyDeaths = (st: State) => finish(deathSteps(st));
function* deathSteps(st: State): Rests {
  if (!st.living) throw new Error('dailyDeaths: no living index (built at seed and load)');
  VB.count.walkDaily += st.living.length;
  // Death splices the live index; visit the original ids once, in the original order.
  for (const id of st.living.slice()) {
    const p = st.pawns[id];
    if (p.alive) {
      const cause = dayOfDeath(st, p);
      if (cause) yield* deathOf(st, p.id, cause);
    }
  }
}
// The arguments of this module's verbs (sim/commands), declared beside their handlers: rows of src/types.ts's VerbArgs.
declare module '../types.ts' {
  interface VerbArgs {
    kill: Record<string, any>;
    retire: Record<string, any>;
  }
}
// ---- debug actions (source 'debug') ----
register('kill', {
  name: 'Kill',
  does: "A pawn dies (the debug drawer's hand).",
  sources: ['debug'],
  check: (st: State, c) => notLivingWhy(st, c.actor),
  run: (st: State, c) => killPawn(st, c.actor, 'killed'),
});
// retire: a holder hands the farm to the first heir
register('retire', {
  name: 'Retire',
  does: 'A holder hands the farm to the first heir.',
  sources: ['debug'],
  check: (st: State, c) => {
    const dead = notLivingWhy(st, c.actor);
    if (dead) return dead;
    const hh = holdingOf(st, c.actor);
    return !hh || hh.dissolved
      ? `pawn ${c.actor} holds no farm`
      : retiresTo(st, hh) === null
        ? 'the farm has no heir'
        : null;
  },
  run: (st: State, c) => {
    const hh = holdingOf(st, c.actor);
    if (!hh) throw new Error(`pawn ${c.actor} holds no farm`);
    return retireHolder(st, hh.id);
  },
});
const X_PAGE = ['killPawn', 'retireHolder'] as const;
export { X_PAGE as PAGE, killPawn, retireHolder, dailyLife, dailyDeaths, deathSteps };
