// @sys page/ui2: the new interface's shell, the main one in every scenario (`?classic`: the old one): its top bar and the settler's strip; styles: src/ui2.css
// ======== the new interface ========
// A second interface over the same map and the same Sim, built for a phone's thumb first and a desk's pointer second. It is the page's
// own: it reads st and acts through Sim, as the old one does. With it on (body.ui2) the old panels are hidden, not removed: the old
// interface's tests and tools ask for it (window.VB_CLASSIC, tests/lib/page.js), and `?classic` in the address shows it by hand.
// It is the main interface (Kim, 29 Nov 2026): it shows in every scenario once whom to play is chosen (that panel is still the old
// interface's), and in solo from the choice of a landing on; the start's menus and the editor are the old interface's.
// UI2 says it may show at all; u2Live() that it shows now.
const UI2 = !window.VB_CLASSIC && !/[?&]classic\b/.test(location.search);
const u2Live = () => UI2 && !demo && (!!site || (!!st && !choose)); // every scenario (Kim, 29 Nov); whom to play is still the old panel
let u2Shown = false;
// The speeds offered: pause and three paces, named by what they are for (a day at 1× is a slow walk; a week wants 10×).
const U2_SPEEDS = [1, 10, 30]; // a day at 1× is a slow walk; a week wants 10×
// a pace as chevrons, one to three: the speed button's face and its unfolded choices
const u2Chevrons = (n) => {
  let d = '';
  for (let k = 0; k < n; k++) d += `M${1.5 + k * 5.5} 2L${6.5 + k * 5.5} 7L${1.5 + k * 5.5} 12`;
  const wd = 5.5 * (n - 1) + 8;
  return (
    `<svg class="u2-chev" viewBox="0 0 ${wd} 14" style="width:${(wd * 1.6).toFixed(1)}px;height:22px" aria-hidden="true">` +
    `<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  );
};
// the unfolded paces: pause (its label kept), then one to three chevrons for 1×, 10× and 30×
const u2PaceButtons = () =>
  '<button type="button" id="u2Pause" data-u2speed="0" aria-pressed="false" aria-label="Pause" title="Pause (Space)">' +
  `<span>Pause</span><b>${ICON.pause}</b></button>` +
  U2_SPEEDS.map(
    (v, k) =>
      `<button type="button" data-u2speed="${v}" aria-pressed="false" aria-label="Speed ${v}×" title="Speed ${v}×">` +
      `<b>${u2Chevrons(k + 1)}</b></button>`,
  ).join('');
// One unfolded corner at a time: 'paces', 'cal', 'modes', 'lenses' or null.
function u2Fold(which) {
  for (const [k, fold, btn] of [
    ['paces', u2.paces, u2.pace],
    ['cal', u2.calp, u2.cal],
    ['modes', u2.modes, u2.mode],
    ['lenses', u2.lenses, u2.lensbtn],
    ['face', u2.facep, u2.face], // the pawn's panel under the portrait (page/ui2anchor faceRender)
  ]) {
    fold.hidden = which !== k;
    btn.setAttribute('aria-expanded', String(which === k));
    btn.classList.toggle('on', which === k);
  }
  if (which === 'cal') u2CalKey = '';
}
let u2 = null, // the shell's elements, by name
  u2Clock = -1,
  u2Pace = '',
  u2Doing = '';
// ---- marks on the land ----
// What the interface puts on the map itself: elements anchored to tiles (a field's badge, the house's gauges, a callout with what can
// be done there). u2Marks(list) sets them, [{id, tile, html, cls, call}]: an element is kept while its id stays and rewritten only
// when its html changes; u2Place puts each at its tile every frame the camera or the list has changed. A callout (call) is kept inside
// the screen and flips under its tile when there is no room above.
const u2Anchor = new Map();
const U2_PANEL_Z = 1, // the zoom at which an anchored panel shows at its own size (page/ui2anchor)
  U2_PANEL_MAX = Infinity; // no cap: a fixed size on the landscape, zoomed in as the map is (Kim, 30 Nov) // id -> {el, tile, html, call}
let u2PlaceKey = '';
function u2Marks(list) {
  const seen = new Set();
  for (const m of list) {
    seen.add(m.id);
    let a = u2Anchor.get(m.id);
    if (!a) {
      a = { el: document.createElement('div'), html: null };
      u2.pins.appendChild(a.el);
      u2Anchor.set(m.id, a);
      u2PlaceKey = '';
    }
    if (a.tile !== m.tile || a.call !== !!m.call || !!a.anchor !== !!m.anchor) u2PlaceKey = '';
    if (String(a.off) !== String(m.off) || !!a.world !== !!m.world) u2PlaceKey = '';
    a.tile = m.tile;
    a.off = m.off || null; // [dx, dy]: where it stands from its tile's centre, in pixels at the zoom U2_PANEL_Z (scaled with the map)
    a.world = !!m.world; // a set size on the landscape, as the anchored panels (the house's gauges; Kim, 30 Nov)
    a.call = !!m.call;
    a.anchor = m.anchor || null;
    if (a.html !== m.html || a.el.className !== `u2-mark ${m.cls || ''}`) {
      a.html = m.html;
      a.el.className = `u2-mark ${m.cls || ''}`;
      a.el.innerHTML = m.html;
      u2PlaceKey = '';
    }
  }
  for (const [id, a] of u2Anchor)
    if (!seen.has(id)) {
      a.el.remove();
      u2Anchor.delete(id);
    }
}
function u2Place() {
  if (!u2Anchor.size || !w) return;
  const r = stage.getBoundingClientRect(),
    key = `${cam.x.toFixed(1)},${cam.y.toFixed(1)},${cam.z.toFixed(4)},${r.width},${r.height}`;
  if (key === u2PlaceKey) return;
  u2PlaceKey = key;
  const hex = w.R * cam.z, // a tile's radius on the screen
    top =
      Math.max(
        ...[u2.top, u2.lens, u2.key, u2.alert, u2.help]
          .filter((e) => !e.hidden)
          .map((e) => e.getBoundingClientRect().bottom),
      ) + 6,
    bot =
      Math.min(
        r.height,
        ...[u2.sitecard, u2.does, u2.dock, u2.sheet].filter((e) => !e.hidden).map((e) => e.getBoundingClientRect().top),
      ) - 6;
  u2.pins.classList.toggle('far', hex < 15);
  // a tile's ring of acts (page/ui2land placeMarks): the hexagon it lies on about as large as the tile's neighbours' centres
  for (const a of u2Anchor.values())
    if (a.el.classList.contains('u2-ring')) a.el.style.setProperty('--R', `${(w.R * U2_PANEL_Z * 1.8).toFixed(1)}px`); // scaled with the map
  for (const a of u2Anchor.values()) {
    if (a.anchor) continue; // the anchored panels last, over the marks they unfold from
    let x = r.left + r.width / 2 + (w.hx[a.tile] - cam.x) * cam.z,
      y = r.top + r.height / 2 + (w.hy[a.tile] - cam.y) * cam.z,
      below = false;
    if (a.call && a.held && a.held.key === `${key}|${a.tile}`) {
      // the camera has not moved and only the callout's content changed (a chip's words opened, a message): its top stays where the
      // finger left it and it grows downwards, scrolling within the land left below (the playtests of 27 Nov: a card that grew
      // upwards moved its buttons under the finger)
      a.el.style.maxHeight = '';
      const room = Math.max(120, bot - a.held.top),
        tall = a.el.offsetHeight > room;
      a.el.classList.toggle('scroll', tall);
      if (tall) a.el.style.maxHeight = `${room}px`;
      a.el.classList.toggle('held', a.held.top + a.el.offsetHeight > a.held.y0); // grown over its own tile: no arrow
      a.el.style.transform = `translate(${a.held.x.toFixed(1)}px, ${a.held.top.toFixed(1)}px) translate(-50%, 0)`;
      continue;
    }
    if (a.call) {
      // above its tile where there is room, else under it, else where there is most, and never under the bars
      // a callout taller than the land between the bars scrolls within it, its top and its close never under a bar
      a.el.style.maxHeight = '';
      a.el.classList.remove('held');
      const room = Math.max(120, bot - top),
        tall = a.el.offsetHeight > room;
      a.el.classList.toggle('scroll', tall);
      if (tall) a.el.style.maxHeight = `${room}px`;
      const cw = a.el.offsetWidth,
        ch = a.el.offsetHeight,
        over = y - hex * 0.9 - ch >= top,
        under = y + hex * 0.9 + ch <= bot;
      x = Math.max(cw / 2 + 6, Math.min(r.width - cw / 2 - 6, x));
      below = !over && (under || bot - y > y - top);
      const y0 = y;
      y += below ? hex * 0.9 : -hex * 0.9;
      y = below ? Math.max(top, Math.min(bot - ch, y)) : Math.min(bot, Math.max(top + ch, y));
      a.held = { key: `${key}|${a.tile}`, x, top: below ? y : y - ch, y0: below ? Infinity : y0 - hex * 0.5 };
    }
    a.el.classList.toggle('below', below);
    const up = a.call && !below ? '-100%' : a.call ? '0' : '-50%';
    // a tile's ring of acts has a fixed size on the landscape (Kim, 30 Nov): scaled with the map about the tile's centre
    const ring = a.el.classList.contains('u2-ring') ? ` scale(${(cam.z / U2_PANEL_Z).toFixed(3)})` : '';
    // a mark set off its tile's centre (the gauges under the house, the build-up pin beside it) is set off by a distance on the
    // landscape, so that it stays at its tile as the map is zoomed out (Kim, 30 Nov: marks drawn on the wrong tile)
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
    a.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, ${up})${ring}`;
  }
  // a panel anchored in the world (page/ui2anchor): above the mark it unfolds from, or above its hex, and never kept inside the screen,
  // so that it moves with the map and leaves the screen with its anchor (Kim, 29 Nov)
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
    const s = Math.min(U2_PANEL_MAX, cam.z / U2_PANEL_Z);
    a.el.style.transformOrigin = '0 0';
    a.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${s.toFixed(3)}) translate(-50%, ${down ? '0' : '-100%'})`;
  }
}
function u2Init() {
  if (!UI2) return;
  const root = document.createElement('div');
  root.className = 'u2';
  root.id = 'u2';
  root.innerHTML = `
    <div id="u2Pins"></div>
    <div class="u2-top" id="u2Top">
      <button type="button" class="u2-corner u2-cal" id="u2Cal" aria-expanded="false" hidden></button>
      <div class="u2-alert" id="u2Alert" hidden></div>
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
      <div class="u2-abody down u2-facep" id="u2Facep" role="group" hidden></div></div>
    <div class="u2-help u2-card" id="u2Help" role="status" hidden></div>
    <div class="u2-lens" id="u2Lens" role="group" aria-label="What the map shows" hidden></div>
    <div class="u2-key" id="u2Key" hidden></div>
    <div class="u2-mid" id="u2Mid"><div class="u2-welcome u2-card" id="u2Welcome" hidden></div></div>
    <div class="u2-sitebar" id="u2SiteCard" aria-live="polite" hidden></div>
    <section class="u2-sheet u2-card" id="u2Sheet" aria-live="polite" hidden></section>
    <p class="u2-does" id="u2Does" hidden></p>
    <div class="u2-dock" id="u2Dock" hidden>
      <div class="u2-pcard u2-card" id="u2Pcard" aria-live="polite" hidden></div>
      <div class="u2-days" id="u2Days" role="group" aria-label="The days ahead by the hour" hidden></div>
      <div class="u2-ahead" id="u2Ahead" role="group" aria-label="The game days ahead: the plan's tasks against their deadlines" hidden></div>
      <div class="u2-dockrow"><div class="u2-planbar" id="u2Plan" role="group" aria-label="The plan" hidden></div></div></div>
    <div class="u2-bottom" id="u2Bottom" hidden>
      <div class="u2-cornerwrap"><button type="button" class="u2-corner" id="u2Mode" aria-expanded="false"></button>
        <div class="u2-fold up left" id="u2Modes" role="group" aria-label="Modes" hidden></div></div>
      <div class="u2-cornerwrap u2-lenscorner"><button type="button" class="u2-corner" id="u2LensBtn" aria-expanded="false"></button>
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
  u2.menu.addEventListener('click', () => showLanding());
}
// Each frame (page/frame): the date, the speed pressed and what the settler does, written only when they change.
function u2Frame() {
  if (!UI2 || !u2) return;
  const live = u2Live();
  if (live !== u2Shown) {
    u2Shown = live;
    document.body.classList.toggle('ui2', live);
    u2.u2.hidden = !live;
    if (!live) u2Marks([]);
  }
  if (!live) return;
  const playing = !!st && !site && !demo;
  u2.cal.hidden = u2.speed.hidden = !playing;
  if (!playing && (!u2.calp.hidden || !u2.paces.hidden)) u2Fold(null);
  u2.does.hidden = true; // what the settler does, as words: put away (Kim, 29 Nov)
  u2.dock.hidden = !playing || played() < 0 || !u2.welcome.hidden;
  // the portrait under the calendar (Kim, 29 Nov): a played pawn's, put away while the year is unfolded over it
  u2.facewrap.hidden = u2.dock.hidden || !u2.calp.hidden;
  // watching (nobody played): the calendar, the speed, the menu and the lenses; the modes are a played pawn's
  u2.bottom.hidden = !playing || !u2.welcome.hidden;
  u2.mode.parentElement.hidden = played() < 0;
  if (u2.dock.hidden) {
    u2.sheet.hidden = u2.alert.hidden = true;
    if (!site) u2Marks([]);
    if (!u2.bottom.hidden) renderModes();
  } else renderHud();
  u2Place();
  if (site) siteMarks();
  if (!playing) return;
  const pace = speed === 0 ? `p${lastSpeed}` : `r${speed}`;
  if (pace !== u2Pace) {
    u2Pace = pace;
    const k = U2_SPEEDS.indexOf(speed === 0 ? lastSpeed : speed);
    u2.pace.innerHTML = speed === 0 ? ICON.pause : u2Chevrons(k + 1);
    u2.pace.classList.toggle('paused', speed === 0);
    u2.pace.setAttribute('aria-label', speed === 0 ? 'Paused: game speed' : `Speed ${speed}×: game speed`);
    u2.pace.title = speed === 0 ? 'Paused' : `Speed ${speed}×`;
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
    const id = played(),
      idle = id >= 0 && typeof hudWaits === 'function' ? hudIdle() : '',
      does = id >= 0 ? `${st.pawns[id].given}: ${Sim.describe(st, id)}${idle ? `. ${idle}` : ''}` : '';
    if (does !== u2Doing) {
      u2Doing = does;
      u2.does.textContent = does;
    }
  }
}
u2Init();
