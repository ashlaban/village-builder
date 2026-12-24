// @sys page/ui2smith: the acts that begin a workshop, on the house's ring: the smithy, the two furnaces and the pottery (VB-2242; design 08)
// Each workshop's icon and words, by the making it is (the verb project, page/ui2hud `workshop`).
const WORKSHOPS = {
  smithy: {
    label: 'Smithy',
    icon: () => actIcon('anvil'),
    say: 'Build a smithy: a forge and an anvil, to make and mend tools for the household and its neighbours',
  },
  'furnace/bloomery': {
    label: 'Bloomery',
    icon: () => actIcon('furnace'),
    say: 'Build a bloomery: a furnace that smelts bog ore and wood into iron',
  },
  'furnace/copper': {
    label: 'Copper furnace',
    icon: () => goodIcon('metal/copper'),
    say: 'Build a copper furnace: it smelts copper ore and wood into bars, for kettles',
  },
  pottery: {
    label: 'Pottery',
    icon: () => goodIcon('crockery'),
    say: 'Build a pottery: a wheel and a kiln, for more and better pots from each load of clay',
  },
};
// What a workshop costs and brings, in words, both in rations
const workshopWorth = ({ cost, gain }) => `costs ${Math.round(cost)} rations, brings ${Math.round(gain)} a year`;
// The acts for household hh: one a workshop its farm has neither standing nor under way (sim/workshops workshopsView). Its first tap
// shows what it takes and what it is worth, its second begins it; while something is lacking the act is dimmed and a tap says what.
const workshopActs = (hh) =>
  Sim.workshopsView(st, hh.id).map((V) => {
    const W = WORKSHOPS[V.what];
    return act({ hud: 'workshop', target: V.what }, W.icon(), W.label, {
      group: 'home',
      say: `${V.lacks ? cap(V.lacks) : W.say}: ${workshopWorth(V)}`,
      dim: !!V.lacks,
      recipe: V.lacks
        ? null
        : {
            needs: Object.entries(V.takes).map(([g, n]) => ({ icon: goodIcon(g), n })),
            gives: [{ icon: W.icon() }, { icon: goodIcon('grain'), n: `${Math.round(V.gain)}/yr` }],
            hours: V.hours,
          },
    });
  });
