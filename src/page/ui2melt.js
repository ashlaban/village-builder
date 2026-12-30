// @sys page/ui2melt: the forge's panel turned to melting down (VB-2445): the pieces to spare, how many go, and the metal they give back
// ======== melting down: spare pieces worked back into metal at the household's own smithy (sim/melting) ========
// Kim, 30 Dec 2026: goods nobody ordered can be melted down. Melt beside the title of the forge's panel (page/ui2forge) turns it to the
// pieces to spare; its sections, its number and its smith are the forge's. The poorest pieces go first.
const meltMost = (x) => Math.min(VB['sim/melting'].MELT.most, x.spare);
const meltRows = (hh, V) =>
  (Sim.meltingView(st, hh.id) || []).map((x) => ({
    ...x,
    have: x.spare,
    t: forgeTasks('melting').find((q) => q.what === x.what),
    most: meltMost(x),
    needs: (n) => [{ good: 'charcoal', need: n * x.fuel, have: V.charcoal }],
    gives: (n) =>
      placeRow(
        goodIcon(x.metal),
        esc(cap(sellStuff(x.metal))),
        `+${sellNeed(n * x.back)}`,
        'The poorest pieces go first; some of the metal is lost in the fire',
      ),
    work: 'Melt down',
    plan: 'meltplan',
  }));
UI_CLICKS.meltplan = () => {
  const all = Sim.meltingView(st, playedHouse().hh.id) || [],
    x = all.find((y) => y.what === ui.forge?.what) || all[0];
  if (x) forgeAdd('melting', x.what, Math.min(ui.forge.n, meltMost(x)), 'melt down');
};
