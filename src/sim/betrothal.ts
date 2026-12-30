// @sys sim/betrothal [agency]: the betrothed pair's Decision "Marry and move" (docs/plans/move-chain.md, `wed`; Kim, 5 Dec 2026): a yes to
//   a match betroths (sim/marriage settleMatch); one of them takes this Decision, its prerequisites met: it has been read out where
//   people meet, the home stands, and both are fed. It names the wedding day, BETROTH.banns days ahead, and on that day the two, off work,
//   marry, and the one who moves sets out (Kim, 28 Dec 2026). A pair neither of whom is played takes it as soon as it is read out, and
//   each day after while it waits; a pair one of whom is played waits for the player, on automatic too (Kim, 25 Dec 2026). A betrothal not
//   taken within BETROTH.years lapses, as does one whose home has died out; one whose people have died or married another ends.
import type { State, Betrothal } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { DAY, YEAR, HUNGER } from './rules.ts';
import { on } from './events.ts';
import { issue } from './commands.ts';
import { declareDecision } from './decisions.ts';
import { fullName, spouseOf, played, personEvent, holdingOf, settlementIdOf } from './records.ts';
import { betrothedOf } from './unwed.ts';
import { wedBetrothed, unbetroth, nameDay, readOut } from './marriage.ts';
import { keepsRites } from './venues.ts';
import { meansOf } from './matching.ts';
import { crosser, crossingOf, row } from './ferrying.ts';
import { sentFor } from './pose.ts';

M_sim_eventkinds.eventKinds('sim/betrothal', {
  betrothalLapsed: { group: 'marriage' },
  banns: { keep: 'short', group: 'marriage' }, // a betrothal read out where people met (Kim, 29 Dec 2026)
});
// @tunable BETROTH: years, how long a betrothal waits for its wedding before it lapses (Kim, 8 Dec 2026: 3 years, every betrothal).
// winter: years of food the farm promised a pair must hold, beyond its seed, for its people and one more before they move there (Kim,
// 8 Dec 2026: only when they can survive; Proposed: a season, the winter).
// banns: days from the wedding being agreed to its day (Proposed, 28 Dec 2026: three weeks' banns), so that both farms plan round it.
const BETROTH = Object.freeze({ years: 3, winter: 0.25, banns: 3 });

// The household betrothed pair b is to live in, or null while it has none
function homeOf(st: State, b: Betrothal) {
  const hh = b.promise === undefined ? st.households[b.home] : holdingOf(st, b.promise);
  return hh && !hh.dissolved && hh.farmstead !== null ? hh : null;
}
// Whether the pair of b may still marry each other: both live, neither has married.
const stands = (st: State, b: Betrothal) =>
  [b.man, b.woman].every((id) => st.pawns[id].alive && spouseOf(st, id) === null);
// The villages of the two of b
const villagesOf = (st: State, b: Betrothal) =>
  [b.man, b.woman].map((id) => settlementIdOf(st, st.pawns[id])).filter((v) => v !== null);
// Whether betrothal b has been read out where people meet (Kim, 29 Dec 2026: weddings wait for the rite): at the next rite kept by the
// village of either, or the yearly meeting there in autumn, which has no rite. Nothing is waited for where neither keeps a rite.
const wasRead = (st: State, b: Betrothal) => b.read !== undefined || !villagesOf(st, b).some((v) => keepsRites(st, v));
// Why the pair of betrothal b cannot marry now, by prerequisite: the betrothal and the home stand, each of the two fed.
function prereqsOf(st: State, b: Betrothal) {
  const hh = st.households[b.home],
    home = homeOf(st, b),
    over = home && crosser(st, b, home),
    one = (k: string, sort: 'material' | 'place' | 'social' | 'position', met: boolean) => ({
      k,
      sort,
      have: met ? 1 : 0,
      need: 1,
      unit: '',
      met,
    });
  return [
    one('betrothed', 'social', stands(st, b)),
    one('read out at the rite', 'social', wasRead(st, b)),
    one(
      b.promise === undefined ? 'a home' : 'the promised farm',
      'place',
      b.promise === undefined ? !!hh && !hh.dissolved : holdingOf(st, b.promise) !== null,
    ),
    ...(b.promise === undefined ? [] : [one('a living there', 'material', livesThere(st, b))]),
    ...(home && over !== null
      ? [one('a boat over the sea', 'place', sentFor(st, over) || crossingOf(st, b, home, over) !== null)]
      : []),
    one(
      'fed',
      'material',
      [b.man, b.woman].every((id) => st.pawns[id].hunger < HUNGER.marryBelow),
    ),
  ];
}
// Whether the pair of b could live on the farm promised them (Kim, 8 Dec 2026: they move only when they can survive): it is held, has
// a field broken, and its store with what the two bring feeds its people and one more for BETROTH.winter of a year.
function livesThere(st: State, b: Betrothal) {
  const torp = b.promise === undefined ? null : holdingOf(st, b.promise);
  if (!torp || torp.farmstead === null || !st.farmsteads[torp.farmstead].fields.length) return false;
  return meansOf(st, torp.id, [b.man, b.woman]).held >= BETROTH.winter;
}
declareDecision('wed', {
  label: 'Marry and move',
  icon: 'family',
  who: (st, pawn) => {
    const b = betrothedOf(st, pawn);
    return b !== null && b.wed === undefined; // its day named, it only waits for it
  },
  options: () => [{}],
  title: (st, pawn) => {
    const b = betrothedOf(st, pawn);
    return b ? `Marry ${fullName(st.pawns[b.man === pawn ? b.woman : b.man])}` : 'Marry and move';
  },
  prereqs: (st, pawn) => {
    const b = betrothedOf(st, pawn);
    return b ? prereqsOf(st, b) : [];
  },
  take: (st, pawn) => {
    const b = betrothedOf(st, pawn);
    if (!b) return 'married';
    nameDay(b, Math.floor(st.t / DAY) + BETROTH.banns);
    return `Marries ${fullName(st.pawns[b.man === pawn ? b.woman : b.man])} in ${BETROTH.banns} days`;
  },
});
// The day named for the pair of b has come: they marry, or over the sea the one who moves is rowed there first, and the two marry when
// the boat has come (ferryArrives). Where they no longer may (one hungry, no home, no boat), another day is named once they do.
function holdWedding(st: State, b: Betrothal) {
  const home = homeOf(st, b),
    over = home && crosser(st, b, home);
  if (over !== null && sentFor(st, over)) return; // the boat is on its way
  if (!prereqsOf(st, b).every((x) => x.met)) return nameDay(b, null);
  if (home && over !== null) {
    const c = crossingOf(st, b, home, over);
    if (!c) return nameDay(b, null); // no boat can cross the sea now
    row(st, c);
    if (c.way === 'fetched') return;
  }
  if (wedBetrothed(st, b) !== true) nameDay(b, null);
}
// The pair of b, neither played, takes the Decision now if they may (by the man, the verb's own check).
function takeIfUnplayed(st: State, b: Betrothal) {
  if (b.wed !== undefined || played(st, b.man) || played(st, b.woman)) return;
  if (!prereqsOf(st, b).every((x) => x.met)) return;
  issue(st, { actor: b.man, verb: 'choose', args: { key: 'wed', args: {} }, source: 'pawn' });
}
on('betrothed', 'sim/betrothal', (st: State, d: { man: number; woman: number }) => {
  const b = betrothedOf(st, d.man);
  if (b) takeIfUnplayed(st, b);
});
// The people of some villages have met: the betrothals of theirs not yet read out are, and the wedding days of those not played named
on('parishMet', 'sim/betrothal', (st: State, { villages, present, where, read }) => {
  for (const b of [...(st.betrothals || [])]) {
    if (b.read !== undefined || !stands(st, b) || !villagesOf(st, b).some((v) => villages.includes(v))) continue;
    readOut(b, present);
    VB.count.bannsRead++;
    read?.push([b.man, b.woman]);
    for (const id of [b.man, b.woman])
      personEvent(
        st,
        id,
        'banns',
        `The betrothal to ${fullName(st.pawns[id === b.man ? b.woman : b.man])} was read out ${where}`,
        false,
      );
    takeIfUnplayed(st, b);
  }
});
// The boat has come for the one of a pair who moves: they marry there, and it is rowed to the new home (sim/journeys moved)
on('ferryArrives', 'sim/betrothal', (st: State, d) => {
  const b = betrothedOf(st, d.brings),
    home = b && homeOf(st, b);
  if (b && home && home.id === st.pawns[d.rower].household && st.agents[d.brings].away === undefined)
    wedBetrothed(st, b);
});
VB.counter('bannsRead', 'Betrothals read out where the people of a village have met (sim/betrothal)');
VB.counter('betrothalWalk', 'Betrothals read each day: their weddings taken, their lapses (sim/betrothal)');
// Each day: a betrothal whose people have died or married another ends; one past BETROTH.years, or whose home has died out (a household
// dissolved never stands again), lapses, told: the two are free again; a pair whose day has come marries; one not
// played whose prerequisites have come to hold names its day.
function betrothalDay(st: State) {
  for (const b of [...(st.betrothals || [])]) {
    VB.count.betrothalWalk++;
    if (!stands(st, b)) {
      unbetroth(st, b);
      continue;
    }
    const why =
      b.promise === undefined && st.households[b.home].dissolved
        ? 'the home they were to live in is no more'
        : st.t - b.since > BETROTH.years * YEAR
          ? `no wedding within ${BETROTH.years} years`
          : null;
    if (why !== null) {
      unbetroth(st, b);
      for (const id of [b.man, b.woman])
        personEvent(
          st,
          id,
          'betrothalLapsed',
          `The betrothal to ${fullName(st.pawns[id === b.man ? b.woman : b.man])} lapsed: ${why}`,
          false,
        );
      continue;
    }
    if (b.wed !== undefined && st.t >= b.wed * DAY) holdWedding(st, b);
    else takeIfUnplayed(st, b);
  }
}
export { BETROTH, betrothalDay };
