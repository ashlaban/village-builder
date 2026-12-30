// @sys page/start: the start of a new game (VB-340): the built scenarios as picture cards; the chosen one on the showcase island re-seeded
// with it, on the stage beside the panel; what it starts with in tabs (the land, the people, a farm's stores, the first year)
// ======== the start ========
// The start is page state, never saved. The showcase island of DEMO.start's seed is raised once for each scenario (its world, run and
// painted overview), the chosen one shown on the stage; a game that is open is kept aside meanwhile (`aside`) and comes back with Back.
// design.md, Starting a game: one choice made once (the scenario, size and seed here; the person after the land is raised), nothing that
// moves under the pointer, and nothing placed by hand (Kim, 25 Dec 2026): all it says is the scenario's own (START_WORDS), a range
// measured over many maps (page/startfacts), or worked out by the game (the picture and its frame; the cards' pictures, tools/startpics).
let start = null,
  aside = null;
const START_ORDER = ['founders', 'solo', 'heirs', 'populous'];
// What holds on every map of a scenario: its name, a card's shorter one, a line, and the work of its first year, a season each from the
// late winter it begins in: [icon, words].
const START_WORDS = {
  founders: {
    name: 'Founders',
    line: 'Strangers, a few houses, and land no one has broken.',
    year: [
      [['chop', 'Fell timber']],
      [
        ['hoe', 'Break fields'],
        ['sow', 'Sow'],
      ],
      [
        ['stump', 'Clear meadows'],
        ['hay', 'Make hay'],
      ],
      [['sickle', 'A small first harvest']],
    ],
  },
  solo: {
    name: 'Solo',
    line: 'One young settler, alone: no roof, and land no one has broken.',
    year: [
      [
        ['flag', 'Choose a site'],
        ['flame', 'Make camp'],
      ],
      [
        ['hoe', 'Break a field'],
        ['sow', 'Sow'],
      ],
      [
        ['hay', 'Make hay'],
        ['build', 'Lay a foundation'],
      ],
      [
        ['sickle', 'Reap'],
        ['home', 'A cottage'],
      ],
    ],
  },
  heirs: {
    name: 'Heirs and empty farms',
    short: 'Heirs',
    line: 'Old villages with long memories, and more heirs than farms.',
    year: [
      [['married', 'Find the heirs a match']],
      [
        ['sow', 'Sow'],
        ['emptyfarm', 'Take up an empty farm'],
      ],
      [['hay', 'Make hay']],
      [['sickle', 'Reap']],
    ],
  },
  populous: {
    name: 'Populous Villages',
    short: 'Populous',
    line: 'A settled archipelago, already full of neighbours.',
    year: [
      [['married', 'Find the grown children a match']],
      [
        ['sow', 'Sow'],
        ['people', 'Hire hands'],
      ],
      [['hay', 'Make hay']],
      [
        ['sickle', 'Reap'],
        ['scales', 'Trade'],
      ],
    ],
  },
};
const START_SEASONS = [
  [3, 'Winter'],
  [0, 'Spring'],
  [1, 'Summer'],
  [2, 'Autumn'],
];
// What is counted at the start, k the count of START_FACTS; one marked `some` is left out where a scenario never has it.
const START_COUNTS = [
  { k: 'people', icon: () => sign('people'), name: 'People' },
  { k: 'villages', icon: () => actIcon('village'), name: 'Villages' },
  { k: 'farms', icon: () => actIcon('home'), name: 'Farms' },
  { k: 'empty', icon: () => actIcon('emptyfarm'), name: 'Empty farms', some: true },
  { k: 'fields', icon: () => goodIcon('field'), name: 'Fields' },
  { k: 'gens', icon: () => ICON.family, name: 'Generations' },
];
// The sides of what it starts with, a tab each, with its sections
const START_TABS = [
  { k: 'land', icon: () => actIcon('village'), name: 'Start', html: () => landHTML() },
  {
    k: 'people',
    icon: () => sign('people'),
    name: 'People',
    html: () => '<div id="startWho"></div><div id="startStories"></div>',
  },
  { k: 'stores', icon: () => actIcon('barn'), name: 'Stores', html: () => holdsHTML() },
  { k: 'year', icon: () => ICON.calendar, name: 'Year', html: () => yearHTML() },
];
const rangeText = ([lo, hi]) => (lo === hi ? String(lo) : `${lo}–${hi}`);
const factsOf = (sc) => START_FACTS[$('genSize').value][sc];
const startOpen = () => !!start && !$('genScreen').hidden;

// ---- the showcase runs ----
// The seed of the start's island: the menu's own where every scenario fits there, else one of those seeds.
function startSeed() {
  if (demoRun && DEMO.start.includes(demoRun.seed)) return demoRun.seed;
  return DEMO.start[(Math.random() * DEMO.start.length) | 0]; // a visit's island: the page's choice, as the menu's is
}
// What the picture frames, by one rule for every scenario: its largest village, its houses and their fields, a step and a half round.
function frameOf(wd, s) {
  const v = s.villages.reduce((a, b) => (b.farmsteads.length > a.farmsteads.length ? b : a)),
    farms = v.farmsteads.map((id) => s.farmsteads[id]),
    tiles = [v.center, ...farms.flatMap((f) => [f.house, ...f.fields.map((x) => x.tile)])],
    xs = tiles.map((i) => wd.hx[i]),
    ys = tiles.map((i) => wd.hy[i]),
    m = wd.HW * 1.5;
  const frame = { x0: Math.min(...xs) - m, x1: Math.max(...xs) + m, y0: Math.min(...ys) - m, y1: Math.max(...ys) + m };
  return { village: v.id, frame };
}
async function raiseRun(seed, sc) {
  const wd = await drive(G.generate(seed, { cols: DEMO.cols, rows: DEMO.rows }), () => {});
  const sim = Sim.seed(wd, seed, sc);
  const painted = await paintOverview(wd, () => {});
  return { wd, sim, painted, sc, ...frameOf(wd, sim) };
}
// A scenario's run on the start's island: raised once, then kept until a game is raised or loaded.
function runOf(sc) {
  if (!start.runs.has(sc)) {
    const job = raiseRun(start.seed, sc);
    start.runs.set(sc, job);
  }
  return start.runs.get(sc);
}

// ---- opening, choosing, leaving ----
// Play a Scenario, or a build that found no room (msg, shown in the bar). A game that is open is kept aside.
// the Islands choice of the generation screen: 'planned' (gen/isles), or '' as one relief leaves them
const genIsles = () => /** @type {HTMLSelectElement} */ ($('genIsles'));
// how much open sea lies between planned islands, as the editor's Distance (gen/isles, IslesShape gap)
const genGap = () => /** @type {HTMLSelectElement} */ ($('genIsleGap'));
const showGap = () => ($('genGapRow').hidden = genIsles().value !== 'planned');
// its Coast choice: '' along the tiles' sides, 'fine' the trial of src/coast
const genCoast = () => /** @type {HTMLSelectElement} */ ($('genCoast'));
// its Goods choice: '' the ores and the clay alike on all islands, 'own' each island rich in a good of its own (gen/geology RICH)
const genGoods = () => /** @type {HTMLSelectElement} */ ($('genGoods'));
function openStart(msg) {
  $('genSeed').value = String(choice.seed);
  $('genSize').value = choice.size;
  genGap().value = String(choice.gap);
  $('genClimate').value = String(choice.lat);
  genIsles().value = choice.isles ? 'planned' : '';
  genCoast().value = choice.coast;
  genGoods().value = choice.goods;
  showGap();
  $('genMsg').hidden = !msg;
  $('genMsg').textContent = msg || '';
  if (!start) {
    start = {
      sc: choice.scenario,
      seed: startSeed(),
      runs: new Map(),
      look: null,
      pressed: null,
      tab: 'land',
      about: false,
      shown: null,
      place: null,
      off: null,
    };
    if (demo && demoRun && demoRun.seed === start.seed && st) {
      // the menu's island is the start's: its run is the one of that scenario
      const r = { wd: w, sim: st, painted: stagePainted, sc: demoRun.sc, ...frameOf(w, st) };
      start.runs.set(r.sc, Promise.resolve(r));
    }
  }
  if (w && !demo && !aside) aside = { wd: w, sim: st, painted: stagePainted, cam: { x: cam.x, y: cam.y, z: cam.z } };
  openPanel(null);
  $('landing').hidden = true;
  $('genScreen').hidden = false;
  loader.classList.add('done');
  start.shown = null;
  chooseScenario(start.sc);
  if (!msg) $('startCards').querySelector(`[data-sc="${start.sc}"]`).focus({ preventScroll: true });
}
// A card chosen: the island is shown with that scenario (raised first, the first time), then the others are raised behind it.
function chooseScenario(sc) {
  start.sc = sc;
  start.look = start.pressed = null;
  $('genScenario').value = sc;
  renderStart();
  onStage(async () => {
    if (!startOpen() || building || start.sc !== sc) return;
    let r;
    try {
      r = await runOf(sc);
    } catch (e) {
      console.warn('The showcase island has no room for', sc, e);
      return;
    }
    if (!startOpen() || building || start.sc !== sc) return;
    if (st !== r.sim) {
      demo = true;
      document.body.classList.add('demo');
      await swapWorld(r.wd, r.sim, r.painted);
    }
    demoAt = null;
    intro = null;
    start.shown = r;
    start.place = r.frame;
    for (const o of START_ORDER)
      if (!start.runs.has(o)) onStage(() => (startOpen() && !building ? runOf(o).catch(() => {}) : null));
  });
}
// Main menu, on the start: the game kept aside comes back, or, with none, the start's island stays behind the main menu.
function startBack() {
  if (!start) {
    showLanding();
    return;
  }
  $('genScreen').hidden = true;
  $('genMsg').hidden = true;
  onStage(async () => {
    if (aside) await restoreAside();
    else if (demo && start && start.shown && st === start.shown.sim) {
      const v = st.villages[start.shown.village];
      demoAt = { x: w.hx[v.center], y: w.hy[v.center], r: w.HW * 5 };
    }
    if ($('genScreen').hidden && loader.classList.contains('done') && !building) showLanding();
  });
}
async function restoreAside() {
  const a = aside;
  aside = null;
  demo = false;
  demoAt = null;
  document.body.classList.remove('demo');
  await swapWorld(a.wd, a.sim, a.painted);
  intro = null;
  cam.x = a.cam.x;
  cam.y = a.cam.y;
  cam.z = zt = a.cam.z;
  vel.x = vel.y = 0;
  if (choose && choose.farm >= 0) {
    sel = st.farmsteads[choose.farm].house;
    selectionPinned = true;
    hoverDirty = true;
    renderChoose();
  }
}
// A game raised or loaded drops the start's islands and the game kept aside (page/loader, build).
function dropStart() {
  start = null;
  aside = null;
}
// The jobs that change the stage, one after another: the menu's island, the start's, the game kept aside (build waits for them).
function onStage(fn) {
  const job = (demoJob || Promise.resolve()).then(fn).catch((e) => console.warn('The stage could not be changed', e));
  demoJob = job;
  job.then(() => {
    if (demoJob === job) demoJob = null;
  });
  return job;
}

// ---- what the start shows ----
// All of it is known before any land is raised, so it stands at once and follows the map size; only the picture waits for its island.
// It is made of the game's own pieces: a tile panel's sections and rows (page/ui2place), the stores' rows (page/ui2anchor), a panel's bar.
function renderStart() {
  if (!start) return;
  const words = START_WORDS[start.sc];
  $('startCards').innerHTML = START_ORDER.map(
    (k) =>
      `<button type="button" class="card scard" data-sc="${k}" aria-pressed="${k === start.sc}">` +
      `<img class="spic" src="assets/start/${k}.webp" alt="" width="520" height="300">` +
      `<b>${esc(START_WORDS[k].short || START_WORDS[k].name)}</b></button>`,
  ).join('');
  $('startName').textContent = words.name;
  $('startLine').textContent = words.line;
  renderInfo();
}
function renderInfo() {
  const open = START_TABS.find((x) => x.k === start.tab);
  $('startTabs').innerHTML =
    START_TABS.map(
      ({ k, icon, name }) =>
        `<button type="button" class="u2-fact" data-tab="${k}" aria-pressed="${k === open.k}">${icon()}<b>${name}</b></button>`,
    ).join('') +
    `<button type="button" class="u2-fact" data-tab="about" aria-pressed="${start.about}" aria-label="About these numbers">${ICON.info}</button>`;
  $('startInfo').innerHTML =
    (start.about
      ? '<p class="start-about">Counted over many archipelagos of this map size: a range is the fewest and the most; ' +
        'the bars and what a farm holds are averages.</p>'
      : '') + open.html();
  if (open.k === 'people') {
    renderAges();
    renderStories();
  }
}
const landHTML = () => {
  const f = factsOf(start.sc);
  return (
    placeSeg(
      'start',
      actIcon('village'),
      'At the start',
      START_COUNTS.filter((x) => !x.some || f.n[x.k][1] > 0)
        .map((x) => placeRow(x.icon(), x.name, rangeText(f.n[x.k])))
        .join(''),
    ) + placeSeg('customs', sign('scroll'), 'Customs', customRows(f))
  );
};
// What a farm holds on average, in the rows of the stores panel: the food with the seasons it lasts, the rest its amount
function holdsHTML() {
  const { farm } = factsOf(start.sc),
    few = (n) => String(n < 10 ? +n.toFixed(1) : Math.round(n)),
    amount = (n, unit = '') => `<span class="u2-anum">${few(n)}${unit && `<i class="u2-unit">${unit}</i>`}</span>`,
    rows = STORE_GOODS.map((g) =>
      g.k === 'food'
        ? storeRow(
            g,
            amount(farm.food, g.unitIcon()),
            `<span class="u2-aday ${farm.seasons >= 4 ? 'v0' : 'v1'}" title="Seasons it lasts" ` +
              `aria-label="lasts ${anchorSeasons(farm.seasons)} seasons">${storeSeasons({ ahead: farm.seasons })}</span>`,
          )
        : storeRow(g, amount(g.k === 'fuel' ? farm.wood : farm.hay, g.unitIcon()), ''),
    ),
    beasts = [
      ['cow', 'Cattle', farm.cattle],
      ['sheep', 'Sheep', farm.sheep],
    ].map(([icon, name, n]) => storeRow({ icon, name }, amount(n), ''));
  return (
    `<section class="u2-aseg"><h3>${actIcon('home')}<span>${factsOf(start.sc).n.farms[1] > 1 ? 'A farm holds' : 'The farm holds'}</span></h3>` +
    `<ul class="u2-alist u2-astore">${rows.join('')}${beasts.join('')}</ul></section>`
  );
}
const yearHTML = () =>
  placeSeg(
    'year',
    ICON.calendar,
    'The first year',
    START_WORDS[start.sc].year
      .map((acts, k) =>
        placeRow(
          seasonIcon(START_SEASONS[k][0]),
          START_SEASONS[k][1],
          acts.map(([icon, words]) => `<span class="start-do">${actIcon(icon)}${esc(words)}</span>`).join(''),
        ),
      )
      .join(''),
  );
// The customs the scenario's villages keep: the old Nordic ones, a row for each that is not, and in how many of its villages.
function customRows(f) {
  const odd = f.customs.map(([key, opt, lo, hi]) => {
    const d = Customs.DIMS.find((x) => x.key === key),
      all = lo === f.n.villages[0] && hi === f.n.villages[1];
    return placeRow(
      sign('scroll'),
      esc(d.label),
      esc(d.opts.find((o) => o[0] === opt)[1]) +
        (all ? '' : ` <small>${rangeText([lo, hi])} of ${rangeText(f.n.villages)} villages</small>`),
    );
  });
  return odd.join('') + placeRow(sign('scroll'), odd.length ? 'All others' : 'All', 'Old Nordic');
}
// The story archetypes the scenario names, each with how many hold it; its line is a tap in.
function renderStories() {
  const { who } = factsOf(start.sc);
  $('startStories').innerHTML = placeSeg(
    'stories',
    ICON.book,
    'Story archetypes',
    STORIES[start.sc]
      .filter(([key]) => who[key].n[1] > 0)
      .map(([key, label, sug]) => {
        const on = start.pressed === key;
        return (
          `<li class="start-story"><button type="button" class="story" data-story="${key}" aria-pressed="${on}">${sign(POS_ICON[key])}` +
          `<span>${esc(label)}${sug ? ` ${SUGGESTED}` : ''}</span><span class="u2-anum">${rangeText(who[key].n)}</span>` +
          `${on ? `<small>${esc(LIFE_LINE[key])}</small>` : ''}</button></li>`
        );
      })
      .join(''),
  );
}
// Who starts: the people by age, women to the left and men to the right: a bar their mean, the number beside it the least and the most.
// The archetype looked at lights its share of each bar.
function renderAges() {
  const f = factsOf(start.sc),
    cur = start.look || start.pressed,
    held = cur && f.who[cur] ? f.who[cur].ages : null;
  const max = Math.max(...f.ages.flat().map((x) => x[2]));
  const bar = (b, sex) => {
    const mean = f.ages[b][sex][2],
      on = held && mean ? Math.min(100, (held[b][sex] / mean) * 100) : 0;
    return `<span class="pb${sex ? '' : ' l'}"><i style="width:${((mean / max) * 100).toFixed(1)}%;--on:${on.toFixed(1)}%"></i></span>`;
  };
  $('startWho').innerHTML =
    `<section class="u2-aseg"><h3>${sign('people')}<span>By age</span></h3>` +
    `<div class="pyr"><span></span><span class="sx l">Women</span><span class="lab">Age</span><span class="sx">Men</span><span></span>` +
    `${AGE_BANDS.map(
      ([, label], b) =>
        `<span class="n f">${rangeText(f.ages[b][0])}</span>${bar(b, 0)}<span class="lab">${label}</span>` +
        `${bar(b, 1)}<span class="n">${rangeText(f.ages[b][1])}</span>`,
    ).join('')}</div></section>`;
}
// An archetype is a look: pointing at it, or a tap that stays until the next, lights its share of Who starts; nothing is chosen.
function lookAt(key) {
  if (!start || start.look === key) return;
  start.look = key;
  renderAges();
}
$('startInfo').addEventListener('pointerover', (e) => {
  const b = e.target.closest('[data-story]');
  if (b && e.pointerType === 'mouse') lookAt(b.dataset.story);
});
$('startInfo').addEventListener('pointerout', (e) => {
  const b = e.target.closest('[data-story]');
  if (b && !b.contains(e.relatedTarget)) lookAt(null);
});
$('startInfo').addEventListener('click', (e) => {
  const b = e.target.closest('[data-story]');
  if (!b || !start) return;
  start.pressed = start.pressed === b.dataset.story ? null : b.dataset.story;
  renderStories();
  renderAges();
  $('startStories').querySelector(`[data-story="${b.dataset.story}"]`).focus({ preventScroll: true });
});
$('startTabs').addEventListener('click', (e) => {
  const b = /** @type {HTMLElement} */ (/** @type {Element} */ (e.target).closest('[data-tab]'));
  if (!b || !start) return;
  const k = b.dataset.tab;
  if (k === 'about') start.about = !start.about;
  else start.tab = k;
  start.look = null;
  renderInfo();
  /** @type {HTMLElement} */ ($('startTabs').querySelector(`[data-tab="${k}"]`)).focus({ preventScroll: true });
});
$('genIsles').addEventListener('change', showGap);
$('startCards').addEventListener('click', (e) => {
  const b = e.target.closest('[data-sc]');
  if (b && start && b.dataset.sc !== start.sc) {
    $('genMsg').hidden = true;
    chooseScenario(b.dataset.sc);
  }
});
$('genSize').addEventListener('change', () => {
  $('genMsg').hidden = true;
  renderStart();
});
$('genReroll').addEventListener('click', () => {
  $('genSeed').value = String((Math.random() * 1e6) | 0);
  $('genMsg').hidden = true;
});

// ---- the framed view: the camera keeps the frame's world in the picture (page/frame) ----
// The picture is the part of the stage the panel leaves free: the map itself, dragged and zoomed there. The panel scrolls within itself,
// so the map stands still under a finger that scrolls it (Kim, 25 Dec 2026: a map that follows lags).
function startCamera() {
  const v = $('startView').getBoundingClientRect(),
    r = stage.getBoundingClientRect();
  if (!v.width || !v.height) return clampCam();
  const off = { x: v.left + v.width / 2 - (r.left + r.width / 2), y: v.top + v.height / 2 - (r.top + r.height / 2) };
  const b = start.place;
  if (b) {
    const z = clamp(
      Math.min(v.width / (b.x1 - b.x0), v.height / (b.y1 - b.y0)),
      Math.max(zMin(), 18 / w.HW),
      Math.min(zMax, 64 / w.HW),
    );
    cam.z = zt = z;
    cam.x = (b.x0 + b.x1) / 2 - off.x / z;
    cam.y = (b.y0 + b.y1) / 2 - off.y / z;
    vel.x = vel.y = 0;
    start.place = null;
  } else if (start.off) {
    cam.x -= (off.x - start.off.x) / cam.z;
    cam.y -= (off.y - start.off.y) / cam.z;
  } // the window changed its shape
  start.off = off;
  cam.z = clamp(cam.z, zMin(), zMax);
  const mx = cam.x + off.x / cam.z,
    my = cam.y + off.y / cam.z; // the middle of the picture stays over the island
  cam.x += clamp(mx, 0, w.W) - mx;
  cam.y += clamp(my, 0, w.H) - my;
}
