// @sys page/options: the main menu's Options screen: how many decorations the map draws, kept in localStorage
// The interface has one look, Glass (styles/panels.css), set in the markup. The choice of a second, Mural (VB-1161), went on 22 Dec 2026
// (Kim): the game's own interface (ui2) did not follow it.
// The element that matches sel at or above where an event fell.
const under = (e, sel) => /** @type {HTMLElement} */ (e.target).closest(sel);
// ---- options: the map's decorations (Kim, 22 Dec 2026) ----
// How many of the trees, bushes, flowers, stones and loose cliff rocks the map draws (draw/bake fewer, draw/cliffs). It only changes the
// picture: the trees that stand in the wood are the simulation's. Kept in localStorage, never in st or a save.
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
        `<button type="button" class="choice" role="radio" data-decor="${k}" aria-checked="${k === decor}" tabindex="${k === decor ? 0 : -1}">` +
        `<span class="choice-name">${esc(d.name)}</span><small>${esc(d.note)}</small></button>`,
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
  /** @type {HTMLElement} */ ($('decorList').querySelector('[aria-checked="true"]')).focus();
}
// Opened from the main menu, it takes the menu card's place, as Saves does, and closes back to it.
function showOptions(on) {
  $('optionsScreen').hidden = !on;
  if (on) {
    drawDecor();
    $('optionsClose').focus();
  } else if (!$('landing').hidden) $('landOptions').focus();
}
$('landOptions').addEventListener('click', () => showOptions(true));
$('optionsClose').addEventListener('click', () => showOptions(false));
$('decorList').addEventListener('click', (e) => {
  const b = under(e, '[data-decor]');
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
  if (!step || !under(e, '#decorList')) return;
  e.preventDefault();
  const keys = Object.keys(DECOR);
  setDecor(keys[(keys.indexOf(decor) + step + keys.length) % keys.length]);
});
