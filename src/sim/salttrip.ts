// @sys sim/salttrip [agency]: salt fetched from a far spring (Kim, 6 Dec 2026), a journey of the household's plan (Kim, 30 Dec 2026: "Make it a
//   planned trip"): the head names who goes, who sets out at 6:00 of its day, lodges at the spring, boils there (sim/saltpan boilaway) and
//   carries the salt home. Nobody leaves for it unasked: a played head decides itself (the verb toSalt), another at its review.
import type { Household, State } from '../types.ts';
import * as VB from '../vb.ts';
import { TRAVEL, cal } from './rules.ts';
import { issue, register } from './commands.ts';
import { farmerOf, fullName, leaves, notLivingWhy, unplanned } from './records.ts';
import { atLeast } from './ages.ts';
import { byHand } from './steps.ts';
import { freeToGo, journey, journeyOf, planJourney } from './journeyplan.ts';
import { lodgeWhy } from './journeys.ts';
import { passable } from './walking.ts';
import { spareDays } from './hunger.ts';
import * as Targets from './targets.ts';
import { askSoon } from './plandays.ts';
import { on } from './events.ts';
import { SALT, tripKnown, tripNow, wants } from './saltpan.ts';

// The fields this module owns, declared beside their code (the shared records are in src/types.ts; TypeScript merges them).
declare module '../types.ts' {
  interface VerbArgs {
    toSalt: object;
  }
}
VB.counter('saltTrip', 'Households weighing a salt trip to a far spring, at their review in summer (sim/salttrip)');

// Whether one of household hh is of an age to go: grown to a youth, not yet old
const canGo = (st: State, id: number) =>
  st.pawns[id].alive && atLeast(st, st.pawns[id], 'youth') && !atLeast(st, st.pawns[id], 'old');
// Those of household hh who may go now, nobody on another errand nor with a small child only they can mind; the youngest first
const goersOf = (st: State, hh: Household) =>
  hh.members
    .filter((id) => canGo(st, id) && freeToGo(st, id) && leaves(st, id))
    .sort((a, b) => st.pawns[b].born - st.pawns[a].born);
type Trip = ReturnType<typeof tripNow>;
const boilings = (T: Trip) => T.salt / SALT.yield;
// Why household hh can send nobody for salt now, or null
function saltWhy(st: State, T: Trip) {
  if (T.near) return 'a salt spring lies near: salt is boiled there and carried home the same day';
  if (T.tile < 0) return 'no salt spring within reach';
  if (T.away !== null) return 'one of the household is away for salt already';
  if (!SALT.seasons.includes(cal(st.t).season)) return 'no salt is boiled in winter';
  return T.wood ? null : 'no wood is left to burn at the spring';
}
// Pawn `who` of household hh sets out: null, or why it cannot
function setOut(st: State, hh: Household, who: number) {
  const far = tripNow(st, hh),
    no = saltWhy(st, far);
  if (no) return no;
  const days = 2 * Math.ceil(far.walk / TRAVEL.dayWalk) + boilings(far) + 2, // the pack is AWAY.pack days at most (sim/journeys)
    args = { why: 'salt', days, jobs: [`boilaway:h${hh.id}`], walk: far.walk },
    // its bed at the spring, else beside it (another household's booth there is not its to sleep in: it raises its own)
    beds = [
      far.tile,
      ...[0, 1, 2, 3, 4, 5].map((k) => st.w.nb[far.tile * 6 + k]).filter((t) => t >= 0 && passable(st.w, t)),
    ],
    bed = beds.find((t) => lodgeWhy(st, who, t, args) === null);
  if (bed === undefined) return lodgeWhy(st, who, beds[beds.length - 1], args) ?? 'no bed at the spring';
  const r = issue(st, { actor: who, verb: 'lodge', target: bed, args, source: 'planner' });
  return r === true ? null : typeof r === 'string' ? r : `${fullName(st.pawns[who])} is not free to go`;
}
journey('sim/salttrip', 'salttrip', 2077, {
  noun: 'salt trip',
  name: 'Fetch salt',
  icon: 'act:walk',
  off: 'Did not go for salt',
  goer: (st, hh) => goersOf(st, hh)[0] ?? -1,
  hours: (st, hh) => {
    const T = tripNow(st, hh);
    return 2 * T.walk + boilings(T) * SALT.hours;
  },
  setOut,
});
// Out, at whatever hour (the player's, or once home to pack): its boiling is asked for at the next hour, or it finds no work there and turns home
on('lodged', 'sim/salttrip', (st: State, s) => {
  const hid = st.pawns[s.pawn].household;
  if (s.why === 'salt' && hid !== null) askSoon(st, hid, 'boilaway');
});
// toSalt(target: who goes): a head sends one of the household to the far spring for salt, the next morning
register('toSalt', {
  name: 'Fetch salt',
  does: 'A head sends one of the household to a far salt spring, to boil salt and carry it home.',
  check: (st: State, c) => {
    const no = notLivingWhy(st, c.actor);
    if (no) return no;
    const hh = farmerOf(st, c.actor);
    if (!hh) return `${fullName(st.pawns[c.actor])} heads no household with a farm`;
    const who = typeof c.target === 'number' ? c.target : c.actor;
    if (!hh.members.includes(who) || !canGo(st, who)) return 'only a grown one of the household can go';
    if (journeyOf(st, hh.id, 'salttrip')) return 'a salt trip is in the plan already';
    return saltWhy(st, tripNow(st, hh));
  },
  run: (st: State, c) => {
    const hh = farmerOf(st, c.actor)!,
      site = tripNow(st, hh).tile;
    planJourney(
      st,
      hh.id,
      typeof c.target === 'number' ? c.target : c.actor,
      { kind: 'salttrip', site },
      byHand(st, hh.id),
    );
    return true;
  },
});
// At its review the head of household hh plans a salt trip for the next morning, in the trips' season: it wants salt, one hand stays to keep
// the farm, there is food to spare and the harvest does not wait. One played, or on its own commands, decides itself (the verb toSalt): it
// only learns, once a year, where the spring lies (saltView).
function review(st: State, hh: Household) {
  if (hh.farmstead === null || hh.holder === null) return;
  if (unplanned(st, hh.holder)) {
    if (!tripKnown(st, hh)) tripNow(st, hh);
    return;
  }
  if (!SALT.tripSeasons.includes(cal(st.t).season) || journeyOf(st, hh.id, 'salttrip')) return;
  VB.count.saltTrip++;
  if (!wants(st, hh) || Targets.hands(st, hh) < 2 || spareDays(st, hh) < SALT.tripSpare) return;
  if (st.farmsteads[hh.farmstead].fields.some((fd) => fd.stage === 'ripe')) return;
  const who = goersOf(st, hh)[0];
  if (who === undefined || saltWhy(st, tripNow(st, hh)) !== null) return;
  issue(st, { actor: hh.holder, verb: 'toSalt', target: who, source: 'pawn' });
}
VB.reviewStage({
  at: 167,
  owner: 'sim/salttrip',
  note: 'a salt trip to a far spring planned',
  run: (st: State, d) => {
    if (d.plan.holder.type !== 'household') return;
    const hh = st.households[d.plan.holder.id];
    if (hh && !hh.dissolved) review(st, hh);
  },
});
// For the page: household hid's salt trip (null: a spring near by, none in reach, or none looked for yet): whether one is planned, and who is
// away on one; the spring's tile, the walking hours there and back, the hours of boiling and the salt it would bring; who may go, and why
// nobody can now, or null
function saltView(st: State, hid: number) {
  const hh = st.households[hid];
  if (!tripKnown(st, hh)) return null;
  const T = tripNow(st, hh);
  if (T.tile < 0) return null;
  return {
    planned: journeyOf(st, hid, 'salttrip') !== null,
    away: T.away,
    site: T.tile,
    walk: 2 * T.walk,
    boil: boilings(T) * SALT.hours,
    salt: T.salt,
    goers: goersOf(st, hh),
    why: saltWhy(st, T),
  };
}
const X_PAGE = ['saltView'] as const;
export { X_PAGE as PAGE, saltView };
