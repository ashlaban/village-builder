// @sys page/ui2bmode: the build mode (Kim, 1 and 28 Dec 2026): on, the build menu's tray shows (page/ui2tray), and a tap on a hex says what can be built there
// ======== the build mode ========
// Build is a mode of the map, not a sheet: while it is on, the build menu's tray lies over the map (page/ui2tray), and a tapped
// hex narrows it to what can be built there. Page state only, never saved: ui.bmode (the mode on), ui.bq ('back' | 'front': where
// new work goes in the queue), ui.bwho (pawn ids: who is to do it), ui.brole (the role of the plan strip's lanes, page/ui2ahead).
function buildMode() {
  buildPick(null);
  ui.bmode = true;
  ui.tab = null;
  ui.msg = null;
  ui.at = -1;
  ui.panel = null;
  ui.tpick = null;
  ui.thex = -1;
  ui.tray ??= 'main'; // folded when last left: open again
  if (buildCalls(playedHouse().f)) {
    ui.tray = 'main'; // the first thing to do
    trayPick('farmstead');
  }
  redraw('marks', 'modes', 'tray');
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
// What the card's settings add to a plan's task: its place in the queue, and the hands the head names: every pawn ticked, who work
// it together (Kim, 2 Dec).
function bAt() {
  const who = bWho(),
    hand = holdsRole('household') ? { hand: who.length === 1 ? who[0] : who } : {};
  return { ...(ui.bq === 'front' ? { at: 0 } : {}), ...hand };
}
