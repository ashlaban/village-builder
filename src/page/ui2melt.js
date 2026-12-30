// @sys page/ui2melt: the forge's panel turned to melting down (VB-2445): the pieces to spare, how many go, and the metal they give back
// ======== melting down: spare pieces worked back into metal at the household's own smithy (sim/melting) ========
// Kim, 30 Dec 2026: goods nobody ordered can be melted down. The tab Melt down of the forge's panel (page/ui2forge) lists the pieces to
// spare; their rows, their number and their hand are the forge's. The poorest pieces go first.
// What melting n pieces of x gives and takes
function meltFacts(x, n, V) {
  const metal = x.metal === 'metal/copper' ? 'copper' : 'iron',
    back = sellNeed(n * x.back);
  return [
    {
      k: 'metal',
      icon: goodIcon(x.metal),
      n: `+${back}`,
      label: `${cap(metal)} this gives back`,
      why: `The poorest pieces go first. They give back ${back} ${metal}; the rest is lost in the fire.`,
    },
    forgeTakes('charcoal', 'charcoal', 'Charcoal', n * x.fuel, V.charcoal),
    forgeHours(n * x.hours),
  ];
}
const meltMost = (x) => Math.min(VB['sim/melting'].MELT.most, x.spare);
const meltRows = (hh, V) =>
  (Sim.meltingView(st, hh.id) || []).map((x) => ({
    ...x,
    have: x.spare,
    done: 'melted',
    t: forgeTasks('melting').find((q) => q.what === x.what),
    most: meltMost(x),
    facts: (n) => meltFacts(x, n, V),
    plan: 'meltplan',
  }));
UI_CLICKS.meltplan = () => {
  const x = (Sim.meltingView(st, playedHouse().hh.id) || []).find((y) => y.what === ui.forge?.what);
  if (x) forgeAdd('melting', x.what, Math.min(ui.forge.n, meltMost(x)), 'melt down');
};
