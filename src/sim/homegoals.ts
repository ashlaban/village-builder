// @sys sim/homegoals [agency]: the buildings of a farm as goals: its house's sizes and parts and its outbuildings, each with what it needs
import type { Farmstead, Household, State } from '../types.ts';
import type { Prereq } from './decisions.ts';
import { declareGoal } from './goal.ts';
import { courtOf, courtSites } from './court.ts';
import { courtLots } from './courtsale.ts';
import { spare } from './spare.ts';
import { FOUNDATION, OUTBUILDINGS, ROOFING, RUNGS, homeState, homeWhy } from './ladder.ts';
// Kim, 28 Dec 2026: "Every building on the farm". What a building of the house and yard waits for is another building, or land; its timber,
// stone and tiles its own task brings once it is planned (sim/upgrade), so they are no needs of its beginning. Each is a goal and a need
// under the key `home/<what>`, `what` as sim/ladder names it, so that the farmhouse, 'timber' there, is not taken for the good.

const LAND = 'home/land'; // the hex beside the yard a great house takes (sim/court)
const home = (what: string) => `home/${what}`;
// What each is built from: another of them
const FROM: Record<string, string[]> = {
  cottage: [],
  timber: [RUNGS.timber.from!],
  hall: [RUNGS.hall.from!, 'foundation'],
  foundation: [FOUNDATION.from],
  roof: [ROOFING.from],
  walls: ['foundation'],
};
for (const what in OUTBUILDINGS) FROM[what] = [OUTBUILDINGS[what].from];
/** The keys, by what each is in sim/ladder */
const HOMES = new Map(Object.keys(FROM).map((what) => [home(what), what]));
for (const [key, what] of HOMES)
  declareGoal(key, (st, _hh, f) => {
    const s = homeState(st, f, what);
    return s === 'stands' ? `${f.name} has it already` : s === 'building' ? 'it is being built' : null;
  });
const place = (k: string, is: boolean): Prereq => ({
  k,
  sort: 'place',
  have: is ? 1 : 0,
  need: 1,
  unit: 'building',
  met: is,
});
// What building `key` needs before it can be planned, each met or not
function homeNeeds(st: State, f: Farmstead, key: string): Prereq[] {
  const what = HOMES.get(key)!,
    out = FROM[what].map((k) => place(home(k), homeState(st, f, k) === 'stands'));
  if (what === 'hall') out.push(place(LAND, courtOf(f) !== null || courtSites(st, f, 'planned').length > 0));
  return out;
}
/** The land beside its yard household hh could buy: the lot to offer for, with why not now (`why`, null: now); null where nobody could sell */
function landFor(st: State, hh: Household, f: Farmstead) {
  const [lot] = courtLots(st, hh);
  if (!lot) {
    const why = courtSites(st, f, 'bought').length
      ? 'once the farmhouse is on stone'
      : courtSites(st, f, 'later').length
        ? 'a neighbour’s land beside the yard can be bought once its crop or hay is in'
        : null;
    return why === null ? null : { from: -1, price: 0, why };
  }
  const why = spare(st, hh, 'pay') >= lot.price ? null : `${lot.price} rations are asked, more than you can pay`;
  return { from: st.farmsteads[lot.farm].household!, price: lot.price, why };
}
export { HOMES, LAND, homeNeeds, homeState, homeWhy, landFor };
