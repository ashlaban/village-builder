// @sys page/start: the start of a new game (VB-340): the built scenarios as picture cards; the chosen one on the showcase island re-seeded
// with it, in a framed view of the stage; what it starts with, its people by age and the story archetypes, as ranges over many maps
// ======== the start ========
// The start is page state, never saved. The showcase island of DEMO.start's seed is raised once for each scenario (its world, run and
// painted overview), the chosen one shown on the stage; a game that is open is kept aside meanwhile (`aside`) and comes back with Back.
// design.md, Starting a game: one choice made once (the scenario, size and seed here; the person after the land is raised), nothing that
// moves under the pointer, and nothing placed by hand (Kim, 25 Dec 2026): all it says is the scenario's own (START_WORDS), a range
// measured over many maps (page/startfacts), or worked out by the game (the picture and its frame; the cards' pictures, tools/startpics).
let start = null,
  aside = null;
const START_ORDER = ['founders', 'solo', 'heirs', 'populous'];
// What holds on every map of a scenario: its name, a line, the year ahead in four steps and its stores.
const START_WORDS = {
  founders: {
    name: 'Founders',
    line: 'Strangers, a few houses, and land no one has broken.',
    year: [
      ['Late winter', 'Land, cut wood, wait for the thaw'],
      ['Spring', 'Break fields, sow'],
      ['Summer', 'Clear meadows, make hay'],
      ['Autumn', 'A small first harvest, then winter on stores'],
    ],
    stores: 'A year’s grain to eat and seed to sow, and next to no fields or meadows',
  },
  solo: {
    name: 'Solo',
    line: 'One young settler, alone: no roof, and land no one has broken.',
    year: [
      ['Late winter', 'Land, make camp, wait for the thaw'],
      ['Spring', 'Raise a booth, break a field, sow'],
      ['Summer', 'Clear a meadow, make hay, lay a foundation'],
      ['Autumn', 'Reap it all alone; the cottage by winter'],
    ],
    stores: 'A year’s grain for one, seed to sow, a few beasts; no house, no fields or meadows',
  },
  heirs: {
    name: 'Heirs and empty farms',
    line: 'Old villages with long memories, and more heirs than farms.',
    year: [
      ['Now', 'Grown heirs wait'],
      ['The round', 'An empty farm, a ruin'],
      ['The meeting', 'Who may inherit?'],
      ['Soon', 'A holder with no heir'],
    ],
    stores: null,
  },
  populous: {
    name: 'Populous Villages',
    line: 'A settled archipelago, already full of neighbours.',
    year: [
      ['Now', 'Grown children at home'],
      ['The round', 'Service, a farm, new land'],
      ['The gathering', 'Trade and marriages'],
      ['Later', 'Land runs short'],
    ],
    stores: null,
  },
};
// What is counted at the start: [count of START_FACTS, icon, one, many].
const START_COUNTS = [
  ['people', () => sign('people'), 'Person', 'People'],
  ['villages', () => actIcon('village'), 'Village', 'Villages'],
  ['farms', () => actIcon('home'), 'Farm', 'Farms'],
  ['empty', () => actIcon('emptyfarm'), 'Empty farm', 'Empty farms'],
  ['fields', () => goodIcon('field'), 'Field', 'Fields'],
  ['gens', () => ICON.family, 'Generation', 'Generations'],
];
const START_CARD = ['people', 'farms']; // those a card shows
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
// its Coast choice: '' along the tiles' sides, 'fine' the trial of src/coast
const genCoast = () => /** @type {HTMLSelectElement} */ ($('genCoast'));
// its Goods choice: '' the ores and the clay alike on all islands, 'own' each island rich in a good of its own (gen/geology RICH)
const genGoods = () => /** @type {HTMLSelectElement} */ ($('genGoods'));
function openStart(msg) {
  $('genSeed').value = String(choice.seed);
  $('genSize').value = choice.size;
  $('genClimate').value = String(choice.lat);
  genIsles().value = choice.isles ? 'planned' : '';
  genCoast().value = choice.coast;
  genGoods().value = choice.goods;
  $('genMsg').hidden = !msg;
  $('genMsg').textContent = msg || '';
  if (!start) {
    start = {
      sc: choice.scenario,
      seed: startSeed(),
      runs: new Map(),
      look: null,
      pressed: null,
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
function countHTML([key, icon, one, many], n) {
  return `<span class="count">${icon()}<b>${rangeText(n)}</b><small>${n[1] === 1 ? one : many}</small></span>`;
}
function renderStart() {
  if (!start) return;
  const f = factsOf(start.sc),
    words = START_WORDS[start.sc];
  $('startCards').innerHTML = START_ORDER.map(
    (k) =>
      `<button type="button" class="card scard" data-sc="${k}" aria-pressed="${k === start.sc}">` +
      `<img class="spic" src="assets/start/${k}.webp" alt="" width="520" height="300"><b>${esc(START_WORDS[k].name)}</b>` +
      `<span class="counts">${START_COUNTS.filter((c) => START_CARD.includes(c[0]))
        .map((c) => countHTML(c, factsOf(k).n[c[0]]))
        .join('')}</span></button>`,
  ).join('');
  $('startLine').textContent = words.line;
  $('startCounts').innerHTML = START_COUNTS.map((c) => countHTML(c, f.n[c[0]])).join('');
  $('startYear').innerHTML = words.year.map(([a, b]) => `<div><b>${esc(a)}</b>${esc(b)}</div>`).join('');
  $('startRows').innerHTML = [...(words.stores ? [['sack', words.stores]] : []), ['scroll', customsText(f)]]
    .map(([ic, t]) => `<li>${sign(ic)}<span>${esc(t)}</span></li>`)
    .join('');
  renderStories();
  renderAges();
}
// The customs the scenario's villages keep where they are not the old Nordic ones, and in how many of its villages.
function customsText(f) {
  const odd = f.customs.map(([key, opt, lo, hi]) => {
    const d = Customs.DIMS.find((x) => x.key === key),
      all = lo === f.n.villages[0] && hi === f.n.villages[1];
    const name = `${d.label.toLowerCase()}: ${d.opts.find((o) => o[0] === opt)[1].toLowerCase()}`;
    return all ? name : `${name} (${rangeText([lo, hi])} of ${rangeText(f.n.villages)} villages)`;
  });
  return `Old Nordic customs${odd.length ? `, but ${odd.join('; ')}` : ''}`;
}
// The story archetypes the scenario names, each with how many hold it; its line is a tap in.
function renderStories() {
  const { who } = factsOf(start.sc);
  $('startStories').innerHTML = `<div class="stories">${STORIES[start.sc]
    .filter(([key]) => who[key].n[1] > 0)
    .map(([key, label, sug]) => {
      const on = start.pressed === key;
      return (
        `<button type="button" class="card story" data-story="${key}" aria-pressed="${on}">${sign(POS_ICON[key])}` +
        `<b>${esc(label)}${sug ? ` ${SUGGESTED}` : ''}</b><span class="held">${rangeText(who[key].n)}</span>` +
        `${on ? `<small>${esc(LIFE_LINE[key])}</small>` : ''}</button>`
      );
    })
    .join('')}</div>`;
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
    `<div class="pyr"><span></span><span class="sx l">Women</span><span class="lab">Age</span><span class="sx">Men</span><span></span>` +
    `${AGE_BANDS.map(
      ([, label], b) =>
        `<span class="n f">${rangeText(f.ages[b][0])}</span>${bar(b, 0)}<span class="lab">${label}</span>` +
        `${bar(b, 1)}<span class="n">${rangeText(f.ages[b][1])}</span>`,
    ).join('')}</div>`;
}
// An archetype is a look: pointing at it, or a tap that stays until the next, lights its share of Who starts; nothing is chosen.
function lookAt(key) {
  if (!start || start.look === key) return;
  start.look = key;
  renderAges();
}
$('startStories').addEventListener('pointerover', (e) => {
  const b = e.target.closest('[data-story]');
  if (b && e.pointerType === 'mouse') lookAt(b.dataset.story);
});
$('startStories').addEventListener('pointerout', (e) => {
  const b = e.target.closest('[data-story]');
  if (b && !b.contains(e.relatedTarget)) lookAt(null);
});
$('startStories').addEventListener('click', (e) => {
  const b = e.target.closest('[data-story]');
  if (!b || !start) return;
  start.pressed = start.pressed === b.dataset.story ? null : b.dataset.story;
  renderStories();
  renderAges();
  $('startStories').querySelector(`[data-story="${b.dataset.story}"]`).focus({ preventScroll: true });
});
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
// With a mouse the picture is a hole in the page: the map shows through it, can be dragged in it, and the camera follows it as the page
// scrolls. Under a finger the browser scrolls the page ahead of the script, and a map that follows comes late (Kim, 25 Dec 2026): there
// the picture is a canvas of the page's own, which each frame is given the middle of the stage. The same widths as in styles/screens.css.
const START_CARRIED = matchMedia('(max-width: 859px), (pointer: coarse)');
function carryPicture() {
  if (!startOpen() || !START_CARRIED.matches) return;
  const c = /** @type {HTMLCanvasElement} */ ($('startPic')),
    v = c.getBoundingClientRect();
  if (!v.width || v.bottom < 0 || v.top > innerHeight) return;
  const res = app.renderer.resolution,
    W = Math.round(v.width * res),
    H = Math.round(v.height * res),
    from = app.canvas,
    g = c.getContext('2d');
  if (c.width !== W || c.height !== H) {
    c.width = W;
    c.height = H;
  }
  g.drawImage(from, Math.round((from.width - W) / 2), Math.round((from.height - H) / 2), W, H, 0, 0, W, H);
  // the dusk and the dark lie over the stage, not in it (page/setup dayLight)
  g.globalAlpha = Number(dayLight.style.opacity);
  g.fillStyle = dayLight.style.backgroundColor;
  g.fillRect(0, 0, W, H);
  g.globalAlpha = 1;
}
// as soon as the stage is drawn: its picture is gone when the frame is over
app.renderer.runners.postrender.add({
  postrender: ({ container }) => {
    if (container === app.stage) carryPicture();
  },
});
function startCamera() {
  const v = $('startView').getBoundingClientRect(),
    r = stage.getBoundingClientRect();
  if (!v.width || !v.height) return clampCam();
  // where the picture scrolls with the page, the map stands still behind it, its frame at the middle of the stage
  const off = START_CARRIED.matches
    ? { x: 0, y: 0 }
    : { x: v.left + v.width / 2 - (r.left + r.width / 2), y: v.top + v.height / 2 - (r.top + r.height / 2) };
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
  } // the picture scrolled or moved
  start.off = off;
  cam.z = clamp(cam.z, zMin(), zMax);
  const mx = cam.x + off.x / cam.z,
    my = cam.y + off.y / cam.z; // the middle of the picture stays over the island
  cam.x += clamp(mx, 0, w.W) - mx;
  cam.y += clamp(my, 0, w.H) - my;
}
