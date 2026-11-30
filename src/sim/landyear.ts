// @sys sim/landyear [kernel]: the land year's phases: each stage of a field's year (sim/fields) is of one phase; a rule asks the phase
// The phases of a field's year:
//   open      in stubble or hoed: the ground lies ready for its crop (hoed and sown in its window)
//   standing  sown, growing or ripe: the crop stands in the ground (cattle and deer get into it; walkers keep off it: sim/passage)
//   stooks    reaped: the sheaves stand drying on the field until they are carried in (the field is busy, but no longer standing)
//   resting   fallow or scrub: gone to grass or scrub while out of use, cleared again before it is hoed (reclaim)
const PHASE = Object.freeze({
  stubble: 'open',
  plowed: 'open',
  sown: 'standing',
  growing: 'standing',
  ripe: 'standing',
  stooks: 'stooks',
  fallow: 'resting',
  scrub: 'resting',
});
// The phase of a field's stage `stage`.
const phaseOf = (stage) => PHASE[stage];
// Whether field fd lies open (stubble or hoed), its crop standing (sown, growing, ripe), under crop (standing or in stooks: the crop not yet
// in), or resting (fallow or scrub).
const isOpen = (fd) => PHASE[fd.stage] === 'open';
const isStanding = (fd) => PHASE[fd.stage] === 'standing';
const underCrop = (fd) => PHASE[fd.stage] === 'standing' || PHASE[fd.stage] === 'stooks';
const isResting = (fd) => PHASE[fd.stage] === 'resting';

export { PHASE, phaseOf, isOpen, isStanding, underCrop, isResting };
