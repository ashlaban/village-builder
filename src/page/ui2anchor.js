// @sys page/ui2anchor: info panels anchored in the world (Kim), unfolded from the stores, the farmstead or a green
// ======== panels anchored in the world ========
// The first step towards panels that live on the map rather than in sheets (Kim: sheets are not the main way to convey info).
// ui.panel = {kind: 'stores' | 'farm' | 'green' | 'occ' | 'hall' | 'crop' | 'note',
// tile, over (the id of the mark it unfolds from, or null: from the hex itself), id
// (the village's, for a green), down (it hangs under its mark), sided (its side is chosen: page/ui2 panelSide)},
// or null. Page state only, never saved. Its contents are icons with a number; each chip's words are a
// tap on it away (slot ui.ainfo, page/ui2land factChips). page/ui2 u2Place puts it above its anchor, unclamped: it moves with the map
// and leaves the screen with its anchor.
// What a tap on the map opens here, or null: the stores' gauges (a mark), a field's crop mark, the farmstead's hex,
// a village green's hex.
/** @returns {typeof ui.panel} */
function anchorTarget(pin, i, f) {
  if (ui.bmode) return null; // in the build mode a tap on the farmstead opens its construction ring (page/ui2bmode)
  if (pin && pin.mark === 'house') return { kind: 'stores', tile: f.house, over: 'house', down: true }; // under the gauges, off the farmstead (Kim)
  // a field's crop mark: the crop, where the field is in its rotation, and its crop to set (Kim, 15 Dec)
  if (pin && /^f\d+$/.test(pin.mark)) return { kind: 'crop', tile: pin.tile, over: pin.mark, id: +pin.mark.slice(1) };
  if (pin && pin.mark.startsWith('occ')) return { kind: 'occ', tile: pin.tile, over: pin.mark, id: +pin.mark.slice(3) }; // a gathering's mark (page/ui2occ)
  if (pin && pin.mark.startsWith('mkt'))
    return { kind: 'market', tile: pin.tile, over: pin.mark, id: +pin.mark.slice(3) }; // page/ui2market
  if (pin && pin.mark.startsWith('note')) return { kind: 'note', tile: pin.tile, over: pin.mark }; // page/ui2notes
  if (pin && pin.mark.startsWith('want')) return { kind: 'want', tile: pin.tile, over: pin.mark }; // page/ui2want
  if (pin && pin.mark.startsWith('isle'))
    return { kind: 'isle', tile: pin.tile, over: pin.mark, id: +pin.mark.slice(4) }; // page/ui2isles
  if (pin) return null; // another mark: its tile's callout, as before
  // the farmstead's hex: its place panel and act ring (page/ui2land placeView), with the farm's chips (Kim, 2 Dec: one panel, not two)
  if (i === f.house) return null;
  // the hex its great house is being raised on: how far it is (a construction of its own; Kim, 27 Dec 2026)
  if (i === f.court && !ui.place && anchorHall(f)) return { kind: 'hall', tile: i, over: null };
  const v = st.villages.find((x) => x.green && x.center === i);
  return v ? { kind: 'green', tile: i, over: null, id: v.id } : null;
}
// A tap on the map, before the callout's (page/ui2land mapTap): true when it was the panels' (one opened, switched or shut).
function anchorTap(pin, i, f) {
  const t = anchorTarget(pin, i, f),
    cur = ui.panel;
  if (!t && !cur) return false;
  ui.panel = !t || (cur && cur.kind === t.kind && cur.tile === t.tile) ? null : t; // the same again, or elsewhere: shut
  ui.ainfo = null;
  if (ui.panel && ui.panel.kind === 'market') {
    ui.ainfo = 'want'; // its first tab open
    ui.sell.fit = performance.now(); // its lists as long as there is room for (page/ui2sell sellFit)
  }
  ui.at = -1; // one thing open on the map at a time
  ui.band = null;
  ui.tapAt = performance.now();
  redraw('marks');
  return true;
}
// The panel as a mark for u2Marks (page/ui2land landMarks), or null.
// ---- the one frame of a panel (an anchored one, a tile's, the portrait's) ----
/**
 * A panel's inside: its header (the title, and `aside` beside it), and its chips with the words a tapped chip unfolds, by its origin
 * (Kim: chips at the bottom): a panel above its anchor grows upward, so its `body`, the words and a refusal (`msg`) go above the
 * chips and the chip stays under the finger; one below it (`down`) keeps the chips at the top. `words` replaces the chips' words (a
 * list a chip opens). The panel closes by a tap on what it unfolded from: no close button.
 * @param {{title: string, aside?: string, body?: string, facts?: object[], slot?: string, words?: string, msg?: string,
 *   down?: boolean}} P
 * @returns {string} HTML
 */
function panelInner({ title, aside = '', body = '', facts = [], slot = 'cinfo', words, msg = '', down = false }) {
  const chips = facts.some((x) => x.chip !== false) ? `<div class="u2-facts">${factChips(facts, slot)}</div>` : '',
    said = words === undefined ? factWords(facts, slot) : words;
  return (
    `<header><h2>${esc(title)}</h2>${aside}</header>` + (down ? chips + said + body + msg : body + said + msg + chips)
  );
}
// The same inside in its frame (`cls`: the frame's own classes beside u2-abody).
const panelHTML = (P, cls = '') =>
  `<div class="u2-abody${P.down ? ' down' : ''}${cls ? ` ${cls}` : ''}">${panelInner(P)}</div>`;
/**
 * A reckoning, a panel of its own unfolded down from the number it explains: lines of an icon, a label and a value, the sum lines
 * marked by their class ('sum', 'sum v2': short).
 * @param {[string, string, string, string?][]} lines [icon, label, value, class]
 * @returns {string} HTML
 */
const reckonHTML = (lines) =>
  '<div class="u2-abody down u2-arecp"><div class="u2-arecs">' +
  lines
    .map(([icon, label, v, cls = '']) => `<div class="${cls}"><span>${icon}${label}</span><b>${v}</b></div>`)
    .join('') +
  '</div></div>';
function anchorMark(hh, f) {
  const P = ui.panel;
  if (!P) return null;
  const body =
    P.kind === 'stores'
      ? anchorStores(hh)
      : P.kind === 'farm'
        ? anchorFarm(hh, f)
        : P.kind === 'occ'
          ? anchorOcc(P.id)
          : P.kind === 'crop'
            ? anchorCrop(f, P.id)
            : P.kind === 'hall'
              ? anchorHall(f)
              : P.kind === 'market'
                ? anchorMarket(P.id)
                : P.kind === 'want'
                  ? anchorWant(P.over, P.id)
                  : P.kind === 'isle'
                    ? anchorIsle(P.id)
                    : P.kind === 'note'
                      ? anchorNotes(P.over)
                      : anchorGreen(st.villages[P.id]);
  if (!body) {
    ui.panel = null;
    return null;
  }
  const listed = (body.facts || []).find((x) => x.list && x.k === ui.ainfo); // a chip whose tap opens a list, not a sentence
  const html = body.html
    ? panelHTML({ title: body.title, body: body.html, down: P.down, words: '' })
    : panelHTML({
        title: body.title,
        aside: body.aside,
        facts: body.facts || [],
        slot: 'ainfo',
        words: listed ? listed.list : undefined,
        body: body.extra || '',
        down: P.down,
      });
  return {
    id: `panel-${P.kind}-${P.tile}`,
    tile: P.tile,
    cls: `u2-anch ${P.kind}${P.down ? ' down' : ''}`,
    anchor: { over: P.over, down: !!P.down },
    panel: true,
    html,
  };
}
// The great house while it is being raised, on its own hex: its stages, the work left and the hired hands; null once it stands
function anchorHall(f) {
  const V = Sim.farmView(st, f.id, st.player ? st.player.pawn : null),
    x = V && V.building && V.building.what === 'hall' && yardEntries(V).find((e) => e.what === 'hall');
  if (!x) return null;
  const { hh } = playedHouse(),
    left = yardHours(x);
  return {
    title: 'Great house',
    facts: [
      {
        k: 'left',
        icon: actIcon('build'),
        n: fmtWork(left, 'short'),
        cls: 'v1',
        label: 'Work left',
        why: `Being built: ${kindName(V.building.step).toLowerCase()} now, about ${fmtWork(left)} of work left.`,
      },
      ...hireFact(x, 'h-'),
      ...ironFact(x, 'h-'),
    ],
    extra: yardBar(x) + (hh.holder === played() ? `<div class="u2-facts">${hireSwitch()}${ironSwitch()}</div>` : ''),
  };
}
// A field's crop mark's panel: the field's rows as on its tile's panel (page/ui2place placeField: its crop, set there, its work, rotation,
// ripening and yield); null once the field is gone.
function anchorCrop(f, k) {
  const fd = f.fields[k];
  return fd ? { title: fieldName(fd), facts: [], extra: placeField(fd) } : null;
}
// The household's stores, one table for every view of them (the stores panel, the house's words): the good's key in Sim.supplyOutlook,
// its icon, its name, its unit's icon (Kim: units as small icons) and the unit's name for the screen reader and the words.
const STORE_GOODS = [
  { k: 'food', icon: 'grain', name: 'Food', unitIcon: () => goodIcon('meals'), unit: 'rations' },
  // a load is one unit (Kim, 14 Dec 2026); a trip home brings Sim.ECON.woodPerTrip
  { k: 'fuel', icon: 'wood', name: 'Firewood', unitIcon: () => goodIcon('wood'), unit: 'loads' },
  { k: 'hay', icon: 'hay', name: 'Hay', unitIcon: () => goodIcon('cart'), unit: 'loads' },
];
// The year's four seasons as one icon: a wheel in quarters, the unit a store's chip counts in.
const SEASONS_ICON =
  '<svg class="u2-seasons" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8">' +
  '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17M3.5 12h17"/><path d="M12 3.5A8.5 8.5 0 0 1 20.5 12H12z" fill="currentColor" stroke="none"/></svg>';
// The outlook of household hh the page shows its stores by (Sim.supplyOutlook), its firewood, planned by hand, by the day the Projects panel
// has it run out (sim/projectgoods: the loads come home when their work is done), so that the two never disagree.
function storeOutlook(hh) {
  const O = Sim.supplyOutlook(st, hh.id),
    { hh: mine, f } = playedHouse(),
    v = O && mine === hh ? bondeNow(f) : null;
  if (v) {
    const { out } = v.goods.fuel;
    O.fuel.with = out === null ? 4 : Math.min(3.99, anchorGone(O) + (out - st.t) / (Sim.SEASON_DAYS * Sim.DAY));
  }
  return O;
}
// One store read as seasons from today with what the plan brings (`ahead`), its verdict's colour and its words, the store alone among them.
function storeReading(O, s) {
  // hay's reading is its stall's season and the share of the stall's need met (sim/outlook), read here as seasons like the rest
  const ahead = anchorAhead(O, s),
    lasts = (x) => (x >= 4 ? 'a year or more' : `${anchorSeasons(x)} ${x === 1 ? 'season' : 'seasons'}`),
    alone = s.own >= 4 ? 4 : Math.max(0, s.own - anchorGone(O)),
    words = `Lasts ${lasts(ahead)}${lasts(alone) === lasts(ahead) ? '' : ` with the plan; ${lasts(alone)} on the store alone`}`;
  return { ahead, tone: anchorTone(O, s), words };
}
const storeSeasons = (r) => `<b>${anchorSeasons(r.ahead)}</b>${SEASONS_ICON}`;
const storeRow = (good, amount, seasons) =>
  `<li><span class="u2-aico">${goodIcon(good.icon)}</span><span>${good.name}</span>${amount}<span class="u2-adaywrap">${seasons}</span></li>`;
// A household's food as a row to read only, with nothing to unfold, for whom to play (page/choose): reckoned now, since no head has
// reviewed a plan when a game begins (Sim.supplyOutlook is null until then).
function foodLine(hh) {
  const O = Sim.giftOutlook(st, hh.id),
    s = O && O.food;
  if (!s || s.state === 'none') return '';
  const good = STORE_GOODS.find((g) => g.k === 'food'),
    r = storeReading(O, s),
    n = Math.round(s.parts.store);
  return `<ul class="u2-alist u2-astore">${storeRow(
    good,
    `<span class="u2-anum" title="${n} ${good.unit}" aria-label="${n} ${good.unit}">${n}<i class="u2-unit">${good.unitIcon()}</i></span>`,
    `<span class="u2-aday ${r.tone}" title="${esc(r.words)}" aria-label="${esc(r.words)}">${storeSeasons(r)}</span>`,
  )}</ul>`;
}
// The stores as a thin list (Kim): a row a good, its icon, its name, how much is held (the unit an icon), and a chip of the seasons
// it lasts from today with what the plan brings, spoilage taken off (the head's reckoning, storeOutlook: `with`, in seasons from the
// start of this one, at most a year), its colour the one rule's (page/ui2kit anchorTone). A tap on the chip unfolds the reckoning from it.
function anchorStores(hh) {
  const O = storeOutlook(hh);
  if (!O) return null;
  let rows = '';
  for (const good of STORE_GOODS) {
    const { k: key, unitIcon, unit } = good,
      s = O[key];
    if (!s || s.state === 'none') continue;
    const r = storeReading(O, s),
      open = ui.ainfo === key;
    rows += storeRow(
      good,
      anchorAmount(hh, s, O, key, unit, unitIcon),
      `<button type="button" class="u2-aday ${r.tone}" data-hud="pinfo" data-slot="ainfo" data-k="${key}" ` +
        `aria-pressed="${open}" aria-label="${esc(r.words)}" title="${esc(r.words)}">${storeSeasons(r)}</button>` +
        // the reckoning a panel of its own, unfolded from the seasons (Kim: explicitly another unfolding panel)
        (open ? anchorReckoning(s, O, unitIcon) : ''),
    );
  }
  // every other good the household holds (Kim, 10 Dec: each resource stored is shown, a new one by itself: Sim.heldGoods reads the
  // stores' one table), its amount and no seasons: what the food and the fuel above already count is left out
  for (const [good, n] of Sim.heldGoods(hh)) {
    if (STORE_COUNTED.has(good) || Math.round(n) < 1) continue;
    const name = STORE_NAMES[good] || cap(good),
      words = `${Math.round(n)} ${name.toLowerCase()}`;
    rows +=
      `<li><span class="u2-aico">${goodIcon(good)}</span><span>${esc(name)}</span>` +
      `<span class="u2-adaywrap"><span class="u2-anum" title="${esc(words)}" aria-label="${esc(words)}">${Math.round(n)}</span></span>` +
      '<span class="u2-adaywrap"></span></li>';
  }
  return {
    title: 'Stores',
    html: `<ul class="u2-alist u2-astore">${rows}${storeHangings(hh)}${storeArd(hh)}${storeTools(hh)}</ul>${ardWay(hh)}${smithWay(hh)}${saltWay(hh)}`,
  };
}
// The farm's five tools (VB-2243): each its icon, its name, the spare ones held and its condition in hundredths, red when it is worn below
// a wooden tool; the smith's grade and the rest in the row's title.
function storeTools(hh) {
  return Sim.toolsView(st, hh.id)
    .map(({ tool, condition, grade, spare, worn, away }) => {
      const n = Math.round(condition * 100),
        name = cap(tool),
        words =
          `${name}: ${n}% sound, ${grade} make` +
          (worn ? ', worn below a wooden one' : '') +
          (spare ? `, ${spare} spare` : '') +
          (away ? ', at the smithy' : '');
      return (
        `<li data-tool="${tool}"><span class="u2-aico">${goodIcon('tool/' + tool)}</span><span>${name}</span>` +
        `<span class="u2-adaywrap">${away ? `<span class="u2-aico u2-aaway">${actIcon('anvil')}</span>` : ''}` +
        `${spare ? `<span class="u2-anum">+${spare}</span>` : ''}</span>` +
        `<span class="u2-adaywrap"><span class="u2-anum u2-atool${worn ? ' worn' : ''}" title="${esc(words)}" aria-label="${esc(words)}">` +
        `${n}%</span></span></li>`
      );
    })
    .join('');
}
// The ard the household's oxen draw (sim/ard): what is left of its years; of one it has none of, that, where there is a team to draw it.
function storeArd(hh) {
  const V = Sim.ardView(st, hh.id);
  if (!V.has && !V.team) return '';
  const n = V.has ? `${Math.round(V.left * 100)}%` : 'None',
    words = V.has ? `Ard: ${n} of its years left` : 'No ard: the oxen cannot plough without one';
  return (
    `<li data-tool="ard"><span class="u2-aico">${goodIcon('ard')}</span><span>Ard</span><span class="u2-adaywrap"></span>` +
    `<span class="u2-adaywrap"><span class="u2-anum u2-atool${V.has ? '' : ' worn'}" title="${esc(words)}" aria-label="${esc(words)}">` +
    `${n}</span></span></li>`
  );
}
// Under them, to build one, with what it takes, where there is none or it is near its end
function ardWay(hh) {
  const V = Sim.ardView(st, hh.id);
  if (!V.team || (!V.can && !V.underWay)) return '';
  if (V.underWay)
    return `<div class="u2-sellacts"><span class="u2-anone">${goodIcon('ard')} ${goodIcon('plan')} In the plan</span></div>`;
  return (
    `<div class="u2-sellacts"><button type="button" class="u2-chip go" data-hud="ard" ` +
    `title="Oxen plough with an ard, five times as fast as a hand with a spade">${goodIcon('ard')}<span>Build an ard</span>` +
    `<span class="u2-anum">${V.timber}</span>${goodIcon('timber')}<span class="u2-anum">${fmtWork(V.hours, 'short')}</span></button></div>`
  );
}
// The hangings (VB-2280): a row for each grade held, with its own picture and what it shows, and one for the piece under way, how far it is.
function storeHangings(hh) {
  const V = Sim.hangingsView(st, hh.id),
    own = Sim.hangingOwners(st, hh), // those a wife or another of the house has as its own (sim/heirlooms)
    whose = (grade) =>
      own
        .filter((x) => x.grade === grade)
        .map((x) => {
          const words = `${x.n > 1 ? `${x.n} are` : 'One is'} ${st.pawns[x.pawn].given}'s own`;
          return `<span title="${esc(words)}" aria-label="${esc(words)}">${faceImg(x.pawn, 'mini')}</span>`;
        })
        .join(''),
    row = (icon, name, words, n, faces = '') =>
      `<li data-hanging><span class="u2-aico">${goodIcon(icon)}</span><span>${esc(name)}</span><span class="u2-adaywrap">` +
      `<span class="u2-anum" title="${esc(words)}" aria-label="${esc(words)}">${n}</span></span><span class="u2-adaywrap">${faces}</span></li>`;
  return (
    V.held
      .map((x) =>
        row(
          'hanging/' + x.grade,
          'Hanging: ' + x.motif,
          `${x.n}, ${x.name} work, worth ${Math.round(x.worth)} rations each`,
          x.n,
          whose(x.grade),
        ),
      )
      .join('') +
    (V.under === null
      ? ''
      : row(
          'hanging',
          'Hanging under way',
          `${Math.round(100 * V.under)}% embroidered${V.order ? ', to order' : ''}`,
          Math.round(100 * V.under) + '%',
        ))
  );
}
// The goods of the stores the rows above already count (the food's and the fuel's), and the names of the others where the good's own
// word is not one (page/goodicons draws each it has; the rest the tile's).
const STORE_COUNTED = new Set([
    'hanging', // rows of their own (storeHangings)
    'hay',
    'meals',
    'flour',
    'wood',
    'peat',
    'rackFish',
    ...['ploughshare', 'spade', 'sickle', 'scythe', 'axe'].map((t) => 'tool/' + t), // rows of their own (storeTools)
  ]),
  STORE_NAMES = {
    'ore/bog': 'Bog ore',
    'ore/iron': 'Iron ore',
    'ore/copper': 'Copper ore',
    'ore/tin': 'Tin ore',
    'ore/leadSilver': 'Lead and silver ore',
    ore: 'Ore',
    'metal/iron': 'Iron',
    charcoal: 'Charcoal',
    'metal/copper': 'Copper',
    'metal/tin': 'Tin',
    'metal/lead': 'Lead',
    'metal/bronze': 'Bronze',
    metal: 'Metal',
    hide: 'Hides',
    pot: 'Pots',
    'cookpot/iron': 'Iron cooking pots',
    ironware: 'Ironware',
    'crockery/clay': 'Clay crockery',
    rooftile: 'Roof tiles',
    cloth: 'Cloth',
    hanging: 'Hangings',
    cookpot: 'Clay cooking pots',
    whetstone: 'Whetstones',
    poles: 'Fence poles',
    'tool/ploughshare': 'Ploughshares',
    'tool/spade': 'Spades',
    'tool/sickle': 'Sickles',
    'tool/scythe': 'Scythes',
    'tool/axe': 'Axes',
  };
// A good's amount a button (Kim): a tap unfolds what it is now and what it is to become. Now: what is in store, food kind by kind
// as the outlook counts it (sim/outlook food: the grain above the seed, flour, meals, the larder; the rest of its count fresh
// food in the pot). To come: what the tasks of the plan bring in, season by season, then what is not counted for want of a task of the
// plan (parts.left, VB-1661: a household planning by hand), dashed, not in the sum.
const FOOD_LARDER = [
  ['salt meat', 'Salt meat', 'meat'],
  ['smoked meat', 'Smoked meat', 'meat'],
  ['meat', 'Fresh meat', 'meat'],
  ['butter', 'Butter', 'butter'],
  ['milk', 'Milk', 'milk'],
  ['dried fish', 'Dried fish', 'fish'],
  ['salt herring', 'Salt herring', 'fish'],
];
const STORE_LEFT = {
  harvest: ['field', 'On the field'],
  mown: ['hay', 'Lying mown'],
  meadow: ['meadow', 'Not mown'],
  timber: ['timber', 'Timber at home'],
  fell: ['tree', 'To fell'],
  cutting: ['wood', 'The year ahead'], // the firewood of the year ahead, felled and cut by no task of the plan
};
function foodKinds(hh, store) {
  const rows = [
    ['grain', 'Grain', Math.max(0, Sim.grainOf(hh) - Sim.seedReserve(st, hh))],
    ['flour', 'Flour', VB['sim/stores'].heldOf(hh, 'flour')],
    ['meals', 'Meals', VB['sim/stores'].heldOf(hh, 'meals')],
    ...FOOD_LARDER.map(([kind, label, icon]) => [icon, label, Sim.larderFood(hh, kind)]),
  ].filter((r) => Math.round(r[2] || 0) >= 1);
  const fresh = store - rows.reduce((t, r) => t + (r[2] || 0), 0);
  if (Math.round(fresh) >= 1) rows.push(['meals', 'Fresh food', fresh]);
  return rows;
}
function anchorAmount(hh, s, O, key, unit, unitIcon) {
  const P = s.parts,
    n = Math.round(P.store),
    k = `${key}-amount`,
    open = ui.ainfo === k,
    btn =
      `<button type="button" class="u2-anum u2-aname" data-hud="pinfo" data-slot="ainfo" data-k="${k}" aria-pressed="${open}" ` +
      `title="${n} ${unit}" aria-label="${n} ${unit}: now and to come">${n}<i class="u2-unit">${unitIcon()}</i></button>`;
  if (!open) return `<span class="u2-adaywrap">${btn}</span>`;
  const u = `<i class="u2-unit">${unitIcon()}</i>`,
    r = (x) => Math.round(x || 0),
    sea = (q) => (O.season + q) % 4,
    now = key === 'food' ? foodKinds(hh, P.store) : [],
    plan = (P.intakes || []).filter((x) => x.n > 0),
    planned = plan.reduce((t, x) => t + x.n, 0),
    left = (P.left || []).map((x) => {
      const [icon, label] = STORE_LEFT[x.what] || ['plan', 'Not counted'],
        wood = x.what === 'timber' || x.what === 'fell';
      return [
        goodIcon(icon),
        x.crop ? cap(x.crop) : label,
        `(${r(x.n)}${wood ? `<i class="u2-unit">${goodIcon('timber')}</i>` : u})`,
        'left',
      ];
    });
  const lines = [
    [actIcon('sack'), '<b>Now</b>', '', 'head'],
    ...(now.length > 1
      ? now.map(([icon, label, x]) => [goodIcon(icon), label, `${r(x)}${u}`])
      : [[actIcon('sack'), 'In store', `${n}${u}`]]),
    ...(now.length > 1 ? [['<i class="u2-sigma">Σ</i>', '', `${n}${u}`, 'sum']] : []),
  ];
  if (plan.length || left.length) {
    lines.push([goodIcon('plan'), '<b>To come</b>', '', 'head']);
    for (const x of plan)
      lines.push([
        `${goodIcon('plan')}${seasonIcon(sea(x.season))}`,
        Sim.SEASONS[sea(x.season)],
        `+${r(x.n)}${u}`,
        'plan',
      ]);
    if (plan.length) lines.push(['<i class="u2-sigma">Σ</i>', '', `${r(P.store + planned)}${u}`, 'sum']);
    lines.push(...left);
  }
  return `<span class="u2-adaywrap">${btn}${reckonHTML(lines)}</span>`;
}
// The reckoning, unfolded from the chip (a panel of its own, its ^ at the chip): what is held, the need season by season, what spoils,
// what the plan brings in, and the seasons it comes to, alone and with the plan.
function anchorReckoning(s, O, unitIcon) {
  const P = s.parts,
    u = `<i class="u2-unit">${unitIcon()}</i>`,
    r = (x) => Math.round(x || 0),
    sea = (k) => (O.season + k) % 4,
    // every season of the reckoning, a season with no need too (Kim, 2 Dec: show that the hay is not eaten in spring, summer, autumn)
    need = [...P.need, ...(P.needNext > 0 ? [P.needNext] : [])].map((x, k) => [
      seasonIcon(sea(k)),
      Sim.SEASONS[sea(k)],
      r(x) > 0 ? `−${r(x)}${u}` : `0${u}`,
    ]),
    intakes = (P.intakes || []).filter((x) => x.n > 0),
    plan = intakes.map((x) => [
      `${goodIcon('plan')}${seasonIcon(sea(x.season))}`,
      Sim.SEASONS[sea(x.season)],
      `+${r(x.n)}${u}`,
      'plan',
    ]);
  // the sums (Kim: a Σ, and what is left in store) are what the estimate's walks end with (sim/outlook parts.ends), so the reckoning
  // agrees with the seasons chip; what spoils is what is left between them (Kim, 2 Dec: the estimates should agree)
  const needAll = P.need.reduce((t, x) => t + x, 0) + (P.needNext || 0),
    inAll = intakes.reduce((t, x) => t + x.n, 0),
    sum = P.ends ? r(P.ends.own) : r(P.store - needAll - (P.spoilt || 0)),
    sumPlan = P.ends ? r(P.ends.with) : sum + r(inAll),
    spoilt = P.ends ? r(P.store - needAll) - sum : r(P.spoilt),
    spoiltPlan = P.ends ? sum + r(inAll) - sumPlan : 0,
    net = (n) => `${n < 0 ? '−' : ''}${Math.abs(n)}${u}`,
    sigma = (n) => ['<i class="u2-sigma">Σ</i>', '', net(n), n < 0 ? 'sum v2' : 'sum'],
    spoils = (n) => (n > 0 ? [[actIcon('minus'), 'Spoils', `−${n}${u}`]] : []);
  return reckonHTML([
    [actIcon('sack'), 'In store', `${r(P.store)}${u}`],
    ...need,
    ...spoils(spoilt),
    sigma(sum),
    ...plan,
    ...(plan.length ? [...spoils(spoiltPlan), sigma(sumPlan)] : []),
  ]);
}
// What the household's place carries (sim/livelihood carryOf, Kim 14 Dec 2026: the house-site score shown and tracked per household):
// the hours a person a year that feeding the household takes, as a chip; its words the reckoning, way by way, and the most its people
// can work. Reckoned once a game day (the land and the household change slowly); tools/carry.js sets it beside what they worked.
const CARRY_WAY = { field: 'fields', fish: 'fishing', meadow: 'meadows and herd' };
let carryMemo = { key: '', c: null };
function carryNow(hh) {
  const key = `${hh.id}|${Math.floor(st.t / Sim.DAY)}`;
  if (carryMemo.key !== key) carryMemo = { key, c: VB['sim/livelihood'].carryOf(st, hh) };
  return carryMemo.c;
}
function anchorCarry(hh) {
  const c = carryNow(hh);
  if (!c) return null;
  const ways = c.used
      .filter((u) => u.hours > 0)
      .map((u) => `${CARRY_WAY[u.kind] || u.kind} ${Math.round(u.hours)} h`)
      .join(', '),
    feed = `${plural(c.people, 'person', 'people')} eat ${Math.round(c.need)} rations a year`,
    most = `At most ${Math.round(c.labour)} h of work a year.`;
  if (c.perPerson === null) {
    const why =
      c.short === 'hands' ? 'too few hands' : c.short === 'fields' ? 'too few hands to sow' : 'too little land';
    return {
      k: 'carry',
      icon: actIcon('clock'),
      n: '–',
      cls: 'v2',
      label: 'Cannot feed itself here',
      why: `${feed}: ${why}. ${most}`,
    };
  }
  const n = Math.round(c.perPerson);
  return {
    k: 'carry',
    icon: actIcon('clock'),
    n: `${n}h`,
    label: `${n} hours a person a year`,
    why: `${feed}: ${ways}, ${n} h a person. ${most}`,
  };
}
function anchorFarm(hh, f) {
  const alive = hh.members.map((id) => st.pawns[id]).filter((p) => p && p.died === null),
    meadows = (f.meadows || []).length,
    camp = campOf(f),
    FV = camp ? null : Sim.farmView(st, f.id, st.player ? st.player.pawn : null),
    rung = camp ? (camp === 'camp' ? 'A camp' : 'Staked') : FV ? ladderOf(FV.rung).name : '';
  const facts = [
    // the household's people as one chip, its icon only; a tap lists them with their opinion of the settler (Kim)
    { k: 'people', icon: goodIcon('people'), n: '', label: 'The household', list: anchorPeople(alive) },
    rung
      ? {
          k: 'house',
          icon: actIcon(camp ? 'shelter' : 'home'),
          n: '',
          label: rung,
          why: `The farmstead: ${rung.toLowerCase()}.`,
        }
      : null,
    {
      k: 'fields',
      icon: goodIcon('field'),
      n: String(f.fields.length),
      label: plural(f.fields.length, 'field'),
      why: `${plural(f.fields.length, 'field')} of the farm.`,
    },
    {
      k: 'meadows',
      icon: goodIcon('meadow'),
      n: String(meadows),
      label: plural(meadows, 'meadow'),
      why: `${meadows} hay ${meadows === 1 ? 'meadow' : 'meadows'} of the farm.`,
    },
    camp ? null : anchorCarry(hh),
  ].filter(Boolean);
  return { title: f.name, facts };
}
// The farmstead's own panel (Kim, 15 Dec 2026) as three tabs in its bar, each unfolding its list above it: the people (who lives here,
// why the room is what it is, and what their work and their food come to: the chip says how many live here of the room), the farm
// (its farmstead and what is being built at it, its fields and its hay, under a field) and the tile itself (its land, stone, wood and
// wild food, under a hex: page/ui2place placeList). page/ui2land placeView puts them first in the bar of the house's tile. Every number
// of the people's tab and every yield of the farm's is a button whose reckoning unfolds from it (Kim, 15 Dec: "clickable to show
// their calculation"), one open at a time (slot ui.rk).
// A number whose reckoning (reckonHTML lines) unfolds from it on a tap.
function rkNum(k, val, say, lines) {
  const open = ui.rk === k;
  return (
    `<span class="u2-adaywrap"><button type="button" class="u2-aday" data-hud="pinfo" data-slot="rk" data-k="${esc(k)}" ` +
    `aria-pressed="${open}" aria-label="${esc(say)}" title="How it is reckoned">${val}</button>` +
    (open ? reckonHTML(lines) : '') +
    '</span>'
  );
}
const SIGMA = '<i class="u2-sigma">Σ</i>';
const hrs = (h) => `${Math.round(h)} h`;
// A member's face (or the people icon) and given name, for a reckoning's line.
const rkWho = (p) => {
  const url = faceOf(p.id);
  return [url ? `<img class="u2-aface u2-arkface" src="${url}" alt="">` : goodIcon('people'), esc(p.given)];
};
// The room of rung `what` (a cottage's, a farmhouse's) against the people who live here, as a reckoning: what it sleeps (sim/house ROOM),
// the people, the room to spare; for a rung not yet built, what building it takes (sim/ladder RUNGS needs).
function roomLines(name, room, n, needs = null) {
  const spare = room - n,
    lines = [
      [actIcon('home'), `${esc(name)} sleeps`, `${room}`],
      [goodIcon('people'), 'Live here', `−${n}`],
      [SIGMA, spare < 0 ? 'Crowded by' : 'Room to spare', `${Math.abs(spare)}`, spare < 0 ? 'sum v2' : 'sum'],
    ];
  if (needs) {
    if (needs.hours) lines.push([actIcon('clock'), 'To build: work', fmtWork(needs.hours, 'short')]);
    if (needs.timber) lines.push([goodIcon('timber'), 'To build: timber', `${needs.timber}`]);
    if (needs.stone) lines.push([goodIcon('stone'), 'To build: stone', `${needs.stone}`]);
  }
  return lines;
}
// The work and food reckonings, as sim/livelihood reckons them (carryOf, labourOf): each member's working hours a year (the working day
// at its rate, every day of the year, from AGES.child on and not retired); each member's rations a
// year; and the hours a year each way of feeding them takes, over the people.
function workLines(hh) {
  const WORK = VB['sim/rules'].WORK,
    A = VB['sim/ages'],
    age = VB['sim/records'].age,
    rate = VB['sim/roles'].workRate,
    alive = hh.members.map((id) => st.pawns[id]).filter((p) => p && p.died === null);
  return alive.map((p) => {
    const y = age(st, p),
      h = y >= A.AGES.child && !p.retired ? rate(p.role, y) * (WORK[1] - WORK[0]) * Sim.YEAR_DAYS : 0;
    return [...rkWho(p), h ? hrs(h) : '–'];
  });
}
function eatLines(hh) {
  const A = VB['sim/ages'],
    u = `<i class="u2-unit">${goodIcon('meals')}</i>`;
  return hh.members
    .map((id) => st.pawns[id])
    .filter((p) => p && p.died === null)
    .map((p) => [...rkWho(p), `${Math.round(A.rationOf(st, p) * Sim.YEAR_DAYS)}${u}`]);
}
const CARRY_WAY_ICON = {
  field: () => goodIcon('field'),
  fish: () => goodIcon('fish'),
  meadow: () => goodIcon('meadow'),
};
function feedLines(c) {
  const ways = c.used
    .filter((x) => x.hours > 0)
    .map((x) => [
      (CARRY_WAY_ICON[x.kind] || (() => actIcon('build')))(),
      cap(CARRY_WAY[x.kind] || x.kind),
      hrs(x.hours),
    ]);
  return [
    ...ways,
    [SIGMA, 'A year', hrs(c.hours), 'sum'],
    [goodIcon('people'), 'People', `÷${c.people}`],
    [SIGMA, 'A person', c.perPerson === null ? '–' : hrs(c.perPerson), 'sum'],
  ];
}
// The farm's fields and its hay, as the farm tab lists them (Kim, 15 Dec): the fields in the farm's own order, then its hay meadows;
// each a crosshair that takes you to its tile, the crop's name (Hay for a meadow), and the yield expected of it, whose reckoning unfolds
// (a field's: page/ui2place fieldReckoning, in rations; a meadow's: the grass it stands at by the season's end, sim/grazing grassEnd, in
// the hay unit, as the Yield overlay reads it).
function farmLandRows(f) {
  const go = (t, name) =>
      `<button type="button" class="u2-ago" data-hud="gotile" data-tile="${t}" aria-label="Go to its tile" ` +
      `title="Go to its tile">${actIcon('target')}</button>`,
    // a field's name a button: its tap unfolds the field's rotation under it (Kim, 15 Dec: the crop name is where its rotation lives),
    // the courses in order with this year's boxed and the next sowing, as the field's own panel shows them (page/ui2place rotationRows)
    named = (fd, icon, name) => {
      const k = `r${fd.tile}`,
        open = ui.rk === k,
        FV = open && Sim.fieldView ? Sim.fieldView(st, fd.tile) : null,
        one = FV && FV.courses.length <= 1 ? placeRow(actIcon('round'), cap(FV.label || 'One crop'), icon) : '', // one course: its name
        rows = open ? one + rotationRows(fd) || placeRow(actIcon('round'), 'One crop', icon) : '';
      return (
        `<span class="u2-arotwrap"><button type="button" class="u2-acrop" data-hud="pinfo" data-slot="rk" data-k="${k}" ` +
        `aria-pressed="${open}" aria-label="${esc(`${name}: its rotation`)}" title="Its rotation">${icon}${esc(name)}</button>` +
        (open ? `<div class="u2-abody down u2-arecp u2-arot"><ul class="u2-alist u2-aplace">${rows}</ul></div>` : '') +
        '</span>'
      );
    },
    row = (t, label, val) =>
      `<li class="u2-aland"><span class="u2-aico">${go(t, '')}</span>${label}<span class="u2-anum">${val}</span></li>`;
  let rows = '';
  for (const fd of f.fields) {
    const C = VB['sim/crops'].CROPS[fd.crop],
      crop = C && !C.fallow,
      name = fd.stage === 'fallow' || fd.stage === 'scrub' ? 'Overgrown' : crop ? cap(fd.crop) : 'Fallow',
      grows = crop && !['fallow', 'scrub', 'stooks'].includes(fd.stage),
      R = grows ? fieldReckoning(fd) : null;
    rows += row(
      fd.tile,
      named(fd, crop ? u2CropIcon(fd.crop) : goodIcon('fallow'), name),
      R
        ? rkNum(`f${fd.tile}`, `<b>${R.total}</b>${goodIcon('meals')}`, `Expected: about ${R.total} rations`, R.lines)
        : '<span class="u2-asoon">–</span>',
    );
  }
  const G = VB['sim/grazing'];
  for (const m of f.meadows || []) {
    const now = Math.round(G.grassOf(st, m.tile)),
      end = Math.round(G.grassEnd(st, m.tile)),
      u = `<i class="u2-unit">${goodIcon('hay')}</i>`;
    rows += row(
      m.tile,
      `<span>${goodIcon('hay')}Hay</span>`,
      rkNum(`m${m.tile}`, `<b>${end}</b>${goodIcon('hay')}`, `About ${end} of hay by the season's end`, [
        [goodIcon('meadow'), 'Standing now', `${now}${u}`],
        [actIcon('wait'), 'Grows yet', `+${Math.max(0, end - now)}${u}`],
        [SIGMA, "By the season's end", `${end}${u}`, 'sum'],
      ]),
    );
  }
  return rows;
}
// Neighbours hired by the day for the household's everyday work (sim/daywork, the verb hireDaywork), for its head alone: the rations to
// spare for it, with their reckoning after a tap, and the switch.
function hireRows(hh) {
  const { id, hh: mine } = playedHouse() || {};
  if (!mine || mine.id !== hh.id || hh.holder !== id) return '';
  const S = VB['sim/spare'],
    u = `<i class="u2-unit">${goodIcon('grain')}</i>`,
    held = Math.floor(VB['sim/stores'].grainOf(hh)),
    n = Math.floor(S.spare(st, hh, 'ease')),
    years = S.SPARE.easeYears,
    keep = Math.round(years * VB['sim/hunger'].dailyNeed(st, hh) * Sim.YEAR_DAYS),
    seed = Math.round(VB['sim/hunger'].keptOf(st, hh));
  return (
    placeRow(
      goodIcon('grain'),
      'To spare for wages',
      rkNum('daywork', `<b>${n}</b>${goodIcon('grain')}`, `${plural(n, 'ration')} to spare for neighbours' work`, [
        [goodIcon('grain'), 'Grain held', `${held}${u}`],
        [goodIcon('field'), 'Seed and reserve', `−${seed}${u}`],
        [goodIcon('meals'), `${years} years' food`, `−${keep}${u}`],
        [SIGMA, 'To spare', `${n}${u}`, 'sum'],
      ]),
    ) + placeRow(goodIcon('people'), 'Every morning', hireSwitch(true))
  );
}
// The set of ironware in use at home (sim/homeset): the years it lasts, and after a tap what it gives; a grey dash with none
function ironsetRow(hh) {
  const { HOMESET, left } = VB['sim/homeset'],
    y = left(st, hh) / VB['sim/rules'].YEAR,
    n = y < 1 ? '<1' : String(Math.round(y)),
    pc = (x) => `−${Math.round(100 * x)}%`;
  return placeRow(
    goodIcon('ironware'),
    'Ironware at home',
    rkNum(
      'ironset',
      y > 0 ? `<b>${n} y</b>` : '<span class="u2-asoon">–</span>',
      y > 0 ? `Ironware at home, lasting ${n} more years` : 'No ironware at home: a smith makes it',
      [
        [goodIcon('wood'), 'Firewood', pc(HOMESET.wood)],
        [goodIcon('ill'), 'Illnesses', pc(HOMESET.ill)],
        [actIcon('clock'), y > 0 ? 'Lasts' : 'Would last', `${y > 0 ? n : HOMESET.years} y`],
      ],
    ),
  );
}
function houseTabs(hh, f, FV, camp, i) {
  const alive = hh.members.map((id) => st.pawns[id]).filter((p) => p && p.died === null),
    H = VB['sim/house'],
    room = H.roomOf(f),
    n = hh.members.length,
    rung = camp ? (camp === 'camp' ? 'A camp' : 'Staked') : FV ? ladderOf(FV.rung).name : '',
    seg = placeSeg,
    pp = (x) => `${x}<span class="u2-amakes">${goodIcon('people')}</span>`;
  // the room: the building's rung and the people it sleeps, and the next rung up and what it would sleep (the answer to "why 6")
  let roomRows = '';
  if (Number.isFinite(room)) {
    const name = rung || 'Cottage';
    roomRows += placeRow(
      actIcon('home'),
      esc(name),
      rkNum('room', pp(room), `${name} sleeps ${room}`, roomLines(name, room, n)),
    );
    const next = FV && FV.next.length ? FV.next[0] : null,
      nextRoom = next ? H.roomOf({ ...f, camp: false, rung: next.what }) : NaN;
    if (next && Number.isFinite(nextRoom) && nextRoom > room) {
      const nm = ladderOf(next.what).name;
      roomRows += placeRow(
        actIcon('build'),
        esc(nm),
        rkNum(
          'room-next',
          `<span class="u2-asoon">${pp(nextRoom)}</span>`,
          `A ${nm.toLowerCase()} would sleep ${nextRoom}`,
          roomLines(nm, nextRoom, n, {
            ...next.needs,
            hours: yardHours({ what: next.what, e: next, kind: 'upgrade' }),
          }),
        ),
      );
    }
  }
  // work and food: the hours a year its people can work, the rations they eat, and the hours a person feeding them takes here
  const c = camp ? null : carryNow(hh);
  let workRows = '';
  if (c) {
    const work = workLines(hh),
      eat = eatLines(hh),
      u = `<i class="u2-unit">${goodIcon('meals')}</i>`;
    workRows +=
      placeRow(
        actIcon('clock'),
        'Work a year',
        rkNum('work', `<b>${hrs(c.labour)}</b>`, `At most ${hrs(c.labour)} of work a year`, [
          ...work,
          [SIGMA, 'A year', hrs(c.labour), 'sum'],
        ]),
      ) +
      placeRow(
        goodIcon('meals'),
        'Eaten a year',
        rkNum('eat', `<b>${Math.round(c.need)}</b>${goodIcon('meals')}`, `${Math.round(c.need)} rations a year`, [
          ...eat,
          [SIGMA, 'A year', `${Math.round(c.need)}${u}`, 'sum'],
        ]),
      ) +
      placeRow(
        actIcon('clock'),
        'To feed, a person',
        c.perPerson === null
          ? `<span class="u2-asoon" title="It cannot feed itself here">–</span>`
          : rkNum('feed', `<b>${hrs(c.perPerson)}</b>`, `${hrs(c.perPerson)} a person a year`, feedLines(c)),
      );
  }
  const people =
    seg('room', actIcon('home'), 'Room', roomRows, ' u2-afield') +
    `<section class="u2-aseg"><h3>${goodIcon('people')}<span>People</span></h3>${anchorPeople(alive)}</section>` +
    seg('work', actIcon('clock'), 'Work and food', workRows, ' u2-afield') +
    seg('hire', goodIcon('people'), 'Hired hands', camp ? '' : hireRows(hh) + comersRow(hh), ' u2-afield');
  // the farm: its farmstead and what is built at it now; its fields and hay, or a grey line when it has none
  const now = FV && FV.building && FV.building.step ? FV.building : null;
  let farmRows = rung ? placeRow(actIcon(camp ? 'shelter' : 'home'), 'Farmstead', esc(rung)) : '';
  if (now)
    farmRows += placeRow(
      actIcon('build'),
      esc(ladderOf(now.what).name),
      fmtWork(buildingLeft(FV), 'short'),
      ladderBuilding(FV),
    );
  if (!camp) farmRows += ironsetRow(hh);
  const land = farmLandRows(f),
    farm =
      seg('farmstead', actIcon('home'), 'Farmstead', farmRows) +
      (land
        ? seg('fields', goodIcon('field'), 'Fields', land, ' u2-afield')
        : `<section class="u2-aseg" data-seg="fields"><h3>${goodIcon('field')}<span>Fields</span></h3>` +
          '<p class="u2-anone">No fields or hay meadows yet</p></section>');
  const tile = placeList(i),
    meadows = (f.meadows || []).length;
  return [
    camp ? null : sellTab(hh, f), // what is ordered of it (page/ui2sell)
    {
      k: 'people',
      icon: goodIcon('people'),
      n: Number.isFinite(room) ? `${n}/${room}` : String(n),
      cls: n > room ? 'v2' : '',
      label: Number.isFinite(room) ? `${n} live here, room for ${room}` : `${n} live here`,
      list: `<div class="u2-atab">${people}</div>`,
    },
    {
      k: 'farm',
      icon: goodIcon('field'),
      n: String(f.fields.length + meadows),
      cls: now ? 'risk' : '',
      label: `The farm: ${plural(f.fields.length, 'field')}, ${plural(meadows, 'hay meadow')}${now ? ', building' : ''}`,
      list: `<div class="u2-atab">${farm}</div>`,
    },
    tile
      ? { k: 'tile', icon: goodIcon('tile'), n: '', label: 'The tile', list: `<div class="u2-atab">${tile}</div>` }
      : null,
  ].filter(Boolean);
}
// A thin list of people (Kim): each one's portrait, name, age, bond to the settler played (its icon and word) and opinion of it,
// -100 to +100, coloured by it (o-2 to o2); the settler itself marked as you.
function anchorPeople(list) {
  const me = played();
  return `<ul class="u2-alist u2-apeople">${list
    .map((p) => {
      const url = faceOf(p.id),
        face = url ? `<img class="u2-aface" src="${url}" alt="">` : '<span class="u2-aface"></span>',
        age = `<span class="u2-anum">${Math.floor(p.age)}</span>`;
      if (p.id === me)
        return (
          `<li data-hud="faceof" data-pawn="${p.id}">${face}<span>${esc(p.given)}</span>${age}` +
          `<span class="u2-abond"></span><b class="you">${actIcon('me')}</b></li>`
        );
      const o = me >= 0 ? Math.round(100 * Sim.opinionOf(st, p.id, me)) : 0,
        band = o >= 50 ? 2 : o >= 15 ? 1 : o > -15 ? 0 : o > -50 ? -1 : -2,
        k = me >= 0 ? Sim.bond(st, me, p.id) : null,
        word = k ? Sim.bondWord(st, me, p.id) : '';
      return (
        `<li data-hud="faceof" data-pawn="${p.id}">${face}<span>${esc(p.given)}</span>${age}` +
        `<span class="u2-abond" title="${esc(word || '')}">${k ? `${bondIcon(k)}<small>${esc(word)}</small>` : ''}</span>` +
        `<b class="o${band}" title="${esc(`Opinion of you: ${o > 0 ? '+' : ''}${o}`)}">${o > 0 ? '+' : ''}${o}</b></li>`
      );
    })
    .join('')}</ul>`;
}
// A village's panel (Kim, 14 Dec 2026): the facts true (its farms, its people, its alderman), what is ahead the played pawn's own estimate
// (Sim.villageSummary with it as the viewer: the food's colour, who is short). Chips: food (days it lasts), trouble (the households a
// warning names, only when there is one), farms, people, alderman, well; a tap on food, trouble, farms or the alderman lists them.
const VILLAGE_TROUBLE = [
  // the summary's warnings a household's row marks, by the alert system's levels (2 problem, 1 warning, 0 info)
  { k: 'hunger', level: 2, icon: () => goodIcon('hunger'), word: 'hungry' },
  { k: 'food', level: 1, icon: () => goodIcon('meals'), word: 'short of food' },
  { k: 'heir', level: 1, icon: () => goodIcon('heir'), word: 'no heir' },
  { k: 'hands', level: 0, icon: () => goodIcon('field'), word: 'more fields than hands' },
  { k: 'kin', level: 0, icon: () => actIcon('gift'), word: 'lives on help' },
];
// A village's standing (Kim, 27 Dec 2026; sim/villagename): the crown chip of its green's panel; a tap unfolds its place among the villages, its renown and
// what a season adds to it, and what the standing comes from. In hundredths, as a pawn's (page/ui2pawn faceStatus).
const VILLAGE_NAME_ROWS = {
  church: { label: 'Church', icon: () => actIcon('church') },
  mill: { label: 'Mill', icon: () => actIcon('mill') },
  bridges: { label: 'Bridges', icon: () => actIcon('bridge') },
  homes: { label: 'Homes', icon: () => actIcon('home') },
  known: { label: 'Best-known person', icon: () => goodIcon('renown') },
  craft: { label: 'Best craftsman', icon: () => actIcon('anvil') },
  host: { label: 'Gathering hosted', icon: () => goodIcon('ale') },
  aid: { label: 'Food sent out', icon: () => actIcon('gift') },
  hungry: { label: 'Hungry farms', icon: () => goodIcon('meals') },
  empty: { label: 'Empty farms', icon: () => actIcon('home') },
  shame: { label: 'Shame', icon: () => actIcon('no') },
};
function villageNameFact(v) {
  const S = Sim.villageNameOf(st, v.id),
    rows = S.from
      .filter((x) => Math.round(100 * x.v))
      .map((x) => {
        const { label, icon } = VILLAGE_NAME_ROWS[x.k],
          part = x.most === null ? 0 : x.v / x.most;
        return faceRow(
          icon(),
          label,
          x.most === null ? '<span></span>' : faceBar(100 * part, FACE_VERDICT(part, 0.85, 0.01)),
          `<b>${statusN(x.v)}${x.most === null ? '' : `<small>/${statusN(x.most)}</small>`}</b>`,
          x.v < 0 ? 'differs' : '',
        );
      }),
    gain = Math.round(1000 * S.renown.gain) / 10;
  return {
    k: 'standing',
    icon: goodIcon('standing'),
    n: statusN(S.total),
    label: `Standing ${statusN(S.total)}`,
    list:
      `<div class="u2-srank"><span>Of all villages <b>${S.place[0]}</b><small>/${S.place[1]}</small></span>` +
      `<span title="Renown, and what a season adds">${goodIcon('renown')} <b>${statusN(S.renown.now)}</b>` +
      `<small>${gain < 0 ? '−' : '+'}${Math.abs(gain)}</small></span></div>` +
      `<ul class="u2-alist u2-astore u2-fpawn u2-stand">${rows.join('')}</ul>`,
  };
}
function anchorGreen(v) {
  if (!v) return null;
  const me = played(),
    S = Sim.villageSummary(st, v.id, me >= 0 && st.pawns[me] && st.pawns[me].alive ? me : null),
    est = S.viewer,
    hhs = [];
  for (const fid of v.farmsteads) {
    const fs = st.farmsteads[fid],
      h = fs && fs.household !== null && fs.household !== undefined ? st.households[fs.household] : null;
    if (!h || h.dissolved) continue;
    const alive = h.members.filter((id) => st.pawns[id] && st.pawns[id].died === null),
      marks = VILLAGE_TROUBLE.filter((T) => S.warnings[T.k].includes(h.id));
    hhs.push({ h, f: fs, people: alive.length, marks });
  }
  const troubled = hhs.filter((x) => x.marks.length),
    worst = troubled.reduce((m, x) => Math.max(m, ...x.marks.map((T) => T.level)), -1),
    days = Math.floor(S.food.days),
    tone = !est ? '' : S.food.short ? (days < Sim.SEASON_DAYS ? 'v2' : 'v1') : 'v0',
    al = v.alderman !== null && v.alderman !== undefined ? st.pawns[v.alderman] : null,
    since = v.aldermanSince !== null && v.aldermanSince !== undefined ? v.aldermanSince : null,
    years = since === null ? null : Math.floor((st.t - since) / Sim.YEAR);
  const face = (id) => {
    const url = faceOf(id);
    return url ? `<img class="u2-aface" src="${url}" alt="">` : '<span class="u2-aface"></span>';
  };
  // a farm's row: its head's portrait (a tap opens the head), the farm's name, its people and the marks of its troubles
  const farmRow = ({ h, f, people, marks }) =>
    `<li${h.holder !== null ? ` data-hud="faceof" data-pawn="${h.holder}"` : ''}>${h.holder !== null ? face(h.holder) : '<span class="u2-aface"></span>'}` +
    `<span>${esc(f.name)}</span><span class="u2-anum">${people}${goodIcon('people')}</span>` +
    `<span class="u2-amarks">${marks.map((T) => `<i class="a${T.level}" title="${esc(cap(T.word))}">${T.icon()}</i>`).join('')}</span></li>`;
  const list = (rows) => `<ul class="u2-alist u2-apeople u2-avill">${rows}</ul>`;
  // the food's reckoning: what the households hold, the village's store, a day's need; the days it lasts, and the days you look ahead
  const foodList =
    '<div class="u2-arecs">' +
    [
      [goodIcon('meals'), 'Households', Math.round(S.food.rations - S.food.store)],
      [goodIcon('grain'), 'Village store', Math.round(S.food.store)],
      [goodIcon('people'), 'Eaten a day', Math.round(S.food.need)],
      [goodIcon('meals'), 'Lasts', fmtDays(days, 'short'), 'sum'],
      est ? [actIcon('me'), 'You look ahead', fmtDays(Math.ceil(est.days), 'short')] : null,
    ]
      .filter(Boolean)
      .map(([icon, label, n, cls = '']) => `<div class="${cls}"><span>${icon}${label}</span><b>${n}</b></div>`)
      .join('') +
    '</div>';
  const facts = [
    S.food.need > 0
      ? {
          k: 'food',
          icon: goodIcon('meals'),
          n: fmtDays(days, 'short'),
          cls: tone,
          label: `Food for ${plural(days, 'day')}`,
          list: foodList,
        }
      : null,
    troubled.length
      ? {
          k: 'trouble',
          icon: troubled
            .flatMap((x) => x.marks)
            .sort((a, b) => b.level - a.level)[0]
            .icon(),
          n: String(troubled.length),
          cls: ['', 'v1', 'v2'][worst] || '',
          label: `${plural(troubled.length, 'farm')} in trouble`,
          list: list(troubled.map(farmRow).join('')),
        }
      : null,
    {
      k: 'farms',
      icon: actIcon('home'),
      n: String(hhs.length),
      label: plural(hhs.length, 'farm'),
      list: list(hhs.map(farmRow).join('')),
    },
    {
      k: 'people',
      icon: goodIcon('people'),
      n: String(S.people),
      label: `${S.people} people`,
      why: `${plural(S.people, 'person lives', 'people live')} in ${v.name}.`,
    },
    al
      ? {
          k: 'alderman',
          icon: face(al.id),
          cls: 'u2-fface',
          n: years ? `${years}y` : '',
          label: `Alderman: ${al.given}`,
          list: list(
            `<li data-hud="faceof" data-pawn="${al.id}">${face(al.id)}<span>${esc(al.given)}</span>` +
              `<span class="u2-anum">${Math.floor(al.age)}</span>` +
              `<span class="u2-anum" title="${esc(`Alderman for ${plural(years || 0, 'year')}`)}">${years || 0}y</span></li>`,
          ),
        }
      : null,
    villageNameFact(v),
    noticeFact(v), // the notice board: paid work today (page/ui2notice)
    Number.isInteger(v.well) && v.well >= 0
      ? { k: 'well', icon: actIcon('water'), n: '', label: 'A well', why: 'The green has its well.' }
      : null,
  ].filter(Boolean);
  return { title: v.name, facts, extra: greenBorrow(v) };
}
// Borrow of the village's store at its green (Kim, 14 Dec 2026: Borrow on the village's tile), for the played holder of a farm of this
// village: the sacks it lacks to reach the harvest, at most BORROW_MOST, a task of the plan (sim/borrowplan); or why not, or ''.
function greenBorrow(v) {
  const id = st.player && st.player.pawn,
    hh = id !== null && id !== undefined ? playedHouse().hh : null;
  if (!hh || hh.holder !== id || !planNow() || st.farmsteads[hh.farmstead].village !== v.id) return '';
  if (borrowTask(v.center)) return `<p class="u2-anote">${actIcon('purse')} A loan of the store is in the plan.</p>`;
  const why = VB['sim/kinds'].goalWhy(st, id, 'borrow', v.center),
    sack = Sim.LOAN.sack,
    n = Math.min(BORROW_MOST, Math.floor(Sim.loanLack(st, hh) / sack) * sack);
  if (why) return `<p class="u2-anote">${actIcon('no')} ${esc(cap(plainWords(why)))}.</p>`;
  if (n < sack) return '';
  return (
    `<div class="u2-row2"><button type="button" class="u2-chip" data-hud="borrow" data-tile="${v.center}" data-n="${n}">` +
    `${actIcon('purse')} Borrow ${n}</button></div>`
  );
}
