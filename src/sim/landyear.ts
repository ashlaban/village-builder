// @sys sim/landyear [kernel]: the land year's phases: each stage of a field's year (sim/fields) is of one phase; a rule asks the phase
import type { Field, FieldStage } from '../types.ts';
// The phases of a field's year:
//   open      in stubble: the ground lies ready for its crop (hoed and sown in its window)
//   standing  sown, growing or ripe: the crop stands in the ground (cattle and deer get into it; walkers keep off it: sim/passage)
//   stooks    reaped: the sheaves stand drying on the field until they are carried in (the field is busy, but no longer standing)
//   resting   fallow or scrub: gone to grass or scrub while out of use, cleared again before it is hoed (reclaim)
const PHASE = Object.freeze({
  stubble: 'open',
  sown: 'standing',
  growing: 'standing',
  ripe: 'standing',
  stooks: 'stooks',
  fallow: 'resting',
  scrub: 'resting',
});
// The phase of a field's stage `stage`.
const phaseOf = (stage: FieldStage) => PHASE[stage];
// Whether field fd lies open (in stubble), its crop standing (sown, growing, ripe), under crop (standing or in stooks: the crop not yet
// in; a field still open whose sowing is begun as well), or resting (fallow or scrub).
const isOpen = (fd: Field) => PHASE[fd.stage] === 'open';
const isStanding = (fd: Field) => PHASE[fd.stage] === 'standing';
const underCrop = (fd: Field) => PHASE[fd.stage] === 'standing' || PHASE[fd.stage] === 'stooks' || !!fd.patches;
const isResting = (fd: Field) => PHASE[fd.stage] === 'resting';
// The land tasks on a field: the stages each is done at (sim/kinds asks a field kind only there, ASK.fieldAt; its rule reads it again)
// and the stage it leaves the field in (sim/fields sown, reaped, reclaimed; carried in: sim/fields cropEnds). Carrying in at the
// stubble: a load of its sheaves left lying beside it (VB-1815).
const TASKS = Object.freeze({
  plow: { at: ['stubble'], leaves: 'sown' },
  reap: { at: ['ripe'], leaves: 'stooks' },
  haul: { at: ['stooks', 'stubble'], leaves: 'stubble' },
  reclaim: { at: ['fallow', 'scrub'], leaves: 'stubble' },
} satisfies Record<string, { at: string[]; leaves: FieldStage }>);
// Whether land task `kind` is done at field fd's stage.
const doneAt = (kind: keyof typeof TASKS, fd: { stage: string }) => TASKS[kind].at.includes(fd.stage);
// A field being sown is sown patch by patch, a patch one of the small hexes of its tile (world/nested): the share of open field fd sown so far.
const PATCHES = 49;
const shareSown = (fd: { patches?: number }) => (fd.patches ?? 0) / PATCHES;
// And it is reaped so (Kim, 27 Dec 2026): the patches under crop on a field sown, and the share of them still to reap.
const patchesUnder = (fd: { part?: number }) => Math.max(1, Math.round(PATCHES * (fd.part ?? 1)));
const shareUncut = (fd: { part?: number; cut?: number }) => 1 - (fd.cut ?? 0) / patchesUnder(fd);
// The patches of field job j's field still to be ploughed and sown, or reaped, by it, of all there are: {left, all}; null for other work.
function patchesLeft(j: { kind: string; field?: any; patches?: number }) {
  const fd = j.field;
  if (!fd || !(j.kind === 'reap' || (j.kind === 'plow' && j.patches !== undefined))) return null;
  return j.kind === 'reap'
    ? { left: patchesUnder(fd) - (fd.cut ?? 0), all: patchesUnder(fd) }
    : { left: Math.max(0, j.patches! - (fd.patches ?? 0)), all: PATCHES };
}

export {
  PATCHES,
  patchesLeft,
  shareSown,
  patchesUnder,
  shareUncut,
  PHASE,
  phaseOf,
  isOpen,
  isStanding,
  underCrop,
  isResting,
  TASKS,
  doneAt,
};
