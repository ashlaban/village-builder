// @sys sim/courses [material]: a field's course in its farm's rotation: the next step, a rotation taken and its fields staggered, a new field placed,
import type { Field, Household, State, Farmstead, Village } from '../types.ts';
import { cal } from './rules.ts';
import { CROPS, ROTATIONS } from './crops.ts';
import { log, atFarm } from './records.ts';
import { fieldAt, courseFor, worseRests } from './rotations.ts';
import { underCrop } from './landyear.ts';
// The farmstead fields this module owns, declared beside their code (the shared record is src/types.ts's Farmstead; TypeScript merges them).
declare module '../types.ts' {
  interface Farmstead {
    failed?: any;
    rotationBy?: any;
  }
}
// two fields' steps swapped, a crop out of turn, and the crop last lost that the next year's choice remembers (VB-350, VB-351, VB-355)

const isVillage = (x: Farmstead | Village): x is Village => 'center' in x; // a village's common field (VB-100) remembers no lost crop
// The crop year's part in a change of course (sim/fields owns the stage): a hoed field whose course is now fallow lies
// in stubble.
function lies(fd: Field) {
  if (CROPS[fd.crop].fallow && fd.stage === 'plowed') fd.stage = 'stubble'; // lint-allow: owner the stage a change of course leaves (sim/fields' record)
}
// The field goes on to its next step: its crop is in, or lost, or its window passed with it unsown, or its fallow year is over. A field
// hoed for a crop it will not bear now lies in stubble (a fallow field is never hoed).
function nextStep(fd: Field) {
  const R = ROTATIONS[fd.rotation].courses;
  if (fd.turn)
    delete fd.turn; // its year out of turn is over (VB-355): back to the rotation, at the next step
  else if (R.length === 1) return; // barley every year: as it was
  fd.step = (fd.step + 1) % R.length;
  fd.crop = R[fd.step];
  lies(fd);
}
// How well a step's course suits a field when the farm changes rotation: its own crop first, then fallow.
const suits = (course: string, crop: string) => (course === crop ? 2 : CROPS[course].fallow ? 1 : 0);
// The farm's fields take rotation `key`, staggered: a field under a crop keeps it (the caller checks the rotation has it); each other
// field, in order, takes a step fewest of the fields are at, the one that suits it best, else the first. A field whose crop was chosen
// out of turn and is not sown yet keeps that crop until it is (Kim, 15 Dec: the head's pick is not undone by a change of rotation),
// placed at a step as the others and back to it when its year out of turn is over.
function restagger(f: Farmstead, key: string) {
  const R = ROTATIONS[key].courses,
    kept = new Set<Field>();
  for (const fd of f.fields) {
    if (fd.turn && !underCrop(fd)) kept.add(fd);
    else delete fd.turn;
    fd.rotation = key;
    fd.step = underCrop(fd) && !fd.turn ? R.indexOf(fd.crop) : -1; // -1: placed below
  }
  const at = (j: number) => f.fields.filter((q) => q.step === j).length;
  for (const fd of f.fields) {
    if (fd.step >= 0) continue;
    const n = R.map((k, j: number) => at(j)),
      least = Math.min(...n);
    let i = -1;
    for (let j = 0; j < R.length; j++)
      if (n[j] === least && (i < 0 || suits(R[j], fd.crop) > suits(R[i], fd.crop))) i = j;
    fd.step = i;
    if (kept.has(fd)) {
      if (R[i] === fd.crop) delete fd.turn; // its pick is its course now: in its turn
      continue;
    }
    fd.crop = R[i];
    lies(fd);
  }
}
// A new field takes the farm's rotation (with no field yet, the household's: rotationOf) and the step fewest of the farm's fields are
// at; of those, the course sown soonest from today (fallow last), then the first.
function placeField(st: State, f: Farmstead, hh: Household, fd: Field) {
  const { key, i } = courseFor(
    st,
    f.fields.filter((q) => q !== fd),
    hh,
  );
  fd.rotation = key;
  fd.step = i;
  fd.crop = ROTATIONS[key].courses[i];
}
// Farm f takes rotation `key` (rotationWhy holds), its fields staggered anew when it changes. hold: its head keeps it against the
// village's usual one, until it chooses again; key null, or a choice without hold, gives the choosing back to the rule. short: the crop
// whose seed ran out, when the rule falls back (logged once, at the change).
function takeRotation(st: State, f: Farmstead, hh: Household, key: string, { hold = false, short = null } = {}) {
  const changed = key !== null && f.fields[0].rotation !== key;
  if (changed) restagger(f, key);
  // a farm that now sows one crop has no other to turn to after a failure (failed's own rule): what it remembers of one goes
  if (changed && f.failed && ROTATIONS[key].courses.filter((k) => (CROPS[k].seed ?? 0) > 0).length < 2)
    f.failed = undefined;
  if (hold && key !== null) f.rotationBy = hh.id;
  else if (f.rotationBy === hh.id) f.rotationBy = undefined;
  if (!changed || (short === null && !hold)) return;
  log(
    st,
    short !== null
      ? `${f.name} has no seed of ${short} to sow and falls back on ${ROTATIONS[key].label}.`
      : `${f.name} now farms ${ROTATIONS[key].label}, by its head's choice.`,
    { kind: 'field', ...atFarm(f) },
  );
}
// The fields of farm f on tiles a and b exchange their courses (swapWhy holds; the verb courses, VB-351): each takes the other's step and
// crop, so the farm's fields stay staggered and the worn one rests first. A hoed field going fallow lies in stubble. Told as a rest where
// the poorer field takes the resting course (fallow, or peas) and the better one does not, as the head's own rule has it.
function swapSteps(st: State, f: Farmstead, a: number, b: number) {
  const x = fieldAt(f, a),
    y = fieldAt(f, b);
  if (!x || !y) throw new Error(`${f.name} has no field on tiles ${a} and ${b}`);
  [x.step, y.step] = [y.step, x.step];
  [x.crop, y.crop] = [y.crop, x.crop];
  for (const fd of [x, y]) lies(fd);
  const rests = worseRests(x, y);
  let how = `exchanges the courses of two fields: ${x.crop} and ${y.crop}`;
  if (rests) {
    const [poor, good] = rests.map((fd) => fd.crop);
    how = `${CROPS[poor].fallow ? 'rests its poorer field and sows' : `sows ${poor} on its poorer field and`} ${good} on the better one`;
  }
  log(st, `${f.name} ${how}.`, { kind: 'field', ...atFarm(f) });
}
// @state farmstead.fields[].step, farmstead.fields[].crop: see farmstead.fields[].rotation (sim/rotations)
// @state farmstead.failed: absent, or {crop, year}: the crop last lost on a field of the farm, to the frost or left standing, and the year
//   of cal it was lost in (VB-351): the year after, an ordinary or good head sows more of another crop (sim/rotations' fieldsChoice).
//   Kept only on a farm whose rotation has two crops or more, so a farm of barley alone holds none.
// @notstock farmstead.failed: land, buildings and their records (fields, meadows, a site's timber)
function failed(st: State, f: Farmstead | Village, fd: Field) {
  if (isVillage(f) || ROTATIONS[fd.rotation].courses.filter((k) => (CROPS[k].seed ?? 0) > 0).length < 2) return;
  f.failed = { crop: fd.crop, year: cal(st.t).year };
}
// The field on `tile` bears `crop` this year, out of turn (turnWhy holds): its step stays, and when the crop is in, or lost, or its
// window closes, the field goes on to its next step as after any course. Nothing is sown here: the household's work does that.
function outOfTurn(st: State, f: Farmstead, tile: number, crop: string) {
  const fd = fieldAt(f, tile);
  if (!fd) throw new Error(`${f.name} has no field on tile ${tile}`);
  fd.crop = crop;
  if (ROTATIONS[fd.rotation].courses[fd.step] === crop) delete fd.turn;
  else fd.turn = true;
  lies(fd);
  log(
    st,
    fd.turn
      ? `${f.name} ${CROPS[crop].fallow ? 'rests a field' : `sows a field with ${crop}`} out of turn this year.`
      : `${f.name} puts a field back to its turn: ${crop}.`,
    { kind: 'field', ...atFarm(f) },
  );
}
// Field fd has joined farm f (an heir's field passed on, sim/fields passField) from a farm of another rotation: it takes f's (the same on
// every field of a farm, VB-350). A crop or sheaves standing keep it: at its course where f's rotation has it, else out of turn (VB-355);
// a field with none takes the step fewest of f's fields are at that suits it best, as restagger places one.
function joinField(f: Farmstead, fd: Field) {
  const others = f.fields.filter((q) => q !== fd);
  if (!others.length || fd.rotation === others[0].rotation) return;
  const key = others[0].rotation,
    R = ROTATIONS[key].courses;
  fd.rotation = key;
  delete fd.turn;
  if (underCrop(fd)) {
    const i = R.indexOf(fd.crop);
    fd.step = i >= 0 ? i : 0;
    if (i < 0) fd.turn = true;
    return;
  }
  const n = R.map((k, j: number) => others.filter((q) => q.step === j).length),
    least = Math.min(...n);
  let i = -1;
  for (let j = 0; j < R.length; j++)
    if (n[j] === least && (i < 0 || suits(R[j], fd.crop) > suits(R[i], fd.crop))) i = j;
  fd.step = i;
  fd.crop = R[i];
  lies(fd);
}
// Farm f's last field has gone (let go, passed on, gone back to the land: sim/fields): it remembers no lost crop (failed's own rule)
function fieldsGone(f: Farmstead) {
  if (!f.fields.length) f.failed = undefined;
}
export { nextStep, restagger, placeField, takeRotation, swapSteps, failed, fieldsGone, joinField, outOfTurn };
