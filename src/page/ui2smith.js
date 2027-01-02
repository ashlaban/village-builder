// @sys page/ui2smith: the workshops in the build menu: the smithy, the two furnaces, the pottery and its tile kiln (VB-2242; design 08);
// and the way to the smithy with the worn tools (VB-2247)
// Each workshop's icon and words, by the making it is (the verb project, page/ui2hud `workshop`).
const WORKSHOPS = {
  smithy: {
    label: 'Smithy',
    icon: () => actIcon('anvil'),
    say: 'A forge and an anvil, to make and mend tools for the household and its neighbours.',
  },
  'furnace/bloomery': {
    label: 'Bloomery',
    icon: () => actIcon('furnace'),
    say: 'A furnace that smelts bog ore and wood into iron.',
  },
  'furnace/copper': {
    label: 'Copper furnace',
    icon: () => goodIcon('metal/copper'),
    say: 'It smelts copper ore and wood into bars, for kettles.',
  },
  pottery: {
    label: 'Pottery',
    icon: () => goodIcon('crockery'),
    say: 'A wheel and a kiln, for more and better pots from each load of clay.',
  },
  tilekiln: {
    label: 'Tile kiln',
    icon: () => goodIcon('rooftile'),
    say: 'To fire the roof tiles that well-off neighbours order.',
  },
};
// ---- the workshops in the build menu (page/ui2tray) ----
// One of each: what stands (its walls of stone where it may have them), what is under way, and what can be begun or what it lacks, with
// what it takes and what it would bring a year (sim/workshops workshopsView)
/** @returns {TrayItem[]} */
function trayShops(f) {
  const { hh } = playedHouse(),
    open = new Map(Sim.workshopsView(st, hh.id).map((V) => [V.what, V])),
    walled = yardEntries(Sim.farmView(st, f.id, st.player.pawn)).filter((x) => !x.kind);
  return Object.entries(WORKSHOPS).map(([what, W]) => {
    const V = open.get(what),
      p = VB['sim/projects'].projectsOf(st, 'household', hh.id).find((x) => x.what === what),
      y = walled.find((x) => x.what === what),
      why = V && !holdsRole('household') ? 'only the head of the household has it built' : V && V.lacks;
    return {
      k: what,
      name: W.label,
      icon: W.icon,
      line: W.say,
      s: p ? 'build' : !V ? 'has' : why ? 'no' : 'can',
      why: why || '',
      needs: V && {
        hours: stepHours([{ kind: 'raisestage', hours: V.hours }]),
        timber: V.takes.timber || 0,
        loads: shopLoads(what, V.takes, hh, f),
      },
      left: p ? projectLeft(p) : 0,
      gives: V ? [shopGives(V)] : [],
      free: true,
      begin: () => shopBegin(what),
      more: !p && !V && y && y.walls && !y.walls.stone ? trayWalls(y) : undefined,
    };
  });
}
// Each load a workshop takes, with what the household has free for it beyond what it keeps for itself
function shopLoads(what, takes, hh, f) {
  const out = {};
  for (const p of VB['sim/makings'].makingOf(what).needs(st, hh, f))
    out[p.k] = { need: takes[p.k], have: Math.max(0, p.have - (p.need - takes[p.k])) };
  return out;
}
function shopGives({ cost, gain, repays }) {
  const n = Math.round(gain);
  return {
    k: 'gain',
    icon: goodIcon('grain'),
    n: `+${n}/yr`,
    cls: repays ? 'v0' : 'v1',
    label: `Worth about ${plural(n, 'ration')} a year`,
    why:
      `It would bring your household about ${plural(n, 'ration')} a year, and costs about ${Math.round(cost)} in work and goods` +
      `${repays ? '' : ': it would not soon repay itself'}.`,
  };
}
// Workshop `what`, or the ard, begun as the head's project
function shopBegin(what) {
  const id = played(),
    r = Sim.command(st, {
      actor: id,
      verb: 'project',
      target: st.pawns[id].household,
      args: { what },
      source: 'player',
    });
  sayResult(r, `The ${(WORKSHOPS[what]?.label ?? what).toLowerCase()} is begun.`);
  return r;
}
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
  ard: () => shopBegin('ard'),
  tosmith: (d) => {
    const { id } = playedHouse();
    sayResult(
      Sim.command(st, { actor: id, verb: 'toSmith', target: +d.pawn, source: 'player' }),
      'The way to the smithy is planned.',
    );
  },
});
