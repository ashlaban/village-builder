// @sys page/ui2smith: the acts that begin a smithy and a bloomery, on the house's ring beside the pottery's (VB-2242; design 08, Iron)
// Each workshop's name, icon and words, by the making it is (the verb project, page/ui2hud `workshop`).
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
};
// The acts for household hh: one a workshop its farm has neither standing nor under way (sim/ironwork workshopsView). Its first tap
// shows what it takes, its second begins it; while something is lacking the act is dimmed and a tap says what and how much.
const workshopActs = (hh) =>
  Sim.workshopsView(st, hh.id).map(({ what, hours, takes, lacks }) => {
    const W = WORKSHOPS[what];
    return act({ hud: 'workshop', what }, W.icon(), W.label, {
      group: 'home',
      say: lacks ? cap(lacks) : W.say,
      dim: !!lacks,
      recipe: lacks
        ? null
        : {
            needs: Object.entries(takes).map(([g, n]) => ({ icon: goodIcon(g), n })),
            gives: [{ icon: W.icon() }],
            hours,
          },
    });
  });
