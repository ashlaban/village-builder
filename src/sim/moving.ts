// @sys sim/moving [agency]: the Decision "Move to …" (docs/plans/move-chain.md, `move`; Kim, 5 and 8 Dec 2026): a pawn whose new home is
//   ready moves there by this Decision, not at once. Its ways today: `farm`, an empty farm its claimant has mended (sim/farmclaims); `plot`,
//   a cottage roofed on a plot for the one who is to have it (sim/expansion, sim/allotment: a village's plot, or a house by an heir's own
//   fields; a settlers' party's site, its plot plan, sim/sites: one move-in for every new farm, Kim 14 Dec 2026); `service`, a place
//   promised (sim/service). Its prerequisites: the home ready; the head's yes for an unmarried child of the head leaving its household (Kim: a head may
//   refuse a grown child leaving; a married couple, a sibling or a servant leaves on its own), which a head gives unless it would be
//   left with no other grown hand at home; and a winter's food for those who go, from what they bring and their homes can
//   spare (Kim, 8 Dec 2026: they move only when they can survive; the start in grain is one rule for every way, sim/farmclaims
//   provisions). A pawn not played takes it as soon as it may, and each day after while it waits; a played one waits for the player.
import type { State, Pawn, ProjectPlan } from '../types.ts';
import * as VB from '../vb.ts';
import { YEAR, DAY, SEASON_DAYS } from './rules.ts';
import { on } from './events.ts';
import { issue } from './commands.ts';
import { declareDecision } from './decisions.ts';
import type { Prereq } from './decisions.ts';
import { spouseOf, played, childrenOf, fullName, headedBy } from './records.ts';
import { goesWith, landed } from './holding.ts';
import { LEAVE, leaveOf, askLeave, keepAt, headAsked, keptHome } from './leave.ts';
import { trustOf } from './ownership.ts';
import { BETROTH } from './betrothal.ts';
import { promisedOf, takePlace, dropPlace } from './service.ts';
import * as Sites from './sites.ts';
import { provisions as partyProvisions, takeProvisions } from './settle.ts';
import * as CL from './claims.ts';
import { claimOn, claimed, claimOf, mended, provisions, holds, moveIn, byRight, endClaim } from './farmclaims.ts';
import { livePlots, cottageAt } from './expansion.ts';
import { villageOf, COTTAGE } from './cottageplan.ts';
import { CROPS } from './crops.ts';
import { bookHerd, isTorp, roofedOf, waiting } from './torpgrant.ts';
import { atLeast, isHand } from './ages.ts';

type Way =
  | { way: 'farm'; farm: number }
  | { way: 'plot'; village: number; plot: number }
  | { way: 'service'; household: number };

// The mended farm pawn id (or its spouse) has claimed, waiting for them to move in, or null.
function mendedOf(st: State, id: number) {
  const f = claimOf(st, id),
    c = f && claimOn(st, f);
  return f && c && mended(c) ? f : null;
}
// A plot's number within its village (a plot plan has one).
function plotNo(p: ProjectPlan) {
  if (p.plot === undefined) throw new Error(`sim/moving: plot plan ${p.id} has no plot number`);
  return p.plot;
}
function waysOf(st: State, id: number): Way[] {
  const f = mendedOf(st, id),
    p = roofedOf(st, id),
    e = promisedOf(st, id);
  return [
    ...(f ? [{ way: 'farm' as const, farm: f.id }] : []),
    ...(p ? [{ way: 'plot' as const, village: villageOf(p), plot: plotNo(p) }] : []),
    ...(e ? [{ way: 'service' as const, household: e.household }] : []),
  ];
}
// Who goes to plot p's new farm: a settlers' party (sim/sites), else its one and their own (goesWith; Kim 14 Dec 2026: every new farm has
// a party, by default the couple and their children).
function partyOf(st: State, p: ProjectPlan): { all: number[]; followers: number[] } {
  const s = p.siteNo === undefined ? null : Sites.byId(st, p.siteNo);
  if (s && Sites.staked(s)) return Sites.movers(st, s);
  return { all: goesWith(st, p.to as number), followers: [] };
}
const plotOf = (st: State, w: { village: number; plot: number }) =>
  livePlots(st, st.villages[w.village]).find((p: ProjectPlan) => p.plot === w.plot && waiting(p)) || null;
const one = (k: string, sort: Prereq['sort'], have: number, need: number, unit = ''): Prereq => ({
  k,
  sort,
  have,
  need,
  unit,
  met: have >= need,
});
// The head whose yes pawn p needs to leave its household: only a child of its head or of the head's spouse, unmarried, needs one; or null.
function headOver(st: State, p: Pawn): number | null {
  const hh = p.household === null ? null : st.households[p.household];
  if (!hh || hh.holder === null || hh.holder === p.id || spouseOf(st, p.id) !== null) return null;
  const holder = hh.holder,
    heads = [holder, spouseOf(st, holder)];
  return heads.some((h) => h !== null && (p.father === h || p.mother === h)) ? holder : null;
}
// The head pawn p asks before it goes by way w: a played head is asked by anyone of its house who takes over a farm it has no right to
// (Kim, 28 Dec 2026: "In most cases a no should hold. Inheritance may be different"), and by nobody who takes the old family's; else as above.
function asked(st: State, p: Pawn, w: Way): number | null {
  const head = w.way === 'farm' ? headAsked(st, p.id) : null;
  if (head === null || w.way !== 'farm') return headOver(st, p);
  return byRight(st, st.farmsteads[w.farm], p.id) ? null : head;
}
// The head's yes for pawn id to leave its household (Kim, 5 Dec 2026: a head may refuse a grown child leaving): only a child of its head
// or of the head's spouse, unmarried, needs it; the head gives it unless it would be left with no other grown hand at home.
function headYes(st: State, id: number, w: Way) {
  const p = st.pawns[id],
    holder = asked(st, p, w);
  if (holder === null) return true;
  if (keptHome(st, id)) return false;
  if (headOver(st, p) === null) return true; // the word is its head's to say, and it has said nothing
  const hh = st.households[p.household!],
    goes = goesWith(st, id);
  return hh.members.some((m) => {
    const q = st.pawns[m];
    return m !== holder && !goes.includes(m) && isHand(st, q);
  });
}
// Why `by` cannot move to its home of `fields` fields now, by prerequisite: the home ready, the head's yes, a winter's food beyond the
// fields' seed for all who go (what they bring and their homes can spare: sim/farmclaims provisions).
function prereqsOf(st: State, by: number, w: Way, ready: boolean, what: string, fields: number) {
  const members = goesWith(st, by),
    seed = fields * CROPS.barley.seed,
    { n: have, rations } = provisions(st, fields, members, true),
    food = Math.ceil(((BETROTH.winter * YEAR) / DAY) * rations);
  return [
    one(what, 'place', ready ? 1 : 0, 1),
    one("the head's yes", 'social', headYes(st, by, w) ? 1 : 0, 1),
    one("a winter's food", 'material', Math.floor(Math.max(0, have - seed)), food, 'rations'),
  ];
}
// A mother whose child under a year lives with her: she goes into no service, which would leave it behind (a place promised meanwhile
// lapses after its season: movingDay placesDay).
const atBreast = (st: State, id: number) =>
  st.pawns[id].sex === 'f' &&
  childrenOf(st, id).some((c) => {
    const k = st.pawns[c];
    return k.alive && k.mother === id && k.born > st.t - YEAR && k.household === st.pawns[id].household;
  });
function prereqs(st: State, w: Way, by: number) {
  if (w.way === 'service') {
    // a place: the master's household still stands, its farm not held in trust by kin (nobody moves there: sim/heirs, the move verb);
    // its master feeds the servant, so no food is brought (sim/service)
    const hh = st.households[w.household];
    return [
      one('a place promised', 'place', hh && !hh.dissolved && hh.holder !== null && !trustOf(st, hh.id) ? 1 : 0, 1),
      one("the head's yes", 'social', headYes(st, by, w) ? 1 : 0, 1),
      one('no child at the breast', 'social', atBreast(st, by) ? 0 : 1, 1),
    ];
  }
  if (w.way === 'farm') {
    const f = st.farmsteads[w.farm],
      c = f && f.household === null ? claimOn(st, f) : null;
    return c
      ? prereqsOf(st, c.by, w, mended(c), 'the house mended', f.fields.length)
      : [one('the house mended', 'place', 0, 1)];
  }
  const p = plotOf(st, w),
    s = p?.siteNo === undefined ? null : Sites.byId(st, p.siteNo),
    over = s && Sites.staked(s) && s.landing !== undefined ? s : null; // over the sea: together, in their boat
  // one who came to hold a household meanwhile (took over its own, married a holder) moves into no cottage: it stands empty (movingDay);
  // food to the next harvest and seed for all who go, from their stakes and what their homes can spare (sim/settle provisions: one rule
  // for every new farm, Kim 14 Dec 2026)
  return p && p.to !== null && p.to !== undefined
    ? [
        one('the cottage roofed', 'place', 1, 1),
        one("the head's yes", 'social', headYes(st, p.to, w) ? 1 : 0, 1),
        one('provisions to the harvest', 'material', partyProvisions(st, partyOf(st, p).all) ? 1 : 0, 1),
        one('no household of its own', 'social', landed(st, p.to) ? 0 : 1, 1),
        ...(over
          ? [
              one('all of them at home', 'social', Sites.crossingWhy(st, over) === 'home' ? 0 : 1, 1),
              one('a boat and open sea', 'place', Sites.crossingWhy(st, over) === 'boat' ? 0 : 1, 1),
            ]
          : []),
      ]
    : [one('the cottage roofed', 'place', 0, 1)];
}
// The place way w leads to, named; a plot's only while it stands waiting (its plan is gone once its people have moved in).
function nameOf(st: State, w: Way) {
  if (w.way === 'farm') return st.farmsteads[w.farm].name;
  if (w.way === 'service') return `service at ${st.farmsteads[st.households[w.household].farmstead].name}`;
  const p = plotOf(st, w);
  if (p && isTorp(p)) return 'the torp';
  return p && p.newLand !== undefined ? 'the new land' : `the new cottage in ${st.villages[w.village].name}`;
}
// The tile of the house way w leads to, or null where it is gone (the page's button to move in stands there: Kim, 2 Jan 2027)
function houseOf(st: State, w: Way): number | null {
  if (w.way === 'farm') return st.farmsteads[w.farm].house;
  if (w.way === 'service') {
    const f = st.households[w.household].farmstead;
    return f === null ? null : st.farmsteads[f].house;
  }
  return (plotOf(st, w)?.steps[0].places?.[0].tile as number | undefined) ?? null;
}
const same = (a: Way, b: Way) => JSON.stringify(a) === JSON.stringify(b);
declareDecision('move', {
  label: 'Move',
  icon: 'home',
  who: (st, pawn) => waysOf(st, pawn).length > 0,
  options: (st, pawn) => waysOf(st, pawn),
  title: (st, pawn, args) => `Move to ${nameOf(st, args as Way)}`,
  prereqs: (st, pawn, args) =>
    waysOf(st, pawn).some((x) => same(x, args as Way))
      ? prereqs(st, args as Way, pawn)
      : [one('a home', 'place', 0, 1)],
  take: (st, pawn, args) => {
    const w = args as Way;
    if (w.way === 'service') {
      const e = promisedOf(st, pawn),
        r = e ? takePlace(st, e) : 'no place is promised';
      return r === true ? `Moved to ${nameOf(st, w)}` : `could not move to ${nameOf(st, w)}: ${r}`;
    }
    if (w.way === 'farm') {
      const f = st.farmsteads[w.farm];
      moveIn(st, f);
      return f.household !== null ? `Moved to ${f.name}` : `could not move to ${f.name}`;
    }
    const p = plotOf(st, w);
    if (!p || p.to === null || p.to === undefined) return 'could not move: the cottage is gone';
    const to = p.to,
      name = nameOf(st, w), // before the move, which ends the plot's plan
      torp = isTorp(p) ? p.by : undefined,
      party = partyOf(st, p),
      prov = partyProvisions(st, party.all);
    if (!prov) return `could not move to ${name}: the family cannot spare the grain`;
    const { grain, piles } = takeProvisions(st, party.all, prov),
      r = issue(st, {
        actor: null,
        verb: 'finishCottage',
        target: plotNo(p),
        args: { village: w.village, grain, piles, members: party.all, followers: party.followers },
        source: 'construction',
      });
    if (r === true && torp !== undefined) bookHerd(st, to, torp); // the animals led away, on the advance
    return r === true ? `Moved to ${name}` : `could not move to ${name}: ${r}`;
  },
});
// ---- a played head's word on a child who means to leave (Kim, 27 Dec 2026: a head may refuse them moving) ----
// The child, its new home ready, says so and waits LEAVE.days for its head, who may keep it at home by the Decision "Keep … at home"; unsaid,
// it goes. A child kept asks again after LEAVE.again. A torp its head granted it needs no second word.
function awaitsHead(st: State, id: number, w: Way) {
  const p = st.pawns[id],
    head = asked(st, p, w);
  if (head === null || !played(st, head)) return false;
  const plot = w.way === 'plot' ? plotOf(st, w) : null;
  if (plot && isTorp(plot) && plot.by === p.household) return false;
  const l = leaveOf(st, id);
  if (l && same(l.way as Way, w) && !l.kept && st.t - l.since <= LEAVE.again) return st.t - l.since < LEAVE.days * DAY;
  askLeave(st, id, w);
  return true;
}
// The ways pawn id may ask leave for: its ways to go, and the farm it has claimed and is still mending
const openWays = (st: State, id: number): Way[] => {
  const f = claimOf(st, id);
  return f && !mendedOf(st, id) ? [...waysOf(st, id), { way: 'farm', farm: f.id }] : waysOf(st, id);
};
// Those of the house who have asked played head `id` for leave, by a way still open to them
const askingLeave = (st: State, id: number) => {
  const hh = headedBy(st, id);
  return !hh || !played(st, id)
    ? []
    : hh.members.filter((m) => {
        const l = leaveOf(st, m);
        return (
          !!l &&
          !l.kept &&
          asked(st, st.pawns[m], l.way as Way) === id &&
          openWays(st, m).some((x) => same(x, l.way as Way))
        );
      });
};
// Where pawn `id` means to go, named
const leavesFor = (st: State, id: number) => nameOf(st, leaveOf(st, id)!.way as Way);
// Who goes with pawn `id` of its own household, in words: "with Jöns and 2 children", or ''
function company(st: State, id: number) {
  const [, ...rest] = goesWith(st, id).filter((m) => m === id || st.pawns[m].household === st.pawns[id].household),
    sp = spouseOf(st, id),
    kids = rest.filter((m) => m !== sp).length,
    who = [
      ...(sp !== null && rest.includes(sp) ? [st.pawns[sp].given] : []),
      ...(kids ? [kids === 1 ? '1 child' : `${kids} children`] : []),
    ];
  return who.length ? ` with ${who.join(' and ')}` : '';
}
declareDecision('keepHome', {
  label: 'Keep at home',
  icon: 'home',
  who: (st, pawn) => askingLeave(st, pawn).length > 0,
  options: (st, pawn) => askingLeave(st, pawn).map((to) => ({ to })),
  title: (st, pawn, a: { to?: number }) => {
    const q = a.to === undefined ? null : st.pawns[a.to],
      l = q && leaveOf(st, q.id);
    return q && l
      ? `Keep ${q.given} at home, who means to ${(l.way as Way).way === 'farm' ? 'take over' : 'move to'} ${leavesFor(st, q.id)}${company(st, q.id)}`
      : 'Keep at home';
  },
  prereqs: (st, pawn, a: { to?: number }) => [
    one('asks to leave', 'social', a.to !== undefined && askingLeave(st, pawn).includes(a.to) ? 1 : 0, 1),
  ],
  lapses: (st, pawn, a: { to?: number }) => {
    const l = a.to === undefined ? null : leaveOf(st, a.to);
    if (!l) return null;
    const w = l.way as Way; // a farm still being mended: it cannot go yet, whatever the days
    return w.way === 'farm' && mendedOf(st, a.to!)?.id !== w.farm ? null : l.since + LEAVE.days * DAY;
  },
  take: (st, pawn, a: { to?: number }) => {
    const q = st.pawns[a.to!];
    const w = leaveOf(st, q.id)!.way as Way;
    keepAt(st, q.id);
    if (w.way === 'farm') {
      const f = st.farmsteads[w.farm];
      endClaim(
        st,
        f,
        `${fullName(st.pawns[pawn])} keeps ${fullName(q)} at home, and the claim on ${f.name} is given up.`,
      );
    }
    return `Kept ${fullName(q)} at home`;
  },
});
// The one to move by way w, neither it nor its spouse played, takes the Decision now if it may: true if it was taken.
function takeIfUnplayed(st: State, by: number, w: Way) {
  if (!st.pawns[by] || !st.pawns[by].alive) return false; // a claim outlives its claimant until the claims are swept: the dead move nowhere
  const sp = spouseOf(st, by);
  if (played(st, by) || played(st, sp)) return false;
  if (!prereqs(st, w, by).every((x) => x.met) || awaitsHead(st, by, w)) return false;
  return issue(st, { actor: by, verb: 'choose', args: { key: 'move', args: w }, source: 'pawn' }) === true;
}
on('farmMended', 'sim/moving', (st: State, d: { farm: number }) => {
  const f = st.farmsteads[d.farm];
  takeIfUnplayed(st, claimed(st, f).by, { way: 'farm', farm: f.id });
});
on('placePromised', 'sim/moving', (st: State, d: { servant: number; household: number }) => {
  takeIfUnplayed(st, d.servant, { way: 'service', household: d.household });
});
on('torpGranted', 'sim/moving', (st: State, d: { plan: ProjectPlan }) => {
  const p = d.plan;
  if (p.to !== null && p.to !== undefined)
    takeIfUnplayed(st, p.to, { way: 'plot', village: villageOf(p), plot: plotNo(p) });
});
on('plotRoofed', 'sim/moving', (st: State, d: { plan: ProjectPlan }) => {
  const p = d.plan;
  if (p.to !== null && p.to !== undefined)
    takeIfUnplayed(st, p.to, { way: 'plot', village: villageOf(p), plot: plotNo(p) });
});
VB.counter(
  'movingWalk',
  'Mended farms and roofed plots read each day, waiting for their people to move in (sim/moving)',
);
// Each day: a mended farm whose claim no longer holds ends (its claimant died or took land); one whose claimant is not played moves in
// once it may; the claim of one still waiting is kept (it is not lapsed for want of work: the work is done). A roofed plot whose one is
// not played moves in once it may; one whose one can no longer have it (dead, or landed meanwhile) is finished empty (sim/cottage).
function movingDay(st: State) {
  for (const f of st.farmsteads) {
    const c = f.household === null ? claimOn(st, f) : null;
    if (!c || !holds(st, f)) continue;
    if (!mended(c)) {
      // of a played head's house: it asks as it sets about the mending, so that the head's word comes in time
      if (headAsked(st, c.by) !== null && !keptHome(st, c.by)) awaitsHead(st, c.by, { way: 'farm', farm: f.id });
      continue;
    }
    VB.count.movingWalk++;
    if (!takeIfUnplayed(st, c.by, { way: 'farm', farm: f.id })) CL.renewClaim(st, f.house, { type: 'pawn', id: c.by });
  }
  for (const v of st.villages)
    for (const p of livePlots(st, v).filter(waiting)) {
      VB.count.movingWalk++;
      const to = p.to as number;
      if (p.siteNo !== undefined) {
        const s = Sites.byId(st, p.siteNo); // a settlers' party, its leader followed if gone (sim/sites)
        if (s && Sites.staked(s)) Sites.tryMove(st, s);
      } else if (!st.pawns[to].alive || landed(st, to))
        issue(st, {
          actor: null,
          verb: 'finishCottage',
          target: plotNo(p),
          args: { village: v.id },
          source: 'construction',
        });
      else takeIfUnplayed(st, to, { way: 'plot', village: v.id, plot: plotNo(p) });
    }
  placesDay(st);
}
// A place promised and not taken: it lapses once its household is gone, its adult has died, married or found land, or a season has
// passed (SEASON_DAYS game days: a place is offered for the coming year's work); one not played takes it once it may.
function placesDay(st: State) {
  for (const e of [...(st.places || [])]) {
    VB.count.movingWalk++;
    const q = st.pawns[e.servant],
      hh = st.households[e.household],
      gone = !q.alive || hh.dissolved || hh.holder === null || spouseOf(st, q.id) !== null || landed(st, q.id);
    if (gone || st.t - e.since > SEASON_DAYS * DAY) dropPlace(st, e);
    else takeIfUnplayed(st, e.servant, { way: 'service', household: e.household });
  }
}
export { movingDay, leavesFor, houseOf, LEAVE };
