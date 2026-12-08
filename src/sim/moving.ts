// @sys sim/moving [agency]: the Decision "Move to …" (docs/plans/move-chain.md, `move`; Kim, 5 and 8 Dec 2026): a pawn whose new home is
//   ready moves there by this Decision, not at once. Its ways today: `farm`, an empty farm its claimant has mended (sim/farmclaims). Its
//   prerequisites: the home ready; the head's yes for an unmarried member leaving its household (Kim: a head may refuse a grown child
//   leaving; a married couple leaves on its own), which a head gives unless its household would be left short of hands (sim/places
//   leavesShort); and a winter's food for those who go (Kim, 8 Dec 2026: they move only when they can survive). A pawn not played takes
//   it as soon as it may, and each day after while it waits; a played one waits for the player.
import type { State, Farmstead } from '../types.ts';
import * as VB from '../vb.ts';
import { YEAR, DAY } from './rules.ts';
import { on } from './events.ts';
import { issue } from './commands.ts';
import { declare } from './choices.ts';
import type { Prereq } from './choices.ts';
import { spouseOf, unplanned } from './records.ts';
import { goesWith } from './holding.ts';
import { leavesShort } from './places.ts';
import { BETROTH } from './betrothal.ts';
import * as CL from './claims.ts';
import { claimOn, claimOf, mended, provisions, holds, moveIn } from './farmclaims.ts';
import { CROPS } from './crops.ts';

// The mended farm pawn id (or its spouse) has claimed, waiting for them to move in, or null.
function mendedOf(st: State, id: number) {
  const f = claimOf(st, id),
    c = f && claimOn(st, f);
  return f && c && mended(c) ? f : null;
}
const one = (k: string, sort: Prereq['sort'], have: number, need: number, unit = ''): Prereq => ({
  k,
  sort,
  have,
  need,
  unit,
  met: have >= need,
});
// The head's yes for pawn id to leave its household: a married pawn, or its own head, needs none; else the head gives it unless the
// household would be left short of hands without it.
function headYes(st: State, id: number) {
  const p = st.pawns[id],
    hh = p.household === null ? null : st.households[p.household];
  if (!hh || hh.holder === id || spouseOf(st, id) !== null) return true;
  return !leavesShort(st, p);
}
// Why the claimant of mended farm f cannot move in now, by prerequisite: the house mended, the head's yes, a winter's food beyond the
// fields' seed for all who go (what they bring and their homes can spare: sim/farmclaims provisions).
function farmPrereqs(st: State, f: Farmstead) {
  const c = claimOn(st, f),
    members = goesWith(st, c.by),
    seed = f.fields.length * CROPS.barley.seed,
    { n: have, rations } = provisions(st, f, members, true),
    food = Math.ceil(((BETROTH.winter * YEAR) / DAY) * rations);
  return [
    one('the house mended', 'place', mended(c) ? 1 : 0, 1),
    one("the head's yes", 'social', headYes(st, c.by) ? 1 : 0, 1),
    one("a winter's food", 'material', Math.floor(Math.max(0, have - seed)), food, 'rations'),
  ];
}
declare('move', {
  label: 'Move',
  icon: 'home',
  who: (st, pawn) => mendedOf(st, pawn) !== null,
  options: (st, pawn) => {
    const f = mendedOf(st, pawn);
    return f ? [{ way: 'farm', farm: f.id }] : [];
  },
  title: (st, pawn) => {
    const f = mendedOf(st, pawn);
    return f ? `Move to ${f.name}` : 'Move';
  },
  prereqs: (st, pawn) => {
    const f = mendedOf(st, pawn);
    return f ? farmPrereqs(st, f) : [];
  },
  take: (st, pawn) => {
    const f = mendedOf(st, pawn);
    if (!f) return 'moved';
    moveIn(st, f);
    return f.household !== null ? `Moved to ${f.name}` : `could not move to ${f.name}`;
  },
});
// The claimant of mended farm f, neither it nor its spouse played, takes the Decision now if it may: true if they moved in.
function takeIfUnplayed(st: State, f: Farmstead) {
  const by = claimOn(st, f).by,
    sp = spouseOf(st, by);
  if (unplanned(st, by) || (sp !== null && unplanned(st, sp))) return false;
  if (!farmPrereqs(st, f).every((x) => x.met)) return false;
  return (
    issue(st, {
      actor: by,
      verb: 'choose',
      args: { key: 'move', args: { way: 'farm', farm: f.id } },
      source: 'pawn',
    }) === true && f.household !== null
  );
}
on('farmMended', (st: State, d: { farm: number }) => {
  takeIfUnplayed(st, st.farmsteads[d.farm]);
});
VB.counter('movingWalk', 'Mended farms read each day, waiting for their claimants to move in (sim/moving)');
// Each day: a mended farm whose claim no longer holds ends (its claimant died or took land); one whose claimant is not played moves in
// once it may; the claim of one still waiting is kept (it is not lapsed for want of work: the work is done).
function movingDay(st: State) {
  for (const f of st.farmsteads) {
    const c = f.household === null ? claimOn(st, f) : null;
    if (!c || !mended(c)) continue;
    VB.count.movingWalk++;
    if (!holds(st, f)) continue;
    if (!takeIfUnplayed(st, f)) CL.renewClaim(st, f.house, { type: 'pawn', id: c.by });
  }
}
export { movingDay };
