// @sys page/speed: simulation pacing, the uncapped frame budget and background progress (off, with no control for now)
const SIM_SLICE_HOURS = 0.1;
// Keep running in background (VB-084) is off and has no control for now (11 Nov, VB-338); a control would set keepRunning and call
// syncBackgroundRun. While it is off, the run pauses when the page is hidden or the window loses focus.
let keepRunning = false;
let windowFocused = document.hasFocus(),
  backgroundTimer = null,
  backgroundAt = 0;
const simulationAway = () => document.hidden || !windowFocused;
// ---- whole steps, drawn between (VB-244, VB-474): the page asks the simulation for whole 6-minute steps only, so a seed is the same run at
// any frame rate as headless; it keeps here, never in st, the part of the next step its frames have asked for (stepShare, in [0, 1)), and
// page/animate draws each walker at tick + stepShare along its leg (Sim.poseOf), so nothing of the last step is kept to be drawn. ----
let stepShare = 0,
  stepSt = null;
// the run changed (a new game, a load): the part of a step kept was the last run's
function syncSteps() {
  if (stepSt !== st) {
    settleStep();
    stepSt = st;
    stepShare = owed = 0;
  }
}
// ---- a long step over several frames ----
// Most steps take a few ms; the one at 6:00 and a new game's first morning held a phone for 0.2 to 0.7 s. A step still going when the
// frame's share is spent rests (sim/clock advanceWithin) and goes on in the next: meanwhile the camera moves and the picture stays, and
// nothing of the page reads or changes the run (page/frame, page/animate skip what would), so it is the same run as without a rest. What
// the player does finishes the step first, before anything else hears of it.
const STEP_MS = 12;
let owed = 0; // whole steps asked for and not yet done, the one under way among them
const OWED_MOST = 5; // kept from the frames before: a speed too high for the machine falls behind the clock, and never catches up later
const stepping = () => Sim.stepUnderWay(st);
function settleStep() {
  if (stepping()) owed--;
  Sim.finishStep();
}
for (const ev of [
  'pointerup',
  'pointercancel',
  'click',
  'dblclick',
  'keydown',
  'keyup',
  'input',
  'change',
  'submit',
  'blur',
])
  window.addEventListener(ev, settleStep, true);
// a press on the map only takes hold of it, and a drag goes on over the frames (page/input)
window.addEventListener('pointerdown', (e) => e.target === app.canvas || settleStep(), true);
window.addEventListener('pagehide', settleStep, true);
document.addEventListener('visibilitychange', settleStep, true);
// runs the steps owed, as far as the frame's share reaches
function runSteps(ms) {
  const until = performance.now() + ms,
    spent = () => performance.now() >= until;
  while (owed > 0) {
    if (!Sim.advanceWithin(st, spent)) return perfRest();
    owed--;
    if (spent() && owed > 0) return;
  }
}
// `share`: the ms of the frame the steps may take; without a frame to keep (the background run) there is no limit
function advanceSimulation(dt, share = speed > 10 ? 2 * STEP_MS : STEP_MS) {
  // behind the menu a game waits, paused; the showcase island (page/loader) goes on at its own speed, unless motion is to be reduced
  // (`still`: the editor's picture of what is placed, page/editor)
  const runs = demo
    ? st && !still && !building && !reduceMotion
    : st && speed > 0 && !building && !skipping && $('genScreen').hidden && $('landing').hidden;
  if (!runs) return settleStep();
  syncSteps();
  const before = st.t;
  if (stepping()) {
    // the step under way goes on, and no more is asked for until it is done
  } else if (speed === Infinity && !demo) {
    // the uncapped speed runs as many steps as the frame's share holds: the pawns are drawn where the last step left them
    stepShare = 0;
    owed = Infinity;
    share = STEP_MS;
  } else {
    stepShare += (dt * (demo ? DEMO.speed : speed)) / HOUR_SECONDS / SIM_SLICE_HOURS;
    const n = Math.floor(stepShare);
    stepShare -= n;
    owed = Math.min(owed, OWED_MOST) + n;
  }
  runSteps(share);
  if (owed === Infinity) owed = stepping() ? 1 : 0;
  if (!demo) autosaveRound(before);
}
function syncBackgroundRun() {
  if (backgroundTimer !== null) {
    clearInterval(backgroundTimer);
    backgroundTimer = null;
  }
  if (!simulationAway() || !keepRunning) return;
  backgroundAt = performance.now();
  // Browsers may throttle hidden timers. Advance only a bounded interval, never a backlog on return.
  backgroundTimer = setInterval(() => {
    const now = performance.now(),
      dt = Math.min(0.25, (now - backgroundAt) / 1000);
    backgroundAt = now;
    advanceSimulation(dt, Infinity);
    if (st) updateClock();
  }, 100);
}
document.addEventListener('visibilitychange', syncBackgroundRun);
window.addEventListener('focus', () => {
  windowFocused = true;
  syncBackgroundRun();
});
window.addEventListener('blur', () => {
  windowFocused = false;
  syncBackgroundRun();
});
