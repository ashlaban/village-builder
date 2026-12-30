// @sys page/ui2land: the new interface on the land: the pins at the tiles, the house's gauges and warnings, and a tile's callout with what can be done there
// ---- on the land: how things stand, and what can be done where ----
// What took of the settler's health at its last reckoning (st.player.days, VB-1118), each an icon at the house and a sentence in its
// callout: the warning stands on the land, its words a tap away.
// The day kept is the last one reckoned (its `t`, at the day's end): its cold is of the roof that stood then, so a shelter raised since is
// said to have come after it.
const AILS = [
  ['cold', 'chill', ''],
  ['untended', 'ill', 'Nobody at home was well enough to cook and fetch for it.'],
  ['damp', 'foul', 'Poor water is wearing down its health: a well or a stream would be better.'],
  ['hunger', 'hunger', 'Hunger is wearing down its health.'],
  ['tired', 'tired', 'Lack of sleep is wearing down its health.'],
  ['ill', 'ill', 'It is ill.'],
];
// The cold of day d in words, by the roof that stood when it was reckoned and what stands now.
function coldWords(d) {
  const { hh, f } = playedHouse(),
    { hexSteps } = VB['sim/hex'],
    sh = f && f.shelter && f.shelter.built !== null ? f.shelter : null, // the shelter on the house tile (VB-1666)
    booth = sh || (f && hh ? st.booths.find((b) => b.by === hh.id && hexSteps(w, b.tile, f.house) <= 1) : null), // or an older save's
    roofed = f && (f.rung !== 'shelter' || (booth && booth.built <= d.t));
  if (roofed) return 'The last night was cold: too little firewood for the fire. ' + WOOD_PATH;
  const then = 'The last night was cold: there was no roof and fire to sleep by.';
  if (booth || (f && f.rung !== 'shelter')) return `${then} The shelter stands now: the next night is under its roof.`;
  return `${then} ${buildCalls(f) ? 'Build a farmstead: the build button.' : 'The shelter in the plan mends that.'}`;
}
function ailsNow() {
  const d = (st.player.days || []).slice(-1)[0],
    seen = new Set();
  return d
    ? AILS.filter(([k, icon]) => d.why[k] >= 0.2 && !seen.has(icon) && seen.add(icon)).map(([k, icon, words]) => [
        icon,
        k === 'cold' ? coldWords(d) : words,
      ])
    : [];
}
// The house's three bars in words: what each measures and how it stands by the head's reckoning (Sim.supplyOutlook).
const lastsWords = (O, k) =>
  O[k].state === 'safe'
    ? 'lasts the year'
    : `runs ${O[k].state === 'bad' ? 'badly ' : ''}short in ${Sim.SEASONS[(O.season + O[k].season) % 4]}`;
function gaugeWords(hh) {
  const O = Sim.supplyOutlook(st, hh.id);
  if (!O) return 'The bars under the house are food, firewood and hay: they are reckoned on the first morning.';
  const goods = STORE_GOODS.filter(({ k }) => O[k].state !== 'none'),
    left = goods.some(({ k }) => (O[k].parts.left || []).length);
  return (
    goods.map(({ k, name }) => `${name}: ${lastsWords(O, k)}.`).join(' ') +
    (left ? ' Some is not counted, for want of a task of the plan.' : '')
  );
}
// What of a farm's move lies at its landing (VB-1667): the loads marked `moving`, the cart left there, the herds standing there; and the
// landing's tile, or null when nothing is left.
function movingFact(hh, f) {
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
  const P = planNow(),
    t = P && P.tasks.find((q) => q.kind === 'farmstead'),
    e = t ? taskEntry(agendaNow(), t) : null,
    frost = e && e.deadline ? e.deadline : null;
  return { tile, parts, frost, lying: lying.length };
}
// The windows that press with no task of the plan for them (Sim.planGaps, VB-1650).
// Their `days` are counted as the rest of the page counts days left (daysTo: today included), so that a field's pin, the season's
// line and the lane agree (Kim); the sim's own count leaves today out.
const planGapsShown = () =>
  Sim.planGaps && TILE_CHAINS
    ? (Sim.planGaps(st, st.player.pawn) || [])
        .filter((g) => TILE_CHAINS[g.goal])
        .map((g) => ({ ...g, days: daysTo(g.deadline.t) }))
    : [];
// A field's pin: the icon of what it waits for, a number of days where one counts (to ripe, or left to sow), and how pressing it is.
// The words are its panel's, a tap away.
function fieldPin(fd) {
  const C = VB['sim/crops'].CROPS[fd.crop],
    c = Sim.cal(st.t),
    day = Math.floor(st.t / Sim.DAY);
  if (fd.stage === 'sown' || fd.stage === 'growing') {
    const n = Math.max(0, VB['sim/weather'].ripeExpected(st.w, fd) - day); // by its tile's degree-days (sim/weather)
    return [
      goodIcon(GOOD_PATHS[fd.crop] ? fd.crop : 'seed'),
      n,
      0,
      `The ${fd.crop} grows: about ${fmtDays(n)} until it is ripe.`,
    ];
  }
  if (fd.stage === 'ripe')
    return [actIcon('sickle'), '!', 2, `The ${fd.crop} is ripe: it is reaped now, or lost to the frost.`];
  if (fd.stage === 'stooks')
    return [goodIcon('sheaves'), '', 1, 'Reaped: the sheaves stand drying until they are carried in.'];
  if (fd.stage === 'fallow' || fd.stage === 'scrub')
    return [actIcon('weed'), '', 1, 'Untilled and growing over: it is hoed before it can be sown again.'];
  if (C.fallow) return [goodIcon('fallow'), '', 0, 'Lies fallow this year, to rest the soil.'];
  // its window on its own tile (sim/windows sowSpan: moved by the tile's warmth, closed by the frost)
  const span = VB['sim/windows'].sowSpan(fd.crop, st.w, fd.tile) || [Infinity, -Infinity],
    open = c.doy >= span[0] && c.doy <= span[1],
    left = span[1] - c.doy + 1;
  return [
    actIcon('sow'),
    open ? left : '',
    open ? (left <= 3 ? 2 : 1) : 0,
    `${fd.patches ? 'Being' : 'Waits to be'} ploughed and sown with ${fd.crop}` +
      (open
        ? `: ${fmtDays(left)} of the sowing ${left === 1 ? 'is' : 'are'} left (the number).`
        : ': the sowing is not open now.'),
  ];
}
// A mark's own explanation, in the callout of its tile when the mark was what was tapped (Kim: a tap on anything standing on a
// tile opens that tile's callout, the mark's icon repeated in a band on top). Its words are behind a tap on the band (Kim).
const bandHTML = (b) =>
  b && b.why
    ? `<button type="button" class="u2-band" data-hud="pinfo" data-slot="cinfo" data-k="band" aria-pressed="${ui.cinfo === 'band'}" ` +
      `aria-label="${esc(b.why)}" title="${esc(b.why)}"><span class="${esc(b.cls)}">${b.html}</span><span class="u2-i" aria-hidden="true">i</span></button>` +
      (b.says || ui.cinfo === 'band' || ui.cinfo === 'all' ? `<p class="u2-pinfo u2-bandwhy">${esc(b.why)}</p>` : '')
    : '';
// The whole days from now until game hour t (1: done today).
const daysTo = (t) => Math.max(1, Math.floor(t / Sim.DAY) - Math.floor(st.t / Sim.DAY) + 1);
// ---- a pin's badge, explained (Kim, 15 Dec: a tap on the badge makes clear what its number is) ----
// A badge's reckoning: the lines of a small panel unfolded above its pin by a tap on the badge (ui.badge, its pin's mark), as a
// reckoning unfolds from its number (page/ui2anchor reckonHTML): [icon, label, value, class] lines, and a short line of words under them.
const BADGE_DAYS = 'Days count today as the first.';
// When a game hour comes, in words: today, tomorrow, or in so many days.
const whenDay = (t) => {
  const d = Math.floor(t / Sim.DAY) - Math.floor(st.t / Sim.DAY);
  return d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${plural(d, 'day')}`;
};
// A queued or planned task's badge: when its work starts, the walk and the work left, and the days until it is done; what presses it.
function taskBadge(t, days) {
  const e = t.e || {},
    lines = [];
  if (Number.isFinite(e.starts)) lines.push([actIcon('wait'), 'Starts', e.starts <= st.t ? 'now' : whenDay(e.starts)]);
  if (e.walk > 0) lines.push([actIcon('walk'), 'Walk there', fmtWork(e.walk, 'short')]);
  if (e.hours && Number.isFinite(e.hours.mid))
    lines.push([actIcon('build'), 'Work left', fmtWork(e.hours.mid, 'short')]);
  lines.push(['<i class="u2-sigma">Σ</i>', 'Done in', fmtDays(days, 'icon'), 'sum']);
  if (e.deadline) {
    const v = entryVerdict(e);
    lines.push([
      actIcon('wait'),
      'Needed in',
      fmtDays(daysTo(e.deadline.t), 'icon'),
      v === 'late' ? 'sum v2' : v === 'tight' ? 'sum v1' : '',
    ]);
  }
  return {
    lines,
    say: `The number is the days until it is done.${e.deadline ? ` It is needed for ${e.deadline.what}.` : ''} ${BADGE_DAYS}`,
  };
}
// The badge's panel above pin p, while it is open (ui.badge).
function badgeMark(p) {
  return {
    id: 'badge',
    tile: p.tile,
    cls: 'u2-anch badge',
    anchor: { over: p.id, down: false },
    html:
      '<div class="u2-abody u2-badgep"><div class="u2-arecs">' +
      `<div class="head"><span><b>${esc(p.badge.title)}</b></span></div>` +
      p.badge.lines
        .map(([icon, label, v, c = '']) => `<div class="${c}"><span>${icon}${label}</span><b>${v}</b></div>`)
        .join('') +
      `</div><p class="u2-bsay">${esc(p.badge.say)}</p></div>`,
  };
}
const VERDICT_TONE = { 'in time': 0, tight: 1, late: 2 };
// An agenda entry's verdict: its own, or the whole chain's it leads to (a field broken now, sown in time?).
const entryVerdict = (e) => (e.then && e.then.verdict) || e.verdict || null;
// ---- a job's recipe (Kim: every job shows what it needs and what it gives, as icons) ----
// Where it is done and what it takes, an arrow, and what it gives: read from the kind's own record (sim/kinds `at`, `needs`, `gives`),
// a chain of the plan by its own row. A thing's icon is thingIcon's (page/kindicons), as in the guide; a place with no glyph is left out.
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
// The recipes of the plan's chains: each goal's own (sim/kinds TileAct recipe).
const RECIPE_CHAIN = Object.fromEntries(
  Object.entries(TILE_CHAINS)
    .filter(([, c]) => c.recipe)
    .map(([k, c]) => [k, c.recipe]),
);
// The recipe of a job kind or a plan's chain: a fact for factChips (its icons the chip, its sentence behind the tap), or null.
function recipeFact(kind, k = 'recipe') {
  const r = RECIPE_CHAIN[kind] || (Sim.KINDS[kind] ? Sim.KINDS[kind] : null);
  if (!r) return null;
  const at = (r.at || []).map((x) => RECIPE_PLACE[x]).filter(Boolean),
    needs = r.needs || [],
    gives = r.gives || [];
  if (!at.length && !needs.length && !gives.length) return null;
  const list = (xs) => xs.join(' and '),
    names = (xs) => list(xs.map((x) => VB['sim/kinds'].THINGS[x].name));
  const icon =
    at.map(([g]) => `<span class="u2-rat">${iconOf(g)}</span>`).join('') +
    needs.map(thingIcon).join('') +
    (gives.length ? `<span class="u2-rto">${actIcon('next')}</span>` + gives.map(thingIcon).join('') : '');
  const why =
    (at.length ? `Done on ${list(at.map(([, w]) => w))}` : 'Done') +
    (needs.length ? `; uses ${names(needs)}` : '') +
    (gives.length ? `; gives ${r.says || names(gives)}` : '') +
    '.';
  return { k, icon, n: '', cls: 'recipe', label: why.slice(0, -1), why };
}
const PLAN_REACH = { field: 4, meadow: 12 };
// The tiles within reach of the house, nearest first, and the head's own check of one (null: it will do)
function siteCheck(what, hh) {
  const f = st.farmsteads[hh.farmstead],
    { builtTiles, fieldWhy } = VB['sim/fieldplans'],
    built = builtTiles(st);
  return {
    f,
    tiles: VB['sim/hex'].bfs(st.w, f.house, PLAN_REACH[what], VB['sim/walking'].walkable(st.w)).dist.keys(), // nearest first
    why: what === 'field' ? (t) => fieldWhy(st, f, hh, t, built) : VB['sim/meadows'].meadowWhys(st, f, hh, built),
  };
}
// The nearest tile the next field or meadow may be laid on, or -1, read once an hour: the search ends at it
function nearestSite(what, hh) {
  const key = `${what}|${hh.id}|${Math.floor(st.t)}`;
  if (!ui.near || ui.near.st !== st || ui.near.key !== key) {
    const { tiles, why } = siteCheck(what, hh);
    let tile = -1;
    for (const t of tiles)
      if (why(t) === null) {
        tile = t;
        break;
      }
    ui.near = { st, key, tile };
  }
  return ui.near.tile;
}
// The tiles that would take the next field or meadow, read once an hour by the land marks below (moved from the old Plan tab): those
// within the automatic head's reach (its walk, REACH_FIELD or REACH_MEADOW steps; the player may plant further, Kim 14 Dec) that the
// rule's own check (fieldWhy, meadowWhy) lets through, the same as the verb's. With them, for
// when there is none, why: the rule's reason that refuses the most tiles within reach (the house's own tile aside), in the rule's words.
function planSites(what, hh) {
  const { f, tiles, why } = siteCheck(what, hh),
    sites = [],
    reasons = new Map();
  for (const t of tiles) {
    const r = why(t);
    if (r === null) sites.push(t);
    else if (t !== f.house) reasons.set(r, (reasons.get(r) || 0) + 1);
  }
  const top = [...reasons].sort((a, b) => b[1] - a[1])[0];
  return { sites, why: top ? top[0] : 'no tile is within reach of the house' };
}
// The tiles the next field or meadow may be laid on (planSites, above, the head's own checks), read once an hour.
function farmSites(hh) {
  const hour = Math.floor(st.t);
  if (!ui.sites || ui.sites.hour !== hour || ui.sites.hh !== hh.id)
    ui.sites = {
      hour,
      hh: hh.id,
      field: new Set(planSites('field', hh).sites),
      meadow: new Set(planSites('meadow', hh).sites),
    };
  return ui.sites;
}
// Tile i as the place panel and its ring show it (page/ui2place): what it is, how it stands (facts: chips, their words behind a tap),
// and what the settler can do there (acts, as data). While a building is being placed, the site's reading instead (page/ui2build).
// Whose land tile i is, as the place panel shows it on a tap (Kim, 14 Dec: make ownership clear when the tile is tapped): a short tag
// beside the title, and a chip whose words say what it means for a field there (st.owner: 0 wilderness, n > 0 household n-1, n < 0
// village -n-1; `used`: a field or meadow of others lies there;
// st.claims: the claims on it; the farm's block: sim/layout farmedLand, read through the head's own check).
function ownerFact(i, hh, f, used = false) {
  const n = st.owner ? st.owner[i] : 0,
    bodyName = (by) =>
      by.type === 'village'
        ? st.villages[by.id].name
        : by.type === 'household'
          ? by.id === hh.id
            ? 'your household'
            : st.households[by.id].farmstead !== null
              ? st.farmsteads[st.households[by.id].farmstead].name
              : 'a household'
          : st.pawns[by.id].given;
  let tag, why;
  if (n > 0) {
    const h = st.households[n - 1],
      g = h.farmstead === null ? null : st.farmsteads[h.farmstead];
    if (h.id === hh.id) [tag, why] = ['Your land', 'Your household holds this land.'];
    else
      [tag, why] = [
        `${g ? g.name : 'A farm'}’s land`,
        `${g ? g.name : 'Another farm'} holds this land${h.holder !== null ? ` (${st.pawns[h.holder].given}’s household)` : ''}: it is not yours to farm.`,
      ];
  } else if (n < 0) {
    const v = st.villages[-n - 1];
    [tag, why] =
      v.id === f.village
        ? ['Village land', `Common land of ${v.name}${used ? '' : ': yours to take in unless staked'}.`]
        : [`${v.name}’s land`, `Land of ${v.name}, another village: not yours to farm.`];
  } else [tag, why] = ['Unclaimed', 'Nobody holds it: anyone may take it in.'];
  const claims = (st.claims.get(i) || []).filter((c) => !(c.by.type === 'household' && c.by.id === hh.id));
  if (claims.length) {
    const by = [...new Set(claims.map((c) => bodyName(c.by)))];
    why += ` Claimed by ${by.join(' and ')}.`;
    if (n === 0) tag = `Claimed by ${by[0]}`;
  }
  const field = i !== f.house ? VB['sim/fieldplans'].fieldWhy(st, f, hh, i) : null,
    block = field === "the land there is outside the farm's block";
  if (block) why += ' Too near the green for your fields, which lie outward from the village.';
  const theirs = (n > 0 && n - 1 !== hh.id) || (n < 0 && -n - 1 !== f.village) || claims.length > 0 || block,
    cls = theirs ? 'v1' : ''; // gold where it is not yours to take in
  return {
    aside: `<span class="u2-owner ${cls}">${esc(tag)}</span>`,
    fact: { k: 'owner', icon: ICON.land, n: '', why, label: tag, cls },
  };
}
// The crops the played head may set field i to bear at its next sowing, fallow too, or null where it may not set any now (another's field,
// one under a crop). Set in one place, the crop's row of the field's panel (page/ui2place placeField; Kim, 28 Dec 2026: one place
// suffices, and the ring is not the place to configure a rotation). A choice is the head's verb sowOutOfTurn (sim/rotations turnWhy)
// with the field's Plant task put in the plan in the same tap (page/ui2hud sowTurn; Kim, 15 Dec). A choice that is doubtful is offered and
// marked, never refused (Kim, 19 Dec 2026), its reason in `notes`: too cold here, too late now, no field's seed of it in the store. `idea`: what
// the head's own rule would do with the fields while the household is planned by hand (plan.idea, sim/plans), offered, never done unasked.
function cropChoices(i) {
  const id = st.player.pawn,
    hh = st.households[st.pawns[id].household],
    FV = Sim.fieldView ? Sim.fieldView(st, i) : null;
  if (!FV || !hh || hh.holder !== id || FV.household !== hh.id) return null;
  const { CROPS, ROTATIONS } = VB['sim/crops'],
    P = planNow(),
    planted = !!P && P.tasks.some((t) => t.kind === 'plant' && t.site === i),
    // sowing now, while the ground is open: too late for a crop that would not ripen before the frost (sim/weather sownLate; Kim, 19 Dec
    // 2026: the player sows any day, warned, not refused); out of season the sowing waits for the thaw
    W = VB['sim/weather'],
    today = Math.floor(st.t / Sim.DAY),
    lateNow = (k) => FV.stage === 'stubble' && W.groundOpen(st, i, Sim.cal(st.t)) && W.sownLate(w, i, k, today),
    idea = st.plans.households.get(hh.id)?.idea,
    A = idea && idea.args,
    mine =
      idea &&
      (idea.verb === 'rotation' ||
        (idea.verb === 'courses' && (A.a === i || A.b === i)) ||
        (idea.verb === 'sowOutOfTurn' && A.tile === i)),
    open = FV.crops.some((x) => x.why === null);
  if (!open && !mine) return null;
  const crops = open
      ? FV.crops
          .filter((x) => x.why === null || x.crop === FV.crop)
          .map(({ crop, cold }) => {
            const C = CROPS[crop];
            return {
              crop,
              icon: C.fallow ? goodIcon('fallow') : u2CropIcon(crop),
              name: C.fallow ? 'Fallow' : cap(crop),
              now: crop === FV.crop,
              plant: !C.fallow && !planted,
              doubt: C.fallow
                ? null
                : cold
                  ? 'cold'
                  : lateNow(crop)
                    ? 'late'
                    : VB['sim/stores'].grainOf(hh, crop) < (C.seed ?? 0)
                      ? 'seed'
                      : null,
            };
          })
      : [],
    names = (why) =>
      crops
        .filter((x) => x.doubt === why)
        .map((x) => x.name.toLowerCase())
        .join(', ');
  return {
    crops,
    notes: [
      ['cold', 'Too cold here'],
      ['late', 'Too late to sow now'],
      ['seed', 'No seed in store'],
    ]
      .filter(([k]) => names(k))
      .map(([k, words]) => `${words}: ${names(k)}`),
    idea: !mine
      ? null
      : idea.verb === 'rotation'
        ? `Take ${ROTATIONS[A.rotation].label}`
        : idea.verb === 'courses'
          ? 'Rest the poorer field'
          : `Sow ${A.crop}`,
  };
}
// The field or hay meadow of others on tile i, another farm's or a village's common field, as the place panel shows it (Kim, 29 Dec 2026:
// a tap on a neighbour's field shows its crop and the rest): the same rows as on the player's own (page/ui2place placeField), whose
// crop is not the player's to set (cropChoices), and who works it where that is not the land's holder. Null where there is none.
function othersLand(i, f) {
  const by = (who) => placeRow(actIcon('home'), 'Farmed by', esc(who));
  for (const g of st.farmsteads) {
    if (g === f) continue;
    const fd = g.fields.find((q) => q.tile === i),
      empty = g.household === null; // nobody farms it: no next sowing is anyone's to foretell
    if (fd) {
      const own = !empty && st.owner && st.owner[i] === g.household + 1; // said beside the title
      return {
        title: fieldName(fd),
        body: placeField(fd, own ? '' : by(empty ? 'Nobody' : g.name), !empty),
        field: true,
      };
    }
    if ((g.meadows || []).some((q) => q.tile === i)) return { title: 'Hay meadow', body: '', field: false };
  }
  for (const v of st.villages) {
    const fd = VB['sim/commons'].fieldsOf(v).find((q) => q.tile === i);
    if (fd) return { title: fieldName(fd), body: placeField(fd, by(v.name)), field: true };
  }
  return null;
}
// The goals the tile ring offers as chains of the plan, in this order (the others have acts of their own: Fell, Give, Build).
const RING_CHAINS = ['plant', 'hay', 'harvest', 'drain', 'carryhome'];
/** @returns {PlaceView} */
function placeView(i, id, hh, f) {
  const torp = torpPlotView(i, hh);
  if (ui.bmode && torp) return { name: torp.title, body: torp.body, facts: torp.facts, acts: [] };
  const P0move = (planNow() || { tasks: [] }).tasks.some((t) => t.kind === 'farmstead');
  const V = Sim.headView(st, hh.id),
    fi = f.fields.findIndex((q) => q.tile === i),
    mi = (f.meadows || []).findIndex((q) => q.tile === i),
    seen = new Set(),
    stones = stoneActs(id),
    jobs = Sim.opportunities(st, id).filter(
      (o) =>
        o.verb === 'work' &&
        o.why === null &&
        o.site === i &&
        o.kind &&
        o.kind !== 'firewood' && // the house offers its cutting as a task of its own (page/ui2wood)
        !(MOVE_STEPS[o.kind] && (P0move || lyingTiles(hh).has(i))) && // the farmstead task's to fetch, else Carry home's (sim/carryhome)
        !(o.kind === 'raiseStone' && stones.length) && // the house's own act (page/ui2stone)
        !seen.has(jobName(o.kind, o.target)) && // one of a kind; of the mendings, one of each building
        seen.add(jobName(o.kind, o.target)),
    );
  let title,
    aside = '', // beside the title: whose land the tile is (ownerFact)
    build = null, // Build: the camp's build menu, or the yard's open card
    body = ''; // the panel's own rows, above its words
  /** @type {Act[]} */
  const acts = [];
  const facts = [], // the tile's own chips and sentences, all of them under the header's "i"
    say = (k, icon, why, more = {}) => facts.push({ k, icon, n: '', why, ...more });
  const theirs = fi < 0 && mi < 0 && i !== f.house ? othersLand(i, f) : null; // a neighbour's field or meadow
  const camp = campOf(f),
    P0 = planNow(),
    placed = i !== f.house && P0 && P0.tasks.some((t) => t.kind === 'farmstead' && t.site === i);
  if (i === f.house) {
    title = f.name; // the place's name only; its state is in the chips
    if (camp === 'camp')
      say(
        'camp',
        actIcon('sack'),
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
    for (const [icon, words] of ailsNow()) say(`ail-${icon}`, goodIcon(icon), words, { cls: 'v2', label: words });
    say('who', actIcon('me'), `${st.pawns[id].given}: ${Sim.describe(st, id)}.`, { chip: false });
    if (camp === 'camp' && !buildTasked())
      build = act({ tab: 'build' }, actIcon('build'), 'Build', { say: 'The build menu', go: true }); // the camp's main act
    const FV = camp ? null : Sim.farmView(st, f.id, st.player ? st.player.pawn : null);
    facts.unshift(...houseTabs(hh, f, FV, camp, i)); // its people, its farm and its tile, first in the bar (page/ui2anchor)
    const wood = houseWood(camp ? null : Sim.fireView(st, st.player.pawn));
    if (wood.fact) facts.push(wood.fact);
    if (wood.act) acts.push(wood.act);
    say('gauges', goodIcon('grain'), gaugeWords(hh), { chip: false });
    acts.push(
      act({ tab: 'stores' }, goodIcon('grain'), 'Stores', { group: 'look' }),
      act({ tab: 'me' }, actIcon('me'), st.pawns[id].given, { group: 'look' }),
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
  } else if (workView(i, id, hh, f)) {
    // a bridge or a church given (page/ui2work)
    const x = workView(i, id, hh, f);
    title = x.title;
    body += x.body;
    facts.push(...x.facts);
    acts.push(...x.acts);
  } else if (torp) {
    // a farm cleared for a child (page/ui2torp)
    title = torp.title;
    body += torp.body;
    facts.push(...torp.facts);
  } else if (otherFarm(i, f)) {
    // another farm's house: its name, its people, and Give (page/ui2give)
    const g = otherFarm(i, f);
    title = g.name;
    const give = giveView(i, g, id, hh, facts);
    if (give) acts.push(give);
    const to = st.households[g.household],
      other = to.holder !== null ? st.pawns[to.holder].given : 'they',
      borrow = borrowView(i, g.name, id, hh, facts, other);
    if (borrow) acts.push(borrow);
    const lend = lendView(i, g.name, id, hh, facts, other); // Lend (Kim, 14 Dec 2026), beside Borrow
    if (lend) acts.push(lend);
    const animals = keeperAct(i, g, id, hh); // animals placed there, or kept for them (page/ui2keeper)
    if (animals) acts.push(animals);
  } else {
    title = theirs
      ? theirs.title
      : VB['world/biomes'].BIOMES[w.biome[i]].name + (w.river && w.river[i] > 0 ? ' (river)' : ''); // a river runs through it (Kim, 15 Dec)
    if (theirs) body += theirs.body;
    if (!w.water[i]) {
      const own = ownerFact(i, hh, f, !!theirs);
      aside = own.aside;
      facts.push(own.fact);
    }
    if (V.tiles.field === i || V.tiles.meadow === i)
      say(
        'marked',
        `<span class="gap">${goodIcon(V.tiles.field === i ? 'field' : 'meadow')}</span>`,
        V.tiles.field === i ? 'Marked for the next field.' : 'Marked for the next hay meadow.',
      );
    const water = waterLines(i)[0];
    if (water) say('water', goodIcon('water'), `${water}.`, { label: water });
  }
  const lie = lyingTiles(hh).get(i); // what of the household's lies on the tile (page/ui2lying)
  if (lie) say('lying', actIcon('sack'), `${lyingWords(lie)}.`, { label: lyingWords(lie) });
  const P = planNow();
  /** @type {Act[]} */
  const jobActs = [];
  // the work an alert names as its fix first, so that the three shown never leave it out (page/ui2alerts)
  const fixing = new Set(
    alertsNow(hh, f)
      .flatMap(fixesOf)
      .filter((fx) => fx.tile === i && fx.target)
      .map((fx) => fx.target),
  );
  jobs.sort((a, b) => +fixing.has(b.target) - +fixing.has(a.target));
  jobs.slice(0, 3).forEach((o, n) => {
    const inPlan = P && P.tasks.some((t) => t.key === o.target),
      name = jobName(o.kind, o.target),
      group = o.kind === 'mendfacility' ? 'work' : GROUP_OF_TYPE[Sim.KINDS[o.kind].type] || 'more', // its group on the ring (page/ui2place)
      icon = actIcon(KIND_ICON[o.kind] || 'hoe'),
      now = `Do it now: ${name.toLowerCase()}`;
    if (P && !inPlan)
      jobActs.push(
        act({ hud: 'planadd', target: o.target }, icon, name, {
          group,
          say: `${name}: add to the plan`,
          go: !n,
          plan: true,
          recipe: actRecipe(o.kind, {}, Sim.KINDS[o.kind].hours, tripLegs(i, givesLoad(o.kind) ? 1 : 0)),
        }),
      );
    if (o.when === 'now' || !P)
      jobActs.push(
        act(
          { hud: 'job', target: o.target, site: -1, name: P ? now.toLowerCase() : name },
          icon, // its kind's icon, so a Now says what it does (the smith playtest of 12 Dec: Forge stood as an unnamed walking Now)
          P ? 'Now' : name,
          { say: P ? now : name, go: !P && !n, group },
        ),
      );
  });
  const keep = wellAct(i); // the well's Maintain or Rebuild, on the well's own tile (page/ui2well)
  if (keep) acts.push(keep);
  acts.push(...mendActs(hh, i), ...ideaActs(hh, i));
  if (i === f.house) {
    const brew = tripActs('brew', i, facts);
    if (brew) acts.push(brew);
    const cull = cullAct(hh); // the animals that go to slaughter, any time of the year (page/ui2cull)
    if (cull) acts.push(cull);
    const forge = forgeAct(hh); // what the smithy makes for the store (page/ui2forge)
    if (forge) acts.push(forge);
  }
  if (i === f.house) acts.push(...stones); // a stone for the dead (page/ui2stone)
  if (i === f.house && hh.holder === id) {
    const clear = torpAct(hh); // a torp for a grown child of the head (sim/projectmenu heirWhy), the head's project
    if (clear) acts.push(clear);
    if (!campOf(f)) acts.push(...aleAct(id, f, facts)); // an ale evening tonight
  }
  if (i !== f.house) {
    const fell = woodActs(i, f, facts);
    if (fell) acts.push(fell);
    for (const of of ['fish', 'hunt', 'dig', 'stone']) {
      const a = tripActs(of, i, facts);
      if (a) acts.push(a);
    }
    if (hh.holder === id) acts.push(...saltActs(hh, i, facts)); // the far spring (page/ui2salt)
  }
  const here = (V.projects || []).find((p) => p.tile === i) || null; // the project under way on this tile, of several (VB-1651)
  // a free tile the head's own check takes for a field or a meadow: a task there begins it in its turn, beside any other (VB-1651)
  const none = { field: new Set(), meadow: new Set() },
    free = i !== f.house && fi < 0 && mi < 0 && !here && !placed ? farmSites(hh) : none;
  // any tile of grass the farm may mow (Kim, 2 Dec: Make hay on any grass tile): the sim's hay goal takes it as a place of the year
  const K = VB['sim/kinds'],
    grassy = fi < 0 && mi < 0 && i !== f.house && !!K.GOALS.hay.at(st, hh.id, i),
    offer = (c) =>
      (!(c === 'hay' && grassy) && (free.field.has(i) || free.meadow.has(i)) && TILE_CHAINS[c].fresh) ||
      TILE_CHAINS[c].offer;
  // the chains of the ring: each where the sim takes it now (sim/kinds goalWhy, the check a press makes); one that applies to what
  // stands here but is refused now says why behind the tile's "i" (a field lying fallow, or sown)
  const gap = planGapsShown().find((g) => g.tile === i),
    open = RING_CHAINS.filter(
      (c) => P && !P.tasks.some((t) => t.kind === c && t.site === i) && !(c === 'carryhome' && P0move),
    ),
    why = new Map(open.map((c) => [c, K.goalWhy(st, id, c, i)])),
    chains = open
      .filter((c) => why.get(c) === null)
      .sort((a, b) => (ui.goAt && ui.goAt.tile === i ? (b === ui.goAt.chain) - (a === ui.goAt.chain) : 0));
  if (gap)
    say(
      'gap',
      `<span class="gap">${TILE_CHAINS[gap.goal].icon()}</span>`,
      `Nothing in the plan sees to it, and ${fmtDays(gap.days)} ${gap.days === 1 ? 'is' : 'are'} left: ${gap.deadline.what}.`,
      { n: String(Math.max(0, gap.days)), cls: 'v2', label: `Nothing planned: ${fmtDays(gap.days)} left` },
    );
  for (const c of open)
    if (why.get(c) !== null && K.GOALS[c].at(st, hh.id, i))
      say(
        `nochain-${c}`,
        actIcon('no') + TILE_CHAINS[c].icon(),
        `${TILE_CHAINS[c].name}: not now, ${plainWords(why.get(c))}.`,
        {
          chip: false,
        },
      );
  for (const c of chains)
    say(
      `chain-${c}`,
      actIcon('plus') + TILE_CHAINS[c].icon(),
      `${offer(c)}: one task of the plan, ${TILE_CHAINS[c].done}.`,
      {
        chip: false,
      },
    );
  // a chain of the plan first, the tile's main act; then its jobs, then what else it offers
  const fieldCrop = fi >= 0 && !VB['sim/crops'].CROPS[f.fields[fi].crop].fallow ? f.fields[fi].crop : null, // a field's Plant names its crop (Kim, 15 Dec)
    chainActs = chains.map((c, k) =>
      act(
        { hud: 'chain', chain: c },
        c === 'plant' && fieldCrop ? u2CropIcon(fieldCrop) : TILE_CHAINS[c].icon(),
        c === 'plant' && fieldCrop ? `Plant ${fieldCrop}` : TILE_CHAINS[c].short || TILE_CHAINS[c].name,
        {
          group: 'land',
          say: `${offer(c)}: one task of the plan, ${TILE_CHAINS[c].done}`,
          go: !k,
          plan: true,
          recipe: actRecipe(c, {}, chainHours(c, i), tripLegs(i, givesLoad(c) ? 1 : 0)),
        },
      ),
    );
  if (chains.length) for (const a of jobActs) a.go = false;
  acts.unshift(...chainActs, ...jobActs);
  if (here) acts.push(act({ hud: 'drop', id: here.id }, actIcon('no'), 'Give up', { say: 'Give this work up' }));
  if (!w.water[i] && !w.river[i] && i !== f.house)
    acts.push(act({ hud: 'walk' }, actIcon('walk'), 'Walk', { say: 'Walk here', walk: true }));
  // the house's mark tapped while its fire wants seeing to: what mends it, the main act
  const band = ui.band && ui.band.tile === i ? ui.band : null,
    fire = band && band.mark === 'house' && fireWarn() ? fireAct(fireWarn(), f, facts) : null;
  // Build, or what mends the fire, before all else
  for (const first of [build, fire].filter(Boolean)) {
    for (const a of acts) a.go = false;
    acts.unshift(first);
  }
  if (fi < 0) body = bandHTML(band) + body; // a field's pin is said by its own group
  const work = tileWorkSeg(i, hh, !!theirs || !!otherFarm(i, f)); // the work on the tile, whoever's (page/ui2tilework; Kim, 30 Dec 2026)
  body += work;
  const cv = i === f.house ? cullView(hh) : null; // the cull's panel, open from its act (page/ui2cull)
  if (cv) return { ...cv, acts };
  const gv = i === f.house ? forgeView(hh) : null; // the forge's panel, open from its act (page/ui2forge)
  if (gv) return { ...gv, acts };
  const farm = otherFarm(i, f),
    pv = farm ? keeperView(i, farm, hh) : null; // the trade in animals, open from its act (page/ui2keeper)
  if (pv) return { ...pv, acts };
  // the farmstead's tile under its hex tab (page/ui2anchor houseTabs), every other tile's in tabs of its own, first in the bar; none stands
  // open where the panel tells of a field or of work
  return {
    name: title,
    aside,
    body,
    facts: i === f.house ? facts : [...placeTabs(i, fi < 0 && !work && !(theirs && theirs.field)), ...facts],
    acts,
  };
}
// The marks at the farmstead stand in one row on its hex's lower edge (Kim, 22 Dec 2026: a quiet map), the stores in the middle and the
// others by turns to its left and right, so that none lies over the house or takes its tap.
const PIN_STEP = 29; // from one to the next, in pixels at the zoom U2_PANEL_Z
function pinRow(marks, house) {
  marks
    .filter((m) => m.tile === house && m.id !== 'house')
    .forEach((m, k) => {
      m.off = [(k % 2 ? 1 : -1) * PIN_STEP * (1 + (k >> 1)), 27];
    });
}
function landMarks(id, hh, f) {
  notesTick();
  if (ui.crops) return cropMarks();
  if (ui.who) return whoMarks();
  if (ui.herd) return herdMarks();
  if (!needsRead('marks')) return;
  const O = Sim.supplyOutlook(st, hh.id),
    V = Sim.headView(st, hh.id),
    open = VB['sim/projects'].openOf(st, hh.id),
    site = open && Number.isInteger(open.place) ? open.place : -1,
    plan =
      ailsNow().length +
      JSON.stringify(planGapsShown()) +
      Sim.controlOf(st, st.player.pawn)
        .queue.map((q) => q.target)
        .join() +
      JSON.stringify((planNow() || {}).tasks || 0),
    key = [
      Math.floor(st.t),
      ui.at,
      ui.place,
      ui.msg ? ui.msg.text : '',
      ui.tab,
      plan,
      site,
      JSON.stringify(V.projects || 0),
      V.tiles.field,
      torpPlans(hh)
        .map((p) => `${p.id}${torpDone(p)}${p.granted}`)
        .join(),
      V.tiles.meadow,
      JSON.stringify(ui.panel || 0),
      JSON.stringify(ui.cull || 0),
      JSON.stringify(ui.forge || 0),
      JSON.stringify(ui.keeper || 0),
      ui.ainfo,
      ui.dinfo,
      ui.planOff ? 'off' : 'on', // the plan's pins follow the plan strip's button (Kim, 14 Dec)
      ui.lpop || '',
      ui.lfield || '', // the field picked in a crop's bar (page/ui2crop)
      ui.badge || '',
      ui.cinfo || '', // the yield's reckoning in a crop mark's panel
      ui.lanePins ? [...ui.lanePins.map.values()].map((p) => Math.round(p.frac * 100)).join() : '', // the pins' progress rings
      overlayOn ? overlayOn.id : '',
      wantMarksKey(),
      isleMarksKey(),
      lyingKey(hh),
      workKey(ui.at),
      groupLevel(),
      JSON.stringify(alertsNow(hh, f).map((x) => [x.level, x.fix])),
      occOn()
        .map((o) => o.id)
        .join(),
    ].join('|');
  if (!needsDraw('marks', key)) return;
  const marks = [];
  f.fields.forEach((fd, k) => {
    const [icon, n, press, why] = fieldPin(fd);
    if (fd.tile !== ui.at)
      marks.push({
        id: `f${k}`,
        tile: fd.tile,
        cls: `u2-round ${toneCls(press)}`,
        html: roundIcon(icon, Number.isFinite(n) ? fmtDays(n, 'icon') : n),
        why,
        note: press && { icon, name: fieldName(fd), n: Number.isFinite(n) ? fmtDays(n, 'icon') : n, press },
        badge: Number.isFinite(n)
          ? {
              title: cap(fd.crop),
              lines: [
                [
                  icon,
                  fd.stage === 'sown' || fd.stage === 'growing' ? 'Ripe in' : 'Sowing left',
                  fmtDays(n, 'icon'),
                  'sum',
                ],
              ],
              say: `${why} ${BADGE_DAYS}`,
            }
          : null,
      });
  });
  // a torp finished and empty: a house of the household's no one lives in, gold where the one it was built for has gone elsewhere
  const unused = new Set(VB['sim/torpgrant'].unusedTorps(st, hh).map((x) => x.plan));
  for (const p of torpPlans(hh))
    if (torpDone(p) && p.granted === undefined && torpHouse(p) !== ui.at) {
      const press = unused.has(p.id) ? 1 : 0,
        why = press ? 'An unused house: let it or give it away' : 'A new farm, finished and empty';
      marks.push({
        id: `torp${p.id}`,
        tile: torpHouse(p),
        cls: `u2-round ${toneCls(press)}`,
        html: roundIcon(goodIcon('torp'), press ? '!' : ''),
        why,
        note: press && { icon: goodIcon('torp'), name: 'Unused house', n: '!', press },
      });
    }
  for (const p of V.projects || [])
    if (p.tile >= 0 && p.tile !== ui.at && !marks.some((m) => m.id === `torp${p.id}`))
      marks.push({
        id: `site${p.id}`,
        tile: p.tile,
        cls: 'u2-round work',
        html: roundIcon(actIcon(KIND_ICON[p.step] || 'build')),
        note: { icon: actIcon(KIND_ICON[p.step] || 'build'), name: kindName(p.step), n: '', press: 0 },
        why: `Work under way here: ${kindName(p.step).toLowerCase()}. The mark is its tool.`,
      });
  for (const what of ['field', 'meadow'])
    if (V.tiles[what] >= 0 && V.tiles[what] !== site && V.tiles[what] !== ui.at)
      marks.push({
        id: `next${what}`,
        tile: V.tiles[what],
        cls: 'u2-round next',
        html: roundIcon(goodIcon(what)),
        why: `Marked for the next ${what === 'field' ? 'field' : 'hay meadow'}: nothing is begun here yet.`,
      });
  // the plan's pins: each queued job at its tile, its place in the queue at one shoulder and the days until it is done at the other;
  // a tile shows one pin, the plan's before the field's. Shown while the plan strip is (Kim, 14 Dec: "the plan as shown in the landscape
  // should be easily toggleable; show it when the plan is shown"), put away with it by its button; a tap opens the task's panel in the strip.
  const A = agendaNow(),
    planned = new Map();
  const P = planNow(),
    list = ui.planOff
      ? []
      : P && P.tasks.length
        ? P.tasks.map((t) => ({ ...t, e: taskEntry(A, t) }))
        : A
          ? A.queue.map((e) => ({ ...e, e }))
          : [];
  // a task's share done, as the plan strip's pin of it holds it (page/ui2pins): a green ring round the pin (Kim, 14 Dec)
  // (a field in parts, sim/parts: of all of them, by their patches)
  const done = (t) => {
    const of = t.part === undefined ? [t] : list.filter((x) => x.part !== undefined && x.site === t.site),
      frac = (x) => ui.lanePins?.map.get(lanePinId(x))?.frac ?? 0,
      n = (x) => x.n ?? 1;
    return of.reduce((k, x) => k + frac(x) * n(x), 0) / of.reduce((k, x) => k + n(x), 0);
  };
  // the pin of the task whose panel is open in the strip is ringed as its bar is
  // (a crop's bar: of each of its fields, or the one picked in its card, page/ui2crop)
  const card = ui.lpop ? LANE_POPS[ui.lpop] : null,
    ringed = !card ? [] : card.fields ? lanePicked(card).map((x) => x.i) : [card.i],
    sel = (k) => (ringed.includes(k) ? ' sel' : '');
  list.forEach((t, k) => {
    if (t.site < 0 || !t.kind || planned.has(t.site) || t.site === ui.at) return;
    const days = t.e && Number.isFinite(t.e.ends) ? daysTo(t.e.ends) : '',
      v = (t.e && entryVerdict(t.e)) || '';
    // a field's sowing planned (Kim): the gap's red pin turns gold, its badge still the days left to sow, until it is sown
    const sowing = t.kind === 'plant' && f.fields.some((x) => x.tile === t.site && x.stage === 'stubble'),
      d = sowing && laneDeadline(t.e);
    if (d) {
      const left = daysTo(d.t);
      planned.set(t.site, {
        why: `${kindName(t.kind)} is number ${k + 1} in the plan; ${fmtDays(left)} left to sow (the round number).`,
        id: `q${t.site}`,
        tile: t.site,
        task: P && P.tasks.length ? k : undefined,
        cls: `u2-round plan ${v === 'late' ? 'v2' : 'v1'}${sel(k)}`,
        html: progRing(done(t)) + roundIcon(taskIcon(t), fmtDays(left, 'icon')), // the ring under the badge
        note: { icon: taskIcon(t), name: kindName(t.kind), n: fmtDays(left, 'icon'), press: v === 'late' ? 2 : 1 },
        badge: {
          title: kindName(t.kind),
          lines: [[actIcon('sow'), 'Left to sow', fmtDays(left, 'icon'), v === 'late' ? 'sum v2' : 'sum v1']],
          say: `The number is the days left of the sowing: ${d.what}. ${BADGE_DAYS}`,
        },
      });
      return;
    }
    planned.set(t.site, {
      why:
        `${kindName(t.kind)} is number ${k + 1} in the plan; the green ring is its share done.` +
        (days === '' ? '' : ` It is done in about ${fmtDays(days)} (the round number).`) +
        (v ? ` It is ${v === 'late' ? 'too late' : v} for what it must be ready for.` : ''),
      id: `q${t.site}`,
      tile: t.site,
      task: P && P.tasks.length ? k : undefined,
      cls: `u2-round plan ${toneCls(t.e && VERDICT_TONE[entryVerdict(t.e)])}${sel(k)}`,
      html: progRing(done(t)) + roundIcon(taskIcon(t), days === '' ? '' : fmtDays(days, 'icon')),
      note: {
        icon: taskIcon(t),
        name: kindName(t.kind),
        n: days === '' ? '' : fmtDays(days, 'icon'),
        press: (t.e && VERDICT_TONE[entryVerdict(t.e)]) || 0,
      },
      badge: days === '' ? null : { title: kindName(t.kind), ...taskBadge(t, days) },
    });
  });
  // a window that presses with nothing in the plan for it: a red pin with the days left, before the field's own
  for (const g of planGapsShown())
    if (!planned.has(g.tile) && g.tile !== ui.at)
      planned.set(g.tile, {
        id: `gap${g.tile}`,
        tile: g.tile,
        cls: 'u2-round v1 gap', // a warning's gold, as its alert in the top bar (page/ui2alerts)
        html: roundIcon(TILE_CHAINS[g.goal].icon(), fmtDays(g.days, 'icon')),
        note: {
          icon: TILE_CHAINS[g.goal].icon(),
          name: TILE_CHAINS[g.goal].label || 'Not in the plan',
          n: fmtDays(g.days, 'icon'),
          press: 1,
        },
        why: `Pressing, and nothing in the plan sees to it: ${fmtDays(g.days)} left (the number) until ${g.deadline.what}.`,
        badge: {
          title: TILE_CHAINS[g.goal].label || 'Not in the plan',
          lines: [[actIcon('wait'), 'Left', fmtDays(g.days, 'icon'), 'sum v1']],
          say: `The number is the days left until ${g.deadline.what}, and nothing in the plan sees to it. ${BADGE_DAYS}`,
        },
      });
  for (let k = marks.length - 1; k >= 0; k--) if (planned.has(marks[k].tile)) marks.splice(k, 1);
  marks.push(...planned.values());
  const F = fireWarn(),
    FV = campOf(f) ? null : Sim.farmView(st, f.id, st.player ? st.player.pawn : null);
  marks.push(...fixPins(alertsNow(hh, f), new Set([f.house, ...marks.map((m) => m.tile)]))); // where an alert's fix is: its level's "!" (Kim, 2 Dec)
  const mv = movingFact(hh, f);
  if (mv && mv.tile !== ui.at)
    marks.push({
      id: 'landing',
      tile: mv.tile,
      cls: `u2-round landing${mv.frost && mv.lying ? ' v1' : ''}`,
      html: roundIcon(actIcon('sack'), mv.frost && mv.lying ? fmtDays(daysTo(mv.frost.t), 'icon') : ''),
      note: {
        icon: actIcon('sack'),
        name: 'Left at the landing',
        n: mv.frost && mv.lying ? fmtDays(daysTo(mv.frost.t), 'icon') : '',
        press: mv.frost && mv.lying ? 1 : 0,
      },
      why:
        `Left at the landing: ${mv.parts.join(', ')}. The farmstead task fetches it all.` +
        (mv.frost && mv.lying
          ? ` What still lies here at the frost is lost: ${fmtDays(daysTo(mv.frost.t))} left (the number).`
          : ''),
    });
  if (O && f.house !== ui.at)
    marks.push({
      why: F ? fireWords(F) : '',
      id: 'house',
      tile: f.house,
      cls: 'u2-gauges u2-store',
      off: [0, 14], // on the lower edge of the farmstead's hex (Kim, 1 Dec: the stores minimised by default)
      world: true, // a set size on the landscape, as the panel it opens (Kim)
      // one storehouse icon, ringed in the worst store's verdict, a "!" for the fire or an ail; the stores unfold from it
      html: (() => {
        const tones = STORE_GOODS.map(({ k }) => (O[k].state === 'none' ? '' : anchorTone(O[k]))),
          worst = ['v2', 'v1', 'v0'].find((t) => tones.includes(t)) || 'none',
          warn = !!F || ailsNow().length > 0;
        return `<i class="${worst}">${actIcon('storehouse')}${warn ? '<b>!</b>' : ''}</i>`;
      })(),
    });
  pinRow(marks, f.house);
  marks.push(...lyingPins(hh, mv ? mv.tile : -1)); // the household's things on the ground (page/ui2lying)
  marks.push(...marketPins()); // the gatherings ahead (page/ui2market)
  marks.push(...wantPins()); // the Wanted lens's villages and houses (page/ui2want)
  marks.push(...islePins()); // the Villages lens's discs, and what its lines carry (page/ui2isles)
  marks.push(...occPins()); // a gathering's event mark, over its people (page/ui2occ)
  marks.push(...notePins(marks)); // zoomed out, what stands on the tiles by group (page/ui2notes)
  // a mark that lies `still` takes no tap: the land under it does
  const taps = marks.filter((m) => !m.still);
  ui.pins = taps.map(({ id: mark, tile, cls, html, why, says, task, badge }) => ({
    mark,
    tile,
    cls,
    html,
    why: why || '',
    says, // its words stand open on its tile's card
    task,
    badge: badge || null,
  }));
  const bp = ui.badge ? marks.find((m) => m.id === ui.badge && m.badge) : null;
  if (bp) marks.push(badgeMark(bp));
  else ui.badge = null;
  const panel = anchorMark(hh, f);
  if (panel) marks.push(panel);
  // the labels of the Yield overlay (page/yields) and the House sites overlay (page/sitescore), under the pins; on a tile with a pin
  // near its middle, its own or one of the row under the house, below the pin
  const pinned = new Set(
    marks
      .filter((m) => !m.anchor)
      .map(({ tile, off }) =>
        off ? Grid.hexAt(w, w.hx[tile] + off[0] / U2_PANEL_Z, w.hy[tile] + off[1] / U2_PANEL_Z) : tile,
      ),
  );
  marks.unshift(
    ...[...yieldMarks(f), ...hsSiteMarks(f), ...suitMarks()].map((m) =>
      m.cls === 'u2-ylab' && pinned.has(m.tile) ? { ...m, off: [0, 18] } : m,
    ),
  );
  if (ui.at >= 0) marks.push(...placeMarks(placeView(ui.at, id, hh, f), ui.at));
  u2Marks(marks);
}
// Whether screen point (sx, sy) lies among the open ring's acts: within 10 px of the box round its buttons.
function ringNear(sx, sy) {
  const a = u2Anchor.get(`ring-${ui.at}`),
    bs = a ? [...a.el.querySelectorAll('button')].map((b) => b.getBoundingClientRect()).filter((r) => r.width > 0) : [];
  if (!bs.length) return false;
  const m = 10;
  return (
    sx >= Math.min(...bs.map((r) => r.left)) - m &&
    sx <= Math.max(...bs.map((r) => r.right)) + m &&
    sy >= Math.min(...bs.map((r) => r.top)) - m &&
    sy <= Math.max(...bs.map((r) => r.bottom)) + m
  );
}
// A tap on a plan task's pin (Kim, 14 Dec): the task's panel unfolds in the plan strip, at its bar on the lane it is drawn on (the
// played pawn's or the unassigned row first, else the first member's it is given to), the strip scrolled to the bar if need be; a second
// tap shuts it. The map stays where it is (Kim: it moves only on a drag or a zoom), and the tile's callout is not opened: a tap on the
// tile beside the pin opens that. false when the strip shows no bar of it.
function planPinTap(i) {
  const bars = u2.ahead.hidden ? [] : [...u2.ahead.querySelectorAll(`.u2-lbar.mine[data-is~="${i}"]`)];
  if (!bars.length) return false;
  const key = bars[0].dataset.lp,
    f = (LANE_POPS[key].fields || []).find((x) => x.i === i) || null, // in a crop's bar: that field of it (page/ui2crop)
    shut = ui.lpop === key && (!f || ui.lfield === f.id);
  ui.lpop = shut ? null : key;
  ui.lfield = f && !shut ? f.id : null;
  ui.lstep = ui.ledit = ui.pc = null;
  ui.aheadHTML = '';
  if (ui.lpop) bars[0].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  redraw('plan', 'marks');
  return true;
}
// What is open on the map (a tile's callout and ring, or an anchored panel) shut, as by a tap beside it.
function closePlace() {
  ui.at = -1;
  ui.badge = null;
  ui.panel = ui.band = null;
  ui.cinfo = ui.ainfo = ui.ring = ui.ract = ui.carryOpen = ui.rcalc = ui.cull = ui.forge = ui.keeper = ui.rk = null;
  ui.tapAt = performance.now();
  ui.msg = null;
  redraw('marks');
  sel = -1;
  hoverDirty = true;
}
// Whether screen point (sx, sy) is on the badge of pin p (its number at the shoulder), a few pixels round it counted.
function onBadge(p, sx, sy) {
  const a = u2Anchor.get(p.mark),
    b = a && a.el.querySelector('b'),
    r = b && b.getBoundingClientRect();
  return !!r && r.width > 0 && sx >= r.left - 4 && sx <= r.right + 4 && sy >= r.top - 4 && sy <= r.bottom + 4;
}
// A tap on the map, in play: the tile's callout opens at it; while one is open (or a panel), any tap shuts it first.
function mapTap(sx, sy) {
  const { id, f } = playedHouse();
  if (id < 0 || !f) return false;
  if (ui.tpick) return trayTap(loc(...toWorld(sx, sy), [0, 0])); // the build menu's card is open
  if (projPicking()) return projTap(loc(...toWorld(sx, sy), [0, 0])); // a place for work being added
  if (ui.crops && ui.yinfo === null) return cropTap(loc(...toWorld(sx, sy), [0, 0])); // the crop planning mode
  if (ui.who && ui.yinfo === null) return whoTap(loc(...toWorld(sx, sy), [0, 0])); // who goes where
  if (ui.herd && ui.yinfo === null) return herdTap(loc(...toWorld(sx, sy), [0, 0])); // the animals'
  // an alert's bubble or the season's open: a tap on the land shuts it, with the tile or panel under it, and opens nothing else (Kim, 30 Dec
  // 2026: the bubble stayed until its own mark was tapped again)
  if (ui.yinfo !== null) {
    ui.yinfo = null;
    closePlace();
    redraw('year');
    return true;
  }
  // a mark under the finger is its tile's (it stands above the tile, often over another): its callout opens with the mark's words
  // the pin whose box (its badges with it, which stand out over its rim) holds the finger, the nearest by its centre where pins overlap
  // (Kim, 15 Dec: the badge of a pin, and a pin beside the farmstead, did not take the tap)
  let pin = null,
    best = Infinity;
  for (const p of ui.pins || []) {
    const a = u2Anchor.get(p.mark);
    if (!a) continue;
    const r = a.el.getBoundingClientRect();
    if (!r.width) continue;
    const boxes = [r, ...[...a.el.querySelectorAll('b, s')].map((c) => c.getBoundingClientRect())].filter(
        (q) => q.width,
      ),
      within = (m) => boxes.some((q) => sx >= q.left - m && sx <= q.right + m && sy >= q.top - m && sy <= q.bottom + m);
    if (!within(6)) continue;
    // right on the pin or its badge before a near miss of another
    const d = Math.hypot(sx - (r.left + r.right) / 2, sy - (r.top + r.bottom) / 2) + (within(0) ? 0 : 1000);
    if (d < best) [pin, best] = [p, d];
  }
  // among the open ring's acts, a mark under the ring is not tapped (the playtest of 30 Nov: a near miss on the ring opened the stores
  // gauge under it); the tile under the finger is
  if (pin && ui.at >= 0 && pin.tile !== ui.at && ringNear(sx, sy)) pin = null;
  // a tile or a panel open: the tap shuts it and opens nothing else (Kim, 15 Dec: another tile first deselects the current one)
  if (ui.at >= 0 || ui.panel || ui.badge) {
    closePlace();
    return true;
  }
  // a tap on a pin's badge unfolds what its number is, above the pin (Kim, 15 Dec)
  if (pin && pin.badge && onBadge(pin, sx, sy)) {
    ui.badge = pin.mark;
    ui.tapAt = performance.now();
    redraw('marks');
    return true;
  }
  if (pin && pin.task !== undefined && planPinTap(pin.task)) return true;
  const at = pin ? pin.tile : loc(...toWorld(sx, sy), [0, 0]),
    i = pin ? at : VB['world/yards'].homeTile(w, at); // a court is its farm's yard
  if (ui.bmode && !torpPlotView(i, playedHouse().hh)) return trayHex(i); // what can be built there (page/ui2tray)
  if (anchorTap(pin, at, f)) return true; // the stores, the farmstead or a green: a panel unfolds there (page/ui2anchor)
  ui.at = (i === ui.at && !pin) || i < 0 ? -1 : i;
  ui.band = pin && ui.at >= 0 ? pin : null;
  ui.cinfo = ui.ring = ui.ract = ui.carryOpen = ui.rcalc = ui.cull = ui.forge = ui.keeper = ui.rk = null;
  ui.tapAt = performance.now();
  ui.pop = ui.at >= 0 ? { t: ui.tapAt, k: 'tile' } : null;
  ui.msg = null;
  redraw('marks');
  sel = ui.at;
  hoverDirty = true;
  return true;
}
// The act Ale evening at the house of the played head (Kim, 25 Dec 2026): the house opened tonight on a spare barrel, for those of the
// villages near who wish to come. Its first tap shows the barrel it takes and what to expect of it (Kim, 26 Dec 2026): the guests, the
// goodwill they would owe and the standing, each a chip of the house with its words behind a tap; its second calls it. While it may
// not be called the act is dimmed and a tap says why (sim/venues aleView). Once called, a chip of the house says how many said yes.
function aleAct(id, f, facts) {
  const guests = Sim.aleGuests(st, f.id);
  if (guests !== null) {
    const words = `Ale evening tonight: ${plural(guests, 'guest')} said yes`;
    facts.push({ k: 'aletonight', icon: goodIcon('ale'), n: String(guests), label: words, why: `${words}.` });
    return [];
  }
  const V = Sim.aleView(st, id),
    X = V.expect,
    some = (n) => `~${Math.max(1, Math.round(n))}`;
  if (X && ui.ract === 'aleevening:') facts.push(...aleExpect(X));
  const a = act({ hud: 'aleevening' }, goodIcon('ale'), 'Ale evening', {
    group: 'home',
    say: V.why
      ? `${cap(plainWords(V.why))}.`
      : 'Open the house tonight on a barrel of ale: the neighbours who wish to come do',
    dim: !!V.why,
    recipe: !X
      ? null
      : {
          needs: [{ icon: goodIcon('ale'), n: 1 }],
          gives: [
            { icon: goodIcon('people'), n: X.asked ? some(X.guests) : 0 },
            { icon: traitIcon('generosity'), n: X.asked ? some(X.goodwill) : 0 },
            ...(X.asked ? [{ icon: goodIcon('standing'), n: some(100 * X.status) }] : []),
          ],
        },
  });
  return [a];
}
// What to expect of an ale evening, a chip each with its words: X is sim/venues aleView's `expect`.
function aleExpect(X) {
  const { BREW, YEAR_DAYS } = VB['sim/rules'],
    each = Math.round(1 / (100 * BREW.standing)), // the guests it takes for one of standing
    M = VB['sim/ties'].SOCIAL.memories.ale,
    n = Math.max(1, Math.round(X.guests));
  if (!X.asked)
    return [
      {
        k: 'alewho',
        icon: goodIcon('people'),
        n: '0',
        cls: 'v1',
        label: 'Guests',
        why: 'Nobody near enough is free to come.',
      },
    ];
  return [
    {
      k: 'alewho',
      icon: goodIcon('people'),
      n: `~${n}`,
      cls: X.nobody >= 0.25 ? 'v1' : '',
      label: 'Guests to expect',
      why:
        `About ${n} of ${plural(X.asked, 'neighbour')} may come. ` +
        `The chance that nobody does is ${Math.round(100 * X.nobody)}%; the ale is then kept.`,
    },
    {
      k: 'alelike',
      icon: traitIcon('generosity'),
      n: `~${Math.max(1, Math.round(X.goodwill))}`,
      label: 'Goodwill to expect',
      why:
        `Their households owe you about ${plural(Math.max(1, Math.round(X.goodwill)), 'ration')} of goodwill, and each guest thinks ` +
        `better of you: +${Math.round(100 * M.v)}, up to +${Math.round(100 * M.cap)}, fading over ${M.days / YEAR_DAYS} years.`,
    },
    {
      k: 'alestand',
      icon: goodIcon('standing'),
      n: `~${Math.max(1, Math.round(100 * X.status))}`,
      label: 'Standing to expect',
      why: `Your standing rises by 1 for every ${each} guests who come, for ${BREW.years} years.`,
    },
    ...(X.treasures > 0
      ? [
          {
            k: 'alehang',
            icon: goodIcon('hanging'),
            n: `+${Math.max(1, Math.round(100 * X.treasures))}`,
            label: 'Your hangings',
            why: `Your hangings are up for the guests: each thinks about ${Math.max(1, Math.round(100 * X.treasures))} better of you for them.`,
          },
        ]
      : []),
  ];
}
// The act New farm at the house of the played head (tenant playtest, Kim 21 Dec 2026), while a child at home may have a farm cleared: the
// choosing of its place on the map, as the build mode's button (page/ui2torp; Kim, 27 Dec 2026).
function torpAct(hh) {
  const kid = kidsHome(hh.holder).find((k) => kidSiteWhy(hh, k) === null);
  return kid === undefined
    ? null
    : act({ hud: 'torpsite', pawn: kid }, goodIcon('torp'), 'New farm', {
        group: 'home',
        say: `Choose a farm site for ${st.pawns[kid].given}`,
      });
}
