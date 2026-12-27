// @sys page/ui2smith: the acts that begin a workshop, on the house's ring: the smithy, the two furnaces, the pottery and its tile kiln (VB-2242; design 08);
// and the way to the smithy with the worn tools (VB-2247)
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
  tilekiln: {
    label: 'Tile kiln',
    icon: () => goodIcon('rooftile'),
    say: 'Build a tile kiln: to fire the roof tiles that well-off neighbours order',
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
// Under the five tools of the Stores list (page/ui2anchor), what can be done about the worn ones (VB-2247): one of the household sent
// to the smithy with them, or to fetch those that lie there, unless it is in the plan already; nothing where no tool needs the smith or none is in reach.
function smithWay(hh) {
  const V = Sim.smithView(st, hh.id);
  if (!V || (V.why !== null && !V.planned)) return '';
  if (V.planned) return `<div class="u2-sellacts"><span class="u2-anone">${goodIcon('plan')} In the plan</span></div>`;
  const names = V.tools.join(', '),
    walk = `${fmtWork(Math.max(1, Math.round(V.hours)), 'short')} there and back`,
    label = V.fetch ? `Fetch the tools (${V.done} of ${V.tools.length} mended)` : 'Take the worn tools to the smith';
  return (
    `<div class="u2-sellacts"><button type="button" class="u2-chip go" data-hud="tosmith" data-pawn="${V.who}" title="${esc(`${names}: ${walk}`)}">` +
    `${actIcon('walk')}<span>${label}</span></button></div>`
  );
}
Object.assign(UI_CLICKS, {
  tosmith: (d) => {
    const { id } = playedHouse();
    sayResult(
      Sim.command(st, { actor: id, verb: 'toSmith', target: +d.pawn, source: 'player' }),
      'The way to the smithy is planned.',
    );
    ui.aheadHTML = '';
  },
});
