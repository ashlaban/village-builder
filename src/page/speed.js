// @sys page/speed: simulation pacing, the uncapped frame budget and background progress (off, with no control for now)
const SIM_BUDGET_MS = 12,
  SIM_SLICE_HOURS = 0.1;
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
    stepSt = st;
    stepShare = 0;
  }
}
// runs n whole steps
function runSteps(n) {
  for (let k = 0; k < n; k++) Sim.advance(st, SIM_SLICE_HOURS);
}
function advanceSimulation(dt) {
  // behind the menu a game waits, paused; the showcase island (page/loader) goes on at its own speed, unless motion is to be reduced
  if (demo) {
    if (st && !still && !building && !reduceMotion) {
      // `still`: the editor's picture of what is placed (page/editor)
      syncSteps();
      stepShare += (dt * DEMO.speed) / HOUR_SECONDS / SIM_SLICE_HOURS;
      const n = Math.floor(stepShare);
      stepShare -= n;
      runSteps(n);
    }
    return;
  }
  if (!st || speed === 0 || building || skipping || !$('genScreen').hidden || !$('landing').hidden) return;
  syncSteps();
  const before = st.t;
  // the uncapped speed runs many steps a frame: the pawns are drawn where the last step left them
  if (speed === Infinity) {
    stepShare = 0;
    const deadline = performance.now() + SIM_BUDGET_MS;
    // Yield between ordinary six-minute steps; one indivisible step can exceed the budget.
    do {
      Sim.advance(st, SIM_SLICE_HOURS);
    } while (performance.now() < deadline);
  } else {
    stepShare += (dt * speed) / HOUR_SECONDS / SIM_SLICE_HOURS;
    const n = Math.floor(stepShare);
    stepShare -= n;
    runSteps(n);
  }
  autosaveRound(before);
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
    advanceSimulation(dt);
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
