// @sys page/ui2land: the new interface on the land: the pins at the tiles, the house's gauges and warnings, and a tile's callout with what can be done there
// ---- on the land: how things stand, and what can be done where ----
// What took of the settler's health at its last reckoning (st.player.days, VB-1118), each an icon at the house and a sentence in its
// callout: the warning stands on the land, its words a tap away.
// The day kept is the last one reckoned (its `t`, at the day's end): its cold is of the roof that stood then, so a shelter raised since is
// said to have come after it. `dry` is a day without water (sim/hunger's dry day, VB-331), not the roof's.
const HUD_AILS = [
  ['cold', 'cold', ''],
  ['dry', 'water', 'A day without water: none was fetched for the house. Fetching water is in the daily routine.'],
  ['damp', 'water', 'Marsh water is taking of its health.'],
  ['hunger', 'hunger', 'Hunger is taking of its health.'],
  ['tired', 'mood', 'Lack of sleep is taking of its health.'],
  ['ill', 'health', 'It is ill.'],
];
// The cold of day d in words, by the roof that stood when it was reckoned and what stands now.
function hudColdWords(d) {
  const { hh, f } = hudHouse(),
    { hexSteps } = VB['sim/hex'],
    sh = f && f.shelter && f.shelter.built !== null ? f.shelter : null, // the shelter on the house tile (VB-1666)
    booth = sh || (f && hh ? st.booths.find((b) => b.by === hh.id && hexSteps(w, b.tile, f.house) <= 1) : null), // or an older save's
    roofed = f && (f.rung !== 'shelter' || (booth && booth.built <= d.t));
  if (roofed) return 'The last night was cold: too little firewood for the fire. ' + WOOD_PATH;
  const then = 'The last night was cold: there was no roof and fire to sleep by.';
  if (booth || (f && f.rung !== 'shelter')) return `${then} The shelter stands now: the next night is under its roof.`;
  return `${then} ${buildCalls(f) ? 'Build a farmstead: the build button.' : 'The shelter in the plan mends that.'}`;
}
function hudAils() {
  const d = (st.player.days || []).slice(-1)[0],
    seen = new Set();
  return d
    ? HUD_AILS.filter(([k, icon]) => d.why[k] >= 0.2 && !seen.has(icon) && seen.add(icon)).map(([k, icon, words]) => [
        icon,
        k === 'cold' ? hudColdWords(d) : words,
      ])
    : [];
}
// The house's three bars in words: what each measures and how it stands by the head's reckoning (Sim.supplyOutlook).
const hudLasts = (O, k) =>
  O[k].state === 'safe'
    ? 'lasts the year'
    : `runs ${O[k].state === 'bad' ? 'badly ' : ''}short in ${Sim.SEASONS[(O.season + O[k].season) % 4]}`;
function hudGauges(hh) {
  const O = Sim.supplyOutlook(st, hh.id);
  if (!O) return 'The bars under the house are food, firewood and hay: they are reckoned on the first morning.';
  const goods = HUD_STORES.filter(([k]) => O[k].state !== 'none'),
    left = goods.some(([k]) => (O[k].parts.left || []).length);
  return (
    goods.map(([k, label]) => `${label}: ${hudLasts(O, k)}.`).join(' ') +
    (left ? ' Some is not counted, for want of a task of the plan: Stores says what.' : '')
  );
}
// How many live in the house against its room (sim/house roomOf, VB-1664): crowded, every member's mood suffers until a larger house. A
// fact of the house's callout (people, and the count against the room), or null.
function hudRoom(hh, f, FV) {
  const room = VB['sim/house'].roomOf(f),
    n = hh.members.length;
  if (!Number.isFinite(room)) return null;
  const lives = `${plural(n, 'lives', 'live')} here`,
    next = FV && FV.next.length ? ladderOf(FV.next[0].what).name.toLowerCase() : '';
  return {
    k: 'room',
    icon: goodIcon('people'),
    n: `${n}/${room}`,
    cls: n > room ? 'v2' : '',
    label: n > room ? 'Crowded' : `${lives}, room for ${room}`,
    why:
      n <= room
        ? `${cap(lives)}, room for ${room}.`
        : `Crowded: ${lives}, room for ${room}; everyone’s mood suffers.${next ? ` A ${next} mends it: Build up.` : ''}`,
  };
}
// What of a farm's move lies at its landing (VB-1667): the loads marked `moving`, the cart left there, the herds standing there; and the
// landing's tile, or null when nothing is left.
function hudMoving(hh, f) {
  const lying = (st.lying || []).filter(
      (x) => x.of && x.of.moving && x.owner && x.owner.id === hh.id && x.kind !== 'leftCart',
    ),
    cart = hh.carts.find((c) => c.at && c.at.kept),
    herds = (st.herdsAway || [])
      .map((i) => st.herds[i])
      .filter((x) => x && x.tile !== undefined && x.household === hh.id);
  const tile = lying.length ? lying[0].tile : cart ? cart.at.tile : herds.length ? herds[0].tile : -1;
  if (tile < 0 || tile === f.house) return null;
  const NAMES = { leftGrain: 'grain', leftTimber: 'firewood and timber', hay: 'hay', grain: 'grain' },
    parts = lying.map((x) => `${Math.round(x.n)} ${NAMES[x.kind] || x.kind}`);
  if (cart) parts.push('the cart');
  if (herds.length) parts.push(herds.length === 1 ? 'a herd' : `${herds.length} herds`);
  const P = hudPlanned(),
    t = P && P.tasks.find((q) => q.kind === 'farmstead'),
    e = t ? hudTaskEntry(Sim.agenda(st, st.player.pawn), t) : null,
    frost = e && e.deadline ? e.deadline : null;
  return { tile, parts, frost, lying: lying.length };
}
// The windows that press with no task of the plan for them (Sim.planGaps, VB-1650).
// Their `days` are counted as the rest of the page counts days left (hudDaysTo: today included), so that a field's pin, the season's
// line and the lane agree (Kim, 30 Nov); the sim's own count leaves today out.
const hudGaps = () =>
  Sim.planGaps && HUD_CHAIN
    ? (Sim.planGaps(st, st.player.pawn) || [])
        .filter((g) => HUD_CHAIN[g.goal])
        .map((g) => ({ ...g, days: hudDaysTo(g.deadline.t) }))
    : [];
// A field's pin: the icon of what it waits for, a number of days where one counts (to ripe, or left to sow), and how pressing it is.
// The words are the tile's callout (fieldLine), a tap away.
function fieldPin(fd) {
  const C = VB['sim/crops'].CROPS[fd.crop],
    c = Sim.cal(st.t),
    day = Math.floor(st.t / Sim.DAY);
  if (fd.stage === 'sown' || fd.stage === 'growing') {
    const n = C.ripe - Math.min(C.ripe, Math.max(0, day - fd.sown));
    return [
      goodIcon(GOOD_PATHS[fd.crop] ? fd.crop : 'seed'),
      n,
      0,
      `The ${fd.crop} grows: about ${fmtDays(n)} until it is ripe.`,
    ];
  }
  if (fd.stage === 'ripe')
    return [actIcon('mow'), '!', 2, `The ${fd.crop} is ripe: it is reaped now, or lost to the frost.`];
  if (fd.stage === 'stooks')
    return [goodIcon('sheaves'), '', 1, 'Reaped: the sheaves stand drying until they are carried in.'];
  if (fd.stage === 'fallow' || fd.stage === 'scrub')
    return [actIcon('weed'), '', 1, 'Untilled and growing over: it is hoed before it can be sown again.'];
  if (C.fallow) return [goodIcon('fallow'), '', 0, 'Lies fallow this year, to rest the soil.'];
  const open = c.season === C.sow[0] && c.sday >= C.sow[1] && c.sday <= C.sow[2],
    left = C.sow[2] - c.sday + 1,
    plowed = fd.stage === 'plowed';
  return [
    actIcon(plowed ? 'sow' : 'hoe'),
    open ? left : '',
    open ? (left <= 3 ? 2 : 1) : 0,
    `Waits to be ${plowed ? 'sown' : 'hoed, then sown'} with ${fd.crop}` +
      (open
        ? `: ${fmtDays(left)} of the sowing ${left === 1 ? 'is' : 'are'} left (the number).`
        : ': the sowing is not open now.'),
  ];
}
// ---- icons first, the words a tap away (Kim, 27 Nov: "informational text should be used sparingly, and only after at least one click"),
// the plan card's pattern (page/ui2plan planCard) for every surface ----
// A fact: {k, icon (HTML), n (a number or '' beside it), cls, label (its name to a screen reader), why (its sentence), chip (false: a
// sentence behind "i" with no chip of its own)}. slot: the key of hud that holds which fact's words are open, its k, or 'all' under "i"
// (a slot's facts share one list of keys). Every chip has its why: missing information on expansion is a bug.
const factNum = (f) => (f.n === '' || f.n === undefined || f.n === null ? '' : `<b>${esc(f.n)}</b>`);
const factChip = (f, slot) =>
  `<button type="button" class="u2-fact ${f.cls || ''}" data-hud="pinfo" data-slot="${slot}" data-k="${esc(f.k)}" ` +
  `aria-pressed="${hud[slot] === f.k}" aria-label="${esc(f.label || f.why)}" title="${esc(f.label || f.why)}">${f.icon}${factNum(f)}</button>`;
const factChips = (facts, slot) =>
  facts
    .filter((f) => f && f.chip !== false)
    .map((f) => factChip(f, slot))
    .join('');
// The "i" that opens every sentence of a slot (k 'all'), or the sentences of one group of it (k its own).
const factI = (slot, k = 'all', label = 'What it means') =>
  `<button type="button" class="u2-i" data-hud="pinfo" data-slot="${slot}" data-k="${esc(k)}" aria-pressed="${hud[slot] === k}" ` +
  `aria-label="${esc(label)}" title="${esc(label)}">i</button>`;
// The words open in a slot: the tapped chip's sentence, or all of them under "i" (all false: not these), or those of `group`.
function factWords(facts, slot, group, all = true) {
  const cur = hud[slot],
    shown = facts.filter((f) => f && ((all && cur === 'all') || cur === f.k || (group && cur === group)));
  return shown.length
    ? `<ul class="u2-pinfo">${shown
        .map(
          (f) =>
            `<li><span class="u2-fact ${f.cls || ''}">${f.icon}${factNum(f)}</span><span>${esc(f.why)}</span></li>`,
        )
        .join('')}</ul>`
    : '';
}
// A mark's own explanation, in the callout of its tile when the mark was what was tapped (Kim, 24 Nov: a tap on anything standing on a
// tile opens that tile's callout, the mark's icon repeated in a band on top). Its words are behind a tap on the band (Kim, 27 Nov).
const hudBand = (b) =>
  b && b.why
    ? `<button type="button" class="u2-band" data-hud="pinfo" data-slot="cinfo" data-k="band" aria-pressed="${hud.cinfo === 'band'}" ` +
      `aria-label="${esc(b.why)}" title="${esc(b.why)}"><span class="${esc(b.cls)}">${b.html}</span><span class="u2-i" aria-hidden="true">i</span></button>` +
      (hud.cinfo === 'band' || hud.cinfo === 'all' ? `<p class="u2-pinfo u2-bandwhy">${esc(b.why)}</p>` : '')
    : '';
// The whole days from now until game hour t (1: done today).
const hudDaysTo = (t) => Math.max(1, Math.floor(t / Sim.DAY) - Math.floor(st.t / Sim.DAY) + 1);
const HUD_VERDICT = { 'in time': 0, tight: 1, late: 2 };
// An agenda entry's verdict: its own, or the whole chain's it leads to (a field broken now, sown in time?).
const hudVerdict = (e) => (e.then && e.then.verdict) || e.verdict || null;
// ---- a job's recipe (Kim, 27 Nov: every job shows what it needs and what it gives, as icons) ----
// Where it is done and what it takes, an arrow, and what it gives: read from the kind's own record (sim/kinds `at`, `needs`, `gives`),
// a chain of the plan by its own row. Places and goods with no glyph are left out of the icons, never out of the sentence.
const RECIPE_PLACE = {
  woods: ['tree', 'a forest tile'],
  field: ['field', 'a field'],
  meadow: ['meadow', 'a meadow'],
  land: ['tile', 'open land'],
  hills: ['stone', 'hills'],
  water: ['water', 'water'],
  shore: ['water', 'the shore'],
  farm: ['!home', 'the farm'],
  house: ['!home', 'the house'],
  site: ['!build', 'the building site'],
  byre: ['beast', 'the byre'],
};
const RECIPE_GOOD = {
  timber: 'timber',
  firewood: 'wood',
  sheaves: 'sheaves',
  grain: 'grain',
  seed: 'seed',
  water: 'water',
  stone: 'stone',
  hay: 'hay',
  meals: '!pot',
  field: 'field',
  meadow: 'meadow',
  house: '!home',
  fish: 'fish',
  meat: 'meat',
  milk: 'milk',
  butter: 'butter',
  flour: 'flour',
  cattle: 'beast',
  cart: 'cart',
  boat: 'boat',
  peat: 'peat',
  clay: 'clay',
  ore: 'ore',
  tar: 'tar',
  quern: 'quern',
};
const RECIPE_CHAIN = {
  plant: { at: ['land'], needs: ['seed'], gives: ['field'], says: 'a field broken and sown' },
  hay: { at: ['meadow'], needs: [], gives: ['hay'] },
  harvest: { at: ['field'], needs: [], gives: ['sheaves', 'grain'] },
  fell: { at: ['woods'], needs: [], gives: ['timber'] },
  firewood: { at: ['house'], needs: ['timber'], gives: ['firewood'] },
  farmstead: { at: ['land'], needs: ['timber'], gives: ['house'] },
  upgrade: { at: ['house'], needs: ['timber'], gives: ['house'] },
  foundation: { at: ['house'], needs: ['stone'], gives: ['house'] },
  outbuilding: { at: ['farm'], needs: ['timber'], gives: [] },
};
const recipeIcon = (k) => (k[0] === '!' ? actIcon(k.slice(1)) : goodIcon(k));
// The recipe of a job kind or a plan's chain as a ring act's unfold shows it (page/ui2kit Recipe): where it is done and what it takes,
// what it gives, with the amounts known (`n`: {good: amount}) and its hours of work; null for a kind without a recipe.
function actRecipe(kind, n = {}, hours = undefined) {
  const r = RECIPE_CHAIN[kind] || (Sim.KINDS[kind] ? Sim.KINDS[kind] : null);
  if (!r) return null;
  const part = (x) => ({ icon: recipeIcon(RECIPE_GOOD[x]), n: n[x] === undefined ? '' : n[x] });
  return {
    needs: [
      ...(r.at || [])
        .map((x) => RECIPE_PLACE[x])
        .filter(Boolean)
        .map(([g]) => ({ icon: recipeIcon(g) })),
      ...(r.needs || []).filter((x) => RECIPE_GOOD[x]).map(part),
    ],
    gives: (r.gives || []).filter((x) => RECIPE_GOOD[x]).map(part),
    hours,
  };
}
// The hours of work of goal `name` (a chain of the plan) at tile i as the sim reckons its steps, or undefined where it cannot say.
function chainHours(name, i) {
  const { hh } = hudHouse(),
    G = hh ? VB['sim/kinds'].goalSteps(st, hh.id, name, i) : null;
  return G && G.steps.length ? G.steps.reduce((t, s) => t + s.hours * (s.n || 1), 0) : undefined;
}
// The recipe of a job kind or a plan's chain: a fact for factChips (its icons the chip, its sentence behind the tap), or null.
function recipeFact(kind, k = 'recipe') {
  const r = RECIPE_CHAIN[kind] || (Sim.KINDS[kind] ? Sim.KINDS[kind] : null);
  if (!r) return null;
  const at = (r.at || []).map((x) => RECIPE_PLACE[x]).filter(Boolean),
    needs = (r.needs || []).filter((x) => RECIPE_GOOD[x]),
    gives = (r.gives || []).filter((x) => RECIPE_GOOD[x]);
  if (!at.length && !needs.length && !gives.length) return null;
  const list = (xs) => xs.join(' and ');
  const icon =
    at.map(([g]) => `<span class="u2-rat">${recipeIcon(g)}</span>`).join('') +
    needs.map((x) => recipeIcon(RECIPE_GOOD[x])).join('') +
    (gives.length
      ? `<span class="u2-rto">${actIcon('next')}</span>` + gives.map((x) => recipeIcon(RECIPE_GOOD[x])).join('')
      : '');
  const why =
    (at.length ? `Done on ${list(at.map(([, w]) => w))}` : 'Done') +
    (needs.length ? `; uses ${list(needs)}` : '') +
    (gives.length ? `; gives ${r.says || list(gives)}` : '') +
    '.';
  return { k, icon, n: '', cls: 'recipe', label: why.slice(0, -1), why };
}
// The tiles the next field or meadow may be laid on (page/plan's planSites, the head's own checks), read once an hour.
function hudSites(hh) {
  const hour = Math.floor(st.t);
  if (!hud.sites || hud.sites.hour !== hour || hud.sites.hh !== hh.id)
    hud.sites = {
      hour,
      hh: hh.id,
      field: new Set(planSites('field', hh).sites),
      meadow: new Set(planSites('meadow', hh).sites),
    };
  return hud.sites;
}
// Tile i as the place panel and its ring show it (page/ui2place): what it is, how it stands (facts: chips, their words behind a tap),
// and what the settler can do there (acts, as data). While a building is being placed, the site's reading instead (page/ui2build).
const HUD_CALL_SHORT = { plant: 'Plant', hay: 'Make hay', harvest: 'Harvest' };
/** @returns {PlaceView} */
function placeView(i, id, hh, f) {
  if (hud.place) return placingView(i);
  const P0move = (hudPlanned() || { tasks: [] }).tasks.some((t) => t.kind === 'farmstead');
  const V = Sim.headView(st, hh.id),
    fi = f.fields.findIndex((q) => q.tile === i),
    mi = (f.meadows || []).findIndex((q) => q.tile === i),
    seen = new Set(),
    jobs = Sim.opportunities(st, id).filter(
      (o) =>
        o.verb === 'work' &&
        o.why === null &&
        o.site === i &&
        o.kind &&
        o.kind !== 'firewood' && // the house offers its cutting as a task of its own (page/ui2wood)
        !(HUD_MOVE[o.kind] && P0move) && // the move's loads are the farmstead task's to fetch
        !seen.has(o.kind) &&
        seen.add(o.kind),
    );
  let title,
    build = null, // Build: the camp's build menu, or the yard's open card
    body = ''; // the panel's own rows, above its words
  /** @type {Act[]} */
  const acts = [];
  const facts = [], // the tile's own chips and sentences, all of them under the header's "i"
    say = (k, icon, why, more = {}) => facts.push({ k, icon, n: '', why, ...more });
  const camp = hudCamp(f),
    P0 = hudPlanned(),
    placed = i !== f.house && P0 && P0.tasks.some((t) => t.kind === 'farmstead' && t.site === i);
  if (i === f.house) {
    title = f.name; // the place's name only; its state is in the chips
    if (camp === 'camp')
      say(
        'camp',
        goodIcon('flour'),
        `Nothing is built: the goods are landed here, and the nights are spent under the open sky. ${
          buildTasked() ? 'The farmstead is in the plan.' : 'The build button places a farmstead.'
        }`,
        { label: 'A camp: nothing built' },
      );
    else if (camp === 'staked')
      say(
        'camp',
        actIcon('home'),
        'The farmstead is placed: its shelter is staked here, and stands once its timber is carried and it is raised.',
        { label: 'The shelter staked', cls: 'v1' },
      );
    for (const [icon, words] of hudAils()) say(`ail-${icon}`, goodIcon(icon), words, { cls: 'v2', label: words });
    say('who', actIcon('me'), `${st.pawns[id].given}: ${Sim.describe(st, id)}.`, { chip: false });
    if (camp === 'camp' && !buildTasked())
      build = act({ tab: 'build' }, actIcon('build'), 'Build', { say: 'The build menu', go: true }); // the camp's main act
    const FV = camp ? null : Sim.farmView(st, f.id, st.player ? st.player.pawn : null);
    if (FV) {
      const now = ladderBuilding(FV);
      if (now) say('building', actIcon('build'), now, { n: fmtWork(FV.building.hoursLeft, 'short'), label: now });
      // the yard, unfolded in the panel when the build-up pin beside the house was tapped; Build on the ring for its open card
      if (hud.up) {
        body += `<div class="u2-ladder">${ladderHTML(f, 'cinfo', false)}</div>`;
        const up = yardAct(FV);
        if (up) build = up; // the main act, before the jobs (below)
      }
    }
    const room = hudRoom(hh, f, FV);
    if (room) facts.push(room);
    const wood = houseWood(camp ? null : Sim.fireView(st, st.player.pawn));
    if (wood.fact) facts.push(wood.fact);
    if (wood.act) acts.push(wood.act);
    say('gauges', goodIcon('grain'), hudGauges(hh), { chip: false });
    acts.push(
      act({ tab: 'stores' }, goodIcon('grain'), 'Stores'),
      act({ tab: 'me' }, actIcon('me'), st.pawns[id].given),
    );
  } else if (placed) {
    title = 'The farmstead’s place';
    say('placed', actIcon('home'), 'The farmstead is to stand here: it is in the plan.', { label: 'In the plan' });
  } else if (fi >= 0) {
    title = fieldName(f.fields[fi]);
    body += placeField(f.fields[fi]); // the field's own group says its state
  } else if (mi >= 0) {
    title = 'Hay meadow';
    say('meadow', actIcon('hay'), 'Mown in summer for the winter’s hay.', { label: 'Mown in summer' });
  } else {
    title = VB['world/biomes'].BIOMES[w.biome[i]].name;
    if (V.tiles.field === i || V.tiles.meadow === i)
      say(
        'marked',
        `<span class="gap">${goodIcon(V.tiles.field === i ? 'field' : 'meadow')}</span>`,
        V.tiles.field === i ? 'Marked for the next field.' : 'Marked for the next hay meadow.',
      );
    const water = waterLines(i)[0];
    if (water) say('water', goodIcon('water'), `${water}.`, { label: water });
  }
  const P = hudPlanned();
  /** @type {Act[]} */
  const jobActs = [];
  jobs.slice(0, 3).forEach((o, n) => {
    const inPlan = P && P.tasks.some((t) => t.key === o.target),
      name = Sim.KINDS[o.kind].name,
      icon = actIcon(KIND_ICON[o.kind] || 'hoe'),
      now = `Do it now: ${name.toLowerCase()}`;
    if (P && !inPlan)
      jobActs.push(
        act({ hud: 'planadd', target: o.target }, icon, name, {
          say: `${name}: add to the plan`,
          go: !n,
          plan: true,
          recipe: actRecipe(o.kind, {}, Sim.KINDS[o.kind].hours),
        }),
      );
    if (o.when === 'now' || !P)
      jobActs.push(
        act(
          { hud: 'job', target: o.target, site: -1, name: P ? now.toLowerCase() : name },
          P ? actIcon('walk') : icon,
          P ? 'Now' : name,
          { say: P ? now : name, go: !P && !n },
        ),
      );
  });
  if (i !== f.house) {
    const fell = woodActs(i, f, facts);
    if (fell) acts.push(fell);
  }
  const here = (V.projects || []).find((p) => p.tile === i) || null, // the project under way on this tile, of several (VB-1651)
    making = !!here && here.what === 'field',
    unsown = fi >= 0 && !['sown', 'growing', 'ripe', 'stooks'].includes(f.fields[fi].stage);
  // the chains this tile may take, by what stands on it; the sim says why not when one is pressed and refused
  // a free tile the head's own check takes for a field or a meadow: a task there begins it in its turn, beside any other (VB-1651)
  const none = { field: new Set(), meadow: new Set() },
    free = i !== f.house && fi < 0 && mi < 0 && !here && !placed ? hudSites(hh) : none;
  const offer = (c) => ((free.field.has(i) || free.meadow.has(i)) && HUD_CHAIN[c].fresh) || HUD_CHAIN[c].offer;
  const gap = hudGaps().find((g) => g.tile === i),
    marked = V.tiles.field === i ? 'plant' : V.tiles.meadow === i ? 'hay' : null,
    making2 = !!here && here.what === 'meadow',
    chains = [
      (making || unsown || marked === 'plant' || free.field.has(i)) && 'plant',
      Sim.planGaps && (mi >= 0 || making2 || marked === 'hay' || free.meadow.has(i)) && 'hay',
      Sim.planGaps && fi >= 0 && !unsown && 'harvest',
    ]
      .filter((c) => c && P && !P.tasks.some((t) => t.kind === c && t.site === i))
      // the window's act opened this card (page/ui2hud yearGo): its chain first, the one pressed for
      .sort((a, b) => (hud.goAt && hud.goAt.tile === i ? (b === hud.goAt.chain) - (a === hud.goAt.chain) : 0));
  if (gap)
    say(
      'gap',
      `<span class="gap">${HUD_CHAIN[gap.goal].icon()}</span>`,
      `Nothing in the plan sees to it, and ${fmtDays(gap.days)} ${gap.days === 1 ? 'is' : 'are'} left: ${gap.deadline.what}.`,
      { n: String(Math.max(0, gap.days)), cls: 'v2', label: `Nothing planned: ${fmtDays(gap.days)} left` },
    );
  for (const c of chains)
    say(
      `chain-${c}`,
      actIcon('plus') + HUD_CHAIN[c].icon(),
      `${offer(c)}: one task of the plan, ${HUD_CHAIN[c].done}.`,
      {
        chip: false,
      },
    );
  // a chain of the plan first, the tile's main act; then its jobs, then what else it offers
  const chainActs = chains.map((c, k) =>
    act({ hud: 'chain', chain: c }, HUD_CHAIN[c].icon(), HUD_CALL_SHORT[c] || HUD_CHAIN[c].name, {
      say: `${offer(c)}: one task of the plan, ${HUD_CHAIN[c].done}`,
      go: !k,
      plan: true,
      recipe: actRecipe(c, {}, chainHours(c, i)),
    }),
  );
  if (chains.length) for (const a of jobActs) a.go = false;
  acts.unshift(...chainActs, ...jobActs);
  if (here) acts.push(act({ hud: 'drop', id: here.id }, actIcon('no'), 'Give up', { say: 'Give this work up' }));
  if (!w.water[i] && !w.river[i] && i !== f.house)
    acts.push(act({ hud: 'walk' }, actIcon('walk'), 'Walk', { say: 'Walk here', walk: true }));
  // the house's mark tapped while its fire wants seeing to: what mends it, the main act
  const band = hud.band && hud.band.tile === i ? hud.band : null,
    fire = band && band.mark === 'house' && fireWarn() ? fireAct(fireWarn(), f, facts) : null;
  // Build, or what mends the fire, before all else
  for (const first of [build, fire].filter(Boolean)) {
    for (const a of acts) a.go = false;
    acts.unshift(first);
  }
  if (fi < 0) body = hudBand(band) + body; // a field's pin is said by its own group
  return { name: title, body: body + placeList(i), facts, acts };
}
function hudMarks(id, hh, f) {
  const O = Sim.supplyOutlook(st, hh.id),
    V = Sim.headView(st, hh.id),
    open = VB['sim/projects'].openOf(st, hh.id),
    site = open && Number.isInteger(open.place) ? open.place : -1,
    plan =
      hudAils().length +
      JSON.stringify(hudGaps()) +
      Sim.controlOf(st, st.player.pawn)
        .queue.map((q) => q.target)
        .join() +
      JSON.stringify((hudPlanned() || {}).tasks || 0),
    key = [
      Math.floor(st.t),
      hud.at,
      hud.place,
      hud.msg ? hud.msg.text : '',
      hud.tab,
      plan,
      site,
      JSON.stringify(V.projects || 0),
      V.tiles.field,
      V.tiles.meadow,
      JSON.stringify(hud.panel || 0),
      hud.ainfo,
    ].join('|');
  if (key === hud.markKey) return;
  hud.markKey = key;
  const marks = [];
  f.fields.forEach((fd, k) => {
    const [icon, n, press, why] = fieldPin(fd);
    if (fd.tile !== hud.at)
      marks.push({
        id: `f${k}`,
        tile: fd.tile,
        cls: `u2-round press${press}`,
        html: roundIcon(icon, Number.isFinite(n) ? fmtDays(n, 'icon') : n),
        why,
      });
  });
  for (const p of V.projects || [])
    if (p.tile >= 0 && p.tile !== hud.at)
      marks.push({
        id: `site${p.id}`,
        tile: p.tile,
        cls: 'u2-round work',
        html: roundIcon(actIcon(KIND_ICON[p.step] || 'build')),
        why: `Work under way here: ${hudKind(p.step).toLowerCase()}. The mark is its tool.`,
      });
  for (const what of ['field', 'meadow'])
    if (V.tiles[what] >= 0 && V.tiles[what] !== site && V.tiles[what] !== hud.at)
      marks.push({
        id: `next${what}`,
        tile: V.tiles[what],
        cls: 'u2-round next',
        html: roundIcon(goodIcon(what)),
        why: `Marked for the next ${what === 'field' ? 'field' : 'hay meadow'}: nothing is begun here yet.`,
      });
  // the plan's pins: each queued job at its tile, its place in the queue at one shoulder and the days until it is done at the other;
  // a tile shows one pin, the plan's before the field's
  const A = Sim.agenda(st, st.player.pawn),
    planned = new Map();
  const P = hudPlanned(),
    list =
      P && P.tasks.length
        ? P.tasks.map((t) => ({ ...t, e: hudTaskEntry(A, t) }))
        : A
          ? A.queue.map((e) => ({ ...e, e }))
          : [];
  list.forEach((t, k) => {
    if (t.site < 0 || !t.kind || planned.has(t.site) || t.site === hud.at) return;
    const days = t.e && Number.isFinite(t.e.ends) ? hudDaysTo(t.e.ends) : '',
      v = (t.e && hudVerdict(t.e)) || '';
    // a field's sowing planned (Kim, 30 Nov): the gap's red pin turns gold, its badge still the days left to sow, until it is sown
    const sowing =
        t.kind === 'plant' &&
        f.fields.some((x) => x.tile === t.site && (x.stage === 'stubble' || x.stage === 'plowed')),
      d = sowing && laneDeadline(t.e);
    if (d) {
      const left = hudDaysTo(d.t);
      planned.set(t.site, {
        why: `${hudKind(t.kind)} is number ${k + 1} in the plan (the square); ${fmtDays(left)} left to sow (the round number).`,
        id: `q${t.site}`,
        tile: t.site,
        cls: `u2-round plan ${v === 'late' ? 'press2' : 'press1'}`,
        html: roundIcon(hudTaskIcon(t), fmtDays(left, 'icon'), k + 1),
      });
      return;
    }
    planned.set(t.site, {
      why:
        `${hudKind(t.kind)} is number ${k + 1} in the plan (the square).` +
        (days === '' ? '' : ` It is done in about ${fmtDays(days)} (the round number).`) +
        (v ? ` It is ${v === 'late' ? 'too late' : v} for what it must be ready for.` : ''),
      id: `q${t.site}`,
      tile: t.site,
      cls: `u2-round plan press${(t.e && HUD_VERDICT[hudVerdict(t.e)]) || 0}`,
      html: roundIcon(hudTaskIcon(t), days === '' ? '' : fmtDays(days, 'icon'), k + 1),
    });
  });
  // a window that presses with nothing in the plan for it: a red pin with the days left, before the field's own
  for (const g of hudGaps())
    if (!planned.has(g.tile) && g.tile !== hud.at)
      planned.set(g.tile, {
        id: `gap${g.tile}`,
        tile: g.tile,
        cls: 'u2-round press2 gap',
        html: roundIcon(HUD_CHAIN[g.goal].icon(), fmtDays(g.days, 'icon')),
        why: `Pressing, and nothing in the plan sees to it: ${fmtDays(g.days)} left (the number) until ${g.deadline.what}.`,
      });
  for (let k = marks.length - 1; k >= 0; k--) if (planned.has(marks[k].tile)) marks.splice(k, 1);
  marks.push(...planned.values());
  const F = fireWarn(),
    FV = hudCamp(f) ? null : Sim.farmView(st, f.id, st.player ? st.player.pawn : null);
  if (FV && FV.rung !== 'camp' && f.house !== hud.at)
    marks.push({
      id: 'up',
      tile: f.house,
      cls: 'u2-round up',
      off: [24, -4], // beside the gauges, on the farmstead's tile
      html: roundIcon(actIcon('build')),
      why: `Build up the farmstead: what can follow the ${ladderOf(FV.rung).name.toLowerCase()}, and what it takes.`,
    });
  const mv = hudMoving(hh, f);
  if (mv && mv.tile !== hud.at)
    marks.push({
      id: 'landing',
      tile: mv.tile,
      cls: `u2-round landing${mv.frost && mv.lying ? ' press1' : ''}`,
      html: roundIcon(goodIcon('flour'), mv.frost && mv.lying ? fmtDays(hudDaysTo(mv.frost.t), 'icon') : ''),
      why:
        `Left at the landing: ${mv.parts.join(', ')}. The farmstead task fetches it all.` +
        (mv.frost && mv.lying
          ? ` What still lies here at the frost is lost: ${fmtDays(hudDaysTo(mv.frost.t))} left (the number).`
          : ''),
    });
  if (O && f.house !== hud.at)
    marks.push({
      why: F ? fireWords(F) : '',
      id: 'house',
      tile: f.house,
      cls: 'u2-gauges',
      off: [0, 18], // under the farmstead, on its tile
      world: true, // a set size on the landscape, as the panel it opens (Kim, 30 Nov)
      html:
        [
          ['food', 'grain'],
          ['fuel', 'wood'],
          ['hay', 'hay'],
        ]
          .map(
            ([k, icon]) =>
              `<i class="${O[k].state === 'none' ? 'none' : { v0: 'safe', v1: 'short', v2: 'bad' }[anchorTone(O[k])]}">` + // the chips' verdict
              `${goodIcon(icon)}<u></u>${k === 'fuel' && F ? '<b>!</b>' : ''}</i>`,
          )
          .join('') +
        hudAils()
          .map(([icon]) => `<i class="warn">${goodIcon(icon)}</i>`)
          .join(''),
    });
  hud.pins = marks.map(({ id: mark, tile, cls, html, why }) => ({ mark, tile, cls, html, why: why || '' }));
  const panel = anchorMark(hh, f);
  if (panel) marks.push(panel);
  if (hud.at >= 0) marks.push(...placeMarks(placeView(hud.at, id, hh, f), hud.at));
  u2Marks(marks);
}
// A tap on the map, in play: the tile's callout opens at it; the same tile again, or water far from land, shuts it.
function hudTap(sx, sy) {
  const { id, f } = hudHouse();
  if (id < 0 || !f) return false;
  // a mark under the finger is its tile's (it stands above the tile, often over another): its callout opens with the mark's words
  const pin = (hud.pins || []).find((p) => {
    const a = u2Anchor.get(p.mark),
      r = a && a.el.getBoundingClientRect();
    return r && sx >= r.left - 6 && sx <= r.right + 6 && sy >= r.top - 6 && sy <= r.bottom + 6;
  });
  const i = pin ? pin.tile : loc(...toWorld(sx, sy), [0, 0]);
  if (anchorTap(pin, i, f)) return true; // the stores, the farmstead or a green: a panel unfolds there (page/ui2anchor)
  hud.at = (i === hud.at && !pin) || i < 0 ? -1 : i;
  hud.band = pin && hud.at >= 0 ? pin : null;
  hud.cinfo = hud.ring = hud.ract = null;
  hud.up = !!hud.band && hud.band.mark === 'up';
  hud.tapAt = performance.now();
  hud.msg = null;
  hud.markKey = '';
  sel = hud.at;
  hoverDirty = true;
  return true;
}
