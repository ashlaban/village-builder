// @sys sim/newground [material]: new ground made: a field's site felled and grubbed when it is a wood (VB-1525), cleared of its stones, its ground
import type { Household, State, Farmstead, ProjectPlan } from '../types.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { DAY, ECON, TRAVEL } from './rules.ts';
import { emit } from './events.ts';
import { LANDMARK, kindAt, nameOf, setLandmark } from '../world/landmarks.ts';
import { newField, breakGround, wasBroken } from './fieldrec.ts';
import { log, atFarm } from './records.ts';
import { woodTaken } from './territory.ts';
import { realiseStake } from './stakes.ts';
import { fellAll, clearTile } from './forest.ts';
import { clearScrub, tended } from './spread.ts';
import * as Lying from './lying.ts';
import * as Stores from './stores.ts';
import { placeField } from './courses.ts';
import { setStones } from './ground.ts';
import * as Land from './land.ts';
// broken, and the new field it becomes (VB-149, VB-332)

// The kinds of event it writes on the record (sim/eventkinds, VB-1946).
M_sim_eventkinds.eventKinds('sim/newground', {
  field: { group: 'land' },
});

declare module './events.ts' {
  interface EventData {
    flowersLost: { tile: number };
  }
}
const STONES_PER_LOAD = 25;
// Felling done on a wood broken to a field (VB-1525; Kim, 23 Nov): every tree standing on it is felled (sim/forest's fellAll, as a plot's
// are) and its wood, ECON.woodPerTrip a tree, lies at the site as timber left lying, the household's (sim/lying, sim/building's
// leftTimber): its hands carry it home to the woodpile a load a trip, or it rots at the frost. The project's next step, grubbing, opens.
function finishFell(st: State, f: Farmstead, hh: Household, plan: ProjectPlan) {
  const tile = plan.steps[plan.open].place;
  if (tile === undefined) throw new Error(`plan ${plan.id}'s open step has no place`);
  const wood = fellAll(st, tile) * ECON.woodPerTrip;
  woodTaken(st, tile); // felled, it leaves its village's wood (sim/territory), as a plot's tile does when it is cleared
  if (wood > 0)
    Lying.leave(st, 'leftTimber', (wood / ECON.woodPerTrip) * TRAVEL.load, tile, { type: 'household', id: hh.id });
  emit(st, 'stepDone', { type: 'household', id: f.household, plan });
}
// Grubbing done: the stumps are out, the tile is meadow and leaves its village's wood (sim/forest's clearTile); clearing opens.
function finishGrub(st: State, f: Farmstead, hh: Household, plan: ProjectPlan) {
  const tile = plan.steps[plan.open].place;
  if (tile === undefined) throw new Error(`plan ${plan.id}'s open step has no place`);
  clearTile(st, tile);
  emit(st, 'stepDone', { type: 'household', id: f.household, plan });
}
// Clearing done: the stones go to the household's store, the tile is bare ground; the project's next step, breaking, opens. Ground broken
// before has none (sim/fieldplans breakSteps): its clearing is the last step, and the field is made.
// `plan` is the household's field plan whose step the job was (sim/projects' onProject).
function finishClear(st: State, f: Farmstead, hh: Household, plan: ProjectPlan) {
  const tile = plan.steps[plan.open].place;
  if (tile === undefined) throw new Error(`plan ${plan.id}'s open step has no place`);
  clearStones(st, tile, hh);
  if (plan.open === plan.steps.length - 1) return finishBreak(st, f, plan);
  emit(st, 'stepDone', { type: 'household', id: f.household, plan }); // the project's next step opens (sim/plans)
}
// The stones cleared off `tile` go to household hh's heap (VB-332: through the stores; a common field's to the household of the one who
// finished the clearing, VB-100), and the tile is bare ground.
function clearStones(st: State, tile: number, hh: Household) {
  const w = st.w,
    loads = Math.round(w.stones[tile] / STONES_PER_LOAD);
  if (loads > 0 && hh) Stores.put(st, hh, 'stone/granite', loads, 'clear'); // cleared stone is granite (VB-733)
  setStones(w, tile, 0);
  clearScrub(st, tile); // its scrub too, and it is tended (VB-091)
  st.biomeDirty.add(tile);
}
// The plough on `tile` destroys a flower meadow there for good (Kim, 23 Dec 2026), and the hay round it grows as elsewhere (sim/meadows):
// the meadow's name, '' where none was.
function ploughUp(st: State, tile: number) {
  if (kindAt(st.w, tile) !== LANDMARK.MEADOW) return '';
  const name = nameOf(st.w, tile);
  setLandmark(st.w, tile, LANDMARK.NONE);
  emit(st, 'flowersLost', { tile });
  return name;
}
// Breaking done, or the clearing of ground broken before: the stake is the household's own land, a field in
// stubble; on ground never broken before its soil starts fresh (SOIL.fresh, VB-149). The project is finished.
function finishBreak(st: State, f: Farmstead, plan: ProjectPlan) {
  if (f.household === null) throw new Error(`farm ${f.id} breaks new ground with no household`);
  const tile = plan.steps[plan.open].place;
  if (tile === undefined) throw new Error(`plan ${plan.id}'s open step has no place`);
  realiseStake(st, st.households[f.household], tile);
  const again = wasBroken(st.w, tile),
    lost = ploughUp(st, tile);
  const fd = broken(st, tile, f.fields.length + (f.left ? f.left.gone : 0), plan.ground); // the fields made so far, those let go among them (VB-768)
  f.fields.push(fd); // lint-allow: owner a new field joins its farm's list where its ground is broken (sim/fields' record)
  placeField(st, f, st.households[f.household], fd, plan);
  st.farmDirty.add(f.id); // its new field is drawn (VB-442)
  emit(st, 'stepDone', { type: 'household', id: f.household, plan }); // the project is finished (sim/plans)
  const told = again ? 'has taken an old field in again' : 'has broken a new field';
  log(st, lost ? `${f.name} has ploughed up the flower meadow ${lost}.` : `${f.name} ${told}.`, {
    kind: 'field',
    ...atFarm(f),
  });
}
// A new field in stubble on `tile`, its ground broken: farmed land from now. A farm's (finishBreak) or a village's common field (VB-100,
// sim/commons), whose holder adds it to its list. `ground`: the plan's, the biome the tile had when the project began (a plan from an older
// save has none: the tile's now).
function broken(st: State, tile: number, id: number, ground: string | undefined) {
  const w = st.w,
    fd = newField(w, id, tile, breakGround(w, tile), st.t, ground);
  fd.used = Math.floor(st.t / DAY); // broken today: its years unused count from now (sim/fields, VB-1527)
  tended(st, tile); // VB-091
  Land.take(st, tile); // a wood tile broken to a field leaves its village's wood (VB-326)
  // developed ground walks as open ground (sim/routes, tileCost), also from a given-up site's house (VB-2088)
  Land.ground(st, tile, Land.GROUND.worked);
  st.biomeDirty.add(tile);
  return fd;
}
export { finishFell, finishGrub, finishClear, clearStones, finishBreak, broken, ploughUp };
