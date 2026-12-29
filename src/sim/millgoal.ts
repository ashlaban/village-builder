// @sys sim/millgoal [agency]: a mill for the village as a household's goal: the village's farms, its meeting's yes and its loads, or a gift
import type { Farmstead, Household, State } from '../types.ts';
import type { Prereq } from './decisions.ts';
import { declareGoal } from './goal.ts';
import * as Mill from './mill.ts';
import { millWhy } from './millgift.ts';
import { heirWhy } from './projectmenu.ts';
import { projectsOf } from './projects.ts';
import { granteesOf, plotState } from './torpgrant.ts';
// Kim, 28 Dec 2026 (the last goal of the plan "From a goal to the next step"). A village comes to a mill in two ways: its meeting agrees to one
// each autumn it is asked (sim/mill), and its farms then bring the stone and the timber; or a farm gives it (sim/millgift). The goal is the
// village's own mill, and the gift the act that needs nobody's yes.

const villageOf = (st: State, f: Farmstead) => st.villages[f.village];
declareGoal('mill', (st, _hh, f) => {
  const v = villageOf(st, f);
  if (Mill.beingGiven(st, v)) return 'a farm is raising one for the village';
  return Mill.wantsMill(st, v) ? null : `${v.name} has a mill`;
});
/** The acts for a mill: the village's own work, a mill given, a place chosen for one more farm, and that farm, its house on `tile`, given
 *  to its people once it stands */
export type MillAct =
  | { do: 'mill'; act: 'village' | 'farm'; kind: 'mill' | 'windmill' }
  | { do: 'mill'; act: 'gift'; kind: 'mill' | 'windmill'; spare: boolean }
  | { do: 'mill'; act: 'let'; tile: number };
type Way = { act: MillAct; why: string | null };
const need = (k: string, sort: Prereq['sort'], have: number, n: number, unit = ''): Prereq => ({
  k,
  sort,
  have,
  need: n,
  unit,
  met: n - have <= 1e-9,
});
const kindFor = (st: State, f: Farmstead) => (Mill.siteFor(st, villageOf(st, f)) ? 'mill' : 'windmill');
/** What the village's mill waits for, and what the village does once all of it is there: its farms and its yes, then its loads */
function millNeeds(st: State, f: Farmstead): { act: MillAct; needs: Prereq[]; next: string } {
  const x = Mill.wants(st, villageOf(st, f)),
    farms = need('mill/farms', 'position', x.farms, Mill.MILL.farms, 'farms');
  return {
    act: { do: 'mill', act: 'village', kind: kindFor(st, f) },
    needs: [
      farms,
      need('mill/yes', 'social', x.agreed ? 1 : 0, 1),
      ...(x.agreed ? x.loads.map((l) => need(l.good, 'material', l.have, l.need, 'loads')) : []),
    ],
    next: x.next,
  };
}
/** One more farm in the village: a place chosen for it (sim/torp), or why none can be. One the household has begun there is waited for, and
 *  once it stands, given to its people: the meeting counts only farms with people, and a second farm begun brings it no nearer. */
function farmWay(st: State, hh: Household, f: Farmstead): Way {
  const own = projectsOf(st, 'household', hh.id).find((p) => p.what === 'plot' && !p.split && p.village === f.village);
  if (!own) return { act: { do: 'mill', act: 'farm', kind: kindFor(st, f) }, why: heirWhy(st, hh, undefined) };
  const act: MillAct = { do: 'mill', act: 'let', tile: own.steps[0].places![0].tile };
  switch (plotState(own)) {
    case 'empty':
      return {
        act,
        why: granteesOf(st, hh, own).length ? null : 'the new farm stands empty, and nobody can take it yet',
      };
    case 'awaited':
      return { act, why: 'the people of the new farm move in soon' };
    case 'paused':
      return { act, why: 'the work on the new farm waits until there is food to spare' };
    default:
      return { act, why: 'the new farm is being built' };
  }
}
/** The ways to a yes: the meeting's, by the voices it would give now, and the gift, which needs none */
function yesWays(st: State, hh: Household, f: Farmstead): Way[] {
  const kind = kindFor(st, f),
    { farms, voices } = Mill.wants(st, villageOf(st, f)),
    meets = farms >= Mill.MILL.farms;
  const out: Way[] = [
    {
      act: { do: 'mill', act: 'village', kind },
      why: !voices
        ? 'no brook runs near the green, so the village builds none itself'
        : meets
          ? `${voices[1]} of ${farms} farms are for it, and the meeting is in autumn`
          : `the meeting asks once there are ${Mill.MILL.farms} farms`,
    },
  ];
  // `spare`: more farms are for it than against, so the village is about to build one itself, and the gift may be spared
  if (meets)
    out.unshift({
      act: { do: 'mill', act: 'gift', kind, spare: !!voices && voices[1] > voices[0] },
      why: millWhy(st, hh, f, kind),
    });
  return out;
}
export { millNeeds, farmWay, yesWays };
