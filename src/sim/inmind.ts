// @sys sim/inmind [agency]: the tasks a head has in mind as it gives out the day's work: a poor head overlooks those farther from home
// A head of poor skill plans worse by itself, and more cheaply (Kim, 26 Dec 2026: "bad heads plan worse"; the mild version of the trial): it
// weighs fewer of the morning's tasks. Recurring work (the fodder, the wood ...), what is due today, what someone is at and what names its hand is never
// overlooked. A hand left idle in the day still finds the rest (sim/day leftOver), and a task arriving in the day is weighed alone (slotIn).
import type { Household, Job, State } from '../types.ts';
import * as VB from '../vb.ts';
import { KINDS } from './kinds.ts';
import { crow } from './routes.ts';
import { MATCH } from './roles.ts';
import { headSkill } from './seasonal.ts';
import { byHand } from './steps.ts';

// @tunable MIND (26 Dec 2026): the other tasks a head weighs in the morning, those nearest its house first: `least`, and `more` for each
// point of its skill over `from`: 4 at skill 0.35, 7 at 0.4, 11 at the middle; a household has about 10 of them, so a middling head
// overlooks little and a good one nothing.
// (24 small worlds, 3 years: hungry days of poor heads' households 5.4 to 8.7 (±1.7) in 1,000, the others' within chance.)
const MIND = Object.freeze({ least: 2, more: 45, from: 0.3 });
const inMind = (skill: number) => Math.max(MIND.least, Math.round(MIND.least + MIND.more * (skill - MIND.from)));
VB.counter('taskOverlooked', "Tasks a head did not have in mind as it gave out the morning's work (sim/inmind)");
// Of `jobs`, those household hh's head has in mind this morning; `must` tells a task due today
// or named to a hand. All of them for a household planned by hand.
function minded(st: State, hh: Household, jobs: Iterable<Job>, must: (st: State, j: Job) => boolean): Iterable<Job> {
  if (hh.farmstead === null || byHand(st, hh.id)) return jobs;
  const home = st.farmsteads[hh.farmstead].house,
    kept: Job[] = [],
    rest: [number, Job][] = [];
  for (const j of jobs)
    if (KINDS[j.kind].rhythm || j.claims.length || must(st, j)) kept.push(j);
    else rest.push([crow(st, home, j.site), j]);
  const n = inMind(headSkill(st, hh.id));
  if (rest.length <= n) return jobs;
  VB.count.taskOverlooked += rest.length - n;
  rest.sort((x, y) => x[0] - y[0] || x[1].id - y[1].id);
  for (let i = 0; i < n; i++) kept.push(rest[i][1]);
  return kept;
}
// The slack of household hid's head: the share of each member's day its plan leaves open for work that turns up (MATCH.day.slack; Kim, 28
// Dec 2026): `poor` at skill 0, `good` at skill 1, in line between, as a poor head's reckoning of hours misses by more; none for a head
// planned by hand, whose plan is the player's.
function slackOf(st: State, hid: number | null) {
  if (byHand(st, hid)) return 0;
  const { poor, good } = MATCH.day.slack;
  return poor + (good - poor) * headSkill(st, hid);
}
export { MIND, inMind, minded, slackOf };
