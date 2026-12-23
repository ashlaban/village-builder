// @sys page/options: the main menu's Options screen: how many decorations the map draws and whether new archipelagos have landmarks, kept in localStorage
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
// ---- options: natural landmarks (Kim, 23 Dec 2026) ----
// Whether a new archipelago, the editor's too, is raised with natural landmarks (gen/landmarks). A game under way, and a save, keep the
// land they were made with (sim/saves).
const MARKS_KEY = 'vb.landmarks';
const MARKS = {
  on: { name: 'On', note: 'A few, each with a small bonus.' },
  off: { name: 'Off', note: 'None in new archipelagos.' },
};
let marks = 'on';
try {
  if (localStorage.getItem(MARKS_KEY) === 'off') marks = 'off';
} catch (e) {
  /* no storage: the default */
}
const landmarksOn = () => marks === 'on';
// A row of choices as a radio group in the list `id`: `all` by key, `at` the one chosen.
function drawChoices(id, all, at) {
  $(id).innerHTML = Object.entries(all)
    .map(
      ([k, d]) =>
        `<button type="button" class="choice" role="radio" data-choice="${k}" aria-checked="${k === at}" tabindex="${k === at ? 0 : -1}">` +
        `<span class="choice-name">${esc(d.name)}</span><small>${esc(d.note)}</small></button>`,
    )
    .join('');
}
// The rows of the screen, by their lists: the choices, the one chosen, and what choosing does.
const CHOICES = {
  decorList: {
    all: DECOR,
    key: DECOR_KEY,
    at: () => decor,
    set: (k) => {
      decor = k;
      redecorate();
    },
  },
  marksList: { all: MARKS, key: MARKS_KEY, at: () => marks, set: (k) => (marks = k) },
};
const drawOptions = () => Object.entries(CHOICES).forEach(([id, c]) => drawChoices(id, c.all, c.at()));
function setChoice(id, k) {
  const c = CHOICES[id];
  if (!c.all[k] || k === c.at()) return;
  c.set(k);
  try {
    localStorage.setItem(c.key, k);
  } catch (e) {
    /* no storage: the choice holds until the page is closed */
  }
  drawChoices(id, c.all, k);
  /** @type {HTMLElement} */ ($(id).querySelector('[aria-checked="true"]')).focus();
}
// Opened from the main menu, it takes the menu card's place, as Saves does, and closes back to it.
function showOptions(on) {
  $('optionsScreen').hidden = !on;
  if (on) {
    drawOptions();
    $('optionsClose').focus();
  } else if (!$('landing').hidden) $('landOptions').focus();
}
$('landOptions').addEventListener('click', () => showOptions(true));
$('optionsClose').addEventListener('click', () => showOptions(false));
for (const id in CHOICES)
  $(id).addEventListener('click', (e) => {
    const b = under(e, '[data-choice]');
    if (b) setChoice(id, b.dataset.choice);
  });
$('optionsScreen').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.stopPropagation();
    showOptions(false);
    return;
  }
  // a radio group: the arrows move the choice
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  const list = under(e, '.choices');
  if (!step || !list) return;
  e.preventDefault();
  const c = CHOICES[list.id],
    keys = Object.keys(c.all);
  setChoice(list.id, keys[(keys.indexOf(c.at()) + step + keys.length) % keys.length]);
});
