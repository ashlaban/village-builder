// Automatic behaviour off for pawn id, with an empty plan: a head keeps the tasks its rules proposed as its own (pawn controller
// step 3; Kim, 3 Dec), and a test that plans from nothing drops them first, and the plan record the keeping made. Given the test's VB
// (a patchable load is its own): require('./lib/byhand.js')(VB).
module.exports = (VB) => {
  const Sim = VB.sim,
    Steps = VB['sim/steps'];
  // `had`: whether pawn id held a plan record before (one made only to keep the tasks goes with them)
  function clearKept(st, id, had = true) {
    const hid = Steps.headOf(st, id);
    if (hid === null) return;
    const hp = Steps.householdTasks(st, hid);
    for (let i = hp ? hp.tasks.length - 1 : -1; i >= 0; i--) Steps.dropTask(st, { kind: 'household', id: hid }, i);
    if (!had && st.plans) st.plans.pawns.delete(id);
  }
  function setAutoOff(st, id) {
    const had = !!st.plans && st.plans.pawns.has(id),
      r = Sim.setAuto(st, id, false);
    clearKept(st, id, had);
    return r;
  }
  function ownAutoOff(own, st, id) {
    const had = !!st.plans && st.plans.pawns.has(id),
      r = own(st, id, 'auto', { on: false });
    clearKept(st, id, had);
    return r;
  }
  return { setAutoOff, clearKept, ownAutoOff };
};
