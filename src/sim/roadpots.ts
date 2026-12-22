// @sys sim/roadpots [material]: cooking on the road (Kim, 22 Dec 2026): what a ration of a traveller's pack feeds, and the pots packed
// for the road; registered at load by the modules of the pots (sim/pottery), read by sim/journeys, which packs, cooks and brings them home.
import type { Household, State, Stay, PackedPot } from '../types.ts';

// Pots packed for the road, by good (sim/pottery the clay pot, sim/ironpot the iron one; tried in the order registered): lend, a spare
// pot of household hh's taken from its store for the pack (never the one in use), or null; back, the pot put back in hh's store; breaks,
// whether the pot breaks in a day's cooking on the road. ROAD_RATE (sim/pottery): what a ration of grain feeds cooked on the road, in a
// pot or (null) on the fire with none; with none registered the pack is eaten uncooked (ECON.uncooked).
interface RoadPot {
  good: string;
  lend: (st: State, hh: Household) => PackedPot | null;
  back: (st: State, hh: Household, pot: PackedPot) => void;
  breaks: (st: State, pot: PackedPot) => boolean;
}
const ROAD: RoadPot[] = [];
let ROAD_RATE: ((pot: PackedPot | null) => number) | null = null;
function packsPot(hook: RoadPot) {
  ROAD.push(hook);
}
function cooksOnRoad(rate: (pot: PackedPot | null) => number) {
  ROAD_RATE = rate;
}
const roadPot = (pot: PackedPot) => ROAD.find((r) => r.good === pot.good);
// @reads job.pot: the pot packed in a traveller's stay (sim/journeys packPot writes it), read at each of its meals
// What a ration of grain in stay j's pack feeds: cooked in its pot, or a rough meal on the fire with none (Kim: no wood is carried, the
// twigs where it stops do); eaten uncooked where nothing is registered. A null stay: the rough meal's, a pack's least.
const packRate = (st: State, j: Stay | null) => (ROAD_RATE ? ROAD_RATE(j?.pot ?? null) : st.ECON.uncooked);
const registered = () => ROAD_RATE !== null;
const rate = (pot: PackedPot | null) => (ROAD_RATE ? ROAD_RATE(pot) : 1);
export { ROAD, packsPot, cooksOnRoad, roadPot, packRate, registered, rate };
