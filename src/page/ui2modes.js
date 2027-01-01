// @sys page/ui2modes: the bottom corners of the new interface: the mode selector with its submodes, and the map's lens
// ======== modes and lenses (Kim's mobile layout, 28 Nov; the modes as Kim gave them, 29 Nov 2026) ========
// Bottom left, the mode: Plan (crop and animal planning), Build, Info (a placeholder), Social (pawn, household, village) and Archipelago
// (population, culture); the submodes of the mode on unfold beside it in the list when it is tapped. Bottom right, what the map shows:
// the plain map or one lens (an overlay of page/overlays). Each unfolds upwards, one fold at a time (page/ui2 u2Fold). The mode is read
// off what is open (ui.tab, ui.place), so a tab opened from a callout moves it too.
// Info, the village, population and culture are placeholders for now (Kim).
const U2_MODES = [
  { k: 'plan', name: 'Plan', icon: () => goodIcon('plan') },
  { k: 'build', name: 'Build', icon: () => actIcon('build') },
  { k: 'info', name: 'Info', icon: () => ICON.eye },
  { k: 'social', name: 'Social', icon: () => ICON.people },
  { k: 'isles', name: 'Archipelago', icon: () => ICON.regions },
];
const U2_SUBS = {
  plan: [
    { k: 'who', tab: null, name: 'Who goes where', icon: () => actIcon('walk') },
    { k: 'crops', tab: null, name: 'Crop planning', icon: () => goodIcon('field') },
    { k: 'animals', tab: null, name: 'Animal planning', icon: () => goodIcon('beast') },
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
  { k: 'fertility', name: 'Fertility', icon: 'fertility', views: ['fertility', 'edsoil'] },
  { k: 'woodland', name: 'Woodland', icon: 'woodland' },
  { k: 'grazing', name: 'Grazing', icon: 'grazing' },
  { k: 'yields', name: 'Yield', icon: 'grazing', svg: () => goodIcon('hay') },
  { k: 'sitescore', name: 'House sites', icon: 'plots' },
  { k: 'wear', name: 'Paths', icon: 'wear', views: ['wear', 'walks'] },
  // the rest of the overlays (the old map bar's; Kim, 6 Dec: every one in the lens corner)
  { k: 'ground', name: 'Ground', icon: 'ground' },
  { k: 'reach', name: 'Reach', icon: 'reach', views: ['reach', 'nearest'] },
  { k: 'nearest', name: 'Nearest village', icon: 'reach', under: 'reach' },
  { k: 'wildfood', name: 'Wild food', icon: 'wildfood' },
  { k: 'walks', name: 'Walks', icon: 'walks', under: 'wear' },
  { k: 'freshwater', name: 'Water', icon: 'freshwater' },
  { k: 'wanted', name: 'Wanted', icon: 'land', svg: () => goodIcon(wantIcon()) },
  { k: 'isles', name: 'Villages', icon: 'regions', svg: () => actIcon('village') },
  // how the land was made (page/biomemap, page/edmaps; the editor's first, Kim 16 Dec 2026; the game's too, Kim 17 Dec)
  { k: 'biomemap', name: 'Biomes', icon: 'biomes' },
  { k: 'edheight', name: 'Height', icon: 'ground', svg: () => goodIcon('mountain') },
  { k: 'edtemp', name: 'Temperature', icon: 'temp' },
  { k: 'edwarmth', name: 'Growing warmth', icon: 'temp', svg: () => goodIcon('seed') },
  { k: 'edsoil', name: 'Soil', icon: 'ground', svg: () => goodIcon('soil'), under: 'fertility' },
  { k: 'edwinter', name: 'Winter', icon: 'temp', svg: () => seasonIcon(3) },
  { k: 'edwind', name: 'Wind', icon: 'wind', views: ['edwind', 'edpress'] },
  { k: 'edpress', name: 'Air pressure', icon: 'wind', under: 'edwind' },
  { k: 'edcurrent', name: 'Water current', icon: 'current' },
  { k: 'edrain', name: 'Rain', icon: 'freshwater', svg: () => goodIcon('rain') },
  { k: 'edmoist', name: 'Ground moisture', icon: 'moisture' },
  { k: 'edbasins', name: 'Basins', icon: 'basins' },
];
// The lens corner's groups (Kim, 20 Dec 2026): by the question the player asks of the map. A group's lenses unfold beside it, upright, a
// name to each, and the list stays open while lenses are tried (Kim, 23 Dec 2026); a lens with `views` is one button whose other views
// (`under` it) are chosen in its key (Paths and Walks, Wind and Air pressure, Fertility and Soil: Kim, 20 and 30 Dec 2026). The plain map
// has no button: a tap on the lens on puts it away (Kim, 23 Dec 2026).
const U2_LENS_GROUPS = [
  { k: 'settle', name: 'Settling', icon: () => actIcon('home'), lenses: ['land', 'sitescore', 'freshwater'] },
  { k: 'about', name: 'Getting about', icon: () => ICON.walks, lenses: ['reach', 'wear'] },
  { k: 'grow', name: 'Growing', icon: () => goodIcon('grain'), lenses: ['fertility', 'edwarmth', 'yields', 'grazing'] },
  { k: 'gather', name: 'Gathering', icon: () => goodIcon('gathered'), lenses: ['woodland', 'wildfood', 'ground'] },
  { k: 'folk', name: 'People', icon: () => goodIcon('people'), lenses: ['isles'] },
  { k: 'trade', name: 'Trade', icon: () => actIcon('purse'), lenses: ['wanted'] },
  {
    k: 'weather',
    name: 'Weather',
    icon: () => goodIcon('storm'),
    lenses: ['edtemp', 'edwinter', 'edwind', 'edrain', 'edcurrent'],
  },
  {
    k: 'lie',
    name: 'Lie of the land',
    icon: () => ICON.relief,
    lenses: ['edheight', 'biomemap', 'edmoist', 'edbasins'],
  },
];
// the lenses the archipelago editor leaves out: each reads a run (House sites reads the editor's run, or the bare world: Kim, 20 Dec 2026)
const ED_LENS_OFF = new Set(['land', 'grazing', 'yields', 'wear', 'walks', 'wanted', 'isles', 'nearest']);
// whether lens l is offered in the editor (editing) or in the game
const u2LensFor = (l, editing) => !editing || !ED_LENS_OFF.has(l.k);
// The lenses offered where the map is now: the editor's, or the game's.
const u2LensList = () => U2_LENSES.filter((l) => u2LensFor(l, u2Editing));
const u2Lens = (k) => U2_LENSES.find((l) => l.k === k);
const u2LensIcon = (l) => (l.svg ? l.svg() : ICON[l.icon]);
// the button a lens is shown by: its own, or the lens it is a view of
const u2LensTop = (k) => {
  const l = u2Lens(k);
  return l && l.under ? u2Lens(l.under) : l;
};
// a group's buttons where the map is now (the editor's fewer), and its views of lens l there
const u2GroupLenses = (g) => g.lenses.map(u2Lens).filter((l) => u2LensFor(l, u2Editing));
const u2LensViews = (l) => (l.views || []).map(u2Lens).filter((v) => u2LensFor(v, u2Editing));
let u2LensGroup = ''; // the group whose lenses are unfolded in the lens corner
let u2SubsOpen = ''; // the mode whose submodes are unfolded in the mode list
function u2ModeNow() {
  if (ui.place || ui.bmode) return 'build';
  if (ui.tab === 'culture' || ui.tab === 'population') return 'isles';
  if (ui.tab === 'info') return 'info';
  if (['me', 'stores', 'village'].includes(ui.tab)) return 'social';
  return 'plan';
}
function u2SubNow(mode) {
  const subs = U2_SUBS[mode];
  if (mode === 'plan' && !ui.tab) return ui.crops ? 'crops' : ui.herd ? 'animals' : ui.who ? 'who' : '';
  return subs ? (subs.find((s) => s.tab === (ui.tab || null)) || subs[0]).k : '';
}
// the corners, and the key of the lens shown (page/ui2key)
function renderModes() {
  drawModes();
  renderKey();
}
function drawModes() {
  const mode = u2ModeNow(),
    sub = u2SubNow(mode),
    lens = overlayOn ? overlayOn.id : '',
    mark = played() >= 0 && (!!ui.buildCall || planGapsShown().length > 0),
    key = `${mode}|${sub}|${lens}|${wantIcon()}|${mark}|${!!ui.buildCall}|${u2SubsOpen}|${u2LensGroup}|${u2Editing}|${u2Bare}`;
  u2.dock.classList.toggle('off', mode !== 'plan' || !!ui.crops || !!ui.herd || !!ui.who);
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
  u2.lensbtn.innerHTML = u2Bare ? ICON.eye : u2LensIcon(L);
  u2.lensbtn.setAttribute('aria-label', u2Bare ? 'Show the interface' : `The map: ${L.name}`);
  u2.lensbtn.title = u2Bare ? 'Show the interface (H)' : L.name;
  // Each group: tapped, its lenses unfold in a column to its left, a lens a row with its name beside it, and the groups lose
  // their labels. The column starts at its group's row, or higher where the rows under it are too few
  const top = lens ? u2LensTop(lens) : null;
  u2.lenses.classList.toggle('subs', !!u2LensGroup);
  const groups = U2_LENS_GROUPS.filter((g) => u2GroupLenses(g).length),
    at = groups.findIndex((g) => g.k === u2LensGroup),
    column = at < 0 ? [] : u2GroupLenses(groups[at]),
    from = Math.max(0, Math.min(at, groups.length - column.length));
  const rows = groups
    .map((g, row) => {
      const on = !!top && u2GroupLenses(g).includes(top),
        l = column[row - from];
      return (
        `<div class="u2-moderow u2-lensrow"><button type="button" data-u2grp="${g.k}" aria-pressed="${on}" ` +
        `aria-expanded="${row === at}" aria-label="${g.name}" title="${g.name}">` +
        `<span>${g.name}</span><b>${on ? u2LensIcon(top) : g.icon()}</b></button>` +
        (l
          ? `<button type="button" class="u2-sub" data-u2lens="${l.k}" aria-pressed="${l === top}">` +
            `<span>${l.name}</span><b>${u2LensIcon(l)}</b></button>`
          : '') +
        '</div>'
      );
    })
    .join('');
  // the last row, by the corner's button, hides the interface (page/ui2 bareMap; Kim, 1 Jan 2027); the editor has none
  u2.lenses.innerHTML =
    rows +
    (u2Editing
      ? ''
      : '<div class="u2-moderow u2-lensrow"><button type="button" data-u2hide aria-label="Hide the interface" title="Hide the interface (H)">' +
        `<span>Hide all</span><b>${ICON.eyeOff}</b></button></div>`);
}
// A tap on lens k: shown, or put away when it, or a view of it, is the one on (Kim, 23 Dec 2026: no button for the plain map)
function tapLens(k) {
  const on = overlayOn && u2LensTop(overlayOn.id).k === k;
  chooseOverlay(null);
  if (!on) chooseOverlay(k);
}
// open the tab a mode or submode shows (null: the plan alone)
function u2Open(tab) {
  if (ui.tpick) trayPick(null);
  if (ui.place) buildPick(null);
  ui.bmode = false;
  cropsMode(false);
  herdMode(false);
  whoMode(false);
  if (panelTab(tab)) return;
  if (tab === 'build') buildMode();
  else {
    ui.tab = tab;
    ui.msg = null;
  }
  redraw('marks');
}
u2.mode.addEventListener('click', () => {
  u2SubsOpen = '';
  redraw('modes');
  u2Fold(u2.modes.hidden ? 'modes' : null);
  if (st && played() >= 0) renderHud();
});
u2.lensbtn.addEventListener('click', () => {
  if (u2Bare) return bareMap(false); // the map alone: the corner is the eye
  // the corner opens on the group of the lens shown, unfolded
  const top = overlayOn ? u2LensTop(overlayOn.id) : null,
    g = top && U2_LENS_GROUPS.find((x) => x.lenses.includes(top.k));
  u2LensGroup = g ? g.k : '';
  redraw('modes');
  u2Fold(u2.lenses.hidden ? 'lenses' : null);
});
u2.bottom.addEventListener('click', (e) => {
  const m = e.target.closest('[data-mode]'),
    s = e.target.closest('[data-sub]'),
    l = e.target.closest('[data-u2lens]'),
    g = e.target.closest('[data-u2grp]');
  if (e.target.closest('[data-u2hide]')) {
    u2Fold(null);
    bareMap(true);
  } else if (g) {
    // a group of one lens shows it at once, or puts it away; else its lenses unfold, or fold again. The list stays open: the corner's
    // button folds it
    const G = U2_LENS_GROUPS.find((x) => x.k === g.dataset.u2grp),
      ls = u2GroupLenses(G);
    if (ls.length === 1) {
      tapLens(ls[0].k);
      u2LensGroup = '';
    } else u2LensGroup = u2LensGroup === G.k ? '' : G.k;
  } else if (m) {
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
      const crops = sub.k === 'crops' && !ui.crops, // a second tap leaves it
        herd = sub.k === 'animals' && !ui.herd,
        who = sub.k === 'who' && !ui.who;
      u2Open(sub.tab);
      if (crops) cropsMode();
      if (herd) herdMode();
      if (who) whoMode();
      u2Fold(null);
    }
  } else if (l) {
    tapLens(l.dataset.u2lens);
  } else return;
  redraw('modes');
  if (st && played() >= 0) renderHud();
});
