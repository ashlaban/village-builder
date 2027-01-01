// @sys page/ui2notes: the land's notifications by group, with the map zoomed out (Kim, 23 Dec 2026), as the overlays' numbers are
// ======== the pins by group ========
// Zoomed out past reading a tile (page/edmaps groupLevel), a pin on a tile is too small and is not drawn (page/ui2 u2Place `far`).
// What asks for the player there is told by one pin for each group of seven tiles, then of 49, then of 343 (world/groups), at the
// group's middle, its outline drawn on the land so that it is not read as the middle tile's: the most pressing one's icon and colour,
// and at its shoulder on how many tiles something stands; one alone keeps its
// own number. A tap lists them, and a line's tap goes to its tile, zoomed in (the map stays where it is until then). A mark counts when
// page/ui2land landMarks gives it a `note`, {icon, name, n (its number), press (2 red, 1 gold, 0)}: a field that waits for work, work
// under way, the plan's tasks, a window nothing in the plan sees to, an alert's fix, goods at the landing that the frost will take, the fair. A
// crop that only grows, other gatherings, the household's things on the ground, the farmstead's own marks and the lenses' do not.
const NOTE_LIFT = 0.8; // how far over the group's middle its pin stands while an overlay's number lies there, of the group's radius
/** @typedef {{icon: string, name: string, n: string | number, press: number, tile: number}} Note */
/** @type {Map<string, Note[]>} the notes now on the land, by their pin: one a tile, the most pressing first */
let notesNow = new Map(),
  notesLevel = 0; // the level they were grouped at
// Every frame: the pins laid again when the zoom crosses from one level of groups to another
function notesTick() {
  if (w && groupLevel() !== notesLevel) redraw('marks');
}
function notePins(marks) {
  notesNow = new Map();
  notesLevel = groupLevel();
  if (!notesLevel) return [];
  const { groupAt } = VB['world/groups'], // of the few tiles with a note, not the map's: that took the phone 30 to 80 ms at each level
    tiles = new Map(); // one note a tile
  for (const m of marks) {
    if (!m.note) continue;
    const had = tiles.get(m.tile);
    if (!had || m.note.press > had.press) tiles.set(m.tile, { ...m.note, tile: m.tile });
  }
  for (const n of tiles.values()) {
    const id = `note${notesLevel}-${groupAt(w, n.tile, notesLevel).key}`;
    if (!notesNow.has(id)) notesNow.set(id, []);
    notesNow.get(id).push(n);
  }
  const lift = overlayOn ? NOTE_LIFT * w.R * 7 ** (notesLevel / 2) : 0;
  return [...notesNow].map(([id, notes]) => {
    notes.sort((a, b) => b.press - a.press);
    const [first] = notes,
      { x, y } = groupAt(w, first.tile, notesLevel);
    return {
      id,
      tile: first.tile,
      off: [(x - w.hx[first.tile]) * U2_PANEL_Z, (y - lift - w.hy[first.tile]) * U2_PANEL_Z],
      cls: `u2-round note ${toneCls(first.press)}`,
      html: roundIcon(first.icon, notes.length > 1 ? notes.length : first.n),
      why: notes.map((n) => n.name).join(', '),
    };
  });
}
// The outlines of the groups whose pins are among the marks set (page/ui2 u2Marks)
const noteLays = []; // drawings, kept and reused
function noteLines(marks) {
  const pins = marks.filter((m) => notesNow.has(m.id));
  pins.forEach((m, k) => {
    if (!noteLays[k]) L.hover.addChild((noteLays[k] = new PIXI.Graphics()));
    const { x, y } = VB['world/groups'].groupAt(w, m.tile, notesLevel);
    noteLays[k].context = groupLine(notesLevel);
    noteLays[k].position.set(x, y);
    noteLays[k].visible = true;
  });
  for (let k = pins.length; k < noteLays.length; k++) noteLays[k].visible = false;
}
// The panel of a group's pin (page/ui2anchor anchorMark): a line a tile; null once the pin is gone, or the zoom has left its level
function anchorNotes(id) {
  const notes = notesNow.get(id);
  if (!notes) return null;
  return {
    title: plural(notes.length, 'place'),
    html: `<div class="u2-notes">${notes
      .map(
        (n) =>
          `<button type="button" data-hud="notego" data-tile="${n.tile}" title="Go to its tile">` +
          `<i class="${toneCls(n.press)}">${n.icon}</i><span>${esc(n.name)}</span><b>${n.n}</b>${actIcon('target')}</button>`,
      )
      .join('')}</div>`,
  };
}
// To a note's tile, near enough to read it, its panel and ring open
UI_CLICKS.notego = (d) => {
  stopIntro();
  cam.z = zt = Math.max(cam.z, U2_PIN_Z);
  UI_CLICKS.gotile(d);
};
