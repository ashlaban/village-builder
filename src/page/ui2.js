// @sys page/ui2: the interface's shell in every scenario: its top bar and the settler's strip; styles: src/ui2.css
// ======== the new interface ========
// The interface over the map and the Sim, built for a phone's thumb first and a desk's pointer second: it reads st and acts through Sim.
// It shows in every scenario once whom to play is chosen (that screen is still the old look, VB-2196), and in solo from the choice of a
// landing on; the start's menus and the editor have their own. The old interface it replaced went in Dec 2026 (Kim, 4 and 11 Dec).
// u2Live() says it shows now.
const u2Live = () => !demo && (!!site || (!!st && !choose)); // every scenario (Kim); whom to play has its own screen
let u2Shown = false;
// a pace as chevrons, one to four (five uncapped): the speed button's face and its unfolded choices
const u2Chevrons = (n) => {
  let d = '';
  for (let k = 0; k < n; k++) d += `M${1.5 + k * 5.5} 2L${6.5 + k * 5.5} 7L${1.5 + k * 5.5} 12`;
  const wd = 5.5 * (n - 1) + 8;
  return (
    `<svg class="u2-pacechev" viewBox="0 0 ${wd} 14" style="width:${(wd * 1.6).toFixed(1)}px;height:22px" aria-hidden="true">` +
    `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  );
};
// the unfolded paces: pause, then one chevron more for each of PACES, each with its label beside it
const u2PaceButtons = () =>
  '<button type="button" id="u2Pause" data-u2speed="0" aria-pressed="false" aria-label="Pause" title="Pause (Space)">' +
  `<span>Pause</span><b>${ICON.pause}</b></button>` +
  PACES.map(
    (v, k) =>
      `<button type="button" data-u2speed="${v}" aria-pressed="false" aria-label="Speed ${v}×" title="Speed ${v}× (${k + 1})">` +
      `<span>${v}×</span><b>${u2Chevrons(k + 1)}</b></button>`,
  ).join('');
// One unfolded corner at a time: 'paces', 'cal', 'dec', 'modes', 'lenses', 'key', 'face' or null.
const u2Folds = () => [
  ['paces', u2.paces, u2.pace],
  ['cal', u2.calp, u2.cal],
  ['dec', u2.decp, u2.dec], // the Decisions' list (page/ui2dec)
  ['modes', u2.modes, u2.mode],
  ['lenses', u2.lenses, u2.lensbtn],
  ['key', u2.keyp, u2.keybtn], // the overlay's key over the lens corner (page/ui2key)
  ['face', u2.facep, u2.face], // the pawn's panel under the portrait (page/ui2anchor faceRender)
  ['ways', u2.waysp, u2.ways], // the faith's and the culture's (page/ui2ways)
];
function u2Fold(which) {
  if (which && u2Bare) bareMap(false); // opened from a life event's card, which shows over the bare map too
  for (const [k, fold, btn] of u2Folds()) {
    fold.hidden = which !== k;
    btn.setAttribute('aria-expanded', String(which === k));
    btn.classList.toggle('on', which === k);
  }
  if (which === 'cal') redraw('cal');
  if (which === 'dec' || (which === null && st)) renderDec();
}
// The map alone (Kim, 1 Jan 2027: "It must be possible to hide the ui!"): the eye under the debug corner, or H, hides the interface and the
// marks on the land, and the eye alone stays, to bring it all back as it was. The game goes on as it went; the map is dragged and zoomed,
// and a tap on it opens nothing. What stops the game for an answer (a life event, a death) still shows.
let u2Bare = false;
function bareMap(on) {
  u2Bare = on;
  document.body.classList.toggle('bare', on);
  const says = on ? 'Show the interface' : 'Hide the interface';
  u2.eye.innerHTML = on ? ICON.eye : ICON.eyeOff;
  u2.eye.setAttribute('aria-label', says);
  u2.eye.title = `${says} (H)`;
  hoverDirty = true;
}
let u2 = null, // the shell's elements, by name
  u2Editing = false, // the archipelago editor is on the stage: the shell shows its lens corner alone (page/editor)
  u2Clock = -1,
  u2Pace = '';
// ---- marks on the land ----
// What the interface puts on the map itself: elements anchored to tiles (a field's badge, the house's gauges, a callout with what can
// be done there). u2Marks(list) sets them, [{id, tile, html, cls, anchor, off, world}]: an element is kept while its id stays and rewritten only
// when its html changes; u2Place puts each at its tile every frame the camera or the list has changed.
const u2Anchor = new Map();
const U2_PLACE_FINE = 0.85, // a tile's panel's size where a mouse points, of its own size elsewhere
  U2_FINE = typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: fine)') : { matches: false };
// the radius of a tile's ring of acts, in tile radii: a little inside the neighbours' centres (1.73), so that an act does not sit on
// another tile's centre and seem to be its act (Kim, 15 Dec)
const U2_RING = 1.5;
const U2_PANEL_Z = 1; // the zoom at which an anchored panel shows at its own size (page/ui2anchor); it scales with the map, uncapped
// a field's pin (a round mark, page/ui2kit roundIcon) has a set size on the landscape too (Kim): its own size at this zoom, where a
// hex is about 36 px across its corner, as the game opens on a phone; zoomed out until a hex is under TILE_PX (page/edmaps) px it is not drawn
const U2_PIN_Z = 1.3,
  U2_MARKET_MIN = 0.85; // the least scale of a gathering's mark and market
// the panels, and the gathering's mark, that keep that least scale
const u2Steady = (el) => ['market', 'want', 'isle', 'note', 'occ'].some((c) => el.classList.contains(c));
function u2Marks(list) {
  const seen = new Set();
  for (const m of list) {
    seen.add(m.id);
    let a = u2Anchor.get(m.id);
    if (!a) {
      a = { el: document.createElement('div'), html: null };
      // an overlay's labels lie under the pins, also when it is put on after them
      if (/\bu2-ylab\b/.test(m.cls)) u2.pins.prepend(a.el);
      else u2.pins.appendChild(a.el);
      u2Anchor.set(m.id, a);
      redraw('place');
    }
    if (a.tile !== m.tile || !!a.anchor !== !!m.anchor) redraw('place');
    if (String(a.off) !== String(m.off) || !!a.world !== !!m.world) redraw('place');
    a.tile = m.tile;
    a.off = m.off || null; // [dx, dy]: where it stands from its tile's centre, in pixels at the zoom U2_PANEL_Z (scaled with the map)
    a.world = !!m.world; // a set size on the landscape, as the anchored panels (the house's gauges; Kim)
    a.anchor = m.anchor || null;
    a.panel = !!m.panel; // ui.panel's own (page/ui2anchor anchorMark), whose side is chosen as it opens
    if (a.html !== m.html || a.el.className !== `u2-mark ${m.cls || ''}`) {
      a.html = m.html;
      a.el.className = `u2-mark ${m.cls || ''}`;
      // patched, also after an act of the player's: what stands on the map is the same elements until it goes (Kim, 31 Dec 2026)
      patchHTML(a.el, m.html);
      redraw('place');
    }
  }
  for (const [id, a] of u2Anchor)
    if (!seen.has(id)) {
      a.el.remove();
      u2Anchor.delete(id);
    }
  noteLines(list); // the outlines of the groups whose pins these are (page/ui2notes)
}
let u2Seen = ''; // the camera the marks and panels were last placed for: their boxes on the screen are read only when it is the camera's
const u2Cam = () => `${cam.x},${cam.y},${cam.z}`;
function u2Place() {
  if (!u2Anchor.size || !w) return;
  u2Seen = u2Cam();
  const r = stageBox(),
    key = `${cam.x.toFixed(1)},${cam.y.toFixed(1)},${cam.z.toFixed(4)},${r.width},${r.height}`;
  if (!needsDraw('place', key)) return;
  const hex = w.R * cam.z; // a tile's radius on the screen
  u2.pins.classList.toggle('far', hex < TILE_PX); // too small to read: the pins go (ui2.css)
  const pin = ` scale(${(cam.z / U2_PIN_Z).toFixed(3)})`,
    // a gathering's mark and its market stay readable with the map far out, where its whole catchment shows (page/ui2market)
    far = ` scale(${Math.max(U2_MARKET_MIN, cam.z / U2_PIN_Z).toFixed(3)})`;
  // a tile's ring of acts (page/ui2land placeMarks): the hexagon it lies on a little inside the tile's neighbours' centres
  // written once: written every frame a browser may lay the ring out and paint it again
  const R = `${(w.R * U2_PANEL_Z * U2_RING).toFixed(1)}px`;
  for (const a of u2Anchor.values())
    if (a.R !== R && a.el.classList.contains('u2-ring')) a.el.style.setProperty('--R', (a.R = R)); // scaled with the map
  for (const a of u2Anchor.values()) {
    if (a.anchor) continue; // the anchored panels last, over the marks they unfold from
    let x = r.left + r.width / 2 + (w.hx[a.tile] - cam.x) * cam.z,
      y = r.top + r.height / 2 + (w.hy[a.tile] - cam.y) * cam.z;
    // a tile's ring of acts has a fixed size on the landscape (Kim): scaled with the map about the tile's centre
    const ring = a.el.classList.contains('u2-ring')
      ? ` scale(${(cam.z / U2_PANEL_Z).toFixed(3)})`
      : u2Steady(a.el)
        ? far
        : a.el.classList.contains('u2-round') ||
            a.el.classList.contains('u2-ylab') ||
            a.el.classList.contains('u2-cropf') ||
            a.el.classList.contains('u2-whop')
          ? pin // a pin (or a yield label, page/yields), scaled with the map about its centre
          : '';
    // a mark set off its tile's centre (the gauges under the house) is set off by a distance on the
    // landscape, so that it stays at its tile as the map is zoomed out (Kim: marks drawn on the wrong tile)
    if (a.off) {
      x += a.off[0] * (cam.z / U2_PANEL_Z);
      y += a.off[1] * (cam.z / U2_PANEL_Z);
    }
    if (a.world) {
      // a set size on the landscape, as the anchored panels: scaled about the point it stands at, its top there
      a.el.style.transformOrigin = '0 0';
      a.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${(cam.z / U2_PANEL_Z).toFixed(3)}) translate(-50%, 0)`;
      continue;
    }
    a.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)${ring}`;
  }
  // a panel anchored in the world (page/ui2anchor): above the mark it unfolds from, or above its hex, and never kept inside the screen,
  // so that it moves with the map and leaves the screen with its anchor (Kim)
  for (const a of u2Anchor.values()) {
    if (!a.anchor) continue;
    const from = a.anchor.over && u2Anchor.get(a.anchor.over),
      fr = from ? from.el.getBoundingClientRect() : null;
    const x = fr ? fr.left + fr.width / 2 : r.left + r.width / 2 + (w.hx[a.tile] - cam.x) * cam.z,
      down = !!a.anchor.down,
      y = fr
        ? down
          ? fr.bottom + 2
          : fr.top - 2
        : r.top + r.height / 2 + (w.hy[a.tile] - cam.y) * cam.z + (down ? hex * 0.55 : -hex * 0.55);
    // a set size in the world (Kim, 29-30 Nov): its size at the zoom of U2_PANEL_Z, smaller as the map is zoomed out and larger as it is
    // zoomed in, without a cap; scaled about the point at its anchor
    // a tile's panel a little smaller where a mouse points (Kim, 15 Dec: too large on the desktop)
    const s = u2Steady(a.el)
      ? Math.max(U2_MARKET_MIN, cam.z / U2_PANEL_Z)
      : (cam.z / U2_PANEL_Z) * (a.el.classList.contains('place') && U2_FINE.matches ? U2_PLACE_FINE : 1);
    a.el.style.transformOrigin = '0 0';
    a.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${s.toFixed(3)}) translate(-50%, ${down ? '0' : '-100%'})`;
    if (ui.panel && !ui.panel.sided && a.panel)
      panelSide(a.el.offsetHeight * s, fr ? fr.top : y, fr ? fr.bottom : y + (down ? -1.1 : 1.1) * hex, down);
  }
}
// The side of its mark a panel just opened unfolds on (Kim, 30 Dec 2026: the map does not move for it): its usual one where it fits there
// between the top bar and the bottom corners, else the one with more room. Chosen once, so that it does not turn over while the map is dragged
// or a chip unfolds. `h` its height, `top` and `foot` those of what it unfolds from, in px of the screen.
const U2_TOP_FOOT = 76; // the foot of the top bar, and a little air
function panelSide(h, top, foot, down) {
  const up = top - U2_TOP_FOOT,
    under = innerHeight - 70 - foot;
  ui.panel.sided = true;
  if (h <= (down ? under : up) || (down ? under >= up : up >= under)) return;
  ui.panel.down = !down;
  redraw('marks');
}
function u2Init() {
  const root = document.createElement('div');
  root.className = 'u2';
  root.id = 'u2';
  root.innerHTML = `
    <div id="u2Pins"></div>
    <div class="u2-top" id="u2Top">
      <div class="u2-calx" id="u2Calx" hidden>
        <button type="button" class="u2-corner u2-cal" id="u2Cal" aria-expanded="false"></button>
        <div class="u2-season" id="u2Season" hidden></div></div>
      <div class="u2-decwrap" id="u2Decwrap" hidden>
        <button type="button" class="u2-corner u2-dec" id="u2Dec" aria-expanded="false" aria-label="Decisions"></button>
        <section class="u2-abody down u2-decp" id="u2Decp" aria-label="Decisions" hidden></section></div>
      <div class="u2-speed" id="u2Speed" hidden>
        <button type="button" class="u2-corner" id="u2Pace" aria-expanded="false"></button>
        <div class="u2-fold" id="u2Paces" role="group" aria-label="Game speed" hidden>
          ${u2PaceButtons()}</div>
      </div>
      <button type="button" class="u2-corner u2-menu" id="u2Menu" aria-label="Main menu" title="Main menu">
        ${ICON.menu}</button>
    </div>
    <section class="u2-calsheet u2-card" id="u2Calp" aria-label="The year" hidden></section>
    <div class="u2-facewrap" id="u2Facewrap" hidden>
      <button type="button" class="u2-corner u2-face" id="u2Face" data-hud="face" aria-expanded="false"></button>
      <button type="button" class="u2-corner u2-ways" id="u2Ways" data-hud="ways" aria-expanded="false"
        aria-label="Faith and culture" title="Faith and culture"></button>
      <div class="u2-abody down u2-facep" id="u2Facep" role="group" hidden></div>
      <div class="u2-abody down u2-facep" id="u2Waysp" role="group" aria-label="Faith and culture" hidden></div></div>
    <button type="button" class="u2-job" id="u2Job" data-hud="selljob" hidden></button>
    <div class="u2-dbgwrap" id="u2Dbgwrap">
      <button type="button" class="u2-corner u2-dbg" id="u2Dbg" aria-expanded="false" aria-label="Debug" title="Debug">
        ${ICON.bug}</button>
      <button type="button" class="u2-corner u2-eye" id="u2Eye"></button></div>
    <div class="u2-acol" id="u2Acol" role="group" aria-label="Alerts" hidden></div>
    <div class="u2-lens" id="u2Lens" role="group" aria-label="What the map shows" hidden></div>
    <div class="u2-key" id="u2Key" hidden></div>
    <div class="u2-mid" id="u2Mid"><div class="u2-welcome u2-card" id="u2Welcome" hidden></div></div>
    <div class="u2-sitebar" id="u2SiteCard" aria-live="polite" hidden></div>
    <div class="u2-dock" id="u2Dock" hidden>
      <div class="u2-wantgoods" id="u2Wantgoods" role="group" aria-label="The good shown" hidden></div>
      <div class="u2-wantgoods u2-isleviews" id="u2Isleviews" role="group" aria-label="What ties the villages" hidden></div>
      <div class="u2-pcard u2-card" id="u2Pcard" aria-live="polite" hidden></div>
      <div class="u2-proj" id="u2Proj" role="group" aria-label="Projects: the year's long work" hidden></div>
      <div class="u2-jbub" id="u2Projbub" aria-hidden="true" hidden></div></div>
    <div class="u2-traybox" id="u2Tray" hidden></div>
    <div class="u2-crops" id="u2Crops" role="group" aria-label="Crop planning" hidden></div>
    <div class="u2-crops u2-who" id="u2Who" role="group" aria-label="Who goes where" hidden></div>
    <div class="u2-crops" id="u2Herd" role="group" aria-label="Animal planning" hidden></div>
    <div class="u2-bottom" id="u2Bottom" hidden>
      <div class="u2-cornerwrap"><button type="button" class="u2-corner" id="u2Mode" aria-expanded="false"></button>
        <div class="u2-fold up left" id="u2Modes" role="group" aria-label="Modes" hidden></div></div>
      <div class="u2-cornerwrap"><button type="button" class="u2-corner" id="u2PlanBtn" data-hud="planstrip" aria-pressed="false"></button></div>
      <div class="u2-cornerwrap"><button type="button" class="u2-corner" id="u2ProjBtn" data-hud="projects" aria-pressed="false"></button></div>
      <div class="u2-msets" id="u2Msets" role="group" aria-label="The parts of the build menu" hidden></div>
      <div class="u2-cornerwrap u2-lenscorner"><button type="button" class="u2-corner" id="u2LensBtn" aria-expanded="false"></button>
        <div class="u2-keybox">
          <div class="u2-abody u2-keyp" id="u2Keyp" role="group" aria-label="The key" hidden><header id="u2KeyHead"></header></div>
          <div class="u2-keystrip" id="u2KeyStrip" hidden>
            <div class="u2-facts" id="u2KeyViews" role="group" aria-label="Views" hidden></div>
            <div class="u2-facts" id="u2KeyPicks" role="group" hidden></div>
            <button type="button" id="u2KeyBtn" aria-expanded="false"></button></div></div>
        <div class="u2-fold up" id="u2Lenses" role="group" aria-label="What the map shows" hidden></div></div>
    </div>`;
  root.hidden = true;
  document.body.appendChild(root);
  u2 = Object.fromEntries(
    [root, ...root.querySelectorAll('[id]')].map((el) => [el.id.slice(2).toLowerCase() || 'u2', el]),
  );
  // the speed: one corner button showing the pace, unfolding the paces under it (Kim's mobile layout, 28 Nov)
  u2.pace.addEventListener('click', (e) => {
    u2Fold(u2.paces.hidden ? 'paces' : null);
    if (e.detail) u2.pace.blur(); // pressed by a pointer: Space stays the game's pause
  });
  u2.paces.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const v = +b.dataset.u2speed;
    setSpeed(v === 0 ? (speed === 0 ? lastSpeed : 0) : v);
    u2Fold(null);
  });
  u2.cal.addEventListener('click', () => {
    u2Fold(u2.calp.hidden ? 'cal' : null);
    if (!u2.calp.hidden && st) renderCal(); // drawn at once, paused or not
  });
  // the life events' badges in the alert column: a tap opens the card again, a right-click dismisses (page/ui2life)
  u2.acol.addEventListener('click', lifeBadgeTap);
  u2.acol.addEventListener('contextmenu', lifeBadgeDismiss);
  u2.dec.addEventListener('click', () => u2Fold(u2.decp.hidden ? 'dec' : null));
  u2.decp.addEventListener('click', decClick);
  u2.decp.addEventListener('input', tableInput); // the bargaining table's slider (page/ui2table)
  u2.menu.addEventListener('click', () => showLanding());
  // the debug corner under the main menu (Kim, 7 Dec 2026): the old interface's debug drawer (page/drawer), taken into the new interface
  // and unfolded under it in its look (src/ui2.css)
  u2.dbgwrap.appendChild(document.getElementById('drawer'));
  u2.dbg.addEventListener('click', () => openDrawer('debug'));
  u2.eye.addEventListener('click', () => bareMap(!u2Bare));
  bareMap(false);
}
// Each frame (page/frame): the date and the speed pressed, written only when they change.
function u2Frame() {
  if (!u2) return;
  const editing = edLensOn(),
    live = u2Live() || editing;
  if (editing !== u2Editing) {
    // an overlay of the one place only is put away on the way to the other
    const L = overlayOn && U2_LENSES.find((l) => l.k === overlayOn.id);
    if (L && !u2LensFor(L, editing)) chooseOverlay(null);
    u2Editing = editing;
    u2.u2.classList.toggle('ed', editing);
    u2Fold(null);
  }
  if (live !== u2Shown) {
    u2Shown = live;
    document.body.classList.toggle('ui2', live);
    u2.u2.hidden = !live;
    if (!live) u2Marks([]);
  }
  if (!live) return;
  const playing = !!st && !site && !demo;
  u2.calx.hidden = u2.speed.hidden = !playing;
  if (!playing && (!u2.calp.hidden || !u2.paces.hidden)) u2Fold(null);
  u2.dock.hidden = !playing || played() < 0 || !u2.welcome.hidden;
  // the portrait under the calendar (Kim): a played pawn's, put away while the year is unfolded over it
  u2.facewrap.hidden = u2.dock.hidden || !u2.calp.hidden || !u2.decp.hidden;
  // watching (nobody played): the calendar, the speed, the menu and the lenses; the modes are a played pawn's
  u2.bottom.hidden = editing ? false : !playing || !u2.welcome.hidden;
  u2.mode.parentElement.hidden = u2.planbtn.parentElement.hidden = u2.projbtn.parentElement.hidden = played() < 0;
  if (u2.dock.hidden) {
    u2.acol.hidden = u2.season.hidden = u2.decwrap.hidden = true;
    if (!u2.decp.hidden) u2Fold(null);
    if (!site) u2Marks(editing ? edInfoMarks() : []); // the editor's open tile (page/editor)
    if (!u2.bottom.hidden) renderModes();
  } else renderHud();
  perfPiece('modes, the rest');
  u2Place();
  perfPiece('placing');
  if (site) siteMarks();
  if (!playing) return;
  const pace = speed === 0 ? `p${lastSpeed}` : `r${speed}`;
  if (pace !== u2Pace) {
    u2Pace = pace;
    const k = PACES.indexOf(speed),
      word = speed === Infinity ? 'As fast as it goes' : `Speed ${speed}×`; // its key alone (page/input): a chevron more than the last button
    u2.pace.innerHTML = speed === 0 ? ICON.pause : u2Chevrons((k < 0 ? PACES.length : k) + 1);
    u2.pace.classList.toggle('paused', speed === 0);
    u2.pace.setAttribute('aria-label', speed === 0 ? 'Paused: game speed' : `${word}: game speed`);
    u2.pace.title = speed === 0 ? 'Paused' : word;
    for (const b of u2.paces.querySelectorAll('[data-u2speed]'))
      b.setAttribute('aria-pressed', String(+b.dataset.u2speed === speed));
    u2.pause.innerHTML =
      speed === 0 ? `<span>Resume</span><b>${ICON.play}</b>` : `<span>Pause</span><b>${ICON.pause}</b>`;
    u2.pause.setAttribute('aria-label', speed === 0 ? 'Resume' : 'Pause');
  }
  const step = Math.floor(st.t * 12);
  if (step !== u2Clock) {
    u2Clock = step;
    const c = Sim.cal(st.t);
    u2CalButton(c);
    if (!u2.calp.hidden) renderCal();
  }
}
u2Init();
