// @sys page/input: map input, panel navigation, UI visibility and speed controls
// ---- input ----
// a right click (or a long press) never opens the browser's own menu, anywhere in the game (Kim, 18 Dec); the game's own handlers still run
document.addEventListener('contextmenu', (e) => e.preventDefault());
// Nor does the page itself zoom, on any screen (Kim, 28 Dec 2026): Safari's own pinch, which it tells by these events, is refused; the map's
// two fingers are its pointers, below. The other browsers, and a double tap, are held by touch-action (styles/panels.css), and the zoom Safari
// makes on a text field in focus by the viewport's maximum-scale (head.html).
for (const k of ['gesturestart', 'gesturechange'])
  document.addEventListener(k, (e) => e.preventDefault(), { passive: false });
const pointers = new Map();
let drag = null,
  pinch = null,
  moved = 0,
  before = { x: 0, y: 0, z: 1, follow: false }; // the map as the first finger came down
// How far from where it came down a finger may stray and still tap. Measured to the farthest point, not summed along the way: a finger
// at rest trembles by a pixel an event, 120 events a second, and a tap held a moment longer was taken for a drag (Kim, 29 Dec: "some
// touches are missed").
const TAP_PX = 8,
  pressed = { x: 0, y: 0 };
const strayed = (e) => (moved = Math.max(moved, Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y)));
// A brush on the map (page/editor): while one is held, a drag of one pointer paints, by mapBrush(sx, sy, first), and does not move the
// map; two fingers, the wheel and the keys still do. `stroke`: such a drag is under way.
// mapGrab (page/editplace): with no brush held, a press on something the editor can lift returns the drag that moves it (a brush, with
// 'cancel' for a press that did not move, which is a tap, or a second finger), or null, and the map moves as ever.
let mapBrush = null,
  mapGrab = null,
  grab = null,
  stroke = false;
stage.addEventListener('pointerdown', (e) => {
  stage.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) Object.assign(pressed, { x: e.clientX, y: e.clientY });
  stopIntro();
  vel.x = vel.y = 0;
  zt = cam.z;
  if (pointers.size === 1) before = { x: cam.x, y: cam.y, z: cam.z, follow: followPlayed };
  if (pointers.size === 1 && mapBrush && e.button === 0) {
    stroke = true;
    drag = null;
    pinch = null;
    mapBrush(e.clientX, e.clientY, true);
  } else if (pointers.size === 1 && e.button === 0 && mapGrab && !u2Bare && (grab = mapGrab(e.clientX, e.clientY))) {
    stroke = true;
    drag = null;
    pinch = null;
    moved = 0;
    grab(e.clientX, e.clientY, true);
  } else if (pointers.size === 1) {
    drag = { t: performance.now() };
    moved = 0;
    pinch = null;
    stage.classList.add('dragging');
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: cam.z, m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    drag = null;
    moved = 99;
    if (stroke) {
      stroke = false;
      if (grab) grab(e.clientX, e.clientY, 'cancel');
      else if (mapBrush) mapBrush(e.clientX, e.clientY, null);
      grab = null;
    } // a second finger ends the stroke (and puts back what was lifted)
  }
});
stage.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) {
    if (e.pointerType === 'mouse') pick(e.clientX, e.clientY, false);
    return;
  }
  const dx = e.clientX - p.x,
    dy = e.clientY - p.y;
  p.x = e.clientX;
  p.y = e.clientY;
  if (stroke && grab) {
    strayed(e);
    if (moved >= TAP_PX) grab(e.clientX, e.clientY, false);
    return;
  }
  if (stroke && mapBrush) {
    mapBrush(e.clientX, e.clientY, false);
    return;
  }
  if (pinch && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y),
      mx = (a.x + b.x) / 2,
      my = (a.y + b.y) / 2;
    cam.x -= (mx - pinch.m.x) / cam.z;
    cam.y -= (my - pinch.m.y) / cam.z;
    zoomAt(mx, my, (pinch.z * d) / pinch.d / cam.z);
    pinch.m = { x: mx, y: my };
    zt = cam.z;
  } else if (drag) {
    strayed(e);
    if (moved >= TAP_PX) followPlayed = false; // dragging the map lets go of the played pawn (page/play)
    cam.x -= dx / cam.z;
    cam.y -= dy / cam.z;
    const now = performance.now(),
      dt = Math.max(8, now - drag.t) / 1000;
    vel.x = 0.75 * vel.x + 0.25 * (-dx / cam.z / dt);
    vel.y = 0.75 * vel.y + 0.25 * (-dy / cam.z / dt);
    drag.t = now;
  }
});
function endPointer(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (pointers.size === 0) {
    if (stroke && grab) {
      // a lift that did not move is a tap
      const g = grab;
      stroke = false;
      grab = null;
      if (moved < TAP_PX) {
        g(e.clientX, e.clientY, 'cancel');
        pick(e.clientX, e.clientY);
      } else g(e.clientX, e.clientY, null);
      return;
    }
    if (stroke) {
      stroke = false;
      if (mapBrush) mapBrush(e.clientX, e.clientY, null);
      return;
    } // null: the stroke is over
    const tap = !!drag && moved < TAP_PX;
    if (tap) pick(e.clientX, e.clientY);
    if (!drag || tap || performance.now() - drag.t > 90) {
      vel.x = vel.y = 0;
    }
    drag = null;
    pinch = null;
    stage.classList.remove('dragging');
  } else if (pointers.size === 1) {
    pinch = null;
    drag = { t: performance.now() };
    vel.x = vel.y = 0;
  }
}
stage.addEventListener('pointerup', endPointer);
// A touch the phone took for itself, a swipe to another app (Kim, 1 Jan 2027), was never meant for the map: nothing is tapped, and the
// map goes back to where it was. The other fingers down with it are let go of too.
stage.addEventListener('pointercancel', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.clear();
  if (stroke && grab) grab(e.clientX, e.clientY, 'cancel');
  else if (stroke && mapBrush) mapBrush(e.clientX, e.clientY, null);
  else if (drag || pinch) {
    Object.assign(cam, { x: before.x, y: before.y, z: before.z });
    zt = cam.z;
    followPlayed = before.follow;
  }
  stroke = false;
  grab = drag = pinch = null;
  vel.x = vel.y = 0;
  stage.classList.remove('dragging');
});
stage.addEventListener('pointerleave', (e) => {
  // in play the tile tapped stays marked while the pointer is over its panel or ring (Kim, 15 Dec: the outline went as the mouse
  // left the map for the panel); its callout's closing clears it (page/ui2land)
  const playing = u2Live() && !!st && !choose && played() >= 0;
  if (e.pointerType === 'mouse' && !pointers.size && !selectionPinned && !playing) {
    sel = -1;
    selPawn = -1;
    hoverDirty = true;
  }
});
stage.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    stopIntro();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zt = clamp(zt * Math.exp(-dy * (e.ctrlKey ? 0.008 : 0.0016)), zMin(), zMax);
    anchor = { x: e.clientX, y: e.clientY };
  },
  { passive: false },
);

const keys = new Set();
// The overlays' keys are their registry's (overlayShortcut, page/overlays): L, O, J, a digit 6 to 9 or Y, U, I, 0 for none, [ and ].
const SHORTCUTS = {
  t: () => openTree(),
  g: () => (gridOn = !gridOn), // the hex grid and the regions: keys alone since the old map bar went (Kim, 7 Dec 2026)
  r: () => (L.regions.visible = !L.regions.visible),
  f: 'centre',
  h: () => u2Live() && bareMap(!u2Bare), // the interface hidden, or shown again (page/ui2)
};
window.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.isComposing) return;
  const field = !!(e.target.closest && e.target.closest('input, select, textarea'));
  const editing = !$('editor').hidden && $('landing').hidden && $('genScreen').hidden;
  // the archipelago editor's Undo and Redo (page/editor): Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y; a text field keeps its own
  if (editing && (e.ctrlKey || e.metaKey) && !e.altKey && !field && /^[zy]$/i.test(e.key)) {
    e.preventDefault();
    edStep(e.key.toLowerCase() === 'z' && !e.shiftKey);
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (!$('tree').hidden) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeTree();
    }
    return;
  }
  // While choosing whom to play (page/choose) the map moves and zooms by its keys, and the rest of the interface's keys wait
  // In the archipelago editor (page/editor) too; there Esc puts down the tool held, and with none it is the Main menu
  if (editing && e.key === 'Escape' && !field) {
    if (!edDropTool()) $('edMenu').click();
    return;
  }
  const choosing = editing || (!$('choose').hidden && $('landing').hidden && $('genScreen').hidden);
  if (choosing && !/^(arrow(left|right|up|down)|[wasd+=-])$/.test(e.key.toLowerCase())) return;
  // Esc closes what is open, one thing at a time (page/ui2hud closeTop); with nothing open it opens the main menu, and on the main menu
  // it goes back to the game (VB-338)
  if (e.key === 'Escape' && !(e.target.closest && e.target.closest('input, select, textarea'))) {
    if (!$('landing').hidden) {
      if (!$('landEdBack').hidden)
        $('landEdBack').click(); // opened from the editor: back to it
      else if (!$('landBack').hidden) $('landBack').click();
      return;
    }
    if (!$('genScreen').hidden) {
      startBack();
      return;
    } // on the start, Main menu
    if (u2Bare) return bareMap(false);
    if (activePanel !== null) openPanel(null);
    else if (closeTop()) return;
    else if (st && !demo && !building && !skipping && $('genScreen').hidden) showLanding();
    return;
  }
  if (!$('genScreen').hidden || !$('landing').hidden) return; // a menu screen is up: the game's keys wait
  // panels and layers by a letter, wherever the focus is but in a text field; F centres the map on the selection
  const press = SHORTCUTS[e.key.toLowerCase()] || overlayShortcut(e.key.toLowerCase()); // the overlays' keys (page/overlays)
  if (press && !e.shiftKey && !(e.target.closest && e.target.closest('input, select, textarea'))) {
    if (typeof press === 'function') press();
    else if (press === 'centre') centreSelection();
    else $(press).click();
    return;
  }
  if (e.target.closest && e.target.closest('button, input, select, textarea, summary')) return;
  const k = e.key.toLowerCase();
  if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd'].includes(k)) {
    keys.add(k);
    stopIntro();
    e.preventDefault();
  }
  if (k === ' ') {
    e.preventDefault();
    setSpeed(speed === 0 ? lastSpeed : 0);
  }
  const pace = [...PACES, Infinity][+k - 1]; // 1 to 4 are the corner's buttons, 5 runs as fast as it goes
  if (pace) setSpeed(pace);
  if (k === '+' || k === '=' || k === '-') {
    stopIntro();
    const r = stage.getBoundingClientRect();
    anchor = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    zt = clamp(zt * (k === '-' ? 0.8 : 1.25), zMin(), zMax);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());

$('genMenu').addEventListener('click', () => startBack());
$('landNew').addEventListener('click', () => openStart());
// Quick start: a tiny populous island at one of the seeds that hold its villages, with no start screen and no choice of whom to play
$('landQuick').addEventListener('click', () => {
  if (!building)
    build(DEMO.seeds[(Math.random() * DEMO.seeds.length) | 0], 'populous', 't', null, true, { isles: true });
});
$('landLoad').addEventListener('click', () => showSaves(true));
$('landBack').addEventListener('click', () => {
  $('landing').hidden = true;
  const m = document.getElementById('u2Menu');
  if (m) m.focus();
});
$('genForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const seed = $('genSeed').value.trim();
  if (!/^\d{1,9}$/.test(seed)) {
    $('genMsg').textContent = 'The seed is a whole number of up to 9 digits.';
    $('genMsg').hidden = false;
    return;
  }
  choice.lat = +$('genClimate').value; // VB-807
  const land = {
    isles: genIsles().value !== '',
    gap: +genIsles().value,
    coast: genCoast().value,
    goods: genGoods().value,
  };
  if (!building) build(+seed, $('genScenario').value, $('genSize').value, null, false, land);
});
// Panel choices and folds belong to the page, never to saved simulation state.
let activePanel = null,
  selectionPinned = false;
function openPanel(panel) {
  activePanel = panel;
  $('drawer').hidden = panel !== 'debug';
  drawerTab = panel === 'debug' ? panel : null;
  const dbg = document.getElementById('u2Dbg'); // the new interface's debug corner (page/ui2)
  if (dbg) dbg.setAttribute('aria-expanded', String(panel === 'debug'));
}
// A panel's fold is a chevron (VB-338); its name says what a press does: Collapse or Expand.
function nameFold(button) {
  const name = button.getAttribute('aria-expanded') === 'true' ? 'Collapse' : 'Expand';
  button.setAttribute('aria-label', name);
  button.title = name;
}
document.querySelectorAll('.sheet-expand').forEach((button) =>
  button.addEventListener('click', () => {
    const collapsed = $(button.dataset.sheet).classList.toggle('collapsed');
    button.setAttribute('aria-expanded', String(!collapsed));
    nameFold(button);
    if (!collapsed && button.dataset.sheet === 'drawer') renderDrawer();
  }),
);
let lastSpeed = 1;
// a day at 1× is a slow walk, a week wants 10×; 5× between (Kim, 30 Dec 2026). The corner's buttons and their keys both read this.
const PACES = [1, 5, 10, 30];
// Whether game time t (in st.t's unit) is long enough at the speed now for the player to see what stands on the map that long: a mark up for
// less only flashes (Kim, 1 Jan 2027; page/ui2occ, page/ui2lying). Paused, anything is.
const SEEN_S = 3;
const seenLong = (t) => (t / (Sim.DAY / 24)) * HOUR_SECONDS >= SEEN_S * speed;
// Pause and the paces (page/ui2's corner, the keys Space and 1-5): the speed the run goes at.
function setSpeed(v) {
  if (v > 0) lastSpeed = v;
  if (speed !== v) redraw('marks'); // which short-lived marks are drawn goes by the speed (seenLong)
  speed = v;
}
