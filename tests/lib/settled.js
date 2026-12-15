// A party settled at once (VB-787): the verb stakeSite, the site's work done as if worked (its tiles cleared and broken, its cottage
// roofed), then the Decision "Move to …". Its answer (true, or why not), or the stake's refusal.
module.exports = function settleNow(VB, st, actor, args) {
  const { issue } = VB['sim/commands'],
    Sites = VB['sim/sites'];
  const n = st.siteSeq,
    r = issue(st, { actor, verb: 'stakeSite', args, source: 'round' });
  if (r !== true) return r;
  const s = Sites.byId(st, n),
    plan = Sites.planOf(st, s); // its plot plan (step 4 of "One way to a new farm")
  for (const tr of plan.steps[0].places) {
    tr.i = tr.steps.length;
    if (tr.kind === 'field') st.w.dev[tr.tile] = 1; // broken, as the site's last step leaves it
  }
  for (const k of plan.steps.slice(1)) k.done = k.hours;
  plan.open = plan.steps.length - 1; // the roof's stage, done: as a roofed plot waits
  s.stage = 'roofed';
  // the party moves by the Decision "Move to …", as into any plot (sim/moving; one move-in, step 4 of "One way to a new farm")
  return issue(st, {
    actor,
    verb: 'choose',
    args: { key: 'move', args: { way: 'plot', village: plan.village, plot: plan.plot } },
    source: 'pawn',
  });
};
