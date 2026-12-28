// @sys sim/torpgrant [social]: the Decision "Grant the torp" (grant; docs/plans/VB-2159.md, docs/plans/decisions.md; Kim, 7 Dec 2026): a
//   head's torp for its child (sim/torp) stands roofed and empty, the home farm's, until the head grants it; the grant passes it to the
//   child, who moves in by its Decision "Move to the torp" (sim/moving; Kim, 8 Dec 2026), and books its worth as an advance on the
//   child's share of the granting household's estate (sim/terms, as a dowry is): the house at the grant, the animals led away at the
//   move. A head not played weighs it at its season review (VB-1793, sim/decisions; Terms.giftWeight); a head with a
//   controller (the player's) waits for it.
import type { State, Household, ProjectPlan } from '../types.ts';
import * as VB from '../vb.ts';
import { SHARES } from './rules.ts';
import { on, emit } from './events.ts';
import { issue } from './commands.ts';
import { declareDecision, type Prereq, type Effect } from './decisions.ts';
import * as Projects from './projects.ts';
import { cottageAt, livePlots, finished, stopped, unnamed } from './expansion.ts';
import { COTTAGE } from './cottageplan.ts';
import { landed } from './holding.ts';
import { ofAge } from './ages.ts';
import { opinionOf } from './relations.ts';
import {
  childrenOf,
  farmPractice,
  fullName,
  log,
  personEvent,
  atHousehold,
  spouseOf,
  headedBy,
  played,
} from './records.ts';
import { betrothedOf, spokenFor } from './unwed.ts';
import * as Terms from './terms.ts';
import * as Stores from './stores.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    torpGranted: { plan: ProjectPlan };
  }
}

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/torpgrant', {
  torpRoofed: { group: 'land' }, // the played head's torp waits for its grant
  torpGranted: { group: 'land' },
  crofter: { group: 'land', personal: true }, // granted a torp as its crofter, not as a child of its head
});

// @tunable GRANT (Kim, 8 Dec 2026): house, what the torp's house and ground count for against the child's share, in rations of customary
// worth: two fields' worth (SHARES.perField each). Beside it the animals the child leads away at their customary worth (sim/terms
// herdWorth, the dowry's measure); the plot's wood has no customary worth and counts nothing.
// `meant`, what a head not played adds to its weighing of the child the torp was cleared for (sim/decisions; Terms.giftWeight); `choices`,
// the most children offered for one torp
const GRANT = { house: 2 * SHARES.perField, meant: 0.1, choices: 4 };

// The torps household hh is building or has roofed for a child (sim/torp: a household's plot for its heir, VB-255; not a house by
// fields split off to an heir, VB-034, whose holder is its own).
// A torp granted waits for its child's move (plan.granted), and is not offered for grant again.
const torpsOf = (st: State, hh: Household): ProjectPlan[] =>
  Projects.projectsOf(st, 'household', hh.id).filter(
    (p: ProjectPlan) => p.what === 'plot' && p.by === hh.id && !p.split && p.granted === undefined,
  );
// ---- the state a plot under way is in ----
// One name for how far the plot of a new farm has come (a village's, a household's for its heir, a torp), worked out from its plan and
// never stored; the plan is closed as its people move in (sim/cottage). Its last step stays open once the roof is on, so read this,
// not the step, for whether anything is left to build:
//   clearing  its land is being cleared
//   building  its cottage is being raised
//   paused    its household has stopped the work while its surplus is gone (plan.paused, sim/projectmenu)
//   empty     the cottage is finished and nobody's yet: a torp its head has not granted, a village's plot with no one to have it
//   awaited   finished, and the one it is for is to move in (sim/moving)
type PlotState = 'clearing' | 'building' | 'paused' | 'empty' | 'awaited';
// A torp: cleared by a household for its heir, not a house by fields split off to one
const isTorp = (p: ProjectPlan) => p.by !== undefined && !p.split;
function plotState(p: ProjectPlan): PlotState {
  if (finished(p))
    return p.to === null || p.to === undefined || (isTorp(p) && p.granted === undefined) ? 'empty' : 'awaited';
  if (stopped(p)) return 'paused';
  return cottageAt(p) < 0 ? 'clearing' : 'building';
}
// A plot whose cottage is roofed, waiting for its one to move in: a torp once its head has granted it.
const waiting = (p: ProjectPlan) => plotState(p) === 'awaited';
// The roofed plot pawn id (or its spouse) is to have, or null.
function roofedOf(st: State, id: number) {
  const sp = spouseOf(st, id);
  for (const v of st.villages)
    for (const p of livePlots(st, v)) if (waiting(p) && (p.to === id || (sp !== null && p.to === sp))) return p;
  return null;
}
// Who may be granted torp p of household hh: the child it was cleared for (plot.to, else its intended) first, then any other grown
// child of the head living in the household (Kim, 11 Dec 2026: a torp held back from one may go to a third or fourth child); each one
// alive, of age and married or betrothed (a torp begun for a youth waits roofed until it is grown and wed: Kim, 13-14 Dec 2026), neither it
// nor its spouse holding a farm (sim/holding), nor it or its other half waiting to move into a cottage already
// theirs (roofedOf). `now` false: also the children who may take it once grown and wed, for whom it waits.
const meantOf = (p: ProjectPlan) => p.to ?? p.intended;
// Pawn id's other half, wed or betrothed, or null.
const mateOf = (st: State, id: number) => {
  const b = betrothedOf(st, id);
  return spouseOf(st, id) ?? (b && (b.man === id ? b.woman : b.man));
};
// Whether the one torp p was cleared for can take it no more: dead, on land of its own, or gone from the household that cleared it.
function lostOne(st: State, p: ProjectPlan) {
  const id = meantOf(p),
    q = id === undefined || id === null ? null : st.pawns[id];
  return !!q && (!q.alive || q.household !== p.by || landed(st, q.id));
}
// Whether torp p is for whoever its head chooses: cleared with no one named (Kim, 28 Dec 2026: it may be let as well), or its one lost.
const forAnyone = (st: State, p: ProjectPlan) => unnamed(p) || lostOne(st, p);
// Married (a living spouse), or betrothed: a torp is granted to a couple, not to one alone (Kim, 14 Dec 2026: the grant waits); the
// betrothed on the promise of a torp marry once it is theirs (sim/betrothal), so their betrothal counts.
function granteesOf(st: State, hh: Household, p: ProjectPlan, now = true): number[] {
  const housed = (id: number) => {
    const mate = mateOf(st, id);
    return roofedOf(st, id) !== null || (mate !== null && roofedOf(st, mate) !== null);
  };
  const free = (id: number) =>
    st.pawns[id].alive && (!now || (ofAge(st, st.pawns[id]) && spokenFor(st, id))) && !landed(st, id) && !housed(id);
  const meant = meantOf(p),
    first = meant !== undefined && meant !== null && free(meant) ? [meant] : [];
  const others = childrenOf(st, hh.holder).filter(
    (id) => id !== meant && st.pawns[id].household === hh.id && (!now || st.pawns[id].role !== 'child') && free(id),
  );
  const kin = first.concat(others);
  if (!now) return kin.slice(0, GRANT.choices);
  // cleared for no one named, or the one it was cleared for has gone to another home: open to a crofter too (Kim, 27 and 28 Dec 2026)
  if (!forAnyone(st, p) && (kin.length || granteesOf(st, hh, p, false).length)) return kin.slice(0, GRANT.choices);
  if (kin.length) return kin.concat(croftersFor(st, hh, p, free)).slice(0, GRANT.choices);
  return croftersFor(st, hh, p, free).slice(0, GRANT.choices);
}
// A crofter for torp p of household hh, once no child of its head can take it, now or once grown and wed (Kim, 21 Dec 2026: "a roofed
// torp can go to any landless couple, own children first"; design 07: putting a crofter on it is as open to the head as granting it to
// a child): a couple of the torp's village or the home farm's, of age, wed or betrothed, holding no farm, one of each couple named (the
// husband where there is one); the ones the head thinks best of first. A read of those villages' households, only while a roofed torp
// waits with no child to take it.
function croftersFor(st: State, hh: Household, p: ProjectPlan, free: (id: number) => boolean): number[] {
  const head = hh.holder,
    seen = new Set<number>(),
    out: number[] = [],
    home = hh.farmstead === null ? null : st.farmsteads[hh.farmstead].village;
  for (const v of new Set([p.village, home])) {
    if (v === null || v === undefined || !st.villages[v]) continue;
    for (const fid of st.villages[v].farmsteads) {
      const h = st.farmsteads[fid].household,
        k = h === null ? null : st.households[h];
      if (!k || k.dissolved) continue;
      for (const id of k.members) {
        if (id === head || seen.has(id) || !free(id)) continue;
        const mate = mateOf(st, id);
        if (mate !== null) seen.add(mate);
        seen.add(id);
        out.push(mate !== null && st.pawns[mate].sex === 'm' && free(mate) ? mate : id);
      }
    }
  }
  const think = (id: number) => (head === null ? 0 : opinionOf(st, head, id));
  return out.sort((a, b) => think(b) - think(a) || a - b);
}
// Whether pawn id is a child of household hh's head: a torp granted to one is counted against its share; one granted to a crofter is not.
const kinOf = (st: State, hh: Household, id: number) => hh.holder !== null && childrenOf(st, hh.holder).includes(id);
// Whether a child of the head may take torp p, now or once grown and wed; and whether nobody may, neither a child nor a crofter.
const childFor = (st: State, hh: Household, p: ProjectPlan) => granteesOf(st, hh, p, false).length > 0;
const nobodyFor = (st: State, hh: Household, p: ProjectPlan) => !childFor(st, hh, p) && !granteesOf(st, hh, p).length;
// The roofed torps of household hh that no one can take, now or once grown and wed: for the played head's alert (page/ui2conds), each
// with its house tile.
function emptyTorps(st: State, hh: Household): { plan: number; house: number }[] {
  return torpsOf(st, hh)
    .filter((p) => finished(p) && nobodyFor(st, hh, p))
    .map((p) => ({ plan: p.id, house: Projects.stepOf(p, 'walls')!.place as number }));
}

// The roofed torps of household hh for anyone (forAnyone): {plan, house, was (whom it was cleared for, or null)}, for
// the played head's alert and the map (Kim, 27 Dec 2026).
function unusedTorps(st: State, hh: Household): { plan: number; house: number; was: number | null }[] {
  return torpsOf(st, hh)
    .filter((p) => finished(p) && forAnyone(st, p))
    .map((p) => ({ plan: p.id, house: Projects.stepOf(p, 'walls')!.place as number, was: meantOf(p) ?? null }));
}

declareDecision('grant', {
  label: 'Grant the torp',
  icon: 'land',
  title: (st, id, a: any) =>
    !Number.isInteger(a.to)
      ? 'Grant the torp'
      : childrenOf(st, id).includes(a.to)
        ? `Grant the torp to ${st.pawns[a.to].given}`
        : `Let the torp to ${fullName(st.pawns[a.to])}`,
  who: (st, id) => {
    const hh = headedBy(st, id);
    return !!hh && torpsOf(st, hh).length > 0;
  },
  options: (st, id) => {
    const hh = headedBy(st, id)!;
    return torpsOf(st, hh).flatMap((p) => granteesOf(st, hh, p).map((to) => ({ plan: p.id, to })));
  },
  prereqs: (st, id, a: any) => {
    const hh = headedBy(st, id),
      p = hh && torpsOf(st, hh).find((q) => q.id === a.plan);
    const stages = p ? Math.max(0, cottageAt(p)) : 0,
      can = !!p && Number.isInteger(a.to) && granteesOf(st, hh!, p).includes(a.to);
    const P: Prereq[] = [
      { k: 'roofed', sort: 'place', have: stages, need: COTTAGE.length, unit: 'stages', met: !!p && finished(p) },
      { k: 'free to take it', sort: 'position', have: can ? 1 : 0, need: 1, unit: '', met: can },
    ];
    return P;
  },
  preview: (st, id, a: any) => {
    const hh = headedBy(st, id);
    if (!hh || !Number.isInteger(a.to)) return null;
    const to = a.to as number,
      cu = farmPractice(st, st.farmsteads[hh.farmstead!]),
      E: Effect[] = [{ k: 'granted', pawn: to, place: 'torp' }];
    if (cu.heirCount !== 'one' && kinOf(st, hh, to)) E.push({ k: 'counted', pawn: to, n: GRANT.house, plus: 'herd' }); // the herd at the move (bookHerd)
    return E;
  },
  // @state plan.granted (a household's torp for its child): absent until its head grants it; the game hour of the grant. The torp is
  // then the child's to move into, by the Decision "Move to …" (sim/moving; Kim, 8 Dec 2026: the move chain takes the move over), and
  // the advance gets the animals led away at the move (bookHerd).
  // a head not played grants by its judgement at its season review (sim/decisions): its opinion of the child and its generosity
  weigh: (st, id, a: any) => {
    const hh = headedBy(st, id),
      p = hh && torpsOf(st, hh).find((q) => q.id === a.plan);
    if (!p || !Number.isInteger(a.to)) return 0;
    // own children first (Kim, 21 Dec 2026): it is held for any who may take it yet, but, once the one it was cleared for has gone, only
    // for one who can take it now, so that the house is lived in (Kim, 27 Dec 2026)
    if (
      !kinOf(st, hh, a.to) &&
      (forAnyone(st, p) ? granteesOf(st, hh, p).some((k) => kinOf(st, hh, k)) : childFor(st, hh, p))
    )
      return 0;
    return Terms.giftWeight(st, id, a.to) + (a.to === meantOf(p) ? GRANT.meant : 0);
  },
  take: (st, id, a: any) => {
    const hh = headedBy(st, id)!,
      p = torpsOf(st, hh).find((q) => q.id === a.plan)!,
      to = a.to as number;
    p.to = to;
    p.granted = st.t;
    VB.count.torpsGranted++;
    if (kinOf(st, hh, to)) {
      Terms.addAdvance(st, to, hh.id, GRANT.house);
      personEvent(st, to, 'share', `Was granted the torp, an advance of ${GRANT.house} on the share`, {
        n: GRANT.house,
        ...atHousehold(st, hh),
      });
    } else {
      p.crofter = true;
      personEvent(st, to, 'crofter', `Was granted the torp of ${st.farmsteads[hh.farmstead!].name} as its crofter`, {
        ...atHousehold(st, hh),
      });
    }
    // the village's line is the granter's act (the child's move is told once, by sim/cottage: VB-099)
    log(st, `${fullName(st.pawns[id])} grants the torp to ${fullName(st.pawns[to])}.`, {
      kind: 'torpGranted',
      pawn: id,
      ...atHousehold(st, hh),
    });
    emit(st, 'torpGranted', { plan: p }); // one not played moves in once it may (sim/moving)
    return `Granted the torp to ${fullName(st.pawns[to])}`;
  },
});
// The child `to` has moved into the torp granted by household `from`: the animals it led away (its new household's herd at its founding,
// at their customary worth) are added to its advance (Kim, 8 Dec 2026: the house and whatever is given at the move).
function bookHerd(st: State, to: number, from: number) {
  const h = st.pawns[to].household,
    nh = h === null ? null : st.households[h];
  if (!nh || nh.id === from || !kinOf(st, st.households[from], to)) return; // a crofter leads no animals away
  const herd = Math.round(Terms.herdWorth(st, nh));
  if (herd > 0) Terms.addAdvance(st, to, from, herd);
}
VB.counter('torpsGranted', 'Torps granted by their heads to a child through the Decision grant (sim/torpgrant)');

// A head not played grants by its judgement at its season review (sim/decisions reviewDecisions, VB-1793): a torp roofed for a child
// waits until it does, and while a child of the head may yet take it once grown and wed. A roofed torp nobody can take is handed
// on as before (sim/cottage: it passes to the village or stands empty): at the roof one no crofter could take either; after the review,
// which has weighed the crofters, any still not granted with no child to wait for.
function handOnUntaken(st: State, hh: Household, reviewed: boolean) {
  if (hh.dissolved || hh.holder === null || played(st, hh.holder)) return;
  for (const p of [...torpsOf(st, hh)])
    if (finished(p) && (reviewed ? !childFor(st, hh, p) : nobodyFor(st, hh, p)))
      issue(st, {
        actor: null,
        verb: 'finishCottage',
        target: p.plot,
        args: { village: p.village },
        source: 'construction',
      });
}
// The roof on a household's torp (sim/cottageplan): its head decides; a head not played at its season review.
on('torpRoofed', 'sim/torpgrant', (st: State, d) => {
  const hh = d.plan.by === undefined ? null : st.households[d.plan.by];
  if (!hh || hh.dissolved || hh.holder === null) {
    issue(st, {
      actor: null,
      verb: 'finishCottage',
      target: d.plan.plot,
      args: { village: d.plan.village },
      source: 'construction',
    });
    return;
  }
  if (played(st, hh.holder)) {
    log(st, `The torp's roof is on: ${fullName(st.pawns[hh.holder])} may grant it.`, {
      kind: 'torpRoofed',
      pawn: hh.holder,
      ...atHousehold(st, hh),
    });
    return;
  }
  handOnUntaken(st, hh, false);
});
// At a household's season review (after sim/decisions' review has weighed the grants): a torp nobody can take is handed on.
on('seasonJudged', 'sim/torpgrant', (st: State, d) => handOnUntaken(st, d.hh, true));

export {
  GRANT,
  torpsOf,
  meantOf,
  forAnyone,
  granteesOf,
  bookHerd,
  emptyTorps,
  unusedTorps,
  isTorp,
  plotState,
  waiting,
  roofedOf,
};
