// @sys page/ui2well: the well's alert and its act on the well's ring (gradual wear, Kim 14 Dec 2026)
// ======== the well: how far it has silted, and the one act that keeps it ========
// A well wears as every building does (sim/routines wellCare): its condition is how far it has silted, and its water is the less
// good for its people's health. The alert is the general one (page/ui2alerts): a warning once the well the household draws at is half silted (its upkeep
// is due), a problem once it has silted up (no water). Its fix is the act on the well's ring: Maintain (the upkeep act of every
// building, for a well: cleaned out and its lining laid again), or Rebuild for one silted up. The village's well is its alderman's
// to keep: the act shows to whom its command is open.

// The played pawn's well now (sim/routines wellCare), or null.
const wellNow = () => (played() < 0 ? null : Sim.wellCare(st, played()));
// The act on tile i's ring that keeps its well, or null: only on the well's own tile, and only when its command is open to the pawn.
function wellAct(i) {
  const W = wellNow();
  if (!W || W.tile !== i || W.why !== null) return null;
  const pct = Math.round(W.silt * 100);
  return act({ hud: 'wellkeep' }, actIcon('water'), W.dry ? 'Rebuild' : 'Maintain', {
    group: 'work', // the ring's Upkeep group
    say: W.dry
      ? 'Rebuild the silted-up well: dig it out and lay its lining again'
      : `Maintain the well (${pct}% silted): clean it out and lay its lining again`,
  });
}
// warning: the well the household draws at is half silted, its water worse; problem: it has silted up, no water. The fix the
// well's act, where the pawn may give it; else its button goes to the well.
conditionAlert('well', {
  icon: actIcon('water'),
  check: () => {
    const W = wellNow();
    return W && W.due ? W : null;
  },
  look: (W) => ({
    level: W.dry ? 'problem' : 'warning',
    n: W.dry ? '!' : `${Math.round(W.silt * 100)}%`,
    line: W.dry
      ? `The ${W.village ? "village's " : ''}well has silted up: no water until it is rebuilt`
      : `The ${W.village ? "village's " : ''}well is half silted: its water keeps fewer illnesses away`,
    go: { tile: W.tile, chain: null },
    ...(W.why === null ? { fix: { tile: W.tile, hud: 'wellkeep' } } : {}),
  }),
});
Object.assign(UI_CLICKS, {
  wellkeep: () => {
    const W = wellNow();
    if (!W) return;
    const r = Sim.command(st, W.cmd);
    sayResult(r, W.dry ? 'The well is to be rebuilt.' : 'The well is to be maintained.');
  },
});
