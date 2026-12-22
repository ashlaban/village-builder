// @sys page/ui2cookpot: the alerts of the cooking pot (VB-2216), the crockery (VB-2226) and the pottery (VB-2217; design 08)
// The first of the job `kinds` open at the played house, as an alert's fix (its act on the house's ring adds it to the plan), or null.
function houseJobFix(hh, house, kinds) {
  const key = kinds.map((k) => `${k}:h${hh.id}`).find((k) => st.jobs.has(k));
  return key ? { tile: house, hud: 'planadd', target: key } : null;
}
// The played household's own reading of a view, for a house with a roof: {...view, house, fix (of `kinds`)}, or null.
function houseReading(view, kinds) {
  const { hh, f } = playedHouse();
  if (!hh || !f || campOf(f)) return null;
  const V = view(hh);
  return V ? { ...V, house: f.house, fix: houseJobFix(hh, f.house, kinds(V)) } : null;
}
const houseGo = (V) => ({ go: { tile: V.house, chain: null }, ...(V.fix ? { fix: V.fix } : {}) });
// ======== the cooking pot: one in use and a spare; with none the household cooks improvised ========
// A warning once the household has no spare cooking pot (the next break leaves it without), a problem once it has none in use (it
// cooks improvised: longer, and more of the food is wasted). Its fix is the firing on the house's ring (Fire pots, or the pottery's
// kiln) while that work is open; otherwise its words say to buy one (at the fair or at a neighbour's door).
conditionAlert('cookpot', {
  icon: goodIcon('cookpot'),
  check: () => {
    const V = houseReading(
      (hh) => Sim.cookpotView(st, hh.id),
      () => ['fire', 'kilnfire'],
    );
    return V && V.lacking > 0 ? V : null;
  },
  look: (V) => ({
    level: V.inUse ? 'warning' : 'problem',
    n: V.inUse ? '!' : '0',
    line: V.inUse
      ? `No spare cooking pot: when this one breaks, the meals are cooked improvised${V.fix ? '' : '; buy one'}`
      : `No cooking pot: the meals take longer and waste food${V.fix ? '' : '; buy one at the fair or a door'}`,
    ...houseGo(V),
  }),
});
// ======== the crockery: a warning with nothing to eat from, a hint when clay may replace wood ========
conditionAlert('crockery', {
  icon: goodIcon('crockery'),
  check: () => {
    const V = houseReading(
      (hh) => Sim.crockeryView(st, hh.id),
      (x) => (x.eats === null ? ['carve'] : ['fireware', 'kilnfire']),
    );
    return V && (V.eats === null || (V.eats === 'wood' && V.fix)) ? V : null;
  },
  look: (V) => ({
    level: V.eats === null ? 'warning' : 'info',
    n: V.eats === null ? '0' : '!',
    line:
      V.eats === null
        ? `No crockery: some of each meal is wasted${V.fix ? '' : '; carving bowls takes wood'}`
        : 'You eat from wood: clay crockery lasts longer and makes varied meals go further',
    ...houseGo(V),
  }),
});
// ======== the pottery: a hint once the orders neighbours made would repay a workshop; its fix begins one ========
conditionAlert('pottery', {
  level: 'info',
  icon: goodIcon('crockery'),
  dismissable: true,
  check: () => {
    const V = houseReading(
      (hh) => Sim.potteryView(st, hh.id),
      () => [],
    );
    return V && V.pays ? { ...V, fix: V.why ? null : { tile: V.house, hud: 'pottery' } } : null;
  },
  look: (V) => ({
    line:
      `Neighbours ordered ${plural(V.pots, 'pot')} and ${plural(V.sets, 'set')} of crockery: a pottery would repay itself` +
      (V.why ? `; ${V.why}` : ''),
    ...houseGo(V),
  }),
});
// The pottery's act on the house's ring, while the household may begin one (sim/potter potteryWhy); null otherwise.
function potteryAct(hh) {
  const V = Sim.potteryView(st, hh.id);
  if (!V || V.why) return null;
  return act({ hud: 'pottery' }, goodIcon('crockery'), 'Pottery', {
    group: 'home',
    say: 'Build a pottery: a wheel and a kiln, for more and better pots from each load of clay',
  });
}
