// @sys page/ui2modes: the bottom corners of the new interface: the mode selector with its submodes, and the map's lens
// ======== modes and lenses (Kim's mobile layout, 28 Nov; the modes as Kim gave them, 29 Nov 2026) ========
// Bottom left, the mode: Plan (crop and animal planning), Build, Info (a placeholder), Social (pawn, household, village) and Archipelago
// (population, culture); the submodes of the mode on
// unfold beside it in the list when it is tapped. Bottom right, what the map shows: Plain or one lens (an overlay of page/overlays). Each unfolds upwards, one
// fold at a time (page/ui2 u2Fold). The mode is read off what is open (ui.tab, ui.place), so a tab opened from a callout moves it too.
// Info, animal planning, the village, population and culture are placeholders for now (Kim).
const U2_MODES = [
  { k: 'plan', name: 'Plan', icon: () => goodIcon('plan') },
  { k: 'build', name: 'Build', icon: () => actIcon('build') },
  { k: 'info', name: 'Info', icon: () => ICON.eye },
  { k: 'social', name: 'Social', icon: () => ICON.people },
  { k: 'isles', name: 'Archipelago', icon: () => ICON.regions },
];
const U2_SUBS = {
  plan: [
    { k: 'crops', tab: null, name: 'Crop planning', icon: () => goodIcon('field') },
    { k: 'animals', tab: 'animals', name: 'Animal planning', icon: () => goodIcon('beast') },
  ],
  social: [
    { k: 'pawn', tab: 'me', name: 'Pawn', icon: () => actIcon('me') },
    { k: 'household', tab: 'stores', name: 'Household', icon: () => actIcon('home') },
    { k: 'village', tab: 'village', name: 'Village', icon: () => actIcon('village') },
  ],
  isles: [
    { k: 'population', tab: 'population', name: 'Population', icon: () => goodIcon('people') },
    { k: 'culture', tab: 'culture', name: 'Culture', icon: () => ICON.customs },
  ],
};
// the modes and submodes not built yet: chosen, they show as pressed and open nothing
const U2_SOON = {
  animals: { name: 'Animal planning', icon: () => goodIcon('beast') },
  village: { name: 'Village', icon: () => actIcon('village') },
  culture: { name: 'Culture', icon: () => ICON.customs },
  population: { name: 'Population', icon: () => goodIcon('people') },
  info: { name: 'Info', icon: () => ICON.eye },
};
// Every overlay, in the game and in the archipelago editor alike (Kim, 17 Dec 2026: the editor's overlays are the same component with a
// disallow list): a new overlay shows in both unless ED_LENS_OFF names it. The editor's world has no run, so it leaves out the lenses
// that read one (who lives where, the herds, the crops, the paths walked).
const U2_LENSES = [
  { k: '', name: 'Plain', icon: 'minimap' },
  { k: 'land', name: 'Land', icon: 'land' },
  { k: 'fertility', name: 'Fertility', icon: 'fertility' },
  { k: 'woodland', name: 'Woodland', icon: 'woodland' },
  { k: 'grazing', name: 'Grazing', icon: 'grazing' },
  { k: 'yields', name: 'Yield', icon: 'grazing', svg: () => goodIcon('hay') },
  { k: 'sitescore', name: 'House sites', icon: 'land', svg: () => actIcon('home') },
  { k: 'wear', name: 'Paths', icon: 'wear' },
  // the rest of the overlays (the old map bar's; Kim, 6 Dec: every one in the lens corner)
  { k: 'ground', name: 'Ground', icon: 'ground' },
  { k: 'reach', name: 'Reach', icon: 'reach' },
  { k: 'wildfood', name: 'Wild food', icon: 'wildfood' },
  { k: 'walks', name: 'Walks', icon: 'walks' },
  { k: 'freshwater', name: 'Water', icon: 'freshwater' },
  // how the land was made (page/biomemap, page/edmaps; the editor's first, Kim 16 Dec 2026; the game's too, Kim 17 Dec)
  { k: 'biomemap', name: 'Biomes', icon: 'land' },
  { k: 'edheight', name: 'Height', icon: 'ground', svg: () => goodIcon('mountain') },
  { k: 'edtemp', name: 'Temperature', icon: 'temp' },
  { k: 'edwarmth', name: 'Growing warmth', icon: 'temp', svg: () => actIcon('sow') },
  { k: 'edsoil', name: 'Soil', icon: 'ground', svg: () => goodIcon('soil') },
  { k: 'edwinter', name: 'Winter', icon: 'temp', svg: () => seasonIcon(3) },
  { k: 'edwind', name: 'Wind', icon: 'wind' },
  { k: 'edpress', name: 'Air pressure', icon: 'wind' },
  { k: 'edcurrent', name: 'Water current', icon: 'current' },
  { k: 'edrain', name: 'Rain', icon: 'freshwater', svg: () => goodIcon('rain') },
  { k: 'edmoist', name: 'Ground moisture', icon: 'freshwater' },
  { k: 'edbasins', name: 'Basins', icon: 'freshwater' },
];
// the lenses the archipelago editor leaves out: each reads a run
const ED_LENS_OFF = new Set(['land', 'grazing', 'yields', 'sitescore', 'wear', 'walks']);
// whether lens l is offered in the editor (editing) or in the game
const u2LensFor = (l, editing) => !editing || !ED_LENS_OFF.has(l.k);
// The lenses offered where the map is now: the editor's, or the game's.
const u2LensList = () => U2_LENSES.filter((l) => u2LensFor(l, u2Editing));
let u2SubsOpen = ''; // the mode whose submodes are unfolded in the mode list
function u2ModeNow() {
  if (ui.place || ui.bmode || ui.tab === 'build') return 'build';
  if (ui.tab === 'culture' || ui.tab === 'population') return 'isles';
  if (ui.tab === 'info') return 'info';
  if (['me', 'stores', 'village'].includes(ui.tab)) return 'social';
  return 'plan';
}
function u2SubNow(mode) {
  const subs = U2_SUBS[mode];
  return subs ? (subs.find((s) => s.tab === (ui.tab || null)) || subs[0]).k : '';
}
function renderModes() {
  const mode = u2ModeNow(),
    sub = u2SubNow(mode),
    lens = overlayOn ? overlayOn.id : '',
    mark = played() >= 0 && (!!ui.buildCall || planGapsShown().length > 0),
    key = `${mode}|${sub}|${lens}|${mark}|${!!ui.buildCall}|${u2SubsOpen}|${u2Editing}`;
  u2.dock.classList.toggle('off', mode !== 'plan');
  renderKey();
  if (!needsDraw('modes', key)) return;
  const M = U2_MODES.find((m) => m.k === mode),
    L = U2_LENSES.find((l) => l.k === lens) || U2_LENSES[0];
  u2.mode.innerHTML = M.icon() + (mark ? '<span class="u2-badge">!</span>' : '');
  u2.mode.setAttribute('aria-label', `Mode: ${M.name}`);
  u2.mode.title = M.name;
  // a mode with submodes unfolds them beside it when tapped (Kim); the others open at once. While one is unfolded the modes lose
  // their labels and each submode wears its own, tilted, over it (Kim)
  u2.modes.classList.toggle('subs', !!u2SubsOpen);
  u2.modes.innerHTML = U2_MODES.map(
    (m) =>
      `<div class="u2-moderow"><button type="button" data-mode="${m.k}" aria-pressed="${m.k === mode}"` +
      `${U2_SUBS[m.k] ? ` aria-expanded="${u2SubsOpen === m.k}"` : ''}${m.k === 'build' && ui.buildCall ? ' class="call"' : ''}>` +
      `<b>${m.icon()}</b><span>${m.name}</span></button>` +
      (u2SubsOpen === m.k
        ? U2_SUBS[m.k]
            .map(
              (s) =>
                `<button type="button" class="u2-sub" data-sub="${s.k}" aria-pressed="${m.k === mode && s.k === sub}" ` +
                `aria-label="${s.name}" title="${s.name}"><b>${s.icon()}</b><i class="u2-tilt">${s.name}</i></button>`,
            )
            .join('')
        : '') +
      '</div>',
  ).join('');
  u2.lensbtn.innerHTML = L.svg ? L.svg() : ICON[L.icon];
  u2.lensbtn.setAttribute('aria-label', `The map: ${L.name}`);
  u2.lensbtn.title = L.name;
  renderMsets();
  u2.lenses.innerHTML = u2LensList()
    .map(
      (l) =>
        `<button type="button" data-u2lens="${l.k}" aria-pressed="${l.k === lens}"><span>${l.name}</span><b>${l.svg ? l.svg() : ICON[l.icon]}</b></button>`,
    )
    .join('');
}
// open the tab a mode or submode shows (null: the plan alone)
function u2Open(tab) {
  if (ui.place) buildPick(null);
  ui.bmode = false;
  if (panelTab(tab)) return;
  if (tab === 'build') buildMode();
  else {
    ui.tab = tab;
    ui.msg = ui.binfo = ui.yard = null;
    redraw('sheet');
    u2.sheet.scrollTop = 0;
  }
  redraw('marks');
}
u2.mode.addEventListener('click', () => {
  u2SubsOpen = '';
  redraw('modes');
  u2Fold(u2.modes.hidden ? 'modes' : null);
  if (st && played() >= 0) renderHud();
});
u2.lensbtn.addEventListener('click', () => u2Fold(u2.lenses.hidden ? 'lenses' : null));
u2.bottom.addEventListener('click', (e) => {
  const m = e.target.closest('[data-mode]'),
    s = e.target.closest('[data-sub]'),
    l = e.target.closest('[data-u2lens]');
  if (m) {
    const k = m.dataset.mode;
    if (U2_SUBS[k]) u2SubsOpen = u2SubsOpen === k ? '' : k;
    else {
      u2Open(k);
      u2Fold(null);
    }
  } else if (s) {
    const sub = Object.values(U2_SUBS)
      .flat()
      .find((x) => x.k === s.dataset.sub);
    if (sub.tab === 'me') {
      // the pawn's panel under the portrait, the played pawn's (Kim: no sheet for a pawn)
      ui.face = ui.finfo = null;
      ui.ftab = 'sum';
      u2Fold('face');
    } else {
      u2Open(sub.tab);
      u2Fold(null);
    }
  } else if (l) {
    chooseOverlay(null);
    if (l.dataset.u2lens) chooseOverlay(l.dataset.u2lens);
    u2Fold(null);
  } else return;
  redraw('modes');
  if (st && played() >= 0) renderHud();
});
