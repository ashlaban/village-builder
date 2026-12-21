// @sys page/ui2cookpot: the cooking pot's alert (VB-2216; design.md, The cooking pot)
// ======== the cooking pot: one in use and a spare; with none the household cooks improvised ========
// A warning once the household has no spare cooking pot (the next break leaves it without), a problem once it has none in use (it
// cooks improvised: longer, and more of the food is wasted). Its fix is the firing on the house's ring (Fire pots) where the household
// holds clay and wood; otherwise its button goes to the house and its words say to buy one (at the fair or at a neighbour's door).
conditionAlert('cookpot', {
  icon: goodIcon('cookpot'),
  check: () => {
    const { hh, f } = playedHouse();
    if (!hh || !f || campOf(f)) return null;
    const V = Sim.cookpotView(st, hh.id);
    return V && V.lacking > 0 ? { ...V, house: f.house } : null;
  },
  look: (V) => ({
    level: V.inUse ? 'warning' : 'problem',
    n: V.inUse ? '!' : '0',
    line: V.inUse
      ? `No spare cooking pot: when this one breaks, the meals are cooked improvised${V.canFire ? '' : '; buy one'}`
      : `No cooking pot: the meals take longer and waste food${V.canFire ? '' : '; buy one at the fair or a door'}`,
    go: { tile: V.house, chain: V.canFire ? 'fire' : null },
    ...(V.canFire ? { fix: chainFix(V.house, 'fire') } : {}),
  }),
});
