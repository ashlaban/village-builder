// @sys page/ui2bmode: the build mode (Kim, 1 and 28 Dec 2026): on, the build menu's tray shows (page/ui2tray); a tile tap offers gifts, green and well
// ======== the build mode ========
// Build is a mode of the map, not a sheet: while it is on, the build menu's tray lies over the map (page/ui2tray). What the tray does not
// hold yet is offered on a tapped tile's ring, the act ring's shape (page/ui2place): a gift to the village (page/ui2work), and, to the
// village's head, its green and the green's well. Page state only, never saved: ui.bmode (the mode on), ui.bq ('back' | 'front': where
// new work goes in the queue), ui.bwho (pawn ids: who is to do it), ui.brole (the role of the plan strip's lanes, page/ui2ahead).
function buildMode() {
  buildPick(null);
  ui.bmode = true;
  ui.tab = null;
  ui.msg = ui.binfo = ui.yard = null;
  ui.at = -1;
  ui.panel = null;
  ui.tpick = null;
  if (buildCalls(playedHouse().f)) {
    ui.tray = 'site'; // the first thing to do
    trayPick('farmstead');
  }
  redraw('sheet', 'marks', 'modes', 'tray');
}
const BROLES = [
  { k: 'pawn', name: 'Pawn', icon: () => actIcon('me') },
  { k: 'household', name: 'Head of household', icon: () => actIcon('home') },
  { k: 'village', name: 'Head of village', icon: () => actIcon('village') },
];
// The roles the played pawn holds: always its own; the household's head when it holds it; the village's when it is its alderman.
function bRoles() {
  const { id, hh, f } = playedHouse(),
    v = f && f.village !== undefined && f.village !== null ? st.villages[f.village] : null;
  return BROLES.filter(
    (r) =>
      r.k === 'pawn' ||
      (r.k === 'household' && hh && hh.holder === id) ||
      (r.k === 'village' && v && v.alderman === id),
  );
}
// The role acted in: the one chosen, else the household's head where it is held (the solo settler's), else the pawn's own.
function bRole() {
  const roles = bRoles();
  return (roles.find((r) => r.k === ui.brole) || roles.find((r) => r.k === 'household') || roles[0]).k;
}
const holdsRole = (k) => bRoles().some((r) => r.k === k);
// Who may be given the work: the household's living members, but a child, where the played pawn is its head; else that pawn alone.
// [{id, ok}]
function bPawns() {
  const { id, hh } = playedHouse(),
    head = holdsRole('household'),
    workAge = VB['sim/ages'].AGES.youth,
    ids = hh ? (hh.members || []).filter((m) => st.pawns[m] && st.pawns[m].alive) : [id];
  if (!ids.includes(id)) ids.unshift(id);
  return ids.map((m) => ({ id: m, ok: m === id || (head && st.pawns[m].age >= workAge) }));
}
function bWho() {
  const ok = new Set(
      bPawns()
        .filter((p) => p.ok)
        .map((p) => p.id),
    ),
    who = (ui.bwho || [played()]).filter((m) => ok.has(m));
  return who.length ? who : [played()];
}
// ---- a tapped tile's ring in the build mode (page/ui2place PlaceView) ----
function buildView(i, hh, f) {
  const pawn = st.player.pawn,
    acts = [],
    facts = [];
  const title = i === f.house ? f.name : VB['world/biomes'].BIOMES[w.biome[i]].name;
  const settled = holdsRole('household') && !campOf(f),
    alderman = holdsRole('village');
  // a bridge or a church for the village (page/ui2work): chosen at the farm and placed on the land, or here if this tile would take one
  if (settled && i === f.house) acts.push(...giftPicks(f));
  const gift = settled && i !== f.house ? giftAt(i, pawn, hh) : null;
  if (gift && gift.what && gift.why === null) {
    const may = VB['sim/works'].worksAt(st, hh, i);
    for (const what of may) acts.push(giftAct(what, i, hh, !acts.length));
    if (may.length === 1) facts.push(...giftFacts(gift.what, i, f));
  }
  // the village's green, as its head (Kim, 2 Dec): on a tile where it may lie, in a village of two or more households with none yet
  if (alderman && Sim.greenWhy(st, pawn, i) === null)
    acts.push(
      act({ hud: 'bgreen', tile: i }, actIcon('green'), 'Village green', {
        say: 'Clear the village green here',
        go: !acts.length,
        days: fmtWork(VB['sim/rules'].BUILD.greenHours, 'short'),
      }),
    );
  // its well, ordered on the green by the village's head once the green is cleared (Kim, 2 Dec: digWell; nothing automatic for a player)
  const v = alderman ? st.villages[playedHouse().f.village] : null;
  if (v && v.center === i && Sim.wellWhy(st, pawn) === null)
    acts.push(
      act({ hud: 'bwell' }, actIcon('water'), 'Village well', {
        say: 'Dig the village well on the green',
        go: !acts.length,
      }),
    );
  if (!acts.length)
    facts.push({
      k: 'none',
      icon: actIcon('no'),
      n: '',
      cls: 'v2',
      label: 'Nothing to build here',
      why: gift && gift.what ? `No ${giftOf(gift.what).name.toLowerCase()} here: ${plainWords(gift.why)}.` : '',
    });
  return { name: title, body: '', facts, acts };
}
// What the card's settings add to a plan's task: its place in the queue, and the hands the head names: every pawn ticked, who work
// it together (Kim, 2 Dec).
function bAt() {
  const who = bWho(),
    hand = holdsRole('household') ? { hand: who.length === 1 ? who[0] : who } : {};
  return { ...(ui.bq === 'front' ? { at: 0 } : {}), ...hand };
}
Object.assign(UI_CLICKS, {
  bwell: () => {
    const { f } = playedHouse(),
      r = Sim.command(st, { actor: st.player.pawn, verb: 'digWell', target: f.village, args: {}, source: 'player' });
    sayResult(r, 'The village well is ordered.');
    if (r === true) ui.at = -1;
  },
  bgreen: (d) => {
    const { f } = playedHouse(),
      r = Sim.command(st, {
        actor: st.player.pawn,
        verb: 'layOut',
        target: f.village,
        args: { what: 'found', tile: +d.tile },
        source: 'player',
      });
    sayResult(r, 'The village green is laid out.');
    if (r === true) ui.at = -1;
  },
});
