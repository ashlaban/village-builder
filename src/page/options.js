// @sys page/options: the main menu's Options screen: the interface's theme (VB-1161) and how many decorations the map draws, kept in localStorage
// ---- options: the interface's theme ----
// A theme is a block of tokens under [data-theme] in src/styles/ (Glass in panels.css), with its styling of the pieces (VB-1534),
// over a base stylesheet that holds what every theme shares; the root always carries one, glass by default, set in the markup and here
// (VB-1529). The choice is the page's and the device's: kept in localStorage, never in st or a save. A theme's card shows a sample of
// its own look whatever theme is on: the sample carries the theme's data-theme, so its panel, head and buttons take that theme's
// tokens (VB-1531). Adding a theme is an entry here and a stylesheet of its own, its token block and its styling of the pieces, listed
// in src/styles.json (docs/architecture/modules.md, Adding things).
const THEME_KEY = 'vb.theme';
const THEMES = {
  glass: { name: 'Glass', note: 'Frosted panels and line icons; light or dark with the system.', icons: 'line' },
  mural: { name: 'Mural', note: 'Plaster, ochre and stencils, as the map is painted.', icons: 'stencil' },
};
let theme = 'glass';
try {
  const kept = localStorage.getItem(THEME_KEY);
  if (THEMES[kept]) theme = kept;
} catch (e) {
  /* no storage: the default */
}
function applyTheme() {
  document.documentElement.dataset.icons = THEMES[theme].icons; // the set of icons it shows (page/icons, ICON_SETS)
  document.documentElement.dataset.theme = theme;
}
function drawThemes() {
  $('themeList').innerHTML = Object.entries(THEMES)
    .map(
      ([k, t]) =>
        `<button type="button" class="theme" role="radio" data-theme-choice="${k}" aria-checked="${k === theme}" tabindex="${k === theme ? 0 : -1}">` +
        `<span class="theme-pv" aria-hidden="true"><span class="panel" data-theme="${k}"><b class="head">Spring</b><i class="on"></i><i></i></span></span>` +
        `<span class="theme-name">${esc(t.name)}</span><small>${esc(t.note)}</small></button>`,
    )
    .join('');
}
function setTheme(k) {
  if (!THEMES[k] || k === theme) return;
  theme = k;
  applyTheme();
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch (e) {
    /* no storage: the choice holds until the page is closed */
  }
  drawThemes();
  const on = $('themeList').querySelector('[aria-checked="true"]');
  if (on) on.focus();
}
applyTheme();
// ---- options: the map's decorations (Kim, 22 Dec 2026) ----
// How many of the trees, bushes, flowers, stones and loose cliff rocks the map draws (draw/bake fewer, draw/cliffs). It only changes the
// picture: the trees that stand in the wood are the simulation's. Kept as the theme is.
const DECOR_KEY = 'vb.decor';
const DECOR = {
  full: { name: 'Full', note: 'All trees and stones.', share: 1 },
  half: { name: 'Half', note: 'Smoother scrolling.', share: 0.5 },
  few: { name: 'Few', note: 'An open map.', share: 0.25 },
};
let decor = 'full';
try {
  const kept = localStorage.getItem(DECOR_KEY);
  if (DECOR[kept]) decor = kept;
} catch (e) {
  /* no storage: the default */
}
const decorShare = () => DECOR[decor].share;
function drawDecor() {
  $('decorList').innerHTML = Object.entries(DECOR)
    .map(
      ([k, d]) =>
        `<button type="button" class="theme" role="radio" data-decor="${k}" aria-checked="${k === decor}" tabindex="${k === decor ? 0 : -1}">` +
        `<span class="theme-name">${esc(d.name)}</span><small>${esc(d.note)}</small></button>`,
    )
    .join('');
}
function setDecor(k) {
  if (!DECOR[k] || k === decor) return;
  decor = k;
  try {
    localStorage.setItem(DECOR_KEY, decor);
  } catch (e) {
    /* no storage: the choice holds until the page is closed */
  }
  redecorate();
  drawDecor();
  $('decorList').querySelector('[aria-checked="true"]').focus();
}
// Opened from the main menu, it takes the menu card's place, as Saves does, and closes back to it.
function showOptions(on) {
  $('optionsScreen').hidden = !on;
  if (on) {
    drawThemes();
    drawDecor();
    $('optionsClose').focus();
  } else if (!$('landing').hidden) $('landOptions').focus();
}
$('landOptions').addEventListener('click', () => showOptions(true));
$('optionsClose').addEventListener('click', () => showOptions(false));
$('themeList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-theme-choice]');
  if (b) setTheme(b.dataset.themeChoice);
});
$('decorList').addEventListener('click', (e) => {
  const b = e.target.closest('[data-decor]');
  if (b) setDecor(b.dataset.decor);
});
$('optionsScreen').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.stopPropagation();
    showOptions(false);
    return;
  }
  // a radio group: the arrows move the choice
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  const inDecor = !!e.target.closest('#decorList');
  if (!step || !(inDecor || e.target.closest('#themeList'))) return;
  e.preventDefault();
  const next = (keys, at) => keys[(keys.indexOf(at) + step + keys.length) % keys.length];
  if (inDecor) setDecor(next(Object.keys(DECOR), decor));
  else setTheme(next(Object.keys(THEMES), theme));
});
