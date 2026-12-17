// @sys sim/woodpick [material]: which tile of a village's wood a trip cuts on: the nearest walk as its chooser reckons it, by its skill
import type { State, Village, Job } from '../types.ts';
import * as Traits from './traits.ts';
import { taskStep, villageProposed, drawnAt } from './steps.ts';
import { woodTiles } from './forest.ts';
import { crow, hasRoute } from './routes.ts';
import { hexSteps } from './hex.ts';
import { next } from './rng.ts';

// @tunable PICK (Proposed, 4 Dec; pawn controller step 4c; Kim 13 Dec: one chooser for every wood trip): the tile of village v's
// woodTiles a trip cuts on, chosen by whoever sends or makes it (a household's firewood and fence poles by its head, a building's timber
// by the hand fetching it, at its building skill): the one whose walk there and back from `from` (the house, the building site) it
// reckons shortest, each walk reckoned as the crow flies (sim/routes crow) times 1 + d × (2u - 1), u drawn from rng.forest,
// d = `sure` + `unseen` × (1 - skill) (the spread of sim/outlook's DOUBT: a tenth either way at full skill, half at none), so that an
// unskilled chooser picks a worse tile more often. The value of every trip is one load, so the most per hour is the shortest walk.
// Only a tile with a route from `from` is taken; -1 when the wood has none.
const PICK = Object.freeze({ sure: 0.1, unseen: 0.4 });
function pickWood(st: State, v: Village, from: number, skill: number) {
  const d = PICK.sure + PICK.unseen * (1 - skill),
    seen = woodTiles(st, v).map((t) => ({ t, h: 2 * crow(st, from, t) * (1 + d * (2 * next(st.rng.forest) - 1)) }));
  // the nearest as reckoned that can be walked to now: a wood across water the thaw opened is passed over (seed 2 of 12 Dec 2026: a
  // household's trips were all sent to an islet reached over the ice, and it froze); in the order reckoned, so the draws are as before
  seen.sort((a, b) => a.h - b.h);
  for (const x of seen) if (hasRoute(st, from, x.t)) return x.t;
  return -1;
}
// The nearest tile of village v's wood from `from` by hex steps that can be walked to now, with no draw: the head's choice at its review
// (sim/ways), which draws nothing; {tile, steps}, or null for none. (Steps, not a route's hours: a search per tile cost a review dearly.)
function nearestWood(st: State, v: Village, from: number) {
  const seen = woodTiles(st, v).map((t) => ({ tile: t, steps: hexSteps(st.w, from, t) }));
  seen.sort((a, b) => a.steps - b.steps || a.tile - b.tile);
  for (const x of seen) if (hasRoute(st, from, x.tile)) return x;
  return null;
}
// The tile the trip j of a farm (firewood, fence poles) cuts on: its head's choice from its house (pickWood, by the head's skill); for a
// farm with no head or no house, a choice of no skill from the house or the village's centre.
function farmPick(st: State, j: Job) {
  const f = j.farm,
    v = st.villages[f.village],
    plan = f.household === null ? undefined : st.plans.households.get(f.household),
    H = plan && plan.head;
  const from = f.house >= 0 ? f.house : v.center;
  return pickWood(st, v, from, H && f.house >= 0 ? Traits.skill(st, H.pawn, H.since) : 0);
}
// Job j's trip moved to tile t (a trip chosen afresh: sim/wood, sim/building), with the task its owner's head adopted of it (sim/steps drawnAt).
function resite(st: State, j: Job, t: number) {
  const o = j.owner,
    s =
      o && o.type === 'household'
        ? taskStep(st, o.id, j.key, j.kind, j.site, () => false)
        : o && o.type === 'village'
          ? villageProposed(st, o.id, j.key)
          : null;
  j.site = t;
  if (s) drawnAt(s, j.key, t);
}
export { PICK, pickWood, nearestWood, farmPick, resite };
